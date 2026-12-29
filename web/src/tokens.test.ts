import assert from "node:assert/strict";
import { test } from "node:test";
import { pickToken, tokenOf } from "./tokens.ts";

test("swaps a token that is taken", () => {
  const players = [{ token: "cat" }, { token: "robot" }, { token: "rocket" }] as const;
  const tokens = (picked: { token: string }[]) => picked.map((p) => p.token);
  assert.deepEqual(tokens(pickToken([...players], 0, "robot")), ["robot", "cat", "rocket"]);
  assert.deepEqual(tokens(pickToken([...players], 0, "cactus")), ["cactus", "robot", "rocket"]);
  assert.deepEqual(tokens(pickToken([...players], 0, "cat")), ["cat", "robot", "rocket"]);
});

test("gives older games a token for each seat", () => {
  assert.equal(tokenOf({ token: "teapot" }, 0), "teapot");
  assert.notEqual(tokenOf({}, 0), tokenOf({}, 1));
  assert.equal(tokenOf({ token: "unknown" }, 1), tokenOf({}, 1));
});
