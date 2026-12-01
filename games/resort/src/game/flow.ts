// The game flow: the title, the walk on the island, the golf modes (a
// 9-hole round, practice on one hole, the daily challenge), the menus, the
// map and fast travel. It owns the walker and connects the walk input, the
// renderer modes, the HUDs, the screens, the storage and the audio.
//
//   title -> explore <-> golf (practice | round | daily)
//            pause, map, confirm and result cards show over a mode.
//
// Vehicles (game/vehicles): the walker gets into a vehicle near it (E or the
// prompt), rides it and gets out beside it. A vehicle keeps its place for
// the session. The flow talks to every kind (golf cart, bike, jetski,
// seaplane) through the Vehicle interface. A hole that starts from a cart
// (or with a cart beside the tee) takes that cart along: after the hole it
// stands beside the player. Fast travel takes the cart along when the
// player sits in it.
//
// Prompts (game/interact.ts): providers offer prompts near the player; the
// flow shows one in the prompt card of the explore HUD. The tee boxes and
// the vehicles are providers; other parts of the game register theirs on
// `flow.interactions`.
//
// Activities (game/interact.ts): `startActivity` gives the frame, the
// camera and the input to an activity (archery) until `endActivity`.
//
// Every jump (fast travel, the start of a hole, the way back to the
// island) runs under a short fade, so there is no hard cut.
import { type GameAudio, shoreLevel } from '../audio'
import { isEditable } from '../input'
import type { WalkInput } from '../input/walk'
import { type IslandGround, dailyIslandHole, holeVariant } from '../island'
import type { Renderer } from '../render'
import type { HoleData, Vec3 } from '../shared/hole'
import type { IslandData } from '../shared/island'
import {
    type CardView,
    type ExploreHud,
    type Fader,
    type HoleDoneData,
    type HoleSummary,
    type Hud,
    type IslandMapView,
    type MapTarget,
    type PauseData,
    type Screens,
    dailyNumber,
    formatToPar,
    formatYards,
    todayUtc,
} from '../ui'
import {
    type Scorecard,
    cardComplete,
    cardTotals,
    createCard,
    recordHole,
} from './card'
import { type Cart, type CartView, nearestCart, parkNear } from './cart'
import type { RoundController } from './controller'
import {
    type Activity,
    type Interactions,
    PRIORITY,
    type Prompt,
    createInteractions,
} from './interact'
import {
    type Spot,
    besideBallSpot,
    besideGreenSpot,
    coastDistance,
    landmarkSpot,
    placeName,
    playLength,
    stepSurface,
    teeSpot,
} from './places'
import type { Round } from './round'
import type { Storage } from './storage'
import {
    VEHICLE_NAMES,
    type Vehicle,
    type VehicleScene,
    type VehicleView,
    createIntent,
    createVehicleSystem,
} from './vehicles'
import type { VehicleKind } from './vehicles/types'
import {
    RUN_SPEED,
    type WalkIntent,
    type WalkWorld,
    type Walker,
    createTeeTracker,
    createWalkWorld,
    createWalker,
    inTeeBox,
    teeBoxAt,
} from './walk'

/** Soft wind on a walk, in m/s (for the sound). */
export const EXPLORE_WIND = 2.6
/** The place name and the sea level update this often, in s. */
const SLOW_UPDATE_S = 0.35
/** The title view turns this fast, in rad/s. */
const TITLE_TURN = 0.045
/** A cart this near a tee box (from its edge) gets the tee prompt, in m. */
export const CART_TEE_RANGE = 5
/** The prompt stays until the cart is this much further away, in m. */
const CART_TEE_LEAVE = 1.5
/** A cart parked this near the tee goes along with the hole, in m. */
export const CART_FOLLOW_RANGE = 14

export type GolfSession =
    | { kind: 'round'; index: number; card: Scorecard }
    | { kind: 'practice'; index: number }
    | { kind: 'daily'; date: string; index: number; official: boolean }

export type FlowMode = 'title' | 'explore' | 'golf' | 'activity'

export interface FlowDeps {
    island: IslandData
    ground: IslandGround
    renderer: Renderer
    hud: Hud
    exploreHud: ExploreHud
    screens: Screens
    map: IslandMapView
    fader: Pick<Fader, 'run' | 'busy'>
    walkInput: WalkInput
    audio: GameAudio
    storage: Storage
    controller: RoundController
    /** The meshes of the vehicles (not the carts). Optional: without it
     *  the bikes, the jetskis and the seaplane work but are not drawn. */
    vehicleScene?: VehicleScene
    /** Show the touch controls. */
    touch?: boolean
    /** Today's date (UTC, YYYY-MM-DD). */
    today?: () => string
    /** Where key events are read. Default: window. */
    keyTarget?: Window | HTMLElement
}

