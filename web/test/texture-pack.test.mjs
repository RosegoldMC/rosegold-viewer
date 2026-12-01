import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { GUI_SPRITES, parsePackSource, resolvePackSource } = load("pack-source");
const { ProtocolPack, loadTexturePack, texturePackStatus } = load("texture-pack");

const BASE = "https://cdn.jsdelivr.net/gh/RosegoldMC/rosegold-viewer-packs@v1/777/vanilla/";
const SRI = `sha256-${"A".repeat(43)}=`;
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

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

function cdnDescription(protocol = 777, source = "vanilla") {
  const files = { "atlas.json": SRI, "atlas.png": SRI, "entities.json": SRI, "entities.png": SRI };
  for (const name of GUI_SPRITES) files[`gui/${name}.png`] = SRI;
  return { source, protocol, base: `https://cdn.jsdelivr.net/gh/RosegoldMC/rosegold-viewer-packs@v1/${protocol}/${source}/`, files };
}

function host({ description = cdnDescription(), status = 200, broken = new Set(), atlasProtocol = 777 } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.startsWith("/pack.json")) return new Response(JSON.stringify(description), { status });
    const name = url.slice(url.lastIndexOf("/", url.length - 1) + 1);
    const file = url.includes("/gui/") ? `gui/${name}` : name;
    if (broken.has(file)) throw new TypeError("Failed to fetch");
    if (file === "atlas.json") return new Response(JSON.stringify({ schema: 2, protocol: atlasProtocol, tileSize: 16, columns: 2, rows: 1, states: [], bindings: [], geometries: [], palettes: [], quads: [] }));
    if (file === "atlas.png") return new Response(pngHeader(32, 16));
    if (file === "entities.json") return new Response(JSON.stringify({ width: 64, height: 64, textures: { cow: [0, 0, 64, 32] } }));
    return new Response(pngHeader(64, 64));
  };
  const urls = [];
  const revoked = [];
  const deps = {
    fetch,
    createImageBitmap: async blob => {
      const view = new DataView(await blob.arrayBuffer());
      return { width: view.getUint32(16), height: view.getUint32(20), close() { this.closed = true; } };
    },
    createObjectURL: () => { const url = `blob:test/${urls.length}`; urls.push(url); return url; },
    revokeObjectURL: url => revoked.push(url),
  };
  return { deps, calls, urls, revoked };
}

test("CDN files are fetched by pinned hash, without credentials, redirects, or a referrer", async () => {
  const { deps, calls } = host();
  const source = parsePackSource(deps.fetch, cdnDescription(), 777);
  assert.equal(source.kind, "vanilla");
  await source.file("atlas.png");
  assert.deepEqual(calls, [{ url: `${BASE}atlas.png`, init: { method: "GET", mode: "cors", credentials: "omit", redirect: "error", cache: "default", referrerPolicy: "no-referrer", integrity: SRI, signal: undefined } }]);
  await assert.rejects(source.file("notes.txt"), /not in the pack index/);
  assert.equal(calls.length, 1);
});

