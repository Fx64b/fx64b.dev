// The game flow: the title, the walk on the island, the golf modes (a
// 9-hole round, practice on one hole, the daily challenge), the menus, the
// map and fast travel. It owns the walker and connects the walk input, the
// renderer modes, the HUDs, the screens, the storage and the audio.
//
//   title -> explore <-> golf (practice | round | daily)
//            pause, map, confirm and result cards show over a mode.
//
// Golf carts: the walker gets into a cart near it (E or the prompt), drives
// it (game/cart.ts) and gets out beside it. A cart keeps its place for the
// session. A hole that starts from a cart (or with a cart beside the tee)
// takes that cart along: after the hole it stands beside the player. Fast
// travel takes the cart along when the player sits in it.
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
    type TeePrompt,
    dailyNumber,
    formatToPar,
    todayUtc,
} from '../ui'
import {
    type Scorecard,
    cardComplete,
    cardTotals,
    createCard,
    recordHole,
} from './card'
import {
    CART_ENTER_RANGE,
    CART_EXIT_SPEED,
    CART_LEAVE_RANGE,
    CART_TOP_SPEED,
    type Cart,
    type CartView,
    type DriveIntent,
    createCartView,
    createCartWorld,
    createCarts,
    exitSpot,
    nearestCart,
    parkNear,
    tyreGrit,
    withCarts,
} from './cart'
import type { RoundController } from './controller'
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

