import { MESH_WORKER_SOURCE } from "./mesh-worker-source.js";
import { serializeTextures, type MeshResult } from "./mesh-worker-protocol.js";
import { VERTEX_STRIDE, type TerrainSnapshot, type TileSource } from "./terrain.js";
import type { SectionJob } from "./pending-sections.js";

export interface MeshWorker {
  onmessage: ((event: MessageEvent<MeshResult>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export function createMeshWorker(): MeshWorker | null {
  if (!MESH_WORKER_SOURCE || typeof Worker === "undefined") return null;
  const url = URL.createObjectURL(new Blob([MESH_WORKER_SOURCE], { type: "text/javascript" }));
  try {
    return new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface Request {
  job: SectionJob;
  snapshot: TerrainSnapshot;
}

export interface CompletedMesh extends Request {
  result: MeshResult;
}

export class MeshWorkerClient {
  private worker: MeshWorker | null = null;
  private disabled = false;
  private id = 0;
  private readonly active = new Map<number, Request>();
  private readonly completed: CompletedMesh[] = [];
  private textures: TileSource | null | undefined;
  private timeout: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly wake: () => void, private readonly factory: () => MeshWorker | null = createMeshWorker) {}

  get size(): number { return this.active.size + this.completed.length; }
  get busy(): boolean { return this.size > 0; }
  get ready(): boolean { return this.completed.length > 0; }
  get failed(): boolean { return this.disabled; }

  has(job: SectionJob): boolean {
    for (const { job: current } of this.active.values()) {
      if (current.key === job.key && current.layer === job.layer) return true;
    }
    return false;
  }

  get available(): boolean {
    if (this.disabled) return false;
    if (!this.worker) {
      try {
        this.worker = this.factory();
        if (!this.worker) this.disabled = true;
        else {
          this.worker.onmessage = this.onMessage;
          this.worker.onerror = this.fail;
          this.worker.onmessageerror = this.fail;
        }
      } catch {
        this.disabled = true;
      }
    }
    return this.worker !== null;
  }

  submit(job: SectionJob, snapshot: TerrainSnapshot): boolean {
    if (this.has(job) || !this.available || !this.worker) return false;
    const id = ++this.id;
    this.active.set(id, { job, snapshot });
    try {
      if (this.textures !== snapshot.textures) {
        this.worker.postMessage({ textures: snapshot.textures ? serializeTextures(snapshot.textures) : null });
        this.textures = snapshot.textures;
      }
      const { textures: _, ...data } = snapshot;
      this.worker.postMessage({ id, position: job.position, snapshot: data });
      this.timeout ??= setTimeout(this.fail, 10_000);
    } catch {
      this.fail();
    }
    return true;
  }

  take(match?: (job: SectionJob) => boolean): CompletedMesh | null {
    if (!match) return this.completed.shift() ?? null;
    const index = this.completed.findIndex(entry => match(entry.job));
    return index < 0 ? null : this.completed.splice(index, 1)[0];
  }

  reset(): void {
    if (this.timeout !== null) clearTimeout(this.timeout);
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

  private onMessage = ({ data }: MessageEvent<MeshResult>): void => {
    if (!data || !Number.isInteger(data.id)) return this.fail();
    const active = this.active.get(data.id);
    if (!active) return;
    if (!Array.isArray(data.vertices) || data.vertices.length !== 2 || !data.vertices.every(value =>
        value === null || (value instanceof Uint8Array && value.byteLength % (3 * VERTEX_STRIDE) === 0))
      || !Number.isFinite(data.cpuMs) || data.cpuMs < 0 || !Array.isArray(data.missing)) return this.fail();
    this.completed.push({ ...active, result: data });
    this.active.delete(data.id);
    if (this.timeout !== null) clearTimeout(this.timeout);
    this.timeout = this.active.size ? setTimeout(this.fail, 10_000) : null;
    this.wake();
  };

  private fail = (): void => {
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
