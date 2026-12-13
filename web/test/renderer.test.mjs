import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { TerrainRenderer } = load("renderer");
const { texturePackStatus } = load("texture-pack");

const TOWARD_ORIGIN = [-1, -1, -1];
const IN_FRONT = [0.5, 0.5, -8];

function fakeCanvas(t) {
  const frames = new Map(), uploads = [], draws = [], deleted = [], enabled = new Set();
  const uniforms = [], offsets = [], blends = [], pointers = [], attribs = new Set(), scales = [], sources = [];
  const liquidFrames = [], timers = new Map();
  let nextTimer = 0;
  let nextFrame = 0, depthWrite = true, lost = false, bound, depthFunc = "LESS", ghostAlpha = 0, ghostTint = null;
  const gl = {
    drawingBufferWidth: 320, drawingBufferHeight: 240,
    COLOR_BUFFER_BIT: 1, DEPTH_BUFFER_BIT: 2,
    createShader: () => ({}), shaderSource: (_, source) => sources.push(source), uniform1f: (location, value) => { if (location === "u_positionScale") scales.push(value); if (location === "u_ghostAlpha") ghostAlpha = value; }, createProgram: () => ({}), createBuffer: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true, getUniformLocation: (_, name) => name,
    isContextLost: () => lost,
    enable: cap => enabled.add(cap), disable: cap => enabled.delete(cap),
    depthFunc: f => { depthFunc = f; }, polygonOffset: () => {}, blendFunc: (...args) => blends.push(args),
    bindBuffer: (_, buffer) => { bound = buffer; },
    deleteBuffer: buffer => deleted.push(buffer),
    bufferData: (_, data) => uploads.push({ buffer: bound, data: data.slice() }),
    depthMask: value => { depthWrite = value; },
    createTexture: () => ({}), deleteTexture: () => {}, getError: () => 0, NO_ERROR: 0,
    uniform1i: (_, value) => uniforms.push(value),
    vertexAttribPointer: (index, size, type, normalized, stride, offset) => pointers.push([index, size, stride, offset, type, normalized]),
    enableVertexAttribArray: index => attribs.add(index),
    disableVertexAttribArray: index => attribs.delete(index),
    drawArrays: (mode, first, count) => draws.push([mode, first, count, enabled.has(gl.DEPTH_TEST), depthWrite, mode === "TRIANGLES" ? uniforms.at(-1) : uniforms.at(-1), attribs.has(2), enabled.has("BLEND"), depthFunc, enabled.has("POLYGON_OFFSET_FILL"), scales.at(-1), ghostAlpha, ghostAlpha ? ghostTint : null]),
  };
  for (const name of "TEXTURE_2D TEXTURE0 RGBA UNSIGNED_BYTE NEAREST LINEAR LINEAR_MIPMAP_NEAREST TEXTURE_MAX_LEVEL CLAMP_TO_EDGE TEXTURE_MIN_FILTER TEXTURE_MAG_FILTER TEXTURE_WRAP_S TEXTURE_WRAP_T UNPACK_FLIP_Y_WEBGL UNPACK_PREMULTIPLY_ALPHA_WEBGL VERTEX_SHADER FRAGMENT_SHADER COMPILE_STATUS LINK_STATUS CULL_FACE DEPTH_TEST ARRAY_BUFFER STATIC_DRAW DYNAMIC_DRAW UNSIGNED_BYTE FLOAT SHORT TRIANGLES LINE_STRIP POINTS BLEND POLYGON_OFFSET_FILL LEQUAL LESS SRC_ALPHA ONE_MINUS_SRC_ALPHA".split(" ")) gl[name] = name;
  for (const name of "activeTexture bindTexture pixelStorei texImage2D texParameteri generateMipmap compileShader deleteShader attachShader linkProgram detachShader deleteProgram useProgram clearColor clear viewport uniformMatrix4fv".split(" ")) gl[name] = () => {};
  gl.uniform2f = () => {};
  gl.uniform3f = (_, x, y, z) => offsets.push([x, y, z]);
  gl.uniform4f = (name, ...values) => { if (name === "u_ghostTint") ghostTint = values; };
  gl.uniform4fv = (name, frames) => { if (name === "u_liquidFrames[0]") liquidFrames.push([...frames]); };
  const window = Object.assign(new EventTarget(), {
    devicePixelRatio: 1,
    setTimeout: (callback, delay) => { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const globals = {
    window,
    performance: { now: () => 0 },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : Reflect.deleteProperty(globalThis, name));
  }
  const canvas = Object.assign(new EventTarget(), { clientWidth: 320, clientHeight: 240, getContext: () => gl });
  return {
    canvas, gl, uploads, deleted, offsets, blends, enabledAttribs: () => attribs, enabledCaps: () => enabled, get depthWrite() { return depthWrite; }, scales, sources, get depthFunc() { return depthFunc; }, frames, uniforms, pointers, liquidFrames, timers,
    setLost(value) {
      lost = value;
      canvas.dispatchEvent(new Event(value ? "webglcontextlost" : "webglcontextrestored", { cancelable: true }));
    },
    draw(now = 0) {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(callback => callback(now));
      assert.equal(depthWrite, true, "restores writes for subsequent terrain and depth clears");
      assert.equal(bound, null);
      return draws.splice(0);
    },
  };
}

test("deletes evicted terrain buffers and rebuilds sections loaded again", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const position = [0, 0, 0];
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  renderer.replaceSection(position, states);
  assert.deepEqual(scene.draw().map(d => d.slice(0, 5)), [["TRIANGLES", 0, 36, true, true]]);
  const previous = scene.uploads[0].buffer;

  renderer.removeSection(position);
  assert.equal(scene.frames.size, 1);
  assert.deepEqual(scene.draw(), []);
  assert.deepEqual(scene.deleted, [previous]);
  assert.equal(scene.uploads.length, 1);

  renderer.replaceSection(position, states);
  assert.deepEqual(scene.draw().map(d => d.slice(0, 5)), [["TRIANGLES", 0, 36, true, true]]);
  assert.equal(scene.uploads.length, 2);
  assert.notEqual(scene.uploads[1].buffer, previous);
  renderer.dispose();
});

test("draws detached eye-relative paths after terrain, preserves them on context restore, and releases them", t => {
  const scene = fakeCanvas(t);
  const statuses = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], onStatus: status => statuses.push(status) });
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([1_874_999, 0, 0], states);
  const x = 29_999_984.5;
  renderer.setPose([x, 2, 1], [0, -1, 0], 0);
  const points = [[x + 1 / 256, 2, 4], [x + 2 / 256, 2, 6]];
  const paths = [{ name: "route", color: 0xFF00FF, points }, { name: "marker", color: 0x00FF00, points: [[x, 3, 5]] }];
  renderer.setPaths(paths);
  points[0][0] = 0;
  paths.pop();

  const modes = [
    ["TRIANGLES", 0, 36, true, true],
    ["LINE_STRIP", 0, 2, true, false],
    ["POINTS", 0, 3, true, false],
  ];
  assert.deepEqual(scene.draw().map(d => d.slice(0, 5)), modes);
  const initial = scene.uploads.at(-1);
  assert.deepEqual([...initial.data], [1 / 256, 0, 3, 1, 0, 1, 2 / 256, 0, 5, 1, 0, 1, 0, 1, 4, 0, 1, 0]);

  scene.setLost(true);
  renderer.setPose([x + 1 / 256, 2, 1], [0, -1, 0], 0);
  assert.equal(scene.frames.size, 0);
  scene.setLost(false);
  assert.deepEqual(statuses, ["ready", "lost", "ready"]);
  assert.deepEqual(scene.draw().map(d => d.slice(0, 5)), modes);
  const restored = scene.uploads.at(-1);
  assert.notEqual(restored.buffer, initial.buffer);
  assert.equal(restored.data[0], 0);
  assert.equal(restored.data[6], 1 / 256);

  renderer.setPaths([]);
  assert.deepEqual(scene.draw().map(d => d.slice(0, 5)), [modes[0]]);
  renderer.setPaths(paths);
  assert.equal(scene.draw().at(-1)[0], "POINTS");
  renderer.clear();
  assert.ok(scene.deleted.includes(restored.buffer));
  renderer.setPose([x, 2, 1], [0, -1, 0], 0);
  assert.deepEqual(scene.draw(), []);

  renderer.setPaths(paths);
  scene.draw();
  const last = scene.uploads.at(-1).buffer;
  renderer.dispose();
  assert.ok(scene.deleted.includes(last));
  assert.equal(scene.frames.size, 0);
});

