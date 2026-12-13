import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { ViewerTerrain } = load("viewer-terrain");

const batch = { status: "ready", epoch: 1, seq: 1, yaw: 0, air: [0], center: [0, 0, 0], eye: [0, 1, 0], look: [0, 0, 1] };

test("manual state follows renderer creation and replacement without changing authoritative poses", () => {
  const modes = [], poses = [], resets = [];
  let snaps = 0;
  const terrain = new ViewerTerrain(() => ({
    setManual: value => modes.push(value),
    snapCamera: () => snaps++,
    setPose: (eye, look, yaw) => poses.push({ eye, look, yaw }),
    clear: () => resets.push("clear"),
    dispose: () => resets.push("dispose"),
  }));
  terrain.setManual(true);
  terrain.snapCamera();
  terrain.apply(batch);
  assert.deepEqual(modes, [true]);
  assert.deepEqual(poses, [{ eye: batch.eye, look: batch.look, yaw: batch.yaw }]);
  terrain.setManual(true);
  assert.deepEqual(modes, [true], "repeated state is not forwarded");
  terrain.snapCamera();
  assert.equal(snaps, 1);
  terrain.setManual(false);
  assert.deepEqual(modes, [true, false]);
  terrain.apply({ ...batch, epoch: 2, air: [0, 4], eye: [2, 1, 0] });
  assert.deepEqual(modes, [true, false, false]);
  assert.deepEqual(resets, ["clear", "dispose"]);
  assert.deepEqual(poses.at(-1).eye, [2, 1, 0]);
});

test("applies mixed catchup records and evicts outside four horizontal and two vertical sections", () => {
  const replaced = [], removed = [];
  const terrain = new ViewerTerrain(() => ({
    setPose() {}, clear() {}, dispose() {},
    replaceSection: (position, states) => replaced.push({ position, states }),
    removeSection: position => removed.push(position),
  }));
  const states = new Uint16Array(4096).fill(1);
  const populated = position => ({ position, kind: "states", states });
  terrain.apply({ ...batch, section: populated([0, 0, 0]), sections: [
    populated([-4, 2, 4]), populated([4, -2, -4]), populated([0, 3, 0]), populated([5, 0, 0]),
  ] });
  assert.equal(terrain.sectionCount, 3);
  assert.equal(replaced.length, 3);
  terrain.apply({ ...batch, sections: [{ position: [0, 0, 0], kind: "air" }, { position: [4, -2, -4], kind: "unloaded" }] });
  assert.equal(terrain.sectionCount, 1);
  assert.deepEqual(replaced.at(-1), { position: [0, 0, 0], states: null });
  assert.deepEqual(removed, [[4, -2, -4]]);
  terrain.apply({ ...batch, center: [1, 0, 0] });
  assert.equal(terrain.sectionCount, 0);
  assert.deepEqual(removed.at(-1), [-4, 2, 4]);
  terrain.apply({ ...batch, sections: [populated([4, -2, -4])] });
  terrain.apply({ ...batch, center: [0, 1, 0] });
  assert.equal(terrain.sectionCount, 0);
  assert.deepEqual(removed.at(-1), [4, -2, -4]);
});

test("camera controls are compatible with a narrow sink that does not interpolate", () => {
  const terrain = new ViewerTerrain(() => ({ setPose() {}, clear() {}, dispose() {} }));
  terrain.apply(batch);
  terrain.setManual(true);
  terrain.snapCamera();
  terrain.setManual(false);
  terrain.reset();
});
