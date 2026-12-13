import assert from "node:assert/strict";
import test from "node:test";
import { runInThisContext } from "node:vm";
import { compile } from "../scripts/compile.mjs";

const modules = new Map();
function requireModule(name) {
  if (!modules.has(name)) {
    const exports = {};
    modules.set(name, exports);
    runInThisContext(`(require, exports) => {\n${compile(name.slice(2, -3), true)}\n}`)(requireModule, exports);
  }
  return modules.get(name);
}

class El {
  constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.dataset = {}; this.handlers = {}; this.attrs = new Map(); this.hidden = false; this.textContent = ""; this.className = ""; this.props = {}; this.style = { setProperty: (k, v) => { this.props[k] = v; }, removeProperty: k => { delete this.props[k]; } }; this.classes = new Set(); this.classList = { toggle: (k, on) => { if (on) this.classes.add(k); else this.classes.delete(k); } }; this.offsetWidth = 40; this.offsetHeight = 40; }
  addEventListener(type, fn) { this.handlers[type] = fn; }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
  setAttribute(k, v) { this.attrs.set(k, v); }
  removeAttribute(k) { this.attrs.delete(k); }
  toggleAttribute(k, on) { if (on) this.attrs.set(k, ""); else this.attrs.delete(k); }
  getContext() { return null; }
  closest(selector) {
    assert.equal(selector, "[data-slot]");
    for (let n = this; n; n = n.parent) if (n.dataset.slot !== undefined) return n;
    return null;
  }
  querySelectorAll(selector) {
    assert.equal(selector, "[data-slot]");
    return this.children.flatMap(c => [...(c.dataset.slot !== undefined ? [c] : []), ...c.querySelectorAll(selector)]);
  }
}
const docHandlers = {};
globalThis.document = { createElement: tag => new El(tag), addEventListener: (type, fn) => { docHandlers[type] = fn; } };
globalThis.window = { innerWidth: 200, innerHeight: 100 };

const { InventoryView } = requireModule("./viewer-inventory.js");
const slots = n => Array(n).fill(null);
const snapshot = (extra = {}) => ({ menu: 1, revision: 1, layout: "player", slots: slots(46), cursor: null, pending: false, ready: true, ...extra });

function view() {
  const clicks = [];
  const root = new El("div"), cursor = new El("div"), hint = new El("p");
  const v = new InventoryView(root, cursor, hint, { click: (op, slot, button) => clicks.push([op, slot, button]) });
  const cell = n => root.querySelectorAll("[data-slot]").find(c => c.dataset.slot === String(n));
  const over = target => root.handlers.mouseover({ target });
  return { v, root, cursor, clicks, cell, over };
}

test("hotbar swap targets only the slot under the pointer", () => {
  const { v, root, clicks, cell, over } = view();
  v.show(snapshot());
  v.hotbarSwap(2);
  assert.deepEqual(clicks, []);
  over(cell(12));
  v.hotbarSwap(2);
  assert.deepEqual(clicks, [["swap", 12, 2]]);
  const heading = root.children[0];
  over(heading);
  v.hotbarSwap(3);
  over(root);
  v.hotbarSwap(3);
  assert.equal(clicks.length, 1);
});

test("hotbar swap drops a hover across pointer leave, rebuilds and a closed menu", () => {
  const { v, root, clicks, cell, over } = view();
  v.show(snapshot());
  over(cell(9));
  root.handlers.mouseleave();
  v.hotbarSwap(0);
  over(cell(9));
  v.show(snapshot({ menu: 2, layout: "crafting" }));
  v.hotbarSwap(0);
  over(cell(37));
  v.show(snapshot({ menu: 2, layout: "crafting", revision: 2 }));
  v.hotbarSwap(0);
  assert.deepEqual(clicks, [["swap", 37, 0]]);
  over(cell(10));
  v.hide();
  v.hotbarSwap(1);
  over(cell(1));
  assert.equal(clicks.length, 1);
  v.show(snapshot({ ready: false }));
  v.hotbarSwap(1);
  assert.equal(clicks.length, 1);
});

test("a readiness loss drops hover until the pointer moves again; a ready refresh keeps it", () => {
  const { v, root, clicks, cell, over } = view();
  v.show(snapshot());
  over(cell(14));
  v.show(snapshot({ revision: 2 }));
  v.hotbarSwap(4);
  assert.deepEqual(clicks, [["swap", 14, 4]]);
  v.show(snapshot({ revision: 3, ready: false }));
  v.show(snapshot({ revision: 4 }));
  v.hotbarSwap(4);
  assert.equal(clicks.length, 1);
  over(cell(14));
  v.hotbarSwap(5);
  assert.deepEqual(clicks.at(-1), ["swap", 14, 5]);
  root.hidden = true;
  over(cell(14));
  root.hidden = false;
  v.hotbarSwap(6);
  assert.equal(clicks.length, 2);
});

