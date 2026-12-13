export const RENDER_QUALITY_MIN_SCALE = 0.5;
export const RENDER_QUALITY_STEP = 0.1;
export const RENDER_PRESSURE_FRAME_MS = 36;
export const RENDER_RECOVERY_FRAME_MS = 18;
export const RENDER_PRESSURE_MS = 1000;
export const RENDER_RECOVERY_MS = 5000;
export const RENDER_IDLE_RECOVERY_MS = 2000;
export const RENDER_SAMPLE_GAP_MS = 1000;

export class RenderQuality {
  private level = 0;
  private previous: number | null = null;
  private pressure = 0;
  private recovery = 0;
  private idle = 0;

  get scale(): number {
    return Math.max(RENDER_QUALITY_MIN_SCALE, 1 - this.level * RENDER_QUALITY_STEP);
  }

  reset(): void {
    this.level = 0;
    this.previous = null;
    this.clearEvidence();
  }

  sample(nowMs: number, frameDurationMs: number, continuous: boolean): boolean {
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
      const steps = Math.floor(this.idle / RENDER_IDLE_RECOVERY_MS);
      this.level = Math.max(0, this.level - steps);
      this.idle %= RENDER_IDLE_RECOVERY_MS;
    } else {
      this.idle = 0;
      if (elapsed > RENDER_SAMPLE_GAP_MS) {
        this.clearEvidence();
        return false;
      }
      if (frameDurationMs > RENDER_PRESSURE_FRAME_MS) {
        this.pressure += elapsed;
        this.recovery = 0;
        if (this.pressure >= RENDER_PRESSURE_MS) {
          this.level = Math.min(Math.round((1 - RENDER_QUALITY_MIN_SCALE) / RENDER_QUALITY_STEP), this.level + 1);
          this.pressure = 0;
        }
      } else if (frameDurationMs < RENDER_RECOVERY_FRAME_MS) {
        this.pressure = 0;
        this.recovery += elapsed;
        if (this.recovery >= RENDER_RECOVERY_MS) {
          this.level = Math.max(0, this.level - 1);
          this.recovery = 0;
        }
      } else {
        this.pressure = this.recovery = 0;
      }
    }
    return this.scale !== before;
  }

  private clearEvidence(): void {
    this.pressure = this.recovery = this.idle = 0;
  }
}
