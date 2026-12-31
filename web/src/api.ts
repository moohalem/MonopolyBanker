import { useEffect, useRef, useState } from "react";

export interface Player {
  name: string;
  balance: number;
  token?: string;
}

export interface Transaction {
  id: number;
  description: string;
  changes: { player: number; delta: number }[];
}

export interface Game {
  id: string;
  players: Player[];
  /** Oldest first. Only the latest ones, until the game is finished. */
  history: Transaction[];
  finished?: boolean;
}

/** Sends one change. Resolves to an error message, or null once it is done. */
export async function send(method: "POST" | "DELETE", path: string, body?: object): Promise<string | null> {
  try {
    const response = await fetch(`/api/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return null;
    const answer = await response.json().catch(() => null);
    return answer?.error ?? "The server refused that. Try again.";
  } catch {
    return "No answer from the server, so this may or may not have gone through. Sending it again unchanged is safe.";
  }
}

/** Unlike `crypto.randomUUID`, this also works over plain HTTP. */
function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Returns a function that sends one action on a game. Until an action succeeds,
 * sending the same one again reuses its ID, so the server applies it only once.
 */
export function useAction(game: string) {
  const ids = useRef(new Map<string, string>());
  return async (path: string, body: object): Promise<string | null> => {
    const key = JSON.stringify([path, body]);
    const request = ids.current.get(key) ?? newRequestId();
    ids.current.set(key, request);
    const problem = await send("POST", path, { ...body, game, request });
    if (!problem) ids.current.delete(key);
    return problem;
  };
}

/** Follows the shared game. `game` is undefined until the server first answers. */
export function useGame() {
  const [game, setGame] = useState<Game | null>();
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let source: EventSource;
    let retry: number | undefined;
    const connect = () => {
      source = new EventSource("/api/events");
      source.onmessage = (event) => {
        setGame(JSON.parse(event.data).game);
        setOnline(true);
      };
      source.onerror = () => {
        setOnline(false);
        // The browser retries a dropped stream, but gives up after an error page,
        // which is what a proxy answers while the app is being redeployed.
        if (source.readyState === EventSource.CLOSED) retry = window.setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, []);

  return { game, online };
}
