// Small synthetic atlases in the baked block format; no game assets.
export const FACE_CORNERS = [
  [16, 16, 16, 16, 0, 16, 16, 0, 0, 16, 16, 0],
  [0, 16, 0, 0, 0, 0, 0, 0, 16, 0, 16, 16],
  [0, 16, 0, 0, 16, 16, 16, 16, 16, 16, 16, 0],
  [0, 0, 16, 0, 0, 0, 16, 0, 0, 16, 0, 16],
  [0, 16, 16, 0, 0, 16, 16, 0, 16, 16, 16, 16],
  [16, 16, 0, 16, 0, 0, 0, 0, 0, 0, 16, 0],
];
export const FULL_UV = [0, 0, 0, 16, 16, 16, 16, 0];

/** One manifest quad tuple in sixteenths: corners, uv, slot, cullface, tinted, shade. */
export function quadTuple(corners, { uv = FULL_UV, slot = 0, cull = -1, tinted = 0, shade = -1 } = {}) {
  return [...corners, ...uv, slot, cull, tinted, shade];
}

/** Six cube faces, each culling toward its own side and using its own slot. */
export function cubeQuads() {
  return FACE_CORNERS.map((corners, face) => quadTuple(corners, { slot: face, cull: face }));
}

export function manifest(overrides = {}) {
  return { schema: 2, protocol: 777, tileSize: 16, columns: 2, rows: 1, states: [], bindings: [], geometries: [], palettes: [], quads: [], ...overrides };
}

/** An in-memory binding, as the parsed atlas exposes it. */
export function binding(quads, tiles, { layers = tiles.map(() => 0), tint, opaque = 0, selfCull = 0 } = {}) {
  return { quads, tiles, layers, tint, opaque, selfCull };
}

export function quad(corners16, { uv = FULL_UV, slot = 0, cull = -1, tinted = false, brightness = 1 } = {}) {
  return { corners: corners16.map(v => v / 16), uv: uv.map(v => v / 16), slot, cull, tinted, brightness };
}

const SHADE = [0.6, 0.6, 1, 0.5, 0.8, 0.8];

/** A full opaque cube binding with per-face tiles. */
export function cube(tiles, { layer = 0, selfCull = 0, tint } = {}) {
  const faces = Array.isArray(tiles) ? tiles : Array(6).fill(tiles);
  return binding(FACE_CORNERS.map((corners, face) => quad(corners, { slot: face, cull: face, brightness: SHADE[face] })), faces,
    { layers: Array(6).fill(layer), opaque: layer === 0 ? 63 : 0, selfCull, tint });
}

/** A TileSource over a state → binding map. */
export function source(bindings, { columns = 4, liquids = {}, blocks = {}, ...rest } = {}) {
  return {
    columns,
    blockFor: state => liquids[state] ? undefined : bindings[state],
    liquidFor: state => liquids[state],
    blockIndexFor: state => blocks[state] ?? -1,
    ...rest,
  };
}
