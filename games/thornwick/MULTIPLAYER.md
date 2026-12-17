# Thornwick multiplayer: design notes

Status: design and a determinism spike. No network code yet.

## Goals

1. PvP for 2 or more human players. AI lords fill the seats that are not
   taken.
2. Cheap to host. A small machine that costs almost nothing when nobody plays.
   Scale only when there are players.
3. Good performance. No severe lag.

## Where it lives

The multiplayer version moves to its own domain when it works and is tested.
The single-player game stays on fx64b.dev, with a link to the multiplayer
version. Until then, all of the work stays on fx64b.dev.

There is one code base for both. Single-player is a game with one local player
and no relay: the same simulation, without the network. So each refactor step
must keep the single-player game the same. The golden behaviour trace in
`perf/determinism.mjs` (`--golden`) checks this: it compares a run with a trace
recorded before the change. The traces are in `perf/golden/` (recorded at
commit 72e54f9), and CI compares 3 runs with them on each pull request: once
with the human as owner 0 and once as owner 10 (`--human 10`). The fingerprint
writes the human's id as 0, so a difference in the second run is code that
still means "owner 0". Record the traces again only when a change is meant to
change how single-player plays.

How to record them again after such a change on `main` (done for the war
trace when towers and mangonels began to shoot at foe buildings, main commit
1b95dbd): apply the change to commit 72e54f9 in a separate worktree (outside
the repository folder, or vitest also runs its tests), use the harness of
commit bc96e37 (the one that recorded the traces; check first that it still
gives the old traces there), and record. Then merge `main`, port the change to
the players' owners, and check the branch against the new traces, as owner 0
and as owner 10. `main` itself cannot record them: there `eco.ts` still writes
the random state.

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
it to the others (done: see "Snapshot step" below).

## Hosting (Fly.io)

- One `shared-cpu-1x` machine with 256 MB is enough for the relay at first.
- `auto_stop_machines = "stop"`, `auto_start_machines = true` and
  `min_machines_running = 0`: the Fly docs say the proxy stops a Machine that
  has no traffic, and starts it again when a request comes (a cold start of
  about 2 seconds; `"suspend"` resumes in a few hundred milliseconds). A
  stopped Machine is billed only for its root file system, not for CPU or RAM.
- Not verified: the docs do not say that an open WebSocket keeps a Machine
  running. The default load metric is the number of TCP connections, so it
  probably does. Test it before launch. If it does not, set
  `min_machines_running = 1` while rooms are open, or let the relay refuse to
  stop.
- `min_machines_running` applies only to the primary region.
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

`perf/stress.mjs` (one late-game realm: 739 buildings, 418 villagers, 1101
soldiers, then a war) after the spike, in headless Chromium without a GPU:

| phase           | sim avg | sim p95 | frame avg | frame p95 |
| --------------- | ------: | ------: | --------: | --------: |
| zoom 1          |     0.9 |     1.9 |      18.5 |      23.9 |
| war, zoomed out |     1.9 |     4.4 |      19.6 |      26.2 |
| war, zoom 2, 3x |     4.0 |     6.2 |       9.3 |      12.4 |

On `main`, the war at 3x had a sim p95 of about 12 ms and a frame p95 of
about 20 ms. Estimate, not measured: the simulation of one full realm costs a few
milliseconds a frame (sim p95 4.4 ms in the war at 1x), so 2 to 4 human realms
probably fit in the 33 ms budget. Most of the frame is the render, and each peer
renders only its own view. A peer that is behind must also run faster than real
time to catch up. Measure this after the per-player refactor.

## Spike results (December 2026)

What changed:

- `src/rng.ts`: a seeded random number generator for the simulation. Its state
  is in `GV.S` (`rngS`, `rngN`), so a snapshot carries it. The simulation modules
  use `rnd()`. Particles still use `Math.random`, because they run per frame or
  only where a player can see.
