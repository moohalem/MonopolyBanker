import type { Kind } from "./changes";
import { TOKENS, type TokenName } from "./tokens";

const KINDS: Record<Kind, string> = {
  pay: "M12 19V5M6 11l6-6 6 6",
  receive: "M12 5v14M6 13l6 6 6-6",
  transfer: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  mortgage: "M4 12l8-7 8 7M7 10v9h10v-9",
  go: "M20 12H5M11 6l-6 6 6 6",
};

export function KindIcon({ kind }: { kind: Kind }) {
  return <svg className="kind-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={KINDS[kind]} /></svg>;
}

export function Token({ name }: { name: TokenName }) {
  return <svg className="token" viewBox="0 0 24 24" aria-hidden="true"><path d={TOKENS[name]} /></svg>;
}
