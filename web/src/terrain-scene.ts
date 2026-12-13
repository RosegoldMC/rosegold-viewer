import { GHOST_NONE, splitGhosts } from "./ghosts.js";
import { describeMissingTexture, SECTION_VOLUME, sectionKey, Terrain, type SectionPosition, type TileSource } from "./terrain.js";

export class TerrainScene {
  readonly terrain: Terrain;
  readonly missingGhosts: Terrain;
  private readonly air: ReadonlySet<number>;
  private readonly emptyState: number;
  private readonly ghosts = new Map<string, { position: SectionPosition; cells: Uint16Array }>();

  constructor(airStateIds: Iterable<number>) {
    const air = [...airStateIds];
    this.terrain = new Terrain(air, undefined, missing => console.warn(describeMissingTexture(missing)));
    this.missingGhosts = new Terrain(air);
    this.air = new Set(air);
    this.emptyState = Math.min(...air);
  }

  get layers(): readonly Terrain[] {
    return [this.terrain, this.missingGhosts];
  }

  get hasGhosts(): boolean {
    return this.ghosts.size > 0;
  }

  replaceSection(position: SectionPosition, states: Uint16Array | null): boolean {
    if (!this.terrain.replaceSection(position, states)) return false;
    this.splitGhosts(sectionKey(position));
    return true;
  }

  setGhosts(position: SectionPosition, cells: Uint16Array | null): void {
    if (cells !== null && cells.length !== SECTION_VOLUME) throw new RangeError("Expected 4096 ghost cells");
    const key = sectionKey(position);
    const stored = cells?.some(cell => cell !== GHOST_NONE) ? { position: [...position] as SectionPosition, cells: cells.slice() } : null;
    if (stored) this.ghosts.set(key, stored);
    else if (!this.ghosts.delete(key)) return;
    this.splitGhosts(key, position);
  }

  private splitGhosts(key: string, removed?: SectionPosition): void {
    const ghost = this.ghosts.get(key);
    const position = ghost?.position ?? removed;
    if (!position) return;
    const { missing, conflict } = ghost
      ? splitGhosts(ghost.cells, this.terrain.statesAt(key), this.air, this.emptyState)
      : { missing: null, conflict: null };
    this.missingGhosts.replaceSection(position, missing);
    this.terrain.setMarks(position, conflict);
  }

  setTextures(source: TileSource | null): void {
    for (const terrain of this.layers) terrain.setTextures(source);
  }

  clear(): void {
    this.ghosts.clear();
    for (const terrain of this.layers) terrain.clear();
  }
}
