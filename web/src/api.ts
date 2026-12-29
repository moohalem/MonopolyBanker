import { useEffect, useState } from "react";

export interface Player {
  name: string;
  balance: number;
}

export interface Transaction {
  id: number;
  description: string;
}

export interface Game {
  players: Player[];
  /** Oldest first. */
  history: Transaction[];
}

/** Sends one change. Resolves to an error message, or null once it is done. */
export async function send(method: "POST" | "DELETE", path: string, body?: object): Promise<string | null> {
  try {
    const response = await fetch(`/api/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    if (response.ok) return null;
    const answer = await response.json().catch(() => null);
    return answer?.error ?? "The server refused that. Try again.";
  } catch {
    return "Can't reach the server. Check the balances before trying again.";
  }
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
