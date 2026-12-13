import { lookupsFromData, type BlockMesh, type LookupData } from "./atlas.js";
import { Terrain, type SectionPosition, type TerrainModel, type TileSource, type TerrainSnapshot, type MissingTexture } from "./terrain.js";

interface StateTexture {
  tiles?: readonly number[];
  model?: TerrainModel;
  variant: number;
  name?: string;
  invisible: boolean;
  opaque: boolean;
  registered: boolean;
}

export interface WorkerTextures {
  columns: number;
  meshes?: readonly BlockMesh[];
  states?: readonly StateTexture[];
  lookupData?: LookupData;
}

export interface MeshRequest {
  id: number;
  position: SectionPosition;
  snapshot: Omit<TerrainSnapshot, "textures">;
}

export type WorkerRequest = { textures: WorkerTextures | null } | MeshRequest;

export interface MeshResult {
  id: number;
  vertices: readonly [Uint8Array | null, Uint8Array | null];
  cpuMs: number;
  missing: readonly MissingTexture[];
}

export function serializeTextures(source: TileSource & { lookupData?: LookupData }): WorkerTextures {
  if (source.lookupData) return { columns: source.columns, meshes: source.meshes, lookupData: source.lookupData };
  return {
    columns: source.columns,
    meshes: source.meshes,
    states: Array.from({ length: 65536 }, (_, state) => ({
      tiles: source.tilesFor(state), model: source.modelFor?.(state), variant: source.variantFor?.(state) ?? 0,
      name: source.nameFor?.(state), invisible: source.invisibleFor?.(state) ?? false,
      opaque: source.opaqueFor?.(state) ?? false, registered: source.registered?.(state) ?? true,
    })),
  };
}

export function restoreTextures(source: WorkerTextures | null): TileSource | null {
  if (!source) return null;
  if (source.lookupData) return { columns: source.columns, meshes: source.meshes, ...lookupsFromData(source.lookupData) };
  const states = source.states ?? [];
  return {
    columns: source.columns, meshes: source.meshes,
    tilesFor: state => states[state]?.tiles,
    modelFor: state => states[state]?.model,
    variantFor: state => states[state]?.variant ?? 0,
    nameFor: state => states[state]?.name,
    invisibleFor: state => states[state]?.invisible ?? false,
    opaqueFor: state => states[state]?.opaque ?? false,
    registered: state => states[state]?.registered ?? false,
  };
}

export function meshRequest(request: MeshRequest, textures: TileSource | null): MeshResult {
  const started = performance.now();
  const missing: MissingTexture[] = [];
  const terrain = new Terrain(request.snapshot.air, undefined, value => missing.push(value));
  terrain.setTextures(textures);
  for (const section of request.snapshot.sections) terrain.replaceSection(section.position, section.states);
  terrain.setMarks(request.position, request.snapshot.marks);
  const vertices = [terrain.mesh(request.position), terrain.mesh(request.position, true)] as const;
  return { id: request.id, vertices, cpuMs: performance.now() - started, missing };
}
