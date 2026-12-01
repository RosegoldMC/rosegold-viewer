import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { MAX_MISSING_REPORTS, MAX_SECTION_BYTES, SECTION_VOLUME, TRANSLUCENT_MATERIAL, Terrain, VERTEX_POSITION_SCALE, VERTEX_STRIDE, VERTEX_UV_SCALE, cellIndex, describeMissingTexture, faceUv } = load("terrain");
const { cameraMatrix, unitLook } = load("camera");
import { cube, binding, quad, source, FACE_CORNERS } from "./block-fixture.mjs";

const bytesPerFace = 6 * VERTEX_STRIDE;
const origin = [0, 0, 0];

function section(...cells) {
  const states = new Uint16Array(SECTION_VOLUME);
  for (const [x, y, z, state = 1] of cells) states[x + 16 * z + 256 * y] = state;
  return states;
}

function faceCount(world, position) {
  return (world.mesh(position)?.length ?? 0) / bytesPerFace;
}

function point(vertices, index) {
  const view = new DataView(vertices.buffer, vertices.byteOffset + index, 6);
  return [0, 2, 4].map(offset => view.getInt16(offset, true) / VERTEX_POSITION_SCALE);
}

function tileAt(vertices, index) {
  return [...vertices.subarray(index + 11, index + 13)];
}