test("textured mode is reported only after upload; overlays stay untextured; context restore re-uploads", t => {
  const scene = fakeCanvas(t);
  const flags = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], onTextureStatus: v => flags.push(v) });
  const states = new Uint16Array(4096);
  states[0] = 1;
  const atlas = { image: {}, columns: 2, rows: 1, tilesFor: state => state === 1 ? [0, 1, -1, -1, 0, 1] : undefined };
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPaths([{ name: "p", color: 0xffffff, points: [[1, 1, 1], [2, 2, 2]] }]);
  const pack = { kind: "vanilla", atlas, failures: [] };
  const menuStatus = () => texturePackStatus(pack, "settled", renderer.isTextured);
  scene.gl.getError = () => 0x0505;
  renderer.setAtlas(atlas);
  assert.deepEqual(flags, [], "initial upload failure leaves the renderer untextured");
  assert.match(menuStatus(), /WebGL.*Terrain is untextured/);
  assert.equal(scene.draw()[0][5], 0);

  scene.gl.getError = () => 0;
  renderer.setAtlas(atlas);
  assert.deepEqual(flags, [true]);
  assert.match(menuStatus(), /loaded from cdn\.jsdelivr\.net/);
  const draws = scene.draw();
  assert.equal(draws[0][5], 1);
  assert.equal(draws[1][5], 0, "path overlay is untextured");
  assert.equal(scene.pointers.some(([index]) => index >= 2), true);
  const texturedMesh = scene.uploads.findLast(u => u.data.length === 576).data;
  assert.deepEqual([...texturedMesh.subarray(11, 13)], [0, 0]);
  scene.setLost(true);
  assert.deepEqual(flags, [true, false]);
  assert.match(menuStatus(), /WebGL.*Terrain is untextured/);
  scene.setLost(false);
  assert.deepEqual(flags, [true, false, true]);
  assert.match(menuStatus(), /loaded from cdn\.jsdelivr\.net/);
  renderer.dispose();
});

test("draws texture-pack crack overlay only for a present solid block with a valid stage", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const states = new Uint16Array(4096);
  states[0] = 1;
  const stages = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const atlas = { image: {}, columns: 5, rows: 2, breakStages: stages, tilesFor: () => [0, 0, 0, 0, 0, 0] };
  const x = 100_000_000.5;
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  renderer.replaceSection([0, 0, 0], states);
  const overlays = () => scene.draw().filter(d => d[7] === true);

  renderer.setBreaking({ position: [0, 0, 0], stage: 3 });
  assert.deepEqual(overlays(), [], "untextured keeps fallback");
  renderer.setAtlas(atlas);
  let draws = scene.draw();
  assert.equal(draws.length, 2);
  assert.deepEqual(draws[1].slice(0, 5), ["TRIANGLES", 0, 36, true, false]);
  assert.equal(draws[1][8], "LEQUAL");
  assert.equal(draws[1][9], true);
  assert.equal(scene.depthFunc, "LESS", "depth func restored");
  const upload = scene.uploads.at(-1).data;
  assert.equal(upload.length, 360);
  assert.deepEqual([...upload.subarray(0, 3)], [-1, -2, -2]);
  assert.deepEqual([upload[8], upload[9]], [3, 0]);
  const buffer = scene.uploads.at(-1).buffer;

  renderer.setBreaking({ position: [0, 0, 0], stage: 9 });
  scene.draw();
  assert.deepEqual([scene.uploads.at(-1).data[8], scene.uploads.at(-1).data[9]], [4, 1], "stage switch");
  assert.equal(scene.uploads.at(-1).buffer, buffer);
  renderer.setBreaking({ position: [5, 0, 0], stage: 9 });
  assert.equal(overlays().length, 0, "no solid cell");
  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  assert.equal(overlays().length, 1);
  renderer.setBreaking(null);
  assert.equal(overlays().length, 0);
  assert.throws(() => renderer.setBreaking({ position: [0.5, 0, 0], stage: 0 }), RangeError);
  assert.throws(() => renderer.setBreaking({ position: [0, 0, 0], stage: 10 }), RangeError);

  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  renderer.setAtlas({ ...atlas, breakStages: undefined });
  assert.ok(scene.deleted.includes(buffer), "released on texture replacement");
  assert.equal(overlays().length, 0, "missing stages silent");
  renderer.setAtlas(atlas);
  scene.setLost(true);
  scene.setLost(false);
  assert.equal(overlays().length, 1, "target survives context restore");
  renderer.clear();
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  assert.equal(overlays().length, 0, "clear resets target");
  renderer.dispose();
});

