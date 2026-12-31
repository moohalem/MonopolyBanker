import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { send, useAction, type Player } from "./api";
import { Token } from "./Icons";
import { addToAmount, formatMoney, GO_BONUS, mortgageTotal, parseAmount } from "./money";
import { tokenOf } from "./tokens";

export type Action = "pay" | "transfer" | "receive" | "go";

const TEXT: Record<Action, { title: string; who: string; submit: string }> = {
  pay: { title: "Pay the bank", who: "Who is paying?", submit: "Pay" },
  transfer: { title: "Pay a player", who: "Who is paying?", submit: "Pay" },
  receive: { title: "Receive from the bank", who: "Who is receiving?", submit: "Receive" },
  go: { title: "Pass GO", who: "Who is passing GO?", submit: `Collect ${formatMoney(GO_BONUS)}` },
};

/** The game's banknotes, except the smallest. */
const NOTES: [label: string, amount: number][] = [
  ["10K", 10_000], ["50K", 50_000], ["100K", 100_000], ["200K", 200_000],
  ["500K", 500_000], ["1M", 1_000_000], ["5M", 5_000_000],
];

/** A modal form that sends one request and closes once it succeeds. */
function FormDialog(props: {
  title: string;
  submit: string;
  ready: boolean;
  danger?: boolean;
  request: () => Promise<string | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const problem = await props.request();
    setBusy(false);
    if (problem) setError(problem);
    else props.onClose();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(event) => { event.preventDefault(); props.onClose(); }}
    >
      <form onSubmit={submit}>
        <h2 id="dialog-title">{props.title}</h2>
        {props.children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="buttons">
          <button type="button" className="secondary" onClick={props.onClose}>Cancel</button>
          <button className={props.danger ? "danger" : "primary"} disabled={busy || !props.ready}>
            {props.submit}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function PlayerPicker(props: {
  legend: string;
  name: string;
  players: Player[];
  value: number | null;
  exclude?: number | null;
  onChange: (player: number) => void;
}) {
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      <div className="picker">
        {props.players.map((player, i) => i !== props.exclude && (
          <label key={i} className={`choice color-${i}`}>
            <input
              type="radio"
              name={props.name}
              checked={props.value === i}
              onChange={() => props.onChange(i)}
            />
            <span className="choice-token"><Token name={tokenOf(player, i)} /></span>
            <span className="choice-name">{player.name}</span>
            <span className="choice-balance">{formatMoney(player.balance)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ActionDialog(props: { game: string; action: Action; players: Player[]; me: number | null; onClose: () => void }) {
  const { action, players } = props;
  const act = useAction(props.game);
  const text = TEXT[action];
  const [player, setPlayer] = useState<number | null>(players.length === 1 ? 0 : props.me);
  // This phone's player is the usual answer, so the others stay out of the way.
  const [picking, setPicking] = useState(player === null);
  const [to, setTo] = useState<number | null>(null);
  const [amountText, setAmountText] = useState("");
  const [mortgage, setMortgage] = useState(false);

  const amount = parseAmount(amountText);
  const total = amount !== null && mortgage ? mortgageTotal(amount) : amount;
  const short = action !== "receive" && player !== null && total !== null && total > players[player].balance;
  const ready =
    player !== null && (action !== "transfer" || to !== null) && (action === "go" || (amount !== null && !short));

  let hint = "Try 250000, 500K or 2.5M";
  if (short) hint = `${players[player].name} only has ${formatMoney(players[player].balance)}`;
  else if (total !== null) hint = `= ${formatMoney(total)}${mortgage ? " with 10% mortgage tax" : ""}`;
  else if (amountText.trim()) hint = "Not an amount yet. Try 250000, 500K or 2.5M";

  return (
    <FormDialog
      title={text.title}
      submit={text.submit}
      ready={ready}
      request={() => act(action, { player, to, amount: amountText, mortgage })}
      onClose={props.onClose}
    >
      {picking || player === null ? (
        <PlayerPicker
          legend={text.who}
          name="player"
          players={players}
          value={player}
          onChange={(chosen) => { setPlayer(chosen); if (chosen === to) setTo(null); }}
        />
      ) : (
        <div className={`chosen color-${player}`}>
          <span className="choice-token"><Token name={tokenOf(players[player], player)} /></span>
          <span className="choice-name">{players[player].name}</span>
          <span className="choice-balance">{formatMoney(players[player].balance)}</span>
          {players.length > 1 && (
            <button type="button" className="quiet" onClick={() => setPicking(true)}>Someone else</button>
          )}
        </div>
      )}
      {action === "transfer" && (
        <PlayerPicker
          legend="Who is receiving?"
          name="to"
          players={players}
          value={to}
          exclude={player}
          onChange={setTo}
        />
      )}
      {action !== "go" && (
        <div className="field">
          <label htmlFor="amount">Amount</label>
          <input
            id="amount"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            enterKeyHint="done"
            aria-describedby="amount-hint"
          />
          <p id="amount-hint" className={short ? "hint warn" : "hint"} aria-live="polite">{hint}</p>
          <div className="notes" role="group" aria-label="Add to the amount">
            {NOTES.map(([label, note]) => (
              <button key={label} type="button" className={`note note-${label}`} onClick={() => setAmountText(addToAmount(amountText, note))}>
                +{label}
              </button>
            ))}
            <button type="button" className="quiet" disabled={!amountText} onClick={() => setAmountText("")}>
              Clear
            </button>
          </div>
        </div>
      )}
      {action === "pay" && (
        <label className="check">
          <input type="checkbox" checked={mortgage} onChange={(e) => setMortgage(e.target.checked)} />
          Paying off a mortgage (adds 10%, rounded up to 10,000)
        </label>
      )}
    </FormDialog>
  );
}

export function FinishDialog({ game, onClose }: { game: string; onClose: () => void }) {
  const act = useAction(game);
  return (
    <FormDialog title="End this game?" submit="Show the result" ready request={() => act("finish", {})} onClose={onClose}>
      <p>Everyone will see the final ranking. You can still go back to the game from there.</p>
    </FormDialog>
  );
}

export function NewGameDialog({ game, onClose }: { game: string; onClose: () => void }) {
  return (
    <FormDialog
      title="Start a new game?"
      submit="Clear and start"
      ready
      danger
      request={() => send("DELETE", `game?id=${encodeURIComponent(game)}`)}
      onClose={onClose}
    >
      <p>This clears the balances, history and result for everyone. It can't be undone.</p>
    </FormDialog>
  );
}
