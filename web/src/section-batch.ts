import { FIRST_LIQUID_MATERIAL, LIQUID_SPRITES } from "./liquid.js";
import type { Vec3 } from "./camera.js";
import { MARK_OFFSET, SECTION_SIZE, SHADE_OFFSET, VERTEX_POSITION_SCALE, VERTEX_STRIDE, type SectionPosition } from "./terrain.js";

const regionSections = 4;
const regionSize = regionSections * SECTION_SIZE;

export function sameRegion(a: SectionPosition, b: SectionPosition): boolean {
  return a.every((value, axis) => Math.floor(value / regionSections) === Math.floor(b[axis] / regionSections));
}

type Bounds = readonly [min: Vec3, max: Vec3];

interface Section {
  position: SectionPosition;
  bytes: Uint8Array;
  bounds: Bounds;
  liquids: number;
  first: number;
  count: number;
  region: Region;
}

interface Region {
  key: string;
  origin: Vec3;
  sections: Set<Section>;
  buffer: WebGLBuffer | null;
  dirty: boolean;
}

export interface SectionBatchStats {
  readonly sections: number;
  readonly visible: number;
  readonly draws: number;
  readonly vertices: number;
  readonly uploadBytes: number;
}

export function boundsInFrustum(camera: ArrayLike<number>, eye: Vec3, [min, max]: Bounds): boolean {
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const x = camera[3] + sign * camera[axis];
      const y = camera[7] + sign * camera[4 + axis];
      const z = camera[11] + sign * camera[8 + axis];
      const w = camera[15] + sign * camera[12 + axis];
      const distance = x * ((x >= 0 ? max[0] : min[0]) - eye[0])
        + y * ((y >= 0 ? max[1] : min[1]) - eye[1])
        + z * ((z >= 0 ? max[2] : min[2]) - eye[2]) + w;
      if (distance < -1e-5 * Math.hypot(x, y, z)) return false;
    }
  }
  return true;
}

export class SectionBatch {
  private readonly sections = new Map<string, Section>();
  private readonly regions = new Map<string, Region>();

  constructor(private readonly gl: WebGL2RenderingContext) {}

  get size(): number { return this.sections.size; }

  keys(): Iterable<string> { return this.sections.keys(); }

  visibleLiquids(camera: ArrayLike<number>, eye: Vec3): number {
    let active = 0;
    for (const section of this.sections.values()) {
      if (section.liquids && boundsInFrustum(camera, eye, section.bounds)) active |= section.liquids;
    }
    return active;
  }

