import { loadAtlas, type Atlas } from "./atlas.js";
import { loadEntityPack, type EntityPack } from "./entity-layer.js";
import { GUI_SPRITES, packLabel, readBounded, resolvePackSource, type Fetch, type PackKind, type PackSource } from "./pack-source.js";
import type { Protocol } from "./protocol.js";

const MAX_GUI_BYTES = 1024 * 1024;
const MAX_GUI_DIMENSION = 1024;
const PNG_IHDR = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];

export interface TexturePack {
  readonly protocol: Protocol;
  readonly sourceKey: string | null;
  readonly kind: PackKind | null;
  readonly atlas: Atlas | null;
  readonly entities: EntityPack | null;
  readonly gui: ReadonlyMap<string, string>;
  readonly failures: readonly string[];
  release(): void;
}

export interface TexturePackDeps {
  fetch: Fetch;
  createImageBitmap: (blob: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
}

function reason(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "failed";
}

export async function loadTexturePack(deps: TexturePackDeps, protocol: Protocol, parent?: AbortSignal, previous?: TexturePack | null): Promise<TexturePack> {
  const empty = (failure: string): TexturePack =>
    ({ protocol, sourceKey: null, kind: null, atlas: null, entities: null, gui: new Map(), failures: [failure], release() {} });
  const controller = new AbortController();
  const { signal } = controller;
  const forwardAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) forwardAbort();
  else parent?.addEventListener("abort", forwardAbort, { once: true });
  try {
    let source;
    try {
      if (signal.aborted) throw signal.reason;
      source = await resolvePackSource(deps.fetch, protocol, signal);
      if (signal.aborted) throw signal.reason;
    } catch (error) {
      return empty(`pack description: ${reason(error)}`);
    }
    if (!source) return empty("no pack for this Minecraft version");
    if (source.key !== null && previous?.protocol === protocol && previous.sourceKey === source.key && previous.failures.length === 0) return previous;
    return await loadPackFiles(deps, protocol, source, signal);
  } finally {
    parent?.removeEventListener("abort", forwardAbort);
    controller.abort();
  }
}

async function loadPackFiles(deps: TexturePackDeps, protocol: Protocol, source: PackSource, signal: AbortSignal): Promise<TexturePack> {
  const failures: string[] = [];
  const failed = (what: string) => (error: unknown): null => {
    failures.push(`${what}: ${reason(error)}`);
    return null;
  };
  const file = (name: string) => source.file(name, signal);
  const gui = new Map<string, string>();
  const guiFailures: string[] = [];
  const [atlas, entities] = await Promise.all([
    loadAtlas({ file, createImageBitmap: deps.createImageBitmap, packVersion: source.version }).catch(failed("terrain")),
    loadEntityPack({ file, createImageBitmap: deps.createImageBitmap }).catch(failed("entities")),
    Promise.all(GUI_SPRITES.map(async name => {
      try {
        const bytes = await readBounded(await file(`gui/${name}.png`), MAX_GUI_BYTES, "GUI sprite");
        if (bytes.length < 33 || !PNG_IHDR.every((b, i) => bytes[i] === b)) throw new Error("not a PNG");
        const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const width = header.getUint32(16);
        const height = header.getUint32(20);
        if (width < 1 || height < 1 || width > MAX_GUI_DIMENSION || height > MAX_GUI_DIMENSION) throw new Error("invalid PNG dimensions");
        if (signal.aborted) throw signal.reason;
        const blob = new Blob([bytes as BlobPart], { type: "image/png" });
        const image = await deps.createImageBitmap(blob);
        image.close?.();
        if (signal.aborted) throw signal.reason;
        gui.set(name, deps.createObjectURL(blob));
      } catch (error) {
        guiFailures.push(`${name}.png: ${reason(error)}`);
      }
    })),
  ]);
  if (guiFailures.length > 0) failures.push(`${guiFailures.length} GUI sprite${guiFailures.length === 1 ? "" : "s"} (${guiFailures[0]})`);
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
      for (const url of gui.values()) deps.revokeObjectURL(url);
    },
  };
}

export type PackLoadState = "idle" | "loading" | "settled";

export function texturePackStatus(pack: TexturePack | null, state: PackLoadState, textured: boolean): string {
  if (state === "idle") return "";
  if (state === "loading") return "Loading textures…";
  if (!pack) return "Textures unavailable. Terrain is untextured.";
  if (!pack.kind) return `Textures unavailable (${pack.failures.join("; ")}). Terrain is untextured.`;
  const label = packLabel(pack.kind);
  const detail = pack.failures.join("; ");
  if (!pack.atlas) return `${label} could not be loaded (${detail}). Terrain is untextured.`;
  if (!textured) return `${label}: WebGL is not rendering the atlas${detail ? ` (${detail})` : ""}. Terrain is untextured.`;
  if (detail) return `${label} partly loaded (${detail}).`;
  return pack.kind === "local" ? `${label} loaded` : `${label} loaded from cdn.jsdelivr.net`;
}

export const PACK_DEADLINE_MS = 60_000;

export class ProtocolPack<T extends { readonly protocol: Protocol; release(): void }> {
  private selected: Protocol | null = null;
  private pack: T | null = null;
  private controller: AbortController | null = null;

  constructor(
    private readonly load: (protocol: Protocol, signal: AbortSignal, previous: T | null) => Promise<T>,
    private readonly show: (pack: T | null, state: PackLoadState) => void,
    private readonly deadline = PACK_DEADLINE_MS,
  ) {}

  select(protocol: Protocol): void {
    if (protocol === this.selected) return;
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
    void this.load(protocol, controller.signal, previous).catch((): null => null).then(pack => {
      clearTimeout(timer);
      if (this.controller !== controller) {
        if (pack !== previous) pack?.release();
        return;
      }
      this.controller = null;
      this.pack = pack;
      if (pack !== previous) previous?.release();
      this.show(pack, "settled");
    });
  }

  detach(): void {
    this.selected = null;
    if (!this.controller) return;
    const controller = this.controller;
    this.controller = null;
    controller.abort(new Error("detached"));
    this.show(null, "idle");
  }
}
