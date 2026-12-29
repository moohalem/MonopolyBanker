import assert from "node:assert/strict";
import { test } from "node:test";
import { findChange, readEntry } from "./changes.ts";

const state = (balances: number[], ...history: [id: number, description: string, ...deltas: [number, number][]][]) => ({
  players: balances.map((balance, i) => ({ name: ["Ann", "Bob", "Cy"][i], balance })),
  history: history.map(([id, description, ...changes]) => ({
    id, description, changes: changes.map(([player, delta]) => ({ player, delta })),
  })),
});
const start = state([10, 10, 10]);
const transfer = state([7, 13, 10], [1, "Ann paid 3 to Bob", [0, -3], [1, 3]]);

test("sees money move between players, and back on undo", () => {
  assert.deepEqual(findChange(start, transfer), {
    deltas: [-3, 3, 0], flights: [{ from: 0, to: 1 }], go: [], added: true,
  });
  assert.deepEqual(findChange(transfer, start), {
    deltas: [3, -3, 0], flights: [{ from: 1, to: 0 }], go: [], added: false,
  });
});

test("sees nothing when the same state is sent again", () => assert.equal(findChange(transfer, transfer), null));

test("celebrates passing GO, but not undoing it", () => {
  const go = state([10, 10, 12], [4, "Cy passed GO (+2)", [2, 2]]);
  const change = findChange(start, go)!;
  assert.deepEqual([change.go, change.flights], [[2], [{ from: null, to: 2 }]]);
  assert.deepEqual(findChange(go, start)!.go, []);
});

test("sends unrelated changes that arrive together through the bank", () => {
  assert.deepEqual(findChange(start, state([7, 15, 10]))!.flights, [{ from: 0, to: null }, { from: null, to: 1 }]);
});

test("reads each kind of transaction", () => {
  const players = [{ name: "Ann passed GO" }, { name: "Bob" }];
  const read = (description: string, ...changes: [number, number][]) =>
    readEntry({ id: 1, description, changes: changes.map(([player, delta]) => ({ player, delta })) }, players);
  assert.deepEqual(read("Bob paid 5 → bank", [1, -5]), { kind: "pay", player: 1, to: null, amount: 5 });
  assert.equal(read("Bob paid mortgage 5 → bank", [1, -5])!.kind, "mortgage");
  assert.equal(read("Ann passed GO received 5 from bank", [0, 5])!.kind, "receive");
  assert.equal(read("Bob passed GO (+5)", [1, 5])!.kind, "go");
  assert.deepEqual(read("Bob paid 5 to Ann", [1, -5], [0, 5]), { kind: "transfer", player: 1, to: 0, amount: 5 });
  assert.equal(read("?", [9, 5]), null);
});
