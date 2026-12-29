import { useState } from "react";
import { useAction, useGame, type Game } from "./api";
import { ActionDialog, ConfirmDialog, type Action } from "./Dialogs";
import { formatMoney } from "./money";
import { useMe } from "./me";
import { Setup } from "./Setup";

export function App() {
  const { game, online } = useGame();
  return (
    <>
      {game !== undefined && !online && (
        <p className="offline" role="status">Connection lost. Reconnecting…</p>
      )}
      {game === undefined ? (
        <p className="loading">Connecting to the bank…</p>
      ) : game === null ? (
        <Setup />
      ) : (
        // A new key closes any dialog left open from an earlier game.
        <Table key={game.id} game={game} />
      )}
    </>
  );
}

const ACTIONS: { action: Action; label: string }[] = [
  { action: "pay", label: "Pay bank" },
  { action: "transfer", label: "Pay player" },
  { action: "receive", label: "Receive" },
  { action: "go", label: "Pass GO" },
];

function Table({ game }: { game: Game }) {
  const [open, setOpen] = useState<Action | "end" | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = useAction(game.id);
  const { me, choose } = useMe(game.players);
  const alone = game.players.length === 1;
  const history = game.history.toReversed();

  async function undo() {
    setUndoing(true);
    setError(await act("undo", { transaction: history[0].id }));
    setUndoing(false);
  }

  return (
    <main className="table">
      <header>
        <h1>Monopoly Banker</h1>
        <button className="quiet" onClick={() => setOpen("end")}>End game</button>
      </header>

      {!alone && me === undefined && (
        <section className="who" aria-labelledby="who-title">
          <h2 id="who-title">Whose phone is this?</h2>
          <div className="who-choices">
            {game.players.map((player, i) => (
              <button key={i} className={`color-${i}`} onClick={() => choose(i)}>{player.name}</button>
            ))}
            <button className="shared" onClick={() => choose(null)}>We're sharing it</button>
          </div>
        </section>
      )}

      <ul className="deeds" aria-label="Balances">
        {game.players.map((player, i) => (
          <li key={i} className={`deed color-${i}`}>
            <h2>{player.name}{!alone && i === me && <span className="you"> (you)</span>}</h2>
            {/* A new key replays the highlight whenever the balance changes. */}
            <p key={player.balance} className={player.balance === 0 ? "balance broke" : "balance"}>
              {formatMoney(player.balance)}
            </p>
          </li>
        ))}
      </ul>

      {!alone && me !== undefined && (
        <p className="me">
          {me === null ? "Several players share this phone." : `This is ${game.players[me].name}'s phone.`}
          <button className="quiet" onClick={() => choose(undefined)}>Change</button>
        </p>
      )}

      <section className="history" aria-labelledby="history-title">
        <div className="history-head">
          <h2 id="history-title">History</h2>
          <button className="quiet" onClick={undo} disabled={undoing || history.length === 0}>
            Undo last
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {history.length === 0 ? (
          <p className="empty">No transactions yet. Use the buttons below to make the first one.</p>
        ) : (
          <ol>
            {history.map((entry) => <li key={entry.id}>{entry.description}</li>)}
          </ol>
        )}
      </section>

      <nav className="actions" aria-label="Transactions">
        {ACTIONS.filter(({ action }) => action !== "transfer" || game.players.length > 1).map(
          ({ action, label }) => (
            <button key={action} onClick={() => { setError(null); setOpen(action); }}>{label}</button>
          ),
        )}
      </nav>

      {open === "end" ? (
        <ConfirmDialog game={game.id} onClose={() => setOpen(null)} />
      ) : (
        open && <ActionDialog game={game.id} action={open} players={game.players} me={me ?? null} onClose={() => setOpen(null)} />
      )}
    </main>
  );
}
