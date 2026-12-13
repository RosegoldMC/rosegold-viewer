import type { ControlView, ViewerControl } from "./viewer-control.js";

export class PlayView {
  private readonly root = document.querySelector<HTMLElement>("#control")!;
  private readonly take = document.querySelector<HTMLButtonElement>("#take-control")!;
  private readonly pause = document.querySelector<HTMLElement>("#pause-menu")!;
  private readonly resume = document.querySelector<HTMLButtonElement>("#resume-play")!;
  private readonly release = [...document.querySelectorAll<HTMLButtonElement>(".return-script")];
  private readonly notice = document.querySelector<HTMLElement>("#control-notice")!;
  private readonly inventory = document.querySelector<HTMLElement>("#inventory-panel")!;
  private readonly hint = document.querySelector<HTMLElement>("#play-hint")!;
  private readonly keyboard = document.querySelector<HTMLButtonElement>("#play-keyboard")!;
  private readonly resumeScript = document.querySelector<HTMLButtonElement>("#resume-script")!;
  private readonly restart = document.querySelector<HTMLButtonElement>("#restart-script")!;
  private readonly confirm = document.querySelector<HTMLElement>("#restart-confirm")!;
  private readonly cancel = document.querySelector<HTMLButtonElement>("#restart-no")!;
  private readonly status = document.querySelector<HTMLElement>("#script-status")!;

  bind(control: ViewerControl, touch: () => boolean): void {
    this.take.addEventListener("click", () => touch() ? control.playWithoutCapture() : control.intervene());
    document.querySelector("#open-inventory")!.addEventListener("click", () => control.keyDown("KeyE", false));
    document.querySelector("#close-inventory")!.addEventListener("click", () => control.keyDown("KeyE", false));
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
    document.querySelector("#restart-yes")!.addEventListener("click", () => {
      this.confirm.hidden = true;
      this.resume.focus();
      control.restartScript();
    });
    for (const button of this.release) button.addEventListener("click", () => control.returnToScript());
  }

  get pauseVisible(): boolean {
    return !this.pause.hidden;
  }

  show(view: ControlView): void {
    const { mode, checkpoint } = view;
    const parked = mode === "idle" && checkpoint === "parked";
    this.root.hidden = mode === "view" || mode === "play";
    this.take.hidden = mode !== "idle" || parked;
    if (this.take.textContent !== view.label) this.take.textContent = view.label;
    this.take.disabled = this.resume.disabled = this.keyboard.disabled = !view.canPlay;
    this.hint.hidden = view.canPlay || (mode !== "pause" && mode !== "idle");
    this.pause.hidden = mode !== "pause" && !parked;
    this.pause.querySelector<HTMLElement>("#open-inventory")!.hidden = parked;
    this.pause.querySelector<HTMLElement>(".pause-footnote")!.hidden = parked;
    this.keyboard.hidden = !view.denied || (mode !== "idle" && mode !== "pause");
    this.inventory.hidden = mode !== "inventory";
    for (const button of this.release) {
      button.hidden = checkpoint !== "none";
      button.disabled = !view.canReturn;
    }
    this.pause.querySelector<HTMLElement>(".handback-help")!.hidden = checkpoint !== "none";
    this.resumeScript.hidden = !view.canResume;
    this.restart.hidden = !view.canRestart;
    if (!view.canRestart || this.pause.hidden) this.confirm.hidden = true;
    this.notice.hidden = !view.notice;
    if (this.notice.textContent !== view.notice) this.notice.textContent = view.notice;
    this.status.hidden = mode === "view" || checkpoint === "none";
    const message = checkpoint === "pending" ? "Intervention requested. Waiting for the next checkpoint." : "Script paused at checkpoint.";
    if (this.status.textContent !== message) this.status.textContent = message;
  }
}
