import { useEffect, useState, type CSSProperties } from "react";
import { useAction, type Game } from "./api";
import { BalanceChart } from "./BalanceChart";
import { NewGameDialog } from "./Dialogs";
import { play } from "./feedback";
import { Crown, Token } from "./Icons";
import { formatMoney } from "./money";
import { ranking } from "./ranking";
import { tokenOf } from "./tokens";

const CONFETTI = 36;

export function Results({ game }: { game: Game }) {
  const { players, history } = game;
  const act = useAction(game.id);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const places = ranking(players);
  const winners = places.filter(({ rank }) => rank === 1).map(({ player }) => player);
  const names = new Intl.ListFormat("en").format(winners.map((i) => players[i].name));
  const alone = players.length === 1;

  useEffect(() => {
    scrollTo(0, 0);
    play("win");
  }, []);

  async function resume() {
    setBusy(true);
    setError(await act("resume", {}));
    setBusy(false);
  }

  return (
    <main className="results">
      {!alone && (
        <div className="falling" aria-hidden="true">
          {Array.from({ length: CONFETTI }, (_, i) => (
            <span
              key={i}
              className={`color-${i % 6}`}
              // Spread evenly, in an order that doesn't look like one.
              style={{ left: `${(i * 37) % 100}%`, animationDelay: `${((i * 53) % 90) / 100}s` } as CSSProperties}
            />
          ))}
        </div>
      )}

      <header className="winner">
        <div className="winner-tokens" aria-hidden="true">
          {winners.map((i) => (
            <span key={i} className={`winner-token color-${i}`}>
              {!alone && <Crown />}
              <Token name={tokenOf(players[i], i)} />
            </span>
          ))}
        </div>
        <h1>{alone ? "Game over" : winners.length > 1 ? `${names} finish level` : `${names} finishes richest`}</h1>
        <p>Balances only. Property isn't counted.</p>
      </header>

      <ol className="panel ranking" aria-label="Final balances">
        {places.map(({ player, rank }) => (
          <li key={player} className={`color-${player}`}>
            <span className="rank">{rank}</span>
            <span className="rank-token"><Token name={tokenOf(players[player], player)} /></span>
            <span className="rank-name">{players[player].name}</span>
            <strong>{formatMoney(players[player].balance)}</strong>
          </li>
        ))}
      </ol>

      {history.length > 0 && <BalanceChart players={players} history={history} />}

      {error && <p className="error" role="alert">{error}</p>}
      <div className="buttons">
        <button className="secondary" onClick={resume} disabled={busy}>Back to the game</button>
        <button className="primary" onClick={() => setConfirming(true)}>New game</button>
      </div>
      {confirming && <NewGameDialog game={game.id} onClose={() => setConfirming(false)} />}
    </main>
  );
}
