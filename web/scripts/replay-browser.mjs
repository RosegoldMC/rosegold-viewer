import { TerrainRenderer } from "/source/renderer.js";
import { Terrain } from "/source/terrain.js";
import { ViewerTerrain } from "/source/viewer-terrain.js";
import { distribution, replayAtlas, replayDuration, replayEvents, replayPhases } from "/test/replay-fixture.mjs";

const canvas = document.querySelector("canvas");
const nativeRAF = window.requestAnimationFrame.bind(window);
const terrains = new Set();
const queued = new WeakMap();
const meshSamples = [], submissions = [], frameSamples = [], gpuQueries = [], gpuSamples = [], arrivals = [];
let renderer, gl, gpuExtension, start = 0, uploadBytes = 0, uploadCalls = 0, firstTerrain = null, activeDraw = null;
let maxOutstanding = 0, lastUpload = 0, clearColor = [0, 0, 0, 255];
const phaseAt = time => replayPhases.find(([, from, to]) => time >= from && time < to)?.[0] ?? "outside";
const pendingCount = () => {
  if (renderer?.meshWork) {
    const count = renderer.meshWork.outstanding + [...terrains].reduce((n, terrain) => n + (terrain.dirty?.size ?? 0), 0);
    maxOutstanding = Math.max(maxOutstanding, count);
    return count;
  }
  let count = 0;
  for (const terrain of terrains) {
    const keys = new Set(terrain.dirty?.keys() ?? []);
    for (const key of queued.get(terrain) ?? []) if (terrain.hasSection(key)) keys.add(key);
    count += keys.size;
  }
  maxOutstanding = Math.max(maxOutstanding, count);
  return count;
};
for (const method of ["takeDirty", "mesh", "clear"]) {
  const original = Terrain.prototype[method];
  Terrain.prototype[method] = function (...args) {
    terrains.add(this);
    if (!queued.has(this)) queued.set(this, new Set());
    const before = performance.now();
    const value = original.apply(this, args);
    if (method === "takeDirty") for (const position of value) queued.get(this).add(position.join(","));
    if (method === "mesh") {
      meshSamples.push({ at: before - start, ms: performance.now() - before, water: Boolean(args[1]) });
      if (args[1]) queued.get(this).delete(args[0].join(","));
    }
    if (method === "clear") {
      queued.get(this).clear();
      for (const arrival of arrivals) if (arrival.terrain && arrival.settled === undefined) arrival.cancelled = true;
    }
    return value;
  };
}

function instrumentGL(context) {
  const originalBufferData = context.bufferData.bind(context);
  context.bufferData = (...args) => {
    const data = args[1];
    uploadBytes += typeof data === "number" ? data : (args[4] ?? data?.length ?? 0) * (data?.BYTES_PER_ELEMENT ?? 1);
    uploadCalls++;
    lastUpload = performance.now() - start;
    return originalBufferData(...args);
  };
  const originalDraw = context.drawArrays.bind(context);
  context.drawArrays = (...args) => {
    if (activeDraw && args[0] === context.TRIANGLES && args[2] > 0) activeDraw.triangles += args[2] / 3;
    return originalDraw(...args);
  };
  const originalClearColor = context.clearColor.bind(context);
  context.clearColor = (...args) => {
    clearColor = args.map(value => Math.round(value * 255));
    return originalClearColor(...args);
  };
  for (const method of ["uniformMatrix4fv", "uniform3f"]) {
    const original = context[method].bind(context);
    context[method] = (...args) => {
      if (activeDraw && !activeDraw[method]) activeDraw[method] = method === "uniformMatrix4fv" ? [...args[2]] : args.slice(1);
      return original(...args);
    };
  }
  gpuExtension = context.getExtension("EXT_disjoint_timer_query_webgl2");
}
const originalContext = canvas.getContext.bind(canvas);
canvas.getContext = (...args) => {
  const context = originalContext(...args);
  if (context && args[0] === "webgl2" && !gl) {
    gl = context;
    instrumentGL(gl);
  }
  return context;
};

