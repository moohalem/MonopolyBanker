import { useState, type FormEvent } from "react";
import { send } from "./api";
import { Token } from "./Icons";
import { pickToken, TOKEN_NAMES, type TokenName } from "./tokens";

const MAX_PLAYERS = 6;

export function Setup() {
  const [players, setPlayers] = useState<{ name: string; token: TokenName }[]>([
    { name: "", token: TOKEN_NAMES[0] },
    { name: "", token: TOKEN_NAMES[1] },
  ]);
  const [picking, setPicking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await send("POST", "game", { names: players.map((p) => p.name), tokens: players.map((p) => p.token) }));
    setBusy(false);
  }

  function addPlayer() {
    const free = TOKEN_NAMES.find((token) => players.every((p) => p.token !== token))!;
    setPlayers([...players, { name: "", token: free }]);
  }

  return (
    <main className="setup">
      <h1>Monopoly Banker</h1>
      <p>Everyone starts with 15,000,000. Open this page on each phone to follow the game live.</p>
      <form onSubmit={start}>
        {players.map(({ name, token }, i) => (
          <div key={i} className={`seat color-${i}`}>
            <div className="name-row">
              <button
                type="button"
                className="token-button"
                aria-label={`Player ${i + 1} token: ${token}. Change`}
                aria-expanded={picking === i}
                onClick={() => setPicking(picking === i ? null : i)}
              >
                <Token name={token} />
              </button>
              <input
                aria-label={`Player ${i + 1} name`}
                placeholder={`Player ${i + 1}`}
                value={name}
                maxLength={24}
                required
                autoComplete="off"
                onChange={(e) => setPlayers(players.with(i, { name: e.target.value, token }))}
              />
              {players.length > 1 && (
                <button
                  type="button"
                  className="quiet"
                  aria-label={`Remove player ${i + 1}`}
                  onClick={() => { setPlayers(players.toSpliced(i, 1)); setPicking(null); }}
                >
                  Remove
                </button>
              )}
            </div>
            {picking === i && (
              <div className="token-picker" role="group" aria-label={`Token for player ${i + 1}`}>
                {TOKEN_NAMES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-label={choice}
                    aria-pressed={choice === token}
                    onClick={() => { setPlayers(pickToken(players, i, choice)); setPicking(null); }}
                  >
                    <Token name={choice} />
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {players.length < MAX_PLAYERS && (
          <button type="button" className="secondary" onClick={addPlayer}>Add player</button>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Start game</button>
      </form>
    </main>
  );
}
