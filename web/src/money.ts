export const GO_BONUS = 2_000_000;

const PATTERN = /^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)([km]?)$/i;

/**
 * Reads an amount for the preview, or returns null if it isn't one yet.
 * The server reads the same text again, and its answer is the one that counts.
 */
export function parseAmount(text: string): number | null {
  const match = PATTERN.exec(text.trim());
  if (!match) return null;
  const unit = { "": 1, k: 1_000, m: 1_000_000 }[match[2].toLowerCase()]!;
  const amount = Math.round(Number(match[1].replaceAll(",", "")) * unit);
  return amount > 0 && amount <= 1e12 ? amount : null;
}

/** Adds to a typed amount, or replaces text that isn't an amount. */
export function addToAmount(text: string, extra: number): string {
  return formatMoney((parseAmount(text) ?? 0) + extra);
}

/** Adds 10% tax and rounds up to the nearest 10,000, as the server does. */
export function mortgageTotal(amount: number): number {
  return Math.ceil(Math.floor((amount * 11) / 10) / 10_000) * 10_000;
}

/** A short form for a chart's axis, such as 2.5M. */
export function formatShort(amount: number): string {
  return amount.toLocaleString("en-US", { notation: "compact" });
}

/** Shows a gain or loss with its sign. */
export function formatSigned(amount: number): string {
  return (amount < 0 ? "−" : "+") + formatMoney(Math.abs(amount));
}

export function formatMoney(amount: number): string {
  return amount.toLocaleString("en-US");
}
