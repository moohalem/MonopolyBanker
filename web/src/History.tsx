import type { Player, Transaction } from "./api";
import { readEntry, type Entry, type Kind } from "./changes";
import { formatMoney, formatSigned } from "./money";

const ICONS: Record<Kind, string> = {
  pay: "M12 19V5M6 11l6-6 6 6",
  receive: "M12 5v14M6 13l6 6 6-6",
  transfer: "M4 9h15M14 4l5 5-5 5M20 17H7",
  mortgage: "M4 12l8-7 8 7M7 10v9h10v-9",
  go: "M20 12H5M11 6l-6 6 6 6",
};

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
        <svg viewBox="0 0 24 24"><path d={ICONS[kind]} /></svg>
        {to !== null && <span className={`entry-to color-${to}`} />}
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
