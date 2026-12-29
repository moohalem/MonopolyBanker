import assert from "node:assert/strict";
import { test } from "node:test";
import { findMe } from "./me.ts";

test("finds this phone's player by name", () => {
  const players = [{ name: "Ann" }, { name: "Bob" }];
  assert.equal(findMe(players, "Ann"), 0);
  assert.equal(findMe(players, "bob"), 1); // Typed differently in the next game.
  assert.equal(findMe(players, "Eve"), undefined);
  assert.equal(findMe(players, null), undefined);
  assert.equal(findMe(players, ""), null);
});
