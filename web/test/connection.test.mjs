import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { compile } from "../scripts/compile.mjs";

function viewer() {
  const nodes = new Map();
  const listeners = new Map();
  const callbacks = new Map();
  const noop = () => {};
  class HTMLElement {}
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, Object.assign(new HTMLElement(), {
      hidden: false, value: "", dataset: {},
      addEventListener: noop,
      querySelector: node,
      querySelectorAll: () => [],
      classList: { toggle: noop, remove: noop, contains: () => false },
      style: { setProperty: noop, removeProperty: noop },
      toggleAttribute: noop, setAttribute: noop,
      contains: () => false, blur: noop,
    }));
    return nodes.get(selector);
  };
  const instances = new Map();
  const modules = new Proxy({}, {
    get(_target, name) {
      if (name === "bindPairingForm") return () => ({ restore: noop, rejected: noop, paired: noop });
      if (name === "texturePackStatus") return () => "Texture status";
      if (name === "minecraftVersionList") return () => "26.1 or 26.3";
      if (name === "GUI_SPRITES") return [];
      if (name === "drawItemIcon") return noop;
      return class {
        constructor(...args) {
          callbacks.set(name, args);
          const instance = new Proxy({ mode: "view", isTextured: true }, {
            get(target, key) { return key in target ? target[key] : noop; },
          });
          instances.set(name, instance);
          return instance;
        }
      };
    },
  });
  const document = {
    querySelector: node, querySelectorAll: () => [],
    addEventListener: (name, callback) => listeners.set(name, callback),
    visibilityState: "visible", documentElement: node("html"), body: node("body"),
  };
  runInNewContext(compile("viewer", true), {
    require: () => modules, exports: {}, document, console,
    window: { addEventListener: (name, callback) => listeners.set(name, callback) },
    performance: { now: () => 0 },
    HTMLElement, Element: class {},
  });
  return { node, document, callbacks, listeners, instances, status: callbacks.get("ViewerFeed")[0].status };
}

test("pairing remains available on disconnect but no attached status shows the connection panel", () => {
  const page = viewer();
  for (const status of ["detached", "expired", "offline", "rejected"]) {
    page.status(status);
    assert.equal(page.node("#connection").hidden, false, status);
    assert.equal(page.node("#feed-status").hidden, false, status);
  }
  for (const status of ["pairing", "loading", "waiting", "unsupported", "pack_mismatch", "ready", "rate-limited"]) {
    page.status(status);
    assert.equal(page.node("#connection").hidden, true, status);
    assert.equal(page.node("#feed-status").hidden, status === "ready", status);
  }
});

test("hiding pairing blurs its focused field without blurring unrelated controls", () => {
  const page = viewer();
  const input = page.node("#secret");
  let blurs = 0;
  input.blur = () => { blurs++; };
  page.document.activeElement = input;
  page.node("#connection").contains = element => element === input;
  page.status("detached");
  assert.equal(blurs, 0);
  page.status("pairing");
  assert.equal(blurs, 1);
  const other = page.node("#take-control");
  other.blur = assert.fail;
  page.document.activeElement = other;
  page.status("ready");
});

test("successful texture loading stays quiet while pack and rendering failures remain visible", () => {
  const page = viewer();
  page.callbacks.get("ViewerTerrain")[0]([]);
  const setPack = page.callbacks.get("ProtocolPack")[1];
  const pack = { atlas: {}, failures: [], gui: new Map(), entities: null };
  setPack(null, "loading");
  assert.equal(page.node("#texture-status").hidden, true);
  setPack(pack, "settled");
  assert.equal(page.node("#texture-status").hidden, true);
  setPack({ ...pack, failures: ["Failed to fetch"] }, "settled");
  assert.equal(page.node("#texture-status").hidden, false);
  setPack({ ...pack, atlas: null }, "settled");
  assert.equal(page.node("#texture-status").hidden, false);
  page.instances.get("TerrainRenderer").isTextured = false;
  setPack(pack, "settled");
  assert.equal(page.node("#texture-status").hidden, false);
  setPack(null, "settled");
  assert.equal(page.node("#texture-status").hidden, false);
  setPack(null, "idle");
  assert.equal(page.node("#texture-status").hidden, true);
});

test("leaving the page still detaches the feed and clears the pairing secret", () => {
  const page = viewer();
  let detached = false;
  page.instances.get("ViewerFeed").detach = () => { detached = true; };
  page.node("#secret").value = "secret";
  page.listeners.get("pagehide")();
  assert.equal(detached, true);
  assert.equal(page.node("#secret").value, "");
});

test("Escape reaches gameplay controls without opening a connection menu", () => {
  const page = viewer();
  page.status("ready");
  let key;
  page.instances.get("ViewerControl").keyDown = code => { key = code; return false; };
  page.listeners.get("keydown")({ key: "Escape", code: "Escape", repeat: false });
  assert.equal(key, "Escape");
  assert.equal(page.node("#connection").hidden, true);
  const html = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /id="(?:disconnect|menu-toggle)"/);
  assert.match(html, /id="secret"/);
  assert.match(html, /id="connect"/);
  const css = readFileSync(new URL("../src/viewer.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /#menu-toggle/);
});
