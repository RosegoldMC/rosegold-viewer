import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { distribution, replayDuration, replayEvents, replayPhases, replaySection } from "./replay-fixture.mjs";

test("replay fixtures are deterministic and retain startup, late atlas, crossing, reset, and idle", () => {
  const events = replayEvents();
  assert.deepEqual(events, replayEvents());
  assert.ok(events.every((event, i) => !i || event.at >= events[i - 1].at));
  assert.deepEqual(events[0].batch.air, [0]);
  assert.equal(events.filter(event => event.at === 0 && event.batch.section).length, 25);
  assert.ok(events.find(event => event.at === 650 && event.atlas));
  assert.deepEqual(events.find(event => event.at === 4_000).batch.center, [1, 0, 0]);
  assert.ok(events.find(event => event.at === 7_000 && event.batch.epoch === 2));
  assert.ok(events.every(event => event.at < 8_500));
  assert.equal(replayPhases.at(-1)[0], "stationary-idle");
  assert.equal(replayPhases.at(-1)[2], replayDuration);
});

test("replay churn changes neighboring sections without mutating previous fixtures", () => {
  const initial = replaySection(0, 0);
  const changed = replaySection(0, 0, 1);
  assert.equal(initial.states.length, 4096);
  assert.ok(initial.states.includes(1));
  assert.ok(initial.states.includes(2));
  assert.notDeepEqual(initial.states, changed.states);
  assert.deepEqual(initial, replaySection(0, 0));
  assert.deepEqual(replaySection(1, 0).position, [1, 0, 0]);
});

test("GPU disjoint invalidates every outstanding query, including unavailable results, with one flag read per pass", () => {
  const source = readFileSync(new URL("../scripts/replay-browser.mjs", import.meta.url), "utf8").replace(/^import .*;\n/gm, "");
  class Terrain {
    takeDirty() {}
    mesh() {}
    clear() {}
  }
  const state = runInNewContext(`${source}\n({
    monitor, queries: gpuQueries, samples: gpuSamples,
    setGL(context, extension) { gl = context; gpuExtension = extension; }
  });`, {
    Terrain, ViewerTerrain: class {},
    document: { querySelector: () => ({ getContext() {} }) },
    window: { requestAnimationFrame() {} },
    performance: { now: () => 0 },
    replayEvents: () => [], replayPhases: [], replayDuration: 1000,
  });
  const deleted = [];
  let disjoint = true, reads = 0, queryReads = 0;
  const gl = {
    QUERY_RESULT_AVAILABLE: "available", QUERY_RESULT: "result",
    getParameter: () => { reads++; const value = disjoint; disjoint = false; return value; },
    getQueryParameter: (query, name) => { queryReads++; return query[name]; },
    deleteQuery: query => deleted.push(query),
  };
  state.setGL(gl, { GPU_DISJOINT_EXT: "disjoint" });
  const ready = { available: true, result: 2e6 }, pending = { available: false, result: 3e6 };
  state.queries.push({query:ready, at:1}, {query:pending, at:2});
  state.monitor(0);
  assert.equal(reads, 1);
  assert.equal(queryReads, 0, "disjoint queries are discarded regardless of availability");
  assert.equal(state.queries.length, 0);
  assert.equal(state.samples.length, 0);
  assert.ok(deleted.includes(ready) && deleted.includes(pending));

  const clean = { available: true, result: 4e6 }, later = { available: false, result: 5e6 };
  state.queries.push({query:clean, at:3}, {query:later, at:4});
  state.monitor(1);
  assert.equal(reads, 2, "availability of multiple queries does not reread the disjoint flag");
  assert.equal(state.samples.length, 1);
  assert.equal(state.samples[0].ms, 4);
  assert.equal(state.queries.length, 1);
  later.available = true;
  state.monitor(2);
  assert.equal(reads, 3);
  assert.equal(state.samples.length, 2);
  assert.equal(state.samples[1].ms, 5);
  assert.equal(state.queries.length, 0);
});

test("replay summary uses nearest-rank percentiles without changing sample order", () => {
  const samples = [10, 1, 4, 2, 3];
  assert.deepEqual(distribution(samples), { count: 5, median: 3, p95: 10, worst: 10 });
  assert.deepEqual(samples, [10, 1, 4, 2, 3]);
  assert.deepEqual(distribution([]), { count: 0, median: null, p95: null, worst: null });
});