- `newGame(seed)` and `blank(seed)` take the seed. The boon offer comes from the
  seed, not from the simulation's numbers, because it is a menu and not a tick.
- `tick()` counts ticks (`GV.S.tn`), calls the hook `GV.onTick(tn)` (the place
  for the future command queue), and rebuilds the ownership and road maps when
  they are dirty. Before, `step()` rebuilt them once per frame, so a frame with
  two ticks gave a different result from two frames with one tick each. The
  road map is rebuilt at most every 15 ticks, at the same ticks on all peers;
  this also made the war at 3x faster than before. `step()` rebuilds the maps
  only while the game is paused.
- Deeds (`checkDeeds`) and chronicle marks (`chronTick`) ran with the HUD, four
  times a second of real time, and deeds pay resources. They now run every 8
  ticks.
- `src/detmath.ts`: `hyp()` replaces `Math.hypot` in the simulation modules.
  `Math.hypot` can round differently in different engines; `Math.sqrt` cannot.
- `src/simhash.ts`: a hash of the simulation state, by part.
- `perf/determinism.mjs`: the test. Two pages, same seed, same commands at the
  same ticks. Page A only calls `tick()`. Page B calls `step()` with uneven frame
  times and speeds, renders, and moves and zooms the camera in a larger window.
  It compares the hashes every 150 ticks. When they differ, it logs each random
  draw and shows the first draw that differs and its call site. Page B also
  calls `hud()`, uses reduced motion and yields to timers and workers. The test
  fails on any `rnd()` call outside a tick (`GV.rnOut`), and checks that the
  random state still equals seed + draws x step (so no other code wrote it).
  The scripted player builds, trains, plants a banner, studies research, and
  the test starts raids.

Results:

- Seeds 1, 777, 12345 and 424242, 18000 ticks (10 minutes of game time): the
  same state at all 120 checkpoints.
- Negative controls: one bit changed in the random state at tick 1000 is found
  at the next checkpoint, and the log names the first different draw. With the
  road map fix removed, the test fails at tick 150.
- Faults the test found and the spike fixed: the deeds payout in the HUD, and a
  name collision. The first version of the random state used `GV.S.rs`, but
  `eco.ts` already uses `rs` for the research in progress. The seed was lost
  and a study crashed the game. Now the fields are `rngS` and `rngN`.

Limits:

- Only Chromium was tested. The test shows that the simulation does not depend
  on frame rate, camera or render in one engine. It does not show that
  Chromium, Firefox and Safari agree.
- Risk across engines: 22 calls to `Math.sin`, `Math.cos` and `Math.atan2`
  remain in the simulation. These functions are not guaranteed to give the same
  bits in all engines. The first CI run (16 December 2026) matched Chromium
  with Firefox and with WebKit at all 120 checkpoints, for seeds 1 and 12345.
  That shows the calls agree for the inputs the test reached, not for all
  inputs, so the workflow keeps watching them.
- The scripted player in the test loses most of its town to raids, so late-game
  systems (large armies, sieges) get little coverage. A stronger script is
  future work.
- Sim state is still in `GV` outside `GV.S` (cooldowns such as `GV.jobCd`). The
  hash includes them, but a snapshot must include them too.
- Fog of war: four places choose with `rnd()` from what the player has
  discovered (`events.ts` 121, `tales.ts` 15, `travel.ts` 35, `wildlife.ts`
  345). Both test pages have the same fog, so the test cannot find a fault
  here. In PvP, each player's fog must be shared simulation state, and these
  places must name the player whose fog they use, never "the local player".
- Lockstep gives each peer the full state, so a modified client can see through
  the fog. That is the normal cost of lockstep.
- No `.sort()` in the simulation uses `rnd()` in its comparator.

## Decisions for phase 2 (December 2026)

The owner chose these rules for the first multiplayer version:

- Room size: 2 to 4 humans. Empty seats are filled with the AI lords of
  today (they build castles, raise armies and attack; they do not run a
  village like a human). A new AI that plays like a human can come later.
