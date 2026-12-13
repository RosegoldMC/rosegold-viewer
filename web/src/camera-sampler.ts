import { unitLook, type Vec3 } from "./camera.js";

export interface CameraPose {
  readonly eye: Vec3;
  readonly look: Vec3;
  readonly yaw: number;
}

export const CAMERA_MAX_INTERVAL_MS = 120;
export const CAMERA_GAP_MS = 500;
export const CAMERA_SNAP_DISTANCE = 8;

function angleDelta(a: number, b: number): number {
  return ((b - a + 180) % 360 + 360) % 360 - 180;
}

function same(a: CameraPose, b: CameraPose): boolean {
  return angleDelta(a.yaw, b.yaw) === 0 && a.eye.every((value, i) => value === b.eye[i] && a.look[i] === b.look[i]);
}

export class CameraSampler {
  private from: CameraPose | null = null;
  private target: CameraPose | null = null;
  private start = 0;
  private arrival: number | null = null;
  private duration = 0;
  private manual = false;

  constructor(private readonly clock: () => number = () => performance.now()) {}

  clear(): void {
    this.from = this.target = null;
    this.arrival = null;
    this.duration = 0;
  }

  setManual(value: boolean): void {
    if (this.manual === value) return;
    this.manual = value;
    this.snap();
  }

  snap(): void {
    this.from = this.target;
    this.duration = 0;
  }

  setPose(eye: Vec3, look: Vec3, yaw: number): boolean {
    if (eye.length !== 3 || !eye.every(Number.isFinite)) throw new RangeError("Expected a finite eye position");
    if (!Number.isFinite(yaw)) throw new RangeError("Expected a finite yaw");
    const target: CameraPose = { eye: [...eye], look: unitLook(look), yaw };
    const now = this.clock();
    const gap = this.arrival === null ? Infinity : now - this.arrival;
    if (this.target && same(this.target, target)) {
      if (gap > CAMERA_GAP_MS) this.snap();
      return false;
    }
    this.arrival = now;
    const shown = this.sample(now);
    const snap = !shown || this.manual || gap > CAMERA_GAP_MS || Math.hypot(...eye.map((value, i) => value - shown.eye[i])) > CAMERA_SNAP_DISTANCE;
    this.from = snap ? target : shown;
    this.target = target;
    this.start = now;
    this.duration = snap ? 0 : Math.max(16, Math.min(CAMERA_MAX_INTERVAL_MS, gap));
    return true;
  }

  get moving(): boolean {
    return this.movingAt(this.clock());
  }

  movingAt(now: number): boolean {
    return this.duration > 0 && now < this.start + this.duration;
  }

  sample(now = this.clock()): CameraPose | null {
    const { from, target } = this;
    if (!from || !target) return null;
    const t = this.duration === 0 ? 1 : Math.max(0, Math.min(1, (now - this.start) / this.duration));
    if (t === 1) return target;
    const yaw = from.yaw + angleDelta(from.yaw, target.yaw) * t;
    const pitch = Math.asin(Math.max(-1, Math.min(1, from.look[1]))) * (1 - t) + Math.asin(Math.max(-1, Math.min(1, target.look[1]))) * t;
    const fromHeading = Math.hypot(from.look[0], from.look[2]) < 1e-8 ? from.yaw * Math.PI / 180 : Math.atan2(-from.look[0], from.look[2]);
    const toHeading = Math.hypot(target.look[0], target.look[2]) < 1e-8 ? target.yaw * Math.PI / 180 : Math.atan2(-target.look[0], target.look[2]);
    const yawDelta = angleDelta(from.yaw, target.yaw);
    let headingDelta = angleDelta(fromHeading * 180 / Math.PI, toHeading * 180 / Math.PI);
    if (Math.abs(Math.abs(headingDelta) - 180) < 1e-6) headingDelta = Math.sign(yawDelta) * 180 || headingDelta;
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
