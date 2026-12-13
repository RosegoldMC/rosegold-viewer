import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { PendingSections } = load("pending-sections");
const { Terrain } = load("terrain");
const filled = () => new Uint16Array(4096).fill(1);

function drain(queue, now = 0) {
  const jobs = [];
  for (let job; (job = queue.take([8, 8, 8], [0, 0, 1], now));) jobs.push(job);
  return jobs;
}

test("coalesces layers and sections while preserving existing neighbor invalidation", () => {
  const terrain = new Terrain([0]), ghosts = new Terrain([0]);
  const queue = new PendingSections();
  terrain.replaceSection([0, 0, 0], filled());
  terrain.replaceSection([1, 0, 0], filled());
  ghosts.replaceSection([0, 0, 0], filled());
  queue.collect([terrain, ghosts], 0);
  const changed = filled();
  changed[15] = 0;
  terrain.replaceSection([0, 0, 0], changed);
  queue.collect([terrain, ghosts], 50);
  assert.equal(queue.size, 3);
  const jobs = drain(queue);
  assert.deepEqual(jobs.map(job => `${job.layer}:${job.key}`).sort(), ["0:0,0,0", "0:1,0,0", "1:0,0,0"]);
  assert.equal(jobs.find(job => job.key === "0,0,0" && job.layer === 0).queuedAt, 0);
  assert.equal(terrain.statesAt("0,0,0")[15], 0, "jobs use current state rather than snapshots");
});

test("prefers nearby visible sections, then serves old work without starvation", () => {
  const terrain = new Terrain([0]), queue = new PendingSections();
  for (const position of [[100, 0, 0], [0, 0, -2], [0, 0, 2], [0, 0, 1], [1, 0, 1]]) terrain.replaceSection(position, filled());
  queue.collect([terrain], 0);
  assert.equal(queue.take([8, 8, 8], [0, 0, 1], 0).key, "0,0,1");
  assert.equal(queue.take([8, 8, 8], [0, 0, 1], 0).key, "1,0,1");
  assert.equal(queue.take([8, 8, 8], [0, 0, 1], 0).key, "0,0,2");
  assert.equal(queue.take([8, 8, 8], [0, 0, 1], 0).key, "100,0,0", "every fourth job is oldest first");
  terrain.replaceSection([0, 0, 0], filled());
  queue.collect([terrain], 300);
  assert.equal(queue.take([8, 8, 8], [0, 0, 1], 300).key, "0,0,-2", "aged work wins over new nearby work");
});

test("eviction while queued, empty replacements, reset, and atlas changes discard stale work", () => {
  const terrain = new Terrain([0]), queue = new PendingSections();
  terrain.replaceSection([0, 0, 0], filled());
  queue.collect([terrain], 0);
  terrain.replaceSection([0, 0, 0], null);
  queue.collect([terrain], 10);
  assert.equal(queue.size, 0);
  terrain.replaceSection([1, 0, 0], filled());
  queue.collect([terrain], 20);
  terrain.replaceSection([1, 0, 0], new Uint16Array(4096));
  queue.collect([terrain], 30);
  assert.equal(queue.size, 0);
  terrain.replaceSection([2, 0, 0], filled());
  queue.collect([terrain], 40);
  queue.clear();
  terrain.setTextures({ columns: 1, tilesFor: () => [0, 0, 0, 0, 0, 0] });
  queue.collect([terrain], 50);
  assert.equal(queue.size, 1);
  assert.equal(drain(queue)[0].queuedAt, 50);
  terrain.clear();
  queue.collect([terrain], 60);
  assert.equal(queue.size, 0);
});
