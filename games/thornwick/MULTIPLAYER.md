# Thornwick multiplayer: design notes

Status: design and a determinism spike. No network code yet.

## Goals

1. PvP for 2 or more human players. AI lords fill the seats that are not
   taken.
2. Cheap to host. A small machine that costs almost nothing when nobody plays.
   Scale only when there are players.
3. Good performance. No severe lag.

## Decision: deterministic lockstep with a thin relay

Each browser runs the full simulation. The server does not simulate. It only
puts the players' commands in order and sends them to all peers.

- Bandwidth does not depend on the number of units. A command is a few bytes
  ("place a farm at x,y"). A game with 1500 units sends the same small messages
  as a game with 15.
- The server is small: rooms, a turn clock and a relay. One small machine can
  hold many rooms. Go is a good fit.
- The AI lords are part of the simulation, so every peer runs them. To fill a
  seat with an AI lord costs no server work.

The other options and why we did not choose them:

- Server-side simulation: one 30 Hz simulation for each room on the server
  (cost grows with players), large state updates, and the simulation must first
  be made to run without the DOM.
- Async play (shared seed and a ladder): cheap, but it is not PvP.

### Turns on the server clock

The server sends a turn every 100 ms (3 ticks at 30 ticks a second). A turn
holds the commands that came in since the last turn. A peer runs a tick only
when it has the turn for that tick.

- No peer waits for a slow peer. A slow or hidden tab falls behind, then runs
  ticks faster to catch up. Browsers slow down timers in hidden tabs, so this is
  necessary.
- A command takes effect about 100 to 200 ms after the click. That is normal
  for a builder or a strategy game. The client can show the order at once (a
  ghost building) while it waits.
- A peer that cannot run faster than real time stays behind. After a time
  limit, it becomes a spectator or leaves.

### Shared time

The speed control and the modal windows pause the simulation today (`run` in
`main.ts`). In a multiplayer game the server clock sets the time:

- The speed is fixed by the room (1x at first).
- Menus do not stop the simulation.
- Pause, if we want it, is a vote or a host command that goes through the
  relay.

### Desync detection and repair

Every 150 ticks each peer sends `simHash()` (`src/simhash.ts`) to the server.
When the hashes do not agree, the server asks one peer for a snapshot and sends
it to the others. This needs snapshot and load code again: commit `bb29365`
removed the old save code, and it is a good starting point.

## Hosting (Fly.io)

- One `shared-cpu-1x` machine with 256 MB is enough for the relay at first.
- `auto_stop_machines` and `auto_start_machines` on, and
  `min_machines_running = 0`: the machine stops when it has no connections, and
  the first player starts it again (a cold start of a few seconds). Open
  WebSockets keep it running while rooms are in play.
- Rooms stay in memory. A KV store is not necessary for live state. Add a store
  only for a public room list across more than one machine, or for a ladder.
- More than one machine: each room must stay on one machine. The `fly-replay`
  header can send a client to the machine that holds its room.
- Check the current Fly prices and offers before launch.

## The cost of performance

The client CPU sets the player limit, not the server. Each peer runs every
human realm in full (villagers, soldiers, paths). The AI lords are cheap: they
follow a build plan with a simple wealth value. Start with up to 4 human seats
and AI lords in the other seats. Measure with `perf/stress.mjs` before more.

## Spike results (December 2026)

What changed:

- `src/rng.ts`: a seeded random number generator for the simulation. Its state
  is in `GV.S` (`rs`, `rn`), so a snapshot carries it. The simulation modules
  use `rnd()`. Particles still use `Math.random`, because they run per frame or
  only where a player can see.
- `newGame(seed)` and `blank(seed)` take the seed. The boon offer comes from the
  seed, not from the simulation's numbers, because it is a menu and not a tick.
- `tick()` counts ticks (`GV.S.tn`), calls the hook `GV.onTick(tn)` (the place
  for the future command queue), and rebuilds the road map when it is dirty.
  Before, `step()` rebuilt it once per frame, so a frame with two ticks gave a
  different result from two frames with one tick each.
- `src/detmath.ts`: `hyp()` replaces `Math.hypot` in the simulation modules.
  `Math.hypot` can round differently in different engines; `Math.sqrt` cannot.
- `src/simhash.ts`: a hash of the simulation state, by part.
- `perf/determinism.mjs`: the test. Two pages, same seed, same commands at the
  same ticks. Page A only calls `tick()`. Page B calls `step()` with uneven frame
  times and speeds, renders, and moves and zooms the camera in a larger window.
  It compares the hashes every 150 ticks. When they differ, it logs each random
  draw and shows the first draw that differs and its call site.

Results:

- Seeds 1, 777, 12345 and 424242, 18000 ticks (10 minutes of game time): the
  same state at all 120 checkpoints.
- Negative controls: one bit changed in the random state at tick 1000 is found
  at the next checkpoint, and the log names the first different draw. With the
  road map fix removed, the test fails at tick 150.

Limits:

- Only Chromium was tested. The test shows that the simulation does not depend
  on frame rate, camera or render in one engine. It does not show that
  Chromium, Firefox and Safari agree.
- Risk across engines: 22 calls to `Math.sin`, `Math.cos` and `Math.atan2`
  remain in the simulation. These functions are not guaranteed to give the same
  bits in all engines. Run the test in Firefox and WebKit (for example in CI)
  before we decide to keep them or replace them with tables.
- The scripted player in the test loses most of its town to raids, so late-game
  systems (large armies, sieges) get little coverage. A stronger script is
  future work.
- Sim state is still in `GV` outside `GV.S` (cooldowns such as `GV.jobCd`). The
  hash includes them, but a snapshot must include them too.

## Next steps

1. Run the determinism test in Firefox and WebKit.
2. Players: change the hard-coded owner 0 (`mine()`, `ownedT()`, `KX/KY`,
   `HOME`, the fog of war in `disc`, and the resources in `GV.S.res`) to a state
   for each player. This is the largest part of the work, and it does not depend
   on the server.
3. Commands: send each player action (build, train, banner, scout, war cry)
   through a command queue that `GV.onTick` runs, not as a direct call from
   the UI.
4. Snapshot and load, for desync repair and reconnect.
5. The relay in Go on Fly: rooms with a 6-character code, public and private
   rooms, the turn clock, and hash checks.
