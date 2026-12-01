import { FACE_SHADE, LAYER_CUTOUT, LAYER_TRANSLUCENT, type BlockBinding, type LiquidState } from "./atlas.js";
import { BLOCKED, EMPTY, FIRST_LIQUID_MATERIAL, LIQUID_SPRITES, liquidMaterial, liquidSurface } from "./liquid.js";

export type SectionPosition = readonly [x: number, y: number, z: number];

export const SECTION_SIZE = 16;
export const SECTION_VOLUME = SECTION_SIZE ** 3;
export const VERTEX_STRIDE = 16;
export const VERTEX_POSITION_SCALE = 1024;
export const VERTEX_UV_SCALE = 32;
export const NO_TILE_BYTE = 255;
export const SHADE_OFFSET = 14;

// A dense section of the largest vanilla model is about 16 MiB; past this the rest of the section is skipped.
export const MAX_SECTION_BYTES = 32 * 1024 * 1024;
export const TRANSLUCENT_MATERIAL = FIRST_LIQUID_MATERIAL + 2 * LIQUID_SPRITES.length;

// Stored as darkness so a disabled vertex attribute (default 0) means unshaded.
export function shadeDarkness(brightness: number): number {
  return Math.round((1 - brightness) * 255);
}

const SECTION_MASK = SECTION_SIZE - 1;
const faces = [
  { step: [1, 0, 0], corners: [1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1] },
  { step: [-1, 0, 0], corners: [0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0] },
  { step: [0, 1, 0], corners: [0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0] },
  { step: [0, -1, 0], corners: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1] },
  { step: [0, 0, 1], corners: [0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1] },
  { step: [0, 0, -1], corners: [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0] },
] as const;

const triangles = [0, 3, 6, 0, 6, 9];
const quadOrder = [0, 1, 2, 0, 2, 3];
const white = [255, 255, 255] as const;
const palette = [
  [154, 161, 192], [111, 187, 139], [111, 121, 155], [215, 149, 105],
  [97, 191, 199], [238, 203, 134], [187, 143, 191], [202, 103, 114],
] as const;

function stateColor(state: number): readonly [number, number, number] {
  if (state < palette.length) return palette[state];
  const hash = Math.imul(state, 0x9e3779b1);
  return [96 + (hash & 127), 96 + ((hash >>> 8) & 127), 96 + ((hash >>> 16) & 127)];
}

export function faceUv(face: number, x: number, y: number, z: number): readonly [number, number] {
  switch (face) {
    case 0: return [1 - z, 1 - y];
    case 1: return [z, 1 - y];
    case 2: return [x, z];
    case 3: return [x, 1 - z];
    case 4: return [x, 1 - y];
    default: return [1 - x, 1 - y];
  }
}

export interface TileSource {
  readonly columns: number;
  blockFor(state: number): BlockBinding | undefined;
  liquidFor?(state: number): LiquidState | undefined;
  blockIndexFor?(state: number): number;
  nameFor?(state: number): string | undefined;
  registered?(state: number): boolean;
}

export interface MissingTexture {
  readonly state: number;
  readonly name?: string;
}

export const MAX_MISSING_REPORTS = 256;

export function describeMissingTexture({ state, name }: MissingTexture): string {
  return `Missing block model: ${name ? `${name} ` : ""}state ${state} is unresolved in the built atlas; drawing a flat color`;
}

function offset(position: SectionPosition, [dx, dy, dz]: SectionPosition): SectionPosition {
  return [position[0] + dx, position[1] + dy, position[2] + dz];
}

export function fillCube(
  out: Float32Array, origin: SectionPosition, eye: readonly number[], tileX: number, tileY: number,
  solidAt: (x: number, y: number, z: number) => boolean,
): number {
  let n = 0;
  for (let f = 0; f < faces.length; f++) {
    const { corners, step } = faces[f];
    if (solidAt(origin[0] + step[0], origin[1] + step[1], origin[2] + step[2])) continue;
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
  }  return n / 10;
}

export const CUBE_VERTICES = faces.length * triangles.length;

export function sectionKey(position: SectionPosition): string {
  return position.join(",");
}

export function cellIndex(x: number, y: number, z: number): number {
  return x + SECTION_SIZE * (z + SECTION_SIZE * y);
}

function boundaryChanged(previous: Uint16Array, next: Uint16Array, [dx, dy, dz]: SectionPosition): boolean {
  for (let y = dy > 0 ? SECTION_MASK : 0; y <= (dy < 0 ? 0 : SECTION_MASK); y++) {
    for (let z = dz > 0 ? SECTION_MASK : 0; z <= (dz < 0 ? 0 : SECTION_MASK); z++) {
      for (let x = dx > 0 ? SECTION_MASK : 0; x <= (dx < 0 ? 0 : SECTION_MASK); x++) {
        const i = cellIndex(x, y, z);
        if (previous[i] !== next[i]) return true;
      }
    }
  }
  return false;
}

