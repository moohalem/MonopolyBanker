/** Each token's picture, as a path in a 24 by 24 box. */
export const TOKENS = {
  rocket: "M12 1.5c3.6 2.6 5 6.2 5 9.5l3 3.5v5l-4.5-2h-7l-4.5 2v-5L7 11c0-3.3 1.4-6.9 5-9.5zM12 8a2 2 0 100 4 2 2 0 000-4zM10 18.8h4L12 23z",
  cat: "M4 2.5l5 3.6a11 11 0 016 0l5-3.6v11c0 4.5-3.6 7.5-8 7.5s-8-3-8-7.5zM8.7 11a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM15.3 11a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM10.3 16h3.4L12 18z",
  teapot: "M10.5 3.5h3v2h3V7.5h-9v-2h3zM6.5 9h11c1.2 1.4 1.7 3 1.5 4.8-.3 2.9-1.7 5.2-3.7 6.2H8.7c-2.3-1.1-3.7-3-4.2-5.6L1 10.5l1.7-1.7 3 2zM19 9.3c2.7-.7 4.2.8 4.2 2.7 0 2.4-1.9 4.1-4.8 4.6l.7-2c1.4-.5 2.2-1.4 2.2-2.5 0-.9-.7-1.3-1.8-1z",
  cactus: "M9.5 4.5a2.5 2.5 0 015 0V12H16V8.5a1.8 1.8 0 013.6 0V13a3 3 0 01-3 3h-2.1v3H17v2.5H7V19h2.5v-5H7.4a3 3 0 01-3-3V8A1.8 1.8 0 018 8v2.5h1.5z",
  umbrella: "M12 1.5a1 1 0 011 1v.8c5 .5 9 4.3 9 9.2-1.5-1.5-3.5-1.5-5 0-1.2-1.2-2.6-1.5-4-.7V19a3 3 0 01-6 0h2a1 1 0 002 0v-7.2c-1.4-.8-2.8-.5-4 .7-1.5-1.5-3.5-1.5-5 0 0-4.9 4-8.7 9-9.2v-.8a1 1 0 011-1z",
  balloon: "M12 1.5c4.7 0 8 3.3 8 7.5 0 3.4-2.6 5.8-5 8H9c-2.4-2.2-5-4.6-5-8 0-4.2 3.3-7.5 8-7.5zM11 4h2v10.5h-2zM9 18.5h6v3a1 1 0 01-1 1h-4a1 1 0 01-1-1z",
  robot: "M11 1.5h2V5h5a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h5zM8.5 8.5a1.7 1.7 0 100 3.4 1.7 1.7 0 000-3.4zM15.5 8.5a1.7 1.7 0 100 3.4 1.7 1.7 0 000-3.4zM8 13.7h8v1.6H8zM1.5 9H3v5H1.5zM21 9h1.5v5H21zM7 19.5h10v3H7z",
  mushroom: "M12 2.5c5.5 0 9.5 3.6 9.5 8 0 1.4-.9 2-2.3 2H4.8c-1.4 0-2.3-.6-2.3-2 0-4.4 4-8 9.5-8zM8 6.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM15 5.5a1.7 1.7 0 100 3.4 1.7 1.7 0 000-3.4zM9 14h6l.9 5.5a2 2 0 01-2 2.3h-3.8a2 2 0 01-2-2.3z",
};

export type TokenName = keyof typeof TOKENS;
export const TOKEN_NAMES = Object.keys(TOKENS) as TokenName[];

/** Games from before tokens existed get one for each seat. */
export function tokenOf(player: { token?: string }, seat: number): TokenName {
  return TOKEN_NAMES.find((name) => name === player.token) ?? TOKEN_NAMES[seat % TOKEN_NAMES.length];
}

/** Gives a player a token, swapping with whoever has it. */
export function pickToken<P extends { token: TokenName }>(players: P[], index: number, token: TokenName): P[] {
  return players.map((player, i) =>
    i === index ? { ...player, token }
    : player.token === token ? { ...player, token: players[index].token }
    : player);
}