- Start places: the humans start at the same distance from the centre of the
  map, spaced evenly on a ring. The open land starts round each keep, and the
  AI lords sit between the humans. With one human the keep stays in the
  middle, so single-player does not change.
- Victory: last keep standing. A player whose keep falls is out and can watch
  the rest of the game. The last human with a keep wins. A finished cathedral
  still wins at once.
- Owner ids: the first human keeps 0, more humans get 10, 11, 12 and so on.
  The AI lords keep 1 to 8 and the bandits 9, so the lords and the golden
  trace do not change.

### Phase 2 progress

- Step 1a (done): one human with owner id 10 gives the same golden trace as
  owner 0. CI runs the golden traces both ways.
- Step 1b (done): `newGame(seed, [0, 10])` starts a game with two humans.
  Each human has a keep, 6 villagers and a captain. A second or third human
  took the keep spot of one of the first lords; step 2 moved the humans
  onto the ring. `perf/determinism.mjs --humans 2` builds a small
  village for the second human, and page B views the game as that human
  (`GV.me = 10`). Both pages compute the same state for 9000 ticks in all 3
  runs, so what a player sees does not change the simulation. The test
  script itself read the viewer's fog (`rg.disc`) to choose a region to
  scout; it now reads the fog of the first human. Placing on the land of
  another human gives "That land belongs to another player."
  What a run with two humans shows, for step 3: the first human pays the food
  of both villages, and the population cap (`cap()`) and `pop()` count all
  villagers against the first human. The villages are not yet separate.
- Step 1c (done): combat between humans. With more than one human, all
  humans are foes (`pvp()` in `combat.ts`). `foesOf(o)` gives the units that
  human o's soldiers, towers, keep and gates fight: the units of the lords
  and bandits, and the soldiers of the other humans (alone, it is
  `GV.S.en` itself, so single-player does not change). A soldier hits a
  soldier with `hitSold` and a lord's unit with `hitEnemy`. `hostile(a, b)`
  is true for soldiers of two humans, so morale counts them as foes. Stones
  of a human (mangonel, siege catapult) carry the owner (`a.o`) and hit the
  soldiers and buildings of the other humans. Gates shut and pour oil on
  them, and a building does not repair while their soldiers are within 9
  tiles (`foeSoldNear`). Soldiers already attacked the buildings of anyone
  else near their banner. Messages about the captain, tunnels and siege
  towers go only to their own player. The test script has a `pvp` scenario:
  the last human sends a host of 30 under a banner against the first keep.
  In a test without lords, a host of 12 loses to 7 soldiers, 2 towers and
  the keep; a host of 30 takes the keep in 70 seconds and the attacker wins
  (`last`). CI runs the scenario with 2 and 4 humans.
  For play tests: with 2 humans the lord in the middle stands on the
  straight way between the keeps, so a host passes the lord's towers.
- Step 2 (done): the ring of start places. `genWorld(seed, humans)`: one
  human keeps the keep in the middle, and the world is the same as before
  (the golden traces match). With 2 to 4 humans, the keeps stand on a ring
  50 tiles from the middle, the same angle apart (`ringSpots`). Each home
  region is a clear meadow with trees and rocks near the keep, as the middle
  is alone. A lord stands between each two neighbours, 40 tiles from the
  middle and the same distance from both (35 tiles with 4 humans, 46 with 3,
  64 with 2); with 2 humans a third lord holds the middle. Each human knows
  the region of the lord on their left, and that lord makes their first raid
  at the same time as the others (`newGame`). The lords wake when any human
  finds their land (`refreshOwn`), and the first lords keep the time of the
  first raid. With 2, 3 and 4 humans, two pages compute the same state.