test("reports whether the pack crack overlay is actually drawn", t => {
  const scene = fakeCanvas(t);
  const seen = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], onBreakingDrawn: v => seen.push(v) });
  const states = new Uint16Array(4096);
  states[0] = 1;
  const atlas = { image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0] };
  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  renderer.setAtlas(atlas);
  assert.deepEqual(seen, [], "nothing reported before a draw");
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  scene.draw();
  assert.deepEqual(seen, [true]);
  renderer.setBreaking({ position: [7, 0, 0], stage: 1 });
  scene.draw();
  assert.deepEqual(seen, [true, false], "skipped target");
  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  scene.draw();
  scene.setLost(true);
  assert.deepEqual(seen, [true, false, true, false], "loss clears");
  scene.setLost(false);
  scene.draw();
  assert.equal(seen.at(-1), true);
  renderer.setAtlas({ ...atlas, breakStages: undefined });
  scene.draw();
  assert.equal(seen.at(-1), false, "missing stages");
  renderer.setAtlas(atlas);
  scene.draw();
  renderer.dispose();
  assert.equal(seen.at(-1), false);
});

test("crack overlay omits faces shared with solid neighbors and reports false when fully enclosed", t => {
  const scene = fakeCanvas(t);
  const seen = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], onBreakingDrawn: v => seen.push(v) });
  const index = (x, y, z) => x + 16 * (z + 16 * y);
  const states = new Uint16Array(4096);
  states[index(1, 1, 1)] = 1;
  states[index(2, 1, 1)] = 1;
  const atlas = { image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0] };
  renderer.setPose([1.5, 1.5, 1.5], [1, 0, 0], 0);
  renderer.replaceSection([0, 0, 0], states);
  renderer.setAtlas(atlas);
  renderer.setBreaking({ position: [1, 1, 1], stage: 2 });
  const draws = scene.draw().filter(d => d[7] === true);
  assert.equal(draws[0][2], 30);
  assert.equal(scene.uploads.at(-1).data.length, 300);
  assert.deepEqual(seen, [true]);

  for (const [x, y, z] of [[0, 1, 1], [1, 0, 1], [1, 2, 1], [1, 1, 0], [1, 1, 2]]) states[index(x, y, z)] = 1;
  renderer.replaceSection([0, 0, 0], states);
  assert.equal(scene.draw().filter(d => d[7] === true).length, 0);
  assert.deepEqual(seen, [true, false]);
  renderer.dispose();
});

test("terrain positions divide by the packed scale; breaking overlay and paths stay unscaled", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  renderer.replaceSection([0, 0, 0], states);
  renderer.setAtlas({ image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0] });
  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  renderer.setPaths([{ name: "p", color: 0xffffff, points: [[1, 1, 1], [2, 2, 2]] }]);
  const draws = scene.draw();
  assert.deepEqual(draws.map(d => [d[0], d[7], d[10]]), [
    ["TRIANGLES", false, 64], ["TRIANGLES", true, 1], ["LINE_STRIP", false, 1], ["POINTS", false, 1],
  ]);
  const [vertex] = scene.sources;
  assert.match(vertex, /uniform float u_positionScale;/);
  assert.match(vertex, /a_position \/ u_positionScale \+ u_offset/);
  renderer.dispose();
});

test("cutout terrain discards transparent texels, legacy tiles fall back to solid color; overlay branch stays", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const fragment = scene.sources[1];
  const terrainBranch = fragment.slice(fragment.indexOf("if (u_textured && v_tile.x < 254.5)"));
  assert.match(terrainBranch, /if \(sampled\.a < 0\.5\) \{\s+if \(v_material == 1\.0\) discard;\s+return vec4\(v_color \* v_shade, 1\.0\);\s+\}\s+return vec4\(sampled\.rgb \* v_shade, 1\.0\);\s+\}\s+return vec4\(v_color \* v_shade, 1\.0\);/);
  assert.match(terrainBranch, /if \(u_water\) \{\s+if \(sampled\.a < 0\.004\) discard;/);
  assert.match(fragment, /color = surface\(\);\s+if \(v_mark > 0\.5\) color\.rgb = mix\(color\.rgb, vec3\(1, 0\.15, 0\.1\), 0\.6\);\s+if \(u_ghostAlpha > 0\.0\) color = vec4\(mix\(color\.rgb, u_ghostTint\.rgb, u_ghostTint\.a\), u_ghostAlpha\);/);
  assert.match(fragment, /if \(!u_textured \|\| v_tile\.x > 254\.5\) discard;[\s\S]*if \(stage\.a < 0\.004\) discard;/);
  renderer.dispose();
});

test("crack overlay needs an opaque target and ignores non-opaque neighbors", t => {
  const scene = fakeCanvas(t);
  const seen = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], onBreakingDrawn: v => seen.push(v) });
  const index = (x, y, z) => x + 16 * (z + 16 * y);
  const states = new Uint16Array(4096);
  states[index(1, 1, 1)] = 1;
  states[index(2, 1, 1)] = 2;
  const models = { 1: undefined, 2: "leaves" };
  const atlas = { image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0], modelFor: s => models[s] };
  renderer.setPose([1.5, 1.5, 1.5], [1, 0, 0], 0);
  renderer.replaceSection([0, 0, 0], states);
  renderer.setAtlas(atlas);
  renderer.setBreaking({ position: [1, 1, 1], stage: 2 });
  assert.equal(scene.draw().find(d => d[7] === true)[2], 36, "leaves neighbor does not hide the face");
  renderer.setBreaking({ position: [2, 1, 1], stage: 2 });
  assert.equal(scene.draw().filter(d => d[7] === true).length, 0, "leaves target gets no cube overlay");
  assert.equal(seen.at(-1), false);
  renderer.setAtlas({ ...atlas, modelFor: s => s === 1 ? "mesh" : models[s], opaqueFor: s => s === 1 });
  renderer.setBreaking({ position: [1, 1, 1], stage: 2 });
  assert.equal(scene.draw().find(d => d[7] === true)[2], 36, "verified opaque mesh gets the crack overlay");
  renderer.setAtlas({ ...atlas, modelFor: () => "mesh", opaqueFor: () => true });
  assert.equal(scene.draw().find(d => d[7] === true)[2], 30, "opaque mesh neighbor hides the shared crack face");
  renderer.dispose();
});

