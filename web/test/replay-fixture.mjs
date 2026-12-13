export const replayDuration = 11_000;
export const replayPhases = [
  ["startup", 0, 1_000],
  ["steady-motion", 1_000, 2_500],
  ["uneven-arrivals", 2_500, 4_000],
  ["section-crossing", 4_000, 4_500],
  ["terrain-churn", 4_500, 7_000],
  ["world-reset", 7_000, 8_500],
  ["stationary-idle", 8_500, replayDuration],
];

export function replaySection(x, z, revision = 0) {
  const states = new Uint16Array(4096);
  const index = (x, y, z) => x + 16 * (z + 16 * y);
  for (let y = 0; y < 4; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) states[index(x, y, z)] = 1;
  for (let y = 4; y < 9; y++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const noise = (lx * 13 + lz * 7 + y * 11 + x * 3 + z * 5 + revision) % 17;
    if (noise === 0 || noise === 1) states[index(lx, y, lz)] = 1;
    else if (y === 4 && noise === 2) states[index(lx, y, lz)] = 2;
  }
  return { kind: "states", position: [x, 0, z], states };
}

export function replayEvents() {
  const events = [];
  let seq = 0;
  const batch = (at, values, epoch = 1) => events.push({ at, batch: { epoch, seq: ++seq, status: "ready", protocol: 777, yaw: 0, ...values } });
  batch(0, { air: [0], center: [0, 0, 0], eye: [8, 12, -12], look: [0, -0.3, 1] });
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) batch(0, { section: replaySection(x, z) });
  events.push({ at: 650, atlas: true });
  for (let i = 0; i < 25; i++) batch(1_000 + i * 60, { eye: [8 + i * 0.25, 12, -12 + i * 0.15], look: [Math.sin(i * 0.03) * 0.15, -0.3, 1], yaw: i * 0.3 });
  const gaps = [60, 120, 40, 180, 60, 90, 250, 30, 70, 150, 60, 80, 100];
  let arrival = 2_500;
  for (const [i, gap] of gaps.entries()) {
    batch(arrival, { eye: [14 + i * 0.2, 12, -8 + i * 0.15], look: [0.15 - i * 0.01, -0.3, 1], yaw: 8 - i * 0.2 });
    arrival += gap;
  }
  batch(4_000, { center: [1, 0, 0], eye: [16.5, 12, -6], look: [0, -0.3, 1] });
  for (let z = -2; z <= 2; z++) batch(4_000, { section: replaySection(3, z) });
  for (let revision = 1; revision <= 24; revision++) {
    const at = 4_500 + (revision - 1) * 90;
    for (let z = -1; z <= 1; z++) for (let x = 0; x <= 2; x++) batch(at, { section: replaySection(x, z, revision) });
    batch(at, { eye: [16.5 + revision * 0.08, 12, -6], look: [0, -0.3, 1] });
  }
  batch(7_000, { air: [0], center: [0, 0, 0], eye: [8, 12, -12], look: [0, -0.3, 1] }, 2);
  for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) batch(7_000, { section: replaySection(x, z, 2) }, 2);
  batch(8_000, { eye: [8, 12, -12], look: [0, -0.3, 1] }, 2);
  return events.sort((a, b) => a.at - b.at);
}

export function replayAtlas(document) {
  const image = document.createElement("canvas");
  image.width = 32;
  image.height = 16;
  const context = image.getContext("2d");
  context.fillStyle = "#807158";
  context.fillRect(0, 0, 16, 16);
  context.fillStyle = "#4c9ad0";
  context.fillRect(16, 0, 16, 16);
  context.fillStyle = "#b4a783";
  for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x += 4) context.fillRect(x, y, 2, 2);
  return {
    image, columns: 2, rows: 1,
    lookupData: { ranges: [
      { min: 1, max: 1, faces: Array(6).fill(0) },
      { min: 2, max: 2, faces: Array(6).fill(1), model: 'water' },
    ] },
    tilesFor: state => Array(6).fill(state === 2 ? 1 : 0),
    modelFor: state => state === 2 ? "water" : undefined,
  };
}

export function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = fraction => sorted.length ? sorted[Math.ceil(fraction * sorted.length) - 1] : null;
  return { count: sorted.length, median: percentile(0.5), p95: percentile(0.95), worst: sorted.at(-1) ?? null };
}