test("carried stack follows a mouse pointer, clamps to the viewport and falls back for touch", () => {
  const { v, cursor } = view();
  const stack = { cursor: { item: "minecraft:stone", count: 3 } };
  v.show(snapshot(stack));
  assert.equal(cursor.classes.has("following"), false);
  docHandlers.pointermove({ pointerType: "mouse", clientX: 100, clientY: 50 });
  assert.equal(cursor.classes.has("following"), true);
  assert.equal(cursor.props.transform, "translate(80px, 30px)");
  docHandlers.pointermove({ pointerType: "mouse", clientX: 1000, clientY: -20 });
  assert.equal(cursor.props.transform, "translate(160px, 0px)");
  docHandlers.pointerdown({ pointerType: "touch", clientX: 5, clientY: 5 });
  assert.equal(cursor.classes.has("following"), false);
  assert.equal(cursor.props.transform, undefined);
  docHandlers.pointermove({ pointerType: "mouse", clientX: 100, clientY: 50 });
  v.show(snapshot({ cursor: null }));
  assert.equal(cursor.hidden, true);
  assert.equal(cursor.classes.has("following"), false);
  v.show(snapshot({ ...stack, ready: false }));
  assert.equal(cursor.classes.has("following"), false);
});

test("touch taps pick up and place; holds split stacks or place one without a duplicate mouse click", () => {
  const { v, root, clicks, cell } = view();
  const inv = snapshot();
  inv.slots[12] = { item: "stone", count: 8 };
  v.show(inv);
  const start = slot => {
    const target = cell(slot);
    target.setPointerCapture = () => {};
    const event = { target, pointerType: "touch", pointerId: 1, isPrimary: true, timeStamp: 0, clientX: 5, clientY: 5, preventDefault() {} };
    root.handlers.pointerdown(event);
    docHandlers.pointerdown(event);
    return event;
  };
  const tap = (slot, timeStamp) => {
    const event = start(slot);
    root.handlers.pointerup({ ...event, timeStamp });
    root.handlers.mousedown({ ...event, button: 0 });
  };
  tap(12, 50);
  v.show({ ...inv, pending: true });
  assert.equal(cell(12).attrs.get("aria-pressed"), "true");
  v.show(snapshot({ cursor: inv.slots[12], revision: 2 }));
  assert.equal(cell(12).attrs.get("aria-pressed"), "true");
  tap(37, 500);
  const swap = snapshot({ cursor: inv.slots[12], revision: 3 });
  swap.slots[38] = { item: "sand", count: 4 };
  v.show(swap);
  tap(38, 80);
  v.show(snapshot({ cursor: swap.slots[38], revision: 4 }));
  assert.equal(cell(38).attrs.get("aria-pressed"), "true");
  assert.equal(cell(12).attrs.get("aria-pressed"), "false");
  v.show(inv);
  tap(12, 500);
  assert.deepEqual(clicks, [["pickup", 12, 0], ["split", 37, 1], ["pickup", 38, 0], ["split", 12, 1]]);
  for (const cancel of ["pointercancel", "lostpointercapture", "pointermove"]) {
    const event = start(12);
    root.handlers[cancel]({ ...event, clientX: 40 });
    root.handlers.pointerup(event);
  }
  const event = start(12);
  v.show({ ...inv, revision: 2 });
  root.handlers.pointerup(event);
  assert.equal(clicks.length, 4);
});

test("desktop clicks retain pickup, right-click, and Shift-click", () => {
  const { v, root, clicks, cell } = view();
  v.show(snapshot());
  docHandlers.pointerdown({ pointerType: "mouse" });
  for (const [button, shiftKey] of [[0, false], [2, false], [0, true], [2, true]]) {
    root.handlers.mousedown({ target: cell(12), button, shiftKey, preventDefault() {} });
  }
  assert.deepEqual(clicks, [["pickup", 12, 0], ["split", 12, 1], ["quick", 12, 0], ["quick", 12, 1]]);
});

test("item detail follows hover and focus, and keyboard activates the focused slot", () => {
  const clicks = [];
  const root = new El("div"), cursor = new El("div"), hint = new El("p"), detail = new El("output");
  const v = new InventoryView(root, cursor, hint, { click: (...a) => clicks.push(a) }, () => null, detail);
  const inv = snapshot();
  inv.slots[12] = { item: "oak_log", count: 5 };
  v.show(inv);
  assert.equal(detail.hidden, false);
  assert.equal(detail.textContent, "Select an item to inspect it.");
  const cell = root.querySelectorAll("[data-slot]").find(c => c.dataset.slot === "12");
  assert.equal(cell.attrs.get("tabindex"), "0");
  root.handlers.focusin({ target: cell });
  assert.equal(detail.textContent, "Oak Log ×5");
  let prevented = false;
  root.handlers.keydown({ target: cell, key: "Enter", shiftKey: true, preventDefault: () => { prevented = true; } });
  assert.deepEqual(clicks, [["quick", 12, 0]]);
  assert.equal(prevented, true);
  v.show({ ...inv, pending: true });
  assert.doesNotMatch(detail.textContent, /pending/i);
  assert.equal(cell.attrs.get("aria-disabled"), "true");
  v.show({ ...inv, ready: false });
  root.handlers.keydown({ target: cell, key: " ", preventDefault() {} });
  assert.equal(clicks.length, 1);
  v.show(inv);
  v.hotbarSwap(3);
  assert.equal(clicks.length, 1);
  root.handlers.focusin({ target: cell });
  v.hotbarSwap(3);
  assert.deepEqual(clicks.at(-1), ["swap", 12, 3]);
  root.handlers.focusout({});
  assert.equal(detail.hidden, false);
  assert.equal(detail.textContent, "Select an item to inspect it.");
  v.hide();
  assert.equal(detail.hidden, true);
});
