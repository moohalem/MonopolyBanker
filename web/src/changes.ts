import type { Game, Player, Transaction } from "./api";

type State = Pick<Game, "players" | "history">;

/** Money moving between two players. The bank is null. */
export interface Flight {
  from: number | null;
  to: number | null;
}

export interface Change {
  /** What each player gained or lost. */
  deltas: number[];
  flights: Flight[];
  /** The players who passed GO. */
  go: number[];
  /** False if a transaction was undone instead. */
  added: boolean;
}

/** Works out what happened between two states of a game, or null if no money moved. */
export function findChange(before: State, after: State): Change | null {
  const deltas = after.players.map((player, i) => player.balance - (before.players[i]?.balance ?? player.balance));
  const payers = [...deltas.keys()].filter((i) => deltas[i] < 0);
  const receivers = [...deltas.keys()].filter((i) => deltas[i] > 0);
  if (payers.length + receivers.length === 0) return null;

  const direct = payers.length === 1 && receivers.length === 1 && deltas[payers[0]] === -deltas[receivers[0]];
  const latest = before.history.at(-1)?.id ?? 0;
  const added = after.history.filter((entry) => entry.id > latest);
  return {
    deltas,
    flights: direct
      ? [{ from: payers[0], to: receivers[0] }]
      : [...payers.map((from) => ({ from, to: null })), ...receivers.map((to) => ({ from: null, to }))],
    go: added.map((entry) => readEntry(entry, after.players)).filter((e) => e?.kind === "go").map((e) => e!.player),
    added: added.length > 0,
  };
}

export type Kind = "pay" | "mortgage" | "transfer" | "receive" | "go";

export interface Entry {
  kind: Kind;
  player: number;
  /** Who was paid, for a transfer. */
  to: number | null;
  amount: number;
}

/** Reads a transaction for display, or returns null if it isn't a known kind. */
export function readEntry({ changes, description }: Transaction, players: Pick<Player, "name">[]): Entry | null {
  const [first, second] = changes ?? [];
  if (!first || !players[first.player] || (second && !players[second.player])) return null;
  const entry = { player: first.player, to: null, amount: Math.abs(first.delta) };
  if (second) return { ...entry, kind: "transfer", to: second.player };
  // What follows the name is the server's own wording, whatever the player is called.
  const action = description.slice(players[first.player].name.length);
  if (action.startsWith(" passed GO")) return { ...entry, kind: "go" };
  if (action.startsWith(" paid mortgage")) return { ...entry, kind: "mortgage" };
  return { ...entry, kind: first.delta < 0 ? "pay" : "receive" };
}
