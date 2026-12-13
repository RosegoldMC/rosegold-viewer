import type { Vec3 } from "./camera.js";
import { SECTION_SIZE, sectionKey, type SectionPosition, type Terrain } from "./terrain.js";

export interface SectionJob {
  readonly layer: number;
  readonly position: SectionPosition;
  readonly key: string;
  readonly queuedAt: number;
  readonly retried?: boolean;
}

export class PendingSections {
  private readonly jobs = new Map<string, SectionJob>();
  private processed = 0;

  get size(): number {
    return this.jobs.size;
  }

  clear(): void {
    this.jobs.clear();
    this.processed = 0;
  }

  collect(layers: readonly Terrain[], now: number): void {
    for (const [layer, terrain] of layers.entries()) {
      for (const position of terrain.takeDirty()) {
        const key = sectionKey(position);
        const id = `${layer}:${key}`;
        if (!this.jobs.has(id)) this.jobs.set(id, { layer, position, key, queuedAt: now });
      }
    }
    for (const [id, job] of this.jobs) if (!layers[job.layer]?.hasSection(job.key)) this.jobs.delete(id);
  }

  retry(job: SectionJob): void {
    this.jobs.set(`${job.layer}:${job.key}`, { ...job, retried: true });
  }

  takeMatching(match: (job: SectionJob) => boolean): SectionJob | null {
    for (const [id, job] of this.jobs) if (match(job)) {
      this.jobs.delete(id);
      return job;
    }
    return null;
  }

  take(eye: Vec3, look: Vec3, now: number): SectionJob | null {
    const oldest = this.jobs.values().next().value as SectionJob | undefined;
    if (!oldest) return null;
    let chosen = oldest;
    if (++this.processed % 4 !== 0 && now - oldest.queuedAt < 250) {
      let best = Infinity;
      for (const job of this.jobs.values()) {
        const delta = job.position.map((value, axis) => value * SECTION_SIZE + SECTION_SIZE / 2 - eye[axis]);
        const distance = Math.hypot(...delta);
        const facing = delta.reduce((sum, value, axis) => sum + value * look[axis], 0);
        const score = distance + (facing < -SECTION_SIZE ? 64 : 0);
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
