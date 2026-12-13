import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";
import { bundle } from "../scripts/bundle.mjs";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { runInNewContext } from "node:vm";

const { Terrain } = load("terrain");
const { MeshWorkerClient } = load("mesh-worker-client");
const { serializeTextures, restoreTextures, meshRequest } = load("mesh-worker-protocol");

function fakeWorker() {
  return {
    messages: [], terminated: false, onmessage: null, onerror: null, onmessageerror: null,
    postMessage(message) { this.messages.push(structuredClone(message)); },
    terminate() { this.terminated = true; },
    reply() {
      const request = this.messages.at(-1);
      const textures = restoreTextures(this.messages.find(message => "textures" in message)?.textures ?? null);
      this.onmessage?.({ data: meshRequest(request, textures) });
    },
  };
}

function fixture() {
  const terrain = new Terrain([0]);
  const states = new Uint16Array(4096);
  states[0] = 1;
  terrain.replaceSection([0, 0, 0], states);
  return { terrain, states, job: { layer: 0, key: "0,0,0", position: [0, 0, 0], queuedAt: 0 } };
}

test("worker meshes match both synchronous passes, with neighboring AO, models, marks, and liquids", () => {
  const { terrain, states, job } = fixture();
  const textures = {
    columns: 8,
    tilesFor: () => [1, 2, 3, 4, 5, 6],
    modelFor: state => state === 2 ? "water" : state === 3 ? "stairs" : undefined,
    variantFor: state => state === 3 ? 4 : 0,
    nameFor: state => `block-${state}`,
    registered: () => true,
    invisibleFor: state => state === 4,
  };
  terrain.setTextures(textures);
  states[15 + 16 * (15 + 16 * 15)] = 3;
  states[1] = 2;
  states[2] = 4;
  terrain.replaceSection(job.position, states);
  const neighbor = new Uint16Array(4096);
  neighbor[0] = 1;
  terrain.replaceSection([1, 1, 1], neighbor);
  const marks = new Uint8Array(4096);
  marks[0] = 1;
  terrain.setMarks(job.position, marks);
  const snapshot = terrain.snapshot(job.position);
  const { textures: _, ...data } = snapshot;
  const result = meshRequest(structuredClone({ id: 7, position: job.position, snapshot: data }), restoreTextures(structuredClone(serializeTextures(textures))));
  assert.equal(result.id, 7);
  assert.ok(result.cpuMs >= 0);
  assert.deepEqual(result.vertices, [terrain.mesh(job.position), terrain.mesh(job.position, true)]);
  assert.equal(result.missing.length, 0);
  assert.ok(terrain.snapshotCurrent(job.position, snapshot));
  terrain.replaceSection([1, 1, 1], null);
  assert.equal(terrain.snapshotCurrent(job.position, snapshot), false);
});

test("snapshots reject changed marks, atlas, target, or newly loaded neighbors, not distant changes", () => {
  for (const change of [
    (terrain, states) => { states[1] = 1; terrain.replaceSection([0, 0, 0], states); },
    terrain => terrain.setMarks([0, 0, 0], new Uint8Array(4096)),
    terrain => terrain.setTextures({ columns: 1, tilesFor: () => [0, 0, 0, 0, 0, 0] }),
    (terrain, states) => terrain.replaceSection([-1, -1, -1], states),
    terrain => terrain.clear(),
  ]) {
    const { terrain, states, job } = fixture();
    const snapshot = terrain.snapshot(job.position);
    change(terrain, states);
    assert.equal(terrain.snapshotCurrent(job.position, snapshot), false);
  }
  const { terrain, states, job } = fixture();
  const snapshot = terrain.snapshot(job.position);
  terrain.replaceSection([50, 0, 0], states);
  assert.equal(terrain.snapshotCurrent(job.position, snapshot), true);
});

test("worker client keeps one job in flight, wakes on replies, and preserves owned state buffers", () => {
  const { terrain, job } = fixture();
  const worker = fakeWorker();
  let wakes = 0;
  const client = new MeshWorkerClient(() => wakes++, () => worker);
  const snapshot = terrain.snapshot(job.position);
  assert.equal(client.submit(job, snapshot), true);
  assert.equal(client.busy, true);
  assert.equal(client.submit(job, snapshot), false);
  assert.equal(wakes, 0);
  worker.reply();
  assert.equal(wakes, 1);
  const completed = client.take();
  assert.deepEqual(completed.result.vertices, [terrain.mesh(job.position), null]);
  assert.equal(snapshot.sections[0].states.byteLength, 8192);
  assert.equal(client.busy, false);
  assert.equal(client.submit(job, snapshot), true);
  assert.equal(worker.messages.filter(message => "textures" in message).length, 1);
  client.reset();
  assert.equal(worker.terminated, true);
});

test("worker failure releases resources and returns the active job for synchronous fallback", () => {
  for (const failure of ["onerror", "onmessageerror"]) {
    const { terrain, job } = fixture();
    const worker = fakeWorker();
    let wakes = 0;
    const client = new MeshWorkerClient(() => wakes++, () => worker);
    client.submit(job, terrain.snapshot(job.position));
    worker[failure]({});
    assert.equal(wakes, 1);
    assert.equal(worker.terminated, true);
    assert.equal(client.failed, true);
    assert.equal(client.available, false);
    assert.equal(client.take().job, job);
    assert.equal(client.busy, false);
  }
});