function normal(vertices, index) {
  const a = point(vertices, index), b = point(vertices, index + VERTEX_STRIDE), c = point(vertices, index + 2 * VERTEX_STRIDE);
  const [ux, uy, uz] = b.map((value, i) => value - a[i]);
  const [vx, vy, vz] = c.map((value, i) => value - a[i]);
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

test("meshes x-fastest, then z, then y, with outward facing triangles", () => {
  const world = new Terrain([0]);
  const position = [-4, -3, -2];
  world.replaceSection(position, section([2, 3, 5]));
  assert.equal(cellIndex(2, 3, 5), 850);
  const vertices = world.mesh(position);
  assert.equal(VERTEX_POSITION_SCALE, 1024);
  assert.equal(VERTEX_STRIDE, 16);
  assert.equal(vertices.length, 6 * bytesPerFace);
  const xyz = [new Set(), new Set(), new Set()];
  for (let i = 0; i < vertices.length; i += VERTEX_STRIDE) {
    point(vertices, i).forEach((value, axis) => xyz[axis].add(value));
    assert.deepEqual([...vertices.subarray(i + 6, i + 9)], [...vertices.subarray(6, 9)]);
  }
  assert.deepEqual(xyz, [new Set([2, 3]), new Set([3, 4]), new Set([5, 6])]);
  const normals = new Set();
  for (let i = 0; i < vertices.length; i += bytesPerFace) {
    const n = normal(vertices, i);
    const centerToFaceVertex = point(vertices, i).map((value, axis) => value - [2.5, 3.5, 5.5][axis]);
    assert.equal(n.reduce((dot, value, axis) => dot + value * centerToFaceVertex[axis], 0), 0.5);
    assert.deepEqual(normal(vertices, i + bytesPerFace / 2), n);
    normals.add(n.join(","));
  }
  assert.equal(normals.size, 6);
});


const SHADE_OFFSET = 14;
const brightness = (vertices, index) => 1 - vertices[index + SHADE_OFFSET] / 255;
const faceOf = n => {
  const axis = n.findIndex(value => value !== 0);
  return axis * 2 + (n[axis] > 0 ? 0 : 1);
};
const torchQuads = [
  quad([7, 10, 7, 7, 10, 9, 9, 10, 9, 9, 10, 7], { uv: [7, 6, 7, 8, 9, 8, 9, 6] }),
  quad([9, 10, 9, 9, 0, 9, 9, 0, 7, 9, 10, 7], { uv: [7, 6, 7, 16, 9, 16, 9, 6] }),
  quad([7, 0, 9, 7, 0, 7, 9, 0, 7, 9, 0, 9], { uv: [7, 13, 7, 15, 9, 15, 9, 13], cull: 3 }),
];

test("meshes baked quads with their positions, UVs, tile and cutout material; only cullfaces cull", () => {
  const world = new Terrain([0]);
  world.setTextures(source({ 2: binding(torchQuads, [12], { layers: [1] }) }, { columns: 8 }));
  world.replaceSection(origin, section([0, 0, 0, 2]));
  const mesh = world.mesh(origin);
  assert.equal(mesh.length, 3 * bytesPerFace);
  const positions = [new Set(), new Set(), new Set()];
  for (let i = 0; i < mesh.length; i += VERTEX_STRIDE) {
    point(mesh, i).forEach((value, axis) => positions[axis].add(value));
    assert.deepEqual(tileAt(mesh, i), [4, 1]);
    assert.equal(mesh[i + 13], 1);
    assert.deepEqual([...mesh.subarray(i + 6, i + 9)], [255, 255, 255], "untinted faces are white");
  }
  assert.deepEqual(positions, [new Set([7 / 16, 9 / 16]), new Set([0, 10 / 16]), new Set([7 / 16, 9 / 16])]);
  assert.deepEqual([0, 1, 2, 5].map(v => mesh[v * VERTEX_STRIDE + 9] * 16 / VERTEX_UV_SCALE), [7, 7, 9, 9]);
  assert.equal(world.mesh(origin, true), null, "cutout stays in the opaque pass");
  world.replaceSection([0, -1, 0], section([0, 15, 0]));
  assert.equal(faceCount(world, origin), 2, "the bottom culls against the block below");
  world.replaceSection([0, 0, 0], section([0, 0, 0, 2], [1, 0, 0], [0, 1, 0]));
  assert.equal(faceCount(world, origin), 2 + 6 + 6, "faces without a cullface never hide, and the torch hides nothing");
});

test("packs signed fractional positions without wrapping", () => {
  const world = new Terrain([0]);
  const low = quad([0, -1, 0, 16, -1, 0, 16, 8, 16, 0, 8, 16], { uv: [0, 16, 16, 16, 16, 0, 0, 0] });
  world.setTextures(source({ 2: binding([low], [0]) }));
  world.replaceSection(origin, section([0, 0, 0, 2]));
  const vertices = world.mesh(origin);
  const view = new DataView(vertices.buffer, vertices.byteOffset);
  assert.equal(view.getInt16(2, true), -64, "y = -1/16 is -64 in 1/1024 units");
  assert.deepEqual(point(vertices, 0), [0, -1 / 16, 0]);
  assert.deepEqual(point(vertices, 2 * VERTEX_STRIDE), [1, 0.5, 1]);
  assert.deepEqual([...vertices.subarray(9, 11)], [0, 32]);
  world.replaceSection(origin, section([15, 15, 15, 2]));
  assert.deepEqual(point(world.mesh(origin), 2 * VERTEX_STRIDE), [16, 15.5, 16]);
});

test("tinted quads carry the state's tint and untinted overlays stay white", () => {
  const world = new Terrain([0]);
  const top = quad(FACE_CORNERS[2], { tinted: true, cull: 2 });
  const side = quad(FACE_CORNERS[4], { cull: 4 });
  world.setTextures(source({ 2: binding([top, side], [0, 1], { tint: [145, 189, 89] }), 3: binding([top], [0]) }));
  world.replaceSection(origin, section([0, 0, 0, 2], [4, 0, 0, 3]));
  const mesh = world.mesh(origin);
  assert.deepEqual([...mesh.subarray(6, 9)], [145, 189, 89]);
  assert.deepEqual([...mesh.subarray(bytesPerFace + 6, bytesPerFace + 9)], [255, 255, 255]);
  assert.deepEqual([...mesh.subarray(2 * bytesPerFace + 6, 2 * bytesPerFace + 9)], [255, 255, 255], "no tint provider means white");
});

test("translucent faces go to the blended pass, opaque and cutout faces of the same model stay", () => {
  const world = new Terrain([0]);
  const mixed = binding([quad(FACE_CORNERS[2], { slot: 0 }), quad(FACE_CORNERS[3], { slot: 1 }), quad(FACE_CORNERS[4], { slot: 2 })], [0, 1, 2],
    { layers: [0, 1, 2] });
  world.setTextures(source({ 2: mixed }));
  world.replaceSection(origin, section([0, 0, 0, 2]));
  const solid = world.mesh(origin);
  assert.equal(solid.length, 2 * bytesPerFace);
  assert.deepEqual([solid[13], solid[bytesPerFace + 13]], [0, 1]);
  const blended = world.mesh(origin, true);
  assert.equal(blended.length, bytesPerFace);
  assert.equal(blended[13], TRANSLUCENT_MATERIAL);
});

test("meshes per-face tiles and marks unmapped states as flat fallbacks", () => {
  const world = new Terrain([0]);
  world.replaceSection(origin, section([1, 1, 1, 5], [8, 8, 8, 6]));
  world.setTextures(source({ 5: cube([0, 1, 6, 9, 7, 11]) }));
  const vertices = world.mesh(origin);
  const faces = [];
  for (let i = 0; i < vertices.length; i += 6 * VERTEX_STRIDE) {
    faces.push([...vertices.subarray(i + 11, i + 13)]);
    const corners = new Set();
    for (let v = 0; v < 6; v++) corners.add([...vertices.subarray(i + v * VERTEX_STRIDE + 9, i + v * VERTEX_STRIDE + 11)].join());
    assert.deepEqual([...corners].sort(), ["0,0", "0,32", "32,0", "32,32"]);
  }
  assert.deepEqual(faces, [[0, 0], [1, 0], [2, 1], [1, 2], [3, 1], [3, 2], ...Array(6).fill([255, 255])]);
  assert.deepEqual(faceUv(4, 1, 1, 1), [1, 0]);
  assert.deepEqual(faceUv(4, 0, 0, 1), [0, 1]);
  world.setTextures(null);
  assert.deepEqual(world.takeDirty().length, 1);
  assert.equal(world.mesh(origin)[11], 255);
});

test("cutout cubes occlude neither opaque cubes nor each other at section seams", () => {
  const world = new Terrain([0]);
  const negative = [-1, 0, 0];
  world.replaceSection(negative, section([15, 4, 5, 2]));
  world.replaceSection(origin, section([0, 4, 5]));
  assert.equal(world.opaqueAt(-1, 4, 5), true);
  world.takeDirty();
  world.setTextures(source({ 1: cube(0), 2: cube(6, { layer: 1 }) }));
  assert.deepEqual(world.takeDirty(), [negative, origin]);
  assert.equal(world.solidAt(-1, 4, 5), true);
  assert.equal(world.opaqueAt(-1, 4, 5), false);
  assert.equal(world.opaqueAt(0, 4, 5), true);
  assert.equal(world.opaqueAt(0, 5, 5), false);
  assert.equal(world.opaqueAt(16, 4, 5), false);
  assert.equal(faceCount(world, negative), 5);
  assert.equal(faceCount(world, origin), 6);

  world.replaceSection(origin, section([0, 4, 5, 2]));
  assert.equal(faceCount(world, negative), 6);
  assert.equal(faceCount(world, origin), 6);
});

test("a partial shape's covered face hides its neighbour across sections; uncovered faces never do", () => {
  const world = new Terrain([0]);
  const slabBottom = quad(FACE_CORNERS[3], { cull: 3 });
  const slabTop = quad([0, 8, 0, 0, 8, 16, 16, 8, 16, 16, 8, 0]);
  const slabSouth = quad([0, 8, 16, 0, 0, 16, 16, 0, 16, 16, 8, 16], { cull: 4 });
  const slab = binding([slabBottom, slabTop, slabSouth], [0], { opaque: 1 << 3 });
  world.setTextures(source({ 1: cube(0), 2: slab }));
  world.replaceSection(origin, section([15, 0, 15, 2]));
  assert.equal(world.opaqueAt(15, 0, 15), false);
  world.replaceSection([0, 0, 1], section([15, 0, 0, 1]));
  assert.equal(faceCount(world, origin), 2, "+z face hidden by the next section's cube");
  assert.equal(faceCount(world, [0, 0, 1]), 6, "a half-height face does not hide the cube's whole side");
  world.replaceSection([0, -1, 0], section([15, 15, 15, 1]));
  assert.equal(faceCount(world, [0, -1, 0]), 5, "the slab's full bottom hides the cube's top");
  assert.equal(faceCount(world, origin), 1);
});

test("water culls against opaque cells and itself, and is meshed apart from opaque terrain", () => {
  const world = new Terrain([0]);
  const water = source({ 1: cube(0) }, { liquids: { 2: { kind: "water", level: 0, still: 2, flow: 0 } } });
  world.replaceSection(origin, section([5, 15, 5, 2]));
  world.setTextures(water);
  assert.equal(world.mesh(origin), null);
  assert.equal(world.mesh(origin, true).length, 6 * bytesPerFace);
  world.replaceSection(origin, section([5, 15, 5, 2], [5, 14, 5, 1]));
  assert.equal(world.mesh(origin, true).length, 5 * bytesPerFace, "opaque below hides the bottom");
  assert.equal(world.mesh(origin).length, 6 * bytesPerFace, "water above a cube does not hide its top");
  world.replaceSection(origin, section([5, 15, 5, 2], [5, 14, 5, 2]));
  assert.equal(world.mesh(origin, true).length, 10 * bytesPerFace, "water above water hides the shared face");
  assert.equal(world.mesh(origin), null);
});

test("self-culling blocks hide faces only against the same block", () => {
  const glass = cube(0, { layer: 1, selfCull: 63 });
  const world = new Terrain([0]);
  world.setTextures(source({ 2: glass, 3: glass, 4: cube(0, { layer: 1 }) }, { blocks: { 2: 7, 3: 8, 4: 9 } }));
  world.replaceSection(origin, section([1, 1, 1, 2], [2, 1, 1, 2]));
  assert.equal(faceCount(world, origin), 10);
  world.replaceSection(origin, section([1, 1, 1, 2], [2, 1, 1, 3]));
  assert.equal(faceCount(world, origin), 12, "different glass colours keep both faces");
  world.replaceSection(origin, section([1, 1, 1, 4], [2, 1, 1, 4]));
  assert.equal(faceCount(world, origin), 12, "leaves-like cutout cubes keep inner faces");
});

test("same-block panes omit stacked faces and mutually connected side caps", () => {
  const post = [quad([7, 16, 7, 7, 16, 9, 9, 16, 9, 9, 16, 7], { cull: 2 }), quad([7, 0, 9, 7, 0, 7, 9, 0, 7, 9, 0, 9], { cull: 3 })];
  const eastArm = quad([16, 16, 9, 16, 0, 9, 16, 0, 7, 16, 16, 7], { cull: 0 });
  const westArm = quad([0, 16, 7, 0, 0, 7, 0, 0, 9, 0, 16, 9], { cull: 1 });
  const pane = (connections, arms) => binding([...post, ...arms], [0], { layers: [1], selfCull: 12 | connections });
  const east = 1 << 0, west = 1 << 1;
  const bindings = { 1: pane(east, [eastArm]), 2: pane(west, [westArm]), 3: pane(0, []), 4: pane(east, [eastArm]), 5: pane(west, [westArm]) };
  const world = new Terrain([0]);
  world.setTextures(source(bindings, { blocks: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2 } }));
  for (const [axis, first, second, total, name] of [
    [0, 1, 2, 4, "east/west connection"],
    [0, 1, 3, 5, "one-sided connection"],
    [0, 1, 5, 6, "clear and red panes"],
    [1, 1, 3, 3, "stacked panes with different connections"],
    [1, 1, 5, 6, "stacked clear and red panes"],
  ]) {
    const neighbor = [0, 0, 0];
    neighbor[axis] = 1;
    world.replaceSection(origin, section([0, 0, 0, first], [...neighbor, second]));
    assert.equal(faceCount(world, origin), total, name);
  }
});

