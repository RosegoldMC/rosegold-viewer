import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { emitModel, modelGeometry, modelTransform, poseRotations, shade } = load("entity-geometry");
const { EntityLayer } = load("entity-layer");

function transformed(matrix, p, w) {
  return [0, 1, 2].map(axis => matrix[axis] * p[0] + matrix[4 + axis] * p[1] + matrix[8 + axis] * p[2] + matrix[12 + axis] * w);
}

test("cached instanced models preserve animated positions, UVs, tint, and directional lighting", () => {
  for (const kind of ["cow", "sheep", "pig", "chicken", "villager", "player"]) {
    for (const slim of [false, true]) {
      for (const pose of [{ swing: 0, amount: 0, headYaw: 0, pitch: 0 }, { swing: 2.1, amount: 0.7, headYaw: -67, pitch: 39 }]) {
        const place = { x: 4, y: -3, z: 7, yaw: 129, scale: kind === "player" ? 0.9375 : 1 };
        const rects = { main: { x: 64, y: 32, w: 64, h: 64 }, wool: { x: 0, y: 96, w: 64, h: 32 } };
        const wool = [0.2, 0.5, 0.8];
        const expected = new Map(), actual = new Map();
        const output = (map, key) => {
          if (!map.has(key)) map.set(key, []);
          return map.get(key);
        };
        const sink = outer => texture => ({ push: (...vertex) => output(expected, `${texture}:${outer}`).push(...vertex) });
        emitModel(kind, slim, pose, place, rects, { solid: sink(false), outer: sink(true) }, wool);
        const rotations = poseRotations(kind, pose);
        for (const geometry of modelGeometry(kind, slim)) {
          const matrix = modelTransform(geometry.part, rotations[geometry.part.name], place);
          const rect = rects[geometry.texture];
          const tint = geometry.texture === "wool" ? wool : [1, 1, 1];
          const out = output(actual, `${geometry.texture}:${geometry.outer}`);
          for (let i = 0; i < geometry.vertices.length; i += 8) {
            const v = geometry.vertices.subarray(i, i + 8);
            const position = transformed(matrix, v, 1);
            const normal = transformed(matrix, v.subarray(5), 0);
            const length = Math.hypot(...normal);
            const light = shade(...normal.map(n => n / length));
            out.push(...position, v[3] + rect.x, v[4] + rect.y, ...tint.map(c => c * light));
          }
        }
        assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
        for (const [key, values] of expected) {
          const result = actual.get(key);
          assert.equal(result.length, values.length);
          for (let i = 0; i < values.length; i++) assert.ok(Math.abs(result[i] - values[i]) < 2e-6, `${kind}/${slim}/${key}/${i}: ${result[i]} vs ${values[i]}`);
        }
      }
    }
  }
  assert.equal(modelGeometry("player", true), modelGeometry("player", true));
  assert.notEqual(modelGeometry("player", true), modelGeometry("player", false));
});

function harness({ failInstancing = false } = {}) {
  let id = 0;
  const calls = [], live = new Set();
  const gl = new Proxy({}, {
    get(_, name) {
      if (/^[A-Z0-9_]+$/.test(name)) return name;
      if (name === "isContextLost") return () => false;
      if (name === "getError") return () => "NO_ERROR";
      if (name === "shaderSource") return (shader, source) => { shader.source = source; };
      if (name === "getShaderParameter") return shader => !(failInstancing && shader.source.includes("a_transform"));
      if (name === "getProgramParameter") return () => true;
      if (name === "getUniformLocation") return (_p, n) => n;
      if (/^create/.test(name)) return () => { const object = { id: ++id }; live.add(object); return object; };
      if (/^delete/.test(name)) return object => live.delete(object);
      return (...args) => calls.push([name, ...args]);
    },
  });
  const layer = new EntityLayer({ clock: () => 0 });
  layer.attach(gl);
  layer.setPack({ image: {}, width: 64, height: 64, rects: new Map([["cow", { x: 0, y: 0, w: 64, h: 64 }]]) });
  const context = { gl, camera: new Float32Array(16), eye: [0, 0, 0], atlas: null, atlasTexture: null };
  return { gl, calls, live, layer, context };
}

const cow = id => ({ id, kind: "cow", x: id, y: 0, z: 3, yaw: 0, pitch: 0 });

test("an unavailable instance pipeline retains the CPU rendering fallback without leaking resources", () => {
  const { calls, live, layer, context } = harness({ failInstancing: true });
  layer.replaceAll([cow(1)]);
  layer.draw(context);
  assert.equal(layer.lastDraw.skipped, 0);
  assert.ok(calls.some(c => c[0] === "drawArrays"));
  assert.ok(!calls.some(c => c[0] === "drawArraysInstanced"));
  layer.dispose();
  assert.equal(live.size, 0);
});

test("repeated mobs share static geometry, upload only instances on later frames, and restore after loss", () => {
  const { gl, calls, live, layer, context } = harness();
  layer.replaceAll([cow(1), cow(2), cow(3)]);
  layer.draw(context);
  const draws = () => calls.filter(c => c[0] === "drawArraysInstanced");
  const uploads = () => calls.filter(c => c[0] === "bufferData");
  assert.equal(draws().length, 6);
  assert.ok(draws().every(c => c[4] === 3));
  assert.equal(uploads().filter(c => c[3] === "STATIC_DRAW").length, 6);
  assert.equal(layer.lastDraw.vertices, modelGeometry("cow").reduce((sum, g) => sum + g.vertices.length / 8, 0) * 3);
  calls.length = 0;
  layer.draw({ ...context, eye: [10, 20, 30] });
  assert.equal(uploads().filter(c => c[3] === "STATIC_DRAW").length, 0);
  assert.equal(uploads().filter(c => c[3] === "DYNAMIC_DRAW" && c[2].length > 0).length, 6);
  assert.ok(uploads().filter(c => c[3] === "DYNAMIC_DRAW").every(c => c[2].length <= 3 * 21));
  layer.remove([2, 3]);
  calls.length = 0;
  layer.draw(context);
  assert.ok(draws().every(c => c[4] === 1));
  layer.lose();
  live.clear();
  assert.equal(layer.hasGpuResources(), false);
  layer.attach(gl);
  calls.length = 0;
  layer.draw(context);
  assert.equal(uploads().filter(c => c[3] === "STATIC_DRAW").length, 6);
  assert.equal(draws().length, 6);
  layer.setPack({ image: {}, width: 128, height: 64, rects: new Map([["cow", { x: 64, y: 0, w: 64, h: 64 }]]) });
  calls.length = 0;
  layer.draw(context);
  assert.equal(uploads().filter(c => c[3] === "STATIC_DRAW").length, 0);
  assert.ok(uploads().filter(c => c[3] === "DYNAMIC_DRAW" && c[2].length > 0).every(c => c[2][19] === 64));
  layer.dispose();
  assert.equal(live.size, 0);
});
