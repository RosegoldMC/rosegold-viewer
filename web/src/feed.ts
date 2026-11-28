import { decodeBatch, decodeLease, MAX_BATCH_BYTES, MAX_SESSION_BYTES, readBytes, type Cursor, type TerrainBatch } from "./wire.js";

export type FeedStatus = TerrainBatch["status"] |
  "detached" | "pairing" | "loading" | "rate-limited" | "expired" | "offline" | "rejected";

interface FeedEvents {
  apply(batch: TerrainBatch): void;
  reset(): void;
  status(status: FeedStatus): void;
  paired?(secret: string): void;
  outbound?(batchCursor: Cursor): Record<string, unknown> | null;
  settled?(): void;
}

export type ChatResult = "sent" | "rejected" | "limited" | "failed";
type ChatJob = { grant: number; id: number; text: string; resolve(result: ChatResult): void };

type Authorization = { kind: "pairing" | "lease"; token: string };
const authFailures = [401, 403, 404, 410];
export const VISIBLE_INTERVAL_MS = 60;
const hiddenInterval = 1000;
const requestTimeout = 6000;

function retryDelay(response: Response): number {
  const header = response.headers.get("Retry-After");
  if (!header) return 500;
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isNaN(delay) ? 500 : Math.max(250, Math.min(15_000, delay));
}

export class ViewerFeed {
  private auth: Authorization | null = null;
  private cursor: Cursor = { epoch: 0, seq: 0 };
  private stableStatus: TerrainBatch["status"] | "loading" = "loading";
  private timer: number | null = null;
  private pending: AbortController | null = null;
  private lastStart = -Infinity;
  private retryAt = 0;
  private failures = 0;
  private hidden = false;
  private chatJob: ChatJob | null = null;

  constructor(private readonly events: FeedEvents, private readonly request: typeof fetch = (input, init) => fetch(input, init)) {}

  attach(secret: string): void {
    if (!/^[0-9a-f]{64}$/i.test(secret)) throw new Error("Invalid pairing secret");
    this.stop();
    this.auth = { kind: "pairing", token: secret };
    this.events.status("pairing");
    this.schedule();
  }

  sendChat(grant: number, id: number, text: string): Promise<ChatResult> {
    if (!this.auth || this.auth.kind !== "lease" || this.chatJob) return Promise.resolve("failed");
    return new Promise(resolve => {
      this.chatJob = { grant, id, text, resolve };
      this.cancelTimer();
      this.schedule();
    });
  }

  private settleChat(result: ChatResult): void {
    const job = this.chatJob;
    this.chatJob = null;
    job?.resolve(result);
  }

  detach(): void {
    this.disconnect("detached");
  }

  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.cancelTimer();
    this.schedule();
  }

  private clearCursor(): void {
    this.cursor = { epoch: 0, seq: 0 };
    this.stableStatus = "loading";
    this.events.reset();
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private stop(): void {
    this.settleChat("failed");
    this.auth = null;
    this.retryAt = this.failures = 0;
    this.cancelTimer();
    this.pending?.abort();
    this.clearCursor();
  }

  private disconnect(status: FeedStatus): void {
    this.stop();
    this.events.status(status);
  }

  private schedule(): void {
    if (!this.auth || this.pending || this.timer !== null) return;
    const interval = this.hidden ? hiddenInterval : VISIBLE_INTERVAL_MS;
    const start = Math.max(this.retryAt, this.lastStart + interval);
    this.timer = setTimeout(() => { void this.pull(); }, Math.max(0, Math.ceil(start - performance.now())));
  }

  private async pull(): Promise<void> {
    this.timer = null;
    const auth = this.auth;
    if (!auth || this.pending) return;
    const active = new AbortController();
    const timeout = setTimeout(() => active.abort(), requestTimeout);
    this.pending = active;
    this.lastStart = performance.now();
    const pairing = auth.kind === "pairing";

    const job = pairing ? null : this.chatJob;
    let carried = false;
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${auth.token}` };
      if (!pairing) headers["Content-Type"] = "application/json";
      if (job) {
        this.chatJob = null;
        let outcome: ChatResult = "failed";
        try {
          const reply = await this.request("/chat", {
            method: "POST", headers, body: JSON.stringify({ epoch: this.cursor.epoch, grant: job.grant, id: job.id, text: job.text }),
            credentials: "omit", cache: "no-store", mode: "same-origin", redirect: "error",
            referrerPolicy: "same-origin", signal: active.signal,
          });
          await reply.body?.cancel();
          if (reply.ok) outcome = "sent";
          else if (reply.status === 429) outcome = "limited";
          else if (reply.status !== 502 && reply.status !== 504) outcome = "rejected";
          if (this.auth === auth && (reply.status === 401 || reply.status === 403 || reply.status === 410)) {
            job.resolve("rejected");
            this.disconnect("expired");
            return;
          }
        } catch {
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
        if (this.auth !== auth) return;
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
        const lease = decodeLease(await readBytes(result, MAX_SESSION_BYTES));
        if (this.auth !== auth) return;
        if (active.signal.aborted) throw new Error("Viewer request timed out");
        this.auth = { kind: "lease", token: lease };
        this.events.paired?.(auth.token);
        this.events.status("loading");
      } else if (result.status === 204) {
        if (active.signal.aborted) throw new Error("Viewer request timed out");
        this.events.status(this.stableStatus);
      } else {
        const batch = decodeBatch(await readBytes(result, MAX_BATCH_BYTES));
        if (this.auth !== auth) return;
        if (active.signal.aborted) throw new Error("Viewer request timed out");
        if (batch.epoch === this.cursor.epoch && batch.seq < this.cursor.seq) throw new Error("Viewer cursor regressed");
        this.events.apply(batch);
        this.cursor = { epoch: batch.epoch, seq: batch.seq };
        this.stableStatus = batch.status;
        this.events.status(batch.status);
      }
      this.retryAt = this.failures = 0;
    } catch {
      if (this.auth !== auth) return;
      if (pairing || ++this.failures >= 3) {
        this.disconnect("offline");
      } else {
        this.clearCursor();
        this.retryAt = performance.now() + this.failures * 250;
        this.events.status("loading");
      }
    } finally {
      clearTimeout(timeout);
      this.pending = null;
      if (carried && this.auth === auth) this.events.settled?.();
      this.schedule();
    }
  }
}