  set(key: string, position: SectionPosition, data: Uint8Array | null): void {
    if (!data?.byteLength) {
      this.delete(key);
      return;
    }
    if (data.byteLength % (VERTEX_STRIDE * 3) !== 0) throw new RangeError("Expected packed triangles");
    if (!position.every(Number.isSafeInteger)) throw new RangeError("Expected integer section coordinates");
    const coordinates = position.map(value => Math.floor(value / regionSections));
    const regionKey = coordinates.join(",");
    const origin = coordinates.map(value => value * regionSize) as unknown as Vec3;
    const bytes = data.slice();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < bytes.length; offset += VERTEX_STRIDE) {
      for (let axis = 0; axis < 3; axis++) {
        const local = view.getInt16(offset + axis * 2, true);
        const rebased = local + (position[axis] * SECTION_SIZE - origin[axis]) * VERTEX_POSITION_SCALE;
        if (rebased < -32768 || rebased > 32767) throw new RangeError("Packed position exceeds region range");
        view.setInt16(offset + axis * 2, rebased, true);
        const world = position[axis] * SECTION_SIZE + local / VERTEX_POSITION_SCALE;
        min[axis] = Math.min(min[axis], world);
        max[axis] = Math.max(max[axis], world);
      }
    }
    const previous = this.sections.get(key);
    if (previous?.region.key === regionKey) previous.region.sections.delete(previous);
    else this.delete(key);
    let region = this.regions.get(regionKey);
    if (!region) {
      region = { key: regionKey, origin, sections: new Set(), buffer: null, dirty: true };
      this.regions.set(regionKey, region);
    }
    let liquids = 0;
    for (let i = 13; i < bytes.length; i += VERTEX_STRIDE * 3) {
      const material = bytes[i];
      if (material >= FIRST_LIQUID_MATERIAL) liquids |= 1 << ((material - FIRST_LIQUID_MATERIAL) % LIQUID_SPRITES.length);
    }
    const section: Section = {
      liquids, position: [...position], bytes, bounds: [min, max], first: 0, count: bytes.length / VERTEX_STRIDE, region,
    };
    region.sections.add(section);
    region.dirty = true;
    this.sections.set(key, section);
  }

  delete(key: string): boolean {
    const section = this.sections.get(key);
    if (!section) return false;
    const region = section.region;
    region.sections.delete(section);
    if (region.sections.size === 0) {
      if (region.buffer) this.gl.deleteBuffer(region.buffer);
      this.regions.delete(region.key);
    }
    return this.sections.delete(key);
  }

  clear(): void {
    for (const region of this.regions.values()) if (region.buffer) this.gl.deleteBuffer(region.buffer);
    this.regions.clear();
    this.sections.clear();
  }

  dispose(): void { this.clear(); }

  upload(): number {
    const gl = this.gl;
    let uploaded = 0;
    for (const region of this.regions.values()) {
      if (!region.dirty) continue;
      const length = [...region.sections].reduce((sum, section) => sum + section.bytes.length, 0);
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const section of region.sections) {
        section.first = offset / VERTEX_STRIDE;
        bytes.set(section.bytes, offset);
        offset += section.bytes.length;
      }
      if (!region.buffer) region.buffer = gl.createBuffer();
      if (!region.buffer) throw new Error("Could not allocate section batch buffer");
      gl.bindBuffer(gl.ARRAY_BUFFER, region.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      region.dirty = false;
      uploaded += length;
    }
    return uploaded;
  }

  draw(camera: ArrayLike<number>, eye: Vec3, offset: WebGLUniformLocation, backToFront = false): SectionBatchStats {
    const uploadBytes = this.upload();
    const visible: Section[] = [];
    for (const region of this.regions.values()) {
      for (const section of region.sections) {
        if (boundsInFrustum(camera, eye, section.bounds)) visible.push(section);
      }
    }
    if (backToFront) {
      const distance = (section: Section): number => section.position.reduce(
        (sum, value, axis) => sum + (value * SECTION_SIZE + SECTION_SIZE / 2 - eye[axis]) ** 2, 0,
      );
      visible.sort((a, b) => distance(b) - distance(a));
    }
    const gl = this.gl;
    let bound: Region | null = null;
    let draws = 0, vertices = 0;
    for (let index = 0; index < visible.length; index++) {
      const section = visible[index];
      const region = section.region;
      if (bound !== region) {
        gl.bindBuffer(gl.ARRAY_BUFFER, region.buffer);
        gl.uniform3f(offset, region.origin[0] - eye[0], region.origin[1] - eye[1], region.origin[2] - eye[2]);
        for (let attribute = 0; attribute <= 6; attribute++) gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(0, 3, gl.SHORT, false, VERTEX_STRIDE, 0);
        gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, VERTEX_STRIDE, 6);
        gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, false, VERTEX_STRIDE, 9);
        gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, VERTEX_STRIDE, 11);
        gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, false, VERTEX_STRIDE, 13);
        gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, true, VERTEX_STRIDE, SHADE_OFFSET);
        gl.vertexAttribPointer(6, 1, gl.UNSIGNED_BYTE, false, VERTEX_STRIDE, MARK_OFFSET);
        bound = region;
      }
      let count = section.count;
      while (index + 1 < visible.length) {
        const next = visible[index + 1];
        if (next.region !== region || next.first !== section.first + count) break;
        count += next.count;
        index++;
      }
      gl.drawArrays(gl.TRIANGLES, section.first, count);
      draws++;
      vertices += count;
    }
    return { sections: this.size, visible: visible.length, draws, vertices, uploadBytes };
  }
}
