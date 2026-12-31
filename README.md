# Monopoly Banker

Keeps the bank for a Monopoly game. Everyone opens it on their own phone, and balances update live for all.

- 1–6 players, each starting with 15,000,000
- Pay the bank, pay a player, receive from the bank, and pass GO (+2,000,000)
- Mortgage payoff adds 10%, rounded up to the nearest 10,000
- Amounts can be typed as `15M`, `500K`, `250000` or `250,000`
- A result screen with the ranking and a chart of the whole game
- Optional sound and vibration
- Eight tokens to choose from at the start of a game
- Each phone remembers its player, so most payments take only a few taps
- Balances count up and down, and notes fly between players, unless the phone is set to reduce motion
- Quick amount buttons, and dark mode that follows the phone's setting
- Shared history, with undo for the last transaction
- The game is saved with a backup, so it survives a restart, an update or a power cut
- A payment sent twice over a bad connection counts only once

> **There is no login.** Anyone who can open the page can change the game. Keep it on your home network, or put it
> behind a reverse proxy that asks for a password.

One server runs one game at a time.

## Deploy with Portainer

This builds the image from Git, on a standalone Docker environment (Docker Swarm can't build images).

1. In Portainer, open **Stacks → Add stack** and choose **Repository**.
2. Repository URL: `https://github.com/moohalem/MonopolyBanker.git`
3. Repository reference: `refs/heads/main`
4. Compose path: `docker-compose.yml`
5. To use a port other than 8080, add an environment variable named `PORT`.
6. Deploy, then open `http://<your-server>:8080`.

To update, push your changes and redeploy the stack from Git with the option to rebuild or re-pull the image. The
game is kept in the `monopoly-data` volume.

If you use a reverse proxy, let it pass the `Host` header on, and don't let it buffer `/api/events`.

## Run with Docker Compose

```bash
docker compose up -d --build
```

## Develop

You need Go 1.26.2 and Node 24, or later. Run the server and the frontend in two terminals:

```bash
go run ./cmd/server
```

```bash
cd web && npm install && npm run dev
```

Then open the address Vite prints. Run the tests with `go test ./...` and, in `web`, `npm test`.

## Terminal version

The original single-screen terminal app is still here:

```bash
go run ./cmd
```

## Structure

```
cmd/main.go       Terminal app
cmd/server/       Web server
internal/bank/    Rules for the web app
internal/web/     HTTP API, live updates and saving
internal/game/    Terminal app's game loop and rules
internal/ui/      Terminal app's styling and input
web/              React frontend
```

## License

MIT. See [LICENSE](LICENSE).
