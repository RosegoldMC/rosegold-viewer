import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { SectionBatch, boundsInFrustum } = load("section-batch");
const { VERTEX_POSITION_SCALE } = load("terrain");
const { cameraMatrix } = load("camera");
const camera = cameraMatrix([0, 0, 1], 1, 0);

function triangle(x = 0, y = 0, z = 0) {
  const bytes = new Uint8Array(3 * 16);
  const view = new DataView(bytes.buffer);
  for (let vertex = 0; vertex < 3; vertex++) {
    view.setInt16(vertex * 16, x * VERTEX_POSITION_SCALE, true);
    view.setInt16(vertex * 16 + 2, y * VERTEX_POSITION_SCALE, true);
    view.setInt16(vertex * 16 + 4, z * VERTEX_POSITION_SCALE, true);
    bytes[vertex * 16 + 6] = 123;
    bytes[vertex * 16 + 14] = 42;
    bytes[vertex * 16 + 15] = 1;
  }
  return bytes;
}

function context() {
  const uploads = [], draws = [], deleted = [], offsets = [], pointers = [];
  let bound, next = 0;
  const gl = {
    ARRAY_BUFFER: 1, STATIC_DRAW: 2, TRIANGLES: 3, SHORT: 4, UNSIGNED_BYTE: 5,
    createBuffer: () => ({ id: ++next }),
    deleteBuffer: buffer => deleted.push(buffer),
    bindBuffer: (_, buffer) => { bound = buffer; },
    bufferData: (_, data) => uploads.push({ buffer: bound, bytes: data.slice() }),
    uniform3f: (_, ...xyz) => offsets.push(xyz),
    enableVertexAttribArray: () => {},
    vertexAttribPointer: (...args) => pointers.push(args),
    drawArrays: (_, first, count) => draws.push({ buffer: bound, first, count }),
  };
  return { gl, uploads, draws, deleted, offsets, pointers };
}

test("frustum includes intersecting bounds and rejects all six outside planes", () => {
  assert.equal(boundsInFrustum(camera, [0, 0, 0], [[-1, -1, -1], [1, 1, 1]]), true);
  for (const bounds of [
    [[-1, -1, -3], [1, 1, -2]], [[-1, -1, 300], [1, 1, 301]],
    [[20, 0, 1], [21, 1, 2]], [[-21, 0, 1], [-20, 1, 2]],
    [[0, 20, 1], [1, 21, 2]], [[0, -21, 1], [1, -20, 2]],
  ]) assert.equal(boundsInFrustum(camera, [0, 0, 0], bounds), false);
  assert.equal(boundsInFrustum(camera, [1000, 100, -500], [[999, 99, -498], [1001, 101, -497]]), true);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  assert.equal(boundsInFrustum(identity, [0, 0, 0], [[1, 0, 0], [2, 1, 1]]), true);
});

test("batches adjacent visible packed sections without changing payload or source bytes", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  const source = triangle(1, 2, 3), copy = source.slice();
  batch.set("a", [0, 0, 1], source);
  batch.set("b", [0, 0, 2], source);
  const stats = batch.draw(camera, [0, 0, 0], {});
  assert.deepEqual(stats, { sections: 2, visible: 2, draws: 1, vertices: 6, uploadBytes: 96 });
  assert.deepEqual(scene.draws.map(({ first, count }) => [first, count]), [[0, 6]]);
  const uploaded = scene.uploads[0].bytes;
  const view = new DataView(uploaded.buffer);
  assert.equal(view.getInt16(4, true), 19 * VERTEX_POSITION_SCALE);
  assert.equal(view.getInt16(48 + 4, true), 35 * VERTEX_POSITION_SCALE);
  assert.deepEqual(uploaded.slice(6, 16), source.slice(6, 16));
  assert.deepEqual(source, copy);
  assert.deepEqual(scene.offsets, [[0, 0, 0]]);
  assert.equal(batch.draw(camera, [0, 0, 0], {}).uploadBytes, 0);
  assert.equal(scene.uploads.length, 1);
  assert.deepEqual(scene.pointers.slice(0, 2), [[0, 3, 4, false, 16, 0], [1, 3, 5, true, 16, 6]]);
});

test("culls individual geometry and does not merge across hidden ranges", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  batch.set("a", [0, 0, 1], triangle());
  batch.set("hidden", [3, 0, 0], triangle());
  batch.set("b", [0, 0, 2], triangle());
  const stats = batch.draw(camera, [0, 0, 0], {});
  assert.equal(stats.visible, 2);
  assert.equal(stats.draws, 2);
  assert.deepEqual(scene.draws.map(({ first, count }) => [first, count]), [[0, 3], [6, 3]]);
});

