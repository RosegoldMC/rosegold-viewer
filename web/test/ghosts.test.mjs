import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { GHOST_NONE, splitGhosts } = load("ghosts");
const { decodeBatch } = load("wire");

function frame(header, ...payloads) {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const size = payloads.reduce((sum, payload) => sum + payload.byteLength, 2 + json.length);
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint16(0, json.length, true);
  bytes.set(json, 2);
  let offset = 2 + json.length;
  for (const payload of payloads) {
    bytes.set(new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength), offset);
    offset += payload.byteLength;
  }
  return bytes;
}

function sparse(...pairs) {
  const data = new DataView(new ArrayBuffer(pairs.length * 4));
  pairs.forEach(([index, state], i) => {
    data.setUint16(i * 4, index, true);
    data.setUint16(i * 4 + 2, state, true);
  });
  return new Uint8Array(data.buffer);
}

function u16(array) {
  const data = new DataView(new ArrayBuffer(array.length * 2));
  array.forEach((value, i) => data.setUint16(i * 2, value, true));
  return new Uint8Array(data.buffer);
}

const ready = { epoch: 1, seq: 1, status: "ready", protocol: 777, yaw: 0 };

test("splits ghosts into missing cells and marks for the blocks that conflict with them and hides built ones", () => {
  const ghosts = new Uint16Array(4096).fill(GHOST_NONE);
  ghosts[0] = 5;
  ghosts[1] = 6;
  ghosts[2] = 7;
  ghosts[3] = 8;
  const real = new Uint16Array(4096);
  real[1] = 6;
  real[2] = 9;
  real[3] = 12;
  const { missing, conflict } = splitGhosts(ghosts, real, new Set([0, 12]), 0);
  assert.deepEqual([...missing.subarray(0, 4)], [5, 0, 0, 8]);
  assert.deepEqual([...conflict.subarray(0, 4)], [0, 0, 1, 0]);
  assert.equal(conflict.subarray(4).every(cell => cell === 0), true);
  assert.equal(missing.subarray(4).every(cell => cell === 0), true);

  const unloaded = splitGhosts(ghosts, undefined, new Set([0]), 0);
  assert.deepEqual([...unloaded.missing.subarray(0, 4)], [5, 6, 7, 8]);
  assert.equal(unloaded.conflict, null);

  const built = real.slice();
  built.set([5, 6, 7, 8]);
  assert.deepEqual(splitGhosts(ghosts, built, new Set([0]), 0), { missing: null, conflict: null });
});

test("decodes sparse, dense and removed ghost sections after a terrain section", () => {
  const terrain = new Uint16Array(4096).fill(1);
  const batch = decodeBatch(frame({
    ...ready, center: [0, 0, 0], section: { position: [0, 0, 0], kind: "states" },
    ghosts: [[0, 0, 0, 2], [4, 0, 4, 0]],
  }, u16(terrain), sparse([1, 9], [4095, 10])));
  assert.equal(batch.section.states[0], 1);
  const [first, removed] = batch.ghosts;
  assert.deepEqual(first.position, [0, 0, 0]);
  assert.equal(first.cells[0], GHOST_NONE);
  assert.equal(first.cells[1], 9);
  assert.equal(first.cells[4095], 10);
  assert.deepEqual(removed, { position: [4, 0, 4], cells: null });

  const dense = new Uint16Array(4096).fill(GHOST_NONE);
  dense.fill(3, 0, 2049);
  const [full] = decodeBatch(frame({ ...ready, ghosts: [[-1, 2, 3, 2049]] }, u16(dense))).ghosts;
  assert.deepEqual(full.position, [-1, 2, 3]);
  assert.deepEqual([...full.cells], [...dense]);
});

test("rejects malformed ghost sections", () => {
  const invalid = [
    [{ ...ready, ghosts: [[0, 0, 0, 2]] }, sparse([2, 9], [1, 9])],
    [{ ...ready, ghosts: [[0, 0, 0, 1]] }, sparse([4096, 9])],
    [{ ...ready, ghosts: [[0, 0, 0, 1]] }, sparse([1, GHOST_NONE])],
    [{ ...ready, ghosts: [[0, 0, 0, 1]] }, sparse([1, 9], [2, 9])],
    [{ ...ready, ghosts: [[0, 0, 0, 2]] }, sparse([1, 9])],
    [{ ...ready, ghosts: [[0, 0, 0, 0], [0, 0, 0, 0]] }],
    [{ ...ready, ghosts: [[0, 0, 0, 4097]] }],
    [{ ...ready, ghosts: [] }],
    [{ ...ready, ghosts: [[0, 0, 0, 2049]] }, u16(new Uint16Array(4096).fill(GHOST_NONE))],
    [{ epoch: 1, seq: 1, status: "waiting", ghosts: [[0, 0, 0, 0]] }],
  ];
  for (const [header, ...payloads] of invalid) assert.throws(() => decodeBatch(frame(header, ...payloads)), JSON.stringify(header));
});
