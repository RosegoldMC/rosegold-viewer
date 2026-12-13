import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { loadAtlas } = load("atlas");
const { serializeTextures, restoreTextures } = load("mesh-worker-protocol");

const manifest = {
  protocol: 777, tileSize: 16, columns: 2, rows: 1,
  blocks: [{ min: 5, max: 6, faces: [0, 1, 0, 1, 0, 1] }, { min: 9, max: 9, faces: [1, 1, 1, 1, 1, 1], model: "cross" }],
};

async function atlasFor(json) {
  const png = new Uint8Array(33);
  const view = new DataView(png.buffer);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  view.setUint32(8, 13);
  png.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 32);
  view.setUint32(20, 16);
  return loadAtlas({
    file: async name => name.endsWith(".json") ? new Response(JSON.stringify(json)) : new Response(png),
    createImageBitmap: async () => ({ width: 32, height: 16 }),
  });
}

test("atlas textures serialize as compact manifest data, not per-state tables or images", async () => {
  const atlas = await atlasFor(manifest);
  const message = serializeTextures(atlas);
  assert.equal(message.states, undefined);
  assert.equal("image" in message, false);
  const restored = restoreTextures(structuredClone(message));
  for (const state of [0, 4, 5, 6, 7, 9, 65535, -1, 70000]) {
    assert.deepEqual(restored.tilesFor(state), atlas.tilesFor(state));
    assert.equal(restored.modelFor(state), atlas.modelFor(state));
    assert.equal(restored.variantFor(state), atlas.variantFor(state));
    assert.equal(restored.opaqueFor(state), atlas.opaqueFor(state));
    assert.equal(restored.nameFor?.(state), atlas.nameFor?.(state));
    assert.equal(restored.invisibleFor?.(state), atlas.invisibleFor?.(state));
    assert.equal(restored.registered?.(state), atlas.registered?.(state));
  }
});

test("custom tile sources still use the per-state fallback", () => {
  const source = { columns: 2, tilesFor: state => state === 3 ? [0, 0, 0, 0, 0, 0] : undefined, nameFor: state => `b${state}` };
  const message = serializeTextures(source);
  assert.equal(message.states.length, 65536);
  const restored = restoreTextures(structuredClone(message));
  assert.deepEqual(restored.tilesFor(3), [0, 0, 0, 0, 0, 0]);
  assert.equal(restored.tilesFor(4), undefined);
  assert.equal(restored.nameFor(4), "b4");
});