test("intentionally empty models draw nothing and report nothing", () => {
  const reports = [];
  const world = new Terrain([0], missing => reports.push(missing));
  world.setTextures(source({ 3: binding([], []) }));
  world.replaceSection(origin, section([1, 1, 1, 3], [5, 5, 5, 4]));
  assert.equal(faceCount(world, origin), 6);
  assert.deepEqual(reports.map(({ state }) => state), [4]);
  assert.equal(world.opaqueAt(1, 1, 1), false);
});

test("stops a section at the vertex budget instead of allocating without bound", () => {
  const warn = console.warn;
  const warnings = [];
  console.warn = message => warnings.push(message);
  try {
    const plane = quad([0, 0, 8, 16, 0, 8, 16, 16, 8, 0, 16, 8]);
    const world = new Terrain([0]);
    world.setTextures(source({ 2: binding(Array(128).fill(plane), [0]) }));
    world.replaceSection(origin, new Uint16Array(SECTION_VOLUME).fill(2));
    const mesh = world.mesh(origin);
    assert.ok(mesh.length <= MAX_SECTION_BYTES);
    assert.ok(mesh.length > MAX_SECTION_BYTES - bytesPerFace);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = warn;
  }
});

test("hands out dirty sections in bounded batches", () => {
  const world = new Terrain([0]);
  for (let x = 0; x < 3; x++) world.replaceSection([x, 0, 0], section([0, 0, 0]));
  assert.deepEqual(world.takeDirty(2), [[0, 0, 0], [1, 0, 0]]);
  assert.equal(world.hasDirty(), true);
  assert.deepEqual(world.takeDirty(), [[2, 0, 0]]);
  assert.equal(world.hasDirty(), false);
});