test("terrain uses packed 16-byte short vertices with cutout, shade and mark attributes that overlays and paths never see", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  renderer.replaceSection([0, 0, 0], states);
  renderer.setAtlas({ image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0] });
  renderer.setBreaking({ position: [0, 0, 0], stage: 1 });
  renderer.setPaths([{ name: "p", color: 0xffffff, points: [[1, 1, 1], [2, 2, 2]] }]);
  scene.draw();
  const terrain = scene.pointers.slice(0, 7);
  assert.deepEqual(terrain, [
    [0, 3, 16, 0, "SHORT", false], [1, 3, 16, 6, "UNSIGNED_BYTE", true], [2, 2, 16, 9, "UNSIGNED_BYTE", false],
    [3, 2, 16, 11, "UNSIGNED_BYTE", false], [4, 1, 16, 13, "UNSIGNED_BYTE", false], [5, 1, 16, 14, "UNSIGNED_BYTE", true],
    [6, 1, 16, 15, "UNSIGNED_BYTE", false],
  ]);
  const later = scene.pointers.slice(7);
  assert.ok(later.every(([index, , stride]) => index < 4 && stride !== 16), "break and path vertices stay float");
  assert.equal(scene.enabledAttribs().has(4), false, "cutout attribute is disabled after the frame");
  assert.equal(scene.enabledAttribs().has(5), false, "shade attribute is disabled after the frame");
  assert.equal(scene.enabledAttribs().has(6), false, "mark attribute is disabled after the frame");
  renderer.dispose();
});

test("water is a second blended pass: back to front, depth tested, no depth writes, state restored", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const solid = new Uint16Array(4096), wet = new Uint16Array(4096);
  solid[0] = 1;
  wet[0] = 2;
  const atlas = {
    image: {}, columns: 5, rows: 2, breakStages: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], tilesFor: () => [0, 0, 0, 0, 0, 0],
    modelFor: state => state === 2 ? "water" : undefined,
  };
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  renderer.replaceSection([0, 0, 0], solid);
  renderer.replaceSection([0, 0, 1], wet);
  renderer.replaceSection([0, 0, 3], wet);
  renderer.setAtlas(atlas);
  renderer.setBreaking({ position: [0, 0, 0], stage: 2 });
  renderer.setPaths([{ name: "p", color: 0xffffff, points: [[1, 1, 1], [2, 2, 2]] }]);
  const draws = scene.draw();
  const kinds = draws.map(d => [d[0], d[3], d[4], d[7]]);
  assert.deepEqual(kinds, [
    ["TRIANGLES", true, true, false],
    ["TRIANGLES", true, false, true],
    ["TRIANGLES", true, false, true],
    ["TRIANGLES", true, false, true],
    ["LINE_STRIP", true, false, false],
    ["POINTS", true, false, false],
  ]);
  assert.equal(draws[1][8], "LEQUAL", "crack overlay precedes water");
  assert.equal(draws[2][5], 1);
  assert.equal(draws[2][2], draws[3][2]);
  assert.deepEqual(scene.offsets.map(o => o[2]), [8, 0, 8, 0], "one region offset per pass; both water sections share a region");
  assert.ok(draws[2][1] > draws[3][1], "far water section draws before the near one");
  assert.deepEqual(scene.blends.at(-1), ["SRC_ALPHA", "ONE_MINUS_SRC_ALPHA"]);
  assert.equal(scene.depthWrite, true);
  assert.equal(scene.enabledCaps().has("BLEND"), false);

  renderer.replaceSection([0, 0, 3], null);
  const before = scene.uploads.length;
  const remaining = scene.draw();
  assert.ok(scene.uploads.length > before, "the shared region is rebuilt without the evicted section");
  assert.equal(remaining.filter(d => d[7] === true && d[4] === false).length, 2, "crack and the remaining water draw");
  scene.setLost(true);
  scene.setLost(false);
  assert.equal(scene.draw().filter(d => d[7] === true && d[4] === false).length, 2, "crack and remaining water survive context restore");
  renderer.dispose();
  assert.ok(scene.deleted.length >= 4);
});

test("water draws nothing without textures or water models", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const wet = new Uint16Array(4096);
  wet[0] = 2;
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  renderer.replaceSection([0, 0, 0], wet);
  assert.deepEqual(scene.draw().map(d => d.slice(0, 2)), [["TRIANGLES", 0]]);
  renderer.dispose();
});

test("animates pack water and lava tiles without reuploading meshes; lava writes depth", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  const states = new Uint16Array(4096);
  states[0] = 2;
  states[4] = 3;
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  renderer.setAtlas({
    image: {}, columns: 4, rows: 2,
    modelFor: state => state === 2 ? "water" : state === 3 ? "lava" : undefined,
    tilesFor: state => state === 2 ? [1, 1, 0, 0, 1, 1] : [3, 3, 2, 2, 3, 3],
    animations: { waterStill: [[0, 2], [4, 1]], waterFlow: [[1, 1], [5, 3]], lavaStill: [[2, 3], [6, 2]], lavaFlow: [[3, 4], [7, 1]] },
  });
  renderer.replaceSection([0, 0, 0], states);
  const draws = scene.draw(0);
  assert.deepEqual(draws.map(d => [d[4], d[7]]), [[true, false], [false, true]], "lava opaque, water blended");
  assert.deepEqual(scene.liquidFrames.at(-1), [0, 0, 0, 0, 1, 0, 1, 0, 2, 0, 2, 0, 3, 0, 3, 0]);
  assert.equal(scene.timers.size, 1);
  assert.equal([...scene.timers.values()][0].delay, 50);
  const uploads = scene.uploads.length;
  [...scene.timers.values()][0].callback();
  scene.draw(151);
  assert.deepEqual(scene.liquidFrames.at(-1), [0, 0, 0, 0, 1, 0, 1, 1, 2, 0, 2, 1, 3, 0, 3, 0]);
  assert.equal(scene.uploads.length, uploads);
  scene.setLost(true);
  assert.equal(scene.timers.size, 0);
  scene.setLost(false);
  scene.draw(200);
  assert.deepEqual(scene.liquidFrames.at(-1).slice(12), [3, 0, 3, 1]);
  renderer.removeSection([0, 0, 0]);
  scene.draw(201);
  assert.equal(scene.timers.size, 0);
  renderer.dispose();
});

