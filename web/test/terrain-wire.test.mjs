import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../scripts/load-for-test.mjs";

const { decodeBatch, MAX_BATCH_BYTES } = load("wire");

function frame(fields, words = []) {
  const header = new TextEncoder().encode(JSON.stringify({ epoch: 1, seq: 1, status: "ready", protocol: 777, yaw: 0, ...fields }));
  const bytes = new Uint8Array(2 + header.length + words.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, header.length, true);
  bytes.set(header, 2);
  words.forEach((word, index) => view.setUint16(2 + header.length + index * 2, word, true));
  return decodeBatch(bytes);
}

const raw = { position: [0, 0, 0], kind: "states" };
const runs = { position: [-1, 2, 4], kind: "runs", runs: 2 };

test("retains single-section decoding and expands compact catchup before ghosts", () => {
  const words = Array.from({ length: 4096 }, (_, index) => index % 7);
  const single = frame({ section: raw }, words);
  assert.deepEqual(single.section.states, Uint16Array.from(words));
  assert.equal(single.sections, undefined);
  const batch = frame({ section: raw, sections: [runs, { position: [4, -2, -4], kind: "air" }], ghosts: [[2, 0, 0, 1]] }, [...words, 3, 42, 4093, 77, 5, 19]);
  assert.deepEqual(batch.section, single.section);
  assert.deepEqual(batch.sections[0].position, runs.position);
  assert.equal(batch.sections[0].kind, "states");
  assert.deepEqual([...batch.sections[0].states.slice(0, 5)], [42, 42, 42, 77, 77]);
  assert.equal(batch.sections[0].states[4095], 77);
  assert.deepEqual(batch.sections[1], { position: [4, -2, -4], kind: "air" });
  assert.equal(batch.ghosts[0].cells[5], 19);
});

test("accepts raw extras, unloaded records, and the bounded maximum", () => {
  const states = Array(4096).fill(65535);
  assert.deepEqual(frame({ sections: [raw] }, states).sections[0].states, Uint16Array.from(states));
  const sections = Array.from({ length: 16 }, (_, x) => ({ position: [x, 0, 0], kind: "unloaded" }));
  assert.equal(frame({ sections }).sections.length, 16);
});

test("rejects malformed, duplicate, oversized, and truncated section batches", () => {
  for (const [sections, words] of [
    [[], []], [null, []], [[null], []], [[{ ...runs, runs: 0 }], []],
    [[{ ...runs, runs: 4097 }], []], [[runs], [0, 1, 4096, 2]],
    [[runs], [1, 1, 4094, 2]], [[runs], [1, 1, 4096, 2]],
    [[runs], [1, 1]], [[raw], [1]], [[{ ...runs, kind: "other" }], []],
    [[runs, runs], [1, 1, 4095, 2, 1, 1, 4095, 2]],
    [Array.from({ length: 17 }, (_, x) => ({ position: [x, 0, 0], kind: "air" })), []],
  ]) assert.throws(() => frame({ sections }, words));
  assert.throws(() => frame({ section: { ...raw, kind: "air" }, sections: [{ ...raw, kind: "air" }] }));
  assert.throws(() => frame({ status: "waiting", sections: [{ ...raw, kind: "air" }] }));
  assert.throws(() => frame({ sections: [{ ...raw, kind: "air" }] }, [1]));
  assert.throws(() => frame({ sections: [raw] }, Array(MAX_BATCH_BYTES).fill(1)));
});
