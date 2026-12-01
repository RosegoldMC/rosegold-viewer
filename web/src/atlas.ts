import { isProtocol, type Protocol } from "./protocol.js";
import { LIQUID_SPRITES, type LiquidAnimations, type LiquidFrame, type LiquidKind } from "./liquid.js";
import { readBounded } from "./pack-source.js";

export const ATLAS_SCHEMA = 2;
export const TILE_SIZE = 16;
export const MAX_COLUMNS = 64;
export const MAX_ROWS = 64;
export const MAX_PNG_BYTES = 4 * 1024 * 1024;
export const MAX_JSON_BYTES = 4 * 1024 * 1024;
export const MAX_STATES = 65536;
export const MAX_BINDINGS = 65535;
export const MAX_GEOMETRIES = 8192;
export const MAX_PALETTES = 65535;
export const MAX_QUADS = 32768;
export const MAX_FACES = 128;
export const MAX_SLOTS = 32;
export const MAX_REFERENCES = 262144;
export const MAX_REGISTRY = 8192;
export const MAX_ITEM_ICONS = 2048;
export const MAX_ITEM_BLOCKS = 2048;
export const BREAK_STAGES = 10;
export const LAYER_OPAQUE = 0;
export const LAYER_CUTOUT = 1;
export const LAYER_TRANSLUCENT = 2;

// Brightness per face index (+x, -x, +y, -y, +z, -z), the vanilla directional values.
export const FACE_SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8] as const;
const UNSHADED = 6;

export interface BlockQuad {
  /** Four corners in block units, in the vertex order of the face. */
  readonly corners: readonly number[];
  /** Per-corner UVs in tile units. */
  readonly uv: readonly number[];
  readonly slot: number;
  /** Neighbour direction that can hide this quad, or -1. */
  readonly cull: number;
  readonly tinted: boolean;
  readonly brightness: number;
}

export interface BlockBinding {
  readonly quads: readonly BlockQuad[];
  readonly tiles: readonly number[];
  readonly layers: readonly number[];
  readonly tint?: readonly [number, number, number];
  /** Six-bit mask of faces fully covered by opaque quads. */
  readonly opaque: number;
  /** Faces this block hides against the same block when both sides set the opposite bit. */
  readonly selfCull: number;
}

export interface LiquidState {
  readonly kind: LiquidKind;
  readonly level: number;
  readonly still: number;
  readonly flow: number;
}

export type FaceTiles = readonly [number, number, number, number, number, number];

export interface Atlas {
  readonly protocol: Protocol;
  readonly image: ImageBitmap;
  readonly columns: number;
  readonly rows: number;
  readonly breakStages?: readonly number[];
  readonly itemIcons?: ReadonlyMap<string, number>;
  readonly itemBlocks?: ReadonlyMap<string, FaceTiles>;
  readonly animations?: LiquidAnimations;
  blockFor(state: number): BlockBinding | undefined;
  liquidFor(state: number): LiquidState | undefined;
  blockIndexFor(state: number): number;
  nameFor?(state: number): string | undefined;
  registered?(state: number): boolean;
}

export interface Registry {
  readonly max: number;
  readonly blocks: readonly (readonly [min: number, name: string])[];
}

export interface Manifest {
  readonly protocol: Protocol;
  readonly registry?: Registry;
  readonly columns: number;
  readonly rows: number;
  readonly breakStages?: readonly number[];
  readonly itemIcons?: ReadonlyMap<string, number>;
  readonly itemBlocks?: ReadonlyMap<string, FaceTiles>;
  readonly animations?: LiquidAnimations;
  readonly states: Int32Array;
  readonly bindings: readonly BlockBinding[];
  readonly liquids: readonly (readonly [kind: LiquidKind, min: number, max: number, still: number, flow: number])[];
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function list(value: unknown, max: number, what: string): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error(`Invalid atlas ${what}`);
  return value;
}