window.requestAnimationFrame = callback => nativeRAF(now => {
  const at = performance.now() - start;
  const sample = { at, frameTimestamp: now, cpuMs: 0, triangles: 0, pendingBefore: pendingCount(), pendingAfter: 0 };
  const query = gpuExtension ? gl.createQuery() : null;
  if (query) gl.beginQuery(gpuExtension.TIME_ELAPSED_EXT, query);
  activeDraw = sample;
  const before = performance.now();
  callback(now);
  sample.cpuMs = performance.now() - before;
  sample.meshWork = renderer?.meshWork ? { ...renderer.meshWork } : null;
  activeDraw = null;
  if (query) {
    gl.endQuery(gpuExtension.TIME_ELAPSED_EXT);
    gpuQueries.push({ query, at });
  }
  sample.pendingAfter = pendingCount();
  submissions.push(sample);
  if (firstTerrain === null && sample.triangles > 0) {
    const pixels = new Uint8Array(32 * 32 * 4);
    gl.readPixels(Math.floor(gl.drawingBufferWidth / 2) - 16, Math.floor(gl.drawingBufferHeight / 3) - 16, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let different = 0;
    for (let i = 0; i < pixels.length; i += 4) if ([0, 1, 2].some(axis => Math.abs(pixels[i + axis] - clearColor[axis]) > 8)) different++;
    if (different > 10) firstTerrain = { ms: performance.now() - start, nonBackgroundPixels: different };
  }
});

let workerJobs = 0;
function workerFactory() {
  const worker = new Worker('/source/mesh-worker.js', { type: 'module' });
  worker.addEventListener('message', ({ data }) => {
    workerJobs++;
    meshSamples.push({ at: performance.now() - start, ms: data.cpuMs, worker: true });
  });
  return worker;
}
const terrain = new ViewerTerrain(air => (renderer = new TerrainRenderer(canvas, { airStateIds: air, workerFactory })));
const events = replayEvents();
let eventIndex = 0, previousFrame = null;
function monitor(now) {
  const elapsed = performance.now() - start;
  if (previousFrame !== null) frameSamples.push({ at: elapsed, ms: now - previousFrame });
  previousFrame = now;
  const disjoint = gpuExtension && gl.getParameter(gpuExtension.GPU_DISJOINT_EXT);
  for (let i = gpuQueries.length - 1; i >= 0; i--) {
    const { query, at } = gpuQueries[i];
    if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
    if (!disjoint) gpuSamples.push({ at, ms: gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 });
    gl.deleteQuery(query);
    gpuQueries.splice(i, 1);
  }
  while (eventIndex < events.length && events[eventIndex].at <= elapsed) {
    const event = events[eventIndex++];
    if (event.batch) terrain.apply(event.batch);
    else renderer.setAtlas(replayAtlas(document));
    arrivals.push({ planned: event.at, actual: performance.now() - start, phase: phaseAt(event.at), terrain: Boolean(event.atlas || event.batch?.section) });
  }
  const outstanding = pendingCount();
  if (outstanding === 0) {
    const submission = submissions.at(-1);
    for (const arrival of arrivals) if (arrival.terrain && !arrival.cancelled && arrival.settled === undefined && submission?.at >= arrival.actual) {
      arrival.settled = submission.at + submission.cpuMs;
    }
  }
  if (elapsed < replayDuration) nativeRAF(monitor);
  else finish(elapsed);
}
function finish(elapsed) {
  const phases = Object.fromEntries(replayPhases.map(([name]) => {
    const frames = frameSamples.filter(sample => phaseAt(sample.at) === name);
    const draws = submissions.filter(sample => phaseAt(sample.at) === name);
    const meshes = meshSamples.filter(sample => phaseAt(sample.at) === name);
    const arrival = arrivals.findLast(sample => sample.phase === name && sample.terrain);
    return [name, {
      frameIntervalsMs: distribution(frames.map(sample => sample.ms)),
      rendererIntervalsMs: distribution(draws.slice(1).map((sample, i) => sample.frameTimestamp - draws[i].frameTimestamp)),
      cpuSubmissionMs: distribution(draws.map(sample => sample.cpuMs)),
      cpuMeshMs: distribution(meshes.map(sample => sample.ms)),
      meshTotalMs: meshes.reduce((sum, sample) => sum + sample.ms, 0),
      rendererFrames: draws.length,
      maxJobMs: renderer?.meshWork ? Math.max(0, ...draws.map(sample => sample.meshWork?.maxJobMs ?? 0)) : null,
      overruns: renderer?.meshWork ? draws.reduce((sum, sample) => sum + (sample.meshWork?.overruns ?? 0), 0) : null,
      distinctViewSubmissions: new Set(draws.filter(sample => sample.uniformMatrix4fv && sample.uniform3f).map(sample => [...sample.uniformMatrix4fv, ...sample.uniform3f].map(value => value.toFixed(5)).join(","))).size,
      settleAfterLastArrivalMs: arrival?.cancelled || arrival?.settled === undefined ? null : arrival.settled - arrival.actual,
      pendingAfterLastFrame: draws.at(-1)?.pendingAfter ?? null,
    }];
  }));
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  window.replayResult = {
    environment: {
      userAgent: navigator.userAgent, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
      renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      gpuTimerAvailable: Boolean(gpuExtension),
    },
    elapsedMs: elapsed, eventCount: events.length,
    firstVisibleTerrain: firstTerrain,
    frameIntervalsMs: distribution(frameSamples.map(sample => sample.ms)),
    cpuSubmissionMs: distribution(submissions.map(sample => sample.cpuMs)),
    cpuMeshMs: distribution(meshSamples.map(sample => sample.ms)),
    cpuMeshTotalMs: meshSamples.reduce((sum, sample) => sum + sample.ms, 0),
    gpuMs: distribution(gpuSamples.map(sample => sample.ms)),
    workerJobs, bufferUploadBytes: uploadBytes, bufferUploadCalls: uploadCalls,
    outstandingSections: pendingCount(), maxOutstandingSections: maxOutstanding, lastUploadMs: lastUpload,
    arrivalDelayMs: distribution(arrivals.map(sample => sample.actual - sample.planned)),
    phases,
    limitations: [
      "CPU submission is renderer rAF callback wall time, not GPU time; GPU timers are reported separately when supported.",
      "First visible terrain is a non-background readPixels probe after a submitted triangle draw, not display scanout; the one-time synchronous readback can affect startup cadence.",
      "Pending work combines new dirty sections with renderer outstanding jobs, or drained keys on legacy builds. Worker times include both passes, attributed on receipt; fallback timings are per pass.",
      "The monitor runs rAF during idle to measure cadence; rendererFrames, not monitor frames, measures renderer idle work.",
      "Synthetic atlas and sections do not establish production pack, entity, network, input, or physical-device behavior.",
    ],
  };
  renderer.dispose();
  for (const { query } of gpuQueries) gl.deleteQuery(query);
}
start = performance.now();
nativeRAF(monitor);