test("removes shared faces inside a section", () => {
  const world = new Terrain([0]);
  world.replaceSection(origin, section([4, 7, 5, 1], [4, 7, 6, 2]));
  assert.equal(faceCount(world, origin), 10);
});

for (const [axis, name] of ["X", "Y", "Z"].entries()) {
  test(`rebuilds both sides of the ${name} seam across zero`, () => {
    const world = new Terrain([0]);
    const negative = [0, 0, 0];
    negative[axis] = -1;
    const edge = [4, 7, 9];
    const opposingEdge = [...edge];
    edge[axis] = 15;
    opposingEdge[axis] = 0;

    world.replaceSection(negative, section(edge));
    assert.deepEqual(world.takeDirty(), [negative]);
    assert.equal(faceCount(world, negative), 6);
    world.replaceSection(origin, section(opposingEdge));
    assert.deepEqual(world.takeDirty(), [origin, negative]);
    assert.equal(faceCount(world, negative), 5);
    assert.equal(faceCount(world, origin), 5);

    const offEdge = [...opposingEdge];
    offEdge[axis] = 1;
    world.replaceSection(origin, section(offEdge));
    assert.deepEqual(world.takeDirty(), [origin, negative]);
    assert.equal(faceCount(world, negative), 6);
    assert.equal(faceCount(world, origin), 6);

    world.replaceSection(origin, section(opposingEdge));
    assert.equal(faceCount(world, negative), 5);
    world.takeDirty();
    world.replaceSection(origin, null);
    assert.deepEqual(world.takeDirty(), [negative]);
    assert.equal(faceCount(world, negative), 6);
    assert.equal(world.mesh(origin), null);
  });
}

