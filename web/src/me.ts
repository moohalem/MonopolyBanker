import { useState } from "react";
import type { Player } from "./api";

const KEY = "monopoly-banker-me";

/**
 * Remembers which player this phone belongs to. It keeps the name, so that the
 * same person is recognised in the next game. `me` is the player's index, null
 * if several people share the phone, or undefined if nobody has said yet.
 */
export function useMe(players: Player[]) {
  const [name, setName] = useState(read);

  function choose(player: number | null | undefined) {
    const chosen = player === undefined ? null : player === null ? "" : players[player].name;
    setName(chosen);
    try {
      if (chosen === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, chosen);
    } catch {
      // Storage is blocked: the choice lasts until the page is closed.
    }
  }

  return { me: findMe(players, name), choose };
}

/** `name` is null if nothing was chosen, or empty for a shared phone. */
export function findMe(players: Pick<Player, "name">[], name: string | null): number | null | undefined {
  if (name === null) return undefined;
  if (name === "") return null;
  const index = players.findIndex((player) => player.name.toLowerCase() === name.toLowerCase());
  return index < 0 ? undefined : index;
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
