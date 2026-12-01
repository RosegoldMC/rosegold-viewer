export const GHOST_NONE = 0xFFFF;

export interface GhostSplit {
  missing: Uint16Array | null;
  conflict: Uint8Array | null;
}

// A ghost whose cell already holds its state is built and hidden. Where a different non-air block
// holds the cell, `conflict` marks it with 1 so the real block can be tinted; the ghost could be inside it.
export function splitGhosts(ghosts: Uint16Array, real: Uint16Array | undefined, air: ReadonlySet<number>, empty: number): GhostSplit {
  let missing: Uint16Array | null = null;
  let conflict: Uint8Array | null = null;
  for (let i = 0; i < ghosts.length; i++) {
    const ghost = ghosts[i];
    if (ghost === GHOST_NONE) continue;
    const actual = real?.[i];
    if (actual === ghost) continue;
    if (actual === undefined || air.has(actual)) (missing ??= new Uint16Array(ghosts.length).fill(empty))[i] = ghost;
    else (conflict ??= new Uint8Array(ghosts.length))[i] = 1;
  }
  return { missing, conflict };
}
