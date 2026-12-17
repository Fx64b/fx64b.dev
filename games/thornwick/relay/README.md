# Thornwick relay

A small Go server for Thornwick multiplayer. It does not run the game. It
keeps the rooms, collects the commands of each player and sends one turn
(all commands of 100 ms) to all players. Each browser runs the same
simulation from the same seed (lockstep). See `../MULTIPLAYER.md`.

- Rooms are in memory only. A restart ends all games.
- One small machine is enough for many rooms. A turn is a few bytes.
- Rooms close by themselves: an empty room after 90 s, a room in the lobby
  after 30 min, a game after 4 h. A seat of a running game with no connection
  for 3 min resigns.
- A deploy or a restart of the relay ends all running games.

## Run it locally

```bash
go run .
```

The relay listens on port 8080 (`PORT`). With no `ALLOWED_ORIGINS`, any page
may connect. Start the game with the local relay:

```bash
VITE_THORNWICK_RELAY=ws://localhost:8080/ws pnpm dev:game
```

## Tests

```bash
go test -race ./...
```

## Settings

| Variable          | Default | Use                                                                                                             |
| ----------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `PORT`            | `8080`  | Listen port                                                                                                     |
| `ALLOWED_ORIGINS` | (empty) | Host patterns of the pages that may connect, comma separated, e.g. `fx64b.dev,*.example.com`. Empty allows all. |

## Deploy to Fly.io

`fly.toml` and `Dockerfile` are in this folder. Deploy from this folder:

```bash
fly launch --copy-config --no-deploy
```

```bash
fly deploy --ha=false
```

Keep exactly one machine: the rooms are in its memory, and two machines
would split the players. The machine stops when no one is connected and
starts again on the next connection (`auto_stop_machines`,
`min_machines_running = 0`).

Health check: `GET /healthz` gives `ok`.
