import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { RenderQuality } = load("render-quality");

function fixture() {
  const quality = new RenderQuality();
  let now = 0;
  quality.sample(now, 0, false);
  return {
    quality,
    frame(interval = 40, continuous = true, duration = interval) {
      now += interval;
      return quality.sample(now, duration, continuous);
    },
    frames(count, interval = 40, continuous = true, duration = interval) {
      for (let i = 0; i < count; i++) this.frame(interval, continuous, duration);
    },
  };
}

test("requires sustained pressure and reduces one step per pressure window", () => {
  const f = fixture();
  assert.equal(f.quality.scale, 1);
  f.frames(24);
  assert.equal(f.quality.scale, 1);
  assert.equal(f.frame(), true);
  assert.equal(f.quality.scale, 0.9);
  assert.equal(f.frame(), false);
  f.frames(24);
  assert.equal(f.quality.scale, 0.8);
});

test("a stable 30 Hz frame cap keeps native resolution", () => {
  const f = fixture();
  f.frames(300, 1000 / 30);
  assert.equal(f.quality.scale, 1);
});

test("isolated spikes and interrupted pressure do not lower resolution", () => {
  const f = fixture();
  for (let i = 0; i < 10; i++) {
    f.frames(20);
    f.frame(16);
  }
  assert.equal(f.quality.scale, 1);
  f.frames(20);
  f.frame(20);
  f.frames(20);
  assert.equal(f.quality.scale, 1);
});

test("sustained pressure is bounded at half resolution", () => {
  const f = fixture();
  f.frames(500);
  assert.equal(f.quality.scale, 0.5);
  assert.equal(f.frame(), false);
});

test("healthy continuous frames recover more slowly and remain bounded", () => {
  const f = fixture();
  f.frames(50);
  assert.equal(f.quality.scale, 0.8);
  f.frames(312, 16);
  assert.equal(f.quality.scale, 0.8);
  assert.equal(f.frame(16), true);
  assert.equal(f.quality.scale, 0.9);
  f.frames(313, 16);
  assert.equal(f.quality.scale, 1);
  f.frames(1000, 16);
  assert.equal(f.quality.scale, 1);
});

test("interrupted healthy frames and the hysteresis band do not trigger recovery", () => {
  const f = fixture();
  f.frames(25);
  for (let i = 0; i < 4; i++) {
    f.frames(200, 16);
    f.frame(20);
  }
  assert.equal(f.quality.scale, 0.9);
});

test("demand-driven idle intervals recover without being treated as pressure", () => {
  const f = fixture();
  f.frames(75);
  assert.ok(Math.abs(f.quality.scale - 0.7) < 1e-8);
  f.frames(3, 500, false);
  assert.ok(Math.abs(f.quality.scale - 0.7) < 1e-8);
  assert.equal(f.frame(500, false), true);
  assert.equal(f.quality.scale, 0.8);
  assert.equal(f.frame(4000, false), true);
  assert.equal(f.quality.scale, 1);
  f.frames(50, 50, false);
  assert.equal(f.quality.scale, 1);
});

test("idle intervals interrupt pressure and continuous rendering interrupts idle recovery", () => {
  const f = fixture();
  f.frames(24);
  f.frame(16, false);
  f.frames(24);
  assert.equal(f.quality.scale, 1);
  f.frame();
  assert.equal(f.quality.scale, 0.9);
  f.frame(1500, false);
  f.frame(20);
  f.frame(500, false);
  assert.equal(f.quality.scale, 0.9);
});

test("visibility gaps and invalid or nonmonotonic samples clear timing evidence", () => {
  const f = fixture();
  f.frames(24);
  f.frame(5000);
  assert.equal(f.quality.scale, 1);
  f.frames(24);
  assert.equal(f.quality.scale, 1);
  assert.equal(f.quality.sample(NaN, 40, true), false);
  f.frames(24);
  assert.equal(f.quality.scale, 1);
  assert.equal(f.quality.sample(-1, 40, true), false);
  assert.equal(f.quality.sample(-1, 40, true), false);
  assert.equal(f.quality.sample(0, Infinity, true), false);
  assert.equal(f.quality.sample(0, -1, true), false);
  assert.equal(f.quality.scale, 1);
});

test("reset restores full scale and discards timing evidence", () => {
  const f = fixture();
  f.frames(50);
  f.quality.reset();
  assert.equal(f.quality.scale, 1);
  assert.equal(f.frame(10000), false);
  f.frames(24);
  assert.equal(f.quality.scale, 1);
  assert.equal(f.frame(), true);
  assert.equal(f.quality.scale, 0.9);
});

test("sustained 300ms continuous frames reduce scale while real gaps still clear evidence", () => {
  const f = fixture();
  f.frames(3, 300);
  assert.equal(f.quality.scale, 1);
  assert.equal(f.frame(300), true);
  assert.equal(f.quality.scale, 0.9);
  f.frames(3, 300);
  f.frame(1500);
  f.frames(3, 300);
  assert.equal(f.quality.scale, 0.9);
});
