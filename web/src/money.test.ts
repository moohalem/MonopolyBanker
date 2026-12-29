import assert from "node:assert/strict";
import { test } from "node:test";
import { addToAmount, formatMoney, mortgageTotal, parseAmount } from "./money.ts";

test("reads amounts as the server does", () => {
  const cases: [string, number | null][] = [
    ["15M", 15_000_000], ["1.4k", 1_400], [" 2.5m ", 2_500_000], ["1,000,000", 1_000_000],
    [".5M", 500_000], ["", null], ["0", null], ["-5", null], ["1,00", null], ["1e6", null],
    ["1000001M", null],
  ];
  for (const [text, expected] of cases) assert.equal(parseAmount(text), expected, text);
});

test("adds mortgage tax as the server does", () => {
  for (const [amount, total] of [[1, 10_000], [100_000, 110_000], [100_010, 120_000], [150_000, 170_000]])
    assert.equal(mortgageTotal(amount), total);
});

test("groups thousands", () => assert.equal(formatMoney(15_000_000), "15,000,000"));

test("adds quick amounts to what is typed", () => {
  assert.equal(addToAmount("", 500_000), "500,000");
  assert.equal(addToAmount("1.5M", 100_000), "1,600,000");
  assert.equal(addToAmount(addToAmount("oops", 1_000_000), 10_000), "1,010,000");
});
