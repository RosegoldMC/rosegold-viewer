import type { Mode } from "./control.js";
import type { FeedStatus } from "./feed.js";
import type { ControlView } from "./viewer-control.js";

const storageKey = "rosegold-viewer.watch";
const overlays = ["hud", "chat", "cues"] as const;
const modes: Record<Mode, string> = { view: "Watching", idle: "Watching", pause: "Paused", inventory: "Inventory", play: "Manual" };

export class ViewerShell {
  private readonly toggle = document.querySelector<HTMLButtonElement>("#view-toggle")!;
  private readonly panel = document.querySelector<HTMLElement>("#view-panel")!;
  private readonly label = document.querySelector<HTMLOutputElement>("#mode-label")!;
  private readonly scene = document.querySelector<HTMLOutputElement>("#scene-status")!;
  private readonly error = document.querySelector<HTMLOutputElement>("#pair-error")!;
  private readonly secret = document.querySelector<HTMLInputElement>("#secret")!;
  private readonly choices = overlays.map(name => document.querySelector<HTMLInputElement>(`#show-${name}`)!);
  private mode: Mode = "view";
  private ready = false;
  private presented = false;
  private epoch: number | null = null;
  private rendererReady = true;

  constructor() {
    let saved: unknown;
    try { saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "null"); } catch {}
    this.choices.forEach((choice, i) => {
      choice.checked = !Array.isArray(saved) || !saved.includes(overlays[i]);
      choice.addEventListener("change", () => this.save());
    });
    this.toggle.addEventListener("click", () => this.open(!!this.panel.hidden));
    document.querySelector("#view-close")!.addEventListener("click", () => this.open(false));
    document.querySelector("#view-reset")!.addEventListener("click", () => {
      for (const choice of this.choices) choice.checked = true;
      this.save();
    });
    this.secret.addEventListener("input", () => this.pairError(""));
    document.addEventListener("pointerdown", event => {
      if (!this.panel.hidden && !this.panel.contains(event.target as Node) && !this.toggle.contains(event.target as Node)) this.open(false, false);
    });
    this.panel.addEventListener("focusout", event => {
      if (event.relatedTarget instanceof Node && !this.panel.contains(event.relatedTarget) && event.relatedTarget !== this.toggle) this.open(false, false);
    });
    this.panel.hidden = true;
    this.setMode("view");
  }

  private open(open: boolean, focus = true): void {
    this.panel.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open));
    if (focus) (open ? this.choices[0] : this.toggle).focus();
  }

  private save(): void {
    const hidden = overlays.filter((_, i) => !this.choices[i].checked);
    try { window.localStorage.setItem(storageKey, JSON.stringify(hidden)); } catch {}
    this.sync();
  }

  private sync(): void {
    const watching = this.mode === "view" || this.mode === "idle";
    this.toggle.hidden = !watching || !this.ready;
    if (this.toggle.hidden && !this.panel.hidden) this.open(false, false);
    const chatHidden = document.body.classList.contains("hide-chat");
    overlays.forEach((name, i) => document.body.classList.toggle(`hide-${name}`, watching && !this.choices[i].checked));
    if (chatHidden && !document.body.classList.contains("hide-chat")) {
      const log = document.querySelector<HTMLElement>("#chat-log")!;
      log.scrollTop = log.scrollHeight;
    }
    this.scene.hidden = !this.ready || this.presented || !this.rendererReady;
    if (!this.scene.hidden && !this.scene.value) this.scene.value = "Drawing terrain…";
  }

  pairError(message: string): void {
    this.error.hidden = !message;
    this.error.value = message;
    this.secret.setAttribute("aria-invalid", String(!!message));
    if (message) this.secret.focus();
  }

  status(status: FeedStatus, attached: boolean, message: string): void {
    document.body.dataset.attached = String(attached);
    document.body.dataset.feed = status;
    this.ready = status === "ready";
    this.pairError(attached || status === "detached" ? "" : message);
    this.sync();
  }

  world(epoch: number | null): void {
    if (epoch === this.epoch) return;
    this.epoch = epoch;
    this.presented = false;
    this.sync();
  }

  renderer(ready: boolean): void {
    this.rendererReady = ready;
    if (!ready) this.presented = false;
    this.sync();
  }

  frame(): void {
    if (this.presented || this.epoch === null) return;
    this.presented = true;
    this.sync();
  }

  setMode(mode: Mode, checkpoint?: ControlView["checkpoint"], confirmed = false): void {
    const previous = this.mode;
    this.mode = mode;
    document.body.dataset.mode = mode;
    const text = checkpoint === "pending" || (mode === "play" && !confirmed) ? "Intervening…" : modes[mode];
    if (this.label.value !== text) this.label.value = text;
    this.sync();
    if (previous === mode) return;
    if (mode === "pause") document.querySelector<HTMLButtonElement>("#pause-menu button:not([hidden]):not(:disabled)")?.focus();
    else if (mode === "inventory") document.querySelector<HTMLButtonElement>("#close-inventory")!.focus();
    else if (mode === "idle" && previous !== "view") document.querySelector<HTMLButtonElement>("#take-control")!.focus();
    else if (mode === "view" && this.ready) this.toggle.focus();
  }

  handleKey(event: KeyboardEvent): boolean {
    const confirm = document.querySelector<HTMLElement>("#restart-confirm")!;
    const container = !confirm.hidden ? confirm : !this.panel.hidden ? this.panel : null;
    if (!container) return false;
    if (event.code === "Escape") {
      event.preventDefault();
      if (!event.repeat) {
        if (container === confirm) document.querySelector<HTMLButtonElement>("#restart-no")!.click();
        else this.open(false);
      }
    } else if (container === this.panel) {
      return event.code !== "F3";
    } else if (event.code === "Tab") {
      const controls = [...container.querySelectorAll<HTMLElement>("button:enabled, input:enabled")];
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === edge || !container.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    }
    return true;
  }
}