export function quadFace(corners: readonly number[]): number | undefined {
  const ux = corners[3] - corners[0], uy = corners[4] - corners[1], uz = corners[5] - corners[2];
  const vx = corners[6] - corners[0], vy = corners[7] - corners[1], vz = corners[8] - corners[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  const n = axis === 0 ? nx : axis === 1 ? ny : nz;
  if (Math.abs(n) < 1e-9) return undefined;
  return axis * 2 + (n > 0 ? 0 : 1);
}

function parseQuads(value: unknown): BlockQuad[] {
  return list(value, MAX_QUADS, "quads").map(raw => {
    const quad = list(raw, 24, "quad");
    if (quad.length !== 24) throw new Error("Invalid atlas quad");
    const [slot, cull, tinted, shade] = quad.slice(20);
    if (!quad.slice(0, 12).every(v => isNumber(v, -32, 48)) || !quad.slice(12, 20).every(v => isNumber(v, 0, 16))
      || !isInt(slot, 0, MAX_SLOTS - 1) || !isInt(cull, -1, 5) || !isInt(tinted, 0, 1) || !isInt(shade, -1, UNSHADED)) {
      throw new Error("Invalid atlas quad");
    }
    const corners = (quad.slice(0, 12) as number[]).map(v => v / 16);
    const face = shade === -1 ? quadFace(corners) : shade;
    const brightness = shade === UNSHADED || face === undefined ? 1 : FACE_SHADE[face];
    return { corners, uv: (quad.slice(12, 20) as number[]).map(v => v / 16), slot, cull, tinted: tinted === 1, brightness };
  });
}

export const MAX_COVERAGE_WORK = 1 << 24;

/** Corners trace the rectangle's edges in order, so both triangles share the first one's winding. */
function isRectangle(c: readonly number[], a: number, b: number): boolean {
  let previous = -1;
  for (let k = 0; k < 4; k++) {
    const i = k * 3, n = (k + 1) % 4 * 3;
    const alongA = c[n + a] !== c[i + a], alongB = c[n + b] !== c[i + b];
    if (alongA === alongB) return false;
    const edge = alongA ? 0 : 1;
    if (edge === previous) return false;
    previous = edge;
  }
  return true;
}

/**
 * Faces whose whole square is covered by outward, opaque, rectangular quads that cull toward it.
 * Only faces in `claimed` are checked; `budget` is charged per quad examined and per cell marked,
 * and an exhausted budget proves nothing.
 */
export function coveredFaces(quads: readonly BlockQuad[], layers: readonly number[], claimed = 63, budget = { left: Infinity }): number {
  let mask = 0;
  const covered = new Uint8Array(256);
  for (let face = 0; face < 6; face++) {
    if (!(claimed & (1 << face))) continue;
    const axis = face >> 1, plane = face % 2 ? 0 : 1;
    const a = axis === 0 ? 1 : 0, b = axis === 2 ? 1 : 2;
    covered.fill(0);
    let count = 0;
    for (const quad of quads) {
      if (--budget.left < 0) return 0;
      const c = quad.corners;
      if (quad.cull !== face || layers[quad.slot] !== LAYER_OPAQUE) continue;
      if (c[axis] !== plane || c[3 + axis] !== plane || c[6 + axis] !== plane || c[9 + axis] !== plane) continue;
      if (!isRectangle(c, a, b) || quadFace(c) !== face) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(c[a], c[3 + a], c[6 + a], c[9 + a]) * 16));
      const i1 = Math.min(16, Math.floor(Math.max(c[a], c[3 + a], c[6 + a], c[9 + a]) * 16));
      const j0 = Math.max(0, Math.ceil(Math.min(c[b], c[3 + b], c[6 + b], c[9 + b]) * 16));
      const j1 = Math.min(16, Math.floor(Math.max(c[b], c[3 + b], c[6 + b], c[9 + b]) * 16));
      if (i0 >= i1 || j0 >= j1) continue;
      budget.left -= (i1 - i0) * (j1 - j0);
      if (budget.left < 0) return 0;
      for (let i = i0; i < i1; i++) {
        for (let j = j0; j < j1; j++) {
          if (!covered[i * 16 + j]) {
            covered[i * 16 + j] = 1;
            count++;
          }
        }
      }
      if (count === 256) break;
    }
    if (count === 256) mask |= 1 << face;
  }
  return mask;
}