test("keeps negative and distant coordinates region-relative", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  batch.set("negative", [-1, 0, -1], triangle(1, 0, 1));
  batch.set("distant", [1000000, 0, 1000000], triangle());
  batch.draw(camera, [-15, 0, -30], {});
  const view = new DataView(scene.uploads[0].bytes.buffer);
  assert.equal(view.getInt16(0, true), 49 * VERTEX_POSITION_SCALE);
  assert.equal(view.getInt16(4, true), 49 * VERTEX_POSITION_SCALE);
  assert.deepEqual(scene.offsets, [[-49, 0, -34]]);
  assert.equal(new DataView(scene.uploads[1].bytes.buffer).getInt16(0, true), 0);
});

test("transparent sorting preserves global section order across regions", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  batch.set("near", [0, 0, 1], triangle());
  batch.set("far", [0, 0, 6], triangle());
  batch.set("middle", [0, 0, 2], triangle());
  assert.equal(batch.draw(camera, [0, 0, 0], {}, true).draws, 3);
  assert.deepEqual(scene.draws.map(({ buffer, first }) => [buffer.id, first]), [[2, 0], [1, 3], [1, 0]]);
});

test("replacement, movement, deletion, and clear rebuild only affected buffers", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  batch.set("a", [0, 0, 1], triangle());
  batch.upload();
  const first = scene.uploads[0].buffer;
  batch.set("a", [0, 0, 2], triangle());
  batch.upload();
  assert.equal(scene.uploads[1].buffer, first);
  assert.equal(scene.deleted.length, 0);
  batch.set("a", [0, 0, 6], triangle());
  assert.deepEqual(scene.deleted, [first]);
  batch.upload();
  batch.set("a", [0, 0, 6], null);
  assert.equal(batch.size, 0);
  assert.equal(scene.deleted.length, 2);
  assert.equal(batch.delete("absent"), false);
  batch.set("a", [0, 0, 1], triangle());
  batch.set("b", [0, 0, 2], triangle());
  batch.upload();
  batch.delete("a");
  assert.equal(batch.draw(camera, [0, 0, 0], {}).vertices, 3);
  assert.equal(scene.draws.at(-1).first, 3);
  batch.dispose();
  batch.dispose();
  assert.equal(scene.deleted.length, 3);
  assert.equal(batch.size, 0);
});

test("partial eviction skips VBO holes without uploads until a normal replacement compacts the region", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  for (let z = 0; z < 4; z++) batch.set(String(z), [0, 0, z], triangle());
  assert.equal(batch.upload(), 4 * 48);
  const buffer = scene.uploads[0].buffer;
  batch.delete("1");
  const stats = batch.draw(camera, [0, 0, -8], {});
  assert.equal(stats.uploadBytes, 0);
  assert.equal(stats.vertices, 9);
  assert.deepEqual(scene.draws.map(({ first, count }) => [first, count]), [[0, 3], [6, 6]]);
  assert.equal(scene.uploads.length, 1);
  assert.deepEqual(scene.deleted, []);

  batch.delete("0");
  scene.draws.length = 0;
  assert.equal(batch.draw(camera, [0, 0, -8], {}, true).uploadBytes, 0);
  assert.deepEqual(scene.draws.map(({ first, count }) => [first, count]), [[9, 3], [6, 3]]);
  batch.set("2", [0, 0, 2], triangle());
  assert.equal(batch.upload(), 2 * 48);
  assert.equal(scene.uploads[1].buffer, buffer);
  scene.draws.length = 0;
  assert.equal(batch.draw(camera, [0, 0, -8], {}).vertices, 6);
  assert.deepEqual(scene.draws.map(({ first, count }) => [first, count]), [[0, 6]]);
  batch.delete("2");
  batch.delete("3");
  assert.deepEqual(scene.deleted, [buffer]);
  assert.equal(batch.draw(camera, [0, 0, -8], {}).uploadBytes, 0);
});

test("rejects invalid replacements without discarding existing geometry", () => {
  const scene = context();
  const batch = new SectionBatch(scene.gl);
  batch.set("a", [0, 0, 1], triangle());
  assert.throws(() => batch.set("a", [0, 0, 1], new Uint8Array(16)), RangeError);
  assert.throws(() => batch.set("a", [0.5, 0, 1], triangle()), RangeError);
  assert.throws(() => batch.set("a", [3, 0, 1], triangle(32767 / VERTEX_POSITION_SCALE)), RangeError);
  assert.equal(batch.size, 1);
  assert.equal(batch.draw(camera, [0, 0, 0], {}).vertices, 3);
});