export type FlowMode = 'title' | 'explore' | 'golf'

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
    const carts = createCarts(
        island,
        createCartWorld(island, ground, staticWorld.obstacles)
    )
    // The walker does not go through a cart.
    const world: WalkWorld = {
        ...staticWorld,
        obstacles: withCarts(staticWorld.obstacles, carts),
    }
    const poses = carts.map((c) => c.pose)
    const cartView = createCartView(ground)
    // On a phone the seated view is mostly canopy and steering wheel, so
    // touch devices start in the chase view (the View button switches).
    cartView.chase = deps.touch === true
    const drive: DriveIntent = {
        throttle: 0,
        steer: 0,
        brake: false,
        yaw: 0,
        pitch: 0,
    }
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
    let shownTee = -1
    /** The tee prompt was made for a driver (its key is Enter). */
    let shownTeeDriving = false
    /** The cart that the player drives, or -1. */
    let driving = -1
    /** The cart of the cart prompt, or -1. */
    let nearCart = -1
    /** The tee box beside the cart of the driver, or -1. */
    let cartTee = -1
    /** The driver asked to get out: the cart brakes, then the exit. */
    let pendingExit = false
    /** The cart that goes along with the hole in play, or -1. */
    let golfCart = -1
    let scripted: { throttle: number; steer: number; brake: boolean } | null =
        null
    let lastBumps = 0
    let lastSteps = 0
    let slowTimer = 0
    let titleYaw = 0
    /** The last card between holes, to show again after "Stay". */
    let lastHoleDone: HoleDoneData | null = null

    exploreHud.setTouch(deps.touch === true)
    renderer.setCarts(poses)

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

    function teePrompt(index: number): TeePrompt {
        const s = summary(index)
        return { ...s, round: index === 0 }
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
        if (driving >= 0) {
            exitCart()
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
        if (driving >= 0) {
            exitCart()
        }
        golf = session
        mode = 'golf'
        screens.hide()
        exploreHud.setVisible(false)
        exploreHud.showTee(null)
        exploreHud.showCart(false)
        shownTee = -1
        nearCart = -1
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
        } else if (driving >= 0) {
            const p = carts[driving].pose
            map.setPlayer({ x: p.x, z: p.z, yaw: p.heading })
        } else {
            map.setPlayer({ x: st.x, z: st.z, yaw: st.yaw })
        }
        map.setCarts(poses.filter((_, i) => i !== driving))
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
            const c = carts[driving]
            if (c && parkNear(c, spot.x, spot.z, spot.yaw)) {
                // The player sits in the cart: the cart comes along.
                c.halt()
                cartView.snap(c)
                renderer.setCarts(poses)
            } else {
                if (c) {
                    // No room for a cart there: the cart stays.
                    exitCart()
                }
                walker.teleport(spot.x, spot.z, spot.yaw)
            }
            lastSteps = walker.state.steps
            resetPrompts()
            slowTimer = 0
        })
    }

    // --- Golf carts ------------------------------------------------------------------

    function enterCart(index: number): boolean {
        const c = carts[index]
        if (mode !== 'explore' || driving >= 0 || !c) {
            return false
        }
        driving = index
        pendingExit = false
        walker.halt()
        cartView.snap(c)
        lastBumps = c.bumps
        exploreHud.setDriving(true)
        exploreHud.setChase(cartView.chase)
        exploreHud.setSpeed(0)
        refreshPrompts()
        return true
    }

    /** Stop the cart and put the player beside the driver seat. */
    function exitCart(): void {
        const c = carts[driving]
        if (!c) {
            return
        }
        c.halt()
        const s = exitSpot(c, world, ground)
        driving = -1
        pendingExit = false
        walker.teleport(s.x, s.z, c.pose.heading)
        lastSteps = walker.state.steps
        exploreHud.setDriving(false)
        walkInput.setBrake(false)
        audio.setCart(false, 0, 0)
        renderer.setCarts(poses)
        if (mode === 'explore') {
            resetPrompts()
        }
    }

    /** The driver wants to get out: at once when the cart is slow, else
     *  the cart brakes first. */
    function askExit(): void {
        const c = carts[driving]
        if (!c || mode !== 'explore' || screens.current()) {
            return
        }
        if (Math.abs(c.speed) <= CART_EXIT_SPEED) {
            exitCart()
        } else {
            pendingExit = true
        }
    }

    function toggleView(): void {
        if (driving >= 0) {
            cartView.chase = !cartView.chase
            exploreHud.setChase(cartView.chase)
        }
    }

    // --- Tee prompt and cart prompt ------------------------------------------------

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

    /**
     * Which prompt shows. A driver gets the tee prompt beside a tee box. A
     * walker in a tee box gets the tee prompt; a walker near a cart and not
     * in a tee box gets the cart prompt (the cart is nearer than the tee).
     */
    function refreshPrompts(): void {
        let tee: number
        let cart = -1
        if (driving >= 0) {
            const p = carts[driving].pose
            tee = teeBesideCart(p.x, p.z)
        } else {
            const st = walker.state
            tee = tracker.update(st.x, st.z)
            cart = nearestCart(
                carts,
                st.x,
                st.z,
                nearCart >= 0 ? CART_LEAVE_RANGE : CART_ENTER_RANGE
            )
            if (cart >= 0) {
                if (tee >= 0 && inTeeBox(holes[tee].teeBox, st.x, st.z)) {
                    cart = -1
                } else {
                    tee = -1
                }
            }
        }
        const inCart = driving >= 0
        if (tee !== shownTee || (tee >= 0 && inCart !== shownTeeDriving)) {
            shownTee = tee
            shownTeeDriving = inCart
            exploreHud.showTee(
                tee >= 0
                    ? { ...teePrompt(tee), key: inCart ? 'Enter' : 'E' }
                    : null
            )
        }
        if (cart !== nearCart) {
            nearCart = cart
            exploreHud.showCart(cart >= 0)
        }
    }

    function resetPrompts(): void {
        tracker.reset()
        cartTee = -1
        refreshPrompts()
    }

    /** The cart that goes along with a hole from this tee: the cart of the
     *  driver, else a cart parked beside the tee. */
    function cartForHole(t: number): number {
        if (driving >= 0) {
            return driving
        }
        const c = holes[t].teeBox.center
        return nearestCart(carts, c.x, c.z, CART_FOLLOW_RANGE)
    }

    function playFromTee(): void {
        const t = shownTee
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
        exploreHud.onPlay(playFromTee),
        exploreHud.onStartRound(roundFromTee),
        exploreHud.onRun(() => walkInput.toggleRun()),
        exploreHud.onHintDismiss(() => storage.dismissWalkHint()),
        exploreHud.onDrive(() => {
            if (!screens.current()) {
                enterCart(nearCart)
            }
        }),
        exploreHud.onExit(askExit),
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
            } else if (golfLive) {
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
        if (e.code === 'KeyE' && driving >= 0) {
            // In a cart, E is the exit; Enter plays the hole.
            e.preventDefault()
            askExit()
        } else if (e.code === 'KeyE' && nearCart >= 0) {
            e.preventDefault()
            enterCart(nearCart)
        } else if (e.code === 'KeyC' && driving >= 0) {
            e.preventDefault()
            toggleView()
        } else if ((e.code === 'KeyE' || enter) && shownTee >= 0) {
            e.preventDefault()
            playFromTee()
        } else if (e.code === 'KeyR' && shownTee === 0) {
            e.preventDefault()
            roundFromTee()
        }
    }
    keyTarget.addEventListener('keydown', onKey)

    // --- Frame -------------------------------------------------------------------------

    /** One frame in a cart. False when the driver got out in this frame. */
    function stepDrive(dt: number): boolean {
        const c = carts[driving]
        walkInput.readDrive(drive)
        if (scripted) {
            drive.throttle = scripted.throttle
            drive.steer = scripted.steer
            drive.brake = scripted.brake
        }
        if (pendingExit || !walkInput.isEnabled()) {
            // The exit, a menu or a fade: the cart brakes.
            drive.throttle = 0
            drive.steer = 0
            drive.brake = true
        }
        c.step(dt, drive)
        if (pendingExit && Math.abs(c.speed) <= CART_EXIT_SPEED) {
            exitCart()
            return false
        }
        const p = c.pose
        cartView.update(dt, c, drive.yaw, drive.pitch)
        renderer.setWalkView(cartView.eye, cartView.yaw, cartView.pitch)
        renderer.setCarts(poses)
        exploreHud.setHeading(cartView.yaw)
        const v = c.groundSpeed
        exploreHud.setSpeed(v * 3.6)
        audio.setCart(true, v / CART_TOP_SPEED, tyreGrit(c.surface))
        if (c.bumps !== lastBumps) {
            lastBumps = c.bumps
            audio.cartCreak(c.bumpStrength)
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
        if (driving >= 0 && stepDrive(dt)) {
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

    function listener(): Vec3 {
        if (mode === 'golf') {
            return renderer.camera.position
        }
        return driving >= 0 ? cartView.eye : walker.eye
    }

    return {
        mode: () => mode,
        golf: () => golf,
        walker,
        world,
        carts,
        cartView,
        driving: () => driving,
        cartPrompt: () => nearCart,
        enterCart,
        exitCart,
        setCartInput(input) {
            scripted = input
                ? {
                      throttle: input.throttle,
                      steer: input.steer,
                      brake: input.brake === true,
                  }
                : null
        },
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
            if (driving >= 0) {
                exitCart()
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
            keyTarget.removeEventListener('keydown', onKey)
            for (const off of offs) {
                off()
            }
        },
    }
}