function parseBindings(root: Record<string, unknown>, tiles: number): BlockBinding[] {
  const quads = parseQuads(root.quads);
  let references = 0;
  const geometries = list(root.geometries, MAX_GEOMETRIES, "geometries").map(raw => {
    const ids = list(raw, MAX_FACES, "geometry");
    references += ids.length;
    if (references > MAX_REFERENCES || !ids.every(id => isInt(id, 0, quads.length - 1))) throw new Error("Invalid atlas geometry");
    return (ids as number[]).map(id => quads[id]);
  });
  const palettes = list(root.palettes, MAX_PALETTES, "palettes").map(raw => {
    const entries = list(raw, MAX_SLOTS * 2, "palette");
    if (entries.length % 2 || !entries.every((v, i) => i % 2 ? isInt(v, LAYER_OPAQUE, LAYER_TRANSLUCENT) : isInt(v, 0, tiles - 1))) {
      throw new Error("Invalid atlas palette");
    }
    return entries as number[];
  });
  const proofs = new Map<number, number>();
  const budget = { left: MAX_COVERAGE_WORK };
  return list(root.bindings, MAX_BINDINGS, "bindings").map(raw => {
    const entry = list(raw, 5, "binding");
    const [geometry, palette, tint, opaque, selfCull] = entry;
    if (entry.length !== 5 || !isInt(geometry, 0, geometries.length - 1) || !isInt(palette, 0, palettes.length - 1)
      || !isInt(tint, -1, 0xffffff) || !isInt(opaque, 0, 63) || !isInt(selfCull, 0, 63)) throw new Error("Invalid atlas binding");
    const entries = palettes[palette];
    const bound = geometries[geometry];
    if (bound.some(quad => quad.slot * 2 >= entries.length)) throw new Error("Invalid atlas binding");
    const layers = entries.filter((_, i) => i % 2 === 1);
    let opaqueSlots = 0;
    layers.forEach((layer, slot) => { if (layer === LAYER_OPAQUE) opaqueSlots |= 1 << slot; });
    return {
      quads: bound,
      tiles: entries.filter((_, i) => i % 2 === 0),
      layers,
      tint: tint < 0 ? undefined : [tint >> 16, (tint >> 8) & 255, tint & 255],
      // A pack may only claim occlusion its own geometry proves; anything else could cut holes.
      opaque: opaque === 0 ? 0 : proof(proofs, (geometry * 2 ** 32 + (opaqueSlots >>> 0)) * 64 + opaque, () => coveredFaces(bound, layers, opaque, budget)),
      selfCull,
    };
  });
}

function proof(cache: Map<number, number>, key: number, compute: () => number): number {
  let mask = cache.get(key);
  if (mask === undefined) cache.set(key, mask = compute());
  return mask;
}

function parseStates(value: unknown, bindings: number): Int32Array {
  const states = list(value, MAX_STATES, "states");
  const result = new Int32Array(states.length);
  states.forEach((id, i) => {
    if (!isInt(id, -1, bindings - 1)) throw new Error("Invalid atlas states");
    result[i] = id;
  });
  return result;
}

function parseLiquids(value: unknown, tiles: number): Manifest["liquids"] {
  if (value === undefined) return [];
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid atlas liquids");
  return (["water", "lava"] as const).flatMap(kind => {
    const range = (value as Record<string, unknown>)[kind];
    if (range === undefined) return [];
    const [min, max, still, flow] = list(range, 4, "liquids");
    if (!isInt(min, 0, MAX_STATES - 1) || !isInt(max, min, Math.min(min + 15, MAX_STATES - 1))
      || !isInt(still, 0, tiles - 1) || !isInt(flow, 0, tiles - 1)) throw new Error("Invalid atlas liquids");
    return [[kind, min, max, still, flow] as const];
  });
}