export interface Flow {
    mode(): FlowMode
    golf(): GolfSession | null
    readonly walker: Walker
    readonly world: WalkWorld
    /** The golf carts of the island. */
    readonly carts: readonly Cart[]
    /** The view from the cart (seated or chase). */
    readonly cartView: CartView
    /** Index of the cart that the player drives, or -1. */
    driving(): number
    /** Index of the cart of the cart prompt ("Drive"), or -1. */
    cartPrompt(): number
    /** Get into cart `index` (explore mode, not in a cart). */
    enterCart(index: number): boolean
    /** Stop the cart and get out at once. */
    exitCart(): void
    /** Drive by script: these values replace the controls until the call
     *  with null (for tests and the debug hook). */
    setCartInput(
        input: { throttle: number; steer: number; brake?: boolean } | null
    ): void
    /** Every vehicle of the island (the carts too). */
    readonly vehicles: readonly Vehicle[]
    /** The view of each kind of vehicle. */
    readonly views: Record<VehicleKind, VehicleView>
    /** Index (in `vehicles`) of the vehicle that the player rides, or -1. */
    riding(): number
    /** Index of the vehicle of the prompt on show, or -1. */
    vehiclePrompt(): number
    /** Get into vehicle `index` (explore mode, not in a vehicle). */
    enterVehicle(index: number): boolean
    /** Stop the vehicle and get out at once (a seaplane in the air goes
     *  back to its mooring). */
    exitVehicle(): void
    /** Ride by script, as setCartInput; `elevator` is for the seaplane. */
    setVehicleInput(
        input: {
            throttle: number
            steer: number
            brake?: boolean
            elevator?: number
        } | null
    ): void
    /** Put a vehicle at a place at once: vehicle `index`, else the first
     *  vehicle of this kind; a new vehicle if there is none. Returns its
     *  index. For tests and the debug hook. */
    placeVehicle(
        kind: VehicleKind,
        x: number,
        z: number,
        heading: number,
        index?: number
    ): number
    /** The prompts of the walk: register providers here. */
    readonly interactions: Interactions
    /** The prompt on show, or null. */
    prompt(): Prompt | null
    /** Give the frame, the camera and the input to an activity (explore
     *  mode only). It runs under a fade. See game/interact.ts. */
    startActivity(activity: Activity): Promise<void>
    /** End the activity and walk again. */
    endActivity(): Promise<void>
    activity(): Activity | null
    /** Index of the tee box of the tee prompt (the walker stands in it, or
     *  the cart is beside it), or -1. */
    teeIndex(): number
    /** Call every frame, before the renderer update. */
    step(dt: number): void
    /** Where the listener is: the walker's eye or the golf camera. */
    listener(): Vec3
    /** The title screen (also the first screen). */
    showTitle(): void
    /** Walk on the island (from the title or a result). */
    explore(): Promise<void>
    /** Practice a hole (index 0..8). */
    startHole(index: number): Promise<void>
    /** A 9-hole round from hole 1. */
    startRound(): Promise<void>
    startDaily(): Promise<void>
    /** Fast travel (explore mode only). */
    travel(target: MapTarget): Promise<void>
    /** Put the walker at (x, z) at once (for tests and the debug hook). */
    teleport(x: number, z: number, yaw: number): void
    openPause(): void
    openMap(): void
    dispose(): void
}

