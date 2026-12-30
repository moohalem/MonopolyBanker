import type { Player, Transaction } from "./api";

/** Players from richest to poorest. Equal balances share a rank. */
export function ranking(players: Pick<Player, "balance">[]): { player: number; rank: number }[] {
  return players
    .map(({ balance }, player) => ({ player, rank: 1 + players.filter((other) => other.balance > balance).length }))
    .sort((a, b) => a.rank - b.rank || a.player - b.player);
}

/** The one player with the most money, or null if it's a tie or there is only one player. */
export function leader(players: Pick<Player, "balance">[]): number | null {
  const [first, second] = ranking(players);
  return second && second.rank > 1 ? first.player : null;
}

/** Every player's balance at the start and after each transaction, worked out backwards from the end. */
export function balancesOverTime(
  players: Pick<Player, "balance">[],
  history: Pick<Transaction, "changes">[],
): number[][] {
  const steps = [players.map((player) => player.balance)];
  for (const { changes } of history.toReversed()) {
    const before = [...steps[0]];
    for (const { player, delta } of changes) before[player] -= delta;
    steps.unshift(before);
  }
  return steps;
}

/** Round axis values from 0 up to at least `max`. */
export function axisTicks(max: number): number[] {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  const step = [0.2, 0.5, 1, 2, 5].map((n) => n * magnitude).find((n) => max / n <= 4)!;
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}