export function parseManifest(value: unknown): Manifest {
  const root = value as Record<string, unknown> | null;
  if (!root || typeof root !== "object") throw new Error("Unsupported atlas manifest");
  if (root.schema !== ATLAS_SCHEMA) {
    throw new Error(`Texture pack format ${typeof root.schema === "number" ? root.schema : 1} is not ${ATLAS_SCHEMA}; rebuild the pack with this viewer's tools`);
  }
  const protocol = root.protocol;
  if (!isProtocol(protocol) || root.tileSize !== TILE_SIZE) throw new Error("Unsupported atlas manifest");
  const { columns, rows } = root;
  if (!isInt(columns, 1, MAX_COLUMNS) || !isInt(rows, 1, MAX_ROWS)) throw new Error("Atlas exceeds bounds");
  const tiles = columns * rows;
  const bindings = parseBindings(root, tiles);
  return { protocol, columns, rows, states: parseStates(root.states, bindings.length), bindings, liquids: parseLiquids(root.liquids, tiles),
    breakStages: parseBreakStages(root.breakStages, tiles), itemIcons: parseItemIcons(root.itemIcons, tiles),
    itemBlocks: parseItemBlocks(root.itemBlocks, tiles), animations: parseAnimations(root.animations, tiles), registry: parseRegistry(root.registry) };
}

function parseRegistry(value: unknown): Registry | undefined {
  const { max, blocks } = (value ?? {}) as Record<string, unknown>;
  if (!isInt(max, 0, MAX_STATES - 1) || !Array.isArray(blocks) || blocks.length === 0 || blocks.length > MAX_REGISTRY) return undefined;
  let previous = -1;
  for (const entry of blocks) {
    if (!Array.isArray(entry) || entry.length !== 2 || !isInt(entry[0], previous + 1, max)
      || typeof entry[1] !== "string" || !/^[a-z0-9_]{1,64}$/.test(entry[1])) return undefined;
    previous = entry[0];
  }
  return { max, blocks: blocks as unknown as Registry["blocks"] };
}

function blockIndex(registry: Registry | undefined): (state: number) => number {
  if (!registry) return () => -1;
  const { blocks, max } = registry;
  return state => {
    if (!Number.isInteger(state) || state < blocks[0][0] || state > max) return -1;
    let lo = 0, hi = blocks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (blocks[mid][0] <= state) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
}

export function lookupNames(registry: Registry | undefined): ((state: number) => string | undefined) | undefined {
  if (!registry) return undefined;
  const index = blockIndex(registry);
  return state => {
    const i = index(state);
    return i < 0 ? undefined : `minecraft:${registry.blocks[i][1]}`;
  };
}

/** Dense per-state lookups for the mesher's hot path. */
export function lookupBlocks(manifest: Manifest): Pick<Atlas, "blockFor" | "liquidFor" | "blockIndexFor"> {
  const { states, bindings } = manifest;
  const liquids = new Map<number, LiquidState>();
  for (const [kind, min, max, still, flow] of manifest.liquids) {
    for (let state = min; state <= max; state++) liquids.set(state, { kind, level: state - min, still, flow });
  }
  const index = blockIndex(manifest.registry);
  const blocks = new Int32Array(MAX_STATES).fill(-1);
  if (manifest.registry) for (let state = 0; state <= manifest.registry.max; state++) blocks[state] = index(state);
  return {
    blockFor: state => {
      const id = Number.isInteger(state) && state >= 0 && state < states.length ? states[state] : -1;
      return id < 0 || liquids.has(state) ? undefined : bindings[id];
    },
    liquidFor: state => liquids.get(state),
    blockIndexFor: state => Number.isInteger(state) && state >= 0 && state < MAX_STATES ? blocks[state] : -1,
  };
}

function parseAnimations(value: unknown, tiles: number): LiquidAnimations | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const animations: LiquidAnimations = {};
  const input = value as Record<string, unknown>;
  for (const sprite of LIQUID_SPRITES) {
    const sequence = input[sprite];
    if (!Array.isArray(sequence) || sequence.length < 2 || sequence.length > 256) continue;
    const frames: LiquidFrame[] = [];
    for (const frame of sequence) {
      if (!Array.isArray(frame) || frame.length !== 2 || !isInt(frame[0], 0, tiles - 1) || !isInt(frame[1], 1, 1200)) break;
      frames.push([frame[0], frame[1]]);
    }
    if (frames.length === sequence.length) animations[sprite] = frames;
  }
  return LIQUID_SPRITES.some(sprite => animations[sprite]) ? animations : undefined;
}

