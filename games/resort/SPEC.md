# Resort - game spec

A golf resort on a tropical island, in the browser. The player walks over
one fixed, original island in first person and plays its nine holes: a
9-hole round, practice on one hole, or a daily challenge. The golf is the
same as in Fairway: realistic physics, and the interface gives only a
little help.

## 1. Decisions

| Topic            | Decision                                                                          |
| ---------------- | --------------------------------------------------------------------------------- |
| World            | One fixed island (about 2.5 km long) with a fixed 9-hole course                   |
| Getting around   | First-person walking, golf carts, bikes, jetskis and a seaplane, fast travel      |
| Golf modes       | 9-hole round with a scorecard, practice on one hole, daily challenge              |
| Visual style     | Clean realism without much detail. Cozy and calm, not low poly.                   |
| Power above 100% | Capped at 100%                                                                    |
| Shot shape       | Straight shots only. Only the wind curves the ball.                               |
| Units shown      | Yards for distance, km/h for speed                                                |
| Units in code    | SI only (metres, m/s, kg, rad/s). Convert only at the edges (`physics/units.ts`). |
| Headings         | Radians from +x toward +z, `atan2(dz, dx)`. y is up. North on the map is -z.      |
| World frame      | One frame for the whole island. Holes are NOT at the origin and NOT along +z.     |
| Phones           | Touch controls for walking and golf; the low render tier by default               |
| Location         | `games/resort`, built into `public/games/`, embedded on fx64b.dev                 |

## 2. Core loop

1. The title screen shows over the island: Explore the island, Play 9
   holes, Practice a hole, and today's daily challenge.
2. On the island the player walks. A calm HUD shows the place, the heading
   and a map button.