- Step 3: a village for each player.
    - 3a (done): the village economy. Each player has their own clocks for
      settlers, meals and tavern takings (`P.growCd`, `P.eatCd`, `P.tavCd`,
      `P.hungry`), and `pop(o)`, `cap(o)`, `stores(o)`, `eat(o, n)`,
      `foodReserve(o)`, `scholars(o)`, `unitOpen(k, o)` and the economy tick
      (needs, cloth, tools, history) work for one player. `villOf(o)` and
      `soldOf(o)` count a player's people. A message about a village goes only
      to its own player. A squad is the soldiers with the banner id and the
      owner (banner ids 1 to 4 repeat for each owner). In a test game with two
      humans, each village now grows and eats like a village alone (7
      villagers and 34 food after 60 seconds, the same as single-player).
      The lords now measure each human by that human's own army, so they
      attack the weaker human: in the two-human war run, human 10 loses the
      keep at tick 3560.
    - 3b (done): events, tales and the world. Each player has their own
      event card and clock (`P.ev`, `P.evCd`); the event code acts for
      `evO()`, which the event loop, `pickEvent(i, who)` and the tales set
      (`GV.evO`), and its messages go only to that player (`tell()`,
      `tellNote()`). The lords plan and attack around the human they aim at:
      the gate of a castle faces the nearest human (`nearHuman()`), the scout
      and the approach look at the target, and the human who takes a lord's
      keep gets it. Travellers, herds, wolves and lightning come to one human
      at a time, in turn by the tick (`pickHuman()`), and a hired knight
      serves the human he visited. The chronicle marks and the cathedral work
      for each human. What is left for `soleHuman()` is mostly commands
      (step 5) and the path costs (3c).
    - 3c (done): paths for each player. The path costs take the owner and
      are made once for each (`walkOf(o)`, `siegeOf(o)`, `planOf(o)`,
      `engOf(o)`), so a unit walks with the cost of its own owner. The roads
      are planned for each human in play. The raiders' flow field leads to
      the nearest keep of a human in play; with more than one human, each
      human also has a field (`flowsOf`), and a lord's host follows the field
      of the human it attacks (`flowFor(e)`). The bailey counts the walls of
      every human. With one human, nothing changes (the stress test is the
      same: 3.8 ms of simulation per frame in the war at 3x speed).
- Step 4 (done): last keep standing. `keepFalls(o)` in `lords.ts`: with
  no other human in play the game is over, as in single-player. Else the
  player is out (`P.out`): their buildings, villagers and soldiers are
  removed, their land becomes wild, the hosts sent against them go home,
  and they can watch (the panel says "Watch the game"). When one human is
  left, `winBy(o, 'last')` gives them the realm. Every lord fallen wins only
  when one human is in play, and a finished cathedral wins at once for its
  owner. `GV.S.winner` and `GV.S.winHow` hold the result. `endScreen()` now
  only draws the panel for the viewer; the game state changes in
  `keepFalls()` and `winBy()`, the same on every peer. Each realm has a
  name (`P.name`: Thornwick, Ashford, Brackenmoor, Dunmere). With more than
  one human, an open end panel does not pause the game. `soleHuman()` is
  now the first human still in play. In the two-human war run, human 10
  is out at tick 3560 and the game runs on to tick 9000 with the same state
  on both pages.