function parseItemIcons(value: unknown, tiles: number): ReadonlyMap<string, number> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length > MAX_ITEM_ICONS) return undefined;
  const icons = new Map<string, number>();
  for (const [name, tile] of entries) {
    if (!/^[a-z0-9_]{1,64}$/.test(name) || !isInt(tile, 0, tiles - 1)) return undefined;
    icons.set(name, tile);
  }
  return icons;
}

function parseItemBlocks(value: unknown, tiles: number): ReadonlyMap<string, FaceTiles> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length > MAX_ITEM_BLOCKS) return undefined;
  const blocks = new Map<string, FaceTiles>();
  for (const [name, faces] of entries) {
    if (!/^[a-z0-9_]{1,64}$/.test(name) || !Array.isArray(faces) || faces.length !== 6 || !faces.every(tile => isInt(tile, 0, tiles - 1))) return undefined;
    blocks.set(name, faces as unknown as FaceTiles);
  }
  return blocks;
}

function parseBreakStages(value: unknown, tiles: number): readonly number[] | undefined {
  if (!Array.isArray(value) || value.length !== BREAK_STAGES) return undefined;
  if (!value.every(tile => isInt(tile, 0, tiles - 1))) return undefined;
  return [...value] as number[];
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function checkPngHeader(bytes: Uint8Array, width: number, height: number): void {
  if (bytes.length < 24) throw new Error("Atlas image is not a PNG");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isIhdr = view.getUint32(12) === 0x49484452;
  if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b) || view.getUint32(8) !== 13 || !isIhdr) {
    throw new Error("Atlas image is not a PNG");
  }
  if (view.getUint32(16) !== width || view.getUint32(20) !== height) throw new Error("Atlas image does not match its manifest");
}

export interface AtlasLoaderDeps {
  file: (name: string) => Promise<Response>;
  createImageBitmap: (blob: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
}

export async function loadAtlas(deps: AtlasLoaderDeps): Promise<Atlas> {
  const [jsonBytes, pngBytes] = await Promise.all([
    deps.file("atlas.json").then(r => readBounded(r, MAX_JSON_BYTES, "Atlas file")),
    deps.file("atlas.png").then(r => readBounded(r, MAX_PNG_BYTES, "Atlas file")),
  ]);
  const manifest = parseManifest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(jsonBytes)));
  checkPngHeader(pngBytes, manifest.columns * TILE_SIZE, manifest.rows * TILE_SIZE);
  const image = await deps.createImageBitmap(new Blob([pngBytes as BlobPart], { type: "image/png" }), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  if (image.width !== manifest.columns * TILE_SIZE || image.height !== manifest.rows * TILE_SIZE) {
    image.close?.();
    throw new Error("Atlas image does not match its manifest");
  }
  const nameFor = lookupNames(manifest.registry);
  return { protocol: manifest.protocol, image, columns: manifest.columns, rows: manifest.rows, breakStages: manifest.breakStages,
    itemIcons: manifest.itemIcons, itemBlocks: manifest.itemBlocks, animations: manifest.animations, ...lookupBlocks(manifest),
    nameFor, registered: nameFor && (state => nameFor(state) !== undefined) };
}