export class Terrain {
  private readonly sections = new Map<string, { position: SectionPosition; states: Uint16Array }>();
  private readonly dirty = new Map<string, SectionPosition>();
  private readonly air = new Set<number>();
  private textures: TileSource | null = null;
  private reportedFor: TileSource | null = null;
  private readonly reportedStates = new Uint8Array(65536);
  private readonly reportedUnknown = new Set<number>();

  constructor(airStateIds: Iterable<number>, private readonly reportMissing?: (missing: MissingTexture) => void) {
    for (const id of airStateIds) {
      if (!Number.isInteger(id) || id < 0 || id > 65535) throw new RangeError("Invalid air state ID");
      this.air.add(id);
    }
  }

  replaceSection(position: SectionPosition, states: Uint16Array | null): boolean {
    if (position.length !== 3 || position.some(value => !Number.isInteger(value) || value < -2147483648 || value > 2147483647)) {
      throw new RangeError("Expected signed 32-bit section coordinates");
    }
    if (states !== null && states.length !== SECTION_VOLUME) {
      throw new RangeError(`Expected ${SECTION_VOLUME} section states`);
    }

    const key = sectionKey(position);
    const previous = this.sections.get(key);
    if (previous && states?.every((state, i) => state === previous.states[i])) return false;

    const populated = states !== null && !states.every(id => this.air.has(id));
    if (!populated && !previous) return false;
    if (populated) {
      const storedPosition: SectionPosition = previous?.position ?? [...position];
      this.sections.set(key, { position: storedPosition, states: states.slice() });
      this.dirty.set(key, storedPosition);
    } else {
      this.sections.delete(key);
      this.dirty.delete(key);
    }

    const markNeighbor = (step: SectionPosition, diagonal = false) => {
      const key = sectionKey(offset(position, step));
      const neighbor = this.sections.get(key);
      if (neighbor && (!diagonal || !previous || !populated || boundaryChanged(previous.states, states, step))) {
        this.dirty.set(key, neighbor.position);
      }
    };
    for (const face of faces) markNeighbor(face.step);
    if (this.textures?.liquidFor) {
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1) markNeighbor([dx, dy, dz], true);
      }
    }
    return true;
  }

  setTextures(source: TileSource | null): void {
    if (this.textures === source) return;
    this.textures = source;
    if (source && source !== this.reportedFor) {
      this.reportedFor = source;
      this.reportedStates.fill(0);
      this.reportedUnknown.clear();
    }
    this.markAllDirty();
  }

  clear(): void {
    this.sections.clear();
    this.dirty.clear();
  }

  markAllDirty(): void {
    for (const [key, { position }] of this.sections) this.dirty.set(key, position);
  }

  /** Removes and returns up to `limit` dirty sections, nearest to `near` first when given. */
  takeDirty(limit = Infinity, near?: readonly number[]): SectionPosition[] {
    let entries = [...this.dirty];
    if (near) {
      const distance = ([, position]: [string, SectionPosition]): number =>
        position.reduce((sum, value, axis) => sum + (value * SECTION_SIZE + SECTION_SIZE / 2 - near[axis]) ** 2, 0);
      entries = entries.map(entry => [distance(entry), entry] as const).sort((a, b) => a[0] - b[0]).map(([, entry]) => entry);
    }
    const positions: SectionPosition[] = [];
    for (const [key, position] of entries) {
      if (positions.length >= limit) break;
      positions.push(position);
      this.dirty.delete(key);
    }
    return positions;
  }

  /** Queues a stored section for meshing again; positions without a section are ignored. */
  markDirty(position: SectionPosition): void {
    const key = sectionKey(position);
    const section = this.sections.get(key);
    if (section) this.dirty.set(key, section.position);
  }

  hasDirty(): boolean {
    return this.dirty.size > 0;
  }

  private stateAt(x: number, y: number, z: number): number | undefined {
    const section = this.sections.get(sectionKey([x >> 4, y >> 4, z >> 4]));
    return section?.states[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];
  }

  solidAt(x: number, y: number, z: number): boolean {
    const state = this.stateAt(x, y, z);
    return state !== undefined && !this.air.has(state);
  }

  /** A whole opaque cube: what can hide a neighbour's face or carry the crack overlay's culling. */
  opaqueAt(x: number, y: number, z: number): boolean {
    return this.covers(this.stateAt(x, y, z), 63);
  }

  private covers(state: number | undefined, mask: number): boolean {
    if (state === undefined || this.air.has(state)) return false;
    const binding = this.textures?.blockFor(state);
    if (binding) return (binding.opaque & mask) === mask;
    return !this.textures?.liquidFor?.(state);
  }

  private hides(binding: BlockBinding | undefined, state: number, adjacent: number | undefined, face: number): boolean {
    if (adjacent === undefined || this.air.has(adjacent)) return false;
    if (this.covers(adjacent, 1 << (face ^ 1))) return true;
    if (!binding || !(binding.selfCull & (1 << face))) return false;
    const other = this.textures?.blockFor(adjacent);
    if (!other || !(other.selfCull & (1 << (face ^ 1)))) return false;
    if (state === adjacent) return true;
    const block = this.textures?.blockIndexFor?.(state) ?? -1;
    return block >= 0 && block === this.textures?.blockIndexFor?.(adjacent);
  }

  private noteMissing(state: number): void {
    const { textures } = this;
    if (!textures || !this.reportMissing) return;
    if (Number.isInteger(state) && state >= 0 && state < 65536 && textures.registered?.(state) !== false) {
      if (this.reportedStates[state]) return;
      this.reportedStates[state] = 1;
    } else {
      if (this.reportedUnknown.has(state) || this.reportedUnknown.size > MAX_MISSING_REPORTS) return;
      this.reportedUnknown.add(state);
      if (this.reportedUnknown.size > MAX_MISSING_REPORTS) {
        console.warn(`Missing block models: more than ${MAX_MISSING_REPORTS} unregistered state IDs; further reports suppressed`);
        return;
      }
    }
    this.reportMissing({ state, name: textures.nameFor?.(state) });
  }

  hasSection(key: string): boolean {
    return this.sections.has(key);
  }

  /** Opaque and cutout geometry, or with `translucent` the blended pass: water and translucent faces. */
  mesh(position: SectionPosition, translucent = false): Uint8Array | null {
    const section = this.sections.get(sectionKey(position));
    if (!section) return null;
    const { states } = section;
    const neighbors = faces.map(face => this.sections.get(sectionKey(offset(position, face.step)))?.states);
    let bytes = new Uint8Array(1024 * VERTEX_STRIDE);
    let view = new DataView(bytes.buffer);
    let length = 0;
    let truncated = false;
    const textures = this.textures;
    const columns = textures?.columns ?? 1;

    const adjacentAt = (x: number, y: number, z: number, f: number): number | undefined => {
      const [dx, dy, dz] = faces[f].step;
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const outside = nx < 0 || ny < 0 || nz < 0 || nx === SECTION_SIZE || ny === SECTION_SIZE || nz === SECTION_SIZE;
      return outside
        ? neighbors[f]?.[cellIndex(nx & SECTION_MASK, ny & SECTION_MASK, nz & SECTION_MASK)]
        : states[cellIndex(nx, ny, nz)];
    };

    const liquidNeighbors = new Map<number, Uint16Array | undefined>();
    const liquidStateAt = (x: number, y: number, z: number): number | undefined => {
      const dx = x >> 4, dy = y >> 4, dz = z >> 4;
      if ((dx | dy | dz) === 0) return states[cellIndex(x, y, z)];
      const key = dx + 3 * dy + 9 * dz;
      if (!liquidNeighbors.has(key)) {
        liquidNeighbors.set(key, this.sections.get(sectionKey(offset(position, [dx, dy, dz])))?.states);
      }
      return liquidNeighbors.get(key)?.[cellIndex(x & SECTION_MASK, y & SECTION_MASK, z & SECTION_MASK)];
    };

    const emit = (
      x: number, y: number, z: number, corners: readonly number[], uv: readonly number[] | undefined,
      color: readonly number[], tile: number, material: number, face: number, brightness: number,
    ) => {
      if (length + quadOrder.length * VERTEX_STRIDE > MAX_SECTION_BYTES) {
        truncated = true;
        return;
      }
      if (length + quadOrder.length * VERTEX_STRIDE > bytes.length) {
        const larger = new Uint8Array(Math.min(bytes.length * 2, MAX_SECTION_BYTES));
        larger.set(bytes);
        bytes = larger;
        view = new DataView(bytes.buffer);
      }
      const tileX = tile < 0 ? NO_TILE_BYTE : tile % columns;
      const tileY = tile < 0 ? NO_TILE_BYTE : Math.floor(tile / columns);
      const darkness = shadeDarkness(brightness);
      for (const index of quadOrder) {
        const cx = corners[index * 3], cy = corners[index * 3 + 1], cz = corners[index * 3 + 2];
        view.setInt16(length, Math.round((x + cx) * VERTEX_POSITION_SCALE), true);
        view.setInt16(length + 2, Math.round((y + cy) * VERTEX_POSITION_SCALE), true);
        view.setInt16(length + 4, Math.round((z + cz) * VERTEX_POSITION_SCALE), true);
        bytes[length + 6] = color[0];
        bytes[length + 7] = color[1];
        bytes[length + 8] = color[2];
        const u = uv ? uv[index * 2] : faceUv(face, cx, cy, cz)[0];
        const v = uv ? uv[index * 2 + 1] : faceUv(face, cx, cy, cz)[1];
        bytes[length + 9] = Math.round(u * VERTEX_UV_SCALE);
        bytes[length + 10] = Math.round(v * VERTEX_UV_SCALE);
        bytes[length + 11] = tileX;
        bytes[length + 12] = tileY;
        bytes[length + 13] = material;
        bytes[length + 14] = darkness;
        bytes[length + 15] = 0;
        length += VERTEX_STRIDE;
      }
    };

    for (let y = 0; y < SECTION_SIZE; y++) {
      for (let z = 0; z < SECTION_SIZE; z++) {
        for (let x = 0; x < SECTION_SIZE; x++) {
          const state = states[cellIndex(x, y, z)];
          if (this.air.has(state)) continue;
          const liquid = textures?.liquidFor?.(state);
          if (liquid) {
            if ((liquid.kind === "water") !== translucent) continue;
            this.meshLiquid(liquid, state, x, y, z, adjacentAt, liquidStateAt, emit);
            continue;
          }

          const binding = textures?.blockFor(state);
          if (binding) {
            const { quads, layers, tiles } = binding;
            for (let q = 0; q < quads.length; q++) {
              const quad = quads[q];
              const layer = layers[quad.slot];
              if ((layer === LAYER_TRANSLUCENT) !== translucent) continue;
              if (quad.cull >= 0 && this.hides(binding, state, adjacentAt(x, y, z, quad.cull), quad.cull)) continue;
              const material = layer === LAYER_CUTOUT ? 1 : layer === LAYER_TRANSLUCENT ? TRANSLUCENT_MATERIAL : 0;
              emit(x, y, z, quad.corners, quad.uv, quad.tinted && binding.tint ? binding.tint : white,
                tiles[quad.slot], material, 0, quad.brightness);
            }
            continue;
          }

          if (translucent) continue;
          let color: readonly number[] | undefined;
          for (let f = 0; f < faces.length; f++) {
            if (this.hides(undefined, state, adjacentAt(x, y, z, f), f)) continue;
            if (!color) {
              color = stateColor(state);
              this.noteMissing(state);
            }
            emit(x, y, z, faces[f].corners, undefined, color, -1, 0, f, FACE_SHADE[f]);
          }
        }
      }
    }
    if (truncated) console.warn(`Section ${position.join(",")} exceeds ${MAX_SECTION_BYTES >> 20} MiB of terrain vertices; skipped the rest`);
    return length ? bytes.subarray(0, length) : null;
  }

  private meshLiquid(
    liquid: LiquidState, state: number, x: number, y: number, z: number,
    adjacentAt: (x: number, y: number, z: number, f: number) => number | undefined,
    liquidStateAt: (x: number, y: number, z: number) => number | undefined,
    emit: (x: number, y: number, z: number, corners: readonly number[], uv: readonly number[] | undefined,
      color: readonly number[], tile: number, material: number, face: number, brightness: number) => void,
  ): void {
    const sameLiquid = (other: number | undefined) => other !== undefined && this.textures?.liquidFor?.(other)?.kind === liquid.kind;
    const coveredTop = this.covers(adjacentAt(x, y, z, 2), 1 << 3);
    const visible = faces.map((_, f) => {
      const adjacent = adjacentAt(x, y, z, f);
      return !sameLiquid(adjacent) && !this.covers(adjacent, 1 << (f ^ 1));
    });
    if (!coveredTop && !visible.some(Boolean)) return;
    const { heights, flowUv } = liquidSurface(liquid.level, (dx, dy, dz) => {
      const nearby = liquidStateAt(x + dx, y + dy, z + dz);
      if (nearby === undefined || this.air.has(nearby)) return EMPTY;
      const other = this.textures?.liquidFor?.(nearby);
      return other?.kind === liquid.kind ? other.level + 1 : BLOCKED;
    });
    if (coveredTop && heights.some(height => height < 1)) visible[2] = true;
    for (let f = 0; f < faces.length; f++) {
      if (!visible[f]) continue;
      const rotated = f === 2 && flowUv !== undefined;
      const flowing = rotated || (f !== 2 && f !== 3);
      const corners = faces[f].corners.map((value, i, coords) => {
        if (i % 3 !== 1 || value === 0) return value;
        const cx = coords[i - 1], cz = coords[i + 1];
        return heights[cx === 0 ? cz : 3 - cz];
      });
      emit(x, y, z, corners, rotated ? flowUv : undefined, white, flowing ? liquid.flow : liquid.still,
        liquidMaterial(liquid.kind, flowing, rotated), f, FACE_SHADE[f]);
    }
  }
}
