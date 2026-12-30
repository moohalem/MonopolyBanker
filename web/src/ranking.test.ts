import assert from "node:assert/strict";
import { test } from "node:test";
import { axisTicks, balancesOverTime, leader, ranking } from "./ranking.ts";

const players = (...balances: number[]) => balances.map((balance) => ({ balance }));

test("ranks by balance, with shared places", () => {
  assert.deepEqual(ranking(players(5, 9, 5, 1)), [
    { player: 1, rank: 1 }, { player: 0, rank: 2 }, { player: 2, rank: 2 }, { player: 3, rank: 4 },
  ]);
});

test("has a leader only when one player is ahead", () => {
  assert.equal(leader(players(5, 9)), 1);
  assert.equal(leader(players(9, 9, 1)), null);
  assert.equal(leader(players(9)), null);
});

test("works balances out from the end of the game", () => {
  const history = [
    { changes: [{ player: 0, delta: -3 }, { player: 1, delta: 3 }] },
    { changes: [{ player: 1, delta: 2 }] },
  ];
  assert.deepEqual(balancesOverTime(players(7, 15), history), [[10, 10], [7, 13], [7, 15]]);
  assert.deepEqual(balancesOverTime(players(7), []), [[7]]);
});

test("chooses round axis values", () => {
  assert.deepEqual(axisTicks(17_500_000), [0, 5_000_000, 10_000_000, 15_000_000, 20_000_000]);
  for (const max of [0, 1, 9, 10, 15_000_000, 21_000_000, 99_999, 1e12]) {
    const ticks = axisTicks(max);
    assert.ok(ticks.at(-1)! >= max && ticks.length >= 2 && ticks.length <= 5, `${max}: ${ticks}`);
  }
});
