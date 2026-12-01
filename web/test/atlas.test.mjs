import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";
import { FACE_CORNERS, cubeQuads, manifest as baseManifest, quadTuple } from "./block-fixture.mjs";

const { loadAtlas, lookupBlocks, lookupNames, parseManifest, MAX_QUADS, MAX_FACES, MAX_REFERENCES } = load("atlas");

const registry = { max: 9, blocks: [[0, "air"], [1, "stone"], [5, "red_stained_glass_pane"], [8, "water"]] };
const manifest = baseManifest({
  registry,
  quads: [...cubeQuads(), quadTuple([0, 4, 16, 0, 0, 16, 16, 0, 16, 16, 4, 16], { uv: [0, 12, 0, 16, 16, 16, 16, 12], tinted: 1, shade: 6 })],
  geometries: [[0, 1, 2, 3, 4, 5], [6], []],
  palettes: [[0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 2]],
  bindings: [[0, 0, -1, 63, 0], [1, 1, 0x91bd59, 0, 48], [2, 0, -1, 0, 0]],
  states: [-1, 0, 0, -1, 2, 1, 1, -1, -1, -1],
  liquids: { water: [8, 9, 0, 1] },
});

test("rejects packs without the current schema with a rebuild hint", () => {
  for (const schema of [undefined, 1, 3, "2"]) {
    assert.throws(() => parseManifest({ ...manifest, schema }), /rebuild the pack/);
  }
  assert.throws(() => parseManifest({ ...manifest, protocol: 776 }), /Unsupported/);
  assert.throws(() => parseManifest({ ...manifest, columns: 65 }), /bounds/);
  assert.throws(() => parseManifest({ ...manifest, rows: 65 }), /bounds/);
  assert.equal(parseManifest({ ...manifest, columns: 64, rows: 64 }).columns, 64);
});

