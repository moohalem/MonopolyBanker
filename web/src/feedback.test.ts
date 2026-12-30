import assert from "node:assert/strict";
import { test } from "node:test";
import { cueFor } from "./feedback.ts";

test("a player's phone reacts only to their money", () => {
  const paid = { deltas: [-5, 5, 0], go: [] };
  assert.deepEqual([0, 1, 2].map((me) => cueFor(paid, me)), ["loss", "gain", null]);
  assert.deepEqual([0, 1].map((me) => cueFor({ deltas: [0, 2, 0], go: [1] }, me)), [null, "go"]);
});

test("a shared phone reacts to everyone's", () => {
  assert.equal(cueFor({ deltas: [-5, 5], go: [] }, null), "gain");
  assert.equal(cueFor({ deltas: [-5, 0], go: [] }, null), "loss");
  assert.equal(cueFor({ deltas: [0, 2], go: [1] }, null), "go");
});