3. When the player stands in a tee box, a prompt shows the hole ("Hole 4 -
   Island Green - Par 3 - 152 yd") with "Play hole", and on the first tee
   also "Start 9-hole round".
4. A hole plays as in Fairway: aim, pick a club, hold and release, the
   camera flies with the ball, then glides to it for the next shot.
5. After the hole the game shows a card (scorecard, practice result or
   daily result). "Back to the island" puts the player beside the green,
   facing the next tee.
6. Every jump (fast travel, the start of a hole, the way back) runs under
   a short fade, never a hard cut.

## 3. Controls

### 3.1 Walking

- **Desktop:** W/S or Up/Down walk, A/D strafe, Left/Right turn, Shift runs.
  A click on the view locks the pointer for mouse look; Escape releases it.
  Without the lock (or before it comes) a drag on the view turns and looks.
- **Touch:** a joystick on the left 42% of the view (it appears where the
  thumb lands, with a dead zone), a drag on the right part turns and looks,
  and a Run toggle.
- **Speeds:** walk 1.8 m/s, run 6 m/s. Eye height 1.7 m.
- **Keys:** E or Enter plays the hole of the tee box, R starts a 9-hole
  round on the first tee, M opens the map, Escape opens the pause menu, N
  turns the music on and off.
- Blur, a hidden page, a lost pointer lock, pointercancel and every menu
  release all keys, the stick and the drags: no input stays stuck.

### 3.2 Golf cart

- **Get in and out:** near a cart (2.5 m) a prompt shows "Golf cart" with
  "Drive"; E or a tap gets in. E again (or the Exit button on touch) gets
  out. If the cart moves, it brakes first.
- **Desktop:** W/S or Up/Down are the throttle and the brake (then reverse),
  A/D or Left/Right steer, Space is the handbrake, C changes the view. The
  mouse (or a drag) looks around; the view goes back to forward after about
  one second.
- **Touch:** the joystick drives and steers (up = forward, down = brake and
  reverse, sideways = steer), a drag on the right looks around, and there
  are the buttons Brake (hold), View and Exit.
- **Beside a tee box** (the cart within 5 m of its edge) the tee prompt
  shows for the driver. Enter or the button plays the hole (E is the exit);
  R starts the round on the first tee.
- Every release rule of 3.1 also releases the cart controls. Under a menu
  or a fade the cart brakes.

### 3.3 Bike, jetski and seaplane

Get in and out as with a cart: the prompt near the vehicle ("Rental bike -
Ride", "Jetski - Ride", "Seaplane - Fly"), E or a tap; E again or the Exit
button gets out. C or the View button changes the view. Where an exit is
not possible, a short message says why.

- **Bike:** W pedals, S brakes (then pushes the bike back), A/D steer,
  Space brakes. Touch: the joystick (up = pedal, down = brake, sideways =
  steer) and the Brake button.
- **Jetski:** W is the throttle, S the brake and then reverse, A/D steer
  (the steering needs speed, and works best with the throttle open).
  Touch: as the bike.
- **Seaplane, desktop:** W/S move the throttle lever (it stays where it
  is), Space closes it fast. The arrow keys or the mouse are the stick: up
  climbs, down dives, left and right roll. A/D are the rudder on the water
  (in the air they roll too). The mouse stick goes back to the centre when
  the mouse stops. With a free stick the plane goes back to level flight.
- **Seaplane, touch:** the joystick is the stick (up = climb), a vertical
  slider at the right edge is the throttle, a drag on the right looks
  around.
- Every release rule of 3.1 also releases these controls. Under a menu or
  a fade a vehicle brakes; the seaplane in the air waits.

### 3.4 Golf

- **Aim:** A/D or the arrow keys (faster the longer they are held, Shift for
  fine aim), or drag on the view. The view direction is the aim line.
- **Default aim:** straight at the pin when the club can reach it, else at
  the point on the centre line one full carry away, so on a dogleg the aim is
  down the fairway, not over the corner.
- **Club:** Q/E, the number keys 1 to 8, or the club bar. The game suggests
  the putter on the green (and from the first cut within 12 m), else the
  shortest club whose full carry reaches the pin.
- **Swing:** hold Space, or hold the mouse or a finger on the swing pad.
  Release to hit. A release below 3% power is ignored.
- **Hold time to power:** linear from 0 to 1 over 2.2 s, then capped at 1.
  Power is a fraction of the club's nominal carry (see 5.4).
- **Putter:** power is linear in the roll distance on a flat green of
  Stimp 10: full power rolls 24 m (26 yd).
- **Cancel a swing:** Escape while holding. On the pad, drag the pointer more
  than 80 px away and release there. Losing focus also cancels; it never
  hits.
- **Skip:** Enter or the Skip button skips the ball flight.
- **Menu:** Escape (when no swing is held) or the menu button on the hole
  card opens the pause menu; M opens the map (view only).
- **No random dispersion.** The same input always gives the same shot.

## 4. Camera

- **Walk:** first person at the eye. The eye height follows the ground with
  a critically damped spring, inside a band of -0.5 to +0.6 m around 1.7 m
  above the feet, so terrain grid corners and deck steps do not jitter. A
  very small head bob follows the stride.
- **Cart, seated (default):** at the head of the driver, 1.45 m above the
  ground, on the left seat, a little behind the steering wheel. The view
  turns with the cart; the horizon stays level.
- **Cart, chase:** 5.4 m behind and 2.5 m above the cart; its heading
  follows the cart with a small delay, and it stays above the ground. The
  change between the two views is a blend of 0.45 s.
- **Bike:** seated at the head of the rider (1.58 m, the handlebar and the
  basket in view; the view takes half of the lean), or a chase view 4.4 m
  behind. Seated by default; chase on touch screens.
- **Jetski:** chase by default (7 m behind, 2.7 m up); a rider view too.
- **Seaplane:** chase by default (15 m behind, 4.4 m up, a third of the
  bank); a cockpit view with the cowl, the dash and three instruments
  (speed, height, power), which takes the full pitch and bank. All chase
  views stay above the ground and the sea, follow the heading with a small
  delay and blend to the other view in 0.45 s.
- **Address:** eye height 1.7 m, a few metres behind the ball, on the aim
  line.
- **Putting:** on the green the view crouches lower and further back, and a
  faint 1 m grid with slow downhill drifting dots shows the slope.
- **Flight:** chase camera behind and above the ball, with smoothing and a
  level horizon.
- **Stop:** a short pause, then a glide to the next address position.
- **Title:** the walk view turns slowly where the player stands.

## 5. Physics

The physics are a pure TypeScript module (`src/physics/`). They have no
rendering or DOM code, use only deterministic math (`detmath.ts`) and are
fully unit tested.

### 5.1 Ball and air

- Mass 0.04593 kg, diameter 0.04267 m.
- Air density from the seed (about 1.10 to 1.225 kg/m^3, for altitude).
- Fixed time step of 1/240 s. The result is deterministic for the same
  inputs.

### 5.2 Flight

- Forces: gravity, drag, Magnus lift.
- Drag and lift use the air velocity relative to the ball, so wind changes
  the flight.
- Cd and Cl are functions of the spin factor S = r \* omega / v.
- Spin decays slowly in flight.
- Pure backspin: the spin axis is horizontal and normal to the launch
  direction. There is no side spin.
- Wind is stronger at height (log profile, reference height 10 m).

### 5.3 Clubs

Launch angle and spin as listed. The ball speeds were calibrated in tests so
that the carry matches (no wind, sea level, flat ground).

| Club   | Ball speed   | Launch | Spin      | Carry                |
| ------ | ------------ | ------ | --------- | -------------------- |
| Driver | 63.6 m/s     | 12 deg | 2700 rpm  | about 235 yd (215 m) |
| 3 Wood | 59.4 m/s     | 11 deg | 3500 rpm  | about 213 yd (195 m) |
| 5 Iron | 53.7 m/s     | 13 deg | 5300 rpm  | about 180 yd (165 m) |
| 7 Iron | 50.5 m/s     | 16 deg | 7000 rpm  | about 159 yd (145 m) |
| 9 Iron | 45.3 m/s     | 21 deg | 8500 rpm  | about 131 yd (120 m) |
| PW     | 41.9 m/s     | 25 deg | 9300 rpm  | about 115 yd (105 m) |
| SW     | 33.3 m/s     | 30 deg | 10000 rpm | about 82 yd (75 m)   |
| Putter | 0 to 5.1 m/s | 0 deg  | 0         | 24 m roll (Stimp 10) |

### 5.4 Power

For a power p in (0, 1], the launch is chosen so that the carry with no wind
on flat ground is p times the nominal carry of the club (times the lie
factor, 5.6). Ball speed and spin scale together; the launch angle stays. A
table of carry against speed is computed once per club.

### 5.5 Ground contact

- At impact the velocity splits into a normal part (coefficient of
  restitution for the surface) and a tangent part (friction together with
  the spin).
- Backspin can stop the ball on a firm green and pull it back a little.
- Rolling resistance for each surface, plus gravity along the slope.
- Green speed from the Stimpmeter value (seed, 9 to 12 ft).
- Cup capture: the ball drops when it is slow enough over the cup. Fast putts
  can lip out. The cup is about 1.6 times the real size (170 mm across),
  because the game has no fine aim or green reading.
- Trees (`physics/obstacles.ts`) are obstacles with the shapes of the drawn
  trees: a trunk (vertical cylinder) and a canopy (ellipsoid, a cone for
  pines). A trunk is a hard bounce: the ball comes back with restitution
  0.35 and falls. A canopy is porous: extra drag inside (densest in the
  middle) and small deterministic direction changes. A clipped edge costs a
  little; a shot through the middle of a tree mostly stops. A rolling ball
  only meets trunks. Only the trees of the hole count, not the backdrop
  forest.

### 5.6 Surfaces and lies

| Surface       | Bounce        | Roll              | Next shot                                                           |
| ------------- | ------------- | ----------------- | ------------------------------------------------------------------- |
| Tee / Fairway | medium        | medium            | normal                                                              |
| First cut     | lower         | slower            | about -5% distance (see lie quality)                                |
| Rough         | low           | slow              | about -15% distance, less spin (see lie quality)                    |
| Bunker        | almost none   | stops quickly     | depends on the club and the bunker (see below)                      |
| Green         | low to medium | fast (from Stimp) | putter                                                              |
| Water         | -             | -                 | +1 stroke, drop one club length back from where the ball crossed in |
| Out of bounds | -             | -                 | +1 stroke, hit again from the last position                         |

All lie effects are fixed values, not random. If the water drop lands in
water or out of bounds, the ball is dropped where it crossed in.

**Lie quality** (rough and first cut): the ball sits up, sits normally or
sits down. It is deterministic from the ball position and the hole seed
(`game/lie.ts`; rough about 25% up and 25% down). Sitting up in the rough is
a flyer: nearly full distance but half the spin, so the ball flies lower
and rolls further. Sitting down loses about a third of the distance.

**Bunkers** (`physics/lies.ts`): every club can be played, but long clubs
are poor from sand. From a fairway bunker the woods become low runners
(about 55-60% of their carry in total) and the irons lose 15-25%. From a
greenside bunker only the wedges play a soft explosion shot (about 12%
loss, less spin, a higher launch); every other club catches the lip and
runs out low to under half its carry.

## 6. The island

The island is plain data (`shared/island.ts`), built once from a fixed seed
and a version by `src/island`. It is identical on every device.

- Terrain, ground types (grass, golf surfaces, beach, rock, paths, paved
  streets, forest, water, sea), coastlines, ponds, trees, buildings, props,
  paths, decks (piers, bridges, boardwalks, terraces), landmarks, the nine
  holes and the spawn point.
- Each hole has a `HoleData` in world coordinates (the physics plays it as
  in Fairway), a tee box (centre, heading, half sizes) and a list of pins.
- `createIslandGround(island).walkHeight(x, z)` is the height a walker
  stands on (a deck where there is one), or null where a walker cannot go.
- `holeVariant(hole, variant)` gives a hole with another pin or other
  conditions; `dailyIslandHole(island, date)` gives the daily challenge.

### 6.1 Walking rules (`game/walk.ts`)

- A move to a spot where `walkHeight` is null, or a climb higher than
  0.5 m plus 1.1 m per metre of move, is blocked. A blocked walker slides:
  it tries the move turned by about 22, 45, 67 and 85 degrees to each side
  (shorter by the cosine of the turn), the side of the last slide first.
- Buildings (rotated boxes; not pavilions) and tree trunks (circles, the
  radius of the physics trunk, 0.1 to 0.7 m) push the walker (radius
  0.35 m) out. A uniform 16 m grid keeps the test cheap. A push that ends
  where the walker cannot stand undoes the move.
- The walk step does not allocate. A frame step is at most 0.1 s.
- **Tee boxes:** a walker is in a tee box when it is inside the turned box;
  it leaves only 1.2 m outside, so the prompt does not blink at the edge.
- **Spots:** fast travel to a hole puts the walker on the back of its tee
  box, facing down the hole (the prompt shows at once). Travel to a landmark
  puts the walker 6 to 24 m from it, facing it. After a hole the walker
  stands about 20 m from the pin toward the next tee, facing it; a player
  who leaves a hole early stands beside the ball, facing the pin.

### 6.2 Golf carts (`game/cart.ts`)

- Each 'cart' spot of `island.vehicles` is a cart that the player can
  drive (a 'cart' prop with no spot also makes a cart). A cart keeps its
  place for the session (not after a reload).
- **Model:** a kinematic bicycle (wheelbase 1.66 m). Top speed 13.9 m/s
  (50 km/h) on paths, paved ground, lawn, fairway and decks; 10 m/s on
  rough, 8.5 on forest floor, 7.7 on beach and rock, 6.2 in a bunker;
  3.5 m/s in reverse. From 0 to the top speed in 4.0 s, brake to a stop in
  2.0 s (handbrake 1.6 s), coast to a stop in about 6 s. The steering angle
  is at most 25 degrees (a turning circle of 3.5 m radius) and is limited
  to a side acceleration of 5.5 m/s^2, so the radius is about 35 m at top
  speed. The steering wheel is slower at speed in the same ratio: full
  lock always takes about 0.23 s. The body leans about 2 degrees at most.
  A slope pulls on the cart a little; a cart with no input holds on a slope.
- **Where a cart can be:** the ground must carry all four wheels, the nose
  and the tail (`walkHeight` is not null: no deep water, building or map
  edge), the body (three circles) must not touch a building, a tree trunk
  or another cart (2 m between centres), the ground must not be steeper
  than 30%, and no green, tee box or water may be within 1.2 m of the
  centre. Decks and bridges are open. The rules look only at the pose, so
  a cart can always go back the way it came.
- **Blocked moves:** the nose slides along the edge and the cart turns
  about its trailing axle. Speed into the edge goes in a short soft stop
  (no bounce); a creep of 0.8 m/s is left, which turns the cart along the
  edge while the driver pushes.
- **Body:** height, pitch and roll follow the four wheel heights through
  springs, with a little squat, dive and lean. A quick change of the ground
  is a bump (for the creak sound).
- **Exit spot:** beside the driver seat (left), else the right side, else
  behind or in front, else the nearest free spot: walkable, dry, about as
  high as the cart, and clear of walls, trunks and carts. The walker cannot
  walk through a cart.
- **Golf link:** a hole that starts from the tee prompt takes a cart along:
  the cart of the driver, else a cart parked within 14 m of the tee box.
  "Back to the island" (after the hole, or early from the pause menu)
  parks that cart beside the player. A hole from the title takes no cart.
- **Fast travel:** when the player sits in a cart, the cart comes along and
  parks beside the target (if no spot is within 30 m, the cart stays and
  the player travels on foot). On foot, all carts stay where they are.

### 6.3 Vehicles (`game/vehicles/`)

`island.vehicles` gives the start places. Every kind is a `Vehicle`
(`types.ts`): `step(dt, intent)`, a pose, the speed, the surface, the HUD
readouts, the sound values, `exitState()` and `exitSpot()`. The registry
(`index.ts`) makes the vehicles, their obstacles and one view for each
kind. A vehicle keeps its place for the session. The step functions do not
allocate.

- **Bike** (`bike.ts`): top speed 7.5 m/s (27 km/h) on paths, paving and
  decks; 5.6 on lawn and fairway, 4.4 on rough, 4 on forest floor and
  rock, 3.2 on beach, 3 in a bunker. 0 to the top speed in about 4 s, brake
  in 1.4 s, a long freewheel (about 15 s). The handlebar is limited to a
  side acceleration of 4.6 m/s^2 (a radius of 12 m at top speed); the bike
  leans into the turn, up to 0.5 rad. It goes where a walker goes (decks
  and bridges too), but not on a green or a tee box, not into water deeper
  than 0.3 m and not on ground steeper than 35%. A blocked move slides
  along the edge. The rider gets off below 0.6 m/s, 0.75 m to the left.
- **Jetski** (`jetski.ts`): only on the sea (not the inland water, not
  under a pier) with at least 0.35 m of water, within 250 m of the map.
  Top speed 18 m/s (65 km/h), about 5 s from rest, with a drag hump at
  4 m/s before the hull planes. Below 1.1 m of water (also 0.7 s ahead)
  the top speed falls to 0.7 m/s, so it stops softly at a beach. The turn
  rate is at most 1.5 rad/s and 8.5 m/s^2 to the side (a radius of 38 m at
  top speed), half of it with the throttle closed, none at rest. The hull
  drifts a little, banks into the turn (to 0.5 rad) and bobs on the swell.
  The rider gets out below 1 m/s: on a deck within 5.5 m, else in shallow
  water where a walker can stand. At sea there is no exit.
- **Seaplane** (`plane.ts`): on the water a boat with a rudder (0.5 m of
  water at least). Lift-off at 25 m/s when the pilot pulls, at 28 m/s by
  itself; the run takes about 12 s. In the air: the stick asks for a climb
  angle (to 0.40 rad up, 0.42 down) and a bank (to 0.95 rad); a free stick
  means level flight. The wing carries (speed / 21 m/s)^2 times the
  weight; below 26 m/s the nose goes down to keep the speed, below 21 m/s
  the plane sinks (a soft stall). Level speed: 39 m/s at 40% power, 47 at
  60%, 56 at 100%. The ceiling is 600 m. Close to the water the plane
  flares: a landing with the throttle closed and a free stick touches at
  less than 1 m/s of sink. A good landing has at most 3.2 m/s of sink and
  0.22 rad of bank. A hard landing, or a touch of the land, a deck, a tree
  or a building, ends the flight: a fade, and the plane is back at its
  mooring with the pilot in it. From 1100 m outside the map the plane
  banks back to the island by itself (1500 m is the limit). The pilot gets
  out on the water below 1.5 m/s: on a deck within 10.5 m, else in
  shallow water.
- **Obstacles:** the walker cannot go through a cart or a parked bike; a
  cart keeps clear of bikes; a bike of carts and (a little) of other bikes.

### 6.4 Prompts and activities (`game/interact.ts`)

- **Prompts:** providers offer prompts near the player; the flow shows
  one in the prompt card of the explore HUD. A provider is a function
  `(ctx) => Prompt | null`, registered with
  `flow.interactions.register(provider)`. `ctx` has the place of the
  player (`x, y, z, yaw`), `riding` (the kind of the vehicle, or null) and
  `isCurrent(id)` (for a wider leave range). A `Prompt` has `id`, `title`,
  `subtitle?`, `eyebrow?`, `action` (the button label), `priority`,
  `distance`, `run()`, `secondary?` (a second button with a key), `look?`
  and `riding?` (true: also offered to a rider). Providers keep their
  Prompt objects and do not allocate.
- **Pick:** the highest priority wins, then the smallest distance. The
  prompt on show keeps its place until a rival of the same priority is
  0.6 m nearer. Priorities: tee box 30, activity 26, talk 22, vehicle 20,
  the edge of a tee box 10, small things 5.
- **Keys:** E or Enter (or a click or a tap) runs the action; in a vehicle
  E is the exit, so the card shows Enter. The key of `secondary` runs the
  second action. No action runs under a menu or a fade.
- The tee boxes and the vehicles are providers of the flow.
- **Activities:** `flow.startActivity(activity)` gives the frame to an
  `Activity` (`id`, `start()`, `step(dt)`, `stop()`, and optional
  `setPaused(paused)`, `exitSpot()`, `listener()`). The flow fades, hides
  the explore HUD, turns the walk input off and sets the mode 'activity'.
  The activity sets the camera (`renderer.setWalkView`) and reads its own
  input. Escape opens the pause menu (the activity is paused).
  `flow.endActivity()` fades back to the walk at `exitSpot()`. `stop()` is
  called once at every end (also from the title or a hole).

### 6.5 Island life (`game/life/`, `render/people.ts`, `ui/talk.ts`)

- **Citizens:** 56 on the high tier, 34 on the low. Roles: guest, local,
  staff, child. Each picks a life spot (`island.lifeSpots`) by role,
  distance and how busy it is, walks there on `island.nav` (1.1 to
  1.5 m/s, some jog, about one in three walk in pairs), stays a while
  (sit, eat, lie on the beach, swim, fish, browse, look at the view,
  chat), then moves on. They step aside for the player and land vehicles.
- **Golfers:** groups ([3, 2, 4] high, [2, 3] low) play holes 1 to 9 in
  order with the real round rules (`playShot`, `suggestClub`,
  `defaultAim` with the hole targets) and a skill error. They never hit
  when someone stands in the line, pick up at par + 4, and move off the
  hole the player plays (`setPlayerHole`).
- **Talk:** near a person in view (about 3 m), the prompt "Talk" (priority
  22). The person stops, turns and gestures, and a speech bubble follows
  the head with one or two lines from 116 original lines (hints with real
  directions, hole tips, small talk). No line repeats within 24 answers.
  While the bubble shows, the prompt card does not.
- **Look:** procedural poses on instanced part meshes (no rig), three
  detail levels, nobody beyond 250 m; about 10 draw calls for all people.
- **Sound:** a faint crowd murmur, laughs, distant golf shot clicks, and
  "Fore!" only when a ball flies within 12 m of the player.
- `main.ts` creates it with `createLifeRuntime`, registers its provider,
  and calls `update(dt, player, vehicles)` after the flow step (dt 0
  under the pause menu and fades).

### 6.6 Archery (`game/archery/`, `render/archery.ts`, `ui/archery.ts`)

- **Range:** `island.archery`: a shooting line with targets at 20, 40, 60
  and 80 m (face radius 0.6 m) in front of a bank. The prompt "Archery -
  Shoot" (priority 26) shows on foot at the line; it starts an activity.
- **Round:** 9 arrows in 3 ends, at 20, 40 and 60 m; 10 rings plus an X
  (5% of the radius); a line cutter scores the higher ring; total of 90.
  The best round (higher total, then more Xs) is saved as
  `resort:archery-best`. Free practice: endless ends of 6 at any target.
- **Shot:** hold Space, the mouse or the pad to draw (1.2 s to full);
  after 2.5 s at full draw the sway grows. Release shoots; an early
  release is slower and lower; below 12% it is a let down. Esc, the right
  button or a drag away also let down. Aim with the mouse (pointer lock),
  a drag, or the keys.
- **Flight:** 60 m/s at full draw, gravity, quadratic drag, wind from
  `windFactor` (1 to 6 m/s at 10 m, new for each round). An arrow hits the
  face, the straw boss, a bale, the ground (it sticks) or water (lost).
  The sight is set for each distance.
- **Camera:** an arrow chase for 30 m and more, then a short zoom to the
  face with the hit ring lit; all skippable.

## 7. Wind

- Each hole has the calm default conditions of the island. A 9-hole round
  and practice use them (`holeVariant(hole, {})`), so a round is the same
  every time.
- The daily challenge has its own pin and wind (0 to 6 m/s) from the date.
- On a walk the wind sound is a soft 2.6 m/s breeze.

## 8. HUD

### 8.1 Explore

- Top left: the place name (a landmark within about 90 m, else the hole the
  walker is on, else a landmark within 220 m, else "Resort island"), the
  compass point and bearing, and the menu button.
- Top centre: a compass strip. Top right: the map button (M).
- Bottom: the prompt card (6.4): one prompt at a time, in the look of the
  tee prompt or of the small cart prompt (in a tee box the tee prompt
  wins; beside a vehicle and not in a tee box the vehicle prompt wins); a
  first-time hint; on touch screens the joystick ring and the Run toggle.
- In a vehicle: the speed in km/h in a small pill under the compass (for
  the seaplane a second pill with the height in m and the power in %), a
  line of key hints (desktop), short messages, and on touch the Brake, View
  and Exit buttons (for the seaplane the throttle slider and no brake).

### 8.2 Golf

- Hole number, hole name, the mode ("Practice", "Daily challenge", "9-hole
  round, +2"), par, strokes and the current lie with its detail.
- The carry and total of the last shot, a faint trail of the last flight,
  the distance to the pin, the club and its nominal carry, the wind arrow
  relative to the aim, a faint ring at the nominal carry, the path preview
  dots, the power meter, the swing pad, short messages, the menu button and
  the sound toggle.
- **Minimap:** a top-down map of the hole turned so that the tee is at the
  bottom and the pin at the top, whatever the direction of the hole in the
  world.

### 8.3 Menus and map

- Title, a hole list for practice, the pause menu (Resume, Island map, Main
  menu or Back to the island, Pick up in practice, Sound and Music), a
  confirm card, the card between holes, the round result, the practice
  result and the daily result. Every item is a button that the keyboard
  can reach; the first button has the focus.
- **Island map:** the ground types, the coast, decks, buildings, the holes
  (tee to green lines, a flag and a numbered badge at the tee), landmarks
  the parked vehicles (a small icon for each kind) and the player arrow
  (the vehicle, while the player rides). North is up. It zooms (buttons, wheel, two fingers,
  up to 4 times) and pans with a drag. A hole badge or a landmark is a fast
  travel target in explore mode; in golf the map is a view only.

## 9. Modes, scores and storage

- **9-hole round:** holes 1 to 9 in a row. After each hole a card shows the
  score, the scorecard (hole, par, score with circles for birdies and better
  and squares for bogeys and worse, +/- and totals) and the next hole. The
  player can quit at any time; a confirm warns that the round is lost. A
  complete round is saved if it is the best (fewest strokes). The result
  card shows a share text: `Resort 9 holes - 38 (par 36, +2)` and the
  strokes per hole.
- **Practice:** any hole, from its tee box or the hole list. After the hole
  (or a pick-up from the pause menu): "Play again" or "Back to the island".
- **Daily challenge:** one island hole per date (UTC) with its own pin and
  wind. The first full play (holed) of the day is the official score; later
  plays are practice. Day 1 is 2026-12-01. Share text:
  `Resort #<day>, hole <n> - <strokes> (par <par>)` and a short summary.
- A hole ends when the ball is holed, or at 12 strokes (the player picks
  up); a round scores 12 for that hole.
- Storage: localStorage with the prefix `resort:` (daily results, the best
  round, sound and music settings, the two hints). Every access is guarded;
  the game works without it.
- `?quality=low|high` sets the render tier (phones default to low).

## 10. Sound

All sound is synthesized with Web Audio and starts on the first user
gesture.

- Ambient bed: wind (stronger with the hole's wind and during a flight),
  leaves and island birds (whistling cuckoos and far parrots with the
  songbirds and doves).
- Sea: a low surf bed and waves that break and wash up the sand. The level
  follows the distance to the nearest coastline: full within 12 m, fading
  to a faint roar at 320 m. It updates about three times a second from the
  walker or the golf camera.
- Footsteps on a walk: one per stride (the stride grows with the speed),
  louder when running, with a sound for sand (beach, bunkers, sand paths),
  grass, wood (decks), stone (rock, paved streets) and shallow water.
- Golf cart: a soft electric whine (pitch 96 to 520 Hz with the speed), a
  light tyre noise by surface (loud on sand paths and beach, almost none on
  lawn), and a small creak over a bump. No footsteps while driving.
- Bike: tyre noise by surface, a soft chain while the rider pedals and
  the clicks of the freewheel (5 to 39 in a second with the speed) while
  not. Jetski: a motor (52 to 170 Hz with the throttle and the speed), the
  rush of the water and a slap on the swell at speed. Seaplane: a motor
  (58 to 120 Hz with the power), the water under the floats, the wind (it
  grows with the square of the speed) and a splash at the touch-down.
- Golf effects: swing whoosh, club impact, landings by surface, splash, cup
  drop, lip-out, a chime for a holed ball and soft menu clicks.
- Music: very faint generative music; on a walk it is fainter still.

## 11. Code layout

```
games/resort/
  SPEC.md  index.html  style.css  tsconfig.json  vite.config.ts
  dev-ui.html  dev-render.html   dev pages (not built)
  src/
    main.ts    composition root and frame loop
    shared/    HoleData and IslandData: the data contracts
    physics/   flight, ground contact, clubs, surfaces, units (no Three.js)
    course/    PRNG, the hole generator, ground queries for a hole
    island/    the fixed island, walk heights, hole variants, the daily hole
    game/      flow (title, walk, golf modes, menus, fast travel), walk
               (walker physics, tee boxes), cart (cart physics, exit and
               parking spots, the views from the cart), vehicles/ (the
               Vehicle contract, the registry, bike, jetski, seaplane,
               views, exit spots), interact (prompts and activities),
               places, card (scorecard), life/ (citizens, golfers,
               talk lines), archery/ (rules, flight, scoring, activity),
               controller (golf phase machine), round rules, storage,
               flight playback, path preview, sound settings, debug hook
    render/    Three.js scene of the island and the holes, cameras
    ui/        golf HUD, explore HUD, minimap, island map, screens, fade
    input/     golf input (index.ts) and walk input (walk.ts)
    audio/     ambient, sea, effects, footsteps and music (Web Audio)
tests/games/resort/   Vitest tests
```

`window.__resort` (debug hook): `mode`, `screen`, `walk`, `teleport(x, z,
yaw)`, `explore()`, `startHole(n)`, `startRound()`, `startDaily()`,
`travel(target)`, `openMap()`, `openPause()`, `title()`, the golf
helpers `shoot(power, aimOffset?, club?)`, `phase`, `round`, `golf`, and
the cart helpers `carts`, `drive` (the cart of the driver or null),
`cartPrompt`, `enterCart(i)`, `exitCart()`, `setCartInput(throttle, steer,
brake?)` (no arguments: back to the controls), `setCartView(chase)`,
`placeCart(i, x, z, heading)` and `advance(seconds)`; the vehicle helpers
`vehicles`, `ride`, `prompt`, `runPrompt()`, `placeVehicle(kind, x, z,
heading, index?)` (it makes a new vehicle if there is none), `enterVehicle
(i)`, `exitVehicle()`, `setVehicleInput(throttle, steer, elevator?,
brake?)`, `setThrottle(v)`, `launch(height, speed)`, `setVehicleView
(chase)`, and `interactions`, `startActivity`, `endActivity`.

Renderer additions for the carts: `setCarts(poses)` (one pose for each
cart: place, heading, pitch, roll, wheel angle, wheel turn; the carts are
separate small meshes in `render/carts.ts`, not in the merged prop mesh).
The views from a cart use `setWalkView`. Audio additions: `setCart(on,
speed, grit)` and `cartCreak(strength)`.

The bikes, the jetskis and the seaplane are meshes of `render/vehicles.ts`
in the scene of the renderer, with the rider, the spray and the wake.
`main.ts` calls its `update(dt, camera)` after the renderer update (it also
rolls the camera for the cockpit view). The flow gets it as
`vehicleScene`. Audio: `setVehicle(kind, drive, rush, extra)` and
`vehicleBump(kind, strength)`.

## 12. Later

Leaderboard, replays, shot shaping, more islands.