function vertices(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Array.from({ length: data.length / 16 }, (_, i) => ({
    position: [0, 2, 4].map(offset => view.getInt16(i * 16 + offset, true) / 64),
    mark: data[i * 16 + 15],
  }));
}

function markedBounds(data) {
  const marked = vertices(data).filter(v => v.mark).map(v => v.position);
  if (!marked.length) return null;
  return [Math.min, Math.max].map(pick => [0, 1, 2].map(axis => pick(...marked.map(p => p[axis]))));
}

test("tints conflicting blocks with their real geometry inside a lava pool and on connected panes", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  renderer.setAtlas({
    image: {}, columns: 4, rows: 4, tilesFor: () => [0, 0, 0, 0, 0, 0],
    modelFor: state => state === 2 ? "lava" : state === 5 ? "pane" : undefined,
    variantFor: state => state === 5 ? 10 : 0,
  });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const real = new Uint16Array(4096);
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) real[x + 16 * z] = 2;
  for (let x = 5; x < 8; x++) real[x] = 5;
  renderer.replaceSection([0, 0, 0], real);
  scene.draw();
  const plain = vertices(scene.uploads.at(-1).data);

  const lavaCenter = 1 + 16;
  const paneCenter = 6;
  const ghosts = new Uint16Array(4096).fill(0xFFFF);
  ghosts[lavaCenter] = 1;
  ghosts[paneCenter] = 1;
  renderer.setGhosts([0, 0, 0], ghosts);
  assert.deepEqual(scene.draw().filter(d => d[11] > 0), [], "conflicts add no overlay");
  const tinted = vertices(scene.uploads.at(-1).data);
  assert.deepEqual(tinted.map(v => v.position), plain.map(v => v.position), "the real mesh keeps its geometry");

  const surface = Math.max(...plain.filter(v => v.position[0] <= 3 && v.position[2] <= 3).map(v => v.position[1]));
  assert.ok(surface > 0.85 && surface < 1, "pool surface is below a full block");
  const lava = tinted.filter(v => v.mark && v.position[2] >= 1);
  assert.ok(lava.every(({ position: [x, , z] }) => x >= 1 && x <= 2 && z >= 1 && z <= 2), "only the planned lava cell is tinted");
  assert.equal(Math.max(...lava.map(v => v.position[1])), surface, "the tinted lava cell is the pool surface");
  assert.ok(lava.every(v => v.position[1] === 0 || v.position[1] === surface), "no sides inside the pool");
  const pane = tinted.filter(v => v.mark && v.position[2] < 1);
  assert.ok(pane.length > 0);
  assert.deepEqual([Math.min(...pane.map(v => v.position[0])), Math.max(...pane.map(v => v.position[0]))], [6, 7], "the tinted pane keeps both arms");

  renderer.setGhosts([0, 0, 0], null);
  scene.draw();
  assert.equal(markedBounds(scene.uploads.at(-1).data), null);
  renderer.dispose();
});

test("animates ghost-only water", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  renderer.setAtlas({
    image: {}, columns: 4, rows: 2, tilesFor: () => [1, 1, 0, 0, 1, 1],
    modelFor: state => state === 2 ? "water" : undefined,
    animations: { waterStill: [[0, 2], [4, 1]], waterFlow: [[1, 1], [5, 3]] },
  });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const ghosts = new Uint16Array(4096).fill(0xFFFF);
  ghosts[0] = 2;
  renderer.setGhosts([0, 0, 0], ghosts);
  scene.draw(0);
  assert.deepEqual(scene.liquidFrames.at(-1).slice(0, 8), [0, 0, 0, 0, 1, 0, 1, 0]);
  assert.equal(scene.timers.size, 1);
  [...scene.timers.values()][0].callback();
  scene.draw(151);
  assert.deepEqual(scene.liquidFrames.at(-1).slice(0, 8), [0, 0, 0, 0, 1, 0, 1, 1]);
  renderer.dispose();
});

test("draws ghosts translucently after terrain and hides cells already built", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const real = new Uint16Array(4096);
  real[0] = 1;
  real[2] = 4;
  renderer.replaceSection([0, 0, 0], real);
  const ghosts = new Uint16Array(4096).fill(0xFFFF);
  ghosts[0] = 1;
  ghosts[2] = 3;
  ghosts[1000] = 3;
  renderer.setGhosts([0, 0, 0], ghosts);
  const ghostDraws = draws => draws.filter(d => d[11] > 0).map(d => [d[2], d[4], d[7], d[9], d[12][0]]);
  const first = scene.draw();
  assert.equal(first[0][11], 0, "terrain is drawn opaque first");
  assert.deepEqual(ghostDraws(first), [[36, false, true, true, 0.55]]);
  assert.deepEqual(markedBounds(scene.uploads[0].data), [[2, 0, 0], [3, 1, 1]], "the conflicting real block is tinted");

  real[2] = 3;
  renderer.replaceSection([0, 0, 0], real);
  assert.deepEqual(ghostDraws(scene.draw()), [[36, false, true, true, 0.55]]);
  assert.equal(markedBounds(scene.uploads.at(-1).data), null);

  renderer.setGhosts([0, 0, 0], null);
  assert.deepEqual(ghostDraws(scene.draw()), []);
  renderer.setGhosts([0, 0, 0], ghosts);
  renderer.clear();
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  assert.deepEqual(ghostDraws(scene.draw()), []);
  renderer.dispose();
});

test("draws water ghosts with the water shading once textures load", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] });
  renderer.setAtlas({ image: {}, columns: 4, rows: 4, tilesFor: () => [0, 0, 0, 0, 0, 0], modelFor: state => state === 3 ? "water" : undefined, variantFor: () => 0 });
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  const ghosts = new Uint16Array(4096).fill(0xFFFF);
  ghosts[0] = 3;
  renderer.setGhosts([0, 0, 0], ghosts);
  const drawn = scene.draw().filter(d => d[11] > 0);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0][5], 1, "water mode on for the water ghost");
  assert.ok(drawn[0][2] > 0);
  renderer.dispose();
});