test("identical refresh leaves buffers clean, while a changed section rebuilds the seam", () => {
  const world = new Terrain([0]);
  const neighbor = [-1, 0, 0];
  const loaded = section([0, 5, 6]);
  world.replaceSection(neighbor, section([15, 5, 6]));
  world.replaceSection(origin, loaded);
  assert.equal(faceCount(world, neighbor), 5);
  world.takeDirty();

  world.replaceSection(origin, loaded.slice());
  assert.deepEqual(world.takeDirty(), []);

  world.replaceSection(origin, section([1, 5, 6]));
  assert.deepEqual(world.takeDirty(), [origin, neighbor]);
  assert.equal(faceCount(world, neighbor), 6);
});

test("air-only replacement clears prior mesh and restores the seam", () => {
  const world = new Terrain([13, 40000]);
  const empty = new Uint16Array(SECTION_VOLUME).fill(40000);
  empty[3] = 13;
  const populated = empty.slice();
  populated[cellIndex(0, 2, 3)] = 0;
  const negative = [-1, 0, 0];
  const across = empty.slice();
  across[cellIndex(15, 2, 3)] = 65535;

  world.replaceSection(negative, across);
  world.replaceSection(origin, populated);
  assert.equal(faceCount(world, origin), 5);
  assert.equal(faceCount(world, negative), 5);
  world.takeDirty();
  world.replaceSection(origin, empty);
  assert.deepEqual(world.takeDirty(), [negative]);
  assert.equal(world.mesh(origin), null);
  assert.equal(faceCount(world, negative), 6);
});