test("resolves dense states to shared bindings with tiles, layers, tint, culling masks and shading", () => {
  const parsed = parseManifest(manifest);
  const { blockFor, liquidFor, blockIndexFor } = lookupBlocks(parsed);
  const stone = blockFor(1);
  assert.equal(stone, blockFor(2), "bindings are shared, not copied per state");
  assert.equal(stone.quads.length, 6);
  assert.deepEqual(stone.tiles, [0, 1, 0, 1, 0, 1]);
  assert.deepEqual(stone.layers, [0, 0, 0, 0, 0, 0]);
  assert.equal(stone.opaque, 63);
  assert.equal(stone.tint, undefined);
  assert.deepEqual(stone.quads[0].corners, FACE_CORNERS[0].map(v => v / 16));
  assert.deepEqual(stone.quads.map(quad => quad.cull), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(stone.quads.map(quad => quad.brightness), [0.6, 0.6, 1, 0.5, 0.8, 0.8]);
  const pane = blockFor(5);
  assert.deepEqual(pane.tint, [0x91, 0xbd, 0x59]);
  assert.deepEqual(pane.layers, [2]);
  assert.equal(pane.selfCull, 48);
  assert.deepEqual(pane.quads[0].uv, [0, 0.75, 0, 1, 1, 1, 1, 0.75]);
  assert.equal(pane.quads[0].brightness, 1, "unshaded");
  assert.equal(pane.quads[0].tinted, true);
  assert.equal(blockFor(4).quads.length, 0, "intentionally empty");
  for (const state of [0, 3, 7, 10, 65536, -1, 1.5, NaN]) assert.equal(blockFor(state), undefined);
  assert.deepEqual(liquidFor(9), { kind: "water", level: 1, still: 0, flow: 1 });
  assert.equal(blockFor(9), undefined, "liquids are not block models");
  assert.equal(liquidFor(7), undefined);
  assert.deepEqual([0, 1, 4, 5, 7, 8, 9, 10, -1].map(blockIndexFor), [0, 1, 1, 2, 2, 3, 3, -1, -1]);
});

test("ignores occlusion a binding's own quads do not prove", () => {
  const forged = parseManifest({ ...manifest, bindings: [[0, 0, -1, 63, 0], [1, 1, -1, 63, 0], [2, 0, -1, 63, 0]] });
  const { blockFor } = lookupBlocks(forged);
  assert.equal(blockFor(1).opaque, 63);
  assert.equal(blockFor(5).opaque, 0, "a single partial quad");
  assert.equal(blockFor(4).opaque, 0, "an empty model");
  const cutout = parseManifest({ ...manifest, palettes: [[0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 2]] });
  assert.equal(lookupBlocks(cutout).blockFor(1).opaque, 62, "a cutout face does not occlude");
  const inward = cubeQuads().map(q => [...[9, 6, 3, 0].flatMap(i => q.slice(i, i + 3)), ...q.slice(12)]);
  const reversed = parseManifest({ ...manifest, quads: [...inward, manifest.quads[6]] });
  assert.equal(lookupBlocks(reversed).blockFor(1).opaque, 0, "inward-facing quads do not occlude");
  const degenerate = cubeQuads().map((q, face) => face === 2 ? [...q.slice(0, 9), ...q.slice(6, 9), ...q.slice(12)] : q);
  const triangle = parseManifest({ ...manifest, quads: [...degenerate, manifest.quads[6]] });
  assert.equal(lookupBlocks(triangle).blockFor(1).opaque, 63 & ~(1 << 2), "a quad with a repeated corner is one triangle");
  const bowtie = cubeQuads().map((q, face) => face === 2 ? [...q.slice(0, 6), ...q.slice(9, 12), ...q.slice(6, 9), ...q.slice(12)] : q);
  const crossed = parseManifest({ ...manifest, quads: [...bowtie, manifest.quads[6]] });
  assert.equal(lookupBlocks(crossed).blockFor(1).opaque, 63 & ~(1 << 2), "corners out of edge order make a crossed second triangle");
});

test("bounds occlusion proofs and shares them across bindings", () => {
  const { coveredFaces, MAX_COVERAGE_WORK } = load("atlas");
  const parsed = parseManifest(manifest);
  const stone = lookupBlocks(parsed).blockFor(1);
  assert.equal(coveredFaces(stone.quads, stone.layers, 63, { left: 5 }), 0, "an exhausted budget proves nothing");
  assert.equal(coveredFaces(stone.quads, stone.layers, 1 << 2), 1 << 2, "only claimed faces are checked");
  assert.ok(MAX_COVERAGE_WORK >= 1 << 20);
  const many = parseManifest({ ...manifest, bindings: Array.from({ length: 4000 }, () => [0, 0, -1, 63, 0]), states: [0] });
  assert.equal(many.bindings[3999].opaque, 63);
});

test("charges occlusion proofs per cell, stops a covered face, and shares proofs across tile-only palettes", () => {
  const { coveredFaces, MAX_COVERAGE_WORK } = load("atlas");
  const top = parseManifest(manifest).bindings[0].quads[2];
  const budget = { left: 1000 };
  assert.equal(coveredFaces(Array(128).fill(top), [0, 0, 0], 1 << 2, budget), 1 << 2);
  assert.equal(budget.left, 1000 - 257, "one quad check and 256 cells, then the face stops");
  assert.equal(coveredFaces([top], [0, 0, 0], 1 << 2, { left: 200 }), 0, "cell work counts against the budget");

  const partialTop = quadTuple([0, 16, 0, 0, 16, 15, 16, 16, 15, 16, 16, 0], { cull: 2 });
  const quads = [...cubeQuads(), partialTop];
  const geometry = [...Array(122).fill(6), 0, 1, 2, 3, 4, 5];
  const palettes = Array.from({ length: 1000 }, (_, i) => Array.from({ length: 6 }, (_, slot) => [(i + slot) % 2, 0]).flat());
  const bindings = palettes.map((_, i) => [0, i, -1, 63, 0]);
  const shared = parseManifest({ ...manifest, quads, geometries: [geometry], palettes, bindings, states: [0] });
  assert.ok(122 * 240 * 1000 > MAX_COVERAGE_WORK, "unshared proofs would exhaust the budget");
  assert.equal(shared.bindings[999].opaque, 63);
});

test("rejects out-of-range references, dimensions and cumulative counts before expansion", () => {
  const quad = manifest.quads[0];
  const invalid = [
    { states: [5] },
    { states: [1.5] },
    { states: Array(65537).fill(-1) },
    { bindings: [[3, 0, -1, 0, 0]] },
    { bindings: [[0, 2, -1, 0, 0]] },
    { bindings: [[0, 0, -2, 0, 0]] },
    { bindings: [[0, 0, -1, 64, 0]] },
    { bindings: [[0, 0, -1, 0]] },
    { bindings: [[1, 1, -1, 0, 0]], palettes: [[0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], []] },
    { geometries: [[7]] },
    { geometries: [Array(MAX_FACES + 1).fill(0)] },
    { geometries: Array(Math.ceil(MAX_REFERENCES / MAX_FACES) + 1).fill(Array(MAX_FACES).fill(0)) },
    { palettes: [[2, 0]] },
    { palettes: [[0, 3]] },
    { palettes: [[0]] },
    { quads: Array(MAX_QUADS + 1).fill(quad) },
    { quads: [quad.slice(1)] },
    { quads: [[Infinity, ...quad.slice(1)]] },
    { quads: [[49, ...quad.slice(1)]] },
    { quads: [[...quad.slice(0, 12), 17, ...quad.slice(13)]] },
    { quads: [[...quad.slice(0, 20), 32, ...quad.slice(21)]] },
    { quads: [[...quad.slice(0, 21), 6, ...quad.slice(22)]] },
    { quads: [[...quad.slice(0, 23), 7]] },
    { liquids: { water: [8, 30, 0, 1] } },
    { liquids: { water: [8, 9, 0, 2] } },
  ];
  for (const bad of invalid) assert.throws(() => parseManifest({ ...manifest, ...bad }), /atlas/i, JSON.stringify(bad).slice(0, 80));
});

function pngHeader(width, height) {
  const bytes = new Uint8Array(33);
  const view = new DataView(bytes.buffer);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function deps({ json = manifest, png = pngHeader(32, 16), size = [32, 16], status = 200 } = {}) {
  return {
    file: async name => name.endsWith(".json") ? new Response(JSON.stringify(json), { status }) : new Response(png, { status }),
    createImageBitmap: async () => ({ width: size[0], height: size[1] }),
  };
}

test("loads atlas and rejects mismatched, oversized, or missing assets", async () => {
  const atlas = await loadAtlas(deps());
  assert.equal(atlas.columns, 2);
  assert.equal(atlas.protocol, 777);
  assert.equal(atlas.blockFor(1).quads.length, 6);
  assert.equal(atlas.nameFor(6), "minecraft:red_stained_glass_pane");
  assert.equal(atlas.registered(10), false);
  assert.equal((await loadAtlas(deps({ json: { ...manifest, protocol: 775 } }))).protocol, 775);
  await assert.rejects(loadAtlas(deps({ size: [16, 16] })));
  await assert.rejects(loadAtlas(deps({ png: new Uint8Array(4 * 1024 * 1024 + 1) })));
  await assert.rejects(loadAtlas(deps({ status: 404 })));
  await assert.rejects(loadAtlas(deps({ json: { ...manifest, schema: undefined } })), /rebuild/);
});

test("accepts a sheet above the old 1 MiB and 1280-tile limits", async () => {
  const png = new Uint8Array(3 * 1024 * 1024);
  png.set(pngHeader(1024, 1024));
  const json = { ...manifest, columns: 64, rows: 64, palettes: [[4095, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 2]] };
  const atlas = await loadAtlas(deps({ json, png, size: [1024, 1024] }));
  assert.equal(atlas.blockFor(1).tiles[0], 4095);
});

test("break stage tiles are optional and ignored unless ten valid tile ids", () => {
  const stages = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1];
  assert.deepEqual(parseManifest({ ...manifest, breakStages: stages }).breakStages, stages);
  assert.equal(parseManifest(manifest).breakStages, undefined);
  for (const bad of [stages.slice(1), [...stages.slice(1), 2], [...stages.slice(1), -1], [...stages.slice(1), 0.5], "x"]) {
    assert.equal(parseManifest({ ...manifest, breakStages: bad }).breakStages, undefined);
  }
});

test("oversized chunked PNG is cancelled mid-stream", async () => {
  let pulls = 0, cancelled = false;
  const body = new ReadableStream({
    pull(controller) { pulls++; controller.enqueue(new Uint8Array(512 * 1024)); },
    cancel() { cancelled = true; },
  });
  const base = deps();
  await assert.rejects(loadAtlas({ ...base, file: async name => name.endsWith(".json") ? base.file(name) : new Response(body) }), /too large/);
  assert.equal(cancelled, true);
  assert.ok(pulls <= 10);
});

test("forged or non-PNG headers reject before decode", async () => {
  for (const png of [pngHeader(16, 16), pngHeader(32, 32), new Uint8Array(64), pngHeader(32, 16).slice(0, 20)]) {
    let decoded = false;
    const d = deps({ png });
    await assert.rejects(loadAtlas({ ...d, createImageBitmap: async () => { decoded = true; return { width: 32, height: 16 }; } }));
    assert.equal(decoded, false);
  }
});

test("item icons: strict names and in-range tiles, otherwise ignored without losing terrain", () => {
  const icons = { stick: 1, oak_planks: 0 };
  const parsed = parseManifest({ ...manifest, itemIcons: icons });
  assert.equal(parsed.itemIcons.get("stick"), 1);
  assert.equal(parseManifest(manifest).itemIcons, undefined);
  const many = Object.fromEntries(Array.from({ length: 2049 }, (_, i) => [`i${i}`, 0]));
  for (const bad of [{ Stick: 0 }, { "a-b": 0 }, { "": 0 }, { ["a".repeat(65)]: 0 }, { stick: 2 }, { stick: -1 }, { stick: 0.5 }, { stick: "0" }, [0], "x", many]) {
    const result = parseManifest({ ...manifest, itemIcons: bad });
    assert.equal(result.itemIcons, undefined);
    assert.equal(result.bindings.length, 3);
  }
  const max = Object.fromEntries(Array.from({ length: 2048 }, (_, i) => [`i${i}`, 1]));
  assert.equal(parseManifest({ ...manifest, itemIcons: max }).itemIcons.size, 2048);
});

test("loaded atlas exposes item icons", async () => {
  const atlas = await loadAtlas(deps({ json: { ...manifest, itemIcons: { stick: 1 } } }));
  assert.equal(atlas.itemIcons.get("stick"), 1);
});

test("registry names are optional and validated", () => {
  const parsed = parseManifest(manifest);
  const name = lookupNames(parsed.registry);
  assert.deepEqual([0, 1, 4, 5, 9, 10].map(name), ["minecraft:air", "minecraft:stone", "minecraft:stone", "minecraft:red_stained_glass_pane", "minecraft:water", undefined]);
  assert.equal(parseManifest({ ...manifest, registry: undefined }).registry, undefined);
  assert.equal(lookupNames(undefined), undefined);
  assert.equal(parseManifest({ ...manifest, registry: { max: 9, blocks: [[1, "b"], [1, "c"]] } }).registry, undefined);
  assert.equal(parseManifest({ ...manifest, registry: { max: 1, blocks: [[0, "Bad Name"]] } }).registry, undefined);
  assert.equal(lookupBlocks(parseManifest({ ...manifest, registry: undefined })).blockIndexFor(1), -1);
});