test("camera movement schedules only intermediate frames; manual play, visibility, and reset snap", t => {
  const scene = fakeCanvas(t);
  let now = 0;
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], clock: () => now });
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([0, 0, -8], [0, 0, 1], 0);
  scene.draw();
  assert.equal(scene.frames.size, 0);
  renderer.setPose([0, 0, -8], [0, 0, 1], 0);
  assert.equal(scene.frames.size, 0, "unchanged poses leave an idle scene asleep");
  now = 100;
  renderer.setPose([2, 0, -8], [0, 0, 1], 0);
  now = 150;
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -1);
  assert.equal(scene.frames.size, 1);
  now = 200;
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -2);
  assert.equal(scene.frames.size, 0, "stops after interpolation completes");
  now = 300;
  renderer.setPose([4, 0, -8], [0, 0, 1], 0);
  renderer.setManual(true);
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -4);
  assert.equal(scene.frames.size, 0);
  now = 400;
  renderer.setPose([5, 0, -8], [0, 0, 1], 0);
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -5);
  renderer.setManual(false);
  now = 500;
  renderer.setPose([6, 0, -8], [0, 0, 1], 0);
  renderer.snapCamera();
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -6);
  assert.equal(scene.frames.size, 0);
  renderer.clear();
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([1, 0, -8], [0, 0, 1], 0);
  scene.draw(now);
  assert.equal(scene.offsets.at(-1)[0], -1);
  renderer.dispose();
});

function reduceResolution(scene) {
  let now = 0;
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], clock: () => now });
  renderer.setPose([0, 0, -8], [0, 0, 1], 0);
  scene.draw(now);
  for (let step = 1; step <= 110; step++) {
    now = step * 50;
    renderer.setPose([step, 0, -8], [0, 0, 1], 0);
    scene.draw(now);
  }
  renderer.snapCamera();
  scene.draw(now += 50);
  assert.equal(scene.canvas.width, scene.canvas.clientWidth / 2, "sustained slow movement reaches the minimum scale");
  assert.equal(scene.frames.size, 0);
  assert.equal(scene.timers.size, 1);
  return { renderer, now };
}

test("an idle reduced-resolution scene recovers to native scale with bounded redraws, then sleeps", t => {
  const scene = fakeCanvas(t);
  const { renderer, now } = reduceResolution(scene);
  for (let step = 1; step <= 5; step++) {
    assert.equal(scene.frames.size, 0, "recovery does not poll animation frames");
    const [id, timer] = [...scene.timers][0];
    assert.equal(timer.delay, 2000);
    scene.timers.delete(id);
    timer.callback();
    assert.equal(scene.frames.size, 1);
    scene.draw(now + step * 2000);
    assert.equal(scene.canvas.width, Math.round(scene.canvas.clientWidth * (0.5 + step * 0.1)));
    assert.equal(scene.timers.size, step === 5 ? 0 : 1);
  }
  assert.equal(scene.frames.size, 0);
  renderer.snapCamera();
  scene.draw(now + 12000);
  assert.equal(scene.timers.size, 0, "ordinary idle redraws at native scale never start a timer");
  renderer.dispose();
});

for (const lifecycle of ["clear", "loss", "dispose"]) {
  test(`quality recovery timers are cancelled on ${lifecycle}`, t => {
    const scene = fakeCanvas(t);
    const { renderer, now } = reduceResolution(scene);
    if (lifecycle === "loss") scene.setLost(true);
    else renderer[lifecycle]();
    assert.equal(scene.timers.size, 0);
    if (lifecycle === "loss") scene.setLost(false);
    scene.draw(now + 2000);
    assert.equal(scene.timers.size, 0);
    assert.equal(scene.frames.size, 0);
    renderer.dispose();
  });
}

test("mesh work crossing a camera deadline still schedules the final authoritative pose", t => {
  const scene = fakeCanvas(t);
  let now = 0;
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], clock: () => now });
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([0, 0, -8], [0, 0, 1], 0);
  scene.draw();
  now = 100;
  renderer.setPose([2, 0, -8], [0, 0, 1], 0);
  states[2] = 1;
  renderer.replaceSection([0, 0, 0], states);
  const upload = scene.gl.bufferData;
  scene.gl.bufferData = (...args) => { upload(...args); now += 100; };
  now = 150;
  scene.draw();
  assert.equal(scene.offsets.at(-1)[0], -1);
  assert.equal(scene.frames.size, 1, "the sampled pose still needs its final frame even after a slow mesh");
  scene.draw();
  assert.equal(scene.offsets.at(-1)[0], -2);
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
});

test("mesh jobs are bounded, coalesced, removed promptly, and never keep idle frames alive", t => {
  const scene = fakeCanvas(t);
  let now = 0;
  const upload = scene.gl.bufferData;
  scene.gl.bufferData = (...args) => { upload(...args); now += 5; };
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], clock: () => now, meshBudgetMs: 4 });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  for (const z of [0, 4, 8, 12]) renderer.replaceSection([0, 0, z], states);
  scene.draw();
  assert.equal(renderer.meshWork.jobs, 1);
  assert.equal(renderer.meshWork.outstanding, 3);
  assert.equal(renderer.meshWork.overruns, 1);
  assert.equal(renderer.meshWork.maxJobMs, 5, "the upload is included in the budget");
  assert.equal(renderer.meshWork.uploadBytes, 576);
  const firstBuffer = scene.uploads[0].buffer;
  renderer.removeSection([0, 0, 0]);
  renderer.removeSection([0, 0, 12]);
  const latest = states.slice();
  latest[2] = 1;
  renderer.replaceSection([0, 0, 4], latest);
  latest[4] = 1;
  renderer.replaceSection([0, 0, 4], latest);
  scene.draw();
  assert.ok(scene.deleted.includes(firstBuffer), "unloaded buffers disappear before queued replacements finish");
  assert.equal(renderer.meshWork.jobs, 1);
  assert.equal(renderer.meshWork.outstanding, 1);
  assert.equal(scene.uploads.at(-1).data.length, 3 * 576, "coalesced job builds the newest state");
  scene.draw();
  assert.equal(renderer.meshWork.outstanding, 0);
  assert.equal(scene.frames.size, 0);
  renderer.clear();
  scene.draw();
  assert.equal(renderer.meshWork.outstanding, 0);
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
});