test("repeated evictions without a draw leave only live sections dirty", () => {
  const world = new Terrain([0]);
  const populated = section([0, 0, 0]);
  world.replaceSection(origin, populated);
  for (let x = 1; x <= 10_000; x++) {
    const position = [x, 0, 0];
    assert.equal(world.replaceSection(position, populated), true);
    assert.equal(world.replaceSection(position, null), true);
    assert.equal(world.replaceSection(position, null), false);
  }
  const dirty = world.takeDirty();
  assert.equal(dirty.length, 1);
  assert.deepEqual(dirty[0], origin);
});

test("owns submitted arrays and meshes only the latest state in a draw batch", () => {
  const world = new Terrain([0]);
  const position = [-2, 0, 1];
  const first = section([2, 3, 4]);
  const latest = section([5, 6, 7]);
  world.replaceSection(position, first);
  world.replaceSection(position, null);
  world.replaceSection(position, latest);
  latest.fill(0);
  assert.deepEqual(world.takeDirty(), [position]);
  assert.deepEqual(point(world.mesh(position), 0), [6, 6, 7]);
});

test("clear drops terrain and pending updates; context rebuild marks only retained sections", () => {
  const world = new Terrain([0]);
  world.replaceSection(origin, section([0, 0, 0]));
  world.clear();
  world.markAllDirty();
  assert.deepEqual(world.takeDirty(), []);
  assert.equal(world.mesh(origin), null);
  world.replaceSection(origin, section([0, 0, 0]));
  world.takeDirty();
  world.markAllDirty();
  assert.deepEqual(world.takeDirty(), [origin]);
});

test("rejects malformed section data and air IDs", () => {
  const world = new Terrain([0]);
  assert.throws(() => world.replaceSection([1.5, 0, 0], section()), RangeError);
  assert.throws(() => world.replaceSection([2147483648, 0, 0], section()), RangeError);
  assert.throws(() => world.replaceSection(origin, new Uint16Array(4095)), RangeError);
  assert.throws(() => new Terrain([65536]), RangeError);
});

function transform(matrix, point) {
  return [0, 1, 2, 3].map(i => point.reduce((result, value, j) => result + value * matrix[4 * j + i], 0));
}