export function createFlow(deps: FlowDeps): Flow {
    const {
        island,
        ground,
        renderer,
        hud,
        exploreHud,
        screens,
        map,
        fader,
        walkInput,
        audio,
        storage,
        controller,
    } = deps
    const today = deps.today ?? (() => todayUtc())
    const keyTarget = deps.keyTarget ?? window
    const holes = island.holes
    const staticWorld = createWalkWorld(island, ground)
    const system = createVehicleSystem(island, ground, staticWorld.obstacles, {
        touch: deps.touch === true,
    })
    const vehicles = system.list
    const carts = system.carts
    const views = system.views
    const scene = deps.vehicleScene
    // The walker does not go through a cart or a bike.
    const world: WalkWorld = {
        ...staticWorld,
        obstacles: system.walkObstacles,
    }
    const poses = carts.map((c) => c.pose)
    const cartView: CartView = views.cart
    const drive = createIntent()
    const interactions = createInteractions()
    const walker = createWalker(world, {
        x: island.spawn.position.x,
        z: island.spawn.position.z,
        yaw: island.spawn.heading,
    })
    const tracker = createTeeTracker(holes)
    const intent: WalkIntent = {
        forward: 0,
        right: 0,
        run: false,
        yaw: 0,
        pitch: 0,
    }

    let mode: FlowMode = 'title'
    let golf: GolfSession | null = null
    /** Where the map was opened from: the pause menu or the game. */
    let mapFrom: 'pause' | 'game' = 'game'
    /** The tee box of the prompt on show, or -1. */
    let shownTee = -1
    /** What the prompt card shows: the version of the pick and the key. */
    let shownVersion = -1
    let shownKey = ''
    /** The vehicle that the player rides (index in `vehicles`), or -1. */
    let riding = -1
    /** The vehicle of the vehicle prompt, or -1. */
    let nearVehicle = -1
    /** The tee box beside the cart of the driver, or -1. */
    let cartTee = -1
    /** The rider asked to get out: the vehicle brakes, then the exit. */
    let pendingExit = false
    /** The cart that goes along with the hole in play, or -1. */
    let golfCart = -1
    let scripted: {
        throttle: number
        steer: number
        brake: boolean
        elevator: number
    } | null = null
    let lastBumps = 0
    let lastResets = 0
    let lastNotice = ''
    /** The activity that runs (mode 'activity'), or null. */
    let activity: Activity | null = null
    let activityPaused = false
    let lastSteps = 0
    let slowTimer = 0
    let titleYaw = 0
    /** The last card between holes, to show again after "Stay". */
    let lastHoleDone: HoleDoneData | null = null

    exploreHud.setTouch(deps.touch === true)
    renderer.setCarts(poses)
    scene?.setVehicles(vehicles)

    /** Index of the cart that the player drives, or -1. */
    function drivingCart(): number {
        const v = vehicles[riding]
        return v && v.kind === 'cart' ? carts.indexOf(v as Cart) : -1
    }

    // --- Helpers -----------------------------------------------------------------

    function summary(index: number, data?: HoleData): HoleSummary {
        const h = holes[index]
        const d = data ?? h.hole
        return {
            number: h.number,
            name: h.name,
            par: d.par,
            lengthM: playLength(d),
        }
    }

    function cardView(card: Scorecard, current?: number): CardView {
        return {
            holes: card.holes.map((x) => ({ number: x.number, par: x.par })),
            strokes: card.strokes,
            current,
        }
    }

    function newCard(): Scorecard {
        return createCard(
            holes.map((h) => ({
                number: h.number,
                name: h.name,
                par: h.hole.par,
            }))
        )
    }

    function contextFor(s: GolfSession): string {
        if (s.kind === 'practice') {
            return 'Practice'
        }
        if (s.kind === 'daily') {
            return s.official ? 'Daily challenge' : 'Daily, practice'
        }
        const t = cardTotals(s.card)
        return t.played > 0
            ? `9-hole round, ${formatToPar(t.toPar)}`
            : '9-hole round'
    }

    /** Walk input on only while walking with no menu; golf paused while a
     *  menu covers it. Cheap: call it every frame. */
    function sync(): void {
        const menu = screens.current()
        walkInput.setEnabled(mode === 'explore' && !menu && !fader.busy())
        controller.setPaused(
            mode === 'golf' &&
                (menu === 'pause' || menu === 'map' || menu === 'confirm')
        )
    }

    function go(action: () => void): Promise<void> {
        walkInput.setEnabled(false)
        walker.halt()
        return fader.run(action).then(sync)
    }

    // --- Modes -------------------------------------------------------------------

    function showTitle(): void {
        stopActivity()
        if (riding >= 0) {
            exitVehicle()
        }
        golfCart = -1
        mode = 'title'
        golf = null
        controller.stop()
        walker.halt()
        titleYaw = walker.state.yaw
        exploreHud.setVisible(false)
        renderer.setMode('explore')
        audio.setScene('menu')
        const date = today()
        const daily = dailyIslandHole(island, date)
        const index = Math.max(0, holes.indexOf(daily.hole))
        const result = storage.result(date)
        const best = storage.bestRound()
        screens.showTitle({
            date,
            daily: summary(index, daily.data),
            dailyResult: result
                ? { strokes: result.strokes, par: result.par }
                : null,
            best: best ? { strokes: best.strokes, par: best.par } : null,
        })
        sync()
    }

    /** Walk on the island, at `spot` if given. */
    function enterExplore(spot?: Spot): void {
        if (golf) {
            controller.stop()
            golf = null
        }
        mode = 'explore'
        screens.hide()
        renderer.setMode('explore')
        if (spot) {
            walker.teleport(spot.x, spot.z, spot.yaw)
            if (golfCart >= 0) {
                // The cart of the hole stands beside the player.
                const st = walker.state
                parkNear(carts[golfCart], st.x, st.z, spot.yaw)
                renderer.setCarts(poses)
            }
        }
        golfCart = -1
        lastSteps = walker.state.steps
        exploreHud.setVisible(true)
        audio.setScene('explore')
        audio.setWind(EXPLORE_WIND)
        audio.setMusicSeed('resort:island')
        resetPrompts()
        slowTimer = 0
        if (!storage.walkHintDismissed()) {
            exploreHud.showHint(true)
        }
        sync()
    }

    function playGolf(session: GolfSession, data: HoleData): void {
        const h = holes[session.index]
        stopActivity()
        if (riding >= 0) {
            exitVehicle()
        }
        golf = session
        mode = 'golf'
        screens.hide()
        exploreHud.setVisible(false)
        hidePrompt()
        renderer.setMode('golf')
        controller.startRound(
            data,
            {
                number: h.number,
                par: data.par,
                name: h.name,
                context: contextFor(session),
            },
            h.targets
        )
        if (!storage.hintDismissed()) {
            hud.showHint(true)
        }
        sync()
    }

    function practiceNow(index: number): void {
        playGolf({ kind: 'practice', index }, holeVariant(holes[index], {}))
    }

    function roundHole(card: Scorecard, index: number): void {
        playGolf({ kind: 'round', index, card }, holeVariant(holes[index], {}))
    }

    function dailyNow(): void {
        const date = today()
        const d = dailyIslandHole(island, date)
        const index = Math.max(0, holes.indexOf(d.hole))
        playGolf(
            {
                kind: 'daily',
                date,
                index,
                official: storage.result(date) === null,
            },
            d.data
        )
    }

    /** The spot beside the green of a hole, facing the next tee. */
    function greenSpot(index: number): Spot {
        return besideGreenSpot(
            world,
            holes[index],
            holes[(index + 1) % holes.length]
        )
    }

    /** Leave golf during a hole: stand beside the ball, facing the pin. */
    function leaveHole(): Promise<void> {
        const r = controller.round()
        const s = golf
        const spot =
            r && !r.done
                ? besideBallSpot(r.ball, r.hole.pin)
                : s
                  ? greenSpot(s.index)
                  : undefined
        return go(() => enterExplore(spot))
    }

    // --- End of a hole -----------------------------------------------------------

    function finish(r: Round): void {
        const s = golf
        if (!s) {
            return
        }
        const strokes = r.stats.strokes
        if (s.kind === 'practice') {
            screens.showPracticeDone({
                hole: summary(s.index),
                strokes,
                holed: r.holed,
                putts: r.stats.putts,
                penalties: r.stats.penalties,
            })
        } else if (s.kind === 'daily') {
            let official = false
            if (s.official && r.holed) {
                official = storage.saveResult(s.date, {
                    hole: holes[s.index].number,
                    strokes,
                    par: r.hole.par,
                    putts: r.stats.putts,
                    penalties: r.stats.penalties,
                    bunkers: r.stats.bunkers,
                    version: island.version,
                })
                s.official = false
            }
            screens.showDailyResult({
                date: s.date,
                day: dailyNumber(s.date),
                hole: summary(s.index, r.hole),
                strokes,
                putts: r.stats.putts,
                penalties: r.stats.penalties,
                bunkers: r.stats.bunkers,
                official,
                holed: r.holed,
            })
        } else {
            s.card = recordHole(s.card, s.index, strokes)
            if (!cardComplete(s.card)) {
                lastHoleDone = {
                    hole: summary(s.index),
                    strokes,
                    holed: r.holed,
                    card: cardView(s.card, s.index),
                    next: summary(s.index + 1),
                }
                screens.showHoleDone(lastHoleDone)
            } else {
                const t = cardTotals(s.card)
                const before = storage.bestRound()
                const best = storage.saveRound({
                    strokes: t.strokes,
                    par: t.par,
                    holes: s.card.strokes.map((x) => x ?? 0),
                    date: today(),
                    version: island.version,
                })
                screens.showRoundResult({
                    card: cardView(s.card),
                    best,
                    previousBest: before ? before.strokes : null,
                })
            }
        }
        sync()
    }
    controller.onFinish(finish)

    // --- Pause, map and travel ---------------------------------------------------

    function pauseData(): PauseData {
        const s = golf
        if (mode !== 'golf' || !s) {
            return { mode: 'explore' }
        }
        return {
            mode: s.kind,
            hole: summary(s.index),
            card: s.kind === 'round' ? cardView(s.card, s.index) : undefined,
        }
    }

    function openPause(): void {
        if (mode === 'title' || fader.busy()) {
            return
        }
        walker.halt()
        screens.showPause(pauseData())
        sync()
    }

    function openMap(from: 'pause' | 'game' = 'game'): void {
        if (mode === 'title' || fader.busy()) {
            return
        }
        mapFrom = from
        walker.halt()
        const st = walker.state
        if (mode === 'golf') {
            // In golf the arrow is the ball, pointing at the pin.
            const r = controller.round()
            map.setPlayer(
                r
                    ? {
                          x: r.ball.x,
                          z: r.ball.z,
                          yaw: Math.atan2(
                              r.hole.pin.z - r.ball.z,
                              r.hole.pin.x - r.ball.x
                          ),
                      }
                    : null
            )
        } else if (riding >= 0) {
            const p = vehicles[riding].pose
            map.setPlayer({ x: p.x, z: p.z, yaw: p.heading })
        } else {
            map.setPlayer({ x: st.x, z: st.z, yaw: st.yaw })
        }
        map.setVehicles(
            vehicles
                .filter((_, i) => i !== riding)
                .map((v) => ({ kind: v.kind, x: v.pose.x, z: v.pose.z }))
        )
        screens.showMap(map, mode === 'explore')
        sync()
    }

    function closeMap(): void {
        if (mapFrom === 'pause') {
            openPause()
        } else {
            screens.hide()
            sync()
        }
    }

    function spotFor(t: MapTarget): Spot | null {
        if (t.kind === 'hole') {
            const h = holes[t.index]
            return h ? teeSpot(h) : null
        }
        const l = island.landmarks.find((x) => x.id === t.id)
        return l ? landmarkSpot(world, l) : null
    }

    function travel(t: MapTarget): Promise<void> {
        if (mode !== 'explore') {
            return Promise.resolve()
        }
        const spot = spotFor(t)
        screens.hide()
        if (!spot) {
            sync()
            return Promise.resolve()
        }
        return go(() => {
            const c = carts[drivingCart()]
            if (c && parkNear(c, spot.x, spot.z, spot.yaw)) {
                // The player sits in the cart: the cart comes along.
                c.halt()
                cartView.snap(c)
                renderer.setCarts(poses)
            } else {
                if (riding >= 0) {
                    // No room for a cart there, or another vehicle: it
                    // stays.
                    exitVehicle()
                }
                walker.teleport(spot.x, spot.z, spot.yaw)
            }
            lastSteps = walker.state.steps
            resetPrompts()
            slowTimer = 0
        })
    }

    // --- Vehicles ----------------------------------------------------------------------

    function enterVehicle(index: number): boolean {
        const v = vehicles[index]
        if (mode !== 'explore' || riding >= 0 || !v) {
            return false
        }
        const view = views[v.kind]
        riding = index
        pendingExit = false
        walker.halt()
        view.snap(v)
        lastBumps = v.sound.bumps
        lastResets = v.resets
        lastNotice = ''
        exploreHud.setRide(v.kind)
        exploreHud.setChase(view.chase)
        exploreHud.setSpeed(0)
        exploreHud.setAltitude(v.hud.altitude)
        exploreHud.setThrottle(v.hud.throttle)
        walkInput.setFlight(v.kind === 'plane')
        scene?.setRider(index, !view.chase)
        refreshPrompts()
        return true
    }

    /** The rider stands at (x, z): the common end of every exit. */
    function leaveVehicle(v: Vehicle, s: { x: number; z: number }): void {
        riding = -1
        pendingExit = false
        walker.teleport(s.x, s.z, v.pose.heading)
        lastSteps = walker.state.steps
        exploreHud.setRide(null)
        walkInput.setBrake(false)
        walkInput.setFlight(false)
        if (v.kind === 'cart') {
            audio.setCart(false, 0, 0)
            renderer.setCarts(poses)
        } else {
            audio.setVehicle(null, 0, 0, 0)
        }
        scene?.setRider(-1, false)
        scene?.setCameraRoll(0)
        if (mode === 'explore') {
            resetPrompts()
        }
    }

    /** Stop the vehicle and put the player beside it, at once. A seaplane
     *  in the air goes back to its mooring first. */
    function exitVehicle(): void {
        const v = vehicles[riding]
        if (!v) {
            return
        }
        v.halt()
        if (v.exitState() === 'no') {
            v.reset()
        }
        const s = v.exitSpot(world)
        // With no spot the walker goes to the nearest place to stand.
        leaveVehicle(v, s ?? v.pose)
    }

    /** The rider wants to get out: at once when the vehicle is slow, else
     *  the vehicle brakes first. Where it is not possible, a short message
     *  says why. */
    function askExit(): void {
        const v = vehicles[riding]
        if (!v || mode !== 'explore' || screens.current()) {
            return
        }
        const state = v.exitState()
        if (state === 'moving') {
            pendingExit = true
            return
        }
        const s = state === 'ready' ? v.exitSpot(world) : null
        if (!s) {
            pendingExit = false
            exploreHud.notice(v.exitHint || 'There is no room to get out here.')
            return
        }
        v.halt()
        leaveVehicle(v, s)
    }

    function toggleView(): void {
        const v = vehicles[riding]
        if (v) {
            const view = views[v.kind]
            view.chase = !view.chase
            exploreHud.setChase(view.chase)
            scene?.setRider(riding, !view.chase)
        }
    }

    function placeVehicle(
        kind: VehicleKind,
        x: number,
        z: number,
        heading: number,
        index?: number
    ): number {
        let v =
            index !== undefined
                ? vehicles[index]
                : vehicles.find((o) => o.kind === kind)
        if (v && v.kind === kind) {
            v.place(x, z, heading)
        } else {
            v = system.add(kind, x, z, heading)
            if (v.kind === 'cart') {
                poses.push((v as Cart).pose)
            }
            scene?.setVehicles(vehicles)
        }
        renderer.setCarts(poses)
        if (vehicles[riding] === v) {
            views[v.kind].snap(v)
        }
        return vehicles.indexOf(v)
    }

    // --- Prompts: the tee boxes and the vehicles ------------------------------------

    /** The tee box beside the cart at (x, z), with hysteresis, or -1. */
    function teeBesideCart(x: number, z: number): number {
        if (
            cartTee >= 0 &&
            inTeeBox(
                holes[cartTee].teeBox,
                x,
                z,
                CART_TEE_RANGE + CART_TEE_LEAVE
            )
        ) {
            return cartTee
        }
        cartTee = teeBoxAt(holes, x, z, CART_TEE_RANGE)
        return cartTee
    }

    /** One prompt for each tee box: "Play hole", and on the first tee also
     *  "Start 9-hole round". */
    const teePrompts: Prompt[] = holes.map((_, i) => {
        const s = summary(i)
        return {
            id: `tee:${i}`,
            look: 'tee',
            eyebrow: 'Tee box',
            title: `Hole ${s.number} - ${s.name}`,
            subtitle: `Par ${s.par} - ${formatYards(s.lengthM)}`,
            action: 'Play hole',
            priority: PRIORITY.tee,
            distance: 0,
            riding: true,
            run: () => playFromTee(i),
            secondary:
                i === 0
                    ? {
                          label: 'Start 9-hole round',
                          key: 'R',
                          code: 'KeyR',
                          run: roundFromTee,
                      }
                    : undefined,
        }
    })

    /**
     * The tee provider. A driver (a cart or a bike) gets the prompt beside
     * a tee box. A walker gets it in the tee box; at the edge of the box
     * (the leave margin of the tracker) the prompt has a low priority, so a
     * cart there wins.
     */
    interactions.register((ctx) => {
        let tee: number
        let edge = false
        if (ctx.riding === 'cart' || ctx.riding === 'bike') {
            tee = teeBesideCart(ctx.x, ctx.z)
        } else if (ctx.riding) {
            return null
        } else {
            tee = tracker.update(ctx.x, ctx.z)
            edge = tee >= 0 && !inTeeBox(holes[tee].teeBox, ctx.x, ctx.z)
        }
        if (tee < 0) {
            return null
        }
        const p = teePrompts[tee]
        const c = holes[tee].teeBox.center
        p.priority = edge ? PRIORITY.teeEdge : PRIORITY.tee
        p.distance = Math.hypot(ctx.x - c.x, ctx.z - c.z)
        return p
    })

    /** The vehicle provider: the nearest vehicle in its enter range. */
    const vehiclePrompt: Prompt = {
        id: '',
        title: '',
        action: '',
        priority: PRIORITY.vehicle,
        distance: 0,
        run: () => void enterVehicle(nearVehicle),
    }
    interactions.register((ctx) => {
        if (ctx.riding) {
            nearVehicle = -1
            return null
        }
        const held = ctx.isCurrent(vehiclePrompt.id) ? nearVehicle : -1
        const i = system.nearest(ctx.x, ctx.z, held)
        if (i !== nearVehicle) {
            nearVehicle = i
            if (i >= 0) {
                const name = VEHICLE_NAMES[vehicles[i].kind]
                vehiclePrompt.id = `vehicle:${i}`
                vehiclePrompt.title = name.title
                vehiclePrompt.action = name.action
            }
        }
        if (i < 0) {
            return null
        }
        const p = vehicles[i].pose
        vehiclePrompt.distance = Math.hypot(ctx.x - p.x, ctx.z - p.z)
        return vehiclePrompt
    })

    const at = { x: 0, y: 0, z: 0, yaw: 0, riding: null as string | null }

    /** Ask the providers and show the prompt that wins. */
    function refreshPrompts(): void {
        const v = vehicles[riding]
        if (v) {
            at.x = v.pose.x
            at.y = v.pose.y
            at.z = v.pose.z
            at.yaw = v.pose.heading
            at.riding = v.kind
        } else {
            const st = walker.state
            at.x = st.x
            at.y = st.y
            at.z = st.z
            at.yaw = st.yaw
            at.riding = null
        }
        const p = interactions.update(at)
        // In a vehicle E is the exit, so the key of the prompt is Enter.
        const key = v ? 'Enter' : 'E'
        if (interactions.version === shownVersion && key === shownKey) {
            return
        }
        shownVersion = interactions.version
        shownKey = key
        shownTee = p ? teePrompts.indexOf(p) : -1
        exploreHud.showPrompt(
            p
                ? {
                      id: p.id,
                      look: p.look,
                      eyebrow: p.eyebrow,
                      title: p.title,
                      subtitle: p.subtitle,
                      action: p.action,
                      key,
                      secondary: p.secondary
                          ? { label: p.secondary.label, key: p.secondary.key }
                          : undefined,
                  }
                : null
        )
    }

    function hidePrompt(): void {
        interactions.reset()
        shownVersion = interactions.version
        shownTee = -1
        nearVehicle = -1
        exploreHud.showPrompt(null)
    }

    function resetPrompts(): void {
        tracker.reset()
        cartTee = -1
        refreshPrompts()
    }

    /** Run an action of the prompt on show (a key, a click or a tap). */
    function runPrompt(button: 'primary' | 'secondary'): void {
        const p = interactions.current()
        if (mode !== 'explore' || !p || screens.current() || fader.busy()) {
            return
        }
        if (button === 'primary') {
            p.run()
        } else {
            p.secondary?.run()
        }
    }

    /** The cart that goes along with a hole from this tee: the cart of the
     *  driver, else a cart parked beside the tee. */
    function cartForHole(t: number): number {
        const d = drivingCart()
        if (d >= 0) {
            return d
        }
        const c = holes[t].teeBox.center
        return nearestCart(carts, c.x, c.z, CART_FOLLOW_RANGE)
    }

    function playFromTee(t: number): void {
        if (mode === 'explore' && t >= 0 && !screens.current()) {
            golfCart = cartForHole(t)
            void go(() => practiceNow(t))
        }
    }

    function roundFromTee(): void {
        if (mode === 'explore' && shownTee === 0 && !screens.current()) {
            golfCart = cartForHole(0)
            void go(() => roundHole(newCard(), 0))
        }
    }

    // --- Activities ------------------------------------------------------------------------

    /** End the activity at once (no fade). */
    function stopActivity(): void {
        const a = activity
        if (a) {
            activity = null
            activityPaused = false
            a.stop()
        }
    }

    function startActivity(a: Activity): Promise<void> {
        if (mode !== 'explore' || activity || fader.busy()) {
            return Promise.resolve()
        }
        screens.hide()
        return go(() => {
            if (riding >= 0) {
                exitVehicle()
            }
            activity = a
            activityPaused = false
            mode = 'activity'
            exploreHud.setVisible(false)
            hidePrompt()
            a.start()
        })
    }

    function endActivity(): Promise<void> {
        const a = activity
        if (!a) {
            return Promise.resolve()
        }
        const spot = a.exitSpot?.() ?? undefined
        return go(() => {
            stopActivity()
            enterExplore(spot)
        })
    }

    // --- Events --------------------------------------------------------------------------

    const offs: (() => void)[] = []
    offs.push(
        screens.on('explore', () => void go(() => enterExplore())),
        screens.on('playRound', () => void go(() => roundHole(newCard(), 0))),
        screens.on('playDaily', () => void go(dailyNow)),
        screens.on('openHoles', () =>
            screens.showHoles(holes.map((_, i) => summary(i)))
        ),
        screens.on('practice', (i) => void go(() => practiceNow(i))),
        screens.on('back', (from) => {
            if (from === 'map') {
                closeMap()
            } else {
                showTitle()
            }
        }),
        screens.on('resume', () => {
            screens.hide()
            sync()
        }),
        screens.on('openMap', () => openMap('pause')),
        screens.on('toTitle', () => showTitle()),
        screens.on('toIsland', () => {
            const s = golf
            const screen = screens.current()
            if (activity) {
                void endActivity()
                return
            }
            if (!s) {
                void go(() => enterExplore())
                return
            }
            const midRound =
                s.kind === 'round' &&
                (screen === 'pause' || screen === 'holeDone')
            if (midRound) {
                const back = screen
                screens.showConfirm(
                    {
                        title: 'Leave the round?',
                        text: 'Your round is lost. Scores of a round count only after hole 9.',
                        confirm: 'Leave the round',
                        cancel: 'Stay',
                    },
                    () =>
                        void (back === 'holeDone'
                            ? go(() => enterExplore(greenSpot(s.index)))
                            : leaveHole()),
                    () => {
                        if (back === 'holeDone' && lastHoleDone) {
                            screens.showHoleDone(lastHoleDone)
                        } else {
                            openPause()
                        }
                    }
                )
                return
            }
            if (screen === 'pause') {
                void leaveHole()
            } else {
                void go(() => enterExplore(greenSpot(s.index)))
            }
        }),
        screens.on('pickUp', () => {
            const r = controller.round()
            const s = golf
            if (!r || !s || s.kind !== 'practice') {
                return
            }
            controller.stop()
            screens.showPracticeDone({
                hole: summary(s.index),
                strokes: r.stats.strokes,
                holed: false,
                putts: r.stats.putts,
                penalties: r.stats.penalties,
            })
            sync()
        }),
        screens.on('nextHole', () => {
            const s = golf
            if (s?.kind === 'round') {
                const card = s.card
                const next = s.index + 1
                void go(() => roundHole(card, next))
            }
        }),
        screens.on('playAgain', () => {
            const s = golf
            if (!s) {
                return
            }
            if (s.kind === 'practice') {
                void go(() => practiceNow(s.index))
            } else if (s.kind === 'daily') {
                void go(dailyNow)
            } else {
                void go(() => roundHole(newCard(), 0))
            }
        }),
        screens.on('travel', (t) => void travel(t)),
        hud.onMenu(() => openPause()),
        hud.onHintDismiss(() => storage.dismissHint()),
        exploreHud.onMenu(() => openPause()),
        exploreHud.onMap(() => openMap('game')),
        exploreHud.onPrompt(runPrompt),
        exploreHud.onRun(() => walkInput.toggleRun()),
        exploreHud.onHintDismiss(() => storage.dismissWalkHint()),
        exploreHud.onExit(askExit),
        exploreHud.onThrottle((v) => {
            if (walkInput.isEnabled()) {
                vehicles[riding]?.setThrottle?.(v)
            }
        }),
        exploreHud.onView(toggleView),
        exploreHud.onBrake((held) => walkInput.setBrake(held)),
        walkInput.onChange(() => {
            exploreHud.setStick(walkInput.stick)
            exploreHud.setRun(walkInput.runToggle())
            exploreHud.setLocked(walkInput.pointerLocked())
        })
    )

    function onKey(ev: Event): void {
        const e = ev as KeyboardEvent
        if (
            e.defaultPrevented ||
            e.ctrlKey ||
            e.metaKey ||
            e.altKey ||
            isEditable(e.target) ||
            fader.busy()
        ) {
            return
        }
        const screen = screens.current()
        const golfLive = mode === 'golf' && controller.phase() !== 'idle'
        if (e.code === 'Escape') {
            if (screen) {
                return
            }
            if (mode === 'explore') {
                if (walkInput.pointerLocked() || walkInput.justUnlocked()) {
                    return
                }
                e.preventDefault()
                openPause()
            } else if (golfLive || mode === 'activity') {
                e.preventDefault()
                openPause()
            }
            return
        }
        if (e.repeat) {
            return
        }
        if (e.code === 'KeyM') {
            if (screen === 'map') {
                e.preventDefault()
                closeMap()
            } else if (!screen && (mode === 'explore' || golfLive)) {
                e.preventDefault()
                openMap('game')
            }
            return
        }
        if (mode !== 'explore' || screen) {
            return
        }
        const onButton =
            e.target instanceof HTMLElement && e.target.closest('button')
        const enter =
            (e.code === 'Enter' || e.code === 'NumpadEnter') && !onButton
        const p = interactions.current()
        if (e.code === 'KeyE' && riding >= 0) {
            // In a vehicle, E is the exit; Enter is the key of the prompt.
            e.preventDefault()
            askExit()
        } else if (e.code === 'KeyC' && riding >= 0) {
            e.preventDefault()
            toggleView()
        } else if ((e.code === 'KeyE' || enter) && p) {
            e.preventDefault()
            runPrompt('primary')
        } else if (p?.secondary && e.code === p.secondary.code) {
            e.preventDefault()
            runPrompt('secondary')
        }
    }
    keyTarget.addEventListener('keydown', onKey)

    // --- Frame -------------------------------------------------------------------------

    /** The seaplane touched the land: back to the mooring, under a fade. */
    function backToStart(v: Vehicle): void {
        void go(() => {
            v.reset()
            if (vehicles[riding] === v) {
                views[v.kind].snap(v)
                exploreHud.notice('Back at the mooring.')
            }
            slowTimer = 0
        })
    }

    /** One frame in a vehicle. False when the rider got out in this
     *  frame. */
    function stepRide(dt: number): boolean {
        const v = vehicles[riding]
        const view = views[v.kind]
        const live = walkInput.isEnabled()
        walkInput.readVehicle(drive, v.kind, dt)
        if (scripted) {
            drive.throttle = scripted.throttle
            drive.steer = scripted.steer
            drive.brake = scripted.brake
            drive.elevator = scripted.elevator
        }
        if (pendingExit || !live) {
            // The exit, a menu or a fade: the vehicle brakes.
            drive.throttle = 0
            drive.steer = 0
            drive.elevator = 0
            drive.brake = true
        }
        if (live || v.surface !== 'air') {
            // A seaplane in the air waits under a menu or a fade.
            v.step(dt, drive)
        }
        if (v.resets !== lastResets) {
            lastResets = v.resets
            pendingExit = false
            backToStart(v)
        }
        if (pendingExit) {
            const state = v.exitState()
            if (state !== 'moving') {
                askExit()
                if (riding < 0) {
                    return false
                }
            }
        }
        const p = v.pose
        view.update(dt, v, drive.yaw, drive.pitch)
        renderer.setWalkView(view.eye, view.yaw, view.pitch)
        scene?.setCameraRoll(view.roll)
        scene?.setRider(riding, !view.chase)
        exploreHud.setHeading(view.yaw)
        exploreHud.setSpeed(v.hud.speedKmh)
        exploreHud.setAltitude(v.hud.altitude)
        exploreHud.setThrottle(v.hud.throttle)
        const snd = v.sound
        if (v.kind === 'cart') {
            renderer.setCarts(poses)
            audio.setCart(true, snd.drive, snd.rush)
        } else {
            audio.setVehicle(v.kind, snd.drive, snd.rush, snd.extra)
        }
        if (snd.bumps !== lastBumps) {
            lastBumps = snd.bumps
            if (v.kind === 'cart') {
                audio.cartCreak(snd.bumpStrength)
            } else {
                audio.vehicleBump(v.kind, snd.bumpStrength)
            }
        }
        const note = v.notice ?? ''
        if (note !== lastNotice) {
            lastNotice = note
            if (note) {
                exploreHud.notice(note)
            }
        }
        refreshPrompts()
        slowTimer -= dt
        if (slowTimer <= 0) {
            slowTimer = SLOW_UPDATE_S
            exploreHud.setPlace(placeName(island, p.x, p.z))
            audio.setShore(
                shoreLevel(coastDistance(island.coastlines, p.x, p.z))
            )
        }
        return true
    }

    function stepExplore(dt: number): void {
        if (riding >= 0 && stepRide(dt)) {
            return
        }
        walkInput.read(intent, dt)
        walker.step(dt, intent)
        const st = walker.state
        renderer.setWalkView(walker.eye, st.yaw, st.pitch)
        exploreHud.setHeading(st.yaw)
        refreshPrompts()
        if (st.steps !== lastSteps) {
            lastSteps = st.steps
            const k = Math.min(1, st.speed / RUN_SPEED)
            audio.footstep(stepSurface(ground, st.x, st.z, st.y), 0.4 + 0.6 * k)
        }
        slowTimer -= dt
        if (slowTimer <= 0) {
            slowTimer = SLOW_UPDATE_S
            exploreHud.setPlace(placeName(island, st.x, st.z))
            audio.setShore(
                shoreLevel(coastDistance(island.coastlines, st.x, st.z))
            )
        }
    }

    function step(dt: number): void {
        sync()
        if (mode === 'explore') {
            stepExplore(dt)
            return
        }
        if (mode === 'title') {
            titleYaw += TITLE_TURN * dt
            renderer.setWalkView(walker.eye, titleYaw, -0.02)
        } else if (mode === 'activity') {
            const a = activity
            const paused = screens.current() !== null || fader.busy()
            if (a && paused !== activityPaused) {
                activityPaused = paused
                a.setPaused?.(paused)
            }
            if (a && !paused) {
                a.step(dt)
            }
        } else {
            controller.step(dt)
        }
        slowTimer -= dt
        if (slowTimer <= 0) {
            slowTimer = SLOW_UPDATE_S
            const p = listener()
            audio.setShore(
                shoreLevel(coastDistance(island.coastlines, p.x, p.z))
            )
        }
    }

    function setVehicleInput(
        input: {
            throttle: number
            steer: number
            brake?: boolean
            elevator?: number
        } | null
    ): void {
        scripted = input
            ? {
                  throttle: input.throttle,
                  steer: input.steer,
                  brake: input.brake === true,
                  elevator: input.elevator ?? 0,
              }
            : null
    }

    function listener(): Vec3 {
        if (mode === 'golf') {
            return renderer.camera.position
        }
        if (activity) {
            return activity.listener?.() ?? walker.eye
        }
        const v = vehicles[riding]
        return v ? views[v.kind].eye : walker.eye
    }

    return {
        mode: () => mode,
        golf: () => golf,
        walker,
        world,
        carts,
        cartView,
        driving: drivingCart,
        cartPrompt() {
            const v = interactions.current() === vehiclePrompt
            const c = v ? vehicles[nearVehicle] : undefined
            return c && c.kind === 'cart' ? carts.indexOf(c as Cart) : -1
        },
        enterCart: (index) => enterVehicle(vehicles.indexOf(carts[index])),
        exitCart: exitVehicle,
        setCartInput: setVehicleInput,
        vehicles,
        views,
        riding: () => riding,
        vehiclePrompt: () =>
            interactions.current() === vehiclePrompt ? nearVehicle : -1,
        enterVehicle,
        exitVehicle,
        setVehicleInput,
        placeVehicle,
        interactions,
        prompt: () => interactions.current(),
        startActivity,
        endActivity,
        activity: () => activity,
        teeIndex: () => shownTee,
        step,
        listener,
        showTitle,
        explore: () => go(() => enterExplore()),
        startHole: (index) => go(() => practiceNow(index)),
        startRound: () => go(() => roundHole(newCard(), 0)),
        startDaily: () => go(dailyNow),
        travel,
        teleport(x, z, yaw) {
            if (riding >= 0) {
                exitVehicle()
            }
            walker.teleport(x, z, yaw)
            lastSteps = walker.state.steps
            tracker.reset()
            cartTee = -1
            if (mode === 'explore') {
                refreshPrompts()
            }
            slowTimer = 0
        },
        openPause,
        openMap: () => openMap('game'),
        dispose() {
            stopActivity()
            keyTarget.removeEventListener('keydown', onKey)
            for (const off of offs) {
                off()
            }
        },
    }
}