test("replaces solid and water together and keeps drawing the old pair until the replacement job runs", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], meshBudgetMs: 0 });
  renderer.setManual(true);
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  renderer.setAtlas({ image: {}, columns: 1, rows: 1, tilesFor: () => [0, 0, 0, 0, 0, 0], modelFor: state => state === 2 ? "water" : undefined });
  const states = new Uint16Array(4096);
  states[0] = 1;
  states[2] = 2;
  renderer.replaceSection([0, 0, 0], states);
  const vertices = draws => [false, true].map(blended => draws.filter(d => d[7] === blended && d[0] === "TRIANGLES").reduce((sum, d) => sum + d[2], 0));
  const first = vertices(scene.draw());
  assert.equal(scene.uploads.length, 2, "both passes are one job even with zero budget");
  assert.ok(first[0] > 0 && first[1] > 0);
  const edited = states.slice();
  edited[4] = 1;
  edited[6] = 2;
  renderer.replaceSection([0, 0, 0], edited);
  const other = new Uint16Array(4096);
  other[0] = 1;
  renderer.replaceSection([0, 0, 3], other);
  renderer.setPose([0.5, 0.5, 70], [0, 0, -1], 0);
  assert.deepEqual(vertices(scene.draw()), [first[0] + 36, first[1]], "the nearer new section meshes first; the old pair stays visible");
  assert.equal(renderer.meshWork.outstanding, 1);
  assert.deepEqual(vertices(scene.draw()), [first[0] * 2 + 36, first[1] * 2]);
  assert.equal(scene.uploads.length, 5);
  assert.equal(renderer.meshWork.outstanding, 0);
  renderer.dispose();
});

test("queued meshes rebuild against atlas replacements and context recovery, and reset cancels them", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], meshBudgetMs: 0 });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  for (const z of [0, 2, 4]) renderer.replaceSection([0, 0, z], states);
  scene.draw();
  assert.equal(renderer.meshWork.outstanding, 2);
  renderer.setAtlas({ image: {}, columns: 2, rows: 1, tilesFor: () => [1, 1, 1, 1, 1, 1] });
  scene.draw();
  assert.equal(scene.uploads.at(-1).data[11], 1);
  scene.setLost(true);
  assert.equal(scene.frames.size, 0);
  scene.setLost(false);
  for (let i = 0; i < 3; i++) scene.draw();
  assert.equal(renderer.meshWork.outstanding, 0);
  assert.equal(scene.frames.size, 0);
  assert.ok(scene.uploads.slice(-3).every(upload => upload.data[11] === 1));
  states[2] = 1;
  for (const z of [0, 2, 4]) renderer.replaceSection([0, 0, z], states);
  scene.draw();
  renderer.clear();
  const uploads = scene.uploads.length;
  scene.draw();
  assert.equal(scene.uploads.length, uploads);
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
});

test("readiness reports a presented posed frame once per world and recovery, including empty and fallback scenes", t => {
  const scene = fakeCanvas(t);
  let presented = 0;
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0] }, () => presented++);
  scene.draw();
  assert.equal(presented, 0, "GL initialization alone is not a scene");
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  scene.draw();
  assert.equal(presented, 0, "metadata and pose alone are not a terrain sample");
  renderer.removeSection([0, 0, 0]);
  renderer.snapCamera();
  scene.draw();
  assert.equal(presented, 0, "an unloaded record does not establish an empty world");
  renderer.replaceSection([0, 0, 0], null);
  assert.equal(scene.frames.size, 1, "a first explicit air sample wakes the otherwise unchanged scene");
  scene.draw();
  assert.equal(presented, 1, "a valid empty world is usable");
  renderer.snapCamera();
  scene.draw();
  assert.equal(presented, 1);
  scene.setLost(true);
  scene.setLost(false);
  scene.draw();
  assert.equal(presented, 2);
  renderer.clear();
  scene.draw();
  assert.equal(presented, 2);
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  assert.ok(scene.draw().length > 0);
  assert.equal(presented, 3, "flat-color terrain does not wait for an atlas");
  renderer.clear();
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  scene.draw();
  assert.equal(presented, 3, "world reset requires a new terrain sample");
  renderer.replaceSection([0, 0, 0], new Uint16Array(4096));
  scene.draw();
  assert.equal(presented, 4, "an explicit all-air state array also establishes an empty world");
  renderer.dispose();
});

function meshingWorker() {
  const { meshRequest, restoreTextures } = load("mesh-worker-protocol");
  let textures = null;
  return {
    requests: [], terminated: false, onmessage: null, onerror: null, onmessageerror: null,
    postMessage(message) {
      if ("textures" in message) textures = restoreTextures(structuredClone(message.textures));
      else this.requests.push(structuredClone(message));
    },
    terminate() { this.terminated = true; },
    reply() {
      const request = this.requests.shift();
      this.onmessage?.({ data: meshRequest(request, textures) });
    },
  };
}

test("worker dispatch sleeps until completion and rejects stale target and neighbor meshes", t => {
  const scene = fakeCanvas(t);
  const worker = meshingWorker();
  let presented = 0;
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], workerFactory: () => worker }, () => presented++);
  t.after(() => renderer.dispose());
  renderer.setPose([2, 2, 2], [1, 0, 0], -90);
  const states = new Uint16Array(4096);
  states[15] = 1;
  renderer.replaceSection([0, 0, 0], states);
  assert.deepEqual(scene.draw(), []);
  assert.equal(presented, 0);
  assert.equal(worker.requests.length, 1);
  assert.equal(renderer.meshWork.outstanding, 1);
  assert.equal(scene.frames.size, 0, "worker work does not poll RAF");
  states[14] = 1;
  renderer.replaceSection([0, 0, 0], states);
  scene.draw();
  assert.equal(worker.requests.length, 1, "only one job in flight");
  worker.reply();
  assert.equal(scene.frames.size, 1);
  assert.deepEqual(scene.draw(), [], "stale result never reaches the GPU");
  assert.equal(worker.requests.length, 1);
  worker.reply();
  assert.equal(scene.draw()[0][2], 60);
  assert.equal(presented, 1);
  assert.equal(scene.frames.size, 0);
  const neighbor = new Uint16Array(4096);
  neighbor[0] = 1;
  renderer.replaceSection([1, 0, 0], neighbor);
  scene.draw();
  renderer.removeSection([1, 0, 0]);
  worker.reply();
  scene.draw();
  while (worker.requests.length) { worker.reply(); scene.draw(); }
  assert.equal(scene.draw().length, 0);
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
  assert.equal(worker.terminated, true);
});

