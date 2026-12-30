import { useId, useState, type PointerEvent } from "react";
import type { Player, Transaction } from "./api";
import { Token } from "./Icons";
import { formatMoney, formatShort } from "./money";
import { axisTicks, balancesOverTime } from "./ranking";
import { tokenOf } from "./tokens";

const WIDTH = 340;
const HEIGHT = 190;
const PLOT = { left: 34, right: WIDTH - 8, top: 10, bottom: HEIGHT - 10 };

/** Everyone's balance through the game, with a slider to look back at any moment. */
export function BalanceChart({ players, history }: { players: Player[]; history: Transaction[] }) {
  const steps = balancesOverTime(players, history);
  const last = steps.length - 1;
  const [at, setAt] = useState(last);
  const slider = useId();

  const ticks = axisTicks(Math.max(...steps.flat()));
  const x = (step: number) => PLOT.left + (step / last) * (PLOT.right - PLOT.left);
  const y = (amount: number) => PLOT.bottom - (amount / ticks.at(-1)!) * (PLOT.bottom - PLOT.top);
  const moment = at === 0 ? "Start of the game" : history[at - 1].description;

  function follow(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch" && event.buttons === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * WIDTH;
    const step = Math.round(((position - PLOT.left) / (PLOT.right - PLOT.left)) * last);
    setAt(Math.min(last, Math.max(0, step)));
  }

  return (
    <section className="panel chart" aria-labelledby="chart-title">
      <h2 id="chart-title">How the game went</h2>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" onPointerDown={follow} onPointerMove={follow}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="grid" x1={PLOT.left} x2={PLOT.right} y1={y(tick)} y2={y(tick)} />
            <text x={PLOT.left - 5} y={y(tick)} dy="0.35em">{formatShort(tick)}</text>
          </g>
        ))}
        <line className="moment" x1={x(at)} x2={x(at)} y1={PLOT.top} y2={PLOT.bottom} />
        {players.map((_, i) => (
          <path
            key={i}
            className={`series color-${i}`}
            // Balances jump at each transaction, so the lines are steps, not slopes.
            d={steps.map((balances, step) => step === 0
              ? `M${x(0)} ${y(balances[i])}`
              : `H${x(step)}V${y(balances[i])}`).join("")}
          />
        ))}
        {players.map((_, i) => (
          <circle key={i} className={`dot color-${i}`} cx={x(at)} cy={y(steps[at][i])} r="4.5" />
        ))}
      </svg>

      <label className="moment-label" htmlFor={slider}>{moment}</label>
      <input
        id={slider}
        type="range"
        min={0}
        max={last}
        value={at}
        aria-valuetext={`${moment}. ${players.map((p, i) => `${p.name} ${formatMoney(steps[at][i])}`).join(", ")}`}
        onChange={(event) => setAt(Number(event.target.value))}
      />
      <ul className="legend">
        {players.map((player, i) => (
          <li key={i} className={`color-${i}`}>
            <span className="line-key" />
            <Token name={tokenOf(player, i)} />
            <span className="legend-name">{player.name}</span>
            <strong>{formatMoney(steps[at][i])}</strong>
          </li>
        ))}
      </ul>

      <details>
        <summary>Show as a table</summary>
        <div className="table-scroll" tabIndex={0}>
          <table>
            <thead>
              <tr><th scope="col">Moment</th>{players.map((p, i) => <th key={i} scope="col">{p.name}</th>)}</tr>
            </thead>
            <tbody>
              {steps.map((balances, step) => (
                <tr key={step}>
                  <th scope="row">{step === 0 ? "Start of the game" : history[step - 1].description}</th>
                  {balances.map((balance, i) => <td key={i}>{formatMoney(balance)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