test("a local pack keeps same-origin, uncached fetches", async () => {
  const { deps, calls } = host();
  const source = parsePackSource(deps.fetch, { local: "/local-pack/" }, 775);
  assert.equal(source.kind, "local");
  await source.file("gui/hotbar.png");
  assert.deepEqual(calls, [{ url: "/local-pack/gui/hotbar.png", init: { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", signal: undefined } }]);
});

test("pack descriptions must name the jsDelivr packs repo, the requested protocol, and SHA-256 hashes", () => {
  const good = cdnDescription();
  const bad = [
    null, [], { local: "/elsewhere/" }, { local: "/local-pack/", extra: 1 },
    { ...good, base: "https://cdn.jsdelivr.net/gh/someone/else@v1/777/vanilla/" },
    { ...good, base: "http://cdn.jsdelivr.net/gh/RosegoldMC/rosegold-viewer-packs@v1/777/vanilla/" },
    { ...good, base: "https://cdn.jsdelivr.net.example/gh/RosegoldMC/rosegold-viewer-packs@v1/777/vanilla/" },
    { ...good, protocol: 775 }, { ...good, source: "ocd" }, { ...good, source: "local" },
    { ...good, files: { "atlas.png": "sha384-abc" } }, { ...good, files: { "../atlas.png": SRI } }, { ...good, files: [] },
  ];
  for (const value of bad) assert.throws(() => parsePackSource(async () => new Response(), value, 777), /Invalid pack description/);
  assert.equal(parsePackSource(async () => new Response(), cdnDescription(775, "ocd"), 775).kind, "ocd");
});

test("the host is asked for the bot's protocol and may have no pack", async () => {
  const { deps, calls } = host({ status: 404 });
  assert.equal(await resolvePackSource(deps.fetch, 775), null);
  assert.equal(calls[0].url, "/pack.json?protocol=775");
  assert.equal(calls[0].init.cache, "no-store");
});

test("loads terrain, entities, and every GUI sprite from one source and releases them", async () => {
  const h = host();
  const pack = await loadTexturePack(h.deps, 777);
  assert.deepEqual(pack.failures, []);
  assert.equal(pack.kind, "vanilla");
  assert.equal(pack.atlas.protocol, 777);
  assert.equal(pack.entities.width, 64);
  assert.deepEqual([...pack.gui.keys()].sort(), [...GUI_SPRITES].sort());
  assert.ok(h.calls.slice(1).every(call => call.url.startsWith(BASE) && call.init.integrity === SRI));
  assert.equal(texturePackStatus(pack, "settled", true), "Vanilla textures loaded from cdn.jsdelivr.net");
  pack.release();
  assert.deepEqual(h.revoked.sort(), h.urls.sort());
  assert.ok(pack.atlas.image.closed && pack.entities.image.closed);
});

test("a parent signal works in browsers without AbortSignal.any", async t => {
  const any = Object.getOwnPropertyDescriptor(AbortSignal, "any");
  if (any) {
    delete AbortSignal.any;
    t.after(() => Object.defineProperty(AbortSignal, "any", any));
  }
  const { deps, calls } = host();
  const controller = new AbortController();
  const loaded = await loadTexturePack(deps, 777, controller.signal);
  assert.deepEqual(loaded.failures, []);
  assert.ok(loaded.atlas);
  loaded.release();

  controller.abort(new Error("already cancelled"));
  const before = calls.length;
  const cancelled = await loadTexturePack(deps, 777, controller.signal);
  assert.deepEqual(cancelled.failures, ["pack description: already cancelled"]);
  assert.equal(calls.length, before);
});

test("a rejected file leaves the rest usable and names what failed", async () => {
  const pack = await loadTexturePack(host({ broken: new Set(["atlas.png", "gui/hotbar.png"]) }).deps, 777);
  assert.equal(pack.atlas, null);
  assert.ok(pack.entities);
  assert.equal(pack.gui.has("hotbar"), false);
  assert.equal(pack.gui.size, GUI_SPRITES.length - 1);
  assert.equal(texturePackStatus(pack, "settled", false),
    "Vanilla textures could not be loaded (terrain: Failed to fetch; 1 GUI sprite (hotbar.png: Failed to fetch)). Terrain is untextured.");
  const partial = await loadTexturePack(host({ broken: new Set(["entities.png"]) }).deps, 777);
  assert.equal(texturePackStatus(partial, "settled", true), "Vanilla textures partly loaded (entities: Failed to fetch).");
});

test("an unreachable host or a pack for another protocol renders untextured with a reason", async () => {
  const offline = await loadTexturePack({ ...host().deps, fetch: async () => { throw new TypeError("Failed to fetch"); } }, 777);
  assert.equal(texturePackStatus(offline, "settled", false), "Textures unavailable (pack description: Failed to fetch). Terrain is untextured.");
  const missing = await loadTexturePack(host({ status: 404 }).deps, 777);
  assert.equal(texturePackStatus(missing, "settled", false), "Textures unavailable (no pack for this Minecraft version). Terrain is untextured.");
  const wrong = await loadTexturePack(host({ description: { local: "/local-pack/" }, atlasProtocol: 775 }).deps, 777);
  assert.equal(wrong.atlas, null);
  assert.equal(texturePackStatus(wrong, "settled", false), "Local texture pack could not be loaded (terrain: pack is for protocol 775). Terrain is untextured.");
  assert.equal(texturePackStatus(null, "loading", false), "Loading textures…");
});

test("protocol changes load lazily, release the previous pack, and never wait for or show a stale one", async () => {
  const loads = [];
  const released = [];
  const shown = [];
  const packs = new ProtocolPack((protocol, signal) => new Promise(resolve => {
    loads.push({ protocol, signal, resolve: () => resolve({ protocol, release() { released.push(protocol); } }) });
  }), (pack, state) => shown.push(state === "loading" ? "pending" : pack?.protocol ?? null));
  await settle();
  assert.deepEqual(loads, []);

  packs.select(777);
  packs.select(777);
  assert.equal(loads.length, 1);
  loads[0].resolve();
  await settle();
  assert.deepEqual(shown, ["pending", 777]);

  packs.select(775);
  assert.deepEqual(released, [777]);
  packs.select(777);
  assert.equal(loads[1].signal.aborted, true, "a superseded load is aborted");
  assert.equal(loads.length, 3, "the new protocol does not wait for the stalled one");
  loads[2].resolve();
  await settle();
  assert.deepEqual(shown.slice(2), ["pending", "pending", 777]);
  loads[1].resolve();
  await settle();
  assert.deepEqual(released, [777, 775], "a stale result is released, not shown");
  assert.deepEqual(shown.slice(5), []);
});

test("re-pairing fetches an uncached descriptor and reuses only an identical complete pack", async () => {
  const { deps, calls, revoked } = host();
  let description = cdnDescription();
  const fetch = (url, init) => url.startsWith("/pack.json")
    ? (calls.push({ url, init }), Promise.resolve(new Response(JSON.stringify(description))))
    : deps.fetch(url, init);
  const shown = [];
  const packs = new ProtocolPack((protocol, signal, previous) => loadTexturePack({ ...deps, fetch }, protocol, signal, previous),
    (pack, state) => { if (state === "settled") shown.push(pack); });
  packs.select(777);
  await settle();
  assert.deepEqual(shown[0].failures, []);
  const assetCount = GUI_SPRITES.length + 4;
  assert.equal(calls.length, assetCount + 1);
  description.files = Object.fromEntries(Object.entries(description.files).reverse());
  packs.detach();
  packs.select(777);
  await settle();
  assert.equal(shown[1], shown[0]);
  assert.equal(calls.length, assetCount + 2);
  assert.deepEqual(revoked, []);

  const newHash = { ...description, files: { ...description.files, "atlas.json": `sha256-${"B".repeat(43)}=` } };
  const variants = [
    newHash,
    { ...newHash, base: newHash.base.replace("@v1/", "@v2/") },
    cdnDescription(777, "ocd"),
    { local: "/local-pack/" },
    { local: "/local-pack/" },
  ];
  for (const [i, next] of variants.entries()) {
    const before = calls.length;
    description = next;
    packs.detach();
    packs.select(777);
    await settle();
    assert.deepEqual(shown[i + 2].failures, []);
    assert.notEqual(shown[i + 2], shown[i + 1]);
    assert.equal(calls.length - before, assetCount + 1);
    assert.equal(revoked.length, (i + 1) * GUI_SPRITES.length);
  }
  assert.equal(shown.at(-1).kind, "local");
  assert.equal(calls.filter(({ url, init }) => url === "/pack.json?protocol=777" && init.cache === "no-store").length, 7);
});

test("detaching during a stalled load aborts it and re-pairing retries the same protocol", async () => {
  const { deps, calls } = host();
  const requests = [];
  const fetch = (url, init) => {
    if (!url.startsWith("/pack.json")) return deps.fetch(url, init);
    return new Promise(resolve => requests.push({ resolve, signal: init.signal }));
  };
  const shown = [];
  const statuses = [];
  const packs = new ProtocolPack((protocol, signal, previous) => loadTexturePack({ ...deps, fetch }, protocol, signal, previous),
    (pack, state) => {
      statuses.push(texturePackStatus(pack, state, !!pack?.atlas));
      if (state === "settled") shown.push(pack);
    });
  packs.select(777);
  packs.detach();
  assert.equal(requests[0].signal.aborted, true);
  assert.deepEqual(statuses, ["Loading textures…", ""]);
  packs.select(777);
  assert.equal(requests.length, 2);
  const respond = request => request.resolve(new Response(JSON.stringify(cdnDescription())));
  respond(requests[1]);
  await settle();
  assert.deepEqual(shown[0].failures, []);
  assert.equal(calls.length, GUI_SPRITES.length + 4);
  respond(requests[0]);
  await settle();
  assert.equal(calls.length, GUI_SPRITES.length + 4, "a stale descriptor can't start asset fetches");
  assert.equal(shown.length, 1);
});

test("an incomplete pack is reloaded even when the descriptor is unchanged", async () => {
  const broken = new Set(["atlas.png"]);
  const { deps, calls } = host({ broken });
  const shown = [];
  const packs = new ProtocolPack((protocol, signal, previous) => loadTexturePack(deps, protocol, signal, previous),
    (pack, state) => { if (state === "settled") shown.push(pack); });
  packs.select(777);
  await settle();
  assert.equal(shown[0].atlas, null);
  broken.clear();
  packs.detach();
  packs.select(777);
  await settle();
  assert.ok(shown[1].atlas);
  assert.equal(calls.filter(({ url }) => url.startsWith("/pack.json")).length, 2);
});

test("a stalled load times out and reports unavailable instead of loading", async () => {
  const shown = [];
  const packs = new ProtocolPack((protocol, signal) => new Promise((_, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason))),
  (pack, state) => shown.push(texturePackStatus(pack, state, false)), 5);
  packs.select(775);
  await settle();
  assert.deepEqual(shown, ["Loading textures…", "Textures unavailable. Terrain is untextured."]);
});

test("settled terrain and entity failures abort their still-pending companion requests", async () => {
  const { deps } = host();
  const aborted = [];
  const fetch = (url, init) => {
    const name = url.split("/").at(-1);
    if (name === "atlas.json" || name === "entities.png") return Promise.reject(new Error(`cannot load ${name}`));
    if (name === "atlas.png" || name === "entities.json") {
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => {
        aborted.push(name);
        reject(init.signal.reason);
      }, { once: true }));
    }
    return deps.fetch(url, init);
  };
  const pack = await loadTexturePack({ ...deps, fetch }, 777);
  assert.deepEqual(aborted.sort(), ["atlas.png", "entities.json"]);
  assert.deepEqual(pack.failures.sort(), ["entities: cannot load entities.png", "terrain: cannot load atlas.json"]);
  assert.equal(pack.gui.size, GUI_SPRITES.length);
});

test("truncated and undecodable GUI PNGs are left out so the fallback can render", async () => {
  const { deps, urls } = host();
  const fetch = (url, init) => {
    if (url.endsWith("/crosshair.png")) return Promise.resolve(new Response(pngHeader(16, 16).slice(0, 9)));
    if (url.endsWith("/hotbar.png")) return Promise.resolve(new Response(pngHeader(24, 24)));
    return deps.fetch(url, init);
  };
  const createImageBitmap = async blob => {
    const image = await deps.createImageBitmap(blob);
    if (image.width === 24) throw new Error("decode failed");
    return image;
  };
  const pack = await loadTexturePack({ ...deps, fetch, createImageBitmap }, 777);
  assert.ok(pack.atlas);
  assert.ok(!pack.gui.has("crosshair") && !pack.gui.has("hotbar"));
  assert.equal(urls.length, GUI_SPRITES.length - 2);
  assert.match(pack.failures.join("; "), /2 GUI sprites \(crosshair\.png: not a PNG\)/);
});

test("entity files stream under a cap and an oversized body is cancelled mid-stream", async () => {
  const { loadEntityPack } = load("entity-layer");
  let pulls = 0, cancelled = false;
  const body = new ReadableStream({
    pull(controller) { pulls++; controller.enqueue(new Uint8Array(128 * 1024)); },
    cancel() { cancelled = true; },
  });
  const file = async name => name === "entities.json" ? new Response(JSON.stringify({ width: 1, height: 1, textures: {} })) : new Response(body);
  await assert.rejects(loadEntityPack({ file, createImageBitmap: async () => ({ width: 1, height: 1 }) }), /Entity pack file too large/);
  assert.equal(cancelled, true);
  assert.ok(pulls <= 6);
});
