(() => {
const modules = {
  "./viewer.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const feed_js_1 = require("./feed.js");
const renderer_js_1 = require("./renderer.js");
const viewer_control_js_1 = require("./viewer-control.js");
const viewer_inventory_js_1 = require("./viewer-inventory.js");
const viewer_hud_js_1 = require("./viewer-hud.js");
const chat_js_1 = require("./chat.js");
const touch_js_1 = require("./touch.js");
const viewer_terrain_js_1 = require("./viewer-terrain.js");
const entity_glue_js_1 = require("./entity-glue.js");
const pack_source_js_1 = require("./pack-source.js");
const texture_pack_js_1 = require("./texture-pack.js");
const viewer_debug_js_1 = require("./viewer-debug.js");
const pairing_js_1 = require("./pairing.js");
const protocol_js_1 = require("./protocol.js");
const play_view_js_1 = require("./play-view.js");
const viewer_shell_js_1 = require("./viewer-shell.js");
const shell = new viewer_shell_js_1.ViewerShell();
const canvas = document.querySelector(".viewport > canvas");
const form = document.querySelector("form");
const input = document.querySelector("#secret");
const remember = document.querySelector("#remember");
const connect = document.querySelector("#connect");
const panel = document.querySelector("#connection");
const feedStatus = document.querySelector("#feed-status");
const rendererStatus = document.querySelector("#renderer-status");
const textureStatus = document.querySelector("#texture-status");
const hudRoot = document.querySelector("#hud");
const hudHealth = document.querySelector("#hud-health");
const hudFood = document.querySelector("#hud-food");
const hearts = document.querySelector("#hearts");
const hunger = document.querySelector("#hunger");
function paintMeter(root, value) {
    if (root.children.length !== 10)
        root.replaceChildren(...Array.from({ length: 10 }, () => document.createElement("i")));
    [...root.children].forEach((icon, i) => {
        const fill = Math.max(0, Math.min(2, Math.floor(value) - i * 2));
        icon.dataset.fill = String(fill);
    });
}
const hudIce = document.querySelector("#ice-road");
const hudHeld = document.querySelector("#hud-held");
const hudSlots = [...document.querySelectorAll("#hud-slots li")];
const hudIcons = hudSlots.map(element => element.querySelector(".icon"));
const cueRoot = document.querySelector("#cue");
const cueIcon = cueRoot.querySelector(".icon");
const cueHeading = document.querySelector("#cue-heading");
const cueText = document.querySelector("#cue-text");
const playView = new play_view_js_1.PlayView();
const inventoryRoot = document.querySelector("#inventory");
const inventoryHint = document.querySelector("#inventory-hint");
const carried = document.querySelector("#carried");
let loadedAtlas = null;
let shownHud = null;
let shownCue = null;
let texturePack = null;
let textureLoadState = "idle";
let entitySink = null;
function syncTextureStatus() {
    textureStatus.value = (0, texture_pack_js_1.texturePackStatus)(texturePack, textureLoadState, active?.isTextured ?? false);
    textureStatus.hidden = textureLoadState !== "settled"
        || !!(texturePack?.atlas && texturePack.failures.length === 0 && active?.isTextured);
}
const GUI_FEATURES = {
    crosshair: ["crosshair"],
    hearts: ["heart_container", "heart_full", "heart_half"],
    food: ["food_empty", "food_full", "food_half"],
    hotbar: ["hotbar", "hotbar_selection"],
    slots: ["inventory"],
};
const packs = new texture_pack_js_1.ProtocolPack((protocol, signal, previous) => (0, texture_pack_js_1.loadTexturePack)({
    fetch: (input, init) => fetch(input, init),
    createImageBitmap: (blob, options) => createImageBitmap(blob, options),
    createObjectURL: blob => URL.createObjectURL(blob),
    revokeObjectURL: url => URL.revokeObjectURL(url),
}, protocol, signal, previous), (pack, state) => {
    texturePack = pack;
    textureLoadState = state;
    loadedAtlas = pack?.atlas ?? null;
    if (pack && pack.failures.length > 0)
        console.warn(`Texture pack incomplete: ${pack.failures.join("; ")}`);
    const root = document.documentElement;
    for (const name of pack_source_js_1.GUI_SPRITES) {
        const url = pack?.gui.get(name);
        if (url)
            root.style.setProperty(`--gui-${name}`, `url("${url}")`);
        else
            root.style.removeProperty(`--gui-${name}`);
    }
    for (const [feature, names] of Object.entries(GUI_FEATURES))
        root.toggleAttribute(`data-gui-${feature}`, names.every(name => pack?.gui.has(name)));
    entitySink?.setPack(pack?.entities ?? null);
    syncIcons(shownHud);
    (0, viewer_hud_js_1.drawItemIcon)(cueIcon, loadedAtlas, shownCue?.item);
    inventoryView.setAtlas(loadedAtlas);
    inventoryView.setArt(key => pack?.gui.get(key) ?? null);
    active?.setAtlas(loadedAtlas);
    syncTextureStatus();
    syncMiningMeter();
});
function syncIcons(state) {
    hudIcons.forEach((canvas, i) => {
        const item = state?.slots[i]?.item;
        const drawn = (0, viewer_hud_js_1.drawItemIcon)(canvas, loadedAtlas, item);
        hudSlots[i].toggleAttribute("data-no-icon", item !== undefined && !drawn);
    });
}
const mining = document.querySelector("#mining");
const miningBar = mining.querySelector("progress");
const miningText = mining.querySelector("output");
let overlayDrawn = false;
function syncMiningMeter() {
    mining.hidden = hudRoot.hidden || miningBar.value <= 0 || overlayDrawn;
}
const chatRoot = document.querySelector("#chat");
const chatLog = document.querySelector("#chat-log");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");
const chatNote = document.querySelector("#chat-note");
const touchRoot = document.querySelector("#touch");
const touchStick = document.querySelector("#touch-stick");
const touchThumb = document.querySelector("#touch-thumb");
const touchLook = document.querySelector("#touch-look");
const touchSprint = document.querySelector('#touch [data-action="sprint"]');
const touchSneak = document.querySelector('#touch [data-action="sneak"]');
const chatClose = document.querySelector("#chat-close");
const labels = {
    detached: "Disconnected",
    pairing: "Pairing…",
    loading: "Loading current terrain…",
    waiting: "Waiting for the bot…",
    unsupported: `Terrain viewing requires Minecraft ${(0, protocol_js_1.minecraftVersionList)()} support in this build.`,
    pack_mismatch: "The viewer pack does not match the bot’s Minecraft version. Build a pack from the matching client JAR.",
    ready: "Connected",
    "rate-limited": "Rate limited. Retrying…",
    expired: "Viewer lease ended. Pair again to reconnect.",
    offline: "Viewer unavailable. Check that it is enabled and use its current URL.",
    rejected: "Pairing denied. Check the secret and use the current viewer URL.",
};
let mismatch = null;
let active = null;
const terrain = new viewer_terrain_js_1.ViewerTerrain(air => {
    const renderer = new renderer_js_1.TerrainRenderer(canvas, {
        airStateIds: air,
        onStatus(status) {
            shell.renderer(status === "ready");
            rendererStatus.hidden = status === "ready";
            rendererStatus.value = status === "lost" ? "WebGL2 context lost. Waiting for recovery…" : "WebGL2 unavailable";
        },
        onBreakingDrawn(drawn) {
            if (active !== null && active !== renderer)
                return;
            overlayDrawn = drawn;
            syncMiningMeter();
        },
        onTextureStatus() {
            syncTextureStatus();
            syncMiningMeter();
        },
    }, () => shell.frame());
    active = renderer;
    if (loadedAtlas)
        renderer.setAtlas(loadedAtlas);
    syncTextureStatus();
    return renderer;
}, renderer => entitySink = (0, entity_glue_js_1.createEntitySink)(renderer, texturePack?.entities ?? null));
let heldTimer;
const hud = new viewer_hud_js_1.ViewerHud({
    show(state) {
        if (!state || !shownHud || state.selected !== shownHud.selected || state.slots[state.selected]?.item !== shownHud.slots[shownHud.selected]?.item) {
            window.clearTimeout(heldTimer);
            hudHeld.classList.toggle("held-visible", !!state);
            if (state)
                heldTimer = window.setTimeout(() => hudHeld.classList.remove("held-visible"), 1800);
        }
        shownHud = state;
        control.showHotbar(state?.selected ?? null);
        syncIcons(state);
        hudRoot.hidden = !state;
        terrain.setBreaking(state?.breaking ?? null);
        if (!state) {
            hudIce.hidden = true;
            mining.hidden = true;
            return;
        }
        hudHealth.textContent = String(Math.round(state.health * 10) / 10);
        hudFood.textContent = String(state.food);
        hudIce.hidden = !state.ice;
        paintMeter(hearts, state.health);
        paintMeter(hunger, state.food);
        hudHeld.textContent = (0, viewer_hud_js_1.heldLabel)(state);
        hudSlots.forEach((element, i) => {
            const slot = state.slots[i];
            const selected = i === state.selected;
            if (selected)
                element.setAttribute("aria-current", "true");
            else
                element.removeAttribute("aria-current");
            element.querySelector(".item").textContent = slot ? (0, viewer_hud_js_1.itemLabel)(slot.item) : "";
            element.querySelector(".count").textContent = slot && slot.count > 1 ? String(slot.count) : "";
            element.setAttribute("aria-label", `Slot ${i + 1}: ${slot ? `${(0, viewer_hud_js_1.itemLabel)(slot.item)} ×${slot.count}` : "empty"}${selected ? ", selected" : ""}`);
        });
        const progress = state.mining ?? 0;
        miningBar.value = progress;
        syncMiningMeter();
        miningText.value = `${progress}%`;
    },
});
const tutorial = new viewer_hud_js_1.ViewerTutorial({
    show(cue) {
        shownCue = cue;
        cueRoot.hidden = !cue;
        cueHeading.textContent = cue?.heading ?? "";
        cueText.textContent = cue?.text ?? "";
        (0, viewer_hud_js_1.drawItemIcon)(cueIcon, loadedAtlas, cue?.item);
    },
});
const chat = new chat_js_1.ViewerChat({
    show(lines) {
        chatRoot.hidden = lines.length === 0 && !chatRoot.classList.contains("open");
        chatLog.replaceChildren(...lines.map(line => {
            const item = document.createElement("li");
            item.textContent = line;
            return item;
        }));
        chatLog.scrollTop = chatLog.scrollHeight;
    },
});
let touchMode = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false;
function syncTouch() {
    document.body.classList.toggle("touch", touchMode);
    touchSprint.setAttribute("aria-pressed", String(touch.sprint));
    touchSneak.setAttribute("aria-pressed", String(touch.sneak));
    for (const button of touchRoot.querySelectorAll("button.held"))
        if (!touch.active)
            button.classList.remove("held");
    if (!touch.stickOffset) {
        touchThumb.style.removeProperty("left");
        touchThumb.style.removeProperty("bottom");
        touchThumb.style.setProperty("--tx", "0px");
        touchThumb.style.setProperty("--ty", "0px");
    }
}
const touch = new touch_js_1.TouchSurface({
    keys: bits => control.touchKeys(bits),
    look: (dx, dy) => control.touchLook(dx, dy),
    abort: bits => control.touchAbort(bits),
});
function cancelTouch() {
    touch.cancel();
    syncTouch();
}
const inventoryView = new viewer_inventory_js_1.InventoryView(inventoryRoot, carried, inventoryHint, {
    click: (op, slot, button) => control.inventoryClick(op, slot, button),
}, undefined, document.querySelector("#item-detail"));
const control = new viewer_control_js_1.ViewerControl({
    state(view) {
        playView.show(view);
        setChatOpen(view.chatOpen, view.chatSeed);
        if (view.chatOpen)
            chatNote.value = view.chatNote;
        if (view.mode === "play" && !view.chatOpen && document.activeElement instanceof HTMLElement && document.activeElement !== document.body)
            document.activeElement.blur();
        shell.setMode(playView.pauseVisible ? "pause" : view.mode, view.checkpoint, view.playConfirmed);
        terrain.setManual(view.mode === "play");
        document.body.dataset.controlMode = view.mode;
        document.body.classList.toggle("playing", view.mode === "play");
        touchRoot.hidden = view.mode !== "play" || view.chatOpen;
        if (touchRoot.hidden)
            cancelTouch();
    },
    lock() {
        try {
            const pending = canvas.requestPointerLock();
            if (pending instanceof Promise)
                pending.catch(() => control.lockDenied());
        }
        catch {
            control.lockDenied();
        }
    },
    unlock() {
        if (document.pointerLockElement)
            document.exitPointerLock();
    },
    inventory(inv) {
        if (inv)
            inventoryView.show(inv);
        else
            inventoryView.hide();
    },
    marker: point => terrain.setMarker(point),
    say: (grant, id, text) => feed.sendChat(grant, id, text),
});
const debug = new viewer_debug_js_1.ViewerDebug(document.querySelector("#debug-left"), document.querySelector("#debug-right"), {
    now: () => performance.now(),
    frame: callback => requestAnimationFrame(callback),
    cancel: handle => cancelAnimationFrame(handle),
    control: () => control.mode,
    sections: () => (active ? terrain.sectionCount : null),
    gpu() {
        if (!active)
            return null;
        try {
            const gl = canvas.getContext("webgl2");
            if (!gl)
                return null;
            const info = gl.getExtension("WEBGL_debug_renderer_info");
            const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
            return typeof name === "string" && name !== "" ? name.slice(0, 64) : null;
        }
        catch {
            return null;
        }
    },
    viewport: () => ({ width: canvas.width, height: canvas.height, ratio: window.devicePixelRatio || 1 }),
});
let connected = false;
const feed = new feed_js_1.ViewerFeed({
    apply(batch) {
        shell.world(batch.status === "ready" ? batch.epoch : null);
        if (batch.status === "ready")
            packs.select(batch.protocol);
        if (batch.status === "pack_mismatch")
            mismatch = batch;
        terrain.apply(batch);
        hud.apply(batch);
        chat.apply(batch);
        tutorial.apply(batch);
        control.apply(batch);
        debug.apply(batch);
    },
    reset() {
        shell.world(null);
        terrain.reset();
        hud.reset();
        chat.reset();
        tutorial.reset();
        control.reset();
        debug.reset();
    },
    outbound: () => {
        const outbound = control.outbound();
        return debug.requested() ? { ...outbound, d: 1 } : outbound;
    },
    settled() {
        control.settled();
    },
    paired(secret) {
        pairing.paired(secret);
    },
    status(status) {
        if (status === "rejected")
            pairing.rejected();
        feedStatus.value = status === "pack_mismatch" && mismatch ? (0, protocol_js_1.packMismatchLabel)(mismatch.protocol, mismatch.packProtocol) : labels[status];
        const attached = status !== "detached" && status !== "expired" && status !== "offline" && status !== "rejected";
        if (attached && panel.contains(document.activeElement) && document.activeElement instanceof HTMLElement)
            document.activeElement.blur();
        if (status === "loading" && connected)
            feedStatus.value = "Connection interrupted. Reconnecting…";
        if (status === "ready")
            connected = true;
        if (!attached || status === "pairing")
            connected = false;
        panel.hidden = attached;
        shell.status(status, attached, feedStatus.value);
        feedStatus.hidden = status === "ready";
        if (!attached)
            control.reset();
        if (!attached || status === "pairing")
            packs.detach();
        debug.setStatus(status);
    },
});
const pairing = (0, pairing_js_1.bindPairingForm)(form, input, remember, secret => feed.attach(secret), () => {
    shell.pairError("Enter the 64-character hexadecimal pairing secret.");
});
document.addEventListener("pointerdown", event => {
    const next = event.pointerType === "touch";
    if (next === touchMode || (event.pointerType !== "touch" && event.pointerType !== "mouse"))
        return;
    touchMode = next;
    if (!touchMode)
        cancelTouch();
    else
        syncTouch();
}, true);
function holdButton(button) {
    const hold = button.dataset.touch;
    button.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse")
            return;
        event.preventDefault();
        try {
            button.setPointerCapture(event.pointerId);
        }
        catch { }
        if (touch.beginHold(event.pointerId, hold))
            button.classList.add("held");
    });
    button.addEventListener("pointerup", event => {
        touch.end(event.pointerId);
        button.classList.remove("held");
        syncTouch();
    });
    for (const name of ["pointercancel", "lostpointercapture"])
        button.addEventListener(name, (event => {
            touch.lose(event.pointerId);
            button.classList.remove("held");
            syncTouch();
        }));
    button.addEventListener("click", event => {
        if (event.detail === 0)
            touch.tap(hold);
    });
}
for (const button of touchRoot.querySelectorAll("button[data-touch]"))
    holdButton(button);
function zone(element, begin, onMove) {
    element.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse")
            return;
        event.preventDefault();
        try {
            element.setPointerCapture(event.pointerId);
        }
        catch { }
        if (begin(event.pointerId, event.clientX, event.clientY))
            onMove?.();
    });
    element.addEventListener("pointermove", event => {
        if (event.pointerType === "mouse")
            return;
        event.preventDefault();
        touch.move(event.pointerId, event.clientX, event.clientY);
        onMove?.();
    });
    element.addEventListener("pointerup", event => {
        touch.end(event.pointerId);
        syncTouch();
    });
    for (const name of ["pointercancel", "lostpointercapture"])
        element.addEventListener(name, (event => {
            touch.lose(event.pointerId);
            syncTouch();
        }));
}
zone(touchStick, (id, x, y) => {
    if (!touch.beginStick(id, x, y))
        return false;
    const box = touchStick.getBoundingClientRect();
    touchThumb.style.setProperty("left", `${x - box.left - touchThumb.offsetWidth / 2}px`);
    touchThumb.style.setProperty("bottom", `${box.bottom - y - touchThumb.offsetHeight / 2}px`);
    return true;
}, () => {
    const offset = touch.stickOffset;
    touchThumb.style.setProperty("--tx", `${offset?.x ?? 0}px`);
    touchThumb.style.setProperty("--ty", `${offset?.y ?? 0}px`);
});
zone(touchLook, (id, x, y) => touch.beginLook(id, x, y));
touchRoot.addEventListener("click", event => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "sprint")
        touch.toggleSprint();
    else if (action === "sneak")
        touch.toggleSneak();
    else if (action === "pause")
        control.keyDown("Escape", false);
    else if (action === "inventory")
        control.keyDown("KeyE", false);
    else if (action === "chat")
        control.openChat();
    else if (action === "command")
        control.openChat("/");
    syncTouch();
});
hudRoot.querySelector("#hud-slots").addEventListener("click", event => {
    const index = hudSlots.indexOf(event.target.closest("li"));
    if (touchMode && index >= 0)
        control.touchSlot(index);
});
playView.bind(control, () => touchMode);
chatClose.addEventListener("click", () => control.closeChat());
function setChatOpen(open, seed = "") {
    if (chatRoot.classList.contains("open") === open)
        return;
    chatRoot.classList.toggle("open", open);
    chatForm.hidden = !open;
    chatNote.value = "";
    if (open) {
        chatRoot.hidden = false;
        chatInput.value = seed;
        chatInput.focus();
        chatInput.setSelectionRange(seed.length, seed.length);
        chatLog.scrollTop = chatLog.scrollHeight;
    }
    else {
        chatInput.value = "";
        chatInput.blur();
        chatRoot.hidden = chatLog.childElementCount === 0;
    }
}
chatForm.addEventListener("submit", event => {
    event.preventDefault();
    control.submitChat(chatInput.value);
});
chatInput.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.isComposing)
        return;
    if (event.code === "Escape") {
        event.preventDefault();
        if (!event.repeat)
            control.closeChat();
    }
    else if (event.code === "Enter" || event.code === "NumpadEnter" || event.key === "Enter") {
        event.preventDefault();
        if (!event.repeat)
            control.submitChat(chatInput.value);
    }
    else if (event.code === "KeyT" && event.repeat && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
    }
});
chatForm.addEventListener("focusout", () => {
    if (control.chatOpen)
        setTimeout(() => {
            if (control.chatOpen && !chatForm.contains(document.activeElement))
                chatInput.focus();
        }, 0);
});
chatForm.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.code === "Escape" && !event.repeat)
        control.closeChat();
});
document.addEventListener("pointerlockchange", () => control.lockChanged(document.pointerLockElement === canvas));
document.addEventListener("pointerlockerror", () => control.lockDenied());
const CTRL_PLAY_KEYS = new Set(["ControlLeft", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "ShiftLeft", "ShiftRight"]);
document.addEventListener("keydown", event => {
    if (shell.handleKey(event))
        return;
    if (event.metaKey || event.altKey || (event.code !== "F3" && event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")))
        return;
    if (event.ctrlKey && !(control.mode === "play" && CTRL_PLAY_KEYS.has(event.code)))
        return;
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit && control.mode === "inventory") {
        event.preventDefault();
        inventoryView.hotbarSwap(Number(digit[1]) - 1);
        return;
    }
    if (event.code === "F3" && !event.shiftKey) {
        event.preventDefault();
        if (!event.repeat)
            debug.toggle();
        return;
    }
    if (event.key === "/" && !event.repeat && !event.ctrlKey && control.openChat("/")) {
        event.preventDefault();
        return;
    }
    if (control.keyDown(event.code, event.repeat))
        event.preventDefault();
});
document.addEventListener("keyup", event => control.keyUp(event.code));
canvas.addEventListener("mousedown", event => {
    if (control.mode !== "play")
        return;
    event.preventDefault();
    if (control.captureOnClick())
        return;
    control.mouseDown(event.button);
});
document.addEventListener("mouseup", event => control.mouseUp(event.button));
canvas.addEventListener("wheel", event => control.wheel(event, document.pointerLockElement === canvas), { passive: false });
canvas.addEventListener("contextmenu", event => event.preventDefault());
document.addEventListener("mousemove", event => {
    if (document.pointerLockElement === canvas)
        control.mouseMove(event.movementX, event.movementY);
});
window.addEventListener("blur", () => {
    control.focusLost();
    cancelTouch();
});
function updateVisibility() {
    if (document.visibilityState === "hidden") {
        control.focusLost();
        cancelTouch();
    }
    if (document.visibilityState === "visible")
        terrain.snapCamera();
    feed.setHidden(document.visibilityState === "hidden");
}
document.addEventListener("visibilitychange", updateVisibility);
window.addEventListener("pagehide", () => {
    input.value = "";
    feed.detach();
    control.reset();
    cancelTouch();
});
updateVisibility();
connect.disabled = false;
pairing.restore();
  },
  "./feed.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerFeed = exports.VISIBLE_INTERVAL_MS = void 0;
const wire_js_1 = require("./wire.js");
const authFailures = [401, 403, 404, 410];
exports.VISIBLE_INTERVAL_MS = 60;
const hiddenInterval = 1000;
const requestTimeout = 6000;
function retryDelay(response) {
    const header = response.headers.get("Retry-After");
    if (!header)
        return 500;
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
    return Number.isNaN(delay) ? 500 : Math.max(250, Math.min(15_000, delay));
}
class ViewerFeed {
    events;
    request;
    auth = null;
    cursor = { epoch: 0, seq: 0 };
    stableStatus = "loading";
    timer = null;
    pending = null;
    lastStart = -Infinity;
    retryAt = 0;
    failures = 0;
    hidden = false;
    chatJob = null;
    constructor(events, request = (input, init) => fetch(input, init)) {
        this.events = events;
        this.request = request;
    }
    attach(secret) {
        if (!/^[0-9a-f]{64}$/i.test(secret))
            throw new Error("Invalid pairing secret");
        this.stop();
        this.auth = { kind: "pairing", token: secret };
        this.events.status("pairing");
        this.schedule();
    }
    sendChat(grant, id, text) {
        if (!this.auth || this.auth.kind !== "lease" || this.chatJob)
            return Promise.resolve("failed");
        return new Promise(resolve => {
            this.chatJob = { grant, id, text, resolve };
            this.cancelTimer();
            this.schedule();
        });
    }
    settleChat(result) {
        const job = this.chatJob;
        this.chatJob = null;
        job?.resolve(result);
    }
    detach() {
        this.disconnect("detached");
    }
    setHidden(hidden) {
        if (hidden === this.hidden)
            return;
        this.hidden = hidden;
        this.cancelTimer();
        this.schedule();
    }
    clearCursor() {
        this.cursor = { epoch: 0, seq: 0 };
        this.stableStatus = "loading";
        this.events.reset();
    }
    cancelTimer() {
        if (this.timer !== null)
            clearTimeout(this.timer);
        this.timer = null;
    }
    stop() {
        this.settleChat("failed");
        this.auth = null;
        this.retryAt = this.failures = 0;
        this.cancelTimer();
        this.pending?.abort();
        this.clearCursor();
    }
    disconnect(status) {
        this.stop();
        this.events.status(status);
    }
    schedule() {
        if (!this.auth || this.pending || this.timer !== null)
            return;
        const interval = this.hidden ? hiddenInterval : exports.VISIBLE_INTERVAL_MS;
        const start = Math.max(this.retryAt, this.lastStart + interval);
        this.timer = setTimeout(() => { void this.pull(); }, Math.max(0, Math.ceil(start - performance.now())));
    }
    async pull() {
        this.timer = null;
        const auth = this.auth;
        if (!auth || this.pending)
            return;
        const active = new AbortController();
        const timeout = setTimeout(() => active.abort(), requestTimeout);
        this.pending = active;
        this.lastStart = performance.now();
        const pairing = auth.kind === "pairing";
        const job = pairing ? null : this.chatJob;
        let carried = false;
        try {
            const headers = { Authorization: `Bearer ${auth.token}` };
            if (!pairing)
                headers["Content-Type"] = "application/json";
            if (job) {
                this.chatJob = null;
                let outcome = "failed";
                try {
                    const reply = await this.request("/chat", {
                        method: "POST", headers, body: JSON.stringify({ epoch: this.cursor.epoch, grant: job.grant, id: job.id, text: job.text }),
                        credentials: "omit", cache: "no-store", mode: "same-origin", redirect: "error",
                        referrerPolicy: "same-origin", signal: active.signal,
                    });
                    await reply.body?.cancel();
                    if (reply.ok)
                        outcome = "sent";
                    else if (reply.status === 429)
                        outcome = "limited";
                    else if (reply.status !== 502 && reply.status !== 504)
                        outcome = "rejected";
                    if (this.auth === auth && (reply.status === 401 || reply.status === 403 || reply.status === 410)) {
                        job.resolve("rejected");
                        this.disconnect("expired");
                        return;
                    }
                }
                catch {
                    outcome = "failed";
                }
                job.resolve(outcome);
                return;
            }
            const body = pairing ? undefined : JSON.stringify({ ...this.cursor, ...this.events.outbound?.(this.cursor) });
            carried = !pairing;
            const result = await this.request(pairing ? "/session" : "/next", {
                method: "POST", headers, body,
                credentials: "omit", cache: "no-store", mode: "same-origin", redirect: "error",
                referrerPolicy: "same-origin", signal: active.signal,
            });
            if (this.auth !== auth) {
                await result.body?.cancel();
                return;
            }
            if (!result.ok) {
                await result.body?.cancel();
                if (this.auth !== auth)
                    return;
                if (result.status === 429) {
                    this.retryAt = performance.now() + retryDelay(result);
                    this.events.status("rate-limited");
                    return;
                }
                if (authFailures.includes(result.status)) {
                    this.disconnect(pairing ? "rejected" : "expired");
                    return;
                }
                throw new Error("Viewer request failed");
            }
            if (pairing) {
                const lease = (0, wire_js_1.decodeLease)(await (0, wire_js_1.readBytes)(result, wire_js_1.MAX_SESSION_BYTES));
                if (this.auth !== auth)
                    return;
                if (active.signal.aborted)
                    throw new Error("Viewer request timed out");
                this.auth = { kind: "lease", token: lease };
                this.events.paired?.(auth.token);
                this.events.status("loading");
            }
            else if (result.status === 204) {
                if (active.signal.aborted)
                    throw new Error("Viewer request timed out");
                this.events.status(this.stableStatus);
            }
            else {
                const batch = (0, wire_js_1.decodeBatch)(await (0, wire_js_1.readBytes)(result, wire_js_1.MAX_BATCH_BYTES));
                if (this.auth !== auth)
                    return;
                if (active.signal.aborted)
                    throw new Error("Viewer request timed out");
                if (batch.epoch === this.cursor.epoch && batch.seq < this.cursor.seq)
                    throw new Error("Viewer cursor regressed");
                this.events.apply(batch);
                this.cursor = { epoch: batch.epoch, seq: batch.seq };
                this.stableStatus = batch.status;
                this.events.status(batch.status);
            }
            this.retryAt = this.failures = 0;
        }
        catch {
            if (this.auth !== auth)
                return;
            if (pairing || ++this.failures >= 3) {
                this.disconnect("offline");
            }
            else {
                this.clearCursor();
                this.retryAt = performance.now() + this.failures * 250;
                this.events.status("loading");
            }
        }
        finally {
            clearTimeout(timeout);
            this.pending = null;
            if (carried && this.auth === auth)
                this.events.settled?.();
            this.schedule();
        }
    }
}
exports.ViewerFeed = ViewerFeed;
  },
  "./renderer.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TerrainRenderer = exports.GHOST_ALPHA = void 0;
const camera_js_1 = require("./camera.js");
const render_quality_js_1 = require("./render-quality.js");
const atmosphere_js_1 = require("./atmosphere.js");
const camera_sampler_js_1 = require("./camera-sampler.js");
const terrain_scene_js_1 = require("./terrain-scene.js");
const pending_sections_js_1 = require("./pending-sections.js");
const mesh_worker_client_js_1 = require("./mesh-worker-client.js");
const atlas_js_1 = require("./atlas.js");
const liquid_js_1 = require("./liquid.js");
const section_batch_js_1 = require("./section-batch.js");
const terrain_js_1 = require("./terrain.js");
const breakVertexStride = 10 * Float32Array.BYTES_PER_ELEMENT;
const pathVertexStride = 6 * Float32Array.BYTES_PER_ELEMENT;
exports.GHOST_ALPHA = 0.35;
const missingTint = [0.55, 0.85, 1, 0.35];
const conflictTint = [1, 0.15, 0.1, 0.6];
const conflictTintAlpha = Number.isInteger(conflictTint[3]) ? conflictTint[3].toFixed(1) : String(conflictTint[3]);
const vertexSource = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_color;
layout(location = 2) in vec2 a_corner;
layout(location = 3) in vec2 a_tile;
layout(location = 4) in float a_material;
layout(location = 5) in float a_darkness;
layout(location = 6) in float a_mark;
uniform mat4 u_camera;
uniform vec3 u_offset;
uniform float u_positionScale;
uniform float u_uvScale;
out vec3 v_color;
out float v_shade;
out vec2 v_local;
flat out vec2 v_tile;
flat out float v_material;
flat out float v_mark;
out highp vec3 v_relative;
void main() {
  v_relative = a_position / u_positionScale + u_offset;
  gl_Position = u_camera * vec4(v_relative, 1.0);
  gl_PointSize = 7.0;
  v_color = a_color;
  v_shade = 1.0 - a_darkness;
  v_local = a_corner / u_uvScale * ${atlas_js_1.TILE_SIZE}.0;
  v_tile = a_tile;
  v_material = a_material;
  v_mark = a_mark;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in highp vec3 v_relative;
const vec3 sky = vec3(${atmosphere_js_1.sky.join(", ")});
in vec3 v_color;
in float v_shade;
in vec2 v_local;
flat in vec2 v_tile;
flat in float v_material;
flat in float v_mark;
uniform bool u_textured;
uniform bool u_water;
uniform bool u_overlay;
uniform vec2 u_atlasSize;
uniform sampler2D u_atlas;
uniform vec4 u_liquidFrames[${liquid_js_1.LIQUID_SPRITES.length}];
uniform float u_ghostAlpha;
uniform vec4 u_ghostTint;
out vec4 color;
vec4 tileSample(vec2 tile, vec2 local, float level) {
  float inset = 0.5 * exp2(level);
  vec2 texel = tile * ${atlas_js_1.TILE_SIZE}.0 + clamp(local, inset, ${atlas_js_1.TILE_SIZE}.0 - inset);
  return textureLod(u_atlas, texel / u_atlasSize, level);
}
vec4 terrainSample(vec2 tile, vec2 local) {
  vec2 dx = dFdx(v_local), dy = dFdy(v_local);
  vec2 width = clamp(abs(dx) + abs(dy), 0.0001, 1.0);
  vec2 edge = floor(local + 0.5);
  vec2 sharp = edge + clamp((local - edge) / width, -0.5, 0.5);
  float span = max(dot(dx, dx), dot(dy, dy));
  float lod = clamp(0.5 * log2(max(span, 1.0)), 0.0, ${Math.log2(atlas_js_1.TILE_SIZE)}.0);
  float level = floor(lod);
  vec4 filtered = tileSample(tile, level == 0.0 ? sharp : local, level);
  if (lod > level) filtered = mix(filtered, tileSample(tile, local, level + 1.0), fract(lod));
  if (v_material == 1.0 && filtered.a < 0.999) {
    vec4 base = tileSample(tile, floor(local) + 0.5, 0.0);
    float coverage = smoothstep(0.5, 0.7, filtered.a) * smoothstep(0.0, 1.0, lod);
    vec3 solid = min(filtered.rgb / max(filtered.a, 0.5), vec3(1.0));
    return mix(base, vec4(solid, 1.0), coverage);
  }
  return filtered;
}
vec4 surface() {
  if (u_overlay) {
    if (!u_textured || v_tile.x > 254.5) discard;
    vec4 stage = tileSample(v_tile, floor(v_local) + 0.5, 0.0);
    if (stage.a < 0.004) discard;
    return stage;
  }
  if (u_textured && v_tile.x < 254.5) {
    vec2 tile = v_tile;
    vec2 local = v_local;
    if (v_material >= ${liquid_js_1.FIRST_LIQUID_MATERIAL}.0) {
      int sprite = int(v_material) - ${liquid_js_1.FIRST_LIQUID_MATERIAL};
      if (sprite >= ${liquid_js_1.FLOW_TOP_MATERIAL_OFFSET}) {
        sprite -= ${liquid_js_1.FLOW_TOP_MATERIAL_OFFSET};
        local = fract(local / ${atlas_js_1.TILE_SIZE}.0) * ${atlas_js_1.TILE_SIZE}.0;
      }
      vec4 frame = u_liquidFrames[sprite];
      if (all(equal(frame.xy, v_tile))) tile = frame.zw;
    }
    vec4 sampled = terrainSample(tile, local);
    if (u_water) {
      if (sampled.a < 0.004) discard;
      vec3 normal = normalize(cross(dFdx(v_relative), dFdy(v_relative)));
      float grazing = 1.0 - clamp(abs(dot(normal, normalize(v_relative))), 0.0, 1.0);
      float reflection = 0.42 * abs(normal.y) * pow(grazing, 4.0);
      vec3 water = sampled.rgb * vec3(0.247, 0.463, 0.894) * v_shade;
      return vec4(mix(water, sky, reflection), mix(sampled.a, 1.0, reflection));
    }
    if (sampled.a < 0.5) {
      if (v_material == 1.0) discard;
      return vec4(v_color * v_shade, 1.0);
    }
    return vec4(sampled.rgb * v_shade, 1.0);
  }
  return vec4(v_color * v_shade, 1.0);
}
void main() {
  color = surface();
  if (v_mark > 0.5) color.rgb = mix(color.rgb, vec3(${conflictTint.slice(0, 3).join(", ")}), ${conflictTintAlpha});
  if (u_ghostAlpha > 0.0) color = vec4(mix(color.rgb, u_ghostTint.rgb, u_ghostTint.a), u_ghostAlpha);
}`;
function compile(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader)
        return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        return shader;
    gl.deleteShader(shader);
    return null;
}
function makePipeline(gl) {
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    if (!vertex)
        return null;
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!fragment) {
        gl.deleteShader(vertex);
        return null;
    }
    const program = gl.createProgram();
    if (program) {
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.detachShader(program, vertex);
        gl.detachShader(program, fragment);
    }
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!program)
        return null;
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const camera = gl.getUniformLocation(program, "u_camera");
        const offset = gl.getUniformLocation(program, "u_offset");
        const textured = gl.getUniformLocation(program, "u_textured");
        const atlasSize = gl.getUniformLocation(program, "u_atlasSize");
        const atlas = gl.getUniformLocation(program, "u_atlas");
        const overlay = gl.getUniformLocation(program, "u_overlay");
        const positionScale = gl.getUniformLocation(program, "u_positionScale");
        const uvScale = gl.getUniformLocation(program, "u_uvScale");
        const water = gl.getUniformLocation(program, "u_water");
        const liquidFrames = gl.getUniformLocation(program, "u_liquidFrames[0]");
        const ghostAlpha = gl.getUniformLocation(program, "u_ghostAlpha");
        const ghostTint = gl.getUniformLocation(program, "u_ghostTint");
        if (camera && offset && textured && atlasSize && atlas && overlay && positionScale && uvScale && water && liquidFrames && ghostAlpha && ghostTint) {
            return { program, camera, offset, textured, atlasSize, atlas, overlay, positionScale, uvScale, water, liquidFrames, ghostAlpha, ghostTint };
        }
    }
    gl.deleteProgram(program);
    return null;
}
function openContext(canvas) {
    try {
        return canvas.getContext("webgl2", { alpha: false, antialias: window.devicePixelRatio <= 1 });
    }
    catch {
        return null;
    }
}
class TerrainRenderer {
    canvas;
    onPresented;
    scene;
    camera;
    quality = new render_quality_js_1.RenderQuality();
    lastFrame = 0;
    continuous = false;
    qualityTimer = null;
    sampledTerrain = false;
    pending = new pending_sections_js_1.PendingSections();
    mesher;
    visibleSections = 0;
    clock;
    meshBudgetMs;
    presented = false;
    work = { cpuMs: 0, uploadBytes: 0, jobs: 0, outstanding: 0, maxJobMs: 0, overruns: 0 };
    gl;
    batches;
    viewMatrix = new Float32Array(16);
    resizeObserver;
    pipeline = null;
    entities = null;
    paths = [];
    pathVertices = new Float32Array(0);
    pathBuffer = null;
    breaking = null;
    breakBuffer = null;
    breakVertices = new Float32Array(terrain_js_1.CUBE_VERTICES * 10);
    atlas = null;
    texture = null;
    textured = false;
    liquidFrames = new Float32Array(liquid_js_1.LIQUID_SPRITES.length * 4);
    liquidTimer = null;
    frame = null;
    disposed = false;
    constructor(canvas, options, onPresented) {
        this.canvas = canvas;
        this.onPresented = onPresented;
        this.scene = new terrain_scene_js_1.TerrainScene(options.airStateIds);
        this.mesher = new mesh_worker_client_js_1.MeshWorkerClient(this.requestDraw, options.workerFactory);
        this.clock = options.clock ?? (() => performance.now());
        this.camera = new camera_sampler_js_1.CameraSampler(this.clock);
        this.meshBudgetMs = options.meshBudgetMs ?? 9;
        if (!Number.isFinite(this.meshBudgetMs) || this.meshBudgetMs < 0)
            throw new RangeError("Expected a nonnegative mesh budget");
        this.onStatus = options.onStatus;
        this.onTextureStatus = options.onTextureStatus;
        this.onBreakingDrawn = options.onBreakingDrawn;
        const gl = this.gl = openContext(canvas);
        this.batches = gl ? Array.from({ length: 4 }, () => new section_batch_js_1.SectionBatch(gl)) : [];
        canvas.addEventListener("webglcontextlost", this.onLost);
        canvas.addEventListener("webglcontextrestored", this.initialize);
        this.resizeObserver = new ResizeObserver(this.requestDraw);
        this.resizeObserver.observe(canvas);
        window.addEventListener("resize", this.requestDraw);
        this.initialize();
    }
    onStatus;
    onTextureStatus;
    onBreakingDrawn;
    breakingDrawn = false;
    setBreakingDrawn(value) {
        if (this.breakingDrawn === value)
            return;
        this.breakingDrawn = value;
        this.onBreakingDrawn?.(value);
    }
    get isTextured() {
        return this.textured;
    }
    setAtlas(atlas) {
        if (this.disposed)
            return;
        this.atlas = atlas;
        if (this.pipeline)
            this.uploadAtlas();
    }
    uploadAtlas() {
        const { gl, atlas } = this;
        this.releaseTexture();
        this.releaseBreakBuffer();
        if (!gl || gl.isContextLost() || !atlas)
            return this.setTextured(false);
        const texture = gl.createTexture();
        if (!texture)
            return this.setTextured(false);
        try {
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.image);
            // Stop at one texel per tile so smaller mip levels never mix neighboring atlas entries.
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, Math.log2(atlas_js_1.TILE_SIZE));
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            if (gl.getError() !== gl.NO_ERROR)
                throw new Error("Texture upload failed");
        }
        catch {
            gl.deleteTexture(texture);
            return this.setTextured(false);
        }
        finally {
            gl.bindTexture(gl.TEXTURE_2D, null);
        }
        this.texture = texture;
        this.setTextured(true);
    }
    releaseTexture() {
        if (this.texture && this.gl && !this.gl.isContextLost())
            this.gl.deleteTexture(this.texture);
        this.texture = null;
    }
    setTextured(value) {
        this.mesher.reset();
        if (this.textured)
            for (const batch of this.batches)
                batch.clear();
        this.pending.clear();
        this.scene.setTextures(value ? this.atlas : null);
        for (const terrain of this.scene.layers)
            terrain.markAllDirty();
        if (this.textured !== value) {
            this.textured = value;
            this.onTextureStatus?.(value);
        }
        this.requestDraw();
    }
    replaceSection(position, states) {
        if (this.disposed)
            return;
        const changed = this.scene.replaceSection(position, states);
        const firstSample = !this.sampledTerrain;
        this.sampledTerrain = true;
        if (changed || firstSample)
            this.requestDraw();
    }
    // Cells holding GHOST_NONE have no ghost; null removes the section's ghosts.
    setGhosts(position, cells) {
        if (this.disposed)
            return;
        this.scene.setGhosts(position, cells);
        this.requestDraw();
    }
    removeSection(position) {
        if (this.disposed || !this.scene.replaceSection(position, null))
            return;
        this.requestDraw();
    }
    setEntityLayer(layer) {
        if (this.disposed || layer === this.entities)
            return;
        this.entities?.release();
        this.entities?.setRequestDraw(null);
        this.entities = layer;
        layer?.setRequestDraw(this.requestDraw);
        if (layer && this.pipeline && this.gl)
            layer.attach(this.gl);
        this.requestDraw();
    }
    setPaths(paths) {
        if (this.disposed)
            return;
        this.paths = paths.map(path => ({ ...path, points: path.points.map((p) => [p[0], p[1], p[2]]) }));
        const count = this.paths.reduce((sum, path) => sum + path.points.length, 0);
        this.pathVertices = new Float32Array(count * 6);
        this.requestDraw();
    }
    setBreaking(value) {
        if (this.disposed)
            return;
        if (value === null) {
            if (this.breaking === null)
                return;
            this.breaking = null;
            this.setBreakingDrawn(false);
            this.requestDraw();
            return;
        }
        const { position, stage } = value;
        if (position.length !== 3 || !position.every(Number.isSafeInteger))
            throw new RangeError("Expected integer block coordinates");
        if (!Number.isInteger(stage) || stage < 0 || stage >= atlas_js_1.BREAK_STAGES)
            throw new RangeError("Expected a break stage from 0 to 9");
        const current = this.breaking;
        if (current?.stage === stage && position.every((v, i) => v === current.position[i]))
            return;
        this.breaking = { position: [position[0], position[1], position[2]], stage };
        this.requestDraw();
    }
    clear() {
        this.mesher.reset();
        this.stopLiquidTimer();
        this.stopQualityTimer();
        this.quality.reset();
        this.continuous = false;
        this.sampledTerrain = false;
        this.camera.clear();
        this.presented = false;
        this.pending.clear();
        this.breaking = null;
        this.setBreakingDrawn(false);
        this.paths = [];
        this.pathVertices = new Float32Array(0);
        this.scene.clear();
        this.entities?.clear();
        this.releaseBuffers();
        if (this.gl && !this.gl.isContextLost())
            this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
        this.requestDraw();
    }
    setPose(eye, look, yaw) {
        if (this.disposed)
            return;
        if (this.camera.setPose(eye, look, yaw))
            this.requestDraw();
    }
    setManual(value) {
        if (this.disposed)
            return;
        this.camera.setManual(value);
        this.requestDraw();
    }
    snapCamera() {
        if (this.disposed)
            return;
        this.camera.snap();
        this.requestDraw();
    }
    get meshWork() {
        return this.work;
    }
    dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        this.canvas.removeEventListener("webglcontextlost", this.onLost);
        this.canvas.removeEventListener("webglcontextrestored", this.initialize);
        window.removeEventListener("resize", this.requestDraw);
        this.resizeObserver.disconnect();
        this.stopDrawing();
        this.clear();
        this.entities?.dispose();
        this.entities?.setRequestDraw(null);
        this.entities = null;
    }
    initialize = () => {
        if (this.disposed || this.pipeline)
            return;
        const { gl } = this;
        if (!gl) {
            this.onStatus?.("unavailable");
            return;
        }
        const pipeline = makePipeline(gl);
        if (!pipeline) {
            this.onStatus?.(gl.isContextLost() ? "lost" : "unavailable");
            return;
        }
        this.pipeline = pipeline;
        this.camera.snap();
        if (this.atlas)
            this.uploadAtlas();
        this.entities?.attach(gl);
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.clearColor(...atmosphere_js_1.sky, 1);
        for (const terrain of this.scene.layers)
            terrain.markAllDirty();
        this.requestDraw();
        this.onStatus?.("ready");
    };
    onLost = (event) => {
        event.preventDefault();
        this.stopDrawing();
        this.onStatus?.("lost");
    };
    stopDrawing() {
        this.mesher.reset();
        this.stopLiquidTimer();
        this.stopQualityTimer();
        this.quality.reset();
        this.continuous = false;
        this.pending.clear();
        this.presented = false;
        if (this.frame !== null) {
            cancelAnimationFrame(this.frame);
            this.frame = null;
        }
        this.setBreakingDrawn(false);
        this.releaseBuffers();
        this.releaseTexture();
        this.entities?.release();
        for (const terrain of this.scene.layers)
            terrain.setTextures(null);
        if (this.textured) {
            this.textured = false;
            this.onTextureStatus?.(false);
        }
        if (this.pipeline && this.gl && !this.gl.isContextLost()) {
            this.gl.useProgram(null);
            this.gl.deleteProgram(this.pipeline.program);
        }
        this.pipeline = null;
    }
    releaseBuffers() {
        if (this.gl && !this.gl.isContextLost()) {
            if (this.pathBuffer)
                this.gl.deleteBuffer(this.pathBuffer);
        }
        for (const batch of this.batches)
            batch.clear();
        this.pathBuffer = null;
        this.releaseBreakBuffer();
    }
    releaseBreakBuffer() {
        if (this.breakBuffer && this.gl && !this.gl.isContextLost())
            this.gl.deleteBuffer(this.breakBuffer);
        this.breakBuffer = null;
    }
    drawBreaking(gl, pipeline, eye) {
        const { breaking, atlas } = this;
        if (!breaking || !atlas)
            return false;
        const [x, y, z] = breaking.position;
        const tile = atlas.breakStages?.[breaking.stage];
        if (tile === undefined || !Number.isInteger(tile) || tile < 0 || tile >= atlas.columns * atlas.rows)
            return false;
        if (!this.scene.terrain.opaqueAt(x, y, z))
            return false;
        this.breakBuffer ??= gl.createBuffer();
        if (!this.breakBuffer) {
            this.stopDrawing();
            if (!gl.isContextLost())
                this.onStatus?.("unavailable");
            return false;
        }
        const count = (0, terrain_js_1.fillCube)(this.breakVertices, [x, y, z], eye, tile % atlas.columns, Math.floor(tile / atlas.columns), (nx, ny, nz) => this.scene.terrain.opaqueAt(nx, ny, nz));
        if (count === 0)
            return false;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.breakBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.breakVertices.subarray(0, count * 10), gl.DYNAMIC_DRAW);
        gl.uniform3f(pipeline.offset, 0, 0, 0);
        gl.uniform1f(pipeline.positionScale, 1);
        gl.uniform1f(pipeline.uvScale, 1);
        gl.uniform1i(pipeline.overlay, 1);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, breakVertexStride, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, breakVertexStride, 3 * Float32Array.BYTES_PER_ELEMENT);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, breakVertexStride, 6 * Float32Array.BYTES_PER_ELEMENT);
        gl.vertexAttribPointer(3, 2, gl.FLOAT, false, breakVertexStride, 8 * Float32Array.BYTES_PER_ELEMENT);
        gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1, -1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.drawArrays(gl.TRIANGLES, 0, count);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.depthFunc(gl.LESS);
        gl.uniform1i(pipeline.overlay, 0);
        return true;
    }
    drawPaths(gl, pipeline, eye) {
        const { paths, pathVertices: vertices } = this;
        if (!vertices.length)
            return;
        this.pathBuffer ??= gl.createBuffer();
        if (!this.pathBuffer) {
            this.stopDrawing();
            if (!gl.isContextLost())
                this.onStatus?.("unavailable");
            return;
        }
        let i = 0;
        for (const { color, points } of paths) {
            const r = (color >>> 16) / 255;
            const g = ((color >>> 8) & 255) / 255;
            const b = (color & 255) / 255;
            for (const point of points) {
                vertices[i++] = point[0] - eye[0];
                vertices[i++] = point[1] - eye[1];
                vertices[i++] = point[2] - eye[2];
                vertices[i++] = r;
                vertices[i++] = g;
                vertices[i++] = b;
            }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.pathBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
        gl.uniform3f(pipeline.offset, 0, 0, 0);
        gl.uniform1i(pipeline.textured, 0);
        gl.uniform1f(pipeline.positionScale, 1);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pathVertexStride, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, pathVertexStride, pathVertexStride / 2);
        gl.depthMask(false);
        let first = 0;
        for (const { points } of paths) {
            if (points.length > 1)
                gl.drawArrays(gl.LINE_STRIP, first, points.length);
            first += points.length;
        }
        gl.drawArrays(gl.POINTS, 0, first);
        gl.depthMask(true);
    }
    drawSections(gl, pipeline, eye, batch) {
        gl.uniform1f(pipeline.positionScale, terrain_js_1.VERTEX_POSITION_SCALE);
        gl.uniform1f(pipeline.uvScale, terrain_js_1.VERTEX_UV_SCALE);
        this.visibleSections += batch.draw(this.viewMatrix, eye, pipeline.offset, batch !== this.batches[0]).visible;
    }
    // Sections are sorted far to near; quads inside one section are unsorted. Water faces against
    // water are culled by the mesher, so local overlaps are limited to a single surface layer.
    drawWater(gl, pipeline, eye) {
        gl.uniform1i(pipeline.water, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.enableVertexAttribArray(4);
        gl.enableVertexAttribArray(5);
        gl.enableVertexAttribArray(6);
        this.drawSections(gl, pipeline, eye, this.batches[1]);
        gl.disableVertexAttribArray(6);
        gl.disableVertexAttribArray(5);
        gl.disableVertexAttribArray(4);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1i(pipeline.water, 0);
    }
    drawGhosts(gl, pipeline, eye, textured) {
        gl.uniform1f(pipeline.ghostAlpha, exports.GHOST_ALPHA);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1, -1);
        gl.enableVertexAttribArray(4);
        gl.enableVertexAttribArray(5);
        gl.uniform4f(pipeline.ghostTint, missingTint[0], missingTint[1], missingTint[2], missingTint[3]);
        for (const [meshes, water] of [[this.batches[2], false], [this.batches[3], true]]) {
            if (meshes.size === 0)
                continue;
            gl.uniform1i(pipeline.water, water && textured ? 1 : 0);
            this.drawSections(gl, pipeline, eye, meshes);
        }
        gl.disableVertexAttribArray(6);
        gl.uniform1i(pipeline.water, 0);
        gl.disableVertexAttribArray(5);
        gl.disableVertexAttribArray(4);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1f(pipeline.ghostAlpha, 0);
    }
    syncMeshes(gl, eye, look) {
        const layers = this.scene.layers;
        this.pending.collect(layers, this.clock());
        for (const [pass, batch] of this.batches.entries()) {
            const terrain = layers[pass >> 1];
            for (const key of batch.keys())
                if (!terrain.hasSection(key))
                    batch.delete(key);
        }
        let cpuMs = 0, uploadBytes = 0, jobs = 0, maxJobMs = 0, overruns = 0;
        const started = this.clock();
        let dispatched = 0;
        while ((this.pending.size || this.mesher.ready) && (jobs + dispatched === 0 || this.clock() - started < this.meshBudgetMs)) {
            const completed = this.mesher.take();
            if (!completed && this.mesher.size >= 12)
                break;
            const job = completed?.job ?? this.pending.take(eye, look, this.clock());
            if (!job)
                break;
            const jobStart = this.clock();
            const terrain = layers[job.layer];
            if (!completed && this.mesher.available) {
                if (this.mesher.has(job))
                    continue;
                if (this.mesher.submit(job, terrain.snapshot(job.position))) {
                    dispatched++;
                    const elapsed = this.clock() - jobStart;
                    maxJobMs = Math.max(maxJobMs, elapsed);
                    if (elapsed > this.meshBudgetMs)
                        overruns++;
                    continue;
                }
            }
            let next = completed;
            let current = job;
            const matches = (other) => job.layer === other.layer && (0, section_batch_js_1.sameRegion)(job.position, other.position);
            const opaque = this.batches[job.layer * 2], water = this.batches[job.layer * 2 + 1];
            while (current) {
                const stale = next && !terrain.snapshotCurrent(current.position, next.snapshot);
                if (stale) {
                    if (!terrain.hasSection(current.key))
                        break;
                    if (!current.retried) {
                        this.pending.retry(current);
                        break;
                    }
                    this.pending.takeMatching(other => other.layer === job.layer && other.key === current.key);
                }
                const result = !stale && !this.mesher.failed ? next?.result : null;
                const before = current === job ? jobStart : this.clock();
                const vertices = result?.vertices ?? [terrain.mesh(current.position), terrain.mesh(current.position, true)];
                cpuMs += result?.cpuMs ?? this.clock() - before;
                if (result && current.layer === 0)
                    for (const missing of result.missing) {
                        terrain.noteMissing(missing.state, missing.faces[0]);
                    }
                opaque.set(current.key, current.position, vertices[0]);
                water.set(current.key, current.position, vertices[1]);
                jobs++;
                if (this.clock() - started >= this.meshBudgetMs)
                    break;
                next = this.mesher.take(matches);
                current = next?.job ?? (this.mesher.failed ? this.pending.takeMatching(matches) : null);
            }
            try {
                uploadBytes += opaque.upload() + water.upload();
            }
            catch {
                this.stopDrawing();
                if (!gl.isContextLost())
                    this.onStatus?.("unavailable");
                return false;
            }
            const elapsed = this.clock() - jobStart;
            maxJobMs = Math.max(maxJobMs, elapsed);
            if (elapsed > this.meshBudgetMs)
                overruns++;
        }
        this.work = { cpuMs, uploadBytes, jobs, outstanding: this.pending.size + this.mesher.size, maxJobMs, overruns };
        if (this.mesher.ready || (this.pending.size > 0 && !this.mesher.busy))
            this.requestDraw();
        return true;
    }
    stopLiquidTimer() {
        if (this.liquidTimer === null)
            return;
        window.clearTimeout(this.liquidTimer);
        this.liquidTimer = null;
    }
    updateLiquidFrames(gl, pipeline, atlas, now, eye) {
        this.liquidFrames.fill(255);
        let active = 0;
        if (atlas.animations) {
            for (const batch of this.batches)
                active |= batch.visibleLiquids(this.viewMatrix, eye);
        }
        const ticks = Math.floor(now / 50);
        let nextTick = Infinity;
        for (const [i, sprite] of liquid_js_1.LIQUID_SPRITES.entries()) {
            const frames = atlas.animations?.[sprite];
            if (!(active & (1 << i)) || !frames?.length)
                continue;
            const { tile, remaining } = (0, liquid_js_1.liquidFrameAt)(frames, ticks);
            const base = frames[0][0];
            this.liquidFrames.set([base % atlas.columns, Math.floor(base / atlas.columns),
                tile % atlas.columns, Math.floor(tile / atlas.columns)], i * 4);
            nextTick = Math.min(nextTick, ticks + remaining);
        }
        gl.uniform4fv(pipeline.liquidFrames, this.liquidFrames);
        if (Number.isFinite(nextTick)) {
            this.liquidTimer = window.setTimeout(this.requestDraw, Math.max(1, nextTick * 50 - now));
        }
    }
    stopQualityTimer() {
        if (this.qualityTimer !== null)
            window.clearTimeout(this.qualityTimer);
        this.qualityTimer = null;
    }
    requestDraw = () => {
        if (!this.disposed && this.pipeline && this.frame === null)
            this.frame = requestAnimationFrame(this.draw);
    };
    draw = (now) => {
        this.frame = null;
        this.stopLiquidTimer();
        this.stopQualityTimer();
        const { gl, pipeline } = this;
        if (!gl || !pipeline || gl.isContextLost())
            return;
        const sampledAt = this.clock();
        const pose = this.camera.sample(sampledAt);
        const moving = this.camera.movingAt(sampledAt);
        if (!this.syncMeshes(gl, pose?.eye ?? [0, 0, 0], pose?.look ?? [0, 0, 1]))
            return;
        if (moving)
            this.requestDraw();
        this.quality.sample(now, now - this.lastFrame, this.continuous);
        this.lastFrame = now;
        this.continuous = false;
        const scale = Math.min(window.devicePixelRatio, 2) * this.quality.scale;
        const width = Math.max(1, Math.round(this.canvas.clientWidth * scale));
        const height = Math.max(1, Math.round(this.canvas.clientHeight * scale));
        if (this.canvas.width !== width)
            this.canvas.width = width;
        if (this.canvas.height !== height)
            this.canvas.height = height;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!pose || gl.drawingBufferHeight === 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            this.setBreakingDrawn(false);
            return;
        }
        gl.useProgram(pipeline.program);
        const camera = this.viewMatrix = (0, camera_js_1.cameraMatrix)(pose.look, gl.drawingBufferWidth / gl.drawingBufferHeight, pose.yaw);
        gl.uniformMatrix4fv(pipeline.camera, false, camera);
        gl.enableVertexAttribArray(0);
        gl.enableVertexAttribArray(1);
        const useTexture = this.textured && this.texture !== null && this.atlas !== null;
        if (useTexture && this.atlas) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.uniform1i(pipeline.atlas, 0);
            gl.uniform2f(pipeline.atlasSize, this.atlas.columns * atlas_js_1.TILE_SIZE, this.atlas.rows * atlas_js_1.TILE_SIZE);
            this.updateLiquidFrames(gl, pipeline, this.atlas, now, pose.eye);
        }
        gl.uniform1i(pipeline.textured, useTexture ? 1 : 0);
        gl.enableVertexAttribArray(2);
        gl.enableVertexAttribArray(3);
        gl.enableVertexAttribArray(4);
        gl.enableVertexAttribArray(5);
        gl.enableVertexAttribArray(6);
        this.visibleSections = 0;
        this.drawSections(gl, pipeline, pose.eye, this.batches[0]);
        gl.disableVertexAttribArray(6);
        gl.disableVertexAttribArray(5);
        gl.disableVertexAttribArray(4);
        const drawn = useTexture && this.drawBreaking(gl, pipeline, pose.eye);
        if (this.pipeline)
            this.setBreakingDrawn(drawn);
        const entities = this.entities;
        if (entities?.entityCount) {
            entities.draw({ gl, camera, eye: pose.eye, atlas: useTexture ? this.atlas : null, atlasTexture: useTexture ? this.texture : null });
            gl.useProgram(pipeline.program);
            gl.activeTexture(gl.TEXTURE0);
            if (useTexture)
                gl.bindTexture(gl.TEXTURE_2D, this.texture);
            if (entities.animating)
                this.requestDraw();
        }
        if (useTexture && this.batches[1].size > 0)
            this.drawWater(gl, pipeline, pose.eye);
        if (this.scene.hasGhosts)
            this.drawGhosts(gl, pipeline, pose.eye, useTexture);
        gl.disableVertexAttribArray(2);
        gl.disableVertexAttribArray(3);
        if (useTexture)
            gl.bindTexture(gl.TEXTURE_2D, null);
        this.drawPaths(gl, pipeline, pose.eye);
        gl.disableVertexAttribArray(0);
        gl.disableVertexAttribArray(1);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        this.continuous = this.frame !== null;
        if (!this.continuous && this.quality.scale < 1 && this.pipeline && !gl.isContextLost()) {
            this.qualityTimer = window.setTimeout(() => {
                this.qualityTimer = null;
                this.requestDraw();
            }, render_quality_js_1.RENDER_IDLE_RECOVERY_MS);
        }
        if (!this.presented && this.sampledTerrain && this.pipeline && !gl.isContextLost() &&
            (this.visibleSections > 0 || this.work.outstanding === 0)) {
            this.presented = true;
            this.onPresented?.();
        }
    };
}
exports.TerrainRenderer = TerrainRenderer;
  },
  "./viewer-control.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerControl = void 0;
const chat_js_1 = require("./chat.js");
const control_js_1 = require("./control.js");
const input_js_1 = require("./input.js");
const inventory_js_1 = require("./inventory.js");
const ONE_SHOT_TIMEOUT_MS = 3000;
const ESCAPE_ECHO_MS = 100;
const KIND = { pause: 0, play: 1, inventory: 2, click: 3, close: 4, ret: 5, intervene: 6, resume: 7, restart: 8, chat: 9 };
const CHAT_NOTICE_MS = 4000;
const centi = (degrees, limit) => Math.max(-limit, Math.min(limit, Math.round(degrees * 100)));
function wrapDegrees(value) {
    return ((value + 540) % 360) - 180;
}
class ViewerControl {
    sink;
    now;
    input = new input_js_1.InputState();
    hotbar = new input_js_1.HotbarIntent();
    wheelSteps = new input_js_1.HotbarWheel();
    frameSeq = 0;
    machine;
    info = null;
    queued = [];
    shot = null;
    sequence = 0;
    settle = 0;
    following = false;
    playSeq = 0;
    playAcked = false;
    yaw = 0;
    notice = "";
    denied = false;
    ending = "";
    echoUntil = 0;
    pendingPause = false;
    pauseSeq = 0;
    chatting = false;
    chatFocusSent = false;
    chatLocked = false;
    chatId = Math.floor(Date.now() / 1000);
    chatSending = false;
    chatSeed = "";
    chatNote = "";
    noticeUntil = 0;
    constructor(sink, now = () => performance.now()) {
        this.sink = sink;
        this.now = now;
        this.machine = new control_js_1.ControlMachine({
            requestLock: () => sink.lock(),
            exitLock: () => sink.unlock(),
            changed: (mode, previous) => {
                this.chatting = false;
                this.chatFocusSent = false;
                this.input.setUi(this.machine.ui, this.now());
                this.settle = Infinity;
                this.playSeq = 0;
                this.playAcked = false;
                const sameGrant = this.info?.grant === this.machine.grant;
                if (sameGrant && previous === "play" && (mode === "pause" || mode === "idle")) {
                    this.pendingPause = true;
                    this.pauseSeq = 0;
                }
                else if (mode === "inventory" || mode === "view")
                    this.pendingPause = false;
                if (mode === "play" || (previous === "inventory" && mode === "idle"))
                    this.notice = "";
                if (sameGrant && previous === "inventory" && (mode === "idle" || mode === "play") && !this.following)
                    this.queued.push(this.inventory ? [KIND.close, this.inventory.menu] : [KIND.close]);
                this.render();
            },
        });
    }
    get mode() {
        return this.machine.mode;
    }
    get inventory() {
        return this.info?.inventory ?? null;
    }
    clickPending() {
        return this.shot?.args[0] === KIND.click || this.queued.some(entry => entry[0] === KIND.click);
    }
    render() {
        const info = this.info;
        this.sink.state({
            mode: this.machine.mode,
            label: this.machine.label,
            playConfirmed: this.playAcked,
            canReturn: !!info && (0, inventory_js_1.canHandBack)(info.canReturn, this.inventory, this.clickPending()),
            canPlay: info?.canPlay !== false,
            canResume: !!info?.canResume && info.checkpoint === "parked",
            canRestart: !!info?.canRestart && info.checkpoint === "parked",
            checkpoint: info?.checkpoint ?? "none",
            notice: this.notice,
            denied: this.denied,
            chatOpen: this.chatting,
            chatSeed: this.chatSeed,
            chatNote: this.chatNote,
        });
    }
    reset(notice = "") {
        this.notice = notice;
        this.info = null;
        this.queued = [];
        this.shot = null;
        this.sequence = 0;
        this.frameSeq = 0;
        this.hotbar.clear();
        this.settle = 0;
        this.denied = false;
        this.pendingPause = false;
        this.pauseSeq = 0;
        this.chatting = false;
        this.chatFocusSent = false;
        this.machine.setGrant(null);
        this.sink.inventory(null);
        this.sink.marker(null);
        this.render();
    }
    apply(batch) {
        if (batch.status !== "ready") {
            if (this.machine.grant !== null)
                this.reset();
            return;
        }
        this.yaw = batch.yaw;
        const control = batch.control;
        if (control === undefined)
            return;
        if (control === null) {
            if (this.machine.grant === null)
                return;
            this.reset(this.ending || "Control ended.");
            this.ending = "";
            return;
        }
        if (control.grant !== this.machine.grant) {
            this.queued = [];
            this.shot = null;
            this.sequence = 0;
            this.frameSeq = 0;
            this.hotbar.clear();
            this.settle = 0;
            this.notice = "";
            this.denied = false;
            this.pendingPause = false;
            this.pauseSeq = 0;
            this.machine.setGrant(control.grant);
            this.settle = 0;
        }
        this.info = control;
        this.hotbar.acked(control.ack, this.now());
        if (this.machine.mode === "inventory" && this.closable())
            this.notice = "";
        if (this.shot && control.ack >= this.shot.seq)
            this.shot = null;
        if (this.pauseSeq && control.ack >= this.pauseSeq) {
            this.pendingPause = false;
            this.pauseSeq = 0;
        }
        if (this.playSeq && control.ack >= this.playSeq && control.mode === "play")
            this.playAcked = true;
        if (control.ack >= this.settle) {
            this.following = true;
            this.machine.follow(control.mode);
            this.following = false;
        }
        if (control.marker !== undefined)
            this.sink.marker(control.marker);
        this.sink.inventory(this.machine.mode === "inventory" ? this.inventory : null);
        this.render();
    }
    outbound() {
        const frame = this.nextFrame();
        this.frameSeq = frame ? frame.i[1] : 0;
        return frame;
    }
    settled() {
        const seq = this.frameSeq;
        this.frameSeq = 0;
        const ack = this.info?.ack ?? 0;
        if (seq && ack < seq)
            this.hotbar.refused(ack);
    }
    showHotbar(selected) {
        this.hotbar.observe(selected, this.now());
    }
    wheel(event, locked) {
        const now = this.now();
        (0, input_js_1.wheelHotbar)(event, {
            captured: locked && this.machine.mode === "play",
            ready: this.playReady,
            now,
            wheel: this.wheelSteps,
            step: steps => this.input.wheel(steps),
        });
    }
    nextFrame() {
        const grant = this.machine.grant;
        if (grant === null)
            return null;
        const now = this.now();
        if (this.shot && now - this.shot.sentAt > ONE_SHOT_TIMEOUT_MS)
            this.shot = null;
        if (!this.shot && this.queued.length) {
            const args = this.queued.shift();
            this.shot = { seq: ++this.sequence, args, sentAt: now };
        }
        if (this.shot)
            return { i: [grant, this.shot.seq, ...this.shot.args] };
        const seq = ++this.sequence;
        const mode = this.machine.mode;
        if (this.noticeUntil && now >= this.noticeUntil) {
            this.noticeUntil = 0;
            this.notice = "";
            this.render();
        }
        if (mode === "play" && this.chatting && this.playAcked) {
            this.chatFocusSent = true;
            return { i: [grant, seq, KIND.chat] };
        }
        if (mode === "play" && this.pendingPause) {
            this.pauseSeq ||= seq;
            return { i: [grant, seq, KIND.pause] };
        }
        if (this.settle === Infinity)
            this.settle = seq;
        if (mode === "pause" && this.pendingPause)
            this.pauseSeq ||= seq;
        if (mode === "play") {
            const frame = this.input.frame(now);
            if (!this.playAcked) {
                if (frame.iceToggle)
                    this.input.requeueIce();
                this.input.requeueSlot(frame.slot, frame.steps);
                this.playSeq ||= seq;
                return { i: [grant, seq, KIND.play, 0, 0, 0, 0, -1] };
            }
            if (frame.iceToggle)
                frame.taps |= 8;
            const slot = this.hotbar.resolve(frame.slot, frame.steps, now);
            if (slot !== null)
                this.hotbar.sent(seq, slot);
            const dyaw = frame.dyaw + (frame.snap ? this.snapDelta(frame.snap) : 0);
            return { i: [grant, seq, KIND.play, frame.keys, centi(dyaw, 18000), centi(frame.dpitch, 9000), frame.taps, slot ?? -1] };
        }
        return { i: [grant, seq, mode === "inventory" ? KIND.inventory : KIND.pause] };
    }
    snapDelta(direction) {
        const heading = Math.round(this.yaw / 90) * 90;
        return wrapDegrees(heading + direction * 90 - this.yaw);
    }
    enqueue(...args) {
        this.queued.push(args);
        this.render();
    }
    intervene() {
        if (this.machine.grant === null || this.info?.canPlay === false)
            return;
        if (this.machine.mode === "idle" && this.machine.markIntervened())
            this.enqueue(KIND.intervene);
        this.machine.capture();
    }
    resumePlay() {
        if (this.info?.canPlay === false)
            return;
        this.machine.capture();
    }
    playWithoutCapture() {
        if (this.machine.grant === null || this.info?.canPlay === false)
            return;
        if (this.machine.markIntervened())
            this.enqueue(KIND.intervene);
        this.machine.playUnlocked();
    }
    lockChanged(locked) {
        this.wheelSteps.reset();
        if (locked)
            this.denied = false;
        const playing = this.machine.mode === "play";
        this.machine.lockChanged(locked);
        if (!locked && playing && this.machine.mode === "pause")
            this.echoUntil = this.now() + ESCAPE_ECHO_MS;
    }
    lockDenied() {
        const playing = this.machine.mode === "play";
        this.machine.lockDenied();
        if (playing)
            return;
        this.denied = true;
        this.notice = "The browser denied mouse capture. Try again.";
        this.render();
    }
    get playReady() {
        return this.machine.mode === "play" && this.playAcked && !this.chatting;
    }
    get chatOpen() {
        return this.chatting;
    }
    openChat(seed = "") {
        if (this.chatting || this.machine.grant === null || this.machine.mode !== "play" || this.info?.canPlay === false)
            return false;
        this.chatting = true;
        this.chatSeed = seed;
        this.chatNote = "";
        this.notice = "";
        this.input.setUi("menu", this.now());
        this.chatLocked = this.machine.suspendLock();
        this.render();
        return true;
    }
    closeChat() {
        if (!this.chatting)
            return;
        this.chatting = false;
        if (this.chatFocusSent) {
            this.chatFocusSent = false;
            this.playSeq = 0;
            this.playAcked = false;
        }
        this.chatSeed = this.chatNote = "";
        this.input.setUi(this.machine.ui, this.now());
        if (this.chatLocked)
            this.machine.resumeLock();
        this.chatLocked = false;
        this.render();
    }
    submitChat(raw) {
        const message = (0, chat_js_1.outgoing)(raw);
        if (!message.ok) {
            if (message.reason === "")
                this.closeChat();
            return this.setChatNote(message.reason);
        }
        const grant = this.machine.grant;
        if (!this.chatting || grant === null || !this.sink.say)
            return this.setChatNote("Chat is unavailable.");
        if (this.info?.chatSupported === false)
            return this.setChatNote("This viewer build cannot send chat.");
        if (!this.info?.canChat)
            return this.setChatNote("Chat is still opening. Press Enter again.");
        if (this.chatSending)
            return this.setChatNote("Wait for the previous message to send.");
        this.chatSending = true;
        this.chatId = Math.min(this.chatId + 1, 0xFFFFFFFF);
        const command = message.text.startsWith("/");
        this.sink.say(grant, this.chatId, message.text).then(result => this.chatSent(grant, result, command), () => this.chatSent(grant, "failed", command));
        return this.setChatNote(command ? "Sending command\u2026" : "Sending\u2026");
    }
    setChatNote(note) {
        this.chatNote = note;
        if (this.chatting)
            this.render();
        return note;
    }
    chatSent(grant, result, command) {
        this.chatSending = false;
        if (this.machine.grant !== grant)
            return;
        if (result === "sent") {
            this.closeChat();
            return;
        }
        const what = command ? "Command" : "Message";
        const note = result === "limited" ? `${what} not sent: slow down and try again.`
            : result === "failed" ? `${what} may not have been delivered and was not retried. Check chat before sending again.`
                : `${what} not sent: chat is unavailable or the server connection changed.`;
        if (this.chatting) {
            this.setChatNote(note);
            return;
        }
        this.notice = note;
        this.noticeUntil = this.now() + CHAT_NOTICE_MS;
        this.render();
    }
    captureOnClick() {
        if (this.chatting)
            return true;
        if (!this.machine.captureOnClick)
            return false;
        this.machine.capture();
        return true;
    }
    returnToScript() {
        const info = this.info;
        if (!info || !(0, inventory_js_1.canHandBack)(info.canReturn, this.inventory, this.clickPending()))
            return;
        this.ending = "Control returned to the script.";
        this.enqueue(KIND.ret);
    }
    resumeScript() {
        if (this.info?.canResume && this.info.checkpoint === "parked")
            this.enqueue(KIND.resume);
    }
    restartScript() {
        if (this.info?.canRestart && this.info.checkpoint === "parked")
            this.enqueue(KIND.restart);
    }
    keyDown(code, repeat) {
        if (this.machine.grant === null)
            return false;
        if (this.chatting)
            return true;
        if (code === "KeyT" && !repeat && this.openChat())
            return true;
        if (code === "Escape" && repeat)
            return true;
        if (this.machine.mode === "inventory" && (code === "Escape" || code === "KeyE")) {
            if (!repeat)
                this.closeInventory();
            return true;
        }
        if (code === "Escape" && this.machine.mode === "pause") {
            if (this.now() >= this.echoUntil && this.info?.canPlay !== false)
                this.machine.key(code);
            return true;
        }
        if (!repeat && this.machine.key(code))
            return true;
        if (this.machine.mode !== "play")
            return false;
        this.input.keyDown(code, this.now(), repeat);
        return true;
    }
    closeInventory() {
        if (this.closable()) {
            this.machine.key("KeyE");
            return;
        }
        this.notice = "Your last inventory action is still being sent. Try closing again in a moment.";
        this.render();
    }
    closable() {
        const inv = this.inventory;
        return !this.clickPending() && (!inv || !inv.pending);
    }
    keyUp(code) {
        if (code === "Escape")
            this.echoUntil = 0;
        this.input.keyUp(code, this.now());
    }
    mouseDown(button) {
        this.input.mouseDown(button, this.now());
    }
    mouseUp(button) {
        this.input.mouseUp(button, this.now());
    }
    mouseMove(dx, dy) {
        this.input.mouseMove(dx, dy, this.now());
    }
    touchKeys(bits) {
        if (this.machine.mode === "play")
            this.input.touchKeys(bits, this.now());
    }
    touchAbort(bits) {
        this.input.touchAbort(bits);
    }
    touchLook(dx, dy) {
        if (this.machine.mode === "play")
            this.input.touchLook(dx, dy, this.now());
    }
    touchSlot(index) {
        if (this.machine.mode === "play" && index >= 0 && index < 9)
            this.input.keyDown(`Digit${index + 1}`, this.now());
    }
    focusLost() {
        this.wheelSteps.reset();
        this.input.clear(this.now());
        this.machine.focusLost();
    }
    inventoryClick(op, slot, button) {
        const inv = this.inventory;
        if (this.machine.mode !== "inventory" || !inv || this.clickPending())
            return;
        const click = (0, inventory_js_1.buildClick)(inv, op, slot, button);
        if (click)
            this.enqueue(KIND.click, click.menu, click.revision, click.slot, click.op, click.button);
    }
}
exports.ViewerControl = ViewerControl;
  },
  "./viewer-inventory.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryView = void 0;
const inventory_js_1 = require("./inventory.js");
const viewer_hud_js_1 = require("./viewer-hud.js");
function hue(item) {
    let hash = 0;
    for (const char of item)
        hash = (hash * 31 + char.charCodeAt(0)) % 360;
    return hash;
}
function fill(element, slot, name, atlas) {
    element.replaceChildren();
    element.style.removeProperty("--icon");
    element.removeAttribute("data-no-icon");
    if (!slot) {
        element.setAttribute("aria-label", `${name}: empty`);
        return;
    }
    element.style.setProperty("--icon", `hsl(${hue(slot.item)} 45% 42%)`);
    const icon = document.createElement("canvas");
    icon.className = "icon";
    icon.width = icon.height = 16;
    icon.setAttribute("aria-hidden", "true");
    element.toggleAttribute("data-no-icon", !(0, viewer_hud_js_1.drawItemIcon)(icon, atlas, slot.item));
    element.append(icon);
    const label = document.createElement("span");
    label.className = "item";
    label.textContent = (0, viewer_hud_js_1.itemLabel)(slot.item);
    element.append(label);
    if (slot.count > 1) {
        const count = document.createElement("span");
        count.className = "count";
        count.textContent = String(slot.count);
        element.append(count);
    }
    element.setAttribute("aria-label", `${name}: ${(0, viewer_hud_js_1.itemLabel)(slot.item)} ×${slot.count}`);
}
function place(element, x, y, w, h) {
    element.style.setProperty("--x", String(x));
    element.style.setProperty("--y", String(y));
    element.style.setProperty("--cw", String(w));
    element.style.setProperty("--ch", String(h));
}
class InventoryView {
    root;
    cursor;
    hint;
    events;
    art;
    detail;
    hovered = null;
    focused = null;
    inspected = null;
    atlas = null;
    shown = null;
    press = null;
    selected = null;
    touching = false;
    pointer = null;
    constructor(root, cursor, hint, events, art = () => null, detail = null) {
        this.root = root;
        this.cursor = cursor;
        this.hint = hint;
        this.events = events;
        this.art = art;
        this.detail = detail;
        root.addEventListener("contextmenu", event => event.preventDefault());
        document.addEventListener?.("pointermove", event => this.track(event));
        document.addEventListener?.("pointerdown", event => {
            this.touching = event.pointerType === "touch";
            this.track(event);
        });
        document.documentElement?.addEventListener?.("pointerleave", () => this.track(null));
        globalThis.window?.addEventListener?.("resize", () => this.follow());
        root.addEventListener("pointerdown", event => {
            if (event.pointerType !== "touch")
                return;
            event.preventDefault();
            if (this.press || !event.isPrimary)
                return this.cancelPress();
            const inv = this.shown;
            const cell = event.target.closest("[data-slot]");
            if (!cell || !inv || this.root.hidden || inv.pending || inv.ready === false)
                return;
            const slot = Number(cell.dataset.slot);
            this.inspect(slot);
            if (!inv.cursor && !inv.slots[slot])
                return;
            cell.setPointerCapture(event.pointerId);
            this.press = { id: event.pointerId, slot, cell, x: event.clientX, y: event.clientY, start: event.timeStamp };
            cell.setAttribute("aria-pressed", "true");
            if (inv.cursor || inv.slots[slot].count > 1)
                cell.style.setProperty("--hold-progress", "100%");
        });
        root.addEventListener("pointermove", event => {
            if (this.moved(event))
                this.cancelPress();
        });
        for (const name of ["pointercancel", "lostpointercapture"])
            root.addEventListener(name, event => {
                if (this.press?.id === event.pointerId)
                    this.cancelPress();
            });
        globalThis.window?.addEventListener?.("blur", () => this.cancelPress());
        root.addEventListener("pointerup", event => {
            const press = this.press;
            if (!press || press.id !== event.pointerId)
                return;
            const moved = this.moved(event);
            this.cancelPress();
            if (moved || !this.shown || this.root.hidden)
                return;
            const split = event.timeStamp - press.start >= 450 && (this.shown.cursor || (this.shown.slots[press.slot]?.count ?? 0) > 1);
            const stack = this.shown.slots[press.slot];
            if (!this.shown.cursor || (stack && stack.item !== this.shown.cursor.item))
                this.selected = press.slot;
            this.events.click(split ? "split" : "pickup", press.slot, split ? 1 : 0);
        });
        root.addEventListener("mousedown", event => {
            if (this.touching)
                return;
            this.track(event);
            const slot = this.slotOf(event.target);
            if (slot === null)
                return;
            event.preventDefault();
            if (event.button !== 0 && event.button !== 2)
                return;
            const right = event.button === 2 ? 1 : 0;
            this.events.click(event.shiftKey ? "quick" : right ? "split" : "pickup", slot, right);
        });
        root.addEventListener("mouseover", event => {
            this.hovered = this.root.hidden ? null : this.slotOf(event.target);
            this.inspect(this.hovered ?? this.focused);
        });
        root.addEventListener("mouseleave", () => {
            this.hovered = null;
            this.inspect(this.focused);
        });
        root.addEventListener("focusin", event => {
            this.focused = this.root.hidden ? null : this.slotOf(event.target);
            this.inspect(this.focused);
        });
        root.addEventListener("focusout", () => {
            this.focused = null;
            this.inspect(this.hovered);
        });
        root.addEventListener("keydown", event => {
            const key = event;
            if (key.key !== "Enter" && key.key !== " ")
                return;
            const slot = this.slotOf(key.target);
            if (slot === null || !this.shown || this.root.hidden || this.shown.ready === false)
                return;
            key.preventDefault();
            if (key.repeat || this.shown.pending)
                return;
            this.events.click(key.shiftKey ? "quick" : "pickup", slot, 0);
        });
    }
    inspect(slot) {
        this.inspected = slot;
        this.describe();
    }
    describe() {
        if (!this.detail)
            return;
        const inv = this.shown;
        const parts = [];
        if (inv && !this.root.hidden) {
            if (this.inspected !== null && this.inspected < inv.slots.length) {
                const slot = inv.slots[this.inspected];
                if (slot)
                    parts.push(`${(0, viewer_hud_js_1.itemLabel)(slot.item)} ×${slot.count}`);
            }
            if (inv.cursor)
                parts.push(`Carrying ${(0, viewer_hud_js_1.itemLabel)(inv.cursor.item)} ×${inv.cursor.count}`);
        }
        const open = !!inv && !this.root.hidden;
        if (open && parts.length === 0)
            parts.push("Select an item to inspect it.");
        const text = parts.join(" · ");
        if (this.detail.textContent !== text)
            this.detail.textContent = text;
        this.detail.hidden = !open;
    }
    track(event) {
        const mouse = event && (event.pointerType === undefined || event.pointerType === "mouse" || event.pointerType === "pen");
        this.pointer = mouse && typeof event.clientX === "number" ? { x: event.clientX, y: event.clientY } : null;
        this.follow();
    }
    follow() {
        const visible = !this.cursor.hidden && !this.root.hidden && this.pointer !== null;
        this.cursor.classList.toggle("following", visible);
        if (!visible || !this.pointer) {
            this.cursor.style.removeProperty("transform");
            return;
        }
        const width = this.cursor.offsetWidth || 40;
        const height = this.cursor.offsetHeight || 40;
        const x = Math.min(Math.max(this.pointer.x - width / 2, 0), Math.max(window.innerWidth - width, 0));
        const y = Math.min(Math.max(this.pointer.y - height / 2, 0), Math.max(window.innerHeight - height, 0));
        this.cursor.style.setProperty("transform", `translate(${x}px, ${y}px)`);
    }
    slotOf(target) {
        const element = target?.closest("[data-slot]");
        return element ? Number(element.dataset.slot) : null;
    }
    moved(event) {
        const press = this.press;
        return !!press && event.pointerId === press.id && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12;
    }
    cancelPress() {
        if (!this.press)
            return;
        this.press.cell.style.removeProperty("--hold-progress");
        this.press.cell.setAttribute("aria-pressed", String(this.selected === this.press.slot && !!this.shown?.cursor));
        this.press = null;
    }
    hotbarSwap(hotbar) {
        const slot = this.inspected;
        if (slot === null || this.root.hidden || !this.shown || this.shown.ready === false || slot >= this.shown.slots.length)
            return;
        this.events.click("swap", slot, hotbar);
    }
    setAtlas(atlas) {
        this.atlas = atlas;
        if (this.shown)
            this.show(this.shown);
    }
    setArt(art) {
        this.art = art;
        const shown = this.shown;
        this.shown = null;
        if (shown)
            this.show(shown);
    }
    hide() {
        this.cancelPress();
        this.selected = null;
        this.shown = null;
        this.hovered = this.focused = this.inspected = null;
        this.describe();
        this.hint.hidden = true;
        this.root.hidden = true;
        this.cursor.hidden = true;
        this.follow();
        this.root.replaceChildren();
    }
    show(inv) {
        const shape = (0, inventory_js_1.geometry)(inv);
        if (!shape) {
            this.hide();
            this.root.hidden = false;
            this.root.textContent = "This container is not supported here. Close it from the script or the game.";
            return;
        }
        const rebuild = !this.shown || this.shown.menu !== inv.menu || this.shown.layout !== inv.layout || this.shown.slots.length !== inv.slots.length;
        if (rebuild || inv.pending || inv.ready === false || this.shown?.revision !== inv.revision)
            this.cancelPress();
        if (rebuild || (!inv.cursor && !inv.pending) || inv.ready === false)
            this.selected = null;
        if (rebuild) {
            this.hovered = this.focused = this.inspected = null;
            this.root.dataset.layout = inv.layout;
            const stage = document.createElement("div");
            stage.className = "stage";
            stage.style.setProperty("--w", String(shape.width));
            stage.style.setProperty("--h", String(shape.height));
            const art = this.art(shape.art);
            if (art)
                stage.style.setProperty("--art", `url("${art}")`);
            for (const item of shape.decor) {
                const mark = document.createElement("div");
                mark.className = `decor ${item.kind}`;
                mark.setAttribute("aria-hidden", "true");
                place(mark, item.x, item.y, item.w, item.h);
                stage.append(mark);
            }
            for (const entry of shape.groups) {
                const section = document.createElement("section");
                section.dataset.area = entry.area;
                place(section, entry.x, entry.y, entry.columns * inventory_js_1.CELL, Math.ceil(entry.slots.length / entry.columns) * inventory_js_1.CELL);
                const heading = document.createElement("h2");
                heading.textContent = entry.label;
                const grid = document.createElement("div");
                grid.className = "slots";
                grid.style.setProperty("--columns", String(entry.columns));
                for (const index of entry.slots) {
                    const cell = document.createElement("div");
                    cell.className = "slot";
                    cell.dataset.slot = String(index);
                    cell.setAttribute("role", "button");
                    cell.setAttribute("tabindex", "0");
                    grid.append(cell);
                }
                section.append(heading, grid);
                stage.append(section);
            }
            this.root.replaceChildren(stage);
        }
        this.root.hidden = inv.ready === false;
        if (inv.ready === false)
            this.inspected = this.hovered = this.focused = null;
        this.root.classList.toggle("busy", inv.pending);
        this.root.setAttribute("aria-busy", String(inv.pending));
        this.hint.hidden = inv.ready !== false;
        this.hint.textContent = inv.layout === "player"
            ? "Waiting for the server to send your full inventory. Clicks are off until it arrives."
            : "This container has not finished loading, so clicks are off. Press E to close it, then open it again.";
        for (const cell of this.root.querySelectorAll("[data-slot]")) {
            const index = Number(cell.dataset.slot);
            fill(cell, inv.slots[index] ?? null, `Slot ${index}`, this.atlas);
            cell.setAttribute("aria-disabled", String(inv.ready === false || inv.pending));
            cell.setAttribute("aria-pressed", String(this.press?.slot === index || this.selected === index));
        }
        fill(this.cursor, inv.cursor, "Carried", this.atlas);
        this.cursor.hidden = inv.cursor === null || inv.ready === false;
        this.follow();
        this.shown = inv;
        this.describe();
    }
}
exports.InventoryView = InventoryView;
  },
  "./viewer-hud.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerTutorial = exports.ViewerHud = void 0;
exports.itemLabel = itemLabel;
exports.heldLabel = heldLabel;
exports.tutorialCue = tutorialCue;
exports.itemIconTile = itemIconTile;
exports.drawItemIcon = drawItemIcon;
const atlas_js_1 = require("./atlas.js");
function itemLabel(item) {
    return item.split("_").filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
}
function heldLabel(hud) {
    const slot = hud.slots[hud.selected];
    if (!slot)
        return "Empty hand";
    return slot.count > 1 ? `${itemLabel(slot.item)} ×${slot.count}` : itemLabel(slot.item);
}
class ViewerHud {
    sink;
    epoch = null;
    current = null;
    constructor(sink) {
        this.sink = sink;
    }
    reset() {
        this.epoch = null;
        if (this.current)
            this.sink.show(null);
        this.current = null;
    }
    apply(batch) {
        if (batch.status !== "ready" || batch.epoch !== this.epoch) {
            this.reset();
            if (batch.status !== "ready")
                return;
            this.epoch = batch.epoch;
        }
        if (!batch.hud)
            return;
        this.current = batch.hud;
        this.sink.show(batch.hud);
    }
}
exports.ViewerHud = ViewerHud;
const tutorialCues = {
    "tutorial-ready": { key: "ready", heading: "Welcome to the orchard", text: "Watch the bot get ready. It will head for the wheat field.", item: "wooden_hoe" },
    "tutorial-wheat": { key: "wheat", heading: "Harvest the wheat", text: "The bot breaks the ripe wheat, then replants it.", item: "wheat" },
    "tutorial-oak": { key: "oak", heading: "Chop the oak", text: "Next it chops the oak tree, working from its original base.", item: "oak_log" },
    "tutorial-descent": { key: "descent", heading: "Head underground", text: "The bot descends toward the copper vein.", item: "stone_pickaxe" },
    "tutorial-copper": { key: "copper", heading: "Mine the copper", text: "It breaks the copper ore.", item: "raw_copper" },
    "tutorial-return": { key: "return", heading: "Back to the orchard", text: "The ore is broken. The bot climbs back to the surface.", item: "copper_ingot" },
    "tutorial-done": { key: "done", heading: "Tutorial complete", text: "That is the loop: harvest and plant again, chop, mine, return.", item: "golden_apple" },
};
function tutorialCue(paths) {
    if (!paths)
        return null;
    for (const path of paths) {
        if (Object.hasOwn(tutorialCues, path.name))
            return tutorialCues[path.name];
    }
    return null;
}
class ViewerTutorial {
    sink;
    epoch = null;
    current = null;
    constructor(sink) {
        this.sink = sink;
    }
    reset() {
        this.epoch = null;
        this.set(null);
    }
    apply(batch) {
        if (batch.status !== "ready" || batch.epoch !== this.epoch) {
            this.reset();
            if (batch.status !== "ready")
                return;
            this.epoch = batch.epoch;
        }
        if (batch.paths === undefined)
            return;
        this.set(tutorialCue(batch.paths));
    }
    set(cue) {
        if (cue?.key === this.current?.key)
            return;
        this.current = cue;
        this.sink.show(cue);
    }
}
exports.ViewerTutorial = ViewerTutorial;
function itemIconTile(atlas, item) {
    if (!atlas || item === undefined)
        return undefined;
    const tile = atlas.itemIcons?.get(item);
    return tile !== undefined && tile >= 0 && tile < atlas.columns * atlas.rows ? tile : undefined;
}
function drawItemIcon(canvas, atlas, item) {
    const tile = itemIconTile(atlas, item);
    let drawn = false;
    const context = canvas.getContext("2d");
    if (context) {
        context.clearRect(0, 0, atlas_js_1.TILE_SIZE, atlas_js_1.TILE_SIZE);
        if (tile !== undefined && atlas) {
            context.imageSmoothingEnabled = false;
            try {
                context.drawImage(atlas.image, (tile % atlas.columns) * atlas_js_1.TILE_SIZE, Math.floor(tile / atlas.columns) * atlas_js_1.TILE_SIZE, atlas_js_1.TILE_SIZE, atlas_js_1.TILE_SIZE, 0, 0, atlas_js_1.TILE_SIZE, atlas_js_1.TILE_SIZE);
                drawn = true;
            }
            catch {
                context.clearRect(0, 0, atlas_js_1.TILE_SIZE, atlas_js_1.TILE_SIZE);
            }
        }
    }
    canvas.hidden = !drawn;
    return drawn;
}
  },
  "./chat.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerChat = exports.MAX_CHAT_CHARS = exports.MAX_CHAT_LINES = void 0;
exports.cleanLine = cleanLine;
exports.outgoing = outgoing;
exports.MAX_CHAT_LINES = 8;
exports.MAX_CHAT_CHARS = 256;
const unsafe = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff]", "g");
function cleanLine(text) {
    return text.replace(unsafe, " ").replace(/\s+/g, " ").trim().slice(0, exports.MAX_CHAT_CHARS);
}
function outgoing(raw) {
    const text = cleanLine(raw);
    if (text === "")
        return { ok: false, reason: "" };
    if (text.replace(/^\/+/, "").trim() === "")
        return text.startsWith("/") ? { ok: false, reason: "Type a command after the /." } : { ok: false, reason: "" };
    if (new TextEncoder().encode(text).length > exports.MAX_CHAT_CHARS)
        return { ok: false, reason: "Message is too long." };
    return { ok: true, text };
}
class ViewerChat {
    sink;
    epoch = null;
    chatEpoch = null;
    lastId = 0;
    lines = [];
    constructor(sink) {
        this.sink = sink;
    }
    reset() {
        this.epoch = this.chatEpoch = null;
        this.lastId = 0;
        if (this.lines.length)
            this.sink.show([]);
        this.lines = [];
    }
    apply(batch) {
        if (batch.status !== "ready" || batch.epoch !== this.epoch) {
            this.reset();
            if (batch.status !== "ready")
                return;
            this.epoch = batch.epoch;
        }
        const chat = batch.chat;
        if (!chat)
            return;
        let changed = false;
        if (chat.epoch !== this.chatEpoch) {
            this.chatEpoch = chat.epoch;
            this.lastId = 0;
            changed = this.lines.length > 0;
            this.lines = [];
        }
        for (const [id, text] of chat.entries) {
            if (id <= this.lastId)
                continue;
            this.lastId = id;
            const line = cleanLine(text);
            if (line) {
                this.lines.push(line);
                changed = true;
            }
        }
        if (!changed)
            return;
        this.lines = this.lines.slice(-exports.MAX_CHAT_LINES);
        this.sink.show(this.lines);
    }
}
exports.ViewerChat = ViewerChat;
  },
  "./touch.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TouchSurface = exports.STICK_RADIUS = void 0;
const input_js_1 = require("./input.js");
exports.STICK_RADIUS = 56;
const DEAD_ZONE = 0.3;
const AXIS_SECTOR = 0.38;
const TAP_MS = 60;
const HOLD_KEY = { attack: input_js_1.KEY.attack, use: input_js_1.KEY.use, jump: input_js_1.KEY.jump };
class TouchSurface {
    sink;
    stick = new Map();
    look = new Map();
    holds = new Map();
    taps = new Map();
    sprintOn = false;
    sneakOn = false;
    published = 0;
    constructor(sink) {
        this.sink = sink;
    }
    get sprint() {
        return this.sprintOn;
    }
    get sneak() {
        return this.sneakOn;
    }
    get stickOffset() {
        const first = this.stick.values().next().value;
        return first ? { x: first.dx, y: first.dy } : null;
    }
    get active() {
        return this.stick.size + this.look.size + this.holds.size > 0;
    }
    beginStick(id, x, y) {
        if (this.stick.size)
            return false;
        this.stick.set(id, { x, y, dx: 0, dy: 0 });
        return true;
    }
    beginLook(id, x, y) {
        if (this.look.size)
            return false;
        this.look.set(id, { x, y });
        return true;
    }
    beginHold(id, hold) {
        if (this.holds.has(id))
            return false;
        this.holds.set(id, hold);
        this.publish();
        return true;
    }
    move(id, x, y) {
        const stick = this.stick.get(id);
        if (stick) {
            let dx = x - stick.x;
            let dy = y - stick.y;
            const length = Math.hypot(dx, dy);
            if (length > exports.STICK_RADIUS) {
                dx = (dx / length) * exports.STICK_RADIUS;
                dy = (dy / length) * exports.STICK_RADIUS;
            }
            stick.dx = Number.isFinite(dx) ? dx : 0;
            stick.dy = Number.isFinite(dy) ? dy : 0;
            this.publish();
            return;
        }
        const look = this.look.get(id);
        if (look) {
            const dx = x - look.x;
            const dy = y - look.y;
            look.x = x;
            look.y = y;
            this.sink.look(dx, dy);
        }
    }
    end(id) {
        this.stick.delete(id);
        this.look.delete(id);
        this.holds.delete(id);
        this.publish();
    }
    toggleSprint() {
        this.sprintOn = !this.sprintOn;
        if (this.sprintOn)
            this.sneakOn = false;
        this.publish();
        return this.sprintOn;
    }
    toggleSneak() {
        this.sneakOn = !this.sneakOn;
        if (this.sneakOn)
            this.sprintOn = false;
        this.publish();
        return this.sneakOn;
    }
    tap(hold) {
        clearTimeout(this.taps.get(hold));
        this.taps.set(hold, setTimeout(() => {
            this.taps.delete(hold);
            this.publish();
        }, TAP_MS));
        this.publish();
    }
    lose(id) {
        const hold = this.holds.get(id);
        if (!this.stick.has(id) && !this.look.has(id) && hold === undefined)
            return;
        this.end(id);
        this.sprintOn = this.sneakOn = false;
        this.publish();
        if (hold)
            this.sink.abort(HOLD_KEY[hold]);
    }
    cancel() {
        this.stick.clear();
        this.look.clear();
        this.holds.clear();
        for (const timer of this.taps.values())
            clearTimeout(timer);
        this.taps.clear();
        this.sprintOn = this.sneakOn = false;
        this.publish();
        this.sink.abort(input_js_1.KEY.attack | input_js_1.KEY.use | input_js_1.KEY.jump);
    }
    bits() {
        let bits = 0;
        const stick = this.stick.values().next().value;
        if (stick) {
            const length = Math.hypot(stick.dx, stick.dy);
            if (length >= exports.STICK_RADIUS * DEAD_ZONE) {
                const nx = stick.dx / length;
                const ny = stick.dy / length;
                if (ny < -AXIS_SECTOR)
                    bits |= input_js_1.KEY.forward;
                if (ny > AXIS_SECTOR)
                    bits |= input_js_1.KEY.back;
                if (nx < -AXIS_SECTOR)
                    bits |= input_js_1.KEY.left;
                if (nx > AXIS_SECTOR)
                    bits |= input_js_1.KEY.right;
            }
        }
        for (const hold of this.holds.values())
            bits |= HOLD_KEY[hold];
        for (const hold of this.taps.keys())
            bits |= HOLD_KEY[hold];
        if (this.sprintOn)
            bits |= input_js_1.KEY.sprint;
        if (this.sneakOn)
            bits |= input_js_1.KEY.sneak;
        return bits;
    }
    publish() {
        const bits = this.bits();
        if (bits === this.published)
            return;
        this.published = bits;
        this.sink.keys(bits);
    }
}
exports.TouchSurface = TouchSurface;
  },
  "./viewer-terrain.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerTerrain = void 0;
const terrain_js_1 = require("./terrain.js");
function inWindow(position, center) {
    return position.every((value, axis) => Math.abs(value - center[axis]) <= (axis === 1 ? 2 : 4));
}
class ViewerTerrain {
    createRenderer;
    createEntities;
    renderer = null;
    palette = null;
    hasAir = false;
    epoch = null;
    center = null;
    eye = null;
    look = null;
    paths = [];
    marker = null;
    dirty = false;
    displayed = new Map();
    entities = null;
    manual = false;
    constructor(createRenderer, createEntities) {
        this.createRenderer = createRenderer;
        this.createEntities = createEntities;
    }
    get sectionCount() {
        return this.displayed.size;
    }
    setManual(value) {
        if (this.manual === value)
            return;
        this.manual = value;
        this.renderer?.setManual?.(value);
    }
    snapCamera() {
        this.renderer?.snapCamera?.();
    }
    setBreaking(value) {
        this.renderer?.setBreaking(value);
    }
    reset() {
        if (this.epoch !== null)
            this.renderer?.clear();
        this.epoch = null;
        this.center = this.eye = this.look = null;
        this.hasAir = false;
        this.paths = [];
        this.marker = null;
        this.dirty = false;
        this.displayed.clear();
    }
    setMarker(point) {
        const same = point === this.marker || (point && this.marker && point.every((v, i) => v === this.marker[i]));
        if (same)
            return;
        this.marker = point;
        this.dirty = true;
        this.syncPaths();
    }
    syncPaths() {
        if (this.hasAir && this.dirty) {
            const marker = this.marker ? [{ name: "intervention", color: 0xFF4FD8, points: [this.marker] }] : [];
            this.renderer?.setPaths([...this.paths, ...marker]);
            this.dirty = false;
        }
    }
    apply(batch) {
        if (batch.status !== "ready" || batch.epoch !== this.epoch) {
            this.reset();
            if (batch.status !== "ready")
                return;
            this.epoch = batch.epoch;
        }
        if (batch.air) {
            const air = [...new Set(batch.air)].sort((a, b) => a - b);
            const palette = air.join(",");
            if (this.hasAir && this.palette !== palette)
                throw new Error("Air IDs changed without a world reset");
            if (this.palette !== palette) {
                this.renderer?.dispose();
                this.renderer = this.createRenderer(air);
                this.renderer.setManual?.(this.manual);
                this.entities = this.createEntities?.(this.renderer) ?? null;
                this.palette = palette;
            }
            this.hasAir = true;
        }
        if (batch.center) {
            this.center = batch.center;
            for (const [key, position] of this.displayed) {
                if (!inWindow(position, this.center)) {
                    this.renderer?.removeSection(position);
                    this.displayed.delete(key);
                }
            }
        }
        if (batch.eye)
            this.eye = batch.eye;
        if (batch.look)
            this.look = batch.look;
        if (this.eye && this.look && this.hasAir)
            this.renderer?.setPose(this.eye, this.look, batch.yaw);
        if (batch.paths !== undefined) {
            this.paths = batch.paths;
            this.dirty = true;
        }
        this.syncPaths();
        if (batch.entities !== undefined)
            this.entities?.replaceAll(batch.entities);
        if (batch.ghosts) {
            if (!this.renderer || !this.hasAir)
                throw new Error("Missing terrain metadata");
            for (const { position, cells } of batch.ghosts)
                this.renderer.setGhosts(position, cells);
        }
        const sections = batch.section ? [batch.section, ...(batch.sections ?? [])] : (batch.sections ?? []);
        if (sections.length === 0)
            return;
        if (!this.center || !this.renderer || !this.hasAir)
            throw new Error("Missing terrain metadata");
        for (const section of sections) {
            if (!inWindow(section.position, this.center))
                continue;
            const key = (0, terrain_js_1.sectionKey)(section.position);
            if (section.kind === "states") {
                this.renderer.replaceSection(section.position, section.states);
                this.displayed.set(key, section.position);
            }
            else {
                if (section.kind === "air")
                    this.renderer.replaceSection(section.position, null);
                else
                    this.renderer.removeSection(section.position);
                this.displayed.delete(key);
            }
        }
    }
}
exports.ViewerTerrain = ViewerTerrain;
  },
  "./entity-glue.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toLayerEntities = toLayerEntities;
exports.createEntitySink = createEntitySink;
const entity_geometry_js_1 = require("./entity-geometry.js");
const entity_layer_js_1 = require("./entity-layer.js");
const entity_skin_js_1 = require("./entity-skin.js");
const SPECIES = new Set(entity_geometry_js_1.SUPPORTED_KINDS);
function toLayerEntities(rows) {
    const out = [];
    for (const row of rows) {
        if (!SPECIES.has(row.species))
            continue;
        const entity = {
            id: row.id, kind: row.species, x: row.position[0], y: row.position[1], z: row.position[2], yaw: row.yaw, pitch: row.pitch,
        };
        if (row.species === "item") {
            if (!row.item)
                continue;
            entity.item = row.item.name;
            entity.count = row.item.count;
        }
        if (row.appearance) {
            entity.slim = row.appearance.model === "slim";
            if (/^[0-9a-f]{64}$/.test(row.appearance.key))
                entity.skin = row.appearance.key;
        }
        out.push(entity);
    }
    return out;
}
async function decodePng(png) {
    const bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    try {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context)
            throw new Error("Canvas unavailable");
        context.drawImage(bitmap, 0, 0);
        return { width: bitmap.width, height: bitmap.height, data: context.getImageData(0, 0, bitmap.width, bitmap.height).data };
    }
    finally {
        bitmap.close();
    }
}
function createEntitySink(renderer, pack) {
    const layer = new entity_layer_js_1.EntityLayer({
        skinSource: key => (0, entity_skin_js_1.loadLocalSkin)({ fetch: (input, init) => fetch(input, init), decode: decodePng }, key),
    });
    renderer.setEntityLayer(layer);
    if (pack)
        layer.setPack(pack);
    return { replaceAll: rows => layer.replaceAll(toLayerEntities(rows)), setPack: next => layer.setPack(next) };
}
  },
  "./pack-source.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GUI_SPRITES = void 0;
exports.readBounded = readBounded;
exports.packLabel = packLabel;
exports.parsePackSource = parsePackSource;
exports.resolvePackSource = resolvePackSource;
exports.GUI_SPRITES = [
    "crosshair", "heart_container", "heart_full", "heart_half", "food_empty", "food_full", "food_half", "hotbar", "hotbar_selection",
    "inventory", "crafting_table", "furnace", "blast_furnace", "smoker", "chest_1", "chest_2", "chest_3", "chest_4", "chest_5", "chest_6",
    "hopper", "brewing_stand", "anvil", "enchanting_table", "villager",
];
const MAX_DESCRIPTION_BYTES = 16 * 1024;
const LOCAL_BASE = "/local-pack/";
const CDN_BASE = /^https:\/\/cdn\.jsdelivr\.net\/gh\/RosegoldMC\/rosegold-viewer-packs@([A-Za-z0-9._-]{1,40})\/([0-9]{1,5})\/(vanilla|ocd)\/$/;
const FILE = /^(?:(?:atlas|entities)\.(?:json|png)|gui\/[a-z0-9_]{1,32}\.png)$/;
const SRI = /^sha256-[A-Za-z0-9+/]{43}=$/;
async function readBounded(response, limit, what) {
    if (!response.ok)
        throw new Error(`HTTP ${response.status}`);
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > limit) {
        await response.body?.cancel();
        throw new Error(`${what} too large`);
    }
    if (!response.body)
        return new Uint8Array(0);
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.length;
        if (total > limit) {
            await reader.cancel();
            throw new Error(`${what} too large`);
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}
function packLabel(kind) {
    return kind === "local" ? "Local texture pack" : kind === "ocd" ? "oCd textures" : "Vanilla textures";
}
function localSource(fetch) {
    const init = { method: "GET", credentials: "omit", cache: "no-store", redirect: "error" };
    return { kind: "local", key: null, file: (name, signal) => fetch(`${LOCAL_BASE}${name}`, { ...init, signal }) };
}
function parsePackSource(fetch, value, protocol) {
    const root = value;
    if (!root || typeof root !== "object" || Array.isArray(root))
        throw new Error("Invalid pack description");
    if (Object.keys(root).length === 1 && root.local === LOCAL_BASE)
        return localSource(fetch);
    const { source, base, files } = root;
    const match = typeof base === "string" ? CDN_BASE.exec(base) : null;
    if (!match || root.protocol !== protocol || Number(match[2]) !== protocol || source !== match[3])
        throw new Error("Invalid pack description");
    if (!files || typeof files !== "object" || Array.isArray(files))
        throw new Error("Invalid pack description");
    const hashes = new Map();
    for (const [name, integrity] of Object.entries(files)) {
        if (!FILE.test(name) || typeof integrity !== "string" || !SRI.test(integrity))
            throw new Error("Invalid pack description");
        hashes.set(name, integrity);
    }
    const url = base;
    return {
        kind: source,
        version: match[1],
        key: JSON.stringify([source, url, [...hashes].sort()]),
        file(name, signal) {
            const integrity = hashes.get(name);
            if (!integrity)
                return Promise.reject(new Error(`${name} is not in the pack index`));
            return fetch(`${url}${name}`, { method: "GET", mode: "cors", credentials: "omit", redirect: "error", cache: "default", referrerPolicy: "no-referrer", integrity, signal });
        },
    };
}
async function resolvePackSource(fetch, protocol, signal) {
    const response = await fetch(`/pack.json?protocol=${protocol}`, { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", signal });
    if (response.status === 404) {
        await response.body?.cancel();
        return null;
    }
    const bytes = await readBounded(response, MAX_DESCRIPTION_BYTES, "Pack description");
    return parsePackSource(fetch, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), protocol);
}
  },
  "./texture-pack.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProtocolPack = exports.PACK_DEADLINE_MS = void 0;
exports.loadTexturePack = loadTexturePack;
exports.texturePackStatus = texturePackStatus;
const atlas_js_1 = require("./atlas.js");
const entity_layer_js_1 = require("./entity-layer.js");
const pack_source_js_1 = require("./pack-source.js");
const MAX_GUI_BYTES = 1024 * 1024;
const MAX_GUI_DIMENSION = 1024;
const PNG_IHDR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
function reason(error) {
    return error instanceof Error && error.message ? error.message : "failed";
}
async function loadTexturePack(deps, protocol, parent, previous) {
    const empty = (failure) => ({ protocol, sourceKey: null, kind: null, atlas: null, entities: null, gui: new Map(), failures: [failure], release() { } });
    const controller = new AbortController();
    const { signal } = controller;
    const forwardAbort = () => controller.abort(parent?.reason);
    if (parent?.aborted)
        forwardAbort();
    else
        parent?.addEventListener("abort", forwardAbort, { once: true });
    try {
        let source;
        try {
            if (signal.aborted)
                throw signal.reason;
            source = await (0, pack_source_js_1.resolvePackSource)(deps.fetch, protocol, signal);
            if (signal.aborted)
                throw signal.reason;
        }
        catch (error) {
            return empty(`pack description: ${reason(error)}`);
        }
        if (!source)
            return empty("no pack for this Minecraft version");
        if (source.key !== null && previous?.protocol === protocol && previous.sourceKey === source.key && previous.failures.length === 0)
            return previous;
        return await loadPackFiles(deps, protocol, source, signal);
    }
    finally {
        parent?.removeEventListener("abort", forwardAbort);
        controller.abort();
    }
}
async function loadPackFiles(deps, protocol, source, signal) {
    const failures = [];
    const failed = (what) => (error) => {
        failures.push(`${what}: ${reason(error)}`);
        return null;
    };
    const file = (name) => source.file(name, signal);
    const gui = new Map();
    const guiFailures = [];
    const [atlas, entities] = await Promise.all([
        (0, atlas_js_1.loadAtlas)({ file, createImageBitmap: deps.createImageBitmap, packVersion: source.version }).catch(failed("terrain")),
        (0, entity_layer_js_1.loadEntityPack)({ file, createImageBitmap: deps.createImageBitmap }).catch(failed("entities")),
        Promise.all(pack_source_js_1.GUI_SPRITES.map(async (name) => {
            try {
                const bytes = await (0, pack_source_js_1.readBounded)(await file(`gui/${name}.png`), MAX_GUI_BYTES, "GUI sprite");
                if (bytes.length < 33 || !PNG_IHDR.every((b, i) => bytes[i] === b))
                    throw new Error("not a PNG");
                const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                const width = header.getUint32(16);
                const height = header.getUint32(20);
                if (width < 1 || height < 1 || width > MAX_GUI_DIMENSION || height > MAX_GUI_DIMENSION)
                    throw new Error("invalid PNG dimensions");
                if (signal.aborted)
                    throw signal.reason;
                const blob = new Blob([bytes], { type: "image/png" });
                const image = await deps.createImageBitmap(blob);
                image.close?.();
                if (signal.aborted)
                    throw signal.reason;
                gui.set(name, deps.createObjectURL(blob));
            }
            catch (error) {
                guiFailures.push(`${name}.png: ${reason(error)}`);
            }
        })),
    ]);
    if (guiFailures.length > 0)
        failures.push(`${guiFailures.length} GUI sprite${guiFailures.length === 1 ? "" : "s"} (${guiFailures[0]})`);
    let terrain = atlas;
    if (terrain && terrain.protocol !== protocol) {
        failures.push(`terrain: pack is for protocol ${terrain.protocol}`);
        terrain.image.close?.();
        terrain = null;
    }
    return {
        protocol, sourceKey: source.key, kind: source.kind, atlas: terrain, entities, gui, failures,
        release() {
            terrain?.image.close?.();
            entities?.image.close?.();
            for (const url of gui.values())
                deps.revokeObjectURL(url);
        },
    };
}
function texturePackStatus(pack, state, textured) {
    if (state === "idle")
        return "";
    if (state === "loading")
        return "Loading textures…";
    if (!pack)
        return "Textures unavailable. Terrain is untextured.";
    if (!pack.kind)
        return `Textures unavailable (${pack.failures.join("; ")}). Terrain is untextured.`;
    const label = (0, pack_source_js_1.packLabel)(pack.kind);
    const detail = pack.failures.join("; ");
    if (!pack.atlas)
        return `${label} could not be loaded (${detail}). Terrain is untextured.`;
    if (!textured)
        return `${label}: WebGL is not rendering the atlas${detail ? ` (${detail})` : ""}. Terrain is untextured.`;
    if (detail)
        return `${label} partly loaded (${detail}).`;
    return pack.kind === "local" ? `${label} loaded` : `${label} loaded from cdn.jsdelivr.net`;
}
exports.PACK_DEADLINE_MS = 60_000;
class ProtocolPack {
    load;
    show;
    deadline;
    selected = null;
    pack = null;
    controller = null;
    constructor(load, show, deadline = exports.PACK_DEADLINE_MS) {
        this.load = load;
        this.show = show;
        this.deadline = deadline;
    }
    select(protocol) {
        if (protocol === this.selected)
            return;
        this.selected = protocol;
        this.controller?.abort(new Error("superseded"));
        this.show(null, "loading");
        if (this.pack && this.pack.protocol !== protocol) {
            this.pack.release();
            this.pack = null;
        }
        const previous = this.pack;
        const controller = this.controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new Error("timed out")), this.deadline);
        controller.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
        void this.load(protocol, controller.signal, previous).catch(() => null).then(pack => {
            clearTimeout(timer);
            if (this.controller !== controller) {
                if (pack !== previous)
                    pack?.release();
                return;
            }
            this.controller = null;
            this.pack = pack;
            if (pack !== previous)
                previous?.release();
            this.show(pack, "settled");
        });
    }
    detach() {
        this.selected = null;
        if (!this.controller)
            return;
        const controller = this.controller;
        this.controller = null;
        controller.abort(new Error("detached"));
        this.show(null, "idle");
    }
}
exports.ProtocolPack = ProtocolPack;
  },
  "./viewer-debug.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerDebug = void 0;
const debug_format_js_1 = require("./debug-format.js");
const renderInterval = 250;
const fpsWindow = 1000;
class ViewerDebug {
    left;
    right;
    environment;
    open = false;
    epoch = null;
    protocol = null;
    info = null;
    feed = "detached";
    handle = null;
    windowStart = 0;
    frames = 0;
    lastFrame = 0;
    worst = 0;
    total = 0;
    fps = null;
    lastRender = -Infinity;
    gpuName;
    lastText = "";
    constructor(left, right, environment) {
        this.left = left;
        this.right = right;
        this.environment = environment;
    }
    get enabled() {
        return this.open;
    }
    toggle() {
        this.open = !this.open;
        this.left.parentElement.hidden = !this.open;
        if (this.open)
            this.start();
        else
            this.stop();
        return this.open;
    }
    requested() {
        return this.open;
    }
    setStatus(status) {
        this.feed = status;
        if (status !== "ready" && status !== "pack_mismatch")
            this.clearData();
        this.render(true);
    }
    reset() {
        this.clearData();
        this.render(true);
    }
    apply(batch) {
        if (batch.status !== "ready" || batch.epoch !== this.epoch) {
            this.clearData();
            if (batch.status === "pack_mismatch")
                this.protocol = batch.protocol;
            if (batch.status !== "ready")
                return;
            this.epoch = batch.epoch;
        }
        this.protocol = batch.protocol;
        if (batch.debug)
            this.info = batch.debug;
    }
    clearData() {
        this.epoch = null;
        this.protocol = null;
        this.info = null;
    }
    start() {
        this.windowStart = this.lastFrame = this.environment.now();
        this.frames = this.total = this.worst = 0;
        this.fps = null;
        this.lastRender = -Infinity;
        this.render(true);
        this.tick();
    }
    stop() {
        if (this.handle !== null)
            this.environment.cancel(this.handle);
        this.handle = null;
        this.lastText = "";
        this.left.replaceChildren();
        this.right.replaceChildren();
    }
    tick() {
        this.handle = this.environment.frame(() => {
            this.handle = null;
            if (!this.open)
                return;
            const now = this.environment.now();
            const delta = now - this.lastFrame;
            this.lastFrame = now;
            this.frames++;
            this.total += delta;
            this.worst = Math.max(this.worst, delta);
            if (now - this.windowStart >= fpsWindow) {
                this.fps = {
                    fps: Math.round(this.frames * 1000 / (now - this.windowStart)),
                    average: this.total / this.frames,
                    worst: this.worst,
                };
                this.windowStart = now;
                this.frames = this.total = this.worst = 0;
            }
            this.render(false);
            this.tick();
        });
    }
    render(force) {
        if (!this.open)
            return;
        const now = this.environment.now();
        if (!force && now - this.lastRender < renderInterval)
            return;
        this.lastRender = now;
        if (this.gpuName === undefined && this.feed === "ready") {
            const name = this.environment.gpu();
            if (name !== null)
                this.gpuName = name;
        }
        const lines = (0, debug_format_js_1.formatDebug)({
            feed: this.feed,
            protocol: this.protocol,
            control: this.environment.control(),
            info: this.info,
            fps: this.fps,
            sections: this.environment.sections(),
            gpu: this.gpuName ?? null,
            viewport: this.environment.viewport(),
        });
        const text = JSON.stringify(lines);
        if (text === this.lastText)
            return;
        this.lastText = text;
        fill(this.left, lines.left);
        fill(this.right, lines.right);
    }
}
exports.ViewerDebug = ViewerDebug;
function fill(column, lines) {
    const document = column.ownerDocument;
    column.replaceChildren(...lines.map(line => {
        const row = document.createElement("div");
        row.className = line === "" ? "gap" : "line";
        row.textContent = line;
        return row;
    }));
}
  },
  "./pairing.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bindPairingForm = bindPairingForm;
const storageKey = "rosegold-viewer.pairing-secret";
const secretPattern = /^[0-9a-f]{64}$/i;
function bindPairingForm(form, input, remember, attach, invalid) {
    function forget() {
        try {
            window.localStorage.removeItem(storageKey);
        }
        catch { }
    }
    function submit() {
        const secret = input.value.trim();
        input.value = "";
        if (secretPattern.test(secret))
            attach(secret.toLowerCase());
        else
            invalid();
    }
    form.addEventListener("submit", event => {
        event.preventDefault();
        submit();
    });
    remember.addEventListener("change", () => {
        if (!remember.checked)
            forget();
    });
    return {
        restore() {
            let saved;
            try {
                saved = window.localStorage.getItem(storageKey);
            }
            catch {
                return;
            }
            if (saved === null)
                return;
            if (!secretPattern.test(saved)) {
                forget();
                return;
            }
            input.value = saved;
            remember.checked = true;
            submit();
        },
        paired(secret) {
            if (!remember.checked)
                return;
            try {
                window.localStorage.setItem(storageKey, secret);
            }
            catch { }
        },
        rejected() {
            remember.checked = false;
            forget();
        },
    };
}
  },
  "./protocol.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.minecraftVersions = void 0;
exports.isProtocol = isProtocol;
exports.packMismatchLabel = packMismatchLabel;
exports.minecraftVersionList = minecraftVersionList;
exports.minecraftVersions = { 775: "26.1", 776: "26.2", 777: "26.3", 778: "26.4", 779: "26.4.1" };
function isProtocol(value) {
    return typeof value === "number" && Object.hasOwn(exports.minecraftVersions, value);
}
function packMismatchLabel(protocol, packProtocol) {
    const bot = exports.minecraftVersions[protocol];
    const pack = isProtocol(packProtocol) ? exports.minecraftVersions[packProtocol] : `protocol ${packProtocol}`;
    return `Texture pack is for ${pack}, bot is on ${bot}. Build a pack from the ${bot} client JAR.`;
}
function minecraftVersionList() {
    const releases = Object.values(exports.minecraftVersions);
    return releases.length > 1 ? `${releases.slice(0, -1).join(", ")} or ${releases.at(-1)}` : releases.join("");
}
  },
  "./play-view.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PlayView = void 0;
class PlayView {
    root = document.querySelector("#control");
    take = document.querySelector("#take-control");
    pause = document.querySelector("#pause-menu");
    resume = document.querySelector("#resume-play");
    release = [...document.querySelectorAll(".return-script")];
    notice = document.querySelector("#control-notice");
    inventory = document.querySelector("#inventory-panel");
    hint = document.querySelector("#play-hint");
    keyboard = document.querySelector("#play-keyboard");
    resumeScript = document.querySelector("#resume-script");
    restart = document.querySelector("#restart-script");
    confirm = document.querySelector("#restart-confirm");
    cancel = document.querySelector("#restart-no");
    status = document.querySelector("#script-status");
    bind(control, touch) {
        this.take.addEventListener("click", () => touch() ? control.playWithoutCapture() : control.intervene());
        document.querySelector("#open-inventory").addEventListener("click", () => control.keyDown("KeyE", false));
        document.querySelector("#close-inventory").addEventListener("click", () => control.keyDown("KeyE", false));
        this.keyboard.addEventListener("click", () => control.playWithoutCapture());
        this.resume.addEventListener("click", () => touch() ? control.playWithoutCapture() : control.resumePlay());
        this.resumeScript.addEventListener("click", () => control.resumeScript());
        this.restart.addEventListener("click", () => {
            this.confirm.hidden = false;
            this.cancel.focus();
        });
        this.cancel.addEventListener("click", () => {
            this.confirm.hidden = true;
            this.restart.focus();
        });
        document.querySelector("#restart-yes").addEventListener("click", () => {
            this.confirm.hidden = true;
            this.resume.focus();
            control.restartScript();
        });
        for (const button of this.release)
            button.addEventListener("click", () => control.returnToScript());
    }
    get pauseVisible() {
        return !this.pause.hidden;
    }
    show(view) {
        const { mode, checkpoint } = view;
        const parked = mode === "idle" && checkpoint === "parked";
        this.root.hidden = mode === "view" || mode === "play";
        this.take.hidden = mode !== "idle" || parked;
        if (this.take.textContent !== view.label)
            this.take.textContent = view.label;
        this.take.disabled = this.resume.disabled = this.keyboard.disabled = !view.canPlay;
        this.hint.hidden = view.canPlay || (mode !== "pause" && mode !== "idle");
        this.pause.hidden = mode !== "pause" && !parked;
        this.pause.querySelector("#open-inventory").hidden = parked;
        this.pause.querySelector(".pause-footnote").hidden = parked;
        this.keyboard.hidden = !view.denied || (mode !== "idle" && mode !== "pause");
        this.inventory.hidden = mode !== "inventory";
        for (const button of this.release) {
            button.hidden = checkpoint !== "none";
            button.disabled = !view.canReturn;
        }
        this.pause.querySelector(".handback-help").hidden = checkpoint !== "none";
        this.resumeScript.hidden = !view.canResume;
        this.restart.hidden = !view.canRestart;
        if (!view.canRestart || this.pause.hidden)
            this.confirm.hidden = true;
        this.notice.hidden = !view.notice;
        if (this.notice.textContent !== view.notice)
            this.notice.textContent = view.notice;
        this.status.hidden = mode === "view" || checkpoint === "none";
        const message = checkpoint === "pending" ? "Intervention requested. Waiting for the next checkpoint." : "Script paused at checkpoint.";
        if (this.status.textContent !== message)
            this.status.textContent = message;
    }
}
exports.PlayView = PlayView;
  },
  "./viewer-shell.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViewerShell = void 0;
const storageKey = "rosegold-viewer.watch";
const overlays = ["hud", "chat", "cues"];
const modes = { view: "Watching", idle: "Watching", pause: "Paused", inventory: "Inventory", play: "Manual" };
class ViewerShell {
    toggle = document.querySelector("#view-toggle");
    panel = document.querySelector("#view-panel");
    label = document.querySelector("#mode-label");
    scene = document.querySelector("#scene-status");
    error = document.querySelector("#pair-error");
    secret = document.querySelector("#secret");
    choices = overlays.map(name => document.querySelector(`#show-${name}`));
    mode = "view";
    ready = false;
    presented = false;
    epoch = null;
    rendererReady = true;
    constructor() {
        let saved;
        try {
            saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
        }
        catch { }
        this.choices.forEach((choice, i) => {
            choice.checked = !Array.isArray(saved) || !saved.includes(overlays[i]);
            choice.addEventListener("change", () => this.save());
        });
        this.toggle.addEventListener("click", () => this.open(!!this.panel.hidden));
        document.querySelector("#view-close").addEventListener("click", () => this.open(false));
        document.querySelector("#view-reset").addEventListener("click", () => {
            for (const choice of this.choices)
                choice.checked = true;
            this.save();
        });
        this.secret.addEventListener("input", () => this.pairError(""));
        document.addEventListener("pointerdown", event => {
            if (!this.panel.hidden && !this.panel.contains(event.target) && !this.toggle.contains(event.target))
                this.open(false, false);
        });
        this.panel.addEventListener("focusout", event => {
            if (event.relatedTarget instanceof Node && !this.panel.contains(event.relatedTarget) && event.relatedTarget !== this.toggle)
                this.open(false, false);
        });
        this.panel.hidden = true;
        this.setMode("view");
    }
    open(open, focus = true) {
        this.panel.hidden = !open;
        this.toggle.setAttribute("aria-expanded", String(open));
        if (focus)
            (open ? this.choices[0] : this.toggle).focus();
    }
    save() {
        const hidden = overlays.filter((_, i) => !this.choices[i].checked);
        try {
            window.localStorage.setItem(storageKey, JSON.stringify(hidden));
        }
        catch { }
        this.sync();
    }
    sync() {
        const watching = this.mode === "view" || this.mode === "idle";
        this.toggle.hidden = !watching || !this.ready;
        if (this.toggle.hidden && !this.panel.hidden)
            this.open(false, false);
        const chatHidden = document.body.classList.contains("hide-chat");
        overlays.forEach((name, i) => document.body.classList.toggle(`hide-${name}`, watching && !this.choices[i].checked));
        if (chatHidden && !document.body.classList.contains("hide-chat")) {
            const log = document.querySelector("#chat-log");
            log.scrollTop = log.scrollHeight;
        }
        this.scene.hidden = !this.ready || this.presented || !this.rendererReady;
        if (!this.scene.hidden && !this.scene.value)
            this.scene.value = "Drawing terrain…";
    }
    pairError(message) {
        this.error.hidden = !message;
        this.error.value = message;
        this.secret.setAttribute("aria-invalid", String(!!message));
        if (message)
            this.secret.focus();
    }
    status(status, attached, message) {
        document.body.dataset.attached = String(attached);
        document.body.dataset.feed = status;
        this.ready = status === "ready";
        this.pairError(attached || status === "detached" ? "" : message);
        this.sync();
    }
    world(epoch) {
        if (epoch === this.epoch)
            return;
        this.epoch = epoch;
        this.presented = false;
        this.sync();
    }
    renderer(ready) {
        this.rendererReady = ready;
        if (!ready)
            this.presented = false;
        this.sync();
    }
    frame() {
        if (this.presented || this.epoch === null)
            return;
        this.presented = true;
        this.sync();
    }
    setMode(mode, checkpoint, confirmed = false) {
        const previous = this.mode;
        this.mode = mode;
        document.body.dataset.mode = mode;
        const text = checkpoint === "pending" || (mode === "play" && !confirmed) ? "Intervening…" : modes[mode];
        if (this.label.value !== text)
            this.label.value = text;
        this.sync();
        if (previous === mode)
            return;
        if (mode === "pause")
            document.querySelector("#pause-menu button:not([hidden]):not(:disabled)")?.focus();
        else if (mode === "inventory")
            document.querySelector("#close-inventory").focus();
        else if (mode === "idle" && previous !== "view")
            document.querySelector("#take-control").focus();
        else if (mode === "view" && this.ready)
            this.toggle.focus();
    }
    handleKey(event) {
        const confirm = document.querySelector("#restart-confirm");
        const container = !confirm.hidden ? confirm : !this.panel.hidden ? this.panel : null;
        if (!container)
            return false;
        if (event.code === "Escape") {
            event.preventDefault();
            if (!event.repeat) {
                if (container === confirm)
                    document.querySelector("#restart-no").click();
                else
                    this.open(false);
            }
        }
        else if (container === this.panel) {
            return event.code !== "F3";
        }
        else if (event.code === "Tab") {
            const controls = [...container.querySelectorAll("button:enabled, input:enabled")];
            const edge = event.shiftKey ? controls[0] : controls.at(-1);
            if (document.activeElement === edge || !container.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
            }
        }
        return true;
    }
}
exports.ViewerShell = ViewerShell;
  },
  "./wire.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SESSION_BYTES = exports.MAX_BATCH_BYTES = void 0;
exports.decodeLease = decodeLease;
exports.decodeBatch = decodeBatch;
exports.readBytes = readBytes;
const protocol_js_1 = require("./protocol.js");
const terrain_js_1 = require("./terrain.js");
const ghosts_js_1 = require("./ghosts.js");
exports.MAX_BATCH_BYTES = 16 * 1024;
exports.MAX_SESSION_BYTES = 256;
const maxEntities = 24;
const maxEntityAxis = 30_000_000;
const maxPaths = 8;
const maxInventorySlots = 160;
const maxPathPoints = 128;
const pathScale = 256;
const maxPathCoordinate = 30_000_000 * pathScale;
const maxGhostUpdates = 64;
const maxSparseGhosts = 2048;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function invalid() {
    throw new Error("Invalid viewer reply");
}
function object(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return invalid();
    return value;
}
function json(bytes) {
    return object(JSON.parse(utf8.decode(bytes)));
}
function unsigned(value, max = Number.MAX_SAFE_INTEGER) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max)
        return invalid();
    return value;
}
function vec3(value) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite))
        return invalid();
    return [value[0], value[1], value[2]];
}
function position(value) {
    const coordinates = vec3(value);
    if (!coordinates.every(n => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647))
        return invalid();
    return coordinates;
}
function decodePaths(value) {
    if (!Array.isArray(value) || value.length > maxPaths)
        return invalid();
    const names = new Set();
    let total = 0;
    return value.map(entry => {
        const { name, color, points } = object(entry);
        if (typeof name !== "string" || name.length === 0 || name.length > 32 || /[^A-Za-z0-9_-]/.test(name) || names.has(name))
            return invalid();
        names.add(name);
        if (!Array.isArray(points) || points.length === 0 || (total += points.length) > maxPathPoints)
            return invalid();
        return {
            name,
            color: unsigned(color, 0xFFFFFF),
            points: points.map((point) => {
                const coordinates = vec3(point);
                if (!coordinates.every(n => Number.isSafeInteger(n) && Math.abs(n) <= maxPathCoordinate))
                    return invalid();
                return [coordinates[0] / pathScale, coordinates[1] / pathScale, coordinates[2] / pathScale];
            }),
        };
    });
}
function integer(value, min, max) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
        return invalid();
    return value;
}
function entityName(value) {
    if (typeof value !== "string" || value.length === 0 || value.length > 64 || /[^a-z0-9_]/.test(value))
        return invalid();
    return value;
}
function decodeEntities(value) {
    if (!Array.isArray(value) || value.length > maxEntities)
        return invalid();
    const ids = new Set();
    return value.map(entry => {
        const { id, position: point, species: rawSpecies, yaw, pitch, pose, item, appearance } = object(entry);
        const species = entityName(rawSpecies);
        const key = integer(id, 1, Number.MAX_SAFE_INTEGER);
        if (ids.has(key))
            return invalid();
        ids.add(key);
        const where = vec3(point);
        if (!where.every(axis => Math.abs(axis) <= maxEntityAxis))
            return invalid();
        if (typeof yaw !== "number" || !Number.isFinite(yaw) || yaw < 0 || yaw >= 360)
            return invalid();
        if (typeof pitch !== "number" || !Number.isFinite(pitch) || pitch < -180 || pitch >= 180)
            return invalid();
        const entity = { id: key, position: where, species, yaw, pitch, pose: unsigned(pose, 0xFFFFFFFF) };
        if (item !== undefined) {
            if (species !== "item")
                return invalid();
            const { name, count } = object(item);
            entity.item = { name: entityName(name), count: integer(count, 1, 999) };
        }
        if (appearance !== undefined) {
            if (species !== "player")
                return invalid();
            const { model, key } = object(appearance);
            if (model !== "classic" && model !== "slim")
                return invalid();
            if (typeof key !== "string" || (key !== `default-${model}` && (key.length !== 64 || /[^0-9a-f]/.test(key))))
                return invalid();
            entity.appearance = { model, key };
        }
        else if (species === "player") {
            return invalid();
        }
        return entity;
    });
}
function decodeHud(value) {
    const { health, food, selected, slots, mining, breaking, ice } = object(value);
    if (typeof health !== "number" || !Number.isFinite(health) || health < 0 || health > 2048)
        return invalid();
    if (!Array.isArray(slots) || slots.length !== 9)
        return invalid();
    const decoded = {
        health,
        food: integer(food, 0, 20),
        selected: integer(selected, 0, 8),
        slots: slots.map(stack),
        mining: mining === null ? null : integer(mining, 0, 99),
        ice: ice === true,
    };
    if (breaking !== undefined) {
        if (breaking === null) {
            decoded.breaking = null;
        }
        else {
            const target = object(breaking);
            decoded.breaking = { position: position(target.position), stage: integer(target.stage, 0, 9) };
        }
    }
    return decoded;
}
function stack(entry) {
    if (entry === null)
        return null;
    const { item, count } = object(entry);
    if (typeof item !== "string" || !/^[a-z0-9_]{1,64}$/.test(item))
        return invalid();
    return { item, count: integer(count, 1, 999) };
}
function pair(entry) {
    if (entry === null)
        return null;
    if (!Array.isArray(entry) || entry.length !== 2)
        return invalid();
    const [item, count] = entry;
    if (typeof item !== "string" || !/^[a-z0-9_]{1,64}$/.test(item))
        return invalid();
    return { item, count: integer(count, 1, 999) };
}
function flag(value) {
    if (value === undefined)
        return false;
    if (typeof value !== "boolean")
        return invalid();
    return value;
}
const maxDebugCoordinate = 30_000_000 * 4;
function registryId(value) {
    if (value === null)
        return null;
    if (typeof value !== "string" || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(value) || value.length > 64)
        return invalid();
    return value;
}
function decodeDebug(value) {
    const { feet, rotation, dimension, time, target } = object(value);
    if (!Array.isArray(rotation) || rotation.length !== 2 || !rotation.every(Number.isFinite))
        return invalid();
    if (Math.abs(rotation[0]) > 1e7 || Math.abs(rotation[1]) > 90)
        return invalid();
    const position3 = vec3(feet);
    if (!position3.every(n => Math.abs(n) <= maxDebugCoordinate))
        return invalid();
    const name = registryId(dimension);
    if (name === null)
        return invalid();
    const decoded = {
        feet: position3,
        rotation: [rotation[0], rotation[1]],
        dimension: name,
        time: time === null ? null : integer(time, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
        target: null,
    };
    if (target === null)
        return decoded;
    const hit = object(target);
    if (hit.kind === "entity") {
        decoded.target = { kind: "entity", id: registryId(hit.id) };
    }
    else if (hit.kind === "block") {
        const where = position(hit.position);
        let props = null;
        if (hit.props !== null) {
            const entries = Object.entries(object(hit.props));
            if (entries.length > 16)
                return invalid();
            props = Object.create(null);
            for (const [key, entry] of entries) {
                if (!/^[a-z0-9_]{1,32}$/.test(key) || typeof entry !== "string" || !/^[a-z0-9_]{1,32}$/.test(entry))
                    return invalid();
                props[key] = entry;
            }
        }
        decoded.target = { kind: "block", position: where, id: registryId(hit.id), props };
    }
    else {
        return invalid();
    }
    return decoded;
}
function decodeInventory(value) {
    if (value === null)
        return null;
    const { menu, revision, layout, slots, cursor, pending, ready } = object(value);
    if (typeof layout !== "string" || !/^[a-z0-9_]{1,32}$/.test(layout))
        return invalid();
    if (!Array.isArray(slots) || slots.length > maxInventorySlots || typeof pending !== "boolean")
        return invalid();
    return { menu: unsigned(menu, 0xFFFFFFFF), revision: unsigned(revision, 0xFFFFFFFF), layout, slots: slots.map(pair), cursor: pair(cursor), pending, ready: ready === undefined ? true : flag(ready) };
}
function decodeControl(value) {
    if (value === null)
        return null;
    const { grant, ack, mode, canPlay, canReturn, canResume, canRestart, canChat, chatSupported, checkpoint, marker, inventory } = object(value);
    if (mode !== "available" && mode !== "play" && mode !== "pause" && mode !== "inventory")
        return invalid();
    if (checkpoint !== undefined && checkpoint !== "none" && checkpoint !== "pending" && checkpoint !== "parked")
        return invalid();
    const control = {
        grant: unsigned(grant, 0xFFFFFFFF), ack: unsigned(ack, 0xFFFFFFFF), mode,
        canReturn: flag(canReturn), canPlay: canPlay === undefined ? true : flag(canPlay), canResume: flag(canResume), canRestart: flag(canRestart), canChat: flag(canChat), chatSupported: chatSupported === undefined ? true : flag(chatSupported), checkpoint: checkpoint ?? "none",
    };
    if (marker !== undefined)
        control.marker = marker === null ? null : vec3(marker);
    if (inventory !== undefined)
        control.inventory = decodeInventory(inventory);
    return control;
}
function decodeChat(value) {
    const { epoch, entries } = object(value);
    if (!Array.isArray(entries) || entries.length > 16)
        return invalid();
    return {
        epoch: unsigned(epoch, 0xFFFFFFFF),
        entries: entries.map((entry) => {
            if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[1] !== "string" || entry[1].length > 2048)
                return invalid();
            return [unsigned(entry[0], 0xFFFFFFFF), entry[1]];
        }),
    };
}
function decodeGhosts(value, view, offset) {
    if (!Array.isArray(value) || value.length === 0 || value.length > maxGhostUpdates)
        return invalid();
    const seen = new Set();
    const updates = value.map((entry) => {
        if (!Array.isArray(entry) || entry.length !== 4)
            return invalid();
        const where = position(entry.slice(0, 3));
        const key = where.join(",");
        if (seen.has(key))
            return invalid();
        seen.add(key);
        const count = integer(entry[3], 0, terrain_js_1.SECTION_VOLUME);
        if (count === 0)
            return { position: where, cells: null };
        const cells = new Uint16Array(terrain_js_1.SECTION_VOLUME).fill(ghosts_js_1.GHOST_NONE);
        if (count > maxSparseGhosts) {
            if (view.byteLength - offset < terrain_js_1.SECTION_VOLUME * 2)
                return invalid();
            let filled = 0;
            for (let i = 0; i < terrain_js_1.SECTION_VOLUME; i++) {
                cells[i] = view.getUint16(offset + i * 2, true);
                if (cells[i] !== ghosts_js_1.GHOST_NONE)
                    filled++;
            }
            if (filled !== count)
                return invalid();
            offset += terrain_js_1.SECTION_VOLUME * 2;
        }
        else {
            if (view.byteLength - offset < count * 4)
                return invalid();
            let previous = -1;
            for (let i = 0; i < count; i++, offset += 4) {
                const index = view.getUint16(offset, true);
                const state = view.getUint16(offset + 2, true);
                if (index <= previous || index >= terrain_js_1.SECTION_VOLUME || state === ghosts_js_1.GHOST_NONE)
                    return invalid();
                cells[index] = state;
                previous = index;
            }
        }
        return { position: where, cells };
    });
    return [updates, offset];
}
function decodeLease(bytes) {
    const { lease } = json(bytes);
    if (typeof lease !== "string" || !/^(?:[0-9a-f]{2}){1,64}$/i.test(lease))
        return invalid();
    return lease;
}
function decodeBatch(bytes) {
    if (bytes.length < 2 || bytes.length > exports.MAX_BATCH_BYTES)
        return invalid();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerEnd = 2 + view.getUint16(0, true);
    if (headerEnd > bytes.length)
        return invalid();
    const header = json(bytes.subarray(2, headerEnd));
    const status = header.status;
    if (status !== "waiting" && status !== "unsupported" && status !== "pack_mismatch" && status !== "ready")
        return invalid();
    const cursor = { epoch: unsigned(header.epoch), seq: unsigned(header.seq) };
    let batch;
    if (status === "ready") {
        const { protocol, yaw } = header;
        if (!(0, protocol_js_1.isProtocol)(protocol) || typeof yaw !== "number" || !Number.isFinite(yaw))
            return invalid();
        batch = { ...cursor, status, protocol, yaw };
        if (header.paths !== undefined)
            batch.paths = decodePaths(header.paths);
        if (header.entities !== undefined)
            batch.entities = decodeEntities(header.entities);
    }
    else if (status === "pack_mismatch") {
        const { protocol, packProtocol } = header;
        if (!(0, protocol_js_1.isProtocol)(protocol) || typeof packProtocol !== "number" || !Number.isFinite(packProtocol))
            return invalid();
        if (header.paths !== undefined || header.entities !== undefined)
            return invalid();
        batch = { ...cursor, status, protocol, packProtocol };
    }
    else {
        if (header.paths !== undefined || header.entities !== undefined)
            return invalid();
        batch = { ...cursor, status };
    }
    if (header.hud !== undefined) {
        if (status !== "ready")
            return invalid();
        batch.hud = decodeHud(header.hud);
    }
    if (header.debug !== undefined) {
        if (status !== "ready")
            return invalid();
        batch.debug = decodeDebug(header.debug);
    }
    if (header.control !== undefined) {
        if (status !== "ready")
            return invalid();
        batch.control = decodeControl(header.control);
    }
    if (header.chat !== undefined) {
        if (status !== "ready")
            return invalid();
        batch.chat = decodeChat(header.chat);
    }
    if (header.center !== undefined)
        batch.center = position(header.center);
    if (header.eye !== undefined)
        batch.eye = vec3(header.eye);
    if (header.look !== undefined) {
        batch.look = vec3(header.look);
        const length = Math.hypot(...batch.look);
        if (!Number.isFinite(length) || length === 0)
            return invalid();
    }
    if (header.air !== undefined) {
        if (!Array.isArray(header.air))
            return invalid();
        batch.air = header.air.map(id => unsigned(id, 65535));
    }
    let offset = headerEnd;
    if (header.section !== undefined) {
        if (status !== "ready")
            return invalid();
        const section = object(header.section);
        const where = position(section.position);
        if (section.kind === "states") {
            if (bytes.length - offset < terrain_js_1.SECTION_VOLUME * 2)
                return invalid();
            const states = new Uint16Array(terrain_js_1.SECTION_VOLUME);
            for (let i = 0; i < states.length; i++)
                states[i] = view.getUint16(offset + i * 2, true);
            offset += terrain_js_1.SECTION_VOLUME * 2;
            batch.section = { position: where, kind: "states", states };
        }
        else {
            if (section.kind !== "air" && section.kind !== "unloaded")
                return invalid();
            batch.section = { position: where, kind: section.kind };
        }
    }
    if (header.sections !== undefined) {
        if (status !== "ready" || !Array.isArray(header.sections) || header.sections.length === 0 || header.sections.length > (batch.section ? 15 : 16))
            return invalid();
        const seen = new Set(batch.section ? [batch.section.position.join(",")] : []);
        batch.sections = header.sections.map((entry) => {
            const section = object(entry);
            const where = position(section.position);
            const key = where.join(",");
            if (seen.has(key))
                return invalid();
            seen.add(key);
            if (section.kind === "air" || section.kind === "unloaded")
                return { position: where, kind: section.kind };
            const states = new Uint16Array(terrain_js_1.SECTION_VOLUME);
            if (section.kind === "states") {
                if (bytes.length - offset < terrain_js_1.SECTION_VOLUME * 2)
                    return invalid();
                for (let i = 0; i < states.length; i++)
                    states[i] = view.getUint16(offset + i * 2, true);
                offset += terrain_js_1.SECTION_VOLUME * 2;
            }
            else if (section.kind === "runs") {
                const runs = integer(section.runs, 1, terrain_js_1.SECTION_VOLUME);
                if (bytes.length - offset < runs * 4)
                    return invalid();
                let filled = 0;
                for (let i = 0; i < runs; i++, offset += 4) {
                    const count = view.getUint16(offset, true);
                    const state = view.getUint16(offset + 2, true);
                    if (count === 0 || filled + count > terrain_js_1.SECTION_VOLUME)
                        return invalid();
                    states.fill(state, filled, filled + count);
                    filled += count;
                }
                if (filled !== terrain_js_1.SECTION_VOLUME)
                    return invalid();
            }
            else {
                return invalid();
            }
            return { position: where, kind: "states", states };
        });
    }
    if (header.ghosts !== undefined) {
        if (status !== "ready")
            return invalid();
        [batch.ghosts, offset] = decodeGhosts(header.ghosts, view, offset);
    }
    if (bytes.length !== offset)
        return invalid();
    return batch;
}
async function readBytes(response, limit) {
    const reader = response.body?.getReader();
    if (!reader)
        return invalid();
    const bytes = new Uint8Array(limit);
    let length = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done)
                return bytes.subarray(0, length);
            if (length + value.length > limit) {
                await reader.cancel();
                return invalid();
            }
            bytes.set(value, length);
            length += value.length;
        }
    }
    finally {
        reader.releaseLock();
    }
}
  },
  "./camera.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitLook = unitLook;
exports.cameraMatrix = cameraMatrix;
const f = 1 / Math.tan(Math.PI / 6);
const near = 0.05;
const far = 256;
const depth = (far + near) / (far - near);
const bias = -2 * far * near / (far - near);
function unitLook(look) {
    const length = Math.hypot(...look);
    if (look.length !== 3 || length === 0 || !Number.isFinite(length)) {
        throw new RangeError("Expected a finite, nonzero look vector");
    }
    return [look[0] / length, look[1] / length, look[2] / length];
}
function cameraMatrix([x, y, z], aspect, yaw) {
    const radians = (yaw % 360) * (Math.PI / 180);
    const rightX = -Math.cos(radians);
    const rightZ = -Math.sin(radians);
    const upX = -rightZ * y;
    const upY = rightZ * x - rightX * z;
    const upZ = rightX * y;
    return new Float32Array([
        rightX * f / aspect, upX * f, x * depth, x,
        0, upY * f, y * depth, y,
        rightZ * f / aspect, upZ * f, z * depth, z,
        0, 0, bias, 0,
    ]);
}
  },
  "./render-quality.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RenderQuality = exports.RENDER_SAMPLE_GAP_MS = exports.RENDER_IDLE_RECOVERY_MS = exports.RENDER_RECOVERY_MS = exports.RENDER_PRESSURE_MS = exports.RENDER_RECOVERY_FRAME_MS = exports.RENDER_PRESSURE_FRAME_MS = exports.RENDER_QUALITY_STEP = exports.RENDER_QUALITY_MIN_SCALE = void 0;
exports.RENDER_QUALITY_MIN_SCALE = 0.5;
exports.RENDER_QUALITY_STEP = 0.1;
exports.RENDER_PRESSURE_FRAME_MS = 36;
exports.RENDER_RECOVERY_FRAME_MS = 18;
exports.RENDER_PRESSURE_MS = 1000;
exports.RENDER_RECOVERY_MS = 5000;
exports.RENDER_IDLE_RECOVERY_MS = 2000;
exports.RENDER_SAMPLE_GAP_MS = 1000;
class RenderQuality {
    level = 0;
    previous = null;
    pressure = 0;
    recovery = 0;
    idle = 0;
    get scale() {
        return Math.max(exports.RENDER_QUALITY_MIN_SCALE, 1 - this.level * exports.RENDER_QUALITY_STEP);
    }
    reset() {
        this.level = 0;
        this.previous = null;
        this.clearEvidence();
    }
    sample(nowMs, frameDurationMs, continuous) {
        if (!Number.isFinite(nowMs) || !Number.isFinite(frameDurationMs) || frameDurationMs < 0) {
            this.previous = null;
            this.clearEvidence();
            return false;
        }
        const elapsed = this.previous === null ? 0 : nowMs - this.previous;
        this.previous = nowMs;
        if (elapsed <= 0) {
            this.clearEvidence();
            return false;
        }
        const before = this.scale;
        if (!continuous) {
            this.pressure = this.recovery = 0;
            this.idle += elapsed;
            const steps = Math.floor(this.idle / exports.RENDER_IDLE_RECOVERY_MS);
            this.level = Math.max(0, this.level - steps);
            this.idle %= exports.RENDER_IDLE_RECOVERY_MS;
        }
        else {
            this.idle = 0;
            if (elapsed > exports.RENDER_SAMPLE_GAP_MS) {
                this.clearEvidence();
                return false;
            }
            if (frameDurationMs > exports.RENDER_PRESSURE_FRAME_MS) {
                this.pressure += elapsed;
                this.recovery = 0;
                if (this.pressure >= exports.RENDER_PRESSURE_MS) {
                    this.level = Math.min(Math.round((1 - exports.RENDER_QUALITY_MIN_SCALE) / exports.RENDER_QUALITY_STEP), this.level + 1);
                    this.pressure = 0;
                }
            }
            else if (frameDurationMs < exports.RENDER_RECOVERY_FRAME_MS) {
                this.pressure = 0;
                this.recovery += elapsed;
                if (this.recovery >= exports.RENDER_RECOVERY_MS) {
                    this.level = Math.max(0, this.level - 1);
                    this.recovery = 0;
                }
            }
            else {
                this.pressure = this.recovery = 0;
            }
        }
        return this.scale !== before;
    }
    clearEvidence() {
        this.pressure = this.recovery = this.idle = 0;
    }
}
exports.RenderQuality = RenderQuality;
  },
  "./atmosphere.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sky = void 0;
exports.sky = [0.54, 0.73, 0.94];
  },
  "./camera-sampler.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CameraSampler = exports.CAMERA_SNAP_DISTANCE = exports.CAMERA_GAP_MS = exports.CAMERA_MAX_INTERVAL_MS = void 0;
const camera_js_1 = require("./camera.js");
exports.CAMERA_MAX_INTERVAL_MS = 120;
exports.CAMERA_GAP_MS = 500;
exports.CAMERA_SNAP_DISTANCE = 8;
function angleDelta(a, b) {
    return ((b - a + 180) % 360 + 360) % 360 - 180;
}
function same(a, b) {
    return angleDelta(a.yaw, b.yaw) === 0 && a.eye.every((value, i) => value === b.eye[i] && a.look[i] === b.look[i]);
}
class CameraSampler {
    clock;
    from = null;
    target = null;
    start = 0;
    arrival = null;
    duration = 0;
    manual = false;
    constructor(clock = () => performance.now()) {
        this.clock = clock;
    }
    clear() {
        this.from = this.target = null;
        this.arrival = null;
        this.duration = 0;
    }
    setManual(value) {
        if (this.manual === value)
            return;
        this.manual = value;
        this.snap();
    }
    snap() {
        this.from = this.target;
        this.duration = 0;
    }
    setPose(eye, look, yaw) {
        if (eye.length !== 3 || !eye.every(Number.isFinite))
            throw new RangeError("Expected a finite eye position");
        if (!Number.isFinite(yaw))
            throw new RangeError("Expected a finite yaw");
        const target = { eye: [...eye], look: (0, camera_js_1.unitLook)(look), yaw };
        const now = this.clock();
        const gap = this.arrival === null ? Infinity : now - this.arrival;
        if (this.target && same(this.target, target)) {
            if (gap > exports.CAMERA_GAP_MS)
                this.snap();
            return false;
        }
        this.arrival = now;
        const shown = this.sample(now);
        const snap = !shown || this.manual || gap > exports.CAMERA_GAP_MS || Math.hypot(...eye.map((value, i) => value - shown.eye[i])) > exports.CAMERA_SNAP_DISTANCE;
        this.from = snap ? target : shown;
        this.target = target;
        this.start = now;
        this.duration = snap ? 0 : Math.max(16, Math.min(exports.CAMERA_MAX_INTERVAL_MS, gap));
        return true;
    }
    get moving() {
        return this.movingAt(this.clock());
    }
    movingAt(now) {
        return this.duration > 0 && now < this.start + this.duration;
    }
    sample(now = this.clock()) {
        const { from, target } = this;
        if (!from || !target)
            return null;
        const t = this.duration === 0 ? 1 : Math.max(0, Math.min(1, (now - this.start) / this.duration));
        if (t === 1)
            return target;
        const yaw = from.yaw + angleDelta(from.yaw, target.yaw) * t;
        const pitch = Math.asin(Math.max(-1, Math.min(1, from.look[1]))) * (1 - t) + Math.asin(Math.max(-1, Math.min(1, target.look[1]))) * t;
        const fromHeading = Math.hypot(from.look[0], from.look[2]) < 1e-8 ? from.yaw * Math.PI / 180 : Math.atan2(-from.look[0], from.look[2]);
        const toHeading = Math.hypot(target.look[0], target.look[2]) < 1e-8 ? target.yaw * Math.PI / 180 : Math.atan2(-target.look[0], target.look[2]);
        const yawDelta = angleDelta(from.yaw, target.yaw);
        let headingDelta = angleDelta(fromHeading * 180 / Math.PI, toHeading * 180 / Math.PI);
        if (Math.abs(Math.abs(headingDelta) - 180) < 1e-6)
            headingDelta = Math.sign(yawDelta) * 180 || headingDelta;
        const heading = fromHeading + headingDelta * Math.PI / 180 * t;
        return {
            eye: [
                from.eye[0] + (target.eye[0] - from.eye[0]) * t,
                from.eye[1] + (target.eye[1] - from.eye[1]) * t,
                from.eye[2] + (target.eye[2] - from.eye[2]) * t,
            ],
            look: [-Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch)],
            yaw,
        };
    }
}
exports.CameraSampler = CameraSampler;
  },
  "./terrain-scene.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TerrainScene = void 0;
const ghosts_js_1 = require("./ghosts.js");
const terrain_js_1 = require("./terrain.js");
class TerrainScene {
    terrain;
    missingGhosts;
    air;
    emptyState;
    ghosts = new Map();
    constructor(airStateIds) {
        const air = [...airStateIds];
        this.terrain = new terrain_js_1.Terrain(air, undefined, missing => console.warn((0, terrain_js_1.describeMissingTexture)(missing)));
        this.missingGhosts = new terrain_js_1.Terrain(air);
        this.air = new Set(air);
        this.emptyState = Math.min(...air);
    }
    get layers() {
        return [this.terrain, this.missingGhosts];
    }
    get hasGhosts() {
        return this.ghosts.size > 0;
    }
    replaceSection(position, states) {
        if (!this.terrain.replaceSection(position, states))
            return false;
        this.splitGhosts((0, terrain_js_1.sectionKey)(position));
        return true;
    }
    setGhosts(position, cells) {
        if (cells !== null && cells.length !== terrain_js_1.SECTION_VOLUME)
            throw new RangeError("Expected 4096 ghost cells");
        const key = (0, terrain_js_1.sectionKey)(position);
        const stored = cells?.some(cell => cell !== ghosts_js_1.GHOST_NONE) ? { position: [...position], cells: cells.slice() } : null;
        if (stored)
            this.ghosts.set(key, stored);
        else if (!this.ghosts.delete(key))
            return;
        this.splitGhosts(key, position);
    }
    splitGhosts(key, removed) {
        const ghost = this.ghosts.get(key);
        const position = ghost?.position ?? removed;
        if (!position)
            return;
        const { missing, conflict } = ghost
            ? (0, ghosts_js_1.splitGhosts)(ghost.cells, this.terrain.statesAt(key), this.air, this.emptyState)
            : { missing: null, conflict: null };
        this.missingGhosts.replaceSection(position, missing);
        this.terrain.setMarks(position, conflict);
    }
    setTextures(source) {
        for (const terrain of this.layers)
            terrain.setTextures(source);
    }
    clear() {
        this.ghosts.clear();
        for (const terrain of this.layers)
            terrain.clear();
    }
}
exports.TerrainScene = TerrainScene;
  },
  "./pending-sections.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PendingSections = void 0;
const terrain_js_1 = require("./terrain.js");
class PendingSections {
    jobs = new Map();
    processed = 0;
    get size() {
        return this.jobs.size;
    }
    clear() {
        this.jobs.clear();
        this.processed = 0;
    }
    collect(layers, now) {
        for (const [layer, terrain] of layers.entries()) {
            for (const position of terrain.takeDirty()) {
                const key = (0, terrain_js_1.sectionKey)(position);
                const id = `${layer}:${key}`;
                if (!this.jobs.has(id))
                    this.jobs.set(id, { layer, position, key, queuedAt: now });
            }
        }
        for (const [id, job] of this.jobs)
            if (!layers[job.layer]?.hasSection(job.key))
                this.jobs.delete(id);
    }
    retry(job) {
        this.jobs.set(`${job.layer}:${job.key}`, { ...job, retried: true });
    }
    takeMatching(match) {
        for (const [id, job] of this.jobs)
            if (match(job)) {
                this.jobs.delete(id);
                return job;
            }
        return null;
    }
    take(eye, look, now) {
        const oldest = this.jobs.values().next().value;
        if (!oldest)
            return null;
        let chosen = oldest;
        if (++this.processed % 4 !== 0 && now - oldest.queuedAt < 250) {
            let best = Infinity;
            for (const job of this.jobs.values()) {
                const delta = job.position.map((value, axis) => value * terrain_js_1.SECTION_SIZE + terrain_js_1.SECTION_SIZE / 2 - eye[axis]);
                const distance = Math.hypot(...delta);
                const facing = delta.reduce((sum, value, axis) => sum + value * look[axis], 0);
                const score = distance + (facing < -terrain_js_1.SECTION_SIZE ? 64 : 0);
                if (score < best) {
                    chosen = job;
                    best = score;
                }
            }
        }
        this.jobs.delete(`${chosen.layer}:${chosen.key}`);
        return chosen;
    }
}
exports.PendingSections = PendingSections;
  },
  "./mesh-worker-client.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MeshWorkerClient = void 0;
exports.createMeshWorker = createMeshWorker;
const mesh_worker_source_js_1 = require("./mesh-worker-source.js");
const mesh_worker_protocol_js_1 = require("./mesh-worker-protocol.js");
const terrain_js_1 = require("./terrain.js");
function createMeshWorker() {
    if (!mesh_worker_source_js_1.MESH_WORKER_SOURCE || typeof Worker === "undefined")
        return null;
    const url = URL.createObjectURL(new Blob([mesh_worker_source_js_1.MESH_WORKER_SOURCE], { type: "text/javascript" }));
    try {
        return new Worker(url);
    }
    finally {
        URL.revokeObjectURL(url);
    }
}
class MeshWorkerClient {
    wake;
    factory;
    worker = null;
    disabled = false;
    id = 0;
    active = new Map();
    completed = [];
    textures;
    timeout = null;
    constructor(wake, factory = createMeshWorker) {
        this.wake = wake;
        this.factory = factory;
    }
    get size() { return this.active.size + this.completed.length; }
    get busy() { return this.size > 0; }
    get ready() { return this.completed.length > 0; }
    get failed() { return this.disabled; }
    has(job) {
        for (const { job: current } of this.active.values()) {
            if (current.key === job.key && current.layer === job.layer)
                return true;
        }
        return false;
    }
    get available() {
        if (this.disabled)
            return false;
        if (!this.worker) {
            try {
                this.worker = this.factory();
                if (!this.worker)
                    this.disabled = true;
                else {
                    this.worker.onmessage = this.onMessage;
                    this.worker.onerror = this.fail;
                    this.worker.onmessageerror = this.fail;
                }
            }
            catch {
                this.disabled = true;
            }
        }
        return this.worker !== null;
    }
    submit(job, snapshot) {
        if (this.has(job) || !this.available || !this.worker)
            return false;
        const id = ++this.id;
        this.active.set(id, { job, snapshot });
        try {
            if (this.textures !== snapshot.textures) {
                this.worker.postMessage({ textures: snapshot.textures ? (0, mesh_worker_protocol_js_1.serializeTextures)(snapshot.textures) : null });
                this.textures = snapshot.textures;
            }
            const { textures: _, ...data } = snapshot;
            this.worker.postMessage({ id, position: job.position, snapshot: data });
            this.timeout ??= setTimeout(this.fail, 10_000);
        }
        catch {
            this.fail();
        }
        return true;
    }
    take(match) {
        if (!match)
            return this.completed.shift() ?? null;
        const index = this.completed.findIndex(entry => match(entry.job));
        return index < 0 ? null : this.completed.splice(index, 1)[0];
    }
    reset() {
        if (this.timeout !== null)
            clearTimeout(this.timeout);
        this.timeout = null;
        if (this.worker) {
            this.worker.onmessage = null;
            this.worker.onerror = null;
            this.worker.onmessageerror = null;
            this.worker.terminate();
        }
        this.worker = null;
        this.active.clear();
        this.completed.length = 0;
        this.textures = undefined;
    }
    onMessage = ({ data }) => {
        if (!data || !Number.isInteger(data.id))
            return this.fail();
        const active = this.active.get(data.id);
        if (!active)
            return;
        if (!Array.isArray(data.vertices) || data.vertices.length !== 2 || !data.vertices.every(value => value === null || (value instanceof Uint8Array && value.byteLength % (3 * terrain_js_1.VERTEX_STRIDE) === 0))
            || !Number.isFinite(data.cpuMs) || data.cpuMs < 0 || !Array.isArray(data.missing))
            return this.fail();
        this.completed.push({ ...active, result: data });
        this.active.delete(data.id);
        if (this.timeout !== null)
            clearTimeout(this.timeout);
        this.timeout = this.active.size ? setTimeout(this.fail, 10_000) : null;
        this.wake();
    };
    fail = () => {
        const pending = this.completed.slice();
        for (const [id, request] of this.active) {
            pending.push({ ...request, result: { id, vertices: [null, null], cpuMs: 0, missing: [] } });
        }
        this.reset();
        this.disabled = true;
        this.completed.push(...pending);
        this.wake();
    };
}
exports.MeshWorkerClient = MeshWorkerClient;
  },
  "./atlas.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BREAK_STAGES = exports.NO_TILE = exports.MAX_ITEM_BLOCKS = exports.MAX_ITEM_ICONS = exports.MAX_RANGES = exports.MAX_JSON_BYTES = exports.MAX_PNG_BYTES = exports.MAX_ROWS = exports.MAX_COLUMNS = exports.TILE_SIZE = void 0;
exports.parseManifest = parseManifest;
exports.lookupNames = lookupNames;
exports.lookupInvisible = lookupInvisible;
exports.lookupTiles = lookupTiles;
exports.lookupModels = lookupModels;
exports.lookupOpaque = lookupOpaque;
exports.lookupVariants = lookupVariants;
exports.lookupsFromData = lookupsFromData;
exports.loadAtlas = loadAtlas;
const protocol_js_1 = require("./protocol.js");
const liquid_js_1 = require("./liquid.js");
const pack_source_js_1 = require("./pack-source.js");
exports.TILE_SIZE = 16;
exports.MAX_COLUMNS = 64;
exports.MAX_ROWS = 64;
exports.MAX_PNG_BYTES = 1024 * 1024;
exports.MAX_JSON_BYTES = 4 * 1024 * 1024;
exports.MAX_RANGES = 65536;
exports.MAX_ITEM_ICONS = 2048;
exports.MAX_ITEM_BLOCKS = 1024;
exports.NO_TILE = -1;
exports.BREAK_STAGES = 10;
const MODEL_VARIANT_MAX = {
    leaves: 0, cross: 0, crop: 0, glass: 0,
    fence: 15, pane: 15, bars: 15, composter: 8, lantern: 1, torch: 0, rail: 9, stairs: 39, water: 15, lava: 15,
    mesh: 8191,
};
const MODELS = Object.keys(MODEL_VARIANT_MAX);
const LEGACY_MESHES = new Set(["slab", "wall", "lily_pad", "campfire", "hopper", "chest", "trapdoor"]);
const MAX_MESH_QUADS = 16384;
const MAX_QUADS_PER_VARIANT = 64;
const MAX_MESH_TEXTURES = 16;
function isInt(value, min, max) {
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
function parseManifest(value) {
    const root = value;
    const protocol = root?.protocol;
    if (!root || typeof root !== "object" || !(0, protocol_js_1.isProtocol)(protocol) || root.tileSize !== exports.TILE_SIZE)
        throw new Error("Unsupported atlas manifest");
    const { columns, rows, blocks } = root;
    if (!isInt(columns, 1, exports.MAX_COLUMNS) || !isInt(rows, 1, exports.MAX_ROWS))
        throw new Error("Atlas exceeds bounds");
    if (!Array.isArray(blocks) || blocks.length > exports.MAX_RANGES)
        throw new Error("Invalid atlas blocks");
    const meshes = parseMeshes(root.models);
    let faceSets;
    const ranges = [];
    const legacy = new Set();
    const addRange = (min, max, faces, model, variant, opaque) => {
        if (ranges.length === exports.MAX_RANGES)
            throw new Error("Invalid atlas blocks");
        if (!isInt(min, 0, 65535) || !isInt(max, min, 65535))
            throw new Error("Invalid atlas state range");
        if (!Array.isArray(faces) || faces.length < 6 || faces.length > (model === "mesh" ? MAX_MESH_TEXTURES : 6)
            || !faces.every(tile => isInt(tile, exports.NO_TILE, columns * rows - 1))) {
            throw new Error("Invalid atlas faces");
        }
        const range = { min, max, faces };
        if (typeof model === "string" && LEGACY_MESHES.has(model)) {
            legacy.add(range);
        }
        else {
            if (model !== undefined) {
                if (typeof model !== "string" || !Object.hasOwn(MODEL_VARIANT_MAX, model))
                    throw new Error("Invalid atlas block model");
                range.model = model;
            }
            if (variant !== undefined) {
                if (!range.model || !isInt(variant, 0, MODEL_VARIANT_MAX[range.model]))
                    throw new Error("Invalid atlas model variant");
                range.variant = variant;
            }
            if (range.model === "mesh") {
                const mesh = range.variant === undefined ? undefined : meshes?.[range.variant];
                if (!mesh || mesh.quads.some(quad => (range.faces[quad.face] ?? exports.NO_TILE) === exports.NO_TILE))
                    throw new Error("Invalid atlas mesh binding");
            }
        }
        if (opaque !== undefined) {
            if (typeof opaque !== "boolean" || range.model !== "mesh"
                || (opaque && !isFullOpaqueMesh(meshes[range.variant])))
                throw new Error("Invalid atlas mesh opacity");
            range.opaque = opaque;
        }
        ranges.push(range);
    };
    for (const block of blocks) {
        if (!Array.isArray(block)) {
            const { min, max, faces, model, variant, opaque } = (block ?? {});
            addRange(min, max, faces, model, variant, opaque);
            continue;
        }
        faceSets ??= parseFaceSets(root.faces, columns * rows);
        const [min, size, face, model, variant, repeat = 1, opaque] = block;
        if (block.length < 3 || block.length > 7 || !isInt(min, 0, 65535) || !isInt(size, 1, 65536)
            || !isInt(repeat, 1, 65536) || min + size * repeat > 65536 || !isInt(face, 0, faceSets.length - 1)
            || (repeat > 1 && !isInt(variant, 0, 65535)))
            throw new Error("Invalid atlas block run");
        for (let i = 0; i < repeat; i++) {
            addRange(min + i * size, min + (i + 1) * size - 1, faceSets[face], model, i === 0 ? variant : variant + i, opaque);
        }
    }
    ranges.sort((a, b) => a.min - b.min);
    for (let i = 1; i < ranges.length; i++)
        if (ranges[i].min <= ranges[i - 1].max)
            throw new Error("Overlapping atlas ranges");
    const tiles = columns * rows;
    return { protocol, columns, rows, ranges: legacy.size ? ranges.filter(range => !legacy.has(range)) : ranges, meshes, breakStages: parseBreakStages(root.breakStages, tiles),
        itemIcons: parseItemIcons(root.itemIcons, tiles), itemBlocks: parseItemBlocks(root.itemBlocks, tiles), animations: parseAnimations(root.animations, tiles),
        registry: parseRegistry(root.registry), invisible: parseInvisible(root.invisible) };
}
function parseFaceSets(value, tiles) {
    if (!Array.isArray(value) || value.length > exports.MAX_RANGES || !value.every(faces => Array.isArray(faces)
        && faces.length >= 6 && faces.length <= MAX_MESH_TEXTURES && faces.every(tile => isInt(tile, exports.NO_TILE, tiles - 1))))
        throw new Error("Invalid atlas faces");
    return value;
}
function parseMeshes(value) {
    if (value === undefined)
        return undefined;
    const { quads, variants } = (value ?? {});
    if (!Array.isArray(quads) || quads.length > MAX_MESH_QUADS || !Array.isArray(variants)
        || variants.length > MODEL_VARIANT_MAX.mesh + 1)
        throw new Error("Invalid atlas meshes");
    const vector = (input, size, min, max) => Array.isArray(input) && input.length === size && input.every(value => typeof value === "number" && value >= min && value <= max);
    const faces = quads.map((quad) => {
        if (!Array.isArray(quad) || quad.length !== 4)
            throw new Error("Invalid atlas quad");
        const [corners, uv, face, boundary] = quad;
        if (!vector(corners, 12, -2, 3) || !vector(uv, 8, 0, 1) || !isInt(face, 0, MAX_MESH_TEXTURES - 1)
            || (boundary !== null && (!isInt(boundary, 0, 5) || !corners.every((coordinate, i) => i % 3 !== (boundary >> 1) || coordinate === 1 - boundary % 2))))
            throw new Error("Invalid atlas quad");
        return { corners, uv, face, boundary: boundary ?? undefined };
    });
    return variants.map(variant => {
        if (!Array.isArray(variant) || variant.length !== 2)
            throw new Error("Invalid atlas mesh variant");
        const [cutout, ids] = variant;
        if (typeof cutout !== "boolean" || !Array.isArray(ids) || ids.length > MAX_QUADS_PER_VARIANT
            || !ids.every(id => isInt(id, 0, faces.length - 1)))
            throw new Error("Invalid atlas mesh variant");
        return { cutout, quads: ids.map(id => faces[id]) };
    });
}
function isFullOpaqueMesh(mesh) {
    return !mesh.cutout && mesh.quads.length === 6 && new Set(mesh.quads.map(quad => quad.boundary)).size === 6
        && mesh.quads.every(({ corners, boundary }) => boundary !== undefined
            && corners.every(coordinate => coordinate === 0 || coordinate === 1)
            && new Set(Array.from({ length: 4 }, (_, vertex) => corners.slice(vertex * 3, vertex * 3 + 3).join(","))).size === 4);
}
function parseRegistry(value) {
    const { max, blocks } = (value ?? {});
    if (!isInt(max, 0, 65535) || !Array.isArray(blocks) || blocks.length === 0 || blocks.length > exports.MAX_RANGES)
        return undefined;
    let previous = -1;
    for (const entry of blocks) {
        if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], previous + 1, max)
            || typeof entry[1] !== "string" || !/^[a-z0-9_]{1,64}$/.test(entry[1]))
            return undefined;
        previous = entry[0];
    }
    return { max, blocks: blocks };
}
function parseInvisible(value) {
    if (!Array.isArray(value) || value.length > exports.MAX_RANGES)
        return undefined;
    let previous = -1;
    for (const entry of value) {
        if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], previous + 1, 65535) || !isInt(entry[1], entry[0], 65535))
            return undefined;
        previous = entry[1];
    }
    return value;
}
function lookupNames(registry) {
    if (!registry)
        return undefined;
    const { blocks, max } = registry;
    return state => {
        if (!Number.isInteger(state) || state < blocks[0][0] || state > max)
            return undefined;
        let lo = 0, hi = blocks.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (blocks[mid][0] <= state)
                lo = mid;
            else
                hi = mid - 1;
        }
        return `minecraft:${blocks[lo][1]}`;
    };
}
function lookupInvisible(ranges) {
    if (!ranges)
        return undefined;
    return state => {
        let lo = 0, hi = ranges.length - 1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (state < ranges[mid][0])
                hi = mid - 1;
            else if (state > ranges[mid][1])
                lo = mid + 1;
            else
                return true;
        }
        return false;
    };
}
function parseAnimations(value, tiles) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const animations = {};
    const input = value;
    for (const sprite of liquid_js_1.LIQUID_SPRITES) {
        const sequence = input[sprite];
        if (!Array.isArray(sequence) || sequence.length < 2 || sequence.length > 256)
            continue;
        const frames = [];
        for (const frame of sequence) {
            if (!Array.isArray(frame) || frame.length !== 2 || !isInt(frame[0], 0, tiles - 1) || !isInt(frame[1], 1, 1200))
                break;
            frames.push([frame[0], frame[1]]);
        }
        if (frames.length === sequence.length)
            animations[sprite] = frames;
    }
    return liquid_js_1.LIQUID_SPRITES.some(sprite => animations[sprite]) ? animations : undefined;
}
function parseItemIcons(value, tiles) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const entries = Object.entries(value);
    if (entries.length > exports.MAX_ITEM_ICONS)
        return undefined;
    const icons = new Map();
    for (const [name, tile] of entries) {
        if (!/^[a-z0-9_]{1,64}$/.test(name) || !isInt(tile, 0, tiles - 1))
            return undefined;
        icons.set(name, tile);
    }
    return icons;
}
function parseItemBlocks(value, tiles) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const entries = Object.entries(value);
    if (entries.length > exports.MAX_ITEM_BLOCKS)
        return undefined;
    const blocks = new Map();
    for (const [name, faces] of entries) {
        if (!/^[a-z0-9_]{1,64}$/.test(name) || !Array.isArray(faces) || faces.length !== 6 || !faces.every(tile => isInt(tile, 0, tiles - 1)))
            return undefined;
        blocks.set(name, faces);
    }
    return blocks;
}
function parseBreakStages(value, tiles) {
    if (!Array.isArray(value) || value.length !== exports.BREAK_STAGES)
        return undefined;
    if (!value.every(tile => isInt(tile, 0, tiles - 1)))
        return undefined;
    return [...value];
}
function lookupTiles(manifest) {
    const { ranges } = manifest;
    return state => {
        let lo = 0, hi = ranges.length - 1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const range = ranges[mid];
            if (state < range.min)
                hi = mid - 1;
            else if (state > range.max)
                lo = mid + 1;
            else
                return range.faces;
        }
        return undefined;
    };
}
function lookupModels(manifest) {
    const codes = new Uint8Array(65536);
    for (const { min, max, faces, model } of manifest.ranges) {
        if (!model || (model !== "mesh" && faces.includes(exports.NO_TILE)))
            continue;
        codes.fill(MODELS.indexOf(model) + 1, min, max + 1);
    }
    return state => {
        const code = Number.isInteger(state) && state >= 0 && state < 65536 ? codes[state] : 0;
        return code ? MODELS[code - 1] : undefined;
    };
}
function lookupOpaque(manifest) {
    const opaque = new Uint8Array(65536);
    for (const { min, max, opaque: solid } of manifest.ranges) {
        if (solid)
            opaque.fill(1, min, max + 1);
    }
    return state => Number.isInteger(state) && opaque[state] === 1;
}
function lookupVariants(manifest) {
    const variants = new Uint16Array(65536);
    for (const { min, max, faces, model, variant } of manifest.ranges) {
        if (!model || !variant || (model !== "mesh" && faces.includes(exports.NO_TILE)))
            continue;
        variants.fill(variant, min, max + 1);
    }
    return state => Number.isInteger(state) ? variants[state] ?? 0 : 0;
}
function lookupsFromData(data) {
    const manifest = data;
    return { tilesFor: lookupTiles(manifest), modelFor: lookupModels(manifest), variantFor: lookupVariants(manifest), opaqueFor: lookupOpaque(manifest), ...registryLookups(manifest) };
}
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function checkPngHeader(bytes, width, height) {
    if (bytes.length < 24)
        throw new Error("Atlas image is not a PNG");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const isIhdr = view.getUint32(12) === 0x49484452;
    if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b) || view.getUint32(8) !== 13 || !isIhdr) {
        throw new Error("Atlas image is not a PNG");
    }
    if (view.getUint32(16) !== width || view.getUint32(20) !== height)
        throw new Error("Atlas image does not match its manifest");
}
async function loadAtlas(deps) {
    const [jsonBytes, pngBytes] = await Promise.all([
        deps.file("atlas.json").then(r => (0, pack_source_js_1.readBounded)(r, exports.MAX_JSON_BYTES, "Atlas file")),
        deps.file("atlas.png").then(r => (0, pack_source_js_1.readBounded)(r, exports.MAX_PNG_BYTES, "Atlas file")),
    ]);
    const manifest = parseManifest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(jsonBytes)));
    // v5 baked green foliage into the ground sprite; the item has the same mask in dry colors.
    const litter = manifest.itemIcons?.get("leaf_litter");
    if (deps.packVersion === "v5" && litter !== undefined) {
        const name = lookupNames(manifest.registry);
        for (const range of manifest.ranges) {
            if (name?.(range.min) === "minecraft:leaf_litter")
                range.faces = range.faces.map(() => litter);
        }
    }
    checkPngHeader(pngBytes, manifest.columns * exports.TILE_SIZE, manifest.rows * exports.TILE_SIZE);
    const image = await deps.createImageBitmap(new Blob([pngBytes], { type: "image/png" }), {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
    });
    if (image.width !== manifest.columns * exports.TILE_SIZE || image.height !== manifest.rows * exports.TILE_SIZE) {
        image.close?.();
        throw new Error("Atlas image does not match its manifest");
    }
    return { protocol: manifest.protocol, image, columns: manifest.columns, rows: manifest.rows, breakStages: manifest.breakStages, itemIcons: manifest.itemIcons, itemBlocks: manifest.itemBlocks,
        animations: manifest.animations, meshes: manifest.meshes,
        lookupData: { registry: manifest.registry, invisible: manifest.invisible, ranges: manifest.ranges }, ...lookupsFromData(manifest) };
}
function registryLookups(manifest) {
    const nameFor = lookupNames(manifest.registry);
    return { nameFor, invisibleFor: lookupInvisible(manifest.invisible), registered: nameFor && (state => nameFor(state) !== undefined) };
}
  },
  "./liquid.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMPTY = exports.BLOCKED = exports.FLOW_TOP_UV_BIAS = exports.FLOW_TOP_MATERIAL_OFFSET = exports.FIRST_LIQUID_MATERIAL = exports.LIQUID_SPRITES = void 0;
exports.liquidMaterial = liquidMaterial;
exports.liquidHeight = liquidHeight;
exports.liquidSurface = liquidSurface;
exports.liquidFrameAt = liquidFrameAt;
exports.LIQUID_SPRITES = ["waterStill", "waterFlow", "lavaStill", "lavaFlow"];
exports.FIRST_LIQUID_MATERIAL = 2;
exports.FLOW_TOP_MATERIAL_OFFSET = exports.LIQUID_SPRITES.length;
exports.FLOW_TOP_UV_BIAS = 1;
exports.BLOCKED = -1;
exports.EMPTY = 0;
const SOURCE_HEIGHT = 8 / 9;
const cardinal = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const topCorners = [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]];
function liquidMaterial(kind, flowing, rotated) {
    return exports.FIRST_LIQUID_MATERIAL + (kind === "lava" ? 2 : 0) + Number(flowing) + (rotated ? exports.FLOW_TOP_MATERIAL_OFFSET : 0);
}
function liquidHeight(level) {
    return level >= 8 ? SOURCE_HEIGHT : (8 - level) / 9;
}
function averageCorner(center, x, z, diagonal) {
    if (x === 1 || z === 1 || ((x > 0 || z > 0) && diagonal === 1))
        return 1;
    let sum = 0, weight = 0;
    for (const h of [center, x, z, (x > 0 || z > 0) ? diagonal : exports.BLOCKED]) {
        if (h < 0)
            continue;
        const w = h >= 0.8 ? 10 : 1;
        sum += h * w;
        weight += w;
    }
    return sum / weight;
}
function liquidSurface(level, sample) {
    const own = liquidHeight(level);
    const center = sample(0, 1, 0) > exports.EMPTY ? 1 : own;
    const cell = (dx, dz) => {
        const state = sample(dx, 0, dz);
        if (state <= exports.EMPTY)
            return state;
        return sample(dx, 1, dz) > exports.EMPTY ? 1 : liquidHeight(state - 1);
    };
    const west = center === 1 ? 1 : cell(-1, 0);
    const east = center === 1 ? 1 : cell(1, 0);
    const north = center === 1 ? 1 : cell(0, -1);
    const south = center === 1 ? 1 : cell(0, 1);
    const corner = (x, z, sideX, sideZ) => center === 1 ? 1 : averageCorner(center, sideX, sideZ, cell(x, z));
    const heights = [corner(-1, -1, west, north), corner(-1, 1, west, south),
        corner(1, 1, east, south), corner(1, -1, east, north)];
    let flowX = 0, flowZ = 0;
    for (const [dx, dz] of cardinal) {
        const adjacent = sample(dx, 0, dz);
        let drop = 0;
        if (adjacent > exports.EMPTY)
            drop = own - liquidHeight(adjacent - 1);
        else if (adjacent === exports.EMPTY) {
            const below = sample(dx, -1, dz);
            if (below > exports.EMPTY)
                drop = own + SOURCE_HEIGHT - liquidHeight(below - 1);
        }
        flowX += dx * drop;
        flowZ += dz * drop;
    }
    const length = Math.hypot(flowX, flowZ);
    if (length < 1e-6)
        return { heights, flowUv: undefined };
    const x = flowX / length, z = flowZ / length;
    const flowUv = topCorners.flatMap(([dx, dz]) => [
        exports.FLOW_TOP_UV_BIAS + 0.5 + z * dx - x * dz,
        exports.FLOW_TOP_UV_BIAS + 0.5 + x * dx + z * dz,
    ]);
    return { heights, flowUv };
}
function liquidFrameAt(frames, tick) {
    const duration = frames.reduce((total, [, ticks]) => total + ticks, 0);
    let offset = tick % duration;
    for (const [tile, ticks] of frames) {
        if (offset < ticks)
            return { tile, remaining: ticks - offset };
        offset -= ticks;
    }
    return { tile: frames[0][0], remaining: 1 };
}
  },
  "./section-batch.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SectionBatch = void 0;
exports.sameRegion = sameRegion;
exports.boundsInFrustum = boundsInFrustum;
const liquid_js_1 = require("./liquid.js");
const terrain_js_1 = require("./terrain.js");
const regionSections = 4;
const regionSize = regionSections * terrain_js_1.SECTION_SIZE;
function sameRegion(a, b) {
    return a.every((value, axis) => Math.floor(value / regionSections) === Math.floor(b[axis] / regionSections));
}
function boundsInFrustum(camera, eye, [min, max]) {
    for (let axis = 0; axis < 3; axis++) {
        for (const sign of [-1, 1]) {
            const x = camera[3] + sign * camera[axis];
            const y = camera[7] + sign * camera[4 + axis];
            const z = camera[11] + sign * camera[8 + axis];
            const w = camera[15] + sign * camera[12 + axis];
            const distance = x * ((x >= 0 ? max[0] : min[0]) - eye[0])
                + y * ((y >= 0 ? max[1] : min[1]) - eye[1])
                + z * ((z >= 0 ? max[2] : min[2]) - eye[2]) + w;
            if (distance < -1e-5 * Math.hypot(x, y, z))
                return false;
        }
    }
    return true;
}
class SectionBatch {
    gl;
    sections = new Map();
    regions = new Map();
    constructor(gl) {
        this.gl = gl;
    }
    get size() { return this.sections.size; }
    keys() { return this.sections.keys(); }
    visibleLiquids(camera, eye) {
        let active = 0;
        for (const section of this.sections.values()) {
            if (section.liquids && boundsInFrustum(camera, eye, section.bounds))
                active |= section.liquids;
        }
        return active;
    }
    set(key, position, data) {
        if (!data?.byteLength) {
            this.delete(key);
            return;
        }
        if (data.byteLength % (terrain_js_1.VERTEX_STRIDE * 3) !== 0)
            throw new RangeError("Expected packed triangles");
        if (!position.every(Number.isSafeInteger))
            throw new RangeError("Expected integer section coordinates");
        const coordinates = position.map(value => Math.floor(value / regionSections));
        const regionKey = coordinates.join(",");
        const origin = coordinates.map(value => value * regionSize);
        const bytes = data.slice();
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let offset = 0; offset < bytes.length; offset += terrain_js_1.VERTEX_STRIDE) {
            for (let axis = 0; axis < 3; axis++) {
                const local = view.getInt16(offset + axis * 2, true);
                const rebased = local + (position[axis] * terrain_js_1.SECTION_SIZE - origin[axis]) * terrain_js_1.VERTEX_POSITION_SCALE;
                if (rebased < -32768 || rebased > 32767)
                    throw new RangeError("Packed position exceeds region range");
                view.setInt16(offset + axis * 2, rebased, true);
                const world = position[axis] * terrain_js_1.SECTION_SIZE + local / terrain_js_1.VERTEX_POSITION_SCALE;
                min[axis] = Math.min(min[axis], world);
                max[axis] = Math.max(max[axis], world);
            }
        }
        const previous = this.sections.get(key);
        if (previous?.region.key === regionKey)
            previous.region.sections.delete(previous);
        else
            this.delete(key);
        let region = this.regions.get(regionKey);
        if (!region) {
            region = { key: regionKey, origin, sections: new Set(), buffer: null, dirty: true };
            this.regions.set(regionKey, region);
        }
        let liquids = 0;
        for (let i = 13; i < bytes.length; i += terrain_js_1.VERTEX_STRIDE * 3) {
            const material = bytes[i];
            if (material >= liquid_js_1.FIRST_LIQUID_MATERIAL)
                liquids |= 1 << ((material - liquid_js_1.FIRST_LIQUID_MATERIAL) % liquid_js_1.LIQUID_SPRITES.length);
        }
        const section = {
            liquids, position: [...position], bytes, bounds: [min, max], first: 0, count: bytes.length / terrain_js_1.VERTEX_STRIDE, region,
        };
        region.sections.add(section);
        region.dirty = true;
        this.sections.set(key, section);
    }
    delete(key) {
        const section = this.sections.get(key);
        if (!section)
            return false;
        const region = section.region;
        region.sections.delete(section);
        if (region.sections.size === 0) {
            if (region.buffer)
                this.gl.deleteBuffer(region.buffer);
            this.regions.delete(region.key);
        }
        return this.sections.delete(key);
    }
    clear() {
        for (const region of this.regions.values())
            if (region.buffer)
                this.gl.deleteBuffer(region.buffer);
        this.regions.clear();
        this.sections.clear();
    }
    dispose() { this.clear(); }
    upload() {
        const gl = this.gl;
        let uploaded = 0;
        for (const region of this.regions.values()) {
            if (!region.dirty)
                continue;
            const length = [...region.sections].reduce((sum, section) => sum + section.bytes.length, 0);
            const bytes = new Uint8Array(length);
            let offset = 0;
            for (const section of region.sections) {
                section.first = offset / terrain_js_1.VERTEX_STRIDE;
                bytes.set(section.bytes, offset);
                offset += section.bytes.length;
            }
            if (!region.buffer)
                region.buffer = gl.createBuffer();
            if (!region.buffer)
                throw new Error("Could not allocate section batch buffer");
            gl.bindBuffer(gl.ARRAY_BUFFER, region.buffer);
            gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
            region.dirty = false;
            uploaded += length;
        }
        return uploaded;
    }
    draw(camera, eye, offset, backToFront = false) {
        const uploadBytes = this.upload();
        const visible = [];
        for (const region of this.regions.values()) {
            for (const section of region.sections) {
                if (boundsInFrustum(camera, eye, section.bounds))
                    visible.push(section);
            }
        }
        if (backToFront) {
            const distance = (section) => section.position.reduce((sum, value, axis) => sum + (value * terrain_js_1.SECTION_SIZE + terrain_js_1.SECTION_SIZE / 2 - eye[axis]) ** 2, 0);
            visible.sort((a, b) => distance(b) - distance(a));
        }
        const gl = this.gl;
        let bound = null;
        let draws = 0, vertices = 0;
        for (let index = 0; index < visible.length; index++) {
            const section = visible[index];
            const region = section.region;
            if (bound !== region) {
                gl.bindBuffer(gl.ARRAY_BUFFER, region.buffer);
                gl.uniform3f(offset, region.origin[0] - eye[0], region.origin[1] - eye[1], region.origin[2] - eye[2]);
                for (let attribute = 0; attribute <= 6; attribute++)
                    gl.enableVertexAttribArray(attribute);
                gl.vertexAttribPointer(0, 3, gl.SHORT, false, terrain_js_1.VERTEX_STRIDE, 0);
                gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, terrain_js_1.VERTEX_STRIDE, 6);
                gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, terrain_js_1.VERTEX_STRIDE, 9);
                gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, terrain_js_1.VERTEX_STRIDE, 11);
                gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, false, terrain_js_1.VERTEX_STRIDE, 13);
                gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, true, terrain_js_1.VERTEX_STRIDE, terrain_js_1.SHADE_OFFSET);
                gl.vertexAttribPointer(6, 1, gl.UNSIGNED_BYTE, false, terrain_js_1.VERTEX_STRIDE, terrain_js_1.MARK_OFFSET);
                bound = region;
            }
            let count = section.count;
            while (index + 1 < visible.length) {
                const next = visible[index + 1];
                if (next.region !== region || next.first !== section.first + count)
                    break;
                count += next.count;
                index++;
            }
            gl.drawArrays(gl.TRIANGLES, section.first, count);
            draws++;
            vertices += count;
        }
        return { sections: this.size, visible: visible.length, draws, vertices, uploadBytes };
    }
}
exports.SectionBatch = SectionBatch;
  },
  "./terrain.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Terrain = exports.CUBE_VERTICES = exports.MAX_MISSING_REPORTS = exports.FACE_SHADE = exports.MARK_OFFSET = exports.SHADE_OFFSET = exports.NO_TILE_BYTE = exports.VERTEX_UV_SCALE = exports.VERTEX_POSITION_SCALE = exports.VERTEX_STRIDE = exports.SECTION_VOLUME = exports.SECTION_SIZE = void 0;
exports.shadeDarkness = shadeDarkness;
exports.quadFace = quadFace;
exports.faceUv = faceUv;
exports.describeMissingTexture = describeMissingTexture;
exports.fillCube = fillCube;
exports.sectionKey = sectionKey;
exports.cellIndex = cellIndex;
const block_models_js_1 = require("./block-models.js");
const liquid_js_1 = require("./liquid.js");
exports.SECTION_SIZE = 16;
exports.SECTION_VOLUME = exports.SECTION_SIZE ** 3;
exports.VERTEX_STRIDE = 16;
exports.VERTEX_POSITION_SCALE = 64;
exports.VERTEX_UV_SCALE = 32;
exports.NO_TILE_BYTE = 255;
exports.SHADE_OFFSET = 14;
exports.MARK_OFFSET = 15;
// Brightness per face index (+x, -x, +y, -y, +z, -z), the vanilla directional values.
exports.FACE_SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8];
// Stored as darkness so a disabled vertex attribute (default 0) means unshaded.
function shadeDarkness(brightness) {
    return Math.round((1 - brightness) * 255);
}
function quadFace(corners) {
    const ux = corners[3] - corners[0], uy = corners[4] - corners[1], uz = corners[5] - corners[2];
    const vx = corners[6] - corners[0], vy = corners[7] - corners[1], vz = corners[8] - corners[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const axis = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
    if (Math.abs(n[axis]) < 1e-9)
        return undefined;
    return axis * 2 + (n[axis] > 0 ? 0 : 1);
}
const SECTION_MASK = exports.SECTION_SIZE - 1;
const faces = [
    { step: [1, 0, 0], corners: [1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1] },
    { step: [-1, 0, 0], corners: [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0] },
    { step: [0, 1, 0], corners: [0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0] },
    { step: [0, -1, 0], corners: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1] },
    { step: [0, 0, 1], corners: [0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1] },
    { step: [0, 0, -1], corners: [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0] },
];
const paneConnectionBits = [2, 8, 0, 0, 4, 1];
const triangles = [0, 3, 6, 0, 6, 9];
const quadOrder = [0, 1, 2, 0, 2, 3];
const flippedQuadOrder = [0, 1, 3, 1, 2, 3];
const cubeOrder = quadOrder;
const doubleSidedOrder = [...quadOrder, 0, 2, 1, 0, 3, 2];
function uprightPlane(x1, z1, x2, z2) {
    return [x1, 0, z1, x1, 1, z1, x2, 1, z2, x2, 0, z2];
}
const cross = [uprightPlane(0, 0, 1, 1), uprightPlane(1, 0, 0, 1)];
const crossUv = [0, 1, 0, 0, 1, 0, 1, 1];
const palette = [
    [154, 161, 192], [111, 187, 139], [111, 121, 155], [215, 149, 105],
    [97, 191, 199], [238, 203, 134], [187, 143, 191], [202, 103, 114],
];
function stateColor(state) {
    if (state < palette.length)
        return palette[state];
    const hash = Math.imul(state, 0x9e3779b1);
    return [96 + (hash & 127), 96 + ((hash >>> 8) & 127), 96 + ((hash >>> 16) & 127)];
}
function faceUv(face, x, y, z) {
    switch (face) {
        case 0: return [1 - z, 1 - y];
        case 1: return [z, 1 - y];
        case 2: return [x, z];
        case 3: return [x, 1 - z];
        case 4: return [x, 1 - y];
        default: return [1 - x, 1 - y];
    }
}
const CUTOUT_MODELS = new Set(["leaves", "cross", "crop", "glass", "fence", "pane", "bars", "lantern", "torch", "rail", "composter"]);
exports.MAX_MISSING_REPORTS = 256;
function describeMissingTexture({ state, name, reason, faces }) {
    const detail = reason === "no-atlas-entry" ? "is unresolved in the built atlas" : `has faces ${faces.join(",")} unresolved in the built atlas`;
    return `Missing block texture: ${name ? `${name} ` : ""}state ${state} ${detail}; drawing a flat color`;
}
const MAX_CACHED_MODELS = 1024;
function offset(position, [dx, dy, dz]) {
    return [position[0] + dx, position[1] + dy, position[2] + dz];
}
function fillCube(out, origin, eye, tileX, tileY, solidAt) {
    let n = 0;
    for (let f = 0; f < faces.length; f++) {
        const { corners, step } = faces[f];
        if (solidAt(origin[0] + step[0], origin[1] + step[1], origin[2] + step[2]))
            continue;
        for (const i of triangles) {
            const [baseU, v] = faceUv(f, corners[i], corners[i + 1], corners[i + 2]);
            const u = f < 2 ? 1 - baseU : baseU;
            out[n++] = origin[0] + corners[i] - eye[0];
            out[n++] = origin[1] + corners[i + 1] - eye[1];
            out[n++] = origin[2] + corners[i + 2] - eye[2];
            out[n++] = 0;
            out[n++] = 0;
            out[n++] = 0;
            out[n++] = u;
            out[n++] = v;
            out[n++] = tileX;
            out[n++] = tileY;
        }
    }
    return n / 10;
}
exports.CUBE_VERTICES = faces.length * triangles.length;
function sectionKey(position) {
    return position.join(",");
}
function cellIndex(x, y, z) {
    return x + exports.SECTION_SIZE * (z + exports.SECTION_SIZE * y);
}
function boundaryChanged(previous, next, [dx, dy, dz]) {
    for (let y = dy > 0 ? SECTION_MASK : 0; y <= (dy < 0 ? 0 : SECTION_MASK); y++) {
        for (let z = dz > 0 ? SECTION_MASK : 0; z <= (dz < 0 ? 0 : SECTION_MASK); z++) {
            for (let x = dx > 0 ? SECTION_MASK : 0; x <= (dx < 0 ? 0 : SECTION_MASK); x++) {
                const i = cellIndex(x, y, z);
                if (previous[i] !== next[i])
                    return true;
            }
        }
    }
    return false;
}
class Terrain {
    quadSource;
    reportMissing;
    sections = new Map();
    dirty = new Map();
    marks = new Map();
    air = new Set();
    quadCache = new Map();
    textures = null;
    reportedFor = null;
    reportedStates = new Uint8Array(65536);
    reportedUnknown = new Set();
    constructor(airStateIds, quadSource = block_models_js_1.modelQuads, reportMissing) {
        this.quadSource = quadSource;
        this.reportMissing = reportMissing;
        for (const id of airStateIds) {
            if (!Number.isInteger(id) || id < 0 || id > 65535)
                throw new RangeError("Invalid air state ID");
            this.air.add(id);
        }
    }
    replaceSection(position, states) {
        if (position.length !== 3 || position.some(value => !Number.isInteger(value) || value < -2147483648 || value > 2147483647)) {
            throw new RangeError("Expected signed 32-bit section coordinates");
        }
        if (states !== null && states.length !== exports.SECTION_VOLUME) {
            throw new RangeError(`Expected ${exports.SECTION_VOLUME} section states`);
        }
        const key = sectionKey(position);
        const previous = this.sections.get(key);
        if (previous && states?.every((state, i) => state === previous.states[i]))
            return false;
        const populated = states !== null && !states.every(id => this.air.has(id));
        if (!populated && !previous)
            return false;
        if (populated) {
            const storedPosition = previous?.position ?? [...position];
            this.sections.set(key, { position: storedPosition, states: states.slice() });
            this.dirty.set(key, storedPosition);
        }
        else {
            this.sections.delete(key);
            this.dirty.delete(key);
        }
        const markNeighbor = (step) => {
            const key = sectionKey(offset(position, step));
            const neighbor = this.sections.get(key);
            if (neighbor && (!previous || !populated || boundaryChanged(previous.states, states, step))) {
                this.dirty.set(key, neighbor.position);
            }
        };
        for (const face of faces)
            markNeighbor(face.step);
        for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++)
                for (let dx = -1; dx <= 1; dx++) {
                    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1)
                        markNeighbor([dx, dy, dz]);
                }
        return true;
    }
    setTextures(source) {
        if (this.textures === source)
            return;
        this.textures = source;
        if (source && source !== this.reportedFor) {
            this.reportedFor = source;
            this.reportedStates.fill(0);
            this.reportedUnknown.clear();
        }
        this.quadCache.clear();
        this.markAllDirty();
    }
    // Nonzero cells are meshed with that value in the vertex mark byte; null clears the section's marks.
    setMarks(position, marks) {
        const key = sectionKey(position);
        const previous = this.marks.get(key);
        if (marks === null ? !previous : previous && marks.every((mark, i) => mark === previous[i]))
            return;
        if (marks === null)
            this.marks.delete(key);
        else
            this.marks.set(key, marks.slice());
        const section = this.sections.get(key);
        if (section)
            this.dirty.set(key, section.position);
    }
    clear() {
        this.sections.clear();
        this.dirty.clear();
        this.marks.clear();
    }
    snapshot(position) {
        const sections = [];
        for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++)
                for (let dx = -1; dx <= 1; dx++) {
                    const section = this.sections.get(sectionKey(offset(position, [dx, dy, dz])));
                    if (section)
                        sections.push(section);
                }
        return { air: [...this.air], sections, marks: this.marks.get(sectionKey(position)) ?? null, textures: this.textures };
    }
    snapshotCurrent(position, snapshot) {
        const current = this.snapshot(position);
        if (current.textures !== snapshot.textures || current.marks !== snapshot.marks
            || current.sections.length !== snapshot.sections.length)
            return false;
        return current.sections.every((section, i) => {
            const old = snapshot.sections[i];
            if (section === old)
                return true;
            const [dx, dy, dz] = [0, 1, 2].map(axis => section.position[axis] - position[axis]);
            if (dx === 0 && dy === 0 && dz === 0)
                return false;
            if (section.position.some((value, axis) => value !== old.position[axis]))
                return false;
            return !boundaryChanged(old.states, section.states, [-dx, -dy, -dz]);
        });
    }
    markAllDirty() {
        for (const [key, { position }] of this.sections)
            this.dirty.set(key, position);
    }
    takeDirty() {
        const positions = [...this.dirty.values()];
        this.dirty.clear();
        return positions;
    }
    stateAt(x, y, z) {
        const section = this.sections.get(sectionKey([x >> 4, y >> 4, z >> 4]));
        return section?.states[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];
    }
    solidAt(x, y, z) {
        const state = this.stateAt(x, y, z);
        return state !== undefined && !this.air.has(state);
    }
    opaqueAt(x, y, z) {
        return this.isOpaque(this.stateAt(x, y, z));
    }
    isOpaque(state) {
        return state !== undefined && !this.air.has(state)
            && (this.textures?.modelFor?.(state) === undefined || this.textures?.opaqueFor?.(state) === true);
    }
    hides(model, adjacent, face, state, variant) {
        if (adjacent === undefined || this.air.has(adjacent))
            return false;
        const adjacentModel = this.textures?.modelFor?.(adjacent);
        if (this.isOpaque(adjacent))
            return true;
        if (adjacentModel !== model)
            return false;
        if (model !== "pane" && model !== "bars")
            return model === "glass" || model === "water" || model === "lava";
        if (state !== adjacent) {
            const name = this.textures?.nameFor?.(state);
            if (name === undefined || name !== this.textures?.nameFor?.(adjacent))
                return false;
        }
        if (face === 2 || face === 3)
            return true;
        const adjacentVariant = this.textures?.variantFor?.(adjacent) ?? 0;
        return Boolean((variant & paneConnectionBits[face]) && (adjacentVariant & paneConnectionBits[face ^ 1]));
    }
    quadsFor(model, variant) {
        if (!Number.isFinite(variant))
            return this.quadSource(model, 0);
        const key = `${model}:${variant}`;
        let quads = this.quadCache.get(key);
        if (!quads) {
            quads = this.quadSource(model, variant);
            if (this.quadCache.size >= MAX_CACHED_MODELS)
                this.quadCache.clear();
            this.quadCache.set(key, quads);
        }
        return quads;
    }
    noteMissing(state, face) {
        const { textures } = this;
        if (!textures || !this.reportMissing || textures.invisibleFor?.(state))
            return;
        const tiles = textures.tilesFor(state);
        const reason = tiles ? "face-without-tile" : "no-atlas-entry";
        const bit = reason === "no-atlas-entry" ? 1 : 2;
        if (Number.isInteger(state) && state >= 0 && state < 65536 && textures.registered?.(state) !== false) {
            if (this.reportedStates[state] & bit)
                return;
            this.reportedStates[state] |= bit;
        }
        else {
            const key = `${state}:${reason}`;
            if (this.reportedUnknown.has(key) || this.reportedUnknown.size > exports.MAX_MISSING_REPORTS)
                return;
            this.reportedUnknown.add(key);
            if (this.reportedUnknown.size > exports.MAX_MISSING_REPORTS) {
                console.warn(`Missing block textures: more than ${exports.MAX_MISSING_REPORTS} unregistered state IDs; further reports suppressed`);
                return;
            }
        }
        const faces = tiles ? tiles.flatMap((tile, f) => tile < 0 ? [f] : []) : [];
        this.reportMissing({ state, name: textures.nameFor?.(state), reason, faces: faces.length ? faces : [face] });
    }
    hasSection(key) {
        return this.sections.has(key);
    }
    statesAt(key) {
        return this.sections.get(key)?.states;
    }
    mesh(position, waterOnly = false) {
        const section = this.sections.get(sectionKey(position));
        if (!section)
            return null;
        const { states } = section;
        const marks = this.marks.get(sectionKey(position));
        let mark = 0;
        const neighbors = faces.map(face => this.sections.get(sectionKey(offset(position, face.step)))?.states);
        let bytes = new Uint8Array(1024 * exports.VERTEX_STRIDE);
        let view = new DataView(bytes.buffer);
        let length = 0;
        const columns = this.textures?.columns ?? 1;
        let current = -1;
        const adjacentAt = (x, y, z, f) => {
            const [dx, dy, dz] = faces[f].step;
            const nx = x + dx, ny = y + dy, nz = z + dz;
            const outside = nx < 0 || ny < 0 || nz < 0 || nx === exports.SECTION_SIZE || ny === exports.SECTION_SIZE || nz === exports.SECTION_SIZE;
            return outside
                ? neighbors[f]?.[cellIndex(nx & SECTION_MASK, ny & SECTION_MASK, nz & SECTION_MASK)]
                : states[cellIndex(nx, ny, nz)];
        };
        const nearbySections = new Map();
        const nearbyStateAt = (x, y, z) => {
            const dx = x >> 4, dy = y >> 4, dz = z >> 4;
            if ((dx | dy | dz) === 0)
                return states[cellIndex(x, y, z)];
            const key = dx + 3 * dy + 9 * dz;
            if (!nearbySections.has(key)) {
                nearbySections.set(key, this.sections.get(sectionKey(offset(position, [dx, dy, dz])))?.states);
            }
            return nearbySections.get(key)?.[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];
        };
        const ambientFor = (x, y, z, corners, face) => {
            const axis = face >> 1;
            const boundary = face % 2 === 0 ? 1 : 0;
            if (![0, 1, 2, 3].every(i => corners[i * 3 + axis] === boundary))
                return undefined;
            const a = (axis + 1) % 3, b = (axis + 2) % 3;
            const base = [x, y, z];
            base[axis] += faces[face].step[axis];
            const occludes = (da, db) => {
                const sample = [...base];
                sample[a] += da;
                sample[b] += db;
                return this.isOpaque(nearbyStateAt(sample[0], sample[1], sample[2]));
            };
            const levels = [];
            for (const db of [-1, 1])
                for (const da of [-1, 1]) {
                    const sideA = occludes(da, 0), sideB = occludes(0, db);
                    levels.push(sideA && sideB ? 0.4 : 1 - 0.2 * (Number(sideA) + Number(sideB) + Number(occludes(da, db))));
                }
            return [0, 1, 2, 3].map(i => {
                const u = Math.max(0, Math.min(1, corners[i * 3 + a]));
                const v = Math.max(0, Math.min(1, corners[i * 3 + b]));
                return (levels[0] * (1 - u) + levels[1] * u) * (1 - v) + (levels[2] * (1 - u) + levels[3] * u) * v;
            });
        };
        const emit = (x, y, z, corners, uv, order, color, tile, material, face, shadeFace, ambient = true) => {
            if (length + order.length * exports.VERTEX_STRIDE > bytes.length) {
                const larger = new Uint8Array(bytes.length * 2);
                larger.set(bytes);
                bytes = larger;
                view = new DataView(bytes.buffer);
            }
            if (tile < 0)
                this.noteMissing(current, face);
            const tileX = tile < 0 ? exports.NO_TILE_BYTE : tile % columns;
            const tileY = tile < 0 ? exports.NO_TILE_BYTE : Math.floor(tile / columns);
            const directional = shadeFace === null ? 1 : exports.FACE_SHADE[shadeFace];
            const ao = ambient && shadeFace !== null ? ambientFor(x, y, z, corners, shadeFace) : undefined;
            if (ao && order === quadOrder && ao[0] + ao[2] > ao[1] + ao[3])
                order = flippedQuadOrder;
            for (const index of order) {
                const cx = corners[index * 3], cy = corners[index * 3 + 1], cz = corners[index * 3 + 2];
                view.setInt16(length, Math.round((x + cx) * exports.VERTEX_POSITION_SCALE), true);
                view.setInt16(length + 2, Math.round((y + cy) * exports.VERTEX_POSITION_SCALE), true);
                view.setInt16(length + 4, Math.round((z + cz) * exports.VERTEX_POSITION_SCALE), true);
                bytes[length + 6] = color[0];
                bytes[length + 7] = color[1];
                bytes[length + 8] = color[2];
                const [u, v] = uv ? [uv[index * 2], uv[index * 2 + 1]] : faceUv(face, cx, cy, cz);
                bytes[length + 9] = Math.round(u * exports.VERTEX_UV_SCALE);
                bytes[length + 10] = Math.round(v * exports.VERTEX_UV_SCALE);
                bytes[length + 11] = tileX;
                bytes[length + 12] = tileY;
                bytes[length + 13] = material;
                bytes[length + exports.SHADE_OFFSET] = shadeDarkness(directional * (ao?.[index] ?? 1));
                bytes[length + exports.MARK_OFFSET] = mark;
                length += exports.VERTEX_STRIDE;
            }
        };
        for (let y = 0; y < exports.SECTION_SIZE; y++) {
            for (let z = 0; z < exports.SECTION_SIZE; z++) {
                for (let x = 0; x < exports.SECTION_SIZE; x++) {
                    const state = states[cellIndex(x, y, z)];
                    if (this.air.has(state))
                        continue;
                    current = state;
                    mark = marks?.[cellIndex(x, y, z)] ?? 0;
                    const model = this.textures?.modelFor?.(state);
                    if ((model === "water") !== waterOnly)
                        continue;
                    const tiles = this.textures?.tilesFor(state);
                    const variant = this.textures?.variantFor?.(state) ?? 0;
                    const mesh = model === "mesh" ? this.textures?.meshes?.[variant] : undefined;
                    const material = Number(mesh?.cutout || (model !== undefined && CUTOUT_MODELS.has(model)));
                    if (model === "water" || model === "lava") {
                        const coveredTop = this.isOpaque(adjacentAt(x, y, z, 2));
                        const visible = faces.map((_, f) => !this.hides(model, adjacentAt(x, y, z, f), f, state, variant));
                        if (!coveredTop && !visible.some(Boolean))
                            continue;
                        const { heights, flowUv } = (0, liquid_js_1.liquidSurface)(variant, (dx, dy, dz) => {
                            const nearby = nearbyStateAt(x + dx, y + dy, z + dz);
                            if (nearby === undefined || this.air.has(nearby))
                                return liquid_js_1.EMPTY;
                            return this.textures?.modelFor?.(nearby) === model ? (this.textures.variantFor?.(nearby) ?? 0) + 1 : liquid_js_1.BLOCKED;
                        });
                        if (coveredTop && heights.some(height => height < 1))
                            visible[2] = true;
                        const color = stateColor(state);
                        for (let f = 0; f < faces.length; f++) {
                            if (!visible[f])
                                continue;
                            const rotated = f === 2 && flowUv !== undefined;
                            const flowing = rotated || (f !== 2 && f !== 3);
                            const corners = faces[f].corners.map((value, i, coords) => {
                                if (i % 3 !== 1 || value === 0)
                                    return value;
                                const cx = coords[i - 1], cz = coords[i + 1];
                                return heights[cx === 0 ? cz : 3 - cz];
                            });
                            const tile = tiles?.[rotated ? 0 : f] ?? -1;
                            emit(x, y, z, corners, rotated ? flowUv : undefined, quadOrder, color, tile, (0, liquid_js_1.liquidMaterial)(model, flowing, rotated), f, f, false);
                        }
                        continue;
                    }
                    if (model === "cross") {
                        const color = stateColor(state);
                        for (const corners of cross) {
                            emit(x, y, z, corners, crossUv, doubleSidedOrder, color, tiles?.[0] ?? -1, material, 0, null);
                        }
                        continue;
                    }
                    if (model !== undefined && model !== "leaves" && model !== "glass" && (model !== "mesh" || mesh)) {
                        const color = stateColor(state);
                        for (const quad of mesh?.quads ?? this.quadsFor(model, variant)) {
                            const { boundary } = quad;
                            if (boundary !== undefined && this.hides(model, adjacentAt(x, y, z, boundary), boundary, state, variant))
                                continue;
                            emit(x, y, z, quad.corners, quad.uv, quad.doubleSided ? doubleSidedOrder : quadOrder, color, tiles?.[quad.face] ?? -1, material, quad.face, quad.doubleSided ? null : quadFace(quad.corners) ?? null);
                        }
                        continue;
                    }
                    let color;
                    for (let f = 0; f < faces.length; f++) {
                        if (this.hides(model, adjacentAt(x, y, z, f), f, state, variant))
                            continue;
                        color ??= stateColor(state);
                        emit(x, y, z, faces[f].corners, undefined, cubeOrder, color, tiles?.[f] ?? -1, material, f, f);
                    }
                }
            }
        }
        return length ? bytes.subarray(0, length) : null;
    }
}
exports.Terrain = Terrain;
  },
  "./control.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ControlMachine = void 0;
class ControlMachine {
    env;
    mode = "view";
    grant = null;
    intervened = false;
    awaitingLock = false;
    resumed = false;
    locked = false;
    returnTo = null;
    pausedFrom = "keyboard";
    recapturable = false;
    clickCapture = false;
    constructor(env) {
        this.env = env;
    }
    get ui() {
        return this.mode === "play" ? "play" : this.mode === "inventory" ? "inventory" : "menu";
    }
    get captureOnClick() {
        return this.mode === "play" && this.recapturable && !this.locked;
    }
    get label() {
        return this.resumed ? "Resume play" : "Intervene";
    }
    set(mode) {
        if (mode === this.mode)
            return;
        const previous = this.mode;
        if (mode === "inventory") {
            if (previous === "play")
                this.returnTo = this.locked ? "locked" : "keyboard";
            else
                this.returnTo = null;
        }
        if (mode !== "play")
            this.recapturable = false;
        this.mode = mode;
        this.env.changed(mode, previous);
    }
    release(mode) {
        if (mode === "pause" && this.mode === "play")
            this.pausedFrom = this.locked ? "locked" : "keyboard";
        this.awaitingLock = false;
        this.set(mode);
        this.locked = false;
        this.env.exitLock();
    }
    closeInventory() {
        const back = this.returnTo;
        this.returnTo = null;
        if (this.grant === null || this.mode !== "inventory")
            return;
        if (!back) {
            this.release("idle");
            return;
        }
        this.resumePlay(back);
    }
    resumePlay(back) {
        this.awaitingLock = back === "locked";
        this.resumed = true;
        this.set("play");
        if (back === "locked") {
            this.recapturable = true;
            this.env.requestLock();
        }
    }
    setGrant(grant) {
        if (grant === this.grant)
            return;
        this.grant = grant;
        this.returnTo = null;
        this.resumed = false;
        this.intervened = false;
        if (grant === null)
            this.release("view");
        else
            this.release("idle");
    }
    capture() {
        if (this.grant === null || this.mode === "view")
            return;
        if (this.mode === "play" && (this.locked || !this.recapturable))
            return;
        this.clickCapture = this.mode === "play";
        this.awaitingLock = true;
        this.env.requestLock();
    }
    lockChanged(locked) {
        if (this.grant === null) {
            if (locked)
                this.env.exitLock();
            return;
        }
        if (locked) {
            if (!this.awaitingLock && this.mode !== "play") {
                this.env.exitLock();
                return;
            }
            this.awaitingLock = false;
            this.clickCapture = false;
            this.locked = true;
            this.recapturable = false;
            if (this.mode === "play")
                return;
            this.resumed = true;
            this.set("play");
        }
        else {
            const was = this.locked;
            this.locked = false;
            if (was && this.mode === "play") {
                this.pausedFrom = "locked";
                this.set("pause");
            }
        }
    }
    markIntervened() {
        if (this.intervened)
            return false;
        this.intervened = true;
        return true;
    }
    playUnlocked() {
        if (this.grant === null || (this.mode !== "idle" && this.mode !== "pause"))
            return;
        this.awaitingLock = false;
        this.resumed = true;
        this.set("play");
    }
    lockDenied() {
        this.awaitingLock = false;
        if (this.clickCapture)
            this.recapturable = false;
        this.clickCapture = false;
    }
    key(code) {
        if (this.grant === null)
            return false;
        if (code === "Escape") {
            if (this.mode === "play")
                this.release("pause");
            else if (this.mode === "inventory")
                this.closeInventory();
            else if (this.mode === "pause")
                this.resumePlay(this.pausedFrom);
            return true;
        }
        if (code === "KeyE") {
            if (this.mode === "play" || this.mode === "pause")
                this.release("inventory");
            else if (this.mode === "inventory")
                this.closeInventory();
            else
                return false;
            return true;
        }
        return false;
    }
    follow(host) {
        if (this.grant === null)
            return;
        if (host === "inventory") {
            if (this.mode !== "inventory")
                this.release("inventory");
        }
        else if (this.mode === "inventory") {
            const back = this.returnTo;
            this.returnTo = null;
            if (back)
                this.resumePlay(back);
            else
                this.release("idle");
        }
        else if (host !== "play" && this.mode === "play") {
            this.release("pause");
        }
    }
    suspendLock() {
        if (this.grant === null || this.mode !== "play")
            return false;
        const was = this.locked;
        this.locked = false;
        this.awaitingLock = false;
        this.recapturable = was;
        if (was)
            this.env.exitLock();
        return was;
    }
    resumeLock() {
        if (this.grant === null || this.mode !== "play" || this.locked)
            return;
        this.awaitingLock = true;
        this.recapturable = true;
        this.env.requestLock();
    }
    focusLost() {
        this.awaitingLock = false;
        this.clickCapture = false;
        if (this.mode === "play")
            this.release("pause");
    }
}
exports.ControlMachine = ControlMachine;
  },
  "./input.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InputState = exports.HotbarWheel = exports.HotbarIntent = exports.HOTBAR_MAX_CLAIMS = exports.HOTBAR_SETTLE_MS = exports.MAX_FRAME_PITCH = exports.MAX_FRAME_YAW = exports.TOUCH_DEGREES_PER_PIXEL = exports.MOUSE_DEGREES_PER_PIXEL = exports.KEY = void 0;
exports.wheelHotbar = wheelHotbar;
const feed_js_1 = require("./feed.js");
exports.KEY = { forward: 1, back: 2, left: 4, right: 8, sneak: 16, jump: 32, attack: 64, use: 128, sprint: 256 };
exports.MOUSE_DEGREES_PER_PIXEL = 0.15;
exports.TOUCH_DEGREES_PER_PIXEL = 0.25;
exports.MAX_FRAME_YAW = 180;
exports.MAX_FRAME_PITCH = 45;
const MAX_EVENT_PIXELS = 400;
const YAW_RATE = 193;
const PITCH_RATE = 151;
const PRECISE_RATE = 40;
const movement = {
    KeyW: exports.KEY.forward, KeyS: exports.KEY.back, KeyA: exports.KEY.left, KeyD: exports.KEY.right, Space: exports.KEY.jump,
    ShiftLeft: exports.KEY.sneak, ShiftRight: exports.KEY.sneak, ControlLeft: exports.KEY.sprint, KeyR: exports.KEY.sprint, KeyQ: exports.KEY.sprint, KeyU: exports.KEY.attack, KeyI: exports.KEY.use,
};
const turning = new Set(["KeyH", "KeyL", "KeyJ", "KeyK"]);
function clamp(value, limit) {
    return Math.max(-limit, Math.min(limit, value));
}
const WHEEL_PIXELS_PER_STEP = 100;
const WHEEL_IDLE_MS = 1500;
const HOTBAR_SLOTS = 9;
exports.HOTBAR_SETTLE_MS = 1000;
exports.HOTBAR_MAX_CLAIMS = Math.ceil(exports.HOTBAR_SETTLE_MS / feed_js_1.VISIBLE_INTERVAL_MS) + 1;
function validSlot(slot) {
    return Number.isInteger(slot) && slot >= 0 && slot < HOTBAR_SLOTS;
}
function wrapSlot(slot) {
    return ((slot % HOTBAR_SLOTS) + HOTBAR_SLOTS) % HOTBAR_SLOTS;
}
class HotbarIntent {
    hud = null;
    claims = [];
    clear() {
        this.claims = [];
    }
    resolve(slot, steps, now) {
        if (steps === 0)
            return slot;
        this.expire(now);
        const base = slot ?? this.claims.at(-1)?.slot ?? this.hud;
        if (base === null)
            return null;
        const to = wrapSlot(base + steps);
        return slot === null && to === base ? null : to;
    }
    sent(seq, slot) {
        if (!validSlot(slot))
            return;
        this.claims.push({ seq, slot, ackedAt: null });
        if (this.claims.length > exports.HOTBAR_MAX_CLAIMS)
            this.claims.shift();
    }
    acked(ack, now) {
        for (const claim of this.claims)
            if (claim.ackedAt === null && claim.seq <= ack)
                claim.ackedAt = now;
        this.expire(now);
    }
    refused(ack) {
        this.claims = this.claims.filter(claim => claim.seq <= ack);
    }
    observe(selected, now) {
        if (selected === this.hud)
            return;
        this.hud = selected;
        this.expire(now);
        const echo = selected === null ? -1 : this.claims.findIndex(claim => claim.slot === selected);
        this.claims = echo < 0 ? [] : this.claims.slice(echo + 1);
    }
    expire(now) {
        this.claims = this.claims.filter(claim => claim.ackedAt === null || now < claim.ackedAt + exports.HOTBAR_SETTLE_MS);
    }
}
exports.HotbarIntent = HotbarIntent;
class HotbarWheel {
    remainder = 0;
    lastAt = -Infinity;
    reset() {
        this.remainder = 0;
        this.lastAt = -Infinity;
    }
    steps(deltaY, deltaMode, now) {
        if (!Number.isFinite(deltaY) || deltaY === 0)
            return 0;
        let steps;
        if (deltaMode !== 0 || Math.abs(deltaY) >= WHEEL_PIXELS_PER_STEP) {
            this.remainder = 0;
            steps = Math.sign(deltaY);
        }
        else {
            if (now - this.lastAt > WHEEL_IDLE_MS || this.remainder * deltaY < 0)
                this.remainder = 0;
            this.remainder += deltaY;
            steps = Math.trunc(this.remainder / WHEEL_PIXELS_PER_STEP);
            this.remainder -= steps * WHEEL_PIXELS_PER_STEP;
        }
        this.lastAt = now;
        return steps || 0;
    }
}
exports.HotbarWheel = HotbarWheel;
function wheelHotbar(event, env) {
    if (!env.captured)
        return;
    event.preventDefault();
    if (event.ctrlKey || !env.ready)
        return;
    const deltaMode = event.deltaMode;
    const steps = env.wheel.steps(event.deltaY, deltaMode, env.now);
    if (steps)
        env.step(steps);
}
class InputState {
    down = new Set();
    buttons = new Set();
    touch = 0;
    ui = "play";
    edges = new Map();
    dyaw = 0;
    dpitch = 0;
    snap = 0;
    slot = null;
    steps = 0;
    iceToggle = false;
    last = 0;
    mask() {
        let mask = 0;
        for (const code of this.down)
            mask |= movement[code] ?? 0;
        if (this.buttons.has(0))
            mask |= exports.KEY.attack;
        if (this.buttons.has(2))
            mask |= exports.KEY.use;
        mask |= this.touch;
        if (!(mask & exports.KEY.forward))
            mask &= ~exports.KEY.sprint;
        return mask;
    }
    advance(now) {
        const dt = Math.max(0, Math.min(250, now - this.last)) / 1000;
        this.last = now;
        if (dt === 0 || this.ui !== "play")
            return;
        const shift = this.down.has("ShiftLeft");
        const precise = this.down.has("KeyC");
        const yaw = precise ? PRECISE_RATE : YAW_RATE;
        const pitch = precise ? PRECISE_RATE : PITCH_RATE;
        if (!shift) {
            this.dyaw += ((this.down.has("KeyL") ? 1 : 0) - (this.down.has("KeyH") ? 1 : 0)) * yaw * dt;
        }
        this.dpitch += ((this.down.has("KeyJ") ? 1 : 0) - (this.down.has("KeyK") ? 1 : 0)) * pitch * dt;
    }
    pressing(before, after) {
        for (const action of [exports.KEY.jump, exports.KEY.attack, exports.KEY.use]) {
            if (!(before & action) && after & action)
                this.edges.set(action, (this.edges.get(action) ?? 0) + 1);
        }
    }
    setUi(ui, now) {
        this.advance(now);
        if (ui === this.ui)
            return;
        this.ui = ui;
        this.clear(now);
    }
    clear(now) {
        this.advance(now);
        this.down.clear();
        this.buttons.clear();
        this.touch = 0;
        this.edges.clear();
        this.dyaw = this.dpitch = 0;
        this.snap = 0;
        this.slot = null;
        this.steps = 0;
        this.iceToggle = false;
    }
    requeueIce() {
        if (this.ui === "play")
            this.iceToggle = true;
    }
    requeueSlot(slot, steps) {
        if (this.ui !== "play" || this.slot !== null || this.steps !== 0)
            return;
        this.slot = slot;
        this.steps = steps;
    }
    wheel(steps) {
        if (this.ui === "play")
            this.steps += steps;
    }
    keyDown(code, now, repeat = false) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        if (repeat || this.down.has(code))
            return;
        if (code === "Backspace") {
            this.iceToggle = !this.iceToggle;
            return;
        }
        const before = this.mask();
        if (turning.has(code) || code === "KeyC") {
            this.down.add(code);
            if ((code === "KeyH" || code === "KeyL") && this.down.has("ShiftLeft"))
                this.snap = code === "KeyH" ? -1 : 1;
            return;
        }
        const digit = /^Digit([1-9])$/.exec(code);
        if (digit) {
            this.slot = Number(digit[1]) - 1;
            this.steps = 0;
            return;
        }
        if (!(code in movement))
            return;
        this.down.add(code);
        this.pressing(before, this.mask());
    }
    keyUp(code, now) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        this.down.delete(code);
    }
    mouseDown(button, now) {
        if (this.ui !== "play" || (button !== 0 && button !== 2))
            return;
        this.advance(now);
        const before = this.mask();
        this.buttons.add(button);
        this.pressing(before, this.mask());
    }
    mouseUp(button, now) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        this.buttons.delete(button);
    }
    touchKeys(bits, now) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        const before = this.mask();
        this.touch = bits;
        this.pressing(before, this.mask());
    }
    touchAbort(bits) {
        for (const action of [exports.KEY.jump, exports.KEY.attack, exports.KEY.use])
            if (bits & action)
                this.edges.delete(action);
    }
    touchLook(dx, dy, now) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        if (!Number.isFinite(dx) || !Number.isFinite(dy))
            return;
        this.dyaw += clamp(dx, MAX_EVENT_PIXELS) * exports.TOUCH_DEGREES_PER_PIXEL;
        this.dpitch += clamp(dy, MAX_EVENT_PIXELS) * exports.TOUCH_DEGREES_PER_PIXEL;
    }
    mouseMove(dx, dy, now) {
        if (this.ui !== "play")
            return;
        this.advance(now);
        if (!Number.isFinite(dx) || !Number.isFinite(dy))
            return;
        this.dyaw += clamp(dx, MAX_EVENT_PIXELS) * exports.MOUSE_DEGREES_PER_PIXEL;
        this.dpitch += clamp(dy, MAX_EVENT_PIXELS) * exports.MOUSE_DEGREES_PER_PIXEL;
    }
    frame(now) {
        this.advance(now);
        const play = this.ui === "play";
        const mask = this.mask();
        let taps = 0;
        if (play) {
            const short = (action) => Math.max(0, (this.edges.get(action) ?? 0) - (mask & action ? 1 : 0)) > 0;
            if (short(exports.KEY.jump))
                taps |= 1;
            if (short(exports.KEY.attack))
                taps |= 2;
            if (short(exports.KEY.use))
                taps |= 4;
        }
        const frame = {
            keys: play ? mask : 0,
            taps,
            dyaw: clamp(this.dyaw, exports.MAX_FRAME_YAW),
            dpitch: clamp(this.dpitch, exports.MAX_FRAME_PITCH),
            snap: this.snap,
            slot: this.slot,
            steps: play ? this.steps : 0,
            iceToggle: play && this.iceToggle,
            ui: this.ui,
        };
        this.edges.clear();
        this.dyaw = this.dpitch = 0;
        this.snap = 0;
        this.slot = null;
        this.steps = 0;
        this.iceToggle = false;
        return frame;
    }
}
exports.InputState = InputState;
  },
  "./inventory.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CELL = void 0;
exports.geometry = geometry;
exports.layout = layout;
exports.buildClick = buildClick;
exports.canHandBack = canHandBack;
exports.CELL = 18;
const range = (from, count) => Array.from({ length: count }, (_, i) => from + i);
const group = (label, area, slots, columns, x, y) => ({ label, area, slots, columns, x: x - 1, y: y - 1 });
const decor = (kind, x, y, w, h) => ({ kind, x, y, w, h });
function lower(top, y, x = 8) {
    return [group("Inventory", "inventory", range(top, 27), 9, x, y), group("Hotbar", "hotbar", range(top + 27, 9), 9, x, y + 58)];
}
function frame(art, width, height, top, lowerStart, y, extra = []) {
    return { art, width, height, groups: [...top, ...lower(lowerStart, y)], decor: extra };
}
function geometry(inv) {
    const count = inv.slots.length;
    switch (inv.layout) {
        case "player":
            if (count !== 46)
                return null;
            return {
                art: "inventory", width: 176, height: 166, decor: [decor("preview", 26, 8, 50, 75), decor("arrow", 134, 29, 16, 13)],
                groups: [
                    group("Crafting", "crafting", range(1, 4), 2, 98, 18),
                    group("Result", "result", [0], 1, 154, 28),
                    group("Armor", "armor", range(5, 4), 1, 8, 8),
                    group("Offhand", "offhand", [45], 1, 77, 62),
                    ...lower(9, 84),
                ],
            };
        case "crafting":
            if (count !== 46)
                return null;
            return frame("crafting_table", 176, 166, [group("Crafting", "crafting", range(1, 9), 3, 30, 17), group("Result", "result", [0], 1, 124, 35)], 10, 84, [decor("arrow", 90, 35, 22, 15)]);
        case "furnace":
            if (count !== 39)
                return null;
            return frame("furnace", 176, 166, [group("Input", "input", [0], 1, 56, 17), group("Fuel", "fuel", [1], 1, 56, 53), group("Output", "output", [2], 1, 116, 35)], 3, 84, [decor("flame", 56, 36, 14, 14), decor("arrow", 79, 34, 24, 17)]);
        case "hopper":
            if (count !== 41)
                return null;
            return frame("hopper", 176, 133, [group("Hopper", "container", range(0, 5), 5, 44, 20)], 5, 51);
        case "brewing":
            if (count !== 41)
                return null;
            return frame("brewing_stand", 176, 166, [
                group("Fuel", "fuel", [4], 1, 17, 17),
                group("Ingredient", "ingredient", [3], 1, 79, 17),
                group("Bottle 1", "bottle-1", [0], 1, 56, 51),
                group("Bottle 2", "bottle-2", [1], 1, 79, 58),
                group("Bottle 3", "bottle-3", [2], 1, 102, 51),
            ], 5, 84, [decor("fuel", 60, 44, 18, 4), decor("bubbles", 63, 14, 12, 29), decor("arrow", 97, 16, 9, 28)]);
        case "anvil":
            if (count !== 39)
                return null;
            return frame("anvil", 176, 166, [group("Left", "left", [0], 1, 27, 47), group("Right", "right", [1], 1, 76, 47), group("Result", "result", [2], 1, 134, 47)], 3, 84, [decor("name", 59, 20, 110, 16), decor("arrow", 99, 47, 22, 15)]);
        case "enchantment":
            if (count !== 38)
                return null;
            return frame("enchanting_table", 176, 166, [group("Item", "item", [0], 1, 15, 47), group("Lapis", "lapis", [1], 1, 35, 47)], 2, 84, [decor("offers", 60, 14, 108, 57)]);
        case "merchant":
            if (count !== 39)
                return null;
            return {
                art: "villager", width: 276, height: 166, decor: [decor("trades", 5, 17, 88, 140), decor("arrow", 186, 36, 22, 15)],
                groups: [group("Payment 1", "payment-1", [0], 1, 136, 37), group("Payment 2", "payment-2", [1], 1, 162, 37), group("Result", "result", [2], 1, 220, 37), ...lower(3, 84, 108)],
            };
        case "chest": {
            const top = count - 36;
            if (top < 9 || top > 54 || top % 9 !== 0)
                return null;
            const rows = top / 9;
            return frame(`chest_${rows}`, 176, 114 + 18 * rows, [group("Chest", "container", range(0, top), 9, 8, 18)], top, 18 * rows + 30);
        }
        default:
            return null;
    }
}
function layout(inv) {
    return geometry(inv)?.groups ?? null;
}
function buildClick(inv, op, slot, button) {
    if (inv.pending || inv.ready === false || !layout(inv) || !Number.isInteger(slot) || slot < 0 || slot >= inv.slots.length || slot > 127)
        return null;
    const base = { menu: inv.menu, revision: inv.revision, slot };
    switch (op) {
        case "pickup": return { ...base, op: 0, button: 0 };
        case "split": return { ...base, op: 0, button: 1 };
        case "quick": return { ...base, op: 1, button: button === 1 ? 1 : 0 };
        case "swap": return button >= 0 && button <= 8 ? { ...base, op: 2, button } : null;
    }
}
function canHandBack(canReturn, inv, clickPending) {
    return canReturn && !clickPending && (!inv || (inv.cursor === null && !inv.pending));
}
  },
  "./entity-geometry.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPPORTED_KINDS = void 0;
exports.modelParts = modelParts;
exports.poseRotations = poseRotations;
exports.modelGeometry = modelGeometry;
exports.modelTransform = modelTransform;
exports.shade = shade;
exports.emitModel = emitModel;
exports.SUPPORTED_KINDS = ["item", "cow", "sheep", "pig", "chicken", "villager", "player"];
const HALF_PI = Math.PI / 2;
const RAD = Math.PI / 180;
const quadruped = (head, body, legs, legBox) => [
    head,
    body,
    ...["right_hind", "left_hind", "right_front", "left_front"].map((name, i) => ({
        name: `${name}_leg`, pivot: [legs[i][0], legs[i][1], legs[i][2]], boxes: [legBox],
    })),
];
const leg4 = { u: 0, v: 16, x: -2, y: 0, z: -2, w: 4, h: 12, d: 4 };
const MODELS = {
    cow: quadruped({
        name: "head", pivot: [0, 4, -8], boxes: [
            { u: 0, v: 0, x: -4, y: -4, z: -6, w: 8, h: 8, d: 6 },
            { u: 22, v: 0, x: -5, y: -5, z: -5, w: 1, h: 3, d: 1 },
            { u: 22, v: 0, x: 4, y: -5, z: -5, w: 1, h: 3, d: 1 },
        ],
    }, {
        name: "body", pivot: [0, 5, 2], rot: [HALF_PI, 0, 0], boxes: [
            { u: 18, v: 4, x: -6, y: -10, z: -7, w: 12, h: 18, d: 10 },
            { u: 52, v: 0, x: -2, y: 2, z: -8, w: 4, h: 6, d: 1 },
        ],
    }, [[-4, 12, 7], [4, 12, 7], [-4, 12, -6], [4, 12, -6]], leg4),
    pig: quadruped({
        name: "head", pivot: [0, 12, -6], boxes: [
            { u: 0, v: 0, x: -4, y: -4, z: -8, w: 8, h: 8, d: 8 },
            { u: 16, v: 16, x: -2, y: 0, z: -9, w: 4, h: 3, d: 1 },
        ],
    }, { name: "body", pivot: [0, 11, 2], rot: [HALF_PI, 0, 0], boxes: [{ u: 28, v: 8, x: -5, y: -10, z: -7, w: 10, h: 16, d: 8 }] }, [[-3, 18, 7], [3, 18, 7], [-3, 18, -5], [3, 18, -5]], { ...leg4, h: 6 }),
    sheep: (() => {
        const parts = quadruped({ name: "head", pivot: [0, 6, -8], boxes: [{ u: 0, v: 0, x: -3, y: -4, z: -6, w: 6, h: 6, d: 8 }] }, { name: "body", pivot: [0, 5, 2], rot: [HALF_PI, 0, 0], boxes: [{ u: 28, v: 8, x: -4, y: -10, z: -7, w: 8, h: 16, d: 6 }] }, [[-3, 12, 7], [3, 12, 7], [-3, 12, -5], [3, 12, -5]], leg4);
        const wool = {
            head: { u: 0, v: 0, x: -3, y: -4, z: -4, w: 6, h: 6, d: 6, inflate: 0.6, tex: "wool" },
            body: { u: 28, v: 8, x: -4, y: -10, z: -7, w: 8, h: 16, d: 6, inflate: 1.75, tex: "wool" },
        };
        return parts.map(part => ({
            ...part,
            boxes: [...part.boxes, wool[part.name] ?? { u: 0, v: 16, x: -2, y: 0, z: -2, w: 4, h: 6, d: 4, inflate: 0.5, tex: "wool" }],
        }));
    })(),
    chicken: [
        {
            name: "head", pivot: [0, 15, -4], boxes: [
                { u: 0, v: 0, x: -2, y: -6, z: -2, w: 4, h: 6, d: 3 },
                { u: 14, v: 0, x: -2, y: -4, z: -4, w: 4, h: 2, d: 2 },
                { u: 14, v: 4, x: -1, y: -2, z: -3, w: 2, h: 2, d: 2 },
            ],
        },
        { name: "body", pivot: [0, 16, 0], rot: [HALF_PI, 0, 0], boxes: [{ u: 0, v: 9, x: -3, y: -4, z: -3, w: 6, h: 8, d: 6 }] },
        { name: "right_leg", pivot: [-2, 19, 1], boxes: [{ u: 26, v: 0, x: -1, y: 0, z: -3, w: 3, h: 5, d: 3 }] },
        { name: "left_leg", pivot: [1, 19, 1], boxes: [{ u: 26, v: 0, x: -1, y: 0, z: -3, w: 3, h: 5, d: 3 }] },
        { name: "right_wing", pivot: [-4, 13, 0], boxes: [{ u: 24, v: 13, x: 0, y: 0, z: -3, w: 1, h: 4, d: 6 }] },
        { name: "left_wing", pivot: [4, 13, 0], boxes: [{ u: 24, v: 13, x: -1, y: 0, z: -3, w: 1, h: 4, d: 6 }] },
    ],
    villager: [
        {
            name: "head", pivot: [0, 0, 0], boxes: [
                { u: 0, v: 0, x: -4, y: -10, z: -4, w: 8, h: 10, d: 8 },
                { u: 24, v: 0, x: -1, y: -3, z: -6, w: 2, h: 4, d: 2 },
            ],
        },
        {
            name: "body", pivot: [0, 0, 0], boxes: [
                { u: 16, v: 20, x: -4, y: 0, z: -3, w: 8, h: 12, d: 6 },
                { u: 0, v: 38, x: -4, y: 0, z: -3, w: 8, h: 20, d: 6, inflate: 0.5 },
            ],
        },
        {
            name: "arms", pivot: [0, 3, -1], rot: [-0.75, 0, 0], boxes: [
                { u: 44, v: 22, x: -8, y: -2, z: -2, w: 4, h: 8, d: 4 },
                { u: 44, v: 22, x: 4, y: -2, z: -2, w: 4, h: 8, d: 4 },
                { u: 40, v: 38, x: -4, y: 2, z: -2, w: 8, h: 4, d: 4 },
            ],
        },
        { name: "right_leg", pivot: [-2, 12, 0], boxes: [{ ...leg4, v: 22 }] },
        { name: "left_leg", pivot: [2, 12, 0], boxes: [{ ...leg4, v: 22 }] },
    ],
    player: [],
};
function playerParts(slim) {
    const arm = slim ? 3 : 4;
    const limb = (name, pivot, base, outer, x, w) => ({
        name, pivot, boxes: [
            { u: base[0], v: base[1], x, y: -2, z: -2, w, h: 12, d: 4 },
            { u: outer[0], v: outer[1], x, y: -2, z: -2, w, h: 12, d: 4, inflate: 0.25, outer: true },
        ],
    });
    const legBox = (name, pivot, base, outer) => ({
        name, pivot, boxes: [
            { u: base[0], v: base[1], x: -2, y: 0, z: -2, w: 4, h: 12, d: 4 },
            { u: outer[0], v: outer[1], x: -2, y: 0, z: -2, w: 4, h: 12, d: 4, inflate: 0.25, outer: true },
        ],
    });
    return [
        {
            name: "head", pivot: [0, 0, 0], boxes: [
                { u: 0, v: 0, x: -4, y: -8, z: -4, w: 8, h: 8, d: 8 },
                { u: 32, v: 0, x: -4, y: -8, z: -4, w: 8, h: 8, d: 8, inflate: 0.5, outer: true },
            ],
        },
        {
            name: "body", pivot: [0, 0, 0], boxes: [
                { u: 16, v: 16, x: -4, y: 0, z: -2, w: 8, h: 12, d: 4 },
                { u: 16, v: 32, x: -4, y: 0, z: -2, w: 8, h: 12, d: 4, inflate: 0.25, outer: true },
            ],
        },
        limb("right_arm", [-5, slim ? 2.5 : 2, 0], [40, 16], [40, 32], -3, arm),
        limb("left_arm", [5, slim ? 2.5 : 2, 0], [32, 48], [48, 48], -1, arm),
        legBox("right_leg", [-1.9, 12, 0], [0, 16], [0, 32]),
        legBox("left_leg", [1.9, 12, 0], [16, 48], [0, 48]),
    ];
}
function modelParts(kind, slim = false) {
    return kind === "player" ? playerParts(slim) : MODELS[kind];
}
function poseRotations(kind, pose) {
    const { swing, amount, headYaw, pitch } = pose;
    const phase = swing * 0.6662;
    const a = Math.cos(phase) * 1.4 * amount;
    const b = Math.cos(phase + Math.PI) * 1.4 * amount;
    const head = [pitch * RAD, headYaw * RAD, 0];
    switch (kind) {
        case "chicken":
            return { head, right_leg: [a, 0, 0], left_leg: [b, 0, 0] };
        case "villager":
            return { head, right_leg: [a * 0.5, 0, 0], left_leg: [b * 0.5, 0, 0] };
        case "player":
            return {
                head,
                right_arm: [Math.cos(phase + Math.PI) * amount, 0, 0],
                left_arm: [Math.cos(phase) * amount, 0, 0],
                right_leg: [a, 0, 0],
                left_leg: [b, 0, 0],
            };
        default:
            return { head, right_hind_leg: [a, 0, 0], left_hind_leg: [b, 0, 0], right_front_leg: [b, 0, 0], left_front_leg: [a, 0, 0] };
    }
}
const c = (n) => [(n >> 2) & 1, (n >> 1) & 1, n & 1];
const quad = (a, b, d, e) => [c(a), c(b), c(d), c(e)];
// Cuboid faces and texture rectangles as laid out by vanilla ModelPart.Cube; corner bits are x, y, z (1 = max).
const FACES = [
    { corners: quad(0b101, 0b001, 0b000, 0b100), uv: (u, v, w, _h, d) => [u + d, v, u + d + w, v + d] },
    { corners: quad(0b110, 0b010, 0b011, 0b111), uv: (u, v, w, _h, d) => [u + d + w, v + d, u + d + 2 * w, v] },
    { corners: quad(0b000, 0b001, 0b011, 0b010), uv: (u, v, _w, h, d) => [u, v + d, u + d, v + d + h] },
    { corners: quad(0b100, 0b000, 0b010, 0b110), uv: (u, v, w, h, d) => [u + d, v + d, u + d + w, v + d + h] },
    { corners: quad(0b101, 0b100, 0b110, 0b111), uv: (u, v, w, h, d) => [u + d + w, v + d, u + 2 * d + w, v + d + h] },
    { corners: quad(0b001, 0b101, 0b111, 0b011), uv: (u, v, w, h, d) => [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h] },
];
const geometryCache = new Map();
function modelGeometry(kind, slim = false) {
    const key = `${kind}:${slim}`;
    const cached = geometryCache.get(key);
    if (cached)
        return cached;
    const result = [];
    for (const part of modelParts(kind, slim)) {
        const groups = new Map();
        for (const box of part.boxes) {
            const texture = box.tex ?? "main", outer = box.outer ?? false;
            const key = `${texture}:${outer}`;
            let group = groups.get(key);
            if (!group)
                groups.set(key, group = { texture, outer, data: [] });
            const inflate = box.inflate ?? 0;
            const min = [box.x - inflate, box.y - inflate, box.z - inflate];
            const max = [box.x + box.w + inflate, box.y + box.h + inflate, box.z + box.d + inflate];
            for (const face of FACES) {
                const points = face.corners.map(c => c.map((bit, axis) => bit ? max[axis] : min[axis]));
                const a = points[1].map((v, i) => v - points[0][i]);
                const b = points[2].map((v, i) => v - points[1][i]);
                const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
                const length = Math.hypot(...normal) || 1;
                const direction = normal.reduce((sum, n, i) => sum + n * (points[0][i] - (min[i] + max[i]) / 2), 0) < 0 ? -1 : 1;
                const [left, top, right, bottom] = face.uv(box.u, box.v, box.w, box.h, box.d);
                const uv = [[right, top], [left, top], [left, bottom], [right, bottom]];
                for (const i of [0, 1, 2, 0, 2, 3])
                    group.data.push(...points[i], ...uv[i], ...normal.map(n => n / length * direction));
            }
        }
        for (const group of groups.values())
            result.push({ part, texture: group.texture, outer: group.outer, vertices: new Float32Array(group.data) });
    }
    geometryCache.set(key, result);
    return result;
}
function modelTransform(part, extra, place) {
    const base = part.rot ?? [0, 0, 0];
    const rot = base.map((v, i) => v + (extra?.[i] ?? 0));
    const yaw = (180 - place.yaw) * RAD, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const scale = place.scale ?? 1;
    const convert = ([x, y, z]) => [(-x * cos + z * sin) / 16 * scale, -y / 16 * scale, (x * sin + z * cos) / 16 * scale];
    const matrix = new Float32Array(16);
    for (let axis = 0; axis < 3; axis++) {
        const basis = [0, 0, 0];
        basis[axis] = 1;
        rotateZYX(basis, rot);
        matrix.set(convert(basis), axis * 4);
    }
    const pivot = convert(part.pivot);
    matrix.set([place.x + pivot[0], place.y + pivot[1] + 1.501 * scale, place.z + pivot[2], 1], 12);
    return matrix;
}
function shade(nx, ny, nz) {
    const light = 0.62 + 0.38 * (nx * 0.25 + ny * 0.85 + nz * 0.45);
    return Math.min(1, Math.max(0.55, light));
}
function rotateZYX(p, [rx, ry, rz]) {
    let [x, y, z] = p;
    if (rx) {
        const s = Math.sin(rx), k = Math.cos(rx);
        [y, z] = [y * k - z * s, y * s + z * k];
    }
    if (ry) {
        const s = Math.sin(ry), k = Math.cos(ry);
        [x, z] = [x * k + z * s, -x * s + z * k];
    }
    if (rz) {
        const s = Math.sin(rz), k = Math.cos(rz);
        [x, y] = [x * k - y * s, x * s + y * k];
    }
    p[0] = x;
    p[1] = y;
    p[2] = z;
}
function boxCenter(part, rot, box, place, sinYaw, cosYaw) {
    const scale = place.scale ?? 1;
    const p = [box.x + box.w / 2, box.y + box.h / 2, box.z + box.d / 2];
    rotateZYX(p, rot);
    const lx = -(p[0] + part.pivot[0]) / 16 * scale, ly = (1.501 - (p[1] + part.pivot[1]) / 16) * scale, lz = (p[2] + part.pivot[2]) / 16 * scale;
    return [place.x + lx * cosYaw + lz * sinYaw, place.y + ly, place.z - lx * sinYaw + lz * cosYaw];
}
function emitModel(kind, slim, pose, place, rects, sinks, wool = [1, 1, 1]) {
    const rotations = poseRotations(kind, pose);
    const scale = place.scale ?? 1;
    const yaw = (180 - place.yaw) * RAD;
    const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
    const world = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const model = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const part of modelParts(kind, slim)) {
        const base = part.rot ?? [0, 0, 0];
        const extra = rotations[part.name] ?? [0, 0, 0];
        const rot = [base[0] + extra[0], base[1] + extra[1], base[2] + extra[2]];
        for (const box of part.boxes) {
            const texture = box.tex ?? "main";
            const rect = rects[texture];
            const sink = (box.outer ? sinks.outer : sinks.solid)(texture);
            if (!rect || !sink)
                continue;
            const g = box.inflate ?? 0;
            const min = [box.x - g, box.y - g, box.z - g], max = [box.x + box.w + g, box.y + box.h + g, box.z + box.d + g];
            const tint = texture === "wool" ? wool : place.tint ?? [1, 1, 1];
            for (const face of FACES) {
                face.corners.forEach(([cx, cy, cz], i) => {
                    const p = model[i];
                    p[0] = cx ? max[0] : min[0];
                    p[1] = cy ? max[1] : min[1];
                    p[2] = cz ? max[2] : min[2];
                    rotateZYX(p, rot);
                    p[0] += part.pivot[0];
                    p[1] += part.pivot[1];
                    p[2] += part.pivot[2];
                    const lx = -p[0] / 16 * scale, ly = (1.501 - p[1] / 16) * scale, lz = p[2] / 16 * scale;
                    const w = world[i];
                    w[0] = place.x + lx * cosYaw + lz * sinYaw;
                    w[1] = place.y + ly;
                    w[2] = place.z - lx * sinYaw + lz * cosYaw;
                });
                const [ax, ay, az] = [world[1][0] - world[0][0], world[1][1] - world[0][1], world[1][2] - world[0][2]];
                const [bx, by, bz] = [world[2][0] - world[1][0], world[2][1] - world[1][1], world[2][2] - world[1][2]];
                const center = boxCenter(part, rot, box, place, sinYaw, cosYaw);
                let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
                const length = Math.hypot(nx, ny, nz) || 1;
                nx /= length;
                ny /= length;
                nz /= length;
                if (nx * (world[0][0] - center[0]) + ny * (world[0][1] - center[1]) + nz * (world[0][2] - center[2]) < 0) {
                    nx = -nx;
                    ny = -ny;
                    nz = -nz;
                }
                const light = shade(nx, ny, nz);
                const [left, top, right, bottom] = face.uv(box.u, box.v, box.w, box.h, box.d);
                const ox = rect.x, oy = rect.y;
                const uvs = [[right, top], [left, top], [left, bottom], [right, bottom]];
                for (const i of [0, 1, 2, 0, 2, 3]) {
                    const [u, v] = uvs[i];
                    sink.push(world[i][0], world[i][1], world[i][2], ox + u, oy + v, light * tint[0], light * tint[1], light * tint[2]);
                }
            }
        }
    }
}
  },
  "./entity-layer.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EntityLayer = exports.DYE_COLORS = exports.MAX_CUSTOM_SKINS = void 0;
exports.parsePack = parsePack;
exports.loadEntityPack = loadEntityPack;
const section_batch_js_1 = require("./section-batch.js");
const atlas_js_1 = require("./atlas.js");
const entity_geometry_js_1 = require("./entity-geometry.js");
const entity_skin_js_1 = require("./entity-skin.js");
const entity_state_js_1 = require("./entity-state.js");
const pack_source_js_1 = require("./pack-source.js");
exports.MAX_CUSTOM_SKINS = 32;
const MAX_FAILED_SKINS = 64;
const MAX_PENDING_SKINS = 8;
const PLAYER_SCALE = 0.9375;
const FLOATS = 8;
const STRIDE = FLOATS * Float32Array.BYTES_PER_ELEMENT;
const INSTANCE_FLOATS = 21;
const INSTANCE_STRIDE = INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;
exports.DYE_COLORS = [
    0xF9FFFE, 0xF9801D, 0xC74EBD, 0x3AB3DA, 0xFED83D, 0x80C71F, 0xF38BAA, 0x474F52,
    0x9D9D97, 0x169C9C, 0x8932B8, 0x3C44AA, 0x835432, 0x5E7C16, 0xB02E26, 0x1D1D21,
];
function parsePack(value) {
    const root = value;
    if (!root || typeof root !== "object")
        throw new Error("Invalid entity pack");
    const { width, height, textures } = root;
    const dim = (n) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 1024;
    if (!dim(width) || !dim(height) || !textures || typeof textures !== "object" || Array.isArray(textures))
        throw new Error("Invalid entity pack");
    const rects = new Map();
    for (const [name, rect] of Object.entries(textures)) {
        if (!/^[a-z0-9_]{1,32}$/.test(name) || !Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger))
            throw new Error("Invalid entity pack texture");
        const [x, y, w, h] = rect;
        if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height)
            throw new Error("Entity pack texture out of bounds");
        rects.set(name, { x, y, w, h });
    }
    return { width, height, rects };
}
async function loadEntityPack(deps) {
    const [json, png] = await Promise.all([
        deps.file("entities.json").then(r => (0, pack_source_js_1.readBounded)(r, 16 * 1024, "Entity pack file")),
        deps.file("entities.png").then(r => (0, pack_source_js_1.readBounded)(r, 512 * 1024, "Entity pack file")),
    ]);
    const { width, height, rects } = parsePack(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json)));
    const image = await deps.createImageBitmap(new Blob([png], { type: "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (image.width !== width || image.height !== height) {
        image.close?.();
        throw new Error("Entity pack image does not match its manifest");
    }
    return { image, width, height, rects };
}
const vertexSource = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec3 a_color;
uniform mat4 u_camera;
uniform vec2 u_texSize;
out vec2 v_uv;
out vec3 v_color;
void main() {
  gl_Position = u_camera * vec4(a_position, 1.0);
  v_uv = a_uv / u_texSize;
  v_color = a_color;
}`;
const instanceVertexSource = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec3 a_normal;
layout(location = 3) in mat4 a_transform;
layout(location = 7) in vec3 a_tint;
layout(location = 8) in vec2 a_offset;
uniform mat4 u_camera;
uniform vec2 u_texSize;
out vec2 v_uv;
out vec3 v_color;
void main() {
  vec3 relative = (a_transform * vec4(a_position, 1.0)).xyz;
  gl_Position = u_camera * vec4(relative, 1.0);
  vec3 n = normalize(mat3(a_transform) * a_normal);
  float light = clamp(0.62 + 0.38 * dot(n, vec3(0.25, 0.85, 0.45)), 0.55, 1.0);
  v_color = a_tint * light;
  v_uv = (a_uv + a_offset) / u_texSize;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_color;
uniform sampler2D u_tex;
uniform float u_cut;
out vec4 color;
void main() {
  if (v_uv.x < 0.0) {
    color = vec4(v_color, 1.0);
    return;
  }
  ivec2 size = textureSize(u_tex, 0);
  vec4 s = texelFetch(u_tex, clamp(ivec2(v_uv * vec2(size)), ivec2(0), size - 1), 0);
  if (s.a < u_cut) discard;
  color = vec4(s.rgb * v_color, s.a < 0.999 ? s.a : 1.0);
}`;
class Builder {
    data = new Float32Array(1024 * FLOATS);
    length = 0;
    push(x, y, z, u, v, r, g, b) {
        if (this.length + FLOATS > this.data.length) {
            const grown = new Float32Array(this.data.length * 2);
            grown.set(this.data);
            this.data = grown;
        }
        this.data.set([x, y, z, u, v, r, g, b], this.length);
        this.length += FLOATS;
    }
}
function hash(id) {
    return (Math.imul(id >>> 0 ^ 0x27d4eb2f, 0x165667b1) >>> 0) / 4294967296;
}
const NO_UV = [-1, -1];
const CUBE_FACES = [
    [[1, 1, 1], [0, 0, -1], [0, -1, 0], [1, 0, 0]],
    [[0, 1, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [[0, 1, 1], [1, 0, 0], [0, -1, 0], [0, 0, 1]],
    [[1, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1]],
];
function tileOrigin(atlas, tile) {
    if (!Number.isInteger(tile) || tile < 0 || tile >= atlas.columns * atlas.rows)
        return null;
    return [(tile % atlas.columns) * atlas_js_1.TILE_SIZE, Math.floor(tile / atlas.columns) * atlas_js_1.TILE_SIZE];
}
class EntityLayer {
    store;
    clock;
    skinSource;
    requestDraw;
    gl = null;
    pipeline = null;
    instancePipeline = null;
    geometryBuffers = new Map();
    pack = null;
    packTexture = null;
    skins = new Map();
    pending = new Set();
    failed = new Set();
    lastView = null;
    generation = 0;
    stats = { entities: 0, vertices: 0, skipped: 0 };
    constructor(options = {}) {
        this.clock = options.clock ?? (() => performance.now());
        this.store = new entity_state_js_1.EntityStore(this.clock);
        this.skinSource = options.skinSource;
        this.requestDraw = options.requestDraw ?? (() => { });
    }
    // The renderer supplies its coalesced frame request so spawns, removals, skins and packs wake an idle scene.
    setRequestDraw(request) {
        this.requestDraw = request ?? (() => { });
    }
    get animating() {
        const view = this.lastView;
        if (!view)
            return this.store.animating();
        const { camera, eye } = view;
        return this.store.animating((x, y, z) => (0, section_batch_js_1.boundsInFrustum)(camera, eye, [
            [x - 0.5, y - 0.2, z - 0.5], [x + 0.5, y + 0.9, z + 0.5],
        ]));
    }
    get lastDraw() {
        return this.stats;
    }
    get entityCount() {
        return this.store.size;
    }
    get skinCount() {
        return this.skins.size;
    }
    hasGpuResources() {
        return this.pipeline !== null || this.instancePipeline !== null || this.geometryBuffers.size > 0 || this.packTexture !== null || [...this.skins.values()].some(skin => skin.texture !== null);
    }
    replaceAll(list) {
        this.store.replaceAll(list);
        this.requestDraw();
    }
    upsert(list) {
        this.store.upsert(list);
        this.requestDraw();
    }
    remove(ids) {
        this.store.remove(ids);
        this.requestDraw();
    }
    setPack(pack) {
        this.deleteTexture(this.packTexture);
        this.packTexture = null;
        this.pack = pack;
        this.requestDraw();
    }
    setSkin(key, pixels) {
        if (!/^[0-9a-f-]{1,64}$/.test(key))
            return;
        const normalized = pixels instanceof Uint8Array ? (pixels.length === entity_skin_js_1.SKIN_SIZE * entity_skin_js_1.SKIN_SIZE * 4 ? pixels : null) : (0, entity_skin_js_1.normalizeSkin)(pixels);
        if (!normalized)
            return;
        this.dropSkin(key);
        this.skins.set(key, { pixels: normalized, texture: null });
        const name = key;
        if (this.skins.size > exports.MAX_CUSTOM_SKINS) {
            const visible = this.store.skinKeys();
            const order = [...this.skins.keys()];
            for (const key of [...order.filter(k => !visible.has(k)), ...order.filter(k => visible.has(k))]) {
                if (this.skins.size <= exports.MAX_CUSTOM_SKINS)
                    break;
                if (key !== name)
                    this.dropSkin(key);
            }
        }
        this.requestDraw();
    }
    dropSkin(key) {
        const skin = this.skins.get(key);
        if (skin)
            this.deleteTexture(skin.texture);
        this.skins.delete(key);
    }
    // Epoch reset or world change: forget entities and cached skins, keep the shared pack and pipeline.
    clear() {
        this.generation++;
        this.store.clear();
        for (const key of [...this.skins.keys()])
            this.dropSkin(key);
        this.pending.clear();
        this.failed.clear();
        this.stats = { entities: 0, vertices: 0, skipped: 0 };
    }
    attach(gl) {
        this.release();
        this.gl = gl;
        const pipeline = this.makePipeline(gl);
        this.pipeline = pipeline;
        this.instancePipeline = this.makePipeline(gl, instanceVertexSource);
    }
    // The context is gone: its objects died with it, so only forget them.
    lose() {
        this.pipeline = null;
        this.instancePipeline = null;
        this.geometryBuffers.clear();
        this.packTexture = null;
        for (const skin of this.skins.values())
            skin.texture = null;
        this.gl = null;
    }
    release() {
        const { gl, pipeline } = this;
        if (gl && !gl.isContextLost()) {
            for (const p of [pipeline, this.instancePipeline]) {
                if (!p)
                    continue;
                gl.deleteBuffer(p.buffer);
                gl.deleteVertexArray(p.vao);
                gl.deleteProgram(p.program);
            }
            for (const buffer of this.geometryBuffers.values())
                gl.deleteBuffer(buffer);
            this.deleteTexture(this.packTexture);
            for (const skin of this.skins.values())
                this.deleteTexture(skin.texture);
        }
        this.lose();
    }
    dispose() {
        this.clear();
        this.release();
        this.pack = null;
    }
    deleteTexture(texture) {
        if (texture && this.gl && !this.gl.isContextLost())
            this.gl.deleteTexture(texture);
    }
    makePipeline(gl, source = vertexSource) {
        const compile = (type, source) => {
            const shader = gl.createShader(type);
            if (!shader)
                return null;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                return shader;
            gl.deleteShader(shader);
            return null;
        };
        const vertex = compile(gl.VERTEX_SHADER, source);
        const fragment = vertex && compile(gl.FRAGMENT_SHADER, fragmentSource);
        const program = vertex && fragment ? gl.createProgram() : null;
        if (program && vertex && fragment) {
            gl.attachShader(program, vertex);
            gl.attachShader(program, fragment);
            gl.linkProgram(program);
        }
        if (vertex)
            gl.deleteShader(vertex);
        if (fragment)
            gl.deleteShader(fragment);
        if (!program)
            return null;
        const vao = gl.createVertexArray();
        const buffer = gl.createBuffer();
        const camera = gl.getUniformLocation(program, "u_camera");
        const texSize = gl.getUniformLocation(program, "u_texSize");
        const tex = gl.getUniformLocation(program, "u_tex");
        const cut = gl.getUniformLocation(program, "u_cut");
        if (!gl.getProgramParameter(program, gl.LINK_STATUS) || !vao || !buffer || !camera || !texSize || !tex || !cut) {
            gl.deleteProgram(program);
            if (vao)
                gl.deleteVertexArray(vao);
            if (buffer)
                gl.deleteBuffer(buffer);
            return null;
        }
        return { program, vao, buffer, camera, texSize, tex, cut };
    }
    upload(gl, upload) {
        const texture = gl.createTexture();
        if (!texture)
            return null;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        upload();
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (gl.getError() !== gl.NO_ERROR) {
            gl.deleteTexture(texture);
            return null;
        }
        return texture;
    }
    packGpu(gl) {
        const { pack } = this;
        if (!pack)
            return null;
        this.packTexture ??= this.upload(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pack.image));
        return this.packTexture;
    }
    skinGpu(gl, key) {
        const skin = this.skins.get(key);
        if (!skin)
            return null;
        skin.texture ??= this.upload(gl, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, entity_skin_js_1.SKIN_SIZE, entity_skin_js_1.SKIN_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, skin.pixels));
        return skin.texture;
    }
    markFailed(key) {
        this.failed.add(key);
        if (this.failed.size > MAX_FAILED_SKINS)
            this.failed.delete(this.failed.values().next().value);
    }
    requestSkin(key) {
        const source = this.skinSource;
        if (!source || this.pending.has(key) || this.failed.has(key) || this.skins.has(key) || this.pending.size >= MAX_PENDING_SKINS)
            return;
        this.pending.add(key);
        const generation = this.generation;
        void source(key).then(result => {
            if (generation !== this.generation)
                return;
            this.pending.delete(key);
            if (result)
                this.setSkin(key, result);
            else {
                this.markFailed(key);
                this.requestDraw();
            }
        }, () => {
            if (generation !== this.generation)
                return;
            this.pending.delete(key);
            this.markFailed(key);
            this.requestDraw();
        });
    }
    draw(context) {
        const { gl, pipeline } = this;
        if (!gl || !pipeline || gl !== context.gl || gl.isContextLost())
            return;
        this.lastView = { camera: context.camera, eye: context.eye };
        const entities = this.store.sample();
        if (entities.length === 0) {
            this.stats = { entities: 0, vertices: 0, skipped: 0 };
            return;
        }
        const groups = new Map();
        const group = (key, size) => {
            let found = groups.get(key);
            if (!found)
                groups.set(key, found = { key, size, solid: new Builder(), outer: new Builder(), instances: new Map() });
            return found;
        };
        let skipped = 0;
        for (const entity of entities) {
            if (!this.emit(entity, context, group))
                skipped++;
        }
        let vertices = 0;
        const ranges = [];
        for (const outer of [false, true]) {
            for (const g of groups.values()) {
                const builder = outer ? g.outer : g.solid;
                if (builder.length === 0)
                    continue;
                ranges.push({ group: g, outer, first: vertices, count: builder.length / FLOATS });
                vertices += builder.length / FLOATS;
            }
        }
        let modelVertices = 0;
        for (const g of groups.values())
            for (const [geometry, instances] of g.instances)
                modelVertices += geometry.vertices.length / FLOATS * instances.length / INSTANCE_FLOATS;
        this.stats = { entities: entities.length, vertices: vertices + modelVertices, skipped };
        if (vertices + modelVertices === 0)
            return;
        const all = new Float32Array(vertices * FLOATS);
        let offset = 0;
        for (const { group: g, outer } of ranges) {
            const builder = outer ? g.outer : g.solid;
            all.set(builder.data.subarray(0, builder.length), offset);
            offset += builder.length;
        }
        gl.useProgram(pipeline.program);
        gl.bindVertexArray(pipeline.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, pipeline.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.enableVertexAttribArray(1);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, 3 * 4);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE, 5 * 4);
        gl.uniformMatrix4fv(pipeline.camera, false, context.camera);
        gl.uniform1i(pipeline.tex, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        let blending = false;
        for (const { group: g, outer, first, count } of ranges) {
            const texture = g.key === "atlas" ? context.atlasTexture : g.key === "pack" ? this.packGpu(gl) : this.skinGpu(gl, g.key.slice(5));
            if (!texture)
                continue;
            if (outer !== blending) {
                blending = outer;
                if (outer) {
                    gl.enable(gl.BLEND);
                    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(false);
                }
            }
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.uniform2f(pipeline.texSize, g.size[0], g.size[1]);
            gl.uniform1f(pipeline.cut, outer ? 0.02 : 0.5);
            gl.drawArrays(gl.TRIANGLES, first, count);
        }
        this.drawInstances(context, groups);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.disableVertexAttribArray(0);
        gl.disableVertexAttribArray(1);
        gl.disableVertexAttribArray(2);
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    drawInstances(context, groups) {
        const { gl } = context, pipeline = this.instancePipeline;
        if (!pipeline)
            return;
        gl.useProgram(pipeline.program);
        gl.bindVertexArray(pipeline.vao);
        gl.uniformMatrix4fv(pipeline.camera, false, context.camera);
        gl.uniform1i(pipeline.tex, 0);
        for (const outer of [false, true]) {
            if (outer) {
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                gl.depthMask(false);
            }
            else {
                gl.disable(gl.BLEND);
                gl.depthMask(true);
            }
            gl.uniform1f(pipeline.cut, outer ? 0.02 : 0.5);
            for (const g of groups.values()) {
                if (g.instances.size === 0)
                    continue;
                const texture = g.key === "pack" ? this.packGpu(gl) : this.skinGpu(gl, g.key.slice(5));
                if (!texture)
                    continue;
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.uniform2f(pipeline.texSize, ...g.size);
                for (const [geometry, instances] of g.instances) {
                    if (geometry.outer !== outer)
                        continue;
                    let buffer = this.geometryBuffers.get(geometry);
                    if (!buffer) {
                        buffer = gl.createBuffer() ?? undefined;
                        if (!buffer)
                            continue;
                        this.geometryBuffers.set(geometry, buffer);
                        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                        gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
                    }
                    else
                        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                    for (const [index, size, offset] of [[0, 3, 0], [1, 2, 12], [2, 3, 20]]) {
                        gl.enableVertexAttribArray(index);
                        gl.vertexAttribPointer(index, size, gl.FLOAT, false, STRIDE, offset);
                    }
                    gl.bindBuffer(gl.ARRAY_BUFFER, pipeline.buffer);
                    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(instances), gl.DYNAMIC_DRAW);
                    for (let column = 0; column < 4; column++) {
                        gl.enableVertexAttribArray(3 + column);
                        gl.vertexAttribPointer(3 + column, 4, gl.FLOAT, false, INSTANCE_STRIDE, column * 16);
                        gl.vertexAttribDivisor(3 + column, 1);
                    }
                    for (const [index, size, offset] of [[7, 3, 64], [8, 2, 76]]) {
                        gl.enableVertexAttribArray(index);
                        gl.vertexAttribPointer(index, size, gl.FLOAT, false, INSTANCE_STRIDE, offset);
                        gl.vertexAttribDivisor(index, 1);
                    }
                    gl.drawArraysInstanced(gl.TRIANGLES, 0, geometry.vertices.length / FLOATS, instances.length / INSTANCE_FLOATS);
                }
            }
        }
    }
    emit(entity, context, group) {
        const { eye } = context;
        if (entity.kind === "item")
            return this.emitItem(entity, context, group);
        const { pack } = this;
        if (!pack)
            return false;
        const kind = entity.kind;
        const packSize = [pack.width, pack.height];
        const rects = { main: undefined, wool: undefined };
        let target = group("pack", packSize);
        let slim = false;
        if (kind === "player") {
            const name = (0, entity_skin_js_1.defaultSkinName)(entity.id, entity.slim);
            slim = entity.slim ?? name.startsWith("slim_");
            let custom = null;
            const cached = entity.skin ? this.skins.get(entity.skin) : undefined;
            if (entity.skin && cached) {
                custom = entity.skin;
                this.skins.delete(entity.skin);
                this.skins.set(entity.skin, cached);
            }
            else if (entity.skin) {
                this.requestSkin(entity.skin);
            }
            if (custom) {
                target = group(`skin:${custom}`, [entity_skin_js_1.SKIN_SIZE, entity_skin_js_1.SKIN_SIZE]);
                rects.main = { x: 0, y: 0, w: entity_skin_js_1.SKIN_SIZE, h: entity_skin_js_1.SKIN_SIZE };
            }
            else {
                rects.main = pack.rects.get(name);
            }
        }
        else {
            rects.main = pack.rects.get(kind);
            if (kind === "sheep")
                rects.wool = pack.rects.get("sheep_wool");
        }
        if (!rects.main)
            return false;
        const dye = exports.DYE_COLORS[entity.color ?? 0] ?? exports.DYE_COLORS[0];
        const wool = [(dye >> 16 & 255) / 255, (dye >> 8 & 255) / 255, (dye & 255) / 255];
        const headYaw = Math.max(-75, Math.min(75, (((entity.headYaw - entity.yaw) % 360) + 540) % 360 - 180));
        const pose = { swing: entity.swing, amount: entity.amount, headYaw, pitch: entity.pitch };
        const place = { x: entity.x - eye[0], y: entity.y - eye[1], z: entity.z - eye[2], yaw: entity.yaw, scale: kind === "player" ? PLAYER_SCALE : 1 };
        if (!this.instancePipeline) {
            (0, entity_geometry_js_1.emitModel)(kind, slim, pose, place, rects, {
                solid: name => name === "wool" ? group("pack", packSize).solid : target.solid,
                outer: () => target.outer,
            }, wool);
            return true;
        }
        const rotations = (0, entity_geometry_js_1.poseRotations)(kind, pose);
        for (const geometry of (0, entity_geometry_js_1.modelGeometry)(kind, slim)) {
            const rect = rects[geometry.texture];
            if (!rect)
                continue;
            const destination = geometry.texture === "wool" ? group("pack", packSize) : target;
            let instances = destination.instances.get(geometry);
            if (!instances)
                destination.instances.set(geometry, instances = []);
            instances.push(...(0, entity_geometry_js_1.modelTransform)(geometry.part, rotations[geometry.part.name], place), ...(geometry.texture === "wool" ? wool : [1, 1, 1]), rect.x, rect.y);
        }
        return true;
    }
    emitItem(entity, context, group) {
        const { eye } = context;
        const atlas = context.atlasTexture ? context.atlas : null;
        if (!entity.item)
            return false;
        const faces = atlas?.itemBlocks?.get(entity.item);
        const sprite = faces || !atlas ? undefined : atlas.itemIcons?.get(entity.item);
        // A neutral grey cube keeps spawn, motion and removal visible for stacks the atlas has no icon for.
        const unknown = !faces && sprite === undefined;
        const pack = this.pack;
        const target = (atlas ? group("atlas", [atlas.columns * atlas_js_1.TILE_SIZE, atlas.rows * atlas_js_1.TILE_SIZE]) : pack ? group("pack", [pack.width, pack.height]) : null)?.solid;
        if (!target)
            return false;
        const bobOffset = hash(entity.id) * Math.PI * 2;
        const bob = Math.sin(entity.age / 10 + bobOffset) * 0.1 + 0.1;
        const spin = entity.age / 20 + bobOffset;
        const sin = Math.sin(spin), cos = Math.cos(spin);
        const copies = Math.min(5, entity.count <= 1 ? 1 : entity.count <= 16 ? 2 : entity.count <= 32 ? 3 : entity.count <= 48 ? 4 : 5);
        for (let copy = 0; copy < copies; copy++) {
            const dx = copy === 0 ? 0 : (hash(entity.id * 7 + copy) - 0.5) * 0.2;
            const dz = copy === 0 ? 0 : (hash(entity.id * 13 + copy) - 0.5) * 0.2;
            const dy = copy * 0.012;
            const cx = entity.x - eye[0] + dx, cz = entity.z - eye[2] + dz;
            const place = (lx, ly, lz) => [cx + lx * cos + lz * sin, entity.y - eye[1] + bob + dy + ly, cz - lx * sin + lz * cos];
            if (faces || unknown) {
                const half = unknown ? 0.1 : 0.125;
                CUBE_FACES.forEach(([origin, du, dv, normal], f) => {
                    const origin0 = unknown ? NO_UV : tileOrigin(atlas, faces[f]);
                    if (!origin0)
                        return;
                    const light = (0, entity_geometry_js_1.shade)(normal[0] * cos + normal[2] * sin, normal[1], -normal[0] * sin + normal[2] * cos) * (unknown ? 0.7 : 1);
                    const corner = (a, b) => place((origin[0] + du[0] * a + dv[0] * b - 0.5) * 2 * half, (origin[1] + du[1] * a + dv[1] * b) * 2 * half, (origin[2] + du[2] * a + dv[2] * b - 0.5) * 2 * half);
                    const quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
                    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
                    for (const i of [0, 1, 2, 0, 2, 3]) {
                        target.push(quad[i][0], quad[i][1], quad[i][2], unknown ? -1 : origin0[0] + uv[i][0] * atlas_js_1.TILE_SIZE, origin0[1] + uv[i][1] * atlas_js_1.TILE_SIZE, light, light, light);
                    }
                });
            }
            else {
                const origin = tileOrigin(atlas, sprite);
                if (!origin)
                    return false;
                const half = 0.25;
                const quad = [place(-half, 0.5, 0), place(half, 0.5, 0), place(half, 0, 0), place(-half, 0, 0)];
                const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
                for (const i of [0, 1, 2, 0, 2, 3]) {
                    target.push(quad[i][0], quad[i][1], quad[i][2], origin[0] + uv[i][0] * atlas_js_1.TILE_SIZE, origin[1] + uv[i][1] * atlas_js_1.TILE_SIZE, 1, 1, 1);
                }
            }
        }
        return true;
    }
}
exports.EntityLayer = EntityLayer;
  },
  "./entity-skin.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SKINS = exports.MAX_SKIN_BYTES = exports.SKIN_SIZE = void 0;
exports.defaultSkinName = defaultSkinName;
exports.normalizeSkin = normalizeSkin;
exports.skinPath = skinPath;
exports.loadLocalSkin = loadLocalSkin;
exports.SKIN_SIZE = 64;
exports.MAX_SKIN_BYTES = 32 * 1024;
exports.DEFAULT_SKINS = ["steve", "alex", "ari", "efe", "kai", "makena", "noor", "sunny", "zuri"];
const KEY = /^[0-9a-f-]{1,64}$/;
function defaultSkinName(id, slim) {
    const hash = Math.imul(id >>> 0 ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
    const wide = slim === undefined ? hash % 2 === 0 : !slim;
    return `${wide ? "wide" : "slim"}_${exports.DEFAULT_SKINS[(hash >>> 1) % exports.DEFAULT_SKINS.length]}`;
}
function copyRect(px, x, y, dx, dy, w, h) {
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const from = ((y + j) * exports.SKIN_SIZE + x + i) * 4;
            const to = ((y + dy + j) * exports.SKIN_SIZE + (x + dx + w - 1 - i)) * 4;
            px.copyWithin(to, from, from + 4);
        }
    }
}
function opaque(px, x0, y0, x1, y1) {
    for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++)
            px[(y * exports.SKIN_SIZE + x) * 4 + 3] = 255;
}
const LEGACY_LIMBS = [
    [4, 16, 16, 4, 4], [8, 16, 16, 4, 4], [0, 20, 24, 4, 12], [4, 20, 16, 4, 12], [8, 20, 8, 4, 12], [12, 20, 16, 4, 12],
    [44, 16, -8, 4, 4], [48, 16, -8, 4, 4], [40, 20, 0, 4, 12], [44, 20, -8, 4, 12], [48, 20, -16, 4, 12], [52, 20, -8, 4, 12],
];
// Returns a 64x64 RGBA copy with legacy limbs mirrored and base-layer alpha forced opaque, or null for unsupported sizes.
function normalizeSkin(skin) {
    const { width, height, data } = skin;
    if (width !== exports.SKIN_SIZE || (height !== exports.SKIN_SIZE && height !== 32) || data.length !== width * height * 4)
        return null;
    const px = new Uint8Array(exports.SKIN_SIZE * exports.SKIN_SIZE * 4);
    px.set(data);
    if (height === 32)
        for (const [x, y, dx, w, h] of LEGACY_LIMBS)
            copyRect(px, x, y, dx, 32, w, h);
    opaque(px, 0, 0, 32, 16);
    opaque(px, 0, 16, 64, 32);
    opaque(px, 16, 48, 48, 64);
    return px;
}
function skinPath(key) {
    return KEY.test(key) ? `/local-pack/skins/${key}.png` : null;
}
// Same-origin local files only; a skin key never selects a remote host.
async function loadLocalSkin(deps, key) {
    const path = skinPath(key);
    if (!path)
        return null;
    const response = await deps.fetch(path, { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", mode: "same-origin" });
    if (!response.ok) {
        await response.body?.cancel();
        return null;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > exports.MAX_SKIN_BYTES || bytes.length < 24)
        return null;
    const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!signature.every((b, i) => bytes[i] === b) || view.getUint32(12) !== 0x49484452)
        return null;
    if (view.getUint32(16) !== exports.SKIN_SIZE || (view.getUint32(20) !== exports.SKIN_SIZE && view.getUint32(20) !== 32))
        return null;
    return normalizeSkin(await deps.decode(bytes));
}
  },
  "./debug-format.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.floorDiv = floorDiv;
exports.localCoordinate = localCoordinate;
exports.fixed = fixed;
exports.wrapDegrees = wrapDegrees;
exports.facing = facing;
exports.formatDebug = formatDebug;
const protocol_js_1 = require("./protocol.js");
const unavailable = "n/a";
function floorDiv(value, size) {
    return Math.floor(value / size);
}
function localCoordinate(value) {
    return ((value % 16) + 16) % 16;
}
function fixed(value, digits) {
    const scale = 10 ** digits;
    return (Math.round(value * scale) / scale + 0).toFixed(digits);
}
function wrapDegrees(value) {
    const wrapped = ((value % 360) + 360) % 360;
    return wrapped >= 180 ? wrapped - 360 : wrapped;
}
function facing(yaw) {
    const radians = yaw * Math.PI / 180;
    const x = -Math.sin(radians);
    const z = Math.cos(radians);
    if (Math.abs(x) > Math.abs(z))
        return x > 0 ? "east (Towards positive X)" : "west (Towards negative X)";
    return z >= 0 ? "south (Towards positive Z)" : "north (Towards negative Z)";
}
function worldTime(time) {
    const day = Math.floor(time / 24000);
    const tick = ((time % 24000) + 24000) % 24000;
    return `World time: ${tick} (day ${day})`;
}
function formatDebug(view) {
    const protocol = view.protocol;
    const left = [protocol ? `Minecraft ${protocol_js_1.minecraftVersions[protocol]} (protocol ${protocol})` : "Minecraft: " + unavailable];
    left.push(view.fps
        ? `${view.fps.fps} fps (avg ${fixed(view.fps.average, 1)} ms, worst ${fixed(view.fps.worst, 1)} ms)`
        : "fps: measuring");
    const info = view.info;
    if (info) {
        const [x, y, z] = info.feet;
        const block = [Math.floor(x), Math.floor(y), Math.floor(z)];
        left.push("");
        left.push(`XYZ: ${fixed(x, 3)} / ${fixed(y, 3)} / ${fixed(z, 3)}`);
        left.push(`Block: ${block.join(" ")}`);
        left.push(`Chunk: ${block.map(localCoordinate).join(" ")} in ${block.map(n => floorDiv(n, 16)).join(" ")}`);
    }
    else {
        left.push("", "XYZ: " + unavailable, "Block: " + unavailable, "Chunk: " + unavailable);
    }
    left.push(info
        ? `Facing: ${facing(info.rotation[0])} (${fixed(wrapDegrees(info.rotation[0]), 1)} / ${fixed(info.rotation[1], 1)})`
        : "Facing: " + unavailable);
    left.push("Biome: " + unavailable);
    left.push(`Dimension: ${info ? info.dimension : unavailable}`);
    left.push(info?.time != null ? worldTime(info.time) : "World time: " + unavailable);
    const right = [`Viewer: ${view.feed}, control ${view.control}`];
    right.push(`WebGL: ${view.gpu ?? unavailable}`);
    right.push(view.viewport
        ? `Display: ${view.viewport.width}x${view.viewport.height} (${fixed(view.viewport.ratio, 2)}x)`
        : "Display: " + unavailable);
    right.push(view.sections === null ? "Sections: " + unavailable : `Sections: ${view.sections} meshed`);
    const target = info?.target;
    if (target?.kind === "block") {
        right.push("", `Targeted Block: ${target.position.join(", ")}`, target.id ?? "unknown block");
        if (target.props)
            for (const [key, value] of Object.entries(target.props))
                right.push(`${key}: ${value}`);
    }
    else if (target?.kind === "entity") {
        right.push("", "Targeted Entity", target.id ?? "unknown entity");
    }
    else if (info) {
        right.push("", "Targeted Block: none");
    }
    return { left, right };
}
  },
  "./ghosts.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GHOST_NONE = void 0;
exports.splitGhosts = splitGhosts;
exports.GHOST_NONE = 0xFFFF;
// A ghost whose cell already holds its state is built and hidden. Where a different non-air block
// holds the cell, `conflict` marks it with 1 so the real block can be tinted; the ghost could be inside it.
function splitGhosts(ghosts, real, air, empty) {
    let missing = null;
    let conflict = null;
    for (let i = 0; i < ghosts.length; i++) {
        const ghost = ghosts[i];
        if (ghost === exports.GHOST_NONE)
            continue;
        const actual = real?.[i];
        if (actual === ghost)
            continue;
        if (actual === undefined || air.has(actual))
            (missing ??= new Uint16Array(ghosts.length).fill(empty))[i] = ghost;
        else
            (conflict ??= new Uint8Array(ghosts.length))[i] = 1;
    }
    return { missing, conflict };
}
  },
  "./mesh-worker-source.js": (require, exports) => {
exports.MESH_WORKER_SOURCE = "(() => {\nconst modules = {\n  \"./mesh-worker.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nconst mesh_worker_protocol_js_1 = require(\"./mesh-worker-protocol.js\");\nconst scope = globalThis;\nlet textures = null;\nscope.onmessage = ({ data }) => {\n    if (\"textures\" in data) {\n        textures = (0, mesh_worker_protocol_js_1.restoreTextures)(data.textures);\n        return;\n    }\n    const result = (0, mesh_worker_protocol_js_1.meshRequest)(data, textures);\n    scope.postMessage(result, result.vertices.flatMap(vertices => vertices ? [vertices.buffer] : []));\n};\n  },\n  \"./mesh-worker-protocol.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.serializeTextures = serializeTextures;\nexports.restoreTextures = restoreTextures;\nexports.meshRequest = meshRequest;\nconst atlas_js_1 = require(\"./atlas.js\");\nconst terrain_js_1 = require(\"./terrain.js\");\nfunction serializeTextures(source) {\n    if (source.lookupData)\n        return { columns: source.columns, meshes: source.meshes, lookupData: source.lookupData };\n    return {\n        columns: source.columns,\n        meshes: source.meshes,\n        states: Array.from({ length: 65536 }, (_, state) => ({\n            tiles: source.tilesFor(state), model: source.modelFor?.(state), variant: source.variantFor?.(state) ?? 0,\n            name: source.nameFor?.(state), invisible: source.invisibleFor?.(state) ?? false,\n            opaque: source.opaqueFor?.(state) ?? false, registered: source.registered?.(state) ?? true,\n        })),\n    };\n}\nfunction restoreTextures(source) {\n    if (!source)\n        return null;\n    if (source.lookupData)\n        return { columns: source.columns, meshes: source.meshes, ...(0, atlas_js_1.lookupsFromData)(source.lookupData) };\n    const states = source.states ?? [];\n    return {\n        columns: source.columns, meshes: source.meshes,\n        tilesFor: state => states[state]?.tiles,\n        modelFor: state => states[state]?.model,\n        variantFor: state => states[state]?.variant ?? 0,\n        nameFor: state => states[state]?.name,\n        invisibleFor: state => states[state]?.invisible ?? false,\n        opaqueFor: state => states[state]?.opaque ?? false,\n        registered: state => states[state]?.registered ?? false,\n    };\n}\nfunction meshRequest(request, textures) {\n    const started = performance.now();\n    const missing = [];\n    const terrain = new terrain_js_1.Terrain(request.snapshot.air, undefined, value => missing.push(value));\n    terrain.setTextures(textures);\n    for (const section of request.snapshot.sections)\n        terrain.replaceSection(section.position, section.states);\n    terrain.setMarks(request.position, request.snapshot.marks);\n    const vertices = [terrain.mesh(request.position), terrain.mesh(request.position, true)];\n    return { id: request.id, vertices, cpuMs: performance.now() - started, missing };\n}\n  },\n  \"./atlas.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.BREAK_STAGES = exports.NO_TILE = exports.MAX_ITEM_BLOCKS = exports.MAX_ITEM_ICONS = exports.MAX_RANGES = exports.MAX_JSON_BYTES = exports.MAX_PNG_BYTES = exports.MAX_ROWS = exports.MAX_COLUMNS = exports.TILE_SIZE = void 0;\nexports.parseManifest = parseManifest;\nexports.lookupNames = lookupNames;\nexports.lookupInvisible = lookupInvisible;\nexports.lookupTiles = lookupTiles;\nexports.lookupModels = lookupModels;\nexports.lookupOpaque = lookupOpaque;\nexports.lookupVariants = lookupVariants;\nexports.lookupsFromData = lookupsFromData;\nexports.loadAtlas = loadAtlas;\nconst protocol_js_1 = require(\"./protocol.js\");\nconst liquid_js_1 = require(\"./liquid.js\");\nconst pack_source_js_1 = require(\"./pack-source.js\");\nexports.TILE_SIZE = 16;\nexports.MAX_COLUMNS = 64;\nexports.MAX_ROWS = 64;\nexports.MAX_PNG_BYTES = 1024 * 1024;\nexports.MAX_JSON_BYTES = 4 * 1024 * 1024;\nexports.MAX_RANGES = 65536;\nexports.MAX_ITEM_ICONS = 2048;\nexports.MAX_ITEM_BLOCKS = 1024;\nexports.NO_TILE = -1;\nexports.BREAK_STAGES = 10;\nconst MODEL_VARIANT_MAX = {\n    leaves: 0, cross: 0, crop: 0, glass: 0,\n    fence: 15, pane: 15, bars: 15, composter: 8, lantern: 1, torch: 0, rail: 9, stairs: 39, water: 15, lava: 15,\n    mesh: 8191,\n};\nconst MODELS = Object.keys(MODEL_VARIANT_MAX);\nconst LEGACY_MESHES = new Set([\"slab\", \"wall\", \"lily_pad\", \"campfire\", \"hopper\", \"chest\", \"trapdoor\"]);\nconst MAX_MESH_QUADS = 16384;\nconst MAX_QUADS_PER_VARIANT = 64;\nconst MAX_MESH_TEXTURES = 16;\nfunction isInt(value, min, max) {\n    return typeof value === \"number\" && Number.isInteger(value) && value >= min && value <= max;\n}\nfunction parseManifest(value) {\n    const root = value;\n    const protocol = root?.protocol;\n    if (!root || typeof root !== \"object\" || !(0, protocol_js_1.isProtocol)(protocol) || root.tileSize !== exports.TILE_SIZE)\n        throw new Error(\"Unsupported atlas manifest\");\n    const { columns, rows, blocks } = root;\n    if (!isInt(columns, 1, exports.MAX_COLUMNS) || !isInt(rows, 1, exports.MAX_ROWS))\n        throw new Error(\"Atlas exceeds bounds\");\n    if (!Array.isArray(blocks) || blocks.length > exports.MAX_RANGES)\n        throw new Error(\"Invalid atlas blocks\");\n    const meshes = parseMeshes(root.models);\n    let faceSets;\n    const ranges = [];\n    const legacy = new Set();\n    const addRange = (min, max, faces, model, variant, opaque) => {\n        if (ranges.length === exports.MAX_RANGES)\n            throw new Error(\"Invalid atlas blocks\");\n        if (!isInt(min, 0, 65535) || !isInt(max, min, 65535))\n            throw new Error(\"Invalid atlas state range\");\n        if (!Array.isArray(faces) || faces.length < 6 || faces.length > (model === \"mesh\" ? MAX_MESH_TEXTURES : 6)\n            || !faces.every(tile => isInt(tile, exports.NO_TILE, columns * rows - 1))) {\n            throw new Error(\"Invalid atlas faces\");\n        }\n        const range = { min, max, faces };\n        if (typeof model === \"string\" && LEGACY_MESHES.has(model)) {\n            legacy.add(range);\n        }\n        else {\n            if (model !== undefined) {\n                if (typeof model !== \"string\" || !Object.hasOwn(MODEL_VARIANT_MAX, model))\n                    throw new Error(\"Invalid atlas block model\");\n                range.model = model;\n            }\n            if (variant !== undefined) {\n                if (!range.model || !isInt(variant, 0, MODEL_VARIANT_MAX[range.model]))\n                    throw new Error(\"Invalid atlas model variant\");\n                range.variant = variant;\n            }\n            if (range.model === \"mesh\") {\n                const mesh = range.variant === undefined ? undefined : meshes?.[range.variant];\n                if (!mesh || mesh.quads.some(quad => (range.faces[quad.face] ?? exports.NO_TILE) === exports.NO_TILE))\n                    throw new Error(\"Invalid atlas mesh binding\");\n            }\n        }\n        if (opaque !== undefined) {\n            if (typeof opaque !== \"boolean\" || range.model !== \"mesh\"\n                || (opaque && !isFullOpaqueMesh(meshes[range.variant])))\n                throw new Error(\"Invalid atlas mesh opacity\");\n            range.opaque = opaque;\n        }\n        ranges.push(range);\n    };\n    for (const block of blocks) {\n        if (!Array.isArray(block)) {\n            const { min, max, faces, model, variant, opaque } = (block ?? {});\n            addRange(min, max, faces, model, variant, opaque);\n            continue;\n        }\n        faceSets ??= parseFaceSets(root.faces, columns * rows);\n        const [min, size, face, model, variant, repeat = 1, opaque] = block;\n        if (block.length < 3 || block.length > 7 || !isInt(min, 0, 65535) || !isInt(size, 1, 65536)\n            || !isInt(repeat, 1, 65536) || min + size * repeat > 65536 || !isInt(face, 0, faceSets.length - 1)\n            || (repeat > 1 && !isInt(variant, 0, 65535)))\n            throw new Error(\"Invalid atlas block run\");\n        for (let i = 0; i < repeat; i++) {\n            addRange(min + i * size, min + (i + 1) * size - 1, faceSets[face], model, i === 0 ? variant : variant + i, opaque);\n        }\n    }\n    ranges.sort((a, b) => a.min - b.min);\n    for (let i = 1; i < ranges.length; i++)\n        if (ranges[i].min <= ranges[i - 1].max)\n            throw new Error(\"Overlapping atlas ranges\");\n    const tiles = columns * rows;\n    return { protocol, columns, rows, ranges: legacy.size ? ranges.filter(range => !legacy.has(range)) : ranges, meshes, breakStages: parseBreakStages(root.breakStages, tiles),\n        itemIcons: parseItemIcons(root.itemIcons, tiles), itemBlocks: parseItemBlocks(root.itemBlocks, tiles), animations: parseAnimations(root.animations, tiles),\n        registry: parseRegistry(root.registry), invisible: parseInvisible(root.invisible) };\n}\nfunction parseFaceSets(value, tiles) {\n    if (!Array.isArray(value) || value.length > exports.MAX_RANGES || !value.every(faces => Array.isArray(faces)\n        && faces.length >= 6 && faces.length <= MAX_MESH_TEXTURES && faces.every(tile => isInt(tile, exports.NO_TILE, tiles - 1))))\n        throw new Error(\"Invalid atlas faces\");\n    return value;\n}\nfunction parseMeshes(value) {\n    if (value === undefined)\n        return undefined;\n    const { quads, variants } = (value ?? {});\n    if (!Array.isArray(quads) || quads.length > MAX_MESH_QUADS || !Array.isArray(variants)\n        || variants.length > MODEL_VARIANT_MAX.mesh + 1)\n        throw new Error(\"Invalid atlas meshes\");\n    const vector = (input, size, min, max) => Array.isArray(input) && input.length === size && input.every(value => typeof value === \"number\" && value >= min && value <= max);\n    const faces = quads.map((quad) => {\n        if (!Array.isArray(quad) || quad.length !== 4)\n            throw new Error(\"Invalid atlas quad\");\n        const [corners, uv, face, boundary] = quad;\n        if (!vector(corners, 12, -2, 3) || !vector(uv, 8, 0, 1) || !isInt(face, 0, MAX_MESH_TEXTURES - 1)\n            || (boundary !== null && (!isInt(boundary, 0, 5) || !corners.every((coordinate, i) => i % 3 !== (boundary >> 1) || coordinate === 1 - boundary % 2))))\n            throw new Error(\"Invalid atlas quad\");\n        return { corners, uv, face, boundary: boundary ?? undefined };\n    });\n    return variants.map(variant => {\n        if (!Array.isArray(variant) || variant.length !== 2)\n            throw new Error(\"Invalid atlas mesh variant\");\n        const [cutout, ids] = variant;\n        if (typeof cutout !== \"boolean\" || !Array.isArray(ids) || ids.length > MAX_QUADS_PER_VARIANT\n            || !ids.every(id => isInt(id, 0, faces.length - 1)))\n            throw new Error(\"Invalid atlas mesh variant\");\n        return { cutout, quads: ids.map(id => faces[id]) };\n    });\n}\nfunction isFullOpaqueMesh(mesh) {\n    return !mesh.cutout && mesh.quads.length === 6 && new Set(mesh.quads.map(quad => quad.boundary)).size === 6\n        && mesh.quads.every(({ corners, boundary }) => boundary !== undefined\n            && corners.every(coordinate => coordinate === 0 || coordinate === 1)\n            && new Set(Array.from({ length: 4 }, (_, vertex) => corners.slice(vertex * 3, vertex * 3 + 3).join(\",\"))).size === 4);\n}\nfunction parseRegistry(value) {\n    const { max, blocks } = (value ?? {});\n    if (!isInt(max, 0, 65535) || !Array.isArray(blocks) || blocks.length === 0 || blocks.length > exports.MAX_RANGES)\n        return undefined;\n    let previous = -1;\n    for (const entry of blocks) {\n        if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], previous + 1, max)\n            || typeof entry[1] !== \"string\" || !/^[a-z0-9_]{1,64}$/.test(entry[1]))\n            return undefined;\n        previous = entry[0];\n    }\n    return { max, blocks: blocks };\n}\nfunction parseInvisible(value) {\n    if (!Array.isArray(value) || value.length > exports.MAX_RANGES)\n        return undefined;\n    let previous = -1;\n    for (const entry of value) {\n        if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], previous + 1, 65535) || !isInt(entry[1], entry[0], 65535))\n            return undefined;\n        previous = entry[1];\n    }\n    return value;\n}\nfunction lookupNames(registry) {\n    if (!registry)\n        return undefined;\n    const { blocks, max } = registry;\n    return state => {\n        if (!Number.isInteger(state) || state < blocks[0][0] || state > max)\n            return undefined;\n        let lo = 0, hi = blocks.length - 1;\n        while (lo < hi) {\n            const mid = (lo + hi + 1) >> 1;\n            if (blocks[mid][0] <= state)\n                lo = mid;\n            else\n                hi = mid - 1;\n        }\n        return `minecraft:${blocks[lo][1]}`;\n    };\n}\nfunction lookupInvisible(ranges) {\n    if (!ranges)\n        return undefined;\n    return state => {\n        let lo = 0, hi = ranges.length - 1;\n        while (lo <= hi) {\n            const mid = (lo + hi) >> 1;\n            if (state < ranges[mid][0])\n                hi = mid - 1;\n            else if (state > ranges[mid][1])\n                lo = mid + 1;\n            else\n                return true;\n        }\n        return false;\n    };\n}\nfunction parseAnimations(value, tiles) {\n    if (!value || typeof value !== \"object\" || Array.isArray(value))\n        return undefined;\n    const animations = {};\n    const input = value;\n    for (const sprite of liquid_js_1.LIQUID_SPRITES) {\n        const sequence = input[sprite];\n        if (!Array.isArray(sequence) || sequence.length < 2 || sequence.length > 256)\n            continue;\n        const frames = [];\n        for (const frame of sequence) {\n            if (!Array.isArray(frame) || frame.length !== 2 || !isInt(frame[0], 0, tiles - 1) || !isInt(frame[1], 1, 1200))\n                break;\n            frames.push([frame[0], frame[1]]);\n        }\n        if (frames.length === sequence.length)\n            animations[sprite] = frames;\n    }\n    return liquid_js_1.LIQUID_SPRITES.some(sprite => animations[sprite]) ? animations : undefined;\n}\nfunction parseItemIcons(value, tiles) {\n    if (!value || typeof value !== \"object\" || Array.isArray(value))\n        return undefined;\n    const entries = Object.entries(value);\n    if (entries.length > exports.MAX_ITEM_ICONS)\n        return undefined;\n    const icons = new Map();\n    for (const [name, tile] of entries) {\n        if (!/^[a-z0-9_]{1,64}$/.test(name) || !isInt(tile, 0, tiles - 1))\n            return undefined;\n        icons.set(name, tile);\n    }\n    return icons;\n}\nfunction parseItemBlocks(value, tiles) {\n    if (!value || typeof value !== \"object\" || Array.isArray(value))\n        return undefined;\n    const entries = Object.entries(value);\n    if (entries.length > exports.MAX_ITEM_BLOCKS)\n        return undefined;\n    const blocks = new Map();\n    for (const [name, faces] of entries) {\n        if (!/^[a-z0-9_]{1,64}$/.test(name) || !Array.isArray(faces) || faces.length !== 6 || !faces.every(tile => isInt(tile, 0, tiles - 1)))\n            return undefined;\n        blocks.set(name, faces);\n    }\n    return blocks;\n}\nfunction parseBreakStages(value, tiles) {\n    if (!Array.isArray(value) || value.length !== exports.BREAK_STAGES)\n        return undefined;\n    if (!value.every(tile => isInt(tile, 0, tiles - 1)))\n        return undefined;\n    return [...value];\n}\nfunction lookupTiles(manifest) {\n    const { ranges } = manifest;\n    return state => {\n        let lo = 0, hi = ranges.length - 1;\n        while (lo <= hi) {\n            const mid = (lo + hi) >> 1;\n            const range = ranges[mid];\n            if (state < range.min)\n                hi = mid - 1;\n            else if (state > range.max)\n                lo = mid + 1;\n            else\n                return range.faces;\n        }\n        return undefined;\n    };\n}\nfunction lookupModels(manifest) {\n    const codes = new Uint8Array(65536);\n    for (const { min, max, faces, model } of manifest.ranges) {\n        if (!model || (model !== \"mesh\" && faces.includes(exports.NO_TILE)))\n            continue;\n        codes.fill(MODELS.indexOf(model) + 1, min, max + 1);\n    }\n    return state => {\n        const code = Number.isInteger(state) && state >= 0 && state < 65536 ? codes[state] : 0;\n        return code ? MODELS[code - 1] : undefined;\n    };\n}\nfunction lookupOpaque(manifest) {\n    const opaque = new Uint8Array(65536);\n    for (const { min, max, opaque: solid } of manifest.ranges) {\n        if (solid)\n            opaque.fill(1, min, max + 1);\n    }\n    return state => Number.isInteger(state) && opaque[state] === 1;\n}\nfunction lookupVariants(manifest) {\n    const variants = new Uint16Array(65536);\n    for (const { min, max, faces, model, variant } of manifest.ranges) {\n        if (!model || !variant || (model !== \"mesh\" && faces.includes(exports.NO_TILE)))\n            continue;\n        variants.fill(variant, min, max + 1);\n    }\n    return state => Number.isInteger(state) ? variants[state] ?? 0 : 0;\n}\nfunction lookupsFromData(data) {\n    const manifest = data;\n    return { tilesFor: lookupTiles(manifest), modelFor: lookupModels(manifest), variantFor: lookupVariants(manifest), opaqueFor: lookupOpaque(manifest), ...registryLookups(manifest) };\n}\nconst PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];\nfunction checkPngHeader(bytes, width, height) {\n    if (bytes.length < 24)\n        throw new Error(\"Atlas image is not a PNG\");\n    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);\n    const isIhdr = view.getUint32(12) === 0x49484452;\n    if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b) || view.getUint32(8) !== 13 || !isIhdr) {\n        throw new Error(\"Atlas image is not a PNG\");\n    }\n    if (view.getUint32(16) !== width || view.getUint32(20) !== height)\n        throw new Error(\"Atlas image does not match its manifest\");\n}\nasync function loadAtlas(deps) {\n    const [jsonBytes, pngBytes] = await Promise.all([\n        deps.file(\"atlas.json\").then(r => (0, pack_source_js_1.readBounded)(r, exports.MAX_JSON_BYTES, \"Atlas file\")),\n        deps.file(\"atlas.png\").then(r => (0, pack_source_js_1.readBounded)(r, exports.MAX_PNG_BYTES, \"Atlas file\")),\n    ]);\n    const manifest = parseManifest(JSON.parse(new TextDecoder(\"utf-8\", { fatal: true }).decode(jsonBytes)));\n    // v5 baked green foliage into the ground sprite; the item has the same mask in dry colors.\n    const litter = manifest.itemIcons?.get(\"leaf_litter\");\n    if (deps.packVersion === \"v5\" && litter !== undefined) {\n        const name = lookupNames(manifest.registry);\n        for (const range of manifest.ranges) {\n            if (name?.(range.min) === \"minecraft:leaf_litter\")\n                range.faces = range.faces.map(() => litter);\n        }\n    }\n    checkPngHeader(pngBytes, manifest.columns * exports.TILE_SIZE, manifest.rows * exports.TILE_SIZE);\n    const image = await deps.createImageBitmap(new Blob([pngBytes], { type: \"image/png\" }), {\n        premultiplyAlpha: \"none\",\n        colorSpaceConversion: \"none\",\n    });\n    if (image.width !== manifest.columns * exports.TILE_SIZE || image.height !== manifest.rows * exports.TILE_SIZE) {\n        image.close?.();\n        throw new Error(\"Atlas image does not match its manifest\");\n    }\n    return { protocol: manifest.protocol, image, columns: manifest.columns, rows: manifest.rows, breakStages: manifest.breakStages, itemIcons: manifest.itemIcons, itemBlocks: manifest.itemBlocks,\n        animations: manifest.animations, meshes: manifest.meshes,\n        lookupData: { registry: manifest.registry, invisible: manifest.invisible, ranges: manifest.ranges }, ...lookupsFromData(manifest) };\n}\nfunction registryLookups(manifest) {\n    const nameFor = lookupNames(manifest.registry);\n    return { nameFor, invisibleFor: lookupInvisible(manifest.invisible), registered: nameFor && (state => nameFor(state) !== undefined) };\n}\n  },\n  \"./terrain.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.Terrain = exports.CUBE_VERTICES = exports.MAX_MISSING_REPORTS = exports.FACE_SHADE = exports.MARK_OFFSET = exports.SHADE_OFFSET = exports.NO_TILE_BYTE = exports.VERTEX_UV_SCALE = exports.VERTEX_POSITION_SCALE = exports.VERTEX_STRIDE = exports.SECTION_VOLUME = exports.SECTION_SIZE = void 0;\nexports.shadeDarkness = shadeDarkness;\nexports.quadFace = quadFace;\nexports.faceUv = faceUv;\nexports.describeMissingTexture = describeMissingTexture;\nexports.fillCube = fillCube;\nexports.sectionKey = sectionKey;\nexports.cellIndex = cellIndex;\nconst block_models_js_1 = require(\"./block-models.js\");\nconst liquid_js_1 = require(\"./liquid.js\");\nexports.SECTION_SIZE = 16;\nexports.SECTION_VOLUME = exports.SECTION_SIZE ** 3;\nexports.VERTEX_STRIDE = 16;\nexports.VERTEX_POSITION_SCALE = 64;\nexports.VERTEX_UV_SCALE = 32;\nexports.NO_TILE_BYTE = 255;\nexports.SHADE_OFFSET = 14;\nexports.MARK_OFFSET = 15;\n// Brightness per face index (+x, -x, +y, -y, +z, -z), the vanilla directional values.\nexports.FACE_SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8];\n// Stored as darkness so a disabled vertex attribute (default 0) means unshaded.\nfunction shadeDarkness(brightness) {\n    return Math.round((1 - brightness) * 255);\n}\nfunction quadFace(corners) {\n    const ux = corners[3] - corners[0], uy = corners[4] - corners[1], uz = corners[5] - corners[2];\n    const vx = corners[6] - corners[0], vy = corners[7] - corners[1], vz = corners[8] - corners[2];\n    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];\n    const axis = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;\n    if (Math.abs(n[axis]) < 1e-9)\n        return undefined;\n    return axis * 2 + (n[axis] > 0 ? 0 : 1);\n}\nconst SECTION_MASK = exports.SECTION_SIZE - 1;\nconst faces = [\n    { step: [1, 0, 0], corners: [1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1] },\n    { step: [-1, 0, 0], corners: [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0] },\n    { step: [0, 1, 0], corners: [0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0] },\n    { step: [0, -1, 0], corners: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1] },\n    { step: [0, 0, 1], corners: [0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1] },\n    { step: [0, 0, -1], corners: [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0] },\n];\nconst paneConnectionBits = [2, 8, 0, 0, 4, 1];\nconst triangles = [0, 3, 6, 0, 6, 9];\nconst quadOrder = [0, 1, 2, 0, 2, 3];\nconst flippedQuadOrder = [0, 1, 3, 1, 2, 3];\nconst cubeOrder = quadOrder;\nconst doubleSidedOrder = [...quadOrder, 0, 2, 1, 0, 3, 2];\nfunction uprightPlane(x1, z1, x2, z2) {\n    return [x1, 0, z1, x1, 1, z1, x2, 1, z2, x2, 0, z2];\n}\nconst cross = [uprightPlane(0, 0, 1, 1), uprightPlane(1, 0, 0, 1)];\nconst crossUv = [0, 1, 0, 0, 1, 0, 1, 1];\nconst palette = [\n    [154, 161, 192], [111, 187, 139], [111, 121, 155], [215, 149, 105],\n    [97, 191, 199], [238, 203, 134], [187, 143, 191], [202, 103, 114],\n];\nfunction stateColor(state) {\n    if (state < palette.length)\n        return palette[state];\n    const hash = Math.imul(state, 0x9e3779b1);\n    return [96 + (hash & 127), 96 + ((hash >>> 8) & 127), 96 + ((hash >>> 16) & 127)];\n}\nfunction faceUv(face, x, y, z) {\n    switch (face) {\n        case 0: return [1 - z, 1 - y];\n        case 1: return [z, 1 - y];\n        case 2: return [x, z];\n        case 3: return [x, 1 - z];\n        case 4: return [x, 1 - y];\n        default: return [1 - x, 1 - y];\n    }\n}\nconst CUTOUT_MODELS = new Set([\"leaves\", \"cross\", \"crop\", \"glass\", \"fence\", \"pane\", \"bars\", \"lantern\", \"torch\", \"rail\", \"composter\"]);\nexports.MAX_MISSING_REPORTS = 256;\nfunction describeMissingTexture({ state, name, reason, faces }) {\n    const detail = reason === \"no-atlas-entry\" ? \"is unresolved in the built atlas\" : `has faces ${faces.join(\",\")} unresolved in the built atlas`;\n    return `Missing block texture: ${name ? `${name} ` : \"\"}state ${state} ${detail}; drawing a flat color`;\n}\nconst MAX_CACHED_MODELS = 1024;\nfunction offset(position, [dx, dy, dz]) {\n    return [position[0] + dx, position[1] + dy, position[2] + dz];\n}\nfunction fillCube(out, origin, eye, tileX, tileY, solidAt) {\n    let n = 0;\n    for (let f = 0; f < faces.length; f++) {\n        const { corners, step } = faces[f];\n        if (solidAt(origin[0] + step[0], origin[1] + step[1], origin[2] + step[2]))\n            continue;\n        for (const i of triangles) {\n            const [baseU, v] = faceUv(f, corners[i], corners[i + 1], corners[i + 2]);\n            const u = f < 2 ? 1 - baseU : baseU;\n            out[n++] = origin[0] + corners[i] - eye[0];\n            out[n++] = origin[1] + corners[i + 1] - eye[1];\n            out[n++] = origin[2] + corners[i + 2] - eye[2];\n            out[n++] = 0;\n            out[n++] = 0;\n            out[n++] = 0;\n            out[n++] = u;\n            out[n++] = v;\n            out[n++] = tileX;\n            out[n++] = tileY;\n        }\n    }\n    return n / 10;\n}\nexports.CUBE_VERTICES = faces.length * triangles.length;\nfunction sectionKey(position) {\n    return position.join(\",\");\n}\nfunction cellIndex(x, y, z) {\n    return x + exports.SECTION_SIZE * (z + exports.SECTION_SIZE * y);\n}\nfunction boundaryChanged(previous, next, [dx, dy, dz]) {\n    for (let y = dy > 0 ? SECTION_MASK : 0; y <= (dy < 0 ? 0 : SECTION_MASK); y++) {\n        for (let z = dz > 0 ? SECTION_MASK : 0; z <= (dz < 0 ? 0 : SECTION_MASK); z++) {\n            for (let x = dx > 0 ? SECTION_MASK : 0; x <= (dx < 0 ? 0 : SECTION_MASK); x++) {\n                const i = cellIndex(x, y, z);\n                if (previous[i] !== next[i])\n                    return true;\n            }\n        }\n    }\n    return false;\n}\nclass Terrain {\n    quadSource;\n    reportMissing;\n    sections = new Map();\n    dirty = new Map();\n    marks = new Map();\n    air = new Set();\n    quadCache = new Map();\n    textures = null;\n    reportedFor = null;\n    reportedStates = new Uint8Array(65536);\n    reportedUnknown = new Set();\n    constructor(airStateIds, quadSource = block_models_js_1.modelQuads, reportMissing) {\n        this.quadSource = quadSource;\n        this.reportMissing = reportMissing;\n        for (const id of airStateIds) {\n            if (!Number.isInteger(id) || id < 0 || id > 65535)\n                throw new RangeError(\"Invalid air state ID\");\n            this.air.add(id);\n        }\n    }\n    replaceSection(position, states) {\n        if (position.length !== 3 || position.some(value => !Number.isInteger(value) || value < -2147483648 || value > 2147483647)) {\n            throw new RangeError(\"Expected signed 32-bit section coordinates\");\n        }\n        if (states !== null && states.length !== exports.SECTION_VOLUME) {\n            throw new RangeError(`Expected ${exports.SECTION_VOLUME} section states`);\n        }\n        const key = sectionKey(position);\n        const previous = this.sections.get(key);\n        if (previous && states?.every((state, i) => state === previous.states[i]))\n            return false;\n        const populated = states !== null && !states.every(id => this.air.has(id));\n        if (!populated && !previous)\n            return false;\n        if (populated) {\n            const storedPosition = previous?.position ?? [...position];\n            this.sections.set(key, { position: storedPosition, states: states.slice() });\n            this.dirty.set(key, storedPosition);\n        }\n        else {\n            this.sections.delete(key);\n            this.dirty.delete(key);\n        }\n        const markNeighbor = (step) => {\n            const key = sectionKey(offset(position, step));\n            const neighbor = this.sections.get(key);\n            if (neighbor && (!previous || !populated || boundaryChanged(previous.states, states, step))) {\n                this.dirty.set(key, neighbor.position);\n            }\n        };\n        for (const face of faces)\n            markNeighbor(face.step);\n        for (let dy = -1; dy <= 1; dy++)\n            for (let dz = -1; dz <= 1; dz++)\n                for (let dx = -1; dx <= 1; dx++) {\n                    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1)\n                        markNeighbor([dx, dy, dz]);\n                }\n        return true;\n    }\n    setTextures(source) {\n        if (this.textures === source)\n            return;\n        this.textures = source;\n        if (source && source !== this.reportedFor) {\n            this.reportedFor = source;\n            this.reportedStates.fill(0);\n            this.reportedUnknown.clear();\n        }\n        this.quadCache.clear();\n        this.markAllDirty();\n    }\n    // Nonzero cells are meshed with that value in the vertex mark byte; null clears the section's marks.\n    setMarks(position, marks) {\n        const key = sectionKey(position);\n        const previous = this.marks.get(key);\n        if (marks === null ? !previous : previous && marks.every((mark, i) => mark === previous[i]))\n            return;\n        if (marks === null)\n            this.marks.delete(key);\n        else\n            this.marks.set(key, marks.slice());\n        const section = this.sections.get(key);\n        if (section)\n            this.dirty.set(key, section.position);\n    }\n    clear() {\n        this.sections.clear();\n        this.dirty.clear();\n        this.marks.clear();\n    }\n    snapshot(position) {\n        const sections = [];\n        for (let dy = -1; dy <= 1; dy++)\n            for (let dz = -1; dz <= 1; dz++)\n                for (let dx = -1; dx <= 1; dx++) {\n                    const section = this.sections.get(sectionKey(offset(position, [dx, dy, dz])));\n                    if (section)\n                        sections.push(section);\n                }\n        return { air: [...this.air], sections, marks: this.marks.get(sectionKey(position)) ?? null, textures: this.textures };\n    }\n    snapshotCurrent(position, snapshot) {\n        const current = this.snapshot(position);\n        if (current.textures !== snapshot.textures || current.marks !== snapshot.marks\n            || current.sections.length !== snapshot.sections.length)\n            return false;\n        return current.sections.every((section, i) => {\n            const old = snapshot.sections[i];\n            if (section === old)\n                return true;\n            const [dx, dy, dz] = [0, 1, 2].map(axis => section.position[axis] - position[axis]);\n            if (dx === 0 && dy === 0 && dz === 0)\n                return false;\n            if (section.position.some((value, axis) => value !== old.position[axis]))\n                return false;\n            return !boundaryChanged(old.states, section.states, [-dx, -dy, -dz]);\n        });\n    }\n    markAllDirty() {\n        for (const [key, { position }] of this.sections)\n            this.dirty.set(key, position);\n    }\n    takeDirty() {\n        const positions = [...this.dirty.values()];\n        this.dirty.clear();\n        return positions;\n    }\n    stateAt(x, y, z) {\n        const section = this.sections.get(sectionKey([x >> 4, y >> 4, z >> 4]));\n        return section?.states[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];\n    }\n    solidAt(x, y, z) {\n        const state = this.stateAt(x, y, z);\n        return state !== undefined && !this.air.has(state);\n    }\n    opaqueAt(x, y, z) {\n        return this.isOpaque(this.stateAt(x, y, z));\n    }\n    isOpaque(state) {\n        return state !== undefined && !this.air.has(state)\n            && (this.textures?.modelFor?.(state) === undefined || this.textures?.opaqueFor?.(state) === true);\n    }\n    hides(model, adjacent, face, state, variant) {\n        if (adjacent === undefined || this.air.has(adjacent))\n            return false;\n        const adjacentModel = this.textures?.modelFor?.(adjacent);\n        if (this.isOpaque(adjacent))\n            return true;\n        if (adjacentModel !== model)\n            return false;\n        if (model !== \"pane\" && model !== \"bars\")\n            return model === \"glass\" || model === \"water\" || model === \"lava\";\n        if (state !== adjacent) {\n            const name = this.textures?.nameFor?.(state);\n            if (name === undefined || name !== this.textures?.nameFor?.(adjacent))\n                return false;\n        }\n        if (face === 2 || face === 3)\n            return true;\n        const adjacentVariant = this.textures?.variantFor?.(adjacent) ?? 0;\n        return Boolean((variant & paneConnectionBits[face]) && (adjacentVariant & paneConnectionBits[face ^ 1]));\n    }\n    quadsFor(model, variant) {\n        if (!Number.isFinite(variant))\n            return this.quadSource(model, 0);\n        const key = `${model}:${variant}`;\n        let quads = this.quadCache.get(key);\n        if (!quads) {\n            quads = this.quadSource(model, variant);\n            if (this.quadCache.size >= MAX_CACHED_MODELS)\n                this.quadCache.clear();\n            this.quadCache.set(key, quads);\n        }\n        return quads;\n    }\n    noteMissing(state, face) {\n        const { textures } = this;\n        if (!textures || !this.reportMissing || textures.invisibleFor?.(state))\n            return;\n        const tiles = textures.tilesFor(state);\n        const reason = tiles ? \"face-without-tile\" : \"no-atlas-entry\";\n        const bit = reason === \"no-atlas-entry\" ? 1 : 2;\n        if (Number.isInteger(state) && state >= 0 && state < 65536 && textures.registered?.(state) !== false) {\n            if (this.reportedStates[state] & bit)\n                return;\n            this.reportedStates[state] |= bit;\n        }\n        else {\n            const key = `${state}:${reason}`;\n            if (this.reportedUnknown.has(key) || this.reportedUnknown.size > exports.MAX_MISSING_REPORTS)\n                return;\n            this.reportedUnknown.add(key);\n            if (this.reportedUnknown.size > exports.MAX_MISSING_REPORTS) {\n                console.warn(`Missing block textures: more than ${exports.MAX_MISSING_REPORTS} unregistered state IDs; further reports suppressed`);\n                return;\n            }\n        }\n        const faces = tiles ? tiles.flatMap((tile, f) => tile < 0 ? [f] : []) : [];\n        this.reportMissing({ state, name: textures.nameFor?.(state), reason, faces: faces.length ? faces : [face] });\n    }\n    hasSection(key) {\n        return this.sections.has(key);\n    }\n    statesAt(key) {\n        return this.sections.get(key)?.states;\n    }\n    mesh(position, waterOnly = false) {\n        const section = this.sections.get(sectionKey(position));\n        if (!section)\n            return null;\n        const { states } = section;\n        const marks = this.marks.get(sectionKey(position));\n        let mark = 0;\n        const neighbors = faces.map(face => this.sections.get(sectionKey(offset(position, face.step)))?.states);\n        let bytes = new Uint8Array(1024 * exports.VERTEX_STRIDE);\n        let view = new DataView(bytes.buffer);\n        let length = 0;\n        const columns = this.textures?.columns ?? 1;\n        let current = -1;\n        const adjacentAt = (x, y, z, f) => {\n            const [dx, dy, dz] = faces[f].step;\n            const nx = x + dx, ny = y + dy, nz = z + dz;\n            const outside = nx < 0 || ny < 0 || nz < 0 || nx === exports.SECTION_SIZE || ny === exports.SECTION_SIZE || nz === exports.SECTION_SIZE;\n            return outside\n                ? neighbors[f]?.[cellIndex(nx & SECTION_MASK, ny & SECTION_MASK, nz & SECTION_MASK)]\n                : states[cellIndex(nx, ny, nz)];\n        };\n        const nearbySections = new Map();\n        const nearbyStateAt = (x, y, z) => {\n            const dx = x >> 4, dy = y >> 4, dz = z >> 4;\n            if ((dx | dy | dz) === 0)\n                return states[cellIndex(x, y, z)];\n            const key = dx + 3 * dy + 9 * dz;\n            if (!nearbySections.has(key)) {\n                nearbySections.set(key, this.sections.get(sectionKey(offset(position, [dx, dy, dz])))?.states);\n            }\n            return nearbySections.get(key)?.[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];\n        };\n        const ambientFor = (x, y, z, corners, face) => {\n            const axis = face >> 1;\n            const boundary = face % 2 === 0 ? 1 : 0;\n            if (![0, 1, 2, 3].every(i => corners[i * 3 + axis] === boundary))\n                return undefined;\n            const a = (axis + 1) % 3, b = (axis + 2) % 3;\n            const base = [x, y, z];\n            base[axis] += faces[face].step[axis];\n            const occludes = (da, db) => {\n                const sample = [...base];\n                sample[a] += da;\n                sample[b] += db;\n                return this.isOpaque(nearbyStateAt(sample[0], sample[1], sample[2]));\n            };\n            const levels = [];\n            for (const db of [-1, 1])\n                for (const da of [-1, 1]) {\n                    const sideA = occludes(da, 0), sideB = occludes(0, db);\n                    levels.push(sideA && sideB ? 0.4 : 1 - 0.2 * (Number(sideA) + Number(sideB) + Number(occludes(da, db))));\n                }\n            return [0, 1, 2, 3].map(i => {\n                const u = Math.max(0, Math.min(1, corners[i * 3 + a]));\n                const v = Math.max(0, Math.min(1, corners[i * 3 + b]));\n                return (levels[0] * (1 - u) + levels[1] * u) * (1 - v) + (levels[2] * (1 - u) + levels[3] * u) * v;\n            });\n        };\n        const emit = (x, y, z, corners, uv, order, color, tile, material, face, shadeFace, ambient = true) => {\n            if (length + order.length * exports.VERTEX_STRIDE > bytes.length) {\n                const larger = new Uint8Array(bytes.length * 2);\n                larger.set(bytes);\n                bytes = larger;\n                view = new DataView(bytes.buffer);\n            }\n            if (tile < 0)\n                this.noteMissing(current, face);\n            const tileX = tile < 0 ? exports.NO_TILE_BYTE : tile % columns;\n            const tileY = tile < 0 ? exports.NO_TILE_BYTE : Math.floor(tile / columns);\n            const directional = shadeFace === null ? 1 : exports.FACE_SHADE[shadeFace];\n            const ao = ambient && shadeFace !== null ? ambientFor(x, y, z, corners, shadeFace) : undefined;\n            if (ao && order === quadOrder && ao[0] + ao[2] > ao[1] + ao[3])\n                order = flippedQuadOrder;\n            for (const index of order) {\n                const cx = corners[index * 3], cy = corners[index * 3 + 1], cz = corners[index * 3 + 2];\n                view.setInt16(length, Math.round((x + cx) * exports.VERTEX_POSITION_SCALE), true);\n                view.setInt16(length + 2, Math.round((y + cy) * exports.VERTEX_POSITION_SCALE), true);\n                view.setInt16(length + 4, Math.round((z + cz) * exports.VERTEX_POSITION_SCALE), true);\n                bytes[length + 6] = color[0];\n                bytes[length + 7] = color[1];\n                bytes[length + 8] = color[2];\n                const [u, v] = uv ? [uv[index * 2], uv[index * 2 + 1]] : faceUv(face, cx, cy, cz);\n                bytes[length + 9] = Math.round(u * exports.VERTEX_UV_SCALE);\n                bytes[length + 10] = Math.round(v * exports.VERTEX_UV_SCALE);\n                bytes[length + 11] = tileX;\n                bytes[length + 12] = tileY;\n                bytes[length + 13] = material;\n                bytes[length + exports.SHADE_OFFSET] = shadeDarkness(directional * (ao?.[index] ?? 1));\n                bytes[length + exports.MARK_OFFSET] = mark;\n                length += exports.VERTEX_STRIDE;\n            }\n        };\n        for (let y = 0; y < exports.SECTION_SIZE; y++) {\n            for (let z = 0; z < exports.SECTION_SIZE; z++) {\n                for (let x = 0; x < exports.SECTION_SIZE; x++) {\n                    const state = states[cellIndex(x, y, z)];\n                    if (this.air.has(state))\n                        continue;\n                    current = state;\n                    mark = marks?.[cellIndex(x, y, z)] ?? 0;\n                    const model = this.textures?.modelFor?.(state);\n                    if ((model === \"water\") !== waterOnly)\n                        continue;\n                    const tiles = this.textures?.tilesFor(state);\n                    const variant = this.textures?.variantFor?.(state) ?? 0;\n                    const mesh = model === \"mesh\" ? this.textures?.meshes?.[variant] : undefined;\n                    const material = Number(mesh?.cutout || (model !== undefined && CUTOUT_MODELS.has(model)));\n                    if (model === \"water\" || model === \"lava\") {\n                        const coveredTop = this.isOpaque(adjacentAt(x, y, z, 2));\n                        const visible = faces.map((_, f) => !this.hides(model, adjacentAt(x, y, z, f), f, state, variant));\n                        if (!coveredTop && !visible.some(Boolean))\n                            continue;\n                        const { heights, flowUv } = (0, liquid_js_1.liquidSurface)(variant, (dx, dy, dz) => {\n                            const nearby = nearbyStateAt(x + dx, y + dy, z + dz);\n                            if (nearby === undefined || this.air.has(nearby))\n                                return liquid_js_1.EMPTY;\n                            return this.textures?.modelFor?.(nearby) === model ? (this.textures.variantFor?.(nearby) ?? 0) + 1 : liquid_js_1.BLOCKED;\n                        });\n                        if (coveredTop && heights.some(height => height < 1))\n                            visible[2] = true;\n                        const color = stateColor(state);\n                        for (let f = 0; f < faces.length; f++) {\n                            if (!visible[f])\n                                continue;\n                            const rotated = f === 2 && flowUv !== undefined;\n                            const flowing = rotated || (f !== 2 && f !== 3);\n                            const corners = faces[f].corners.map((value, i, coords) => {\n                                if (i % 3 !== 1 || value === 0)\n                                    return value;\n                                const cx = coords[i - 1], cz = coords[i + 1];\n                                return heights[cx === 0 ? cz : 3 - cz];\n                            });\n                            const tile = tiles?.[rotated ? 0 : f] ?? -1;\n                            emit(x, y, z, corners, rotated ? flowUv : undefined, quadOrder, color, tile, (0, liquid_js_1.liquidMaterial)(model, flowing, rotated), f, f, false);\n                        }\n                        continue;\n                    }\n                    if (model === \"cross\") {\n                        const color = stateColor(state);\n                        for (const corners of cross) {\n                            emit(x, y, z, corners, crossUv, doubleSidedOrder, color, tiles?.[0] ?? -1, material, 0, null);\n                        }\n                        continue;\n                    }\n                    if (model !== undefined && model !== \"leaves\" && model !== \"glass\" && (model !== \"mesh\" || mesh)) {\n                        const color = stateColor(state);\n                        for (const quad of mesh?.quads ?? this.quadsFor(model, variant)) {\n                            const { boundary } = quad;\n                            if (boundary !== undefined && this.hides(model, adjacentAt(x, y, z, boundary), boundary, state, variant))\n                                continue;\n                            emit(x, y, z, quad.corners, quad.uv, quad.doubleSided ? doubleSidedOrder : quadOrder, color, tiles?.[quad.face] ?? -1, material, quad.face, quad.doubleSided ? null : quadFace(quad.corners) ?? null);\n                        }\n                        continue;\n                    }\n                    let color;\n                    for (let f = 0; f < faces.length; f++) {\n                        if (this.hides(model, adjacentAt(x, y, z, f), f, state, variant))\n                            continue;\n                        color ??= stateColor(state);\n                        emit(x, y, z, faces[f].corners, undefined, cubeOrder, color, tiles?.[f] ?? -1, material, f, f);\n                    }\n                }\n            }\n        }\n        return length ? bytes.subarray(0, length) : null;\n    }\n}\nexports.Terrain = Terrain;\n  },\n  \"./protocol.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.minecraftVersions = void 0;\nexports.isProtocol = isProtocol;\nexports.packMismatchLabel = packMismatchLabel;\nexports.minecraftVersionList = minecraftVersionList;\nexports.minecraftVersions = { 775: \"26.1\", 776: \"26.2\", 777: \"26.3\", 778: \"26.4\", 779: \"26.4.1\" };\nfunction isProtocol(value) {\n    return typeof value === \"number\" && Object.hasOwn(exports.minecraftVersions, value);\n}\nfunction packMismatchLabel(protocol, packProtocol) {\n    const bot = exports.minecraftVersions[protocol];\n    const pack = isProtocol(packProtocol) ? exports.minecraftVersions[packProtocol] : `protocol ${packProtocol}`;\n    return `Texture pack is for ${pack}, bot is on ${bot}. Build a pack from the ${bot} client JAR.`;\n}\nfunction minecraftVersionList() {\n    const releases = Object.values(exports.minecraftVersions);\n    return releases.length > 1 ? `${releases.slice(0, -1).join(\", \")} or ${releases.at(-1)}` : releases.join(\"\");\n}\n  },\n  \"./liquid.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.EMPTY = exports.BLOCKED = exports.FLOW_TOP_UV_BIAS = exports.FLOW_TOP_MATERIAL_OFFSET = exports.FIRST_LIQUID_MATERIAL = exports.LIQUID_SPRITES = void 0;\nexports.liquidMaterial = liquidMaterial;\nexports.liquidHeight = liquidHeight;\nexports.liquidSurface = liquidSurface;\nexports.liquidFrameAt = liquidFrameAt;\nexports.LIQUID_SPRITES = [\"waterStill\", \"waterFlow\", \"lavaStill\", \"lavaFlow\"];\nexports.FIRST_LIQUID_MATERIAL = 2;\nexports.FLOW_TOP_MATERIAL_OFFSET = exports.LIQUID_SPRITES.length;\nexports.FLOW_TOP_UV_BIAS = 1;\nexports.BLOCKED = -1;\nexports.EMPTY = 0;\nconst SOURCE_HEIGHT = 8 / 9;\nconst cardinal = [[1, 0], [-1, 0], [0, 1], [0, -1]];\nconst topCorners = [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]];\nfunction liquidMaterial(kind, flowing, rotated) {\n    return exports.FIRST_LIQUID_MATERIAL + (kind === \"lava\" ? 2 : 0) + Number(flowing) + (rotated ? exports.FLOW_TOP_MATERIAL_OFFSET : 0);\n}\nfunction liquidHeight(level) {\n    return level >= 8 ? SOURCE_HEIGHT : (8 - level) / 9;\n}\nfunction averageCorner(center, x, z, diagonal) {\n    if (x === 1 || z === 1 || ((x > 0 || z > 0) && diagonal === 1))\n        return 1;\n    let sum = 0, weight = 0;\n    for (const h of [center, x, z, (x > 0 || z > 0) ? diagonal : exports.BLOCKED]) {\n        if (h < 0)\n            continue;\n        const w = h >= 0.8 ? 10 : 1;\n        sum += h * w;\n        weight += w;\n    }\n    return sum / weight;\n}\nfunction liquidSurface(level, sample) {\n    const own = liquidHeight(level);\n    const center = sample(0, 1, 0) > exports.EMPTY ? 1 : own;\n    const cell = (dx, dz) => {\n        const state = sample(dx, 0, dz);\n        if (state <= exports.EMPTY)\n            return state;\n        return sample(dx, 1, dz) > exports.EMPTY ? 1 : liquidHeight(state - 1);\n    };\n    const west = center === 1 ? 1 : cell(-1, 0);\n    const east = center === 1 ? 1 : cell(1, 0);\n    const north = center === 1 ? 1 : cell(0, -1);\n    const south = center === 1 ? 1 : cell(0, 1);\n    const corner = (x, z, sideX, sideZ) => center === 1 ? 1 : averageCorner(center, sideX, sideZ, cell(x, z));\n    const heights = [corner(-1, -1, west, north), corner(-1, 1, west, south),\n        corner(1, 1, east, south), corner(1, -1, east, north)];\n    let flowX = 0, flowZ = 0;\n    for (const [dx, dz] of cardinal) {\n        const adjacent = sample(dx, 0, dz);\n        let drop = 0;\n        if (adjacent > exports.EMPTY)\n            drop = own - liquidHeight(adjacent - 1);\n        else if (adjacent === exports.EMPTY) {\n            const below = sample(dx, -1, dz);\n            if (below > exports.EMPTY)\n                drop = own + SOURCE_HEIGHT - liquidHeight(below - 1);\n        }\n        flowX += dx * drop;\n        flowZ += dz * drop;\n    }\n    const length = Math.hypot(flowX, flowZ);\n    if (length < 1e-6)\n        return { heights, flowUv: undefined };\n    const x = flowX / length, z = flowZ / length;\n    const flowUv = topCorners.flatMap(([dx, dz]) => [\n        exports.FLOW_TOP_UV_BIAS + 0.5 + z * dx - x * dz,\n        exports.FLOW_TOP_UV_BIAS + 0.5 + x * dx + z * dz,\n    ]);\n    return { heights, flowUv };\n}\nfunction liquidFrameAt(frames, tick) {\n    const duration = frames.reduce((total, [, ticks]) => total + ticks, 0);\n    let offset = tick % duration;\n    for (const [tile, ticks] of frames) {\n        if (offset < ticks)\n            return { tile, remaining: ticks - offset };\n        offset -= ticks;\n    }\n    return { tile: frames[0][0], remaining: 1 };\n}\n  },\n  \"./pack-source.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.GUI_SPRITES = void 0;\nexports.readBounded = readBounded;\nexports.packLabel = packLabel;\nexports.parsePackSource = parsePackSource;\nexports.resolvePackSource = resolvePackSource;\nexports.GUI_SPRITES = [\n    \"crosshair\", \"heart_container\", \"heart_full\", \"heart_half\", \"food_empty\", \"food_full\", \"food_half\", \"hotbar\", \"hotbar_selection\",\n    \"inventory\", \"crafting_table\", \"furnace\", \"blast_furnace\", \"smoker\", \"chest_1\", \"chest_2\", \"chest_3\", \"chest_4\", \"chest_5\", \"chest_6\",\n    \"hopper\", \"brewing_stand\", \"anvil\", \"enchanting_table\", \"villager\",\n];\nconst MAX_DESCRIPTION_BYTES = 16 * 1024;\nconst LOCAL_BASE = \"/local-pack/\";\nconst CDN_BASE = /^https:\\/\\/cdn\\.jsdelivr\\.net\\/gh\\/RosegoldMC\\/rosegold-viewer-packs@([A-Za-z0-9._-]{1,40})\\/([0-9]{1,5})\\/(vanilla|ocd)\\/$/;\nconst FILE = /^(?:(?:atlas|entities)\\.(?:json|png)|gui\\/[a-z0-9_]{1,32}\\.png)$/;\nconst SRI = /^sha256-[A-Za-z0-9+/]{43}=$/;\nasync function readBounded(response, limit, what) {\n    if (!response.ok)\n        throw new Error(`HTTP ${response.status}`);\n    const declared = Number(response.headers.get(\"content-length\"));\n    if (Number.isFinite(declared) && declared > limit) {\n        await response.body?.cancel();\n        throw new Error(`${what} too large`);\n    }\n    if (!response.body)\n        return new Uint8Array(0);\n    const reader = response.body.getReader();\n    const chunks = [];\n    let total = 0;\n    for (;;) {\n        const { done, value } = await reader.read();\n        if (done)\n            break;\n        total += value.length;\n        if (total > limit) {\n            await reader.cancel();\n            throw new Error(`${what} too large`);\n        }\n        chunks.push(value);\n    }\n    const bytes = new Uint8Array(total);\n    let offset = 0;\n    for (const chunk of chunks) {\n        bytes.set(chunk, offset);\n        offset += chunk.length;\n    }\n    return bytes;\n}\nfunction packLabel(kind) {\n    return kind === \"local\" ? \"Local texture pack\" : kind === \"ocd\" ? \"oCd textures\" : \"Vanilla textures\";\n}\nfunction localSource(fetch) {\n    const init = { method: \"GET\", credentials: \"omit\", cache: \"no-store\", redirect: \"error\" };\n    return { kind: \"local\", key: null, file: (name, signal) => fetch(`${LOCAL_BASE}${name}`, { ...init, signal }) };\n}\nfunction parsePackSource(fetch, value, protocol) {\n    const root = value;\n    if (!root || typeof root !== \"object\" || Array.isArray(root))\n        throw new Error(\"Invalid pack description\");\n    if (Object.keys(root).length === 1 && root.local === LOCAL_BASE)\n        return localSource(fetch);\n    const { source, base, files } = root;\n    const match = typeof base === \"string\" ? CDN_BASE.exec(base) : null;\n    if (!match || root.protocol !== protocol || Number(match[2]) !== protocol || source !== match[3])\n        throw new Error(\"Invalid pack description\");\n    if (!files || typeof files !== \"object\" || Array.isArray(files))\n        throw new Error(\"Invalid pack description\");\n    const hashes = new Map();\n    for (const [name, integrity] of Object.entries(files)) {\n        if (!FILE.test(name) || typeof integrity !== \"string\" || !SRI.test(integrity))\n            throw new Error(\"Invalid pack description\");\n        hashes.set(name, integrity);\n    }\n    const url = base;\n    return {\n        kind: source,\n        version: match[1],\n        key: JSON.stringify([source, url, [...hashes].sort()]),\n        file(name, signal) {\n            const integrity = hashes.get(name);\n            if (!integrity)\n                return Promise.reject(new Error(`${name} is not in the pack index`));\n            return fetch(`${url}${name}`, { method: \"GET\", mode: \"cors\", credentials: \"omit\", redirect: \"error\", cache: \"default\", referrerPolicy: \"no-referrer\", integrity, signal });\n        },\n    };\n}\nasync function resolvePackSource(fetch, protocol, signal) {\n    const response = await fetch(`/pack.json?protocol=${protocol}`, { method: \"GET\", credentials: \"omit\", cache: \"no-store\", redirect: \"error\", signal });\n    if (response.status === 404) {\n        await response.body?.cancel();\n        return null;\n    }\n    const bytes = await readBounded(response, MAX_DESCRIPTION_BYTES, \"Pack description\");\n    return parsePackSource(fetch, JSON.parse(new TextDecoder(\"utf-8\", { fatal: true }).decode(bytes)), protocol);\n}\n  },\n  \"./block-models.js\": (require, exports) => {\n\"use strict\";\nObject.defineProperty(exports, \"__esModule\", { value: true });\nexports.modelQuads = modelQuads;\nconst directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];\nconst clockwise = [4, 5, 2, 3, 1, 0];\nfunction projectedUv(face, [x, y, z]) {\n    switch (face) {\n        case 0: return [16 - z, 16 - y];\n        case 1: return [z, 16 - y];\n        case 2: return [x, z];\n        case 3: return [x, 16 - z];\n        case 4: return [x, 16 - y];\n        default: return [16 - x, 16 - y];\n    }\n}\nfunction plane(face, [x, y, z], [X, Y, Z], rect, tile = face) {\n    const faceCorners = [\n        [[X, Y, Z], [X, y, Z], [X, y, z], [X, Y, z]],\n        [[x, Y, z], [x, y, z], [x, y, Z], [x, Y, Z]],\n        [[x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]],\n        [[x, y, Z], [x, y, z], [X, y, z], [X, y, Z]],\n        [[x, Y, Z], [x, y, Z], [X, y, Z], [X, Y, Z]],\n        [[X, Y, z], [X, y, z], [x, y, z], [x, Y, z]],\n    ];\n    const corners = faceCorners[face];\n    const uv = rect ? [rect[0], rect[1], rect[0], rect[3], rect[2], rect[3], rect[2], rect[1]]\n        : corners.flatMap(point => projectedUv(face, point));\n    const axis = face >> 1;\n    const boundary = corners[0][axis] === (face % 2 ? 0 : 16) ? face : undefined;\n    return { corners: corners.flat().map(value => value / 16), uv: uv.map(value => value / 16), face: tile, boundary };\n}\nfunction rotate(quad, turns) {\n    for (let turn = 0; turn < turns; turn++) {\n        const corners = [...quad.corners];\n        for (let i = 0; i < corners.length; i += 3) {\n            [corners[i], corners[i + 2]] = [1 - corners[i + 2], corners[i]];\n        }\n        const boundary = quad.boundary === undefined ? undefined : clockwise[quad.boundary];\n        quad = { ...quad, corners, face: clockwise[quad.face], boundary };\n    }\n    return quad;\n}\nfunction crop() {\n    const result = [];\n    const forward = [0, 0, 15, 16];\n    const reverse = [15, 0, 0, 16];\n    for (const at of [3, 13, 8]) {\n        result.push(plane(1, [at, -1, 0.5], [at, 15, 15.5], at === 3 ? forward : reverse));\n        result.push(plane(0, [at, -1, 0.5], [at, 15, 15.5], at === 3 ? reverse : forward));\n    }\n    for (const at of [3, 13, 8]) {\n        result.push(plane(5, [0.5, -1, at], [15.5, 15, at], at === 3 ? forward : reverse));\n        result.push(plane(4, [0.5, -1, at], [15.5, 15, at], at === 3 ? reverse : forward));\n    }\n    return result;\n}\nfunction fence(connections) {\n    const result = directions.map((_, face) => plane(face, [6, 0, 6], [10, 16, 10], face === 2 || face === 3 ? [4, 0, 8, 4] : [0, 0, 4, 16]));\n    for (let turn = 0; turn < 4; turn++) {\n        if ((connections & (1 << turn)) === 0)\n            continue;\n        for (const [y, v, u] of [[12, 0, 4], [6, 3, 6]]) {\n            const from = [7, y, 0], to = [9, y + 3, 6];\n            const northSlat = [\n                plane(0, from, to, [14, v, 8, v + 3]), plane(1, from, to, [8, v, 14, v + 3]),\n                plane(2, from, to, [u, 4, u + 2, 10]), plane(3, from, to, [u, 10, u + 2, 4]),\n                plane(5, from, to, [14, v, 16, v + 3]),\n            ];\n            result.push(...northSlat.map(quad => rotate(quad, turn)));\n        }\n    }\n    return result;\n}\nfunction pane(connections) {\n    const result = [plane(2, [7, 0, 7], [9, 16, 9], [7, 7, 9, 9]), plane(3, [7, 0, 7], [9, 16, 9], [7, 7, 9, 9])];\n    const post = [7, 0, 7], postEnd = [9, 16, 9];\n    for (let turn = 0; turn < 4; turn++) {\n        const alt = turn >= 2;\n        const turns = turn % 2;\n        const quads = [];\n        if (connections & (1 << turn)) {\n            const [from, to] = alt ? [[7, 0, 9], [9, 16, 16]] : [[7, 0, 0], [9, 16, 7]];\n            quads.push(plane(2, from, to, [7, 0, 9, 7]), plane(3, from, to, [7, 0, 9, 7]), plane(alt ? 4 : 5, from, to, [7, 0, 9, 16], 2), plane(1, from, to, alt ? [7, 0, 0, 16] : [16, 0, 9, 16]), plane(0, from, to, alt ? [0, 0, 7, 16] : [9, 0, 16, 16]));\n            result.push(...quads.map(quad => rotate(quad, turns)));\n        }\n        else {\n            const uv = turn === 1 || turn === 2 ? [7, 0, 9, 16] : [9, 0, 7, 16];\n            result.push(rotate(plane(5, post, postEnd, uv), turn));\n        }\n    }\n    return result;\n}\nfunction bars(connections) {\n    const open = (quad) => ({ ...quad, boundary: undefined });\n    // Vanilla's 0.001 inset rounds to zero on the terrain mesh's 1/32-block grid.\n    const ends = (from, to, down, up) => [0.5, 15.5].flatMap(y => [\n        plane(3, [from[0], y, from[2]], [to[0], y, to[2]], down), plane(2, [from[0], y, from[2]], [to[0], y, to[2]], up),\n    ]);\n    const sheets = (x, from, to, west, east) => [plane(1, [x, 0, from], [x, 16, to], west), plane(0, [x, 0, from], [x, 16, to], east)];\n    const result = ends([7, 0, 7], [9, 0, 9], [7, 7, 9, 9], [7, 7, 9, 9]);\n    const arms = [0, 1, 2, 3].filter(turn => connections & (1 << turn));\n    if (arms.length === 0) {\n        result.push(...sheets(8, 7, 9, [7, 0, 9, 16], [9, 0, 7, 16]), plane(5, [7, 0, 8], [9, 16, 8], [7, 0, 9, 16]), plane(4, [7, 0, 8], [9, 16, 8], [9, 0, 7, 16]));\n    }\n    for (let turn = 0; turn < 4; turn++) {\n        const quads = [];\n        const alt = turn >= 2;\n        if (arms.length === 1 && arms[0] === turn) {\n            const [near, far] = alt ? [7, 8] : [8, 9];\n            quads.push(...sheets(8, near, far, alt ? [8, 0, 9, 16] : [8, 0, 7, 16], alt ? [9, 0, 8, 16] : [7, 0, 8, 16]));\n            const at = alt ? 7 : 9;\n            quads.push(plane(5, [7, 0, at], [9, 16, at], alt ? [7, 0, 9, 16] : [9, 0, 7, 16]), plane(4, [7, 0, at], [9, 16, at], alt ? [9, 0, 7, 16] : [7, 0, 9, 16]));\n        }\n        if (connections & (1 << turn)) {\n            if (alt) {\n                quads.push(...sheets(8, 8, 16, [8, 0, 0, 16], [0, 0, 8, 16]), plane(4, [7, 0, 9], [9, 16, 16], [7, 0, 9, 16]), open(plane(3, [7, 0, 9], [9, 16, 16], [9, 9, 7, 16])), open(plane(2, [7, 0, 9], [9, 16, 16], [7, 9, 9, 16])), ...ends([7, 0, 9], [9, 0, 16], [9, 9, 7, 16], [7, 9, 9, 16]));\n            }\n            else {\n                quads.push(...sheets(8, 0, 8, [16, 0, 8, 16], [8, 0, 16, 16]), plane(5, [7, 0, 0], [9, 16, 7], [7, 0, 9, 16]), ...ends([7, 0, 0], [9, 0, 7], [9, 0, 7, 7], [7, 0, 9, 7]));\n            }\n        }\n        result.push(...quads.map(quad => rotate(quad, turn % 2)));\n    }\n    return result;\n}\nfunction composter(level) {\n    const fill = level === 0 ? 2 : Math.min(2 * level + 1, 15);\n    return [\n        plane(0, [0, 0, 0], [16, 16, 16]), plane(1, [0, 0, 0], [16, 16, 16], undefined, 0),\n        plane(4, [0, 0, 0], [16, 16, 16]), plane(5, [0, 0, 0], [16, 16, 16]),\n        plane(3, [0, 0, 0], [16, 16, 16]),\n        plane(2, [0, 0, 0], [2, 16, 16]), plane(2, [14, 0, 0], [16, 16, 16]),\n        plane(2, [2, 0, 0], [14, 16, 2]), plane(2, [2, 0, 14], [14, 16, 16]),\n        plane(0, [2, fill, 2], [2, 16, 14]), plane(1, [14, fill, 2], [14, 16, 14], undefined, 0),\n        plane(4, [2, fill, 2], [14, 16, 2]), plane(5, [2, fill, 14], [14, 16, 14]),\n        plane(2, [2, fill, 2], [14, fill, 14], undefined, level === 0 ? 3 : 1),\n    ];\n}\nfunction lantern(hanging) {\n    const result = directions.map((_, face) => plane(face, [5, hanging, 5], [11, 7 + hanging, 11], face === 2 || face === 3 ? [0, 9, 6, 15] : [0, 2, 6, 9]));\n    const cap = [0, 1, 2, 4, 5].map(face => plane(face, [6, 7 + hanging, 6], [10, 9 + hanging, 10], face === 2 ? [1, 10, 5, 14] : [1, 0, 5, 2]));\n    const a0 = hanging ? 11 : 9, a1 = hanging ? 15 : 11;\n    const b0 = hanging ? 10 : 9, b1 = hanging ? 16 : 11;\n    const aV = hanging ? 5 : 3, bV = hanging ? 6 : 10;\n    const handle = [\n        plane(4, [6.5, a0, 8], [9.5, a1, 8], [11, 1, 14, aV]),\n        plane(5, [6.5, a0, 8], [9.5, a1, 8], [14, 1, 11, aV]),\n        plane(0, [8, b0, 6.5], [8, b1, 9.5], [11, bV, 14, 12]),\n        plane(1, [8, b0, 6.5], [8, b1, 9.5], [14, bV, 11, 12]),\n    ].map(quad => {\n        const corners = [...quad.corners];\n        for (let i = 0; i < corners.length; i += 3) {\n            const x = Math.sign(corners[i] - 0.5), z = Math.sign(corners[i + 2] - 0.5);\n            corners[i] = (8 + x + z) / 16;\n            corners[i + 2] = (8 - x + z) / 16;\n        }\n        return { ...quad, corners };\n    });\n    return [...result, ...cap, ...handle];\n}\nfunction torch() {\n    return directions.map((_, face) => plane(face, [7, 0, 7], [9, 10, 9], face === 2 ? [7, 6, 9, 8] : face === 3 ? [7, 13, 9, 15] : [7, 6, 9, 16]));\n}\nconst railTurns = [0, 1, 1, 3, 0, 2, 0, 1, 2, 3];\nfunction rail(shape) {\n    const base = plane(2, [0, 0.5, 0], [16, 0.5, 16]);\n    const corners = [...base.corners];\n    if (shape >= 2 && shape <= 5) {\n        for (let i = 0; i < corners.length; i += 3)\n            corners[i + 1] += 1 - corners[i + 2];\n    }\n    return [rotate({ ...base, corners, doubleSided: true }, railTurns[shape])];\n}\nfunction stairs(variant) {\n    const facing = variant % 4, slabY = (variant >> 2) % 2, shape = variant >> 3;\n    const occupied = (x, y, z) => {\n        if (x < 0 || x > 1 || y < 0 || y > 1 || z < 0 || z > 1)\n            return false;\n        if (y === slabY)\n            return true;\n        const forward = [z === 0, z === 1, x === 0, x === 1][facing];\n        const left = [x === 0, x === 1, z === 1, z === 0][facing];\n        switch (shape) {\n            case 1: return forward || left;\n            case 2: return forward || !left;\n            case 3: return forward && left;\n            case 4: return forward && !left;\n            default: return forward;\n        }\n    };\n    const result = [];\n    for (let x = 0; x < 2; x++)\n        for (let y = 0; y < 2; y++)\n            for (let z = 0; z < 2; z++) {\n                if (!occupied(x, y, z))\n                    continue;\n                directions.forEach(([dx, dy, dz], face) => {\n                    if (!occupied(x + dx, y + dy, z + dz)) {\n                        result.push(plane(face, [8 * x, 8 * y, 8 * z], [8 * (x + 1), 8 * (y + 1), 8 * (z + 1)]));\n                    }\n                });\n            }\n    return result;\n}\nconst models = new Map([\n    [\"crop\", [crop()]],\n    [\"fence\", Array.from({ length: 16 }, (_, i) => fence(i))],\n    [\"pane\", Array.from({ length: 16 }, (_, i) => pane(i))],\n    [\"bars\", Array.from({ length: 16 }, (_, i) => bars(i))],\n    [\"composter\", Array.from({ length: 9 }, (_, i) => composter(i))],\n    [\"lantern\", [lantern(0), lantern(1)]],\n    [\"torch\", [torch()]],\n    [\"rail\", railTurns.map((_, i) => rail(i))],\n    [\"stairs\", Array.from({ length: 40 }, (_, i) => stairs(i))],\n]);\nconst empty = [];\nfunction modelQuads(model, variant) {\n    return Number.isInteger(variant) ? models.get(model)?.[variant] ?? empty : empty;\n}\n  },\n};\nconst loaded = new Map();\nfunction require(name) {\n  if (!loaded.has(name)) {\n    const exports = {};\n    loaded.set(name, exports);\n    modules[name](require, exports);\n  }\n  return loaded.get(name);\n}\nrequire(\"./mesh-worker.js\");\n})();\n";
  },
  "./mesh-worker-protocol.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeTextures = serializeTextures;
exports.restoreTextures = restoreTextures;
exports.meshRequest = meshRequest;
const atlas_js_1 = require("./atlas.js");
const terrain_js_1 = require("./terrain.js");
function serializeTextures(source) {
    if (source.lookupData)
        return { columns: source.columns, meshes: source.meshes, lookupData: source.lookupData };
    return {
        columns: source.columns,
        meshes: source.meshes,
        states: Array.from({ length: 65536 }, (_, state) => ({
            tiles: source.tilesFor(state), model: source.modelFor?.(state), variant: source.variantFor?.(state) ?? 0,
            name: source.nameFor?.(state), invisible: source.invisibleFor?.(state) ?? false,
            opaque: source.opaqueFor?.(state) ?? false, registered: source.registered?.(state) ?? true,
        })),
    };
}
function restoreTextures(source) {
    if (!source)
        return null;
    if (source.lookupData)
        return { columns: source.columns, meshes: source.meshes, ...(0, atlas_js_1.lookupsFromData)(source.lookupData) };
    const states = source.states ?? [];
    return {
        columns: source.columns, meshes: source.meshes,
        tilesFor: state => states[state]?.tiles,
        modelFor: state => states[state]?.model,
        variantFor: state => states[state]?.variant ?? 0,
        nameFor: state => states[state]?.name,
        invisibleFor: state => states[state]?.invisible ?? false,
        opaqueFor: state => states[state]?.opaque ?? false,
        registered: state => states[state]?.registered ?? false,
    };
}
function meshRequest(request, textures) {
    const started = performance.now();
    const missing = [];
    const terrain = new terrain_js_1.Terrain(request.snapshot.air, undefined, value => missing.push(value));
    terrain.setTextures(textures);
    for (const section of request.snapshot.sections)
        terrain.replaceSection(section.position, section.states);
    terrain.setMarks(request.position, request.snapshot.marks);
    const vertices = [terrain.mesh(request.position), terrain.mesh(request.position, true)];
    return { id: request.id, vertices, cpuMs: performance.now() - started, missing };
}
  },
  "./block-models.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.modelQuads = modelQuads;
const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const clockwise = [4, 5, 2, 3, 1, 0];
function projectedUv(face, [x, y, z]) {
    switch (face) {
        case 0: return [16 - z, 16 - y];
        case 1: return [z, 16 - y];
        case 2: return [x, z];
        case 3: return [x, 16 - z];
        case 4: return [x, 16 - y];
        default: return [16 - x, 16 - y];
    }
}
function plane(face, [x, y, z], [X, Y, Z], rect, tile = face) {
    const faceCorners = [
        [[X, Y, Z], [X, y, Z], [X, y, z], [X, Y, z]],
        [[x, Y, z], [x, y, z], [x, y, Z], [x, Y, Z]],
        [[x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]],
        [[x, y, Z], [x, y, z], [X, y, z], [X, y, Z]],
        [[x, Y, Z], [x, y, Z], [X, y, Z], [X, Y, Z]],
        [[X, Y, z], [X, y, z], [x, y, z], [x, Y, z]],
    ];
    const corners = faceCorners[face];
    const uv = rect ? [rect[0], rect[1], rect[0], rect[3], rect[2], rect[3], rect[2], rect[1]]
        : corners.flatMap(point => projectedUv(face, point));
    const axis = face >> 1;
    const boundary = corners[0][axis] === (face % 2 ? 0 : 16) ? face : undefined;
    return { corners: corners.flat().map(value => value / 16), uv: uv.map(value => value / 16), face: tile, boundary };
}
function rotate(quad, turns) {
    for (let turn = 0; turn < turns; turn++) {
        const corners = [...quad.corners];
        for (let i = 0; i < corners.length; i += 3) {
            [corners[i], corners[i + 2]] = [1 - corners[i + 2], corners[i]];
        }
        const boundary = quad.boundary === undefined ? undefined : clockwise[quad.boundary];
        quad = { ...quad, corners, face: clockwise[quad.face], boundary };
    }
    return quad;
}
function crop() {
    const result = [];
    const forward = [0, 0, 15, 16];
    const reverse = [15, 0, 0, 16];
    for (const at of [3, 13, 8]) {
        result.push(plane(1, [at, -1, 0.5], [at, 15, 15.5], at === 3 ? forward : reverse));
        result.push(plane(0, [at, -1, 0.5], [at, 15, 15.5], at === 3 ? reverse : forward));
    }
    for (const at of [3, 13, 8]) {
        result.push(plane(5, [0.5, -1, at], [15.5, 15, at], at === 3 ? forward : reverse));
        result.push(plane(4, [0.5, -1, at], [15.5, 15, at], at === 3 ? reverse : forward));
    }
    return result;
}
function fence(connections) {
    const result = directions.map((_, face) => plane(face, [6, 0, 6], [10, 16, 10], face === 2 || face === 3 ? [4, 0, 8, 4] : [0, 0, 4, 16]));
    for (let turn = 0; turn < 4; turn++) {
        if ((connections & (1 << turn)) === 0)
            continue;
        for (const [y, v, u] of [[12, 0, 4], [6, 3, 6]]) {
            const from = [7, y, 0], to = [9, y + 3, 6];
            const northSlat = [
                plane(0, from, to, [14, v, 8, v + 3]), plane(1, from, to, [8, v, 14, v + 3]),
                plane(2, from, to, [u, 4, u + 2, 10]), plane(3, from, to, [u, 10, u + 2, 4]),
                plane(5, from, to, [14, v, 16, v + 3]),
            ];
            result.push(...northSlat.map(quad => rotate(quad, turn)));
        }
    }
    return result;
}
function pane(connections) {
    const result = [plane(2, [7, 0, 7], [9, 16, 9], [7, 7, 9, 9]), plane(3, [7, 0, 7], [9, 16, 9], [7, 7, 9, 9])];
    const post = [7, 0, 7], postEnd = [9, 16, 9];
    for (let turn = 0; turn < 4; turn++) {
        const alt = turn >= 2;
        const turns = turn % 2;
        const quads = [];
        if (connections & (1 << turn)) {
            const [from, to] = alt ? [[7, 0, 9], [9, 16, 16]] : [[7, 0, 0], [9, 16, 7]];
            quads.push(plane(2, from, to, [7, 0, 9, 7]), plane(3, from, to, [7, 0, 9, 7]), plane(alt ? 4 : 5, from, to, [7, 0, 9, 16], 2), plane(1, from, to, alt ? [7, 0, 0, 16] : [16, 0, 9, 16]), plane(0, from, to, alt ? [0, 0, 7, 16] : [9, 0, 16, 16]));
            result.push(...quads.map(quad => rotate(quad, turns)));
        }
        else {
            const uv = turn === 1 || turn === 2 ? [7, 0, 9, 16] : [9, 0, 7, 16];
            result.push(rotate(plane(5, post, postEnd, uv), turn));
        }
    }
    return result;
}
function bars(connections) {
    const open = (quad) => ({ ...quad, boundary: undefined });
    // Vanilla's 0.001 inset rounds to zero on the terrain mesh's 1/32-block grid.
    const ends = (from, to, down, up) => [0.5, 15.5].flatMap(y => [
        plane(3, [from[0], y, from[2]], [to[0], y, to[2]], down), plane(2, [from[0], y, from[2]], [to[0], y, to[2]], up),
    ]);
    const sheets = (x, from, to, west, east) => [plane(1, [x, 0, from], [x, 16, to], west), plane(0, [x, 0, from], [x, 16, to], east)];
    const result = ends([7, 0, 7], [9, 0, 9], [7, 7, 9, 9], [7, 7, 9, 9]);
    const arms = [0, 1, 2, 3].filter(turn => connections & (1 << turn));
    if (arms.length === 0) {
        result.push(...sheets(8, 7, 9, [7, 0, 9, 16], [9, 0, 7, 16]), plane(5, [7, 0, 8], [9, 16, 8], [7, 0, 9, 16]), plane(4, [7, 0, 8], [9, 16, 8], [9, 0, 7, 16]));
    }
    for (let turn = 0; turn < 4; turn++) {
        const quads = [];
        const alt = turn >= 2;
        if (arms.length === 1 && arms[0] === turn) {
            const [near, far] = alt ? [7, 8] : [8, 9];
            quads.push(...sheets(8, near, far, alt ? [8, 0, 9, 16] : [8, 0, 7, 16], alt ? [9, 0, 8, 16] : [7, 0, 8, 16]));
            const at = alt ? 7 : 9;
            quads.push(plane(5, [7, 0, at], [9, 16, at], alt ? [7, 0, 9, 16] : [9, 0, 7, 16]), plane(4, [7, 0, at], [9, 16, at], alt ? [9, 0, 7, 16] : [7, 0, 9, 16]));
        }
        if (connections & (1 << turn)) {
            if (alt) {
                quads.push(...sheets(8, 8, 16, [8, 0, 0, 16], [0, 0, 8, 16]), plane(4, [7, 0, 9], [9, 16, 16], [7, 0, 9, 16]), open(plane(3, [7, 0, 9], [9, 16, 16], [9, 9, 7, 16])), open(plane(2, [7, 0, 9], [9, 16, 16], [7, 9, 9, 16])), ...ends([7, 0, 9], [9, 0, 16], [9, 9, 7, 16], [7, 9, 9, 16]));
            }
            else {
                quads.push(...sheets(8, 0, 8, [16, 0, 8, 16], [8, 0, 16, 16]), plane(5, [7, 0, 0], [9, 16, 7], [7, 0, 9, 16]), ...ends([7, 0, 0], [9, 0, 7], [9, 0, 7, 7], [7, 0, 9, 7]));
            }
        }
        result.push(...quads.map(quad => rotate(quad, turn % 2)));
    }
    return result;
}
function composter(level) {
    const fill = level === 0 ? 2 : Math.min(2 * level + 1, 15);
    return [
        plane(0, [0, 0, 0], [16, 16, 16]), plane(1, [0, 0, 0], [16, 16, 16], undefined, 0),
        plane(4, [0, 0, 0], [16, 16, 16]), plane(5, [0, 0, 0], [16, 16, 16]),
        plane(3, [0, 0, 0], [16, 16, 16]),
        plane(2, [0, 0, 0], [2, 16, 16]), plane(2, [14, 0, 0], [16, 16, 16]),
        plane(2, [2, 0, 0], [14, 16, 2]), plane(2, [2, 0, 14], [14, 16, 16]),
        plane(0, [2, fill, 2], [2, 16, 14]), plane(1, [14, fill, 2], [14, 16, 14], undefined, 0),
        plane(4, [2, fill, 2], [14, 16, 2]), plane(5, [2, fill, 14], [14, 16, 14]),
        plane(2, [2, fill, 2], [14, fill, 14], undefined, level === 0 ? 3 : 1),
    ];
}
function lantern(hanging) {
    const result = directions.map((_, face) => plane(face, [5, hanging, 5], [11, 7 + hanging, 11], face === 2 || face === 3 ? [0, 9, 6, 15] : [0, 2, 6, 9]));
    const cap = [0, 1, 2, 4, 5].map(face => plane(face, [6, 7 + hanging, 6], [10, 9 + hanging, 10], face === 2 ? [1, 10, 5, 14] : [1, 0, 5, 2]));
    const a0 = hanging ? 11 : 9, a1 = hanging ? 15 : 11;
    const b0 = hanging ? 10 : 9, b1 = hanging ? 16 : 11;
    const aV = hanging ? 5 : 3, bV = hanging ? 6 : 10;
    const handle = [
        plane(4, [6.5, a0, 8], [9.5, a1, 8], [11, 1, 14, aV]),
        plane(5, [6.5, a0, 8], [9.5, a1, 8], [14, 1, 11, aV]),
        plane(0, [8, b0, 6.5], [8, b1, 9.5], [11, bV, 14, 12]),
        plane(1, [8, b0, 6.5], [8, b1, 9.5], [14, bV, 11, 12]),
    ].map(quad => {
        const corners = [...quad.corners];
        for (let i = 0; i < corners.length; i += 3) {
            const x = Math.sign(corners[i] - 0.5), z = Math.sign(corners[i + 2] - 0.5);
            corners[i] = (8 + x + z) / 16;
            corners[i + 2] = (8 - x + z) / 16;
        }
        return { ...quad, corners };
    });
    return [...result, ...cap, ...handle];
}
function torch() {
    return directions.map((_, face) => plane(face, [7, 0, 7], [9, 10, 9], face === 2 ? [7, 6, 9, 8] : face === 3 ? [7, 13, 9, 15] : [7, 6, 9, 16]));
}
const railTurns = [0, 1, 1, 3, 0, 2, 0, 1, 2, 3];
function rail(shape) {
    const base = plane(2, [0, 0.5, 0], [16, 0.5, 16]);
    const corners = [...base.corners];
    if (shape >= 2 && shape <= 5) {
        for (let i = 0; i < corners.length; i += 3)
            corners[i + 1] += 1 - corners[i + 2];
    }
    return [rotate({ ...base, corners, doubleSided: true }, railTurns[shape])];
}
function stairs(variant) {
    const facing = variant % 4, slabY = (variant >> 2) % 2, shape = variant >> 3;
    const occupied = (x, y, z) => {
        if (x < 0 || x > 1 || y < 0 || y > 1 || z < 0 || z > 1)
            return false;
        if (y === slabY)
            return true;
        const forward = [z === 0, z === 1, x === 0, x === 1][facing];
        const left = [x === 0, x === 1, z === 1, z === 0][facing];
        switch (shape) {
            case 1: return forward || left;
            case 2: return forward || !left;
            case 3: return forward && left;
            case 4: return forward && !left;
            default: return forward;
        }
    };
    const result = [];
    for (let x = 0; x < 2; x++)
        for (let y = 0; y < 2; y++)
            for (let z = 0; z < 2; z++) {
                if (!occupied(x, y, z))
                    continue;
                directions.forEach(([dx, dy, dz], face) => {
                    if (!occupied(x + dx, y + dy, z + dz)) {
                        result.push(plane(face, [8 * x, 8 * y, 8 * z], [8 * (x + 1), 8 * (y + 1), 8 * (z + 1)]));
                    }
                });
            }
    return result;
}
const models = new Map([
    ["crop", [crop()]],
    ["fence", Array.from({ length: 16 }, (_, i) => fence(i))],
    ["pane", Array.from({ length: 16 }, (_, i) => pane(i))],
    ["bars", Array.from({ length: 16 }, (_, i) => bars(i))],
    ["composter", Array.from({ length: 9 }, (_, i) => composter(i))],
    ["lantern", [lantern(0), lantern(1)]],
    ["torch", [torch()]],
    ["rail", railTurns.map((_, i) => rail(i))],
    ["stairs", Array.from({ length: 40 }, (_, i) => stairs(i))],
]);
const empty = [];
function modelQuads(model, variant) {
    return Number.isInteger(variant) ? models.get(model)?.[variant] ?? empty : empty;
}
  },
  "./entity-state.js": (require, exports) => {
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EntityStore = exports.SNAP_DISTANCE = exports.INTERPOLATION_MS = exports.MAX_ENTITIES = void 0;
exports.sanitizeEntity = sanitizeEntity;
const entity_geometry_js_1 = require("./entity-geometry.js");
exports.MAX_ENTITIES = 256;
exports.INTERPOLATION_MS = 100;
exports.SNAP_DISTANCE = 8;
const MAX_COORDINATE = 30_000_000;
const TICK_MS = 50;
function finite(value, limit) {
    return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
}
function sanitizeEntity(value) {
    if (!value || typeof value !== "object")
        return null;
    const e = value;
    const { id, kind } = e;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 0)
        return null;
    if (typeof kind !== "string" || !entity_geometry_js_1.SUPPORTED_KINDS.includes(kind))
        return null;
    if (!finite(e.x, MAX_COORDINATE) || !finite(e.y, MAX_COORDINATE) || !finite(e.z, MAX_COORDINATE))
        return null;
    if (!finite(e.yaw, 1e6) || !finite(e.pitch, 1e6))
        return null;
    const clean = { id, kind: kind, x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: Math.max(-90, Math.min(90, e.pitch)) };
    if (e.headYaw !== undefined) {
        if (!finite(e.headYaw, 1e6))
            return null;
        clean.headYaw = e.headYaw;
    }
    if (kind === "item") {
        if (typeof e.item !== "string" || !/^[a-z0-9_]{1,64}$/.test(e.item))
            return null;
        const count = e.count ?? 1;
        if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || count > 999)
            return null;
        clean.item = e.item;
        clean.count = count;
    }
    if (e.color !== undefined) {
        if (typeof e.color !== "number" || !Number.isInteger(e.color) || e.color < 0 || e.color > 15)
            return null;
        clean.color = e.color;
    }
    if (e.skin !== undefined) {
        if (typeof e.skin !== "string" || !/^[0-9a-f-]{1,64}$/.test(e.skin))
            return null;
        clean.skin = e.skin;
    }
    if (e.slim !== undefined) {
        if (typeof e.slim !== "boolean")
            return null;
        clean.slim = e.slim;
    }
    return clean;
}
function wrap(degrees) {
    const r = ((degrees + 180) % 360 + 360) % 360 - 180;
    return r;
}
function lerpAngle(a, b, t) {
    return a + wrap(b - a) * t;
}
function poseOf(state) {
    return { x: state.x, y: state.y, z: state.z, yaw: state.yaw, pitch: state.pitch, headYaw: state.headYaw ?? state.yaw };
}
class EntityStore {
    clock;
    entities = new Map();
    constructor(clock = () => performance.now()) {
        this.clock = clock;
    }
    get size() {
        return this.entities.size;
    }
    animating(itemVisible = () => true) {
        for (const { state, from, to, start, lastSample, amount } of this.entities.values()) {
            if (state.kind === "item" ? itemVisible(to.x, to.y, to.z) : false)
                return true;
            if (amount >= 0.01 || (from !== to && lastSample < start + exports.INTERPOLATION_MS))
                return true;
        }
        return false;
    }
    clear() {
        this.entities.clear();
    }
    ids() {
        return [...this.entities.keys()];
    }
    remove(ids) {
        for (const id of ids)
            this.entities.delete(id);
    }
    // Lifetime belongs to the feed: a full snapshot replaces the set, and an epoch reset or detach clears it.
    replaceAll(list) {
        const states = [];
        const seen = new Set();
        for (const raw of list) {
            const state = sanitizeEntity(raw);
            if (state && !seen.has(state.id)) {
                seen.add(state.id);
                states.push(state);
            }
        }
        for (const id of [...this.entities.keys()])
            if (!seen.has(id))
                this.entities.delete(id);
        this.apply(states);
    }
    upsert(list) {
        const states = [];
        for (const raw of list) {
            const state = sanitizeEntity(raw);
            if (state)
                states.push(state);
        }
        this.apply(states);
    }
    skinKeys() {
        const keys = new Set();
        for (const { state } of this.entities.values())
            if (state.skin)
                keys.add(state.skin);
        return keys;
    }
    apply(states) {
        const now = this.clock();
        for (const state of states) {
            const existing = this.entities.get(state.id);
            if (!existing && this.entities.size >= exports.MAX_ENTITIES)
                continue;
            const target = poseOf(state);
            if (!existing) {
                this.entities.set(state.id, { state, from: target, to: target, start: now, born: now, last: null, lastSample: now, swing: 0, amount: 0 });
                continue;
            }
            const previous = existing.to;
            if (state.kind === existing.state.kind && target.x === previous.x && target.y === previous.y && target.z === previous.z &&
                target.yaw === previous.yaw && target.pitch === previous.pitch && target.headYaw === previous.headYaw) {
                existing.state = state;
                continue;
            }
            const shown = this.pose(existing, now);
            const jump = Math.hypot(target.x - shown.x, target.y - shown.y, target.z - shown.z);
            existing.from = state.kind !== existing.state.kind || jump > exports.SNAP_DISTANCE ? target : shown;
            if (existing.from === target)
                existing.last = null;
            existing.to = target;
            existing.start = now;
            existing.state = state;
        }
    }
    pose(entity, now) {
        const t = Math.max(0, Math.min(1, (now - entity.start) / exports.INTERPOLATION_MS));
        const { from, to } = entity;
        return {
            x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t,
            yaw: lerpAngle(from.yaw, to.yaw, t), pitch: from.pitch + (to.pitch - from.pitch) * t, headYaw: lerpAngle(from.headYaw, to.headYaw, t),
        };
    }
    sample() {
        const now = this.clock();
        const out = [];
        for (const entity of this.entities.values()) {
            const pose = this.pose(entity, now);
            if (entity.last) {
                const ticks = Math.max(0.2, (now - entity.lastSample) / TICK_MS);
                const speed = Math.hypot(pose.x - entity.last.x, pose.z - entity.last.z) / ticks;
                const amount = Math.min(speed * 4, 1);
                entity.amount += (amount - entity.amount) * 0.4;
                entity.swing += amount * ticks;
            }
            entity.last = pose;
            entity.lastSample = now;
            out.push({ ...entity.state, ...pose, age: (now - entity.born) / TICK_MS, swing: entity.swing, amount: entity.amount < 0.01 ? 0 : entity.amount });
        }
        return out;
    }
}
exports.EntityStore = EntityStore;
  },
};
const loaded = new Map();
function require(name) {
  if (!loaded.has(name)) {
    const exports = {};
    loaded.set(name, exports);
    modules[name](require, exports);
  }
  return loaded.get(name);
}
require("./viewer.js");
})();