test("worker dispatch charges snapshot and message costs to the frame budget", t => {
  const scene = fakeCanvas(t);
  const worker = meshingWorker();
  let now = 0;
  const post = worker.postMessage.bind(worker);
  worker.postMessage = message => { post(message); if (message.id) now += 5; };
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], workerFactory: () => worker, clock: () => now, meshBudgetMs: 4 });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  for (let z = 0; z < 4; z++) renderer.replaceSection([0, 0, z], states);
  scene.draw();
  assert.equal(worker.requests.length, 1);
  assert.equal(renderer.meshWork.maxJobMs, 5);
  assert.equal(renderer.meshWork.overruns, 1);
  assert.equal(renderer.meshWork.outstanding, 4);
  renderer.dispose();
});

test("continuous edits cannot starve a section behind stale worker results", t => {
  const scene = fakeCanvas(t);
  const worker = meshingWorker();
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], workerFactory: () => worker });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([0, 0, 0], states);
  scene.draw();
  for (let i = 1; i <= 2; i++) {
    states[i] = 1;
    renderer.replaceSection([0, 0, 0], states);
    worker.reply();
    scene.draw();
  }
  assert.equal(scene.uploads.length, 1);
  assert.equal(scene.uploads[0].data.length, 84 * 16);
  assert.equal(renderer.meshWork.outstanding, 0);
  renderer.dispose();
});

test("a malformed reply falls back for the entire in-flight group", t => {
  const scene = fakeCanvas(t);
  const worker = meshingWorker();
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], workerFactory: () => worker, meshBudgetMs: 1000 });
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  for (let z = 0; z < 3; z++) renderer.replaceSection([0, 0, z], states);
  scene.draw();
  assert.equal(worker.requests.length, 3);
  worker.onmessage({data:{id:worker.requests[0].id, vertices:[new Uint8Array(1),null], cpuMs:1, missing:[]}});
  assert.equal(scene.draw()[0][2], 108);
  assert.equal(scene.uploads.length, 1);
  assert.equal(renderer.meshWork.outstanding, 0);
  renderer.dispose();
});

test("worker errors fall back to bounded synchronous meshing and lifecycle cancels old work", t => {
  const scene = fakeCanvas(t);
  const workers = [];
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], workerFactory: () => {
    const worker = meshingWorker(); workers.push(worker); return worker;
  } });
  t.after(() => renderer.dispose());
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  const states = new Uint16Array(4096);
  states[0] = 1;
  renderer.replaceSection([0, 0, 0], states);
  scene.draw();
  const late = workers[0].onmessage;
  renderer.clear();
  assert.equal(workers[0].terminated, true);
  late({ data: { id: 1 } });
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose([2, 2, 2], TOWARD_ORIGIN, 0);
  scene.draw();
  assert.equal(workers.length, 2);
  scene.setLost(true);
  assert.equal(workers[1].terminated, true);
  assert.equal(scene.frames.size, 0);
  scene.setLost(false);
  scene.draw();
  assert.equal(workers.length, 3);
  workers[2].onerror({});
  assert.equal(workers[2].terminated, true);
  assert.equal(scene.frames.size, 1);
  assert.equal(scene.draw()[0][2], 36);
  assert.equal(renderer.meshWork.outstanding, 0);
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
});

test("frustum culling skips hidden sections and merges adjacent sections of one region into one draw", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], meshBudgetMs: 1e9 });
  const states = new Uint16Array(4096);
  states[0] = 1;
  for (const section of [[0, 0, 0], [0, 0, 1], [0, 0, 4], [0, 0, -4], [20, 0, 0]]) renderer.replaceSection(section, states);
  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  const summary = draws => draws.map(d => [d[1], d[2]]);
  assert.deepEqual(summary(scene.draw()), [[0, 72], [0, 36]], "adjacent sections share one draw; the next region draws on its own");
  assert.deepEqual(scene.offsets, [[-0.5, -0.5, 8], [-0.5, -0.5, 72]], "one eye-relative offset per visible region");
  assert.equal(new Set(scene.uploads.map(upload => upload.buffer)).size, 4, "hidden sections still upload with their region");

  scene.offsets.length = 0;
  renderer.setPose([320.5, 0.5, -8], [0, 0, 1], 0);
  renderer.snapCamera();
  assert.deepEqual(summary(scene.draw()), [[0, 36]], "only the section in view draws");
  assert.deepEqual(scene.offsets, [[-0.5, -0.5, 8]]);

  renderer.setPose([0.5, 0.5, -8], [0, 0, -1], 0);
  renderer.snapCamera();
  assert.deepEqual(summary(scene.draw()), [[0, 36]], "turned around, only the section behind the original view draws");
  assert.equal(scene.frames.size, 0);
  renderer.dispose();
});

test("liquid animation timers only run while a liquid section is in view", t => {
  const scene = fakeCanvas(t);
  const renderer = new TerrainRenderer(scene.canvas, { airStateIds: [0], meshBudgetMs: 1e9 });
  renderer.setAtlas({
    image: {}, columns: 4, rows: 2,
    modelFor: state => state === 2 ? "water" : undefined,
    tilesFor: () => [1, 1, 0, 0, 1, 1],
    animations: { waterStill: [[0, 2], [4, 1]], waterFlow: [[1, 1], [5, 3]], lavaStill: [[2, 3], [6, 2]], lavaFlow: [[3, 4], [7, 1]] },
  });
  const states = new Uint16Array(4096);
  states[0] = 2;
  renderer.replaceSection([0, 0, 0], states);
  renderer.setPose(IN_FRONT, [0, 0, -1], 0);
  assert.deepEqual(scene.draw(0), []);
  assert.equal(scene.timers.size, 0, "a hidden liquid does not wake the renderer");
  assert.ok(scene.liquidFrames.at(-1).every(value => value === 255));
  assert.equal(scene.frames.size, 0);

  renderer.setPose(IN_FRONT, [0, 0, 1], 0);
  renderer.snapCamera();
  assert.equal(scene.draw(0).length, 1);
  assert.equal(scene.timers.size, 1);
  assert.equal([...scene.timers.values()][0].delay, 50);

  renderer.setPose(IN_FRONT, [0, 0, -1], 0);
  renderer.snapCamera();
  assert.deepEqual(scene.draw(10), []);
  assert.equal(scene.timers.size, 0, "turning away cancels the pending timer");
  assert.ok(scene.liquidFrames.at(-1).every(value => value === 255));
  renderer.dispose();
});