test("posting failures return the active job without losing it", () => {
  const { terrain, job } = fixture();
  const worker = fakeWorker();
  worker.postMessage = () => { throw new Error("clone failed"); };
  let wakes = 0;
  const client = new MeshWorkerClient(() => wakes++, () => worker);
  assert.equal(client.submit(job, terrain.snapshot(job.position)), true);
  assert.equal(client.failed, true);
  assert.equal(worker.terminated, true);
  assert.equal(wakes, 1);
  assert.equal(client.take().job, job);
  assert.equal(client.busy, false);
});

test("worker timeout and malformed output fall back without polling", t => {
  const callbacks = [];
  t.mock.method(globalThis, "setTimeout", callback => { callbacks.push(callback); return callbacks.length; });
  t.mock.method(globalThis, "clearTimeout", () => {});
  for (const fail of [
    worker => callbacks.at(-1)(),
    worker => worker.onmessage({ data: { id: worker.messages.at(-1).id, vertices: [], cpuMs: 0, missing: [] } }),
  ]) {
    const { terrain, job } = fixture();
    const worker = fakeWorker();
    let wakes = 0;
    const client = new MeshWorkerClient(() => wakes++, () => worker);
    client.submit(job, terrain.snapshot(job.position));
    assert.equal(wakes, 0);
    fail(worker);
    assert.equal(wakes, 1);
    assert.equal(client.failed, true);
    assert.equal(client.take().job, job);
    client.reset();
  }
});

test("embedded worker bundle runs off-thread without fetching modules and transfers both passes", async t => {
  const { terrain, job } = fixture();
  const source = bundle("mesh-worker");
  const worker = new Worker(`
    const { parentPort } = require("node:worker_threads");
    globalThis.postMessage = (result, transfer) => parentPort.postMessage(result, transfer);
    ${source}
    parentPort.on("message", data => globalThis.onmessage({ data }));
  `, { eval: true });
  t.after(() => worker.terminate());
  const { textures, ...snapshot } = terrain.snapshot(job.position);
  const response = once(worker, "message");
  worker.postMessage({ textures });
  worker.postMessage({ id: 9, position: job.position, snapshot });
  const [result] = await response;
  assert.equal(result.id, 9);
  assert.deepEqual(result.vertices, [terrain.mesh(job.position), null]);
  assert.ok(result.cpuMs >= 0);
  const embedded = bundle("mesh-worker-source");
  const sourceLiteral = /exports\.MESH_WORKER_SOURCE = (".*");/.exec(embedded)?.[1];
  assert.equal(JSON.parse(sourceLiteral), source);
  assert.doesNotThrow(() => runInNewContext(source, { performance }));
});

test("reset ignores late replies, and missing or throwing worker factories select fallback", () => {
  const { terrain, job } = fixture();
  const worker = fakeWorker();
  let wakes = 0;
  const client = new MeshWorkerClient(() => wakes++, () => worker);
  client.submit(job, terrain.snapshot(job.position));
  const lateReply = worker.onmessage;
  client.reset();
  lateReply({ data: { id: 1 } });
  assert.equal(wakes, 0);
  assert.equal(client.busy, false);
  assert.equal(client.take(), null);
  for (const factory of [() => null, () => { throw new Error("blocked"); }]) {
    const fallback = new MeshWorkerClient(() => wakes++, factory);
    assert.equal(fallback.available, false);
    assert.equal(fallback.submit(job, terrain.snapshot(job.position)), false);
    assert.equal(fallback.busy, false);
  }
});

test("neighbor edits touching the target boundary invalidate snapshots and dirty; interior edits do not", () => {
  const terrain = new Terrain([0]);
  const filled = () => new Uint16Array(4096).fill(1);
  terrain.replaceSection([0, 0, 0], filled());
  terrain.replaceSection([1, 0, 0], filled());
  terrain.takeDirty();
  const snapshot = terrain.snapshot([0, 0, 0]);

  const interior = filled();
  interior[8 + 16 * (8 + 16 * 8)] = 2;
  assert.equal(terrain.replaceSection([1, 0, 0], interior), true);
  assert.deepEqual(terrain.takeDirty(), [[1, 0, 0]]);
  assert.equal(terrain.snapshotCurrent([0, 0, 0], snapshot), true);

  const touching = interior.slice();
  touching[0] = 2;
  terrain.replaceSection([1, 0, 0], touching);
  terrain.takeDirty();
  assert.equal(terrain.snapshotCurrent([0, 0, 0], snapshot), false);

  const target = filled();
  target[8 + 16 * (8 + 16 * 8)] = 2;
  terrain.replaceSection([0, 0, 0], target);
  assert.deepEqual(terrain.takeDirty(), [[0, 0, 0]]);
  target[15] = 2;
  terrain.replaceSection([0, 0, 0], target);
  assert.equal(terrain.takeDirty().length, 2);
});