test("projects Minecraft look forward, including vertical views", () => {
  const south = cameraMatrix(unitLook([0, 0, 2]), 1, 0);
  const east = cameraMatrix(unitLook([2, 0, 0]), 1, 270);
  assert.ok(transform(south, [-1, 0, 3, 1])[0] > 0, "west is right facing south");
  assert.ok(transform(east, [3, 0, 1, 1])[0] > 0, "south is right facing east");
  assert.ok(transform(south, [0, 1, 3, 1])[1] > 0);
  assert.ok(transform(south, [0, 0, -3, 1])[3] < 0);
  for (const sign of [-1, 1]) {
    const upOrDown = cameraMatrix(unitLook([0, sign, 0]), 1, 180);
    assert.ok(upOrDown.every(Number.isFinite));
    const [x, y, z, w] = transform(upOrDown, [0, sign * 3, 0, 1]);
    assert.deepEqual([x, y, w], [0, 0, 3]);
    assert.ok(Math.abs(z) < w);
  }
  assert.throws(() => unitLook([0, 0, 0]), RangeError);
});

test("keeps northern yaw at both Minecraft pitch limits", () => {
  for (const vertical of [-1, 1]) {
    const look = unitLook([-3.82137093032941e-15, vertical, 4.371138828673793e-8]);
    const matrix = cameraMatrix(look, 1, 180);
    const [x, , , w] = transform(matrix, [1, look[1] * 3, 0, 1]);
    assert.ok(x > 0 && w > 0, "east is right when looking north");
  }
});

test("crack cube skips solid-neighbor faces and maps side UVs by axis", () => {
  const { fillCube } = load("terrain");
  const out = new Float32Array(360);
  assert.equal(fillCube(out, [0, 0, 0], [0, 0, 0], 0, 0, () => false), 36);
  const axis = [pos => pos[2], pos => 1 - pos[2], null, null, pos => pos[0], pos => 1 - pos[0]];
  for (const face of [0, 1, 4, 5]) {
    for (let i = 0; i < 6; i++) {
      const o = (face * 6 + i) * 10;
      const pos = out.subarray(o, o + 3);
      assert.equal(out[o + 6], axis[face](pos), `face ${face} u`);
      assert.equal(out[o + 7], 1 - pos[1]);
    }
  }
  const steps = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let f = 0; f < 6; f++) {
    const solid = (x, y, z) => x === steps[f][0] && y === steps[f][1] && z === steps[f][2];
    const emitted = new Float32Array(360);
    assert.equal(fillCube(emitted, [0, 0, 0], [0, 0, 0], 0, 0, solid), 30);
  }
  assert.equal(fillCube(out, [0, 0, 0], [0, 0, 0], 0, 0, () => true), 0);
});

test("reports missing block models once per state across remeshes", () => {
  const reports = [];
  const world = new Terrain([0], missing => reports.push(missing));
  const position = [0, 0, 0];
  world.replaceSection(position, section([1, 1, 1, 5], [5, 5, 5, 6], [9, 9, 9, 7]));
  world.mesh(position);
  assert.deepEqual(reports, [], "no report without textures");
  world.setTextures(source({ 6: cube(0) }, { nameFor: state => state === 5 ? "minecraft:test_block" : undefined }));
  for (let pass = 0; pass < 3; pass++) {
    world.mesh(position);
    world.replaceSection(position, section([1, 1, 1, 5], [5, 5, 5, 6], [9, 9, 9, 7], [0, 0, 0, 5]));
  }
  assert.deepEqual(reports.map(({ state, name }) => ({ state, name })), [
    { state: 5, name: "minecraft:test_block" },
    { state: 7, name: undefined },
  ]);
  assert.match(describeMissingTexture(reports[0]), /minecraft:test_block state 5 is unresolved in the built atlas/);
  const same = source({});
  world.setTextures(same);
  world.mesh(position);
  const count = reports.length;
  world.setTextures(null);
  world.setTextures(same);
  world.mesh(position);
  assert.equal(reports.length, count, "same atlas reattached does not repeat");
});

