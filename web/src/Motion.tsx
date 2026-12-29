import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Game } from "./api";
import { findChange, type Change } from "./changes";
import { formatMoney, formatSigned } from "./money";

const COUNT_MS = 700;
const NOTE_MS = 650;
const NOTES = 4;
const CONFETTI = 12;
/** Longer than any of the animations. */
const SHOWN_MS = 1800;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The latest change to the game while it is being animated, with a new ID each time. */
export function useChange(game: Game): (Change & { id: number }) | null {
  const before = useRef(game);
  const lastId = useRef(0);
  const [change, setChange] = useState<(Change & { id: number }) | null>(null);

  useEffect(() => {
    const found = findChange(before.current, game);
    before.current = game;
    if (found) setChange({ ...found, id: ++lastId.current });
  }, [game]);

  useEffect(() => {
    if (!change) return;
    const timer = setTimeout(() => setChange(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [change]);

  return change;
}

/** An amount that counts to its new value. */
export function CountingMoney({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const from = current.current;
    const show = (amount: number) => { current.current = amount; setShown(amount); };
    if (from === value) return;
    if (reducedMotion()) return show(value);

    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, Math.max(0, now - start) / COUNT_MS);
      show(progress === 1 ? value : Math.round(from + (value - from) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return formatMoney(shown);
}

/** Rises from a balance. Give it a new key for each change. */
export function DeltaLabel({ delta }: { delta: number }) {
  return <span className={delta > 0 ? "delta gain" : "delta loss"} aria-hidden="true">{formatSigned(delta)}</span>;
}

/** Plays over a player's card. Give it a new key for each change. */
export function CardEffect({ delta, go }: { delta: number; go: boolean }) {
  return (
    <span className={delta > 0 ? "effect gain" : "effect loss"} aria-hidden="true">
      {go && (
        <>
          <span className="go-stamp">GO!</span>
          {Array.from({ length: CONFETTI }, (_, i) => (
            <span key={i} className={`confetti color-${i % 6}`} style={{ "--turn": `${i / CONFETTI}turn` } as CSSProperties} />
          ))}
        </>
      )}
    </span>
  );
}

/** Sends notes between the players' cards, or to and from the bank. */
export function useFlyingNotes(
  change: (Change & { id: number }) | null,
  cards: RefObject<HTMLElement | null>,
  bank: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!change || document.hidden || reducedMotion()) return;
    const centre = (player: number | null) => {
      const box = (player === null ? bank.current : cards.current?.querySelector(`[data-player="${player}"]`))?.getBoundingClientRect();
      return box && { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    };
    const notes: HTMLElement[] = [];
    for (const flight of change.flights) {
      const from = centre(flight.from);
      const to = centre(flight.to);
      if (!from || !to) continue;
      for (let i = 0; i < NOTES; i++) {
        const note = document.createElement("span");
        note.className = "flying-note";
        note.ariaHidden = "true";
        document.body.append(note);
        notes.push(note);
        const tilt = (i - (NOTES - 1) / 2) * 14;
        const at = (x: number, y: number, turn: number, scale: number) =>
          `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`;
        const flown = note.animate(
          [
            { transform: at(from.x, from.y, 0, 0.6), opacity: 0 },
            { opacity: 1, offset: 0.15 },
            { transform: at((from.x + to.x) / 2 + tilt, (from.y + to.y) / 2 - 36, tilt, 1.1), opacity: 1, offset: 0.5 },
            { opacity: 1, offset: 0.85 },
            { transform: at(to.x, to.y, tilt / 2, 0.6), opacity: 0 },
          ],
          { duration: NOTE_MS, delay: i * 70, easing: "ease-in-out", fill: "both" },
        );
        flown.onfinish = () => note.remove();
      }
    }
    return () => notes.forEach((note) => note.remove());
  }, [change, cards, bank]);
}
