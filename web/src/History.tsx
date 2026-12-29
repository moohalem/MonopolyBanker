import type { Player, Transaction } from "./api";
import { readEntry, type Entry } from "./changes";
import { KindIcon, Token } from "./Icons";
import { formatMoney, formatSigned } from "./money";
import { tokenOf } from "./tokens";

export function History({ history, players, me, fresh }: {
  /** Newest first. */
  history: Transaction[];
  players: Player[];
  me: number | null;
  /** Whether the newest entry has just been made. */
  fresh: boolean;
}) {
  return (
    <ol>
      {history.map((transaction, i) => {
        const entry = readEntry(transaction, players);
        return (
          <li key={transaction.id} className={fresh && i === 0 ? "fresh" : undefined}>
            {entry ? <Row entry={entry} players={players} me={me} /> : transaction.description}
          </li>
        );
      })}
    </ol>
  );
}

function Row({ entry, players, me }: { entry: Entry; players: Player[]; me: number | null }) {
  const { kind, player, to, amount } = entry;
  const name = <strong>{players[player].name}</strong>;

  // Between players, only the two of them see it as a loss or a gain.
  let sign = kind === "receive" || kind === "go" ? 1 : -1;
  if (to !== null) sign = me === to ? 1 : me === player ? -1 : 0;

  return (
    <div className="entry">
      <span className={`entry-icon color-${player}`} aria-hidden="true">
        <Token name={tokenOf(players[player], player)} />
        {to === null
          ? <span className="entry-badge"><KindIcon kind={kind} /></span>
          : <span className={`entry-badge color-${to}`}><Token name={tokenOf(players[to], to)} /></span>}
      </span>
      <span className="entry-text">
        {kind === "pay" && <>{name} paid the bank</>}
        {kind === "mortgage" && <>{name} paid off a mortgage</>}
        {kind === "receive" && <>{name} received from the bank</>}
        {kind === "go" && <>{name} passed GO</>}
        {to !== null && <>{name} paid <strong>{players[to].name}</strong></>}
      </span>
      <span className={`entry-amount ${sign > 0 ? "gain" : sign < 0 ? "loss" : ""}`}>
        {sign ? formatSigned(sign * amount) : formatMoney(amount)}
      </span>
    </div>
  );
}
