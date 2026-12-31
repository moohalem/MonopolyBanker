import { useEffect, useRef, useState } from "react";
import { useAction, useGame, type Game } from "./api";
import { ActionDialog, FinishDialog, type Action } from "./Dialogs";
import { canVibrate, cueFor, play, useAudioUnlock, useSetting } from "./feedback";
import { History } from "./History";
import { Crown, KindIcon, Token } from "./Icons";
import { useMe } from "./me";
import { CardEffect, CountingMoney, DeltaLabel, useChange, useFlyingNotes } from "./Motion";
import { Results } from "./Results";
import { leader } from "./ranking";
import { Setup } from "./Setup";
import { tokenOf } from "./tokens";

export function App() {
  const { game, online } = useGame();
  useAudioUnlock();
  return (
    <>
      {game !== undefined && !online && (
        <p className="offline" role="status">Connection lost. Reconnecting…</p>
      )}
      {game === undefined ? (
        <p className="loading">Connecting to the bank…</p>
      ) : game === null ? (
        <Setup />
      ) : game.finished ? (
        <Results key={game.id} game={game} />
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
  // This phone's player comes first, then everyone in playing order.
  const seats = [...game.players.keys()].sort((a, b) => Number(b === me) - Number(a === me));
  const history = game.history.toReversed();
  const change = useChange(game);
  const richest = leader(game.players);
  const cards = useRef<HTMLUListElement>(null);
  const bank = useRef<HTMLElement>(null);
  useFlyingNotes(change, cards, bank);
  const owner = useRef(me);
  useEffect(() => { owner.current = me; });
  useEffect(() => {
    const cue = change && cueFor(change, owner.current ?? null);
    if (cue) play(cue);
  }, [change]);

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
              <button key={i} className={`color-${i}`} onClick={() => choose(i)}>
                <Token name={tokenOf(player, i)} /><span>{player.name}</span>
              </button>
            ))}
            <button className="shared" onClick={() => choose(null)}>We're sharing it</button>
          </div>
        </section>
      )}

      <ul ref={cards} className="deeds" aria-label="Balances">
        {seats.map((i) => ({ i, player: game.players[i] })).map(({ i, player }) => (
          <li key={i} data-player={i} className={`deed color-${i}${alone || i === me ? " own" : ""}`}>
            {i === richest && <span className="lead"><Crown /><span className="hidden">Most money</span></span>}
            <h2><Token name={tokenOf(player, i)} /><span>{player.name}{!alone && i === me && <span className="you"> (you)</span>}</span></h2>
            <p className={player.balance === 0 ? "balance broke" : "balance"}>
              <CountingMoney value={player.balance} />
              {change && change.deltas[i] !== 0 && <DeltaLabel key={change.id} delta={change.deltas[i]} />}
            </p>
            {change && change.deltas[i] !== 0 && (
              <CardEffect key={change.id} delta={change.deltas[i]} go={change.go.includes(i)} />
            )}
          </li>
        ))}
      </ul>

      {!alone && me !== undefined && (
        <p className="me">
          {me === null ? "Several players share this phone." : `This is ${game.players[me].name}'s phone.`}
          <button className="quiet" onClick={() => choose(undefined)}>Change</button>
        </p>
      )}

      <Feedback />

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
          <History history={history} players={game.players} me={me ?? null} fresh={change?.added ?? false} />
        )}
      </section>

      <nav ref={bank} className="actions" aria-label="Transactions">
        {ACTIONS.filter(({ action }) => action !== "transfer" || game.players.length > 1).map(
          ({ action, label }) => (
            <button key={action} onClick={() => { setError(null); setOpen(action); }}>
              <KindIcon kind={action} />{label}
            </button>
          ),
        )}
      </nav>

      {open === "end" ? (
        <FinishDialog game={game.id} onClose={() => setOpen(null)} />
      ) : (
        open && <ActionDialog game={game.id} action={open} players={game.players} me={me ?? null} onClose={() => setOpen(null)} />
      )}
    </main>
  );
}

function Feedback() {
  const [sound, setSound] = useSetting("sound");
  const [vibration, setVibration] = useSetting("vibration");
  return (
    <div className="feedback">
      <label className="check">
        <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />Sound
      </label>
      {canVibrate() && (
        <label className="check">
          <input type="checkbox" checked={vibration} onChange={(e) => setVibration(e.target.checked)} />Vibration
        </label>
      )}
    </div>
  );
}