- Step 5 (done): player commands. Every action of a player that changes the
  game goes through `issue(kind, args)` in `cmd.ts`; the UI does not call
  the game code itself. A command is plain data: a building by its tile
  (x, y), a banner, region, lord or traveller by its id (enemies and
  travellers now get an id, `nextId()`). Alone, `issue()` runs the command
  at once for `GV.me`, so single-player does not change (the golden traces
  match). In a shared game the net layer (step 6) sends it, and every peer
  runs it with `runCmd(o, cmd)` at the same tick. The handlers in `cmds.ts`
  take the issuer, check again that the command is good for them (the
  building is theirs, they can pay, they are not out), and do not read the
  view. While another player's command runs, `GV.mute` holds back its
  messages. The commands: place (buildings, banners, remove), pieces (wall
  copy and ring), row, upKeep, demo, train, stance, gate (auto, shut, lift),
  stone, recall, cry, fire, hunt, scout, siege, bn (banner orders), off, mk,
  rs, route, routeGood, boon, event, knight, sendOn, gw. The functions behind
  them take the owner (`tryPlace(t, x, y, loud, o)`, `plantBanner(x, y, mv,
o)`, `sendScout(rg, o)`, ...). Found on the way: training took any
  villager (now one of the building's owner), the end of a siege took down
  the banner of the first human, and the hunt sent any soldiers.
  Checks: the test script builds the villages of the other humans with
  `runCmd(id, ...)` and fails if a result belongs to someone else. A
  browser check clicks the buttons of each panel with a fake net (commands
  only queue) and finds no click that changes `simHash`.
  Step 6 made the difficulty a parameter of the room, and took the local
  pause, speed and restart out of a shared game.
- Step 6, done: the relay, the net layer and the lobby.
    - The relay (`relay/`, Go, one dependency: `github.com/coder/websocket`)
      keeps the rooms in memory: a 6-character code, public or private, up to
      4 seats with the owner ids 0, 10, 11, 12 in seat order. The host chooses
      the difficulty and starts the game with two players or more; the AI
      lords take the other places. Then a turn goes out every 100 ms (3 ticks),
      with the commands of that time, each stamped with the owner id of its
      sender: a client cannot act for another player. A seat sends at most 8
      commands a turn, 8 KB each; the relay tells the sender when it drops
      one. A copied wall of 600 pieces is about 5.5 KB: `packPieces()` sends
      the kinds once and three numbers for each piece.
    - Each peer sends the hash of its state every 150 ticks (only when it is
      near the newest turn); when two hashes differ, the relay tells all
      peers, and the game shows "out of step". The relay then repairs the game
      with a snapshot (see "Snapshot step").
    - A lost connection keeps the seat: the client tries again for some time,
      and a reload takes the seat back with the token in session storage. The
      relay sends the turns with commands so far, and the client runs the
      game again from the seed, as fast as it can. A connection that comes
      back without a reload gets only the turns it missed. Since the
      snapshot step, a reload loads a snapshot instead. A player who
      leaves on purpose resigns: the relay puts a `resign` command in the next
      turn, and the keep falls on every peer. A seat with no connection for 3
      minutes resigns too (a closed tab cannot come back). When the relay
      refuses a rejoin (the game is gone, for example after a deploy of the
      relay), the shared game ends on that screen with a message.
    - `newGame()` sets the simulation state outside `GV.S` as on a new page
      (the cooldowns in `GV_SIM`, the fog cooldown, the dirty flags, the
      flow map, the banner flow cache): a player who played alone before
      started a shared game out of step. It also takes the viewer, so that
      the first fog shown is that player's.
    - `src/net.ts` (no DOM): turn n runs at tick n*3+1 (`GV.onTick`). A peer
      runs a tick only when its turn has come. It runs at the pace of the
      relay, 1.5 times as fast when it is more than 4 turns behind, and as many
      ticks as fit in 12 ms a frame when it is more than 30 ticks behind. A
      hidden tab gets no animation frames, so a timer runs its ticks once a
      second. In a shared game `step()` never pauses and never takes the
      frame-time flush of the dirty maps.
    - `src/lobby.ts` and the `#lobby` sheet: "Play with others" in the New
      kingdom sheet; a name, a new room (public or private), join by code or
      from the list of open rooms, an invite link (`?room=CODE`). The top bar
      shows the room code, the round trip time, and "catching up" or "out of
      step". Names from other players go on the page as text only, and the
      relay keeps only letters, digits, spaces and `-_.'`.
    - The relay URL comes from `VITE_THORNWICK_RELAY` at build time (default
      `wss://thornwick-relay.fly.dev/ws`).
      Checks: `go test -race` in `relay/` (rooms, start, commands with owner
      ids, dropped commands, hash mismatch, rejoin with the log, resign, the
      grace time of a lost seat, a seat freed in the lobby).
      `perf/netplay.mjs` (CI) with the local relay and two browsers; the host
      played alone first. The same hashes at the same ticks after commands
      from both seats, after one page stalls for 4 seconds, after a reload
      with rejoin, and after a lost connection; the speed buttons do nothing;
      when one player leaves, the other wins; then a second shared game on
      the same pages, at another difficulty, and the player's own difficulty
      comes back after it. With 80 ± 40 ms of network jitter on one page
      (by hand), the ticks run as smoothly as without it. `simHash()` costs
      about 5 ms, once every 5 seconds.

### Snapshot step

- `src/snapshot.ts`: `takeSnapshot()` writes the whole simulation as JSON;
  `loadSnapshot(json, me)` builds the game of the same seed with `newGame()`
  and then puts the snapshot over it. The snapshot holds:
    - `GV.S`, `GV.regs` (without `rg.disc`, the fog of the viewer: the loader
      works it out for its own player), and the simulation keys of `GV`
      (`SNAP_GV`: the cooldowns, the dirty flags, `curSeason`, the keeps and
      captains, the trees and rocks, the travellers, the carts and roads, the
      wild animals and their arrows, `warOn`, the start spots, and more);
    - the tile maps (`terrain`, `pathMap`, `bailey`, `claim`, `flow`, `reg`),
      the buildings on the tile map, the flow field of each human
      (`flowsOf`), the banner fields (`army.ts`) and the unit grid of the
      tick (`combat.ts`).
- The encoder keeps each object once and writes a reference for each other
  path to it, so a building in `GV.S.b`, in the tile map and in an order is
  still one object after a load. It keeps `undefined`, `NaN`, the infinities,
  `-0`, holes in arrays, typed arrays, Maps and Sets. Objects of the fixed
  tables (`DEF`, `LORDS`, `UNITS`, ...) are written as a name. It refuses a
  function, a class or a DOM node, and names the path in the error. The
  floating texts and the drop of new buildings are written as their start
  value: each screen animates them at its own frame rate.
- The event cards held closures. Each event and tale is now `make()` (the
  checks, the random draws and what happens at once; it returns the facts of
  the card) and `card(a)`, which makes the same card again from those facts.
  `GV.S.pl[i].ev` holds `k`, `a` and the text; `cardOf(ev)` gives the acts.
  The golden traces did not change.
- Size and time: 1.5-4 MB of JSON, 120-400 KB packed (gzip and base64,
  `packSnapshot`). Taking one costs 15-60 ms, loading 55-100 ms.
- Protocol (`relay/`, `src/net.ts`):
    - The relay asks one peer (`snapreq`, turn n = the next turn but one) for
      its state before turn n. No peer has turn n yet, so none has run past
      it. The peer takes the snapshot between two ticks, packs it and sends it
      in chunks of 14 000 characters, 6 chunks every 250 ms (`snap`). The
      relay passes each chunk on to the waiting seats at once and keeps
      nothing. A chunk out of order, a sender that goes, `snapno`, or 60
      seconds end the transfer. Then the relay asks one other connected peer
      (not a waiting one) once (`snapwait` names the new turn); after that it
      tells all seats `snapfail`. A repair waits for all other seats, so it
      has no other peer to ask: after a failed repair the relay checks the
      hashes again, and the next difference starts a new repair (at most 3
      a game).
    - The loader refuses a snapshot of another seed or other players, and a
      building on a tile outside the map.
    - One transfer at a time. A repair that comes during a transfer starts
      when the transfer ends. A screen that comes back while a transfer is
      under way joins it if no chunk has gone yet; else the start message
      says `wait`, and the screen gets the next transfer (`snapwait`). A
      waiting screen that loses its connection gets the snapshot after it
      connects again, also without a reload.
    - Rejoin after a reload: the client says `fresh`, and in a game of 50
      turns or more, or after a repair, the start message names the turn of
      a snapshot of the first connected seat. The client still gets the log:
      if the snapshot fails, it runs the turns from the seed as before (after
      a repair that state is wrong, and the next hash check repairs it). A
      connection that comes back without a reload keeps its state and gets
      no snapshot.
    - Repair: when the hashes differ, the first connected seat sends its
      state and every other peer loads it (`desync` names the turn and the
      sender). When the last chunk has passed, the relay says `synced`, and
      forgets the hashes up to that tick. A game is repaired at most 3
      times; then, or when the transfer fails, it stays "out of step".
    - While a screen waits for a snapshot it runs no ticks, for at most 90
      seconds. A missing chunk ends the wait. After the load it drops the
      turns before n and runs on from tick n*3.
    - Trust: the relay does not know which peer is right. It takes the state
      of the first connected seat, without a check, and any seat can cause a
      repair with a false hash (at most 3 a game). This is enough for games
      among friends; a public game with strangers needs more (for example a
      vote of the hashes, or a check by the relay).
- Checks:
    - `perf/determinism.mjs --snap T` (CI): page B saves at tick T, plays
      another realm for 300 ticks, loads the save and goes on; page A never
      saves. The loaded game must give the same snapshot at once, and from
      tick T the checkpoints also compare a hash of the whole snapshot, which
      covers more than `simHash()`. A negative control (a key left out)
      fails.
    - `--snap T --snap-fresh` (CI, all three engines): page A (Chromium)
      saves at tick T, and a new page B loads that save as another human (in
      Firefox or WebKit in those runs) and must match A to the end. This is
      the case of a rejoin: table objects and module caches of the page that
      saved do not help. The save goes packed (gzip of page A, unpacked by
      the engine of page B). `--pick-events` makes the players pick event
      cards, so the acts of a card that a snapshot brought run;
      `--need-picks` fails the run when page B picks none after the save.
    - The base terrain (`baseTerr`) is in the snapshot: a new lord changes
      it (`world.ts` `stampLord`).
    - `go test -race` in `relay/`: a repair with three seats, the chunks in
      order and from the asked seat only, the hashes after a repair, the
      limit of repairs, a fresh rejoin, a sender that goes, the time limit.
    - `perf/netplay.mjs`: the reload loads a snapshot (in step after about
      1.5 s); then B's state is broken on purpose, B loses its connection
      while it waits for the snapshot, and the relay repairs it after B is
      back.
- Deploy: the protocol changed, so the relay and the game must be deployed
  together. An old relay with the new game works as before (it sends no
  snapshots). With a new relay, an old game page (still in a browser cache)
  does not answer a request for a snapshot: the relay asks another peer
  after 60 seconds, then gives up, and the game stays out of step as
  before.
- Not in `simHash()` (but in the snapshot): the travellers, carts, roads and
  wild animals in `GV`, `flowsOf`, the banner fields and `GV.fogCd`. A
  difference there shows in the hash some ticks later, through the random
  draws.

## Next steps

1. Keep the determinism test green in Firefox and WebKit (it passes now). The
   workflow
   `.github/workflows/thornwick-determinism.yml` runs page A in Chromium and
   page B in Chromium, Firefox and WebKit on each pull request that changes the
   game.
2. Players: change the hard-coded owner 0 (`mine()`, `ownedT()`, `KX/KY`,
   `HOME`, the fog of war in `disc`, and the resources in `GV.S.res`) to a state
   for each player. This is the largest part of the work, and it does not depend
   on the server. Phase 1 (one human, same behaviour) moves the state into
   `GV.S.pl`, one concept for each commit, see `src/player.ts`. Done: the
   stores (`GV.S.res` is now `GV.S.pl[i].res`) and the economy (research, trade
   routes, needs, history, the founding boon) and the fog of war (`disc`; the
   simulation asks `knows(o, region)`, and `rg.disc` is only the fog on the
   screen of the viewer), the captain and the war orders (stance, war cry, fire
   arrows; `GV.capU` is now the cache `GV.caps[o]`, read with `captain(o)`),
   the banners (a soldier's `sq` names a banner of its own owner), and the
   deeds, the chronicle, the attacks beaten back and the keeps taken, and the
   keep (`GV.keep` is now the cache `GV.keeps[o]`, read with `ownKeep(o)`;
   `isHomeKeep(b)` tells a human's keep), and the place of the keep
   (`player(o).kx`, `.ky`, `.home`; the constants are now `MIDX`, `MIDY`,
   `MIDREG` and only world generation and the first placement use them), and
   the land (`GV.S.conq` is now `player(o).conq`; `ownedT(o, x, y)` and
   `landOwner(x, y)` in `state.ts`; a claimed wild tile holds the owner id + 1
   in `claim`; the trees and rocks on a player's land are `treesOf(o)` and
   `rocksOf(o)`, and the bonus of the standing stones is `blessOf(o)`; `costOf`
   and `placeErr` take the player), and the checks for owner 0 in the village,
   in combat and on screen. Phase 1 is done: no code compares an owner with 0.
   The rules: a villager works in the buildings of its own owner; soldiers,
   siege engines and banners fight what is not their owner's; lords, raiders,
   towers and shots tell a human's building with `isHuman()`; the UI and the
   render use the viewer `GV.me`.
   What phase 2 must still change. Most places are found with one search for
   `soleHuman()`:
   the village-wide ticks and events (growth, taverns, events, tales, the
   lightning, the herds), the attacks of the lords (they march on the keep of
   `soleHuman()`), and the shared path costs and road network in `path.ts`
   (`walkCost`, `siegeCost`, `planCost`, `engCost`, `recomputePaths`,
   `computeBailey`), which each human needs for their own. Towers of a human
   shoot only at `GV.S.en`, so between two humans they also need the
   soldiers of the other human as targets. The search does not find code that
   reads a whole list as the human's: `GV.S.sold` (all soldiers are human)
   and `GV.S.vill` (step 3a changed `pop()`, `cap()`, `stores()` and
   `power()`).
   It also does not find the `isHuman()` checks that mean "an enemy of the
   lords"; with two humans some of them become `hostile(a, b)`.
   The golden trace cannot tell `soleHuman()`, `isHuman(b.o)`, `b.o` and
   `GV.me` apart while the only human has id 0. The run with the human as
   owner 10 (phase 2, step 1a) found the places that review missed: the foe
   of a lord (`rv.foe === 0`, `rv.foe > 0`), `power(0)`, and the reward for a
   kill (`if (!by)`). It cannot tell `soleHuman()` from the owner of a thing:
   that needs a second human.
   The fall of a keep follows the rule "last keep standing" (phase 2,
   step 4).
   Phase 2 adds the second human.
3. Commands (done, phase 2 steps 5 and 6): each player action goes through
   a command queue that `GV.onTick` runs, not as a direct call from the UI.
   State that is only for the viewer (`rg.disc`, `seenAt()`, `me()`) must not
   reach the simulation or `simHash()`: each peer has a different viewer.
   `simHash()` leaves `rg.disc` out, and the fingerprint in
   `perf/determinism.mjs` reads the fog of the first human, not `rg.disc`.
4. Snapshot and load, for desync repair and reconnect (done, see "Snapshot
   step").
5. The relay in Go on Fly (done, phase 2 step 6): `relay/`, with its own
   `fly.toml`, `Dockerfile` and `README.md` (the deploy steps). Before
   launch: test that an open WebSocket keeps the Machine running (see
   Hosting), and play a long game with friends to see the speed of a rejoin
   late in the game.