test("does not report air or fully culled fallbacks", () => {
  const reports = [];
  const world = new Terrain([0], missing => reports.push(missing));
  const position = [0, 0, 0];
  const cells = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) cells.push([x, y, z, x === 1 && y === 1 && z === 1 ? 9 : 7]);
  world.replaceSection(position, section(...cells));
  world.setTextures(source({ 7: cube(0) }));
  world.mesh(position);
  assert.deepEqual(reports, []);
  world.replaceSection(position, section([2, 2, 2, 9]));
  world.mesh(position);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].state, 9);
});

test("reports every registered state, and caps only unregistered IDs", () => {
  const warn = console.warn;
  const warnings = [];
  console.warn = message => warnings.push(message);
  try {
    const run = registered => {
      const reports = [];
      const world = new Terrain([0], missing => reports.push(missing));
      world.setTextures(source({}, { registered }));
      for (let base = 1; base < 1200; base += 16) {
        const position = [0, 0, 0];
        world.replaceSection(position, section(...Array.from({ length: 16 }, (_, i) => [i, 0, 0, base + i])));
        world.mesh(position);
      }
      return reports;
    };
    assert.equal(run(undefined).length, 1200);
    assert.equal(run(() => true).length, 1200);
    assert.equal(warnings.length, 0);
    assert.equal(run(() => false).length, MAX_MISSING_REPORTS);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = warn;
  }
});

test("fallback cube faces carry directional shade", () => {
  const world = new Terrain([0]);
  world.replaceSection(origin, section([4, 4, 4]));
  const vertices = world.mesh(origin);
  const expected = [0.6, 0.6, 1, 0.5, 0.8, 0.8];
  const seen = new Set();
  for (let i = 0; i < vertices.length; i += bytesPerFace) {
    const face = faceOf(normal(vertices, i));
    seen.add(face);
    for (let v = 0; v < 6; v++) {
      assert.ok(Math.abs(brightness(vertices, i + v * VERTEX_STRIDE) - expected[face]) < 1 / 255);
      assert.equal(vertices[i + v * VERTEX_STRIDE + SHADE_OFFSET + 1], 0);
    }
  }
  assert.equal(seen.size, 6);
});

test("model quads keep their baked brightness and liquids shade by face", () => {
  const world = new Terrain([0]);
  world.replaceSection(origin, section([0, 0, 0, 2]));
  world.setTextures(source({ 2: binding([quad(FACE_CORNERS[0], { brightness: 0.6 }), quad(FACE_CORNERS[4], { brightness: 1 })], [0]) }));
  const vertices = world.mesh(origin);
  assert.ok(Math.abs(brightness(vertices, 0) - 0.6) < 1 / 255);
  assert.equal(vertices[bytesPerFace + SHADE_OFFSET], 0);
  world.replaceSection(origin, section([0, 0, 0, 100]));
  world.setTextures(source({}, { liquids: { 100: { kind: "water", level: 0, still: 0, flow: 1 } } }));
  const water = world.mesh(origin, true);
  const tops = [], sides = [];
  for (let i = 0; i < water.length; i += bytesPerFace) {
    const face = faceOf(normal(water, i));
    (face === 2 ? tops : sides).push([face, brightness(water, i)]);
    assert.ok(water[i + 13] >= 2, "liquid material byte preserved");
    assert.deepEqual([...water.subarray(i + 6, i + 9)], [255, 255, 255]);
  }
  assert.ok(tops.every(([, b]) => b === 1));
  assert.ok(sides.every(([face, b]) => Math.abs(b - [0.6, 0.6, 0, 0.5, 0.8, 0.8][face]) < 1 / 255));
});
