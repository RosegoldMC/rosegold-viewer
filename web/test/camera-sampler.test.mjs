import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { CameraSampler } = load("camera-sampler");
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const look = yaw => [-Math.sin(yaw * Math.PI / 180), 0, Math.cos(yaw * Math.PI / 180)];

function fixture() {
  let now = 0;
  const camera = new CameraSampler(() => now);
  return { camera, at: value => { now = value; } };
}

test("snaps the first pose and interpolates position and shortest-path yaw using the clock", () => {
  const { camera, at } = fixture();
  assert.equal(camera.sample(), null);
  camera.setPose([0, 1, 0], look(179), 179);
  assert.deepEqual(camera.sample().eye, [0, 1, 0]);
  assert.equal(camera.moving, false);
  at(100);
  camera.setPose([2, 1, 0], look(-179), -179);
  at(150);
  const halfway = camera.sample();
  close(halfway.eye[0], 1);
  close(halfway.yaw, 180);
  close(halfway.look[0], 0);
  close(halfway.look[2], -1);
  assert.equal(camera.moving, true);
  at(200);
  assert.equal(camera.sample().yaw, -179);
  assert.equal(camera.moving, false);
});

test("repeated samples do not restart motion or shorten the next sample interval", () => {
  const { camera, at } = fixture();
  camera.setPose([0, 0, 0], look(0), 0);
  at(100);
  camera.setPose([2, 0, 0], look(0), 0);
  at(150);
  assert.equal(camera.setPose([2, 0, 0], look(0), 360), false);
  at(175);
  close(camera.sample().eye[0], 1.5);
  at(200);
  camera.setPose([4, 0, 0], look(0), 0);
  at(250);
  close(camera.sample().eye[0], 3);
});

test("retargets from the current displayed pose and bounds uneven arrivals", () => {
  const { camera, at } = fixture();
  camera.setPose([0, 0, 0], look(0), 0);
  at(100);
  camera.setPose([2, 0, 0], look(0), 0);
  at(150);
  camera.setPose([3, 0, 0], look(0), 0);
  close(camera.sample().eye[0], 1);
  at(175);
  close(camera.sample().eye[0], 2);
  at(400);
  camera.setPose([4, 0, 0], look(0), 0);
  at(520);
  close(camera.sample().eye[0], 4);
  assert.equal(camera.moving, false);
});

test("vertical look and opposing headings stay normalized and finite", () => {
  const { camera, at } = fixture();
  camera.setPose([0, 0, 0], [0, 1, 0], 180);
  at(100);
  camera.setPose([0, 0, 0], [0, -1, 0], 180);
  at(150);
  const pose = camera.sample();
  close(Math.hypot(...pose.look), 1);
  close(pose.look[1], 0);
  close(pose.look[2], -1);
});

test("teleports, long gaps, visibility snaps, manual transitions, and resets do not lag", () => {
  const { camera, at } = fixture();
  camera.setPose([0, 0, 0], look(0), 0);
  at(100);
  camera.setPose([20, 0, 0], look(0), 0);
  assert.equal(camera.sample().eye[0], 20);
  at(700);
  camera.setPose([21, 0, 0], look(0), 0);
  assert.equal(camera.sample().eye[0], 21);
  at(800);
  camera.setPose([22, 0, 0], look(0), 0);
  camera.snap();
  assert.equal(camera.sample().eye[0], 22);
  at(900);
  camera.setPose([23, 0, 0], look(0), 0);
  camera.setManual(true);
  assert.equal(camera.sample().eye[0], 23);
  at(1000);
  camera.setPose([24, 0, 0], look(0), 0);
  assert.equal(camera.sample().eye[0], 24);
  camera.setManual(false);
  at(1100);
  camera.setPose([25, 0, 0], look(0), 0);
  at(1150);
  close(camera.sample().eye[0], 24.5);
  camera.clear();
  assert.equal(camera.sample(), null);
  camera.setPose([2, 0, 0], look(0), 0);
  assert.equal(camera.sample().eye[0], 2);
  assert.equal(camera.moving, false);
});

test("rejects invalid poses without changing its target", () => {
  const { camera } = fixture();
  assert.throws(() => camera.setPose([NaN, 0, 0], look(0), 0), RangeError);
  assert.throws(() => camera.setPose([0, 0, 0], [0, 0, 0], 0), RangeError);
  assert.throws(() => camera.setPose([0, 0, 0], look(0), Infinity), RangeError);
  assert.equal(camera.sample(), null);
});

test("exactly opposite turns keep yaw and look on the same angular direction", () => {
  for (const [a, b] of [[1, 181], [181, 1], [0, 180], [-90, 90]]) {
    const { camera, at } = fixture();
    camera.setPose([0, 0, 0], look(a), a);
    at(100);
    camera.setPose([0, 0, 0], look(b), b);
    at(150);
    const pose = camera.sample();
    const heading = Math.atan2(-pose.look[0], pose.look[2]) * 180 / Math.PI;
    const wrapped = ((heading - pose.yaw + 180) % 360 + 360) % 360 - 180;
    close(wrapped, 0);
  }
});
