import { useState, type FormEvent } from "react";
import { send } from "./api";

const MAX_PLAYERS = 6;

export function Setup() {
  const [names, setNames] = useState(["", ""]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(await send("POST", "game", { names }));
    setBusy(false);
  }

  return (
    <main className="setup">
      <h1>Monopoly Banker</h1>
      <p>Everyone starts with 15,000,000. Open this page on each phone to follow the game live.</p>
      <form onSubmit={start}>
        {names.map((name, i) => (
          <div key={i} className={`name-row color-${i}`}>
            <input
              aria-label={`Player ${i + 1} name`}
              placeholder={`Player ${i + 1}`}
              value={name}
              maxLength={24}
              required
              autoComplete="off"
              onChange={(e) => setNames(names.with(i, e.target.value))}
            />
            {names.length > 1 && (
              <button
                type="button"
                className="quiet"
                aria-label={`Remove player ${i + 1}`}
                onClick={() => setNames(names.toSpliced(i, 1))}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {names.length < MAX_PLAYERS && (
          <button type="button" className="secondary" onClick={() => setNames([...names, ""])}>
            Add player
          </button>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Start game</button>
      </form>
    </main>
  );
}
