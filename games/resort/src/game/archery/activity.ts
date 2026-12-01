// The archery activity: the archer at the shooting line of the range, the
// draw, the arrow flight with its camera, the hits, the scores of a round
// (or of free practice) and the result card. It owns the camera (through
// renderer.setWalkView), its input, its HUD and its sounds while it runs.
//
// It fits the activity contract of game/interact.ts: the flow calls
// start(), step(dt) each frame, setPaused() under a menu and stop() at the
// end. The range itself (targets, bosses, stuck arrows) stays in the scene
// all the time, so the walker sees it.
//
// Camera, after a release:
//   flight  for a long target (30 m and more) a calm chase shot behind the
//           arrow (about 1 s); for a near target the archer view stays.
//   zoom    a quick glide to a view of the face from the side, with the
//           ring of the hit lit for a moment (about 1.4 s, skippable).
//   back    a glide back to the archer view.
import type { ArcherySound } from '../../audio/archery'
import { createArcherySound } from '../../audio/archery'
import { createArcheryInput } from '../../input/archery'
import { MIN_RELEASE_DRAW } from '../../input/archery'
import type { ArcheryInput } from '../../input/archery'
import { SEA_LEVEL_AIR_DENSITY } from '../../physics'
import type { ArcheryRender, StuckArrow } from '../../render/archery'
import { createArcheryRender } from '../../render/archery'
import type { Vec2, Vec3 } from '../../shared/hole'
import type { ArcheryRange, Prop } from '../../shared/island'
import { createArcheryHud } from '../../ui/archery'
import type { ArcheryHud, ChipData } from '../../ui/archery'
import { todayUtc } from '../../ui/format'
import type { Activity } from '../interact'
import { type Sway, createSway, swayAmplitude } from './aim'
import {
    type ArrowFlight,
    type ArrowHit,
    type TargetGeom,
    baleBoxes,
    flightAt,
    launchSpeed,
    sightElevation,
    simulateArrow,
    targetGeoms,
} from './flight'
import { type ArcheryRound, ROUND_MAX, createArcheryRound } from './round'
import { type ArrowScore, scoreAt, scoreLabel } from './scoring'
import { type ArcheryStorage, createArcheryStorage } from './storage'

/** Eye height of the archer at the line, in m. */
export const ARCHER_EYE = 1.64
/** The nock at full draw is this far under the eye (the anchor), in m. */
export const ANCHOR_DROP = 0.085
/** The aim can turn this far from the target, in rad. */
const AIM_YAW_RANGE = 0.7
const AIM_PITCH_MIN = -0.3
const AIM_PITCH_MAX = 0.35
/** A target at this distance or more gets the chase shot, in m. */
export const FOLLOW_MIN_DISTANCE = 30
/** Camera times, in s. */
const FOLLOW_BLEND_S = 0.25
const ZOOM_GLIDE_S = 0.45
const ZOOM_HOLD_S = 1.35
const BACK_GLIDE_S = 0.55
const TURN_GLIDE_S = 0.9
/** The view of the face: distance as a part of the face radius, and the
 *  angle to the side, so the stuck arrows show as shafts. */
const ZOOM_DISTANCE = 3.3
const ZOOM_SIDE = 0.55
/** Light to moderate wind for a round, at 10 m, in m/s. */
export const WIND_MIN = 1
export const WIND_MAX = 6

export type ArcheryPhase =
    'idle' | 'menu' | 'aim' | 'flight' | 'zoom' | 'back' | 'result'

export interface ArcheryDeps {
    range: ArcheryRange
    /** Ground height (the island terrain). */
    height(x: number, z: number): number
    /** True where the ground is open water (a pond). Optional. */
    isWater?(x: number, z: number): boolean
    /** The props of the island: its 'bale' props near the range stop
     *  arrows. Optional. */
    props?: readonly Prop[]
    renderer: {
        readonly scene: { add(o: object): unknown }
        setWalkView(eye: Vec3, yaw: number, pitch: number): void
        readonly quality?: string
    }
    /** The element of the HUD (the #ui element). */
    uiRoot: HTMLElement
    canvas: HTMLCanvasElement
    storage?: ArcheryStorage
    sound?: ArcherySound
    /** The game audio, for the wind level and the mute state. */
    audio?: {
        enabled(): boolean
        setWind(speedMs: number): void
    }
    airDensity?: number
    /** Random source for the wind and the sway. Default Math.random. */
    rand?: () => number
    keyTarget?: Window | HTMLElement
    now?: () => number
    /** Escape with no draw opens the archery pause card. Default false:
     *  the flow opens its pause menu on Escape. */
    escapeMenu?: boolean
    /** False when the island has its own bosses at the targets. */
    bosses?: boolean
    /** The player pressed Leave. The flow ends the activity. */
    onLeave(): void
    today?: () => string
}

export interface ArcheryActivity extends Activity {
    readonly id: 'archery'
    readonly range: ArcheryRange
    readonly targets: readonly TargetGeom[]
    readonly render: ArcheryRender
    readonly hud: ArcheryHud
    readonly input: ArcheryInput
    phase(): ArcheryPhase
    round(): ArcheryRound | null
    /** Wind of the round at 10 m, m/s. */
    wind(): Vec2
    /** True while the activity uses Escape itself (a draw to let down,
     *  a flight or zoom to skip, or an archery card): the flow should not
     *  open its pause menu then. */
    handlesEscape(): boolean
    /** Start a round of 9 arrows. */
    startRound(): void
    /** Free practice at a target (index into range.targets). */
    startPractice(target: number): void
    /** Show the start card. */
    showStart(): void
    /** Shoot at once: the draw 0..1, with an aim offset from the centre
     *  of the target in rad (yaw right, pitch up). No sway. For tests and
     *  the debug hook. */
    shoot(
        draw: number,
        yawOffset?: number,
        pitchOffset?: number
    ): ArrowHit | null
    /** Skip the flight and the zoom. */
    skip(): void
    /** Show the bow at a draw (null: the real draw). For screenshots. */
    debugDraw(draw: number | null): void
    /** The last flight, or null. */
    lastFlight(): ArrowFlight | null
    /** Set the round wind (m/s at 10 m). For tests and the debug hook. */
    setWind(w: Vec2): void
    dispose(): void
}

interface View {
    x: number
    y: number
    z: number
    yaw: number
    pitch: number
}

function wrapPi(a: number): number {
    const t = 2 * Math.PI
    return ((((a + Math.PI) % t) + t) % t) - Math.PI
}

function smooth(t: number): number {
    const k = t < 0 ? 0 : t > 1 ? 1 : t
    return k * k * (3 - 2 * k)
}

function lerpView(a: View, b: View, t: number, out: View): View {
    out.x = a.x + (b.x - a.x) * t
    out.y = a.y + (b.y - a.y) * t
    out.z = a.z + (b.z - a.z) * t
    out.yaw = a.yaw + wrapPi(b.yaw - a.yaw) * t
    out.pitch = a.pitch + (b.pitch - a.pitch) * t
    return out
}

function lookFrom(eye: Vec3, at: Vec3, out: View): View {
    out.x = eye.x
    out.y = eye.y
    out.z = eye.z
    out.yaw = Math.atan2(at.z - eye.z, at.x - eye.x)
    out.pitch = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z))
    return out
}

/** A random round wind: light more often than moderate. */
export function roundWind(rand: () => number = Math.random): Vec2 {
    const speed = WIND_MIN + (WIND_MAX - WIND_MIN) * Math.pow(rand(), 1.4)
    const dir = rand() * Math.PI * 2
    return { x: Math.cos(dir) * speed, z: Math.sin(dir) * speed }
}

export function createArcheryActivity(deps: ArcheryDeps): ArcheryActivity {
    const { range, renderer } = deps
    const rand = deps.rand ?? Math.random
    const airDensity = deps.airDensity ?? SEA_LEVEL_AIR_DENSITY
    const storage = deps.storage ?? createArcheryStorage()
    const today = deps.today ?? (() => todayUtc())
    const sound =
        deps.sound ??
        createArcherySound({ enabled: () => deps.audio?.enabled() ?? true })
    const targets = targetGeoms(range)
    const world = {
        height: deps.height,
        isWater: deps.isWater,
        targets,
        boxes: baleBoxes(deps.props ?? [], range.shootingLine, 160),
    }

    const render = createArcheryRender({
        shadows: renderer.quality === 'high',
        bosses: deps.bosses ?? true,
    })
    render.setRange(range, targets, deps.height)
    renderer.scene.add(render.group)

    const hud = createArcheryHud(deps.uiRoot)
    hud.setVisible(false)
    const input = createArcheryInput({
        canvas: deps.canvas,
        pad: hud.pad,
        keyTarget: deps.keyTarget,
        now: deps.now,
        escapeMenu: deps.escapeMenu ?? false,
    })

    const line = range.shootingLine
    const eye: Vec3 = { x: line.x, y: line.y + ARCHER_EYE, z: line.z }
    const origin: Vec3 = { x: eye.x, y: eye.y - ANCHOR_DROP, z: eye.z }
    // The sight setting for each target (as a real archer sets it).
    const sights = targets.map((t) =>
        sightElevation(eye, origin, t, airDensity)
    )

    let running = false
    let paused = false
    let phase: ArcheryPhase = 'idle'
    let round: ArcheryRound | null = null
    let wind: Vec2 = { x: 0, z: 0 }
    let target = 0
    let aimYaw = range.heading
    let aimPitch = 0
    let sway: Sway = createSway(rand)
    let swayT = 0
    let swayAmp = swayAmplitude(false, 0, 0)
    const swayOut = { yaw: 0, pitch: 0 }
    const aimIn = { yaw: 0, pitch: 0 }
    let raise = 0
    let follow = 0
    let loaded = true
    let reloadT = 0
    let wasFull = false
    let lastDraw = 0
    let debugDrawValue: number | null = null
    const stuck: StuckArrow[] = []
    let flight: ArrowFlight | null = null
    let flightT = 0
    let impactDone = false
    /** The end of the last arrow is complete. */
    let endDone = false
    let chasing = false
    let whooshed = false
    let hintShown = false
    let hintOff = false

    // Camera.
    const cam: View = { x: eye.x, y: eye.y, z: eye.z, yaw: aimYaw, pitch: 0 }
    const from: View = { ...cam }
    const live: View = { ...cam }
    let glideT = 1
    let glideDur = 1
    let phaseT = 0
    const pos = { x: 0, y: 0, z: 0 }
    const vel = { x: 0, y: 0, z: 0 }
    const listenerPos = { x: eye.x, y: eye.y, z: eye.z }

    function targetDir(i: number): { yaw: number; pitch: number } {
        const c = targets[i]?.centre ?? {
            x: eye.x + Math.cos(range.heading) * 30,
            y: eye.y,
            z: eye.z + Math.sin(range.heading) * 30,
        }
        return {
            yaw: Math.atan2(c.z - eye.z, c.x - eye.x),
            pitch: Math.atan2(
                c.y - eye.y,
                Math.hypot(c.x - eye.x, c.z - eye.z)
            ),
        }
    }

    function startGlide(seconds: number): void {
        from.x = cam.x
        from.y = cam.y
        from.z = cam.z
        from.yaw = cam.yaw
        from.pitch = cam.pitch
        glideT = 0
        glideDur = Math.max(0.01, seconds)
    }

    function setTarget(i: number, glide: boolean): void {
        target = i
        const d = targetDir(i)
        aimYaw = d.yaw
        aimPitch = d.pitch
        if (glide) {
            startGlide(TURN_GLIDE_S)
        }
    }

    // --- HUD -------------------------------------------------------------

    function chips(shown: number): ChipData[] {
        if (!round) {
            return []
        }
        const out: ChipData[] = []
        const r = round
        if (r.mode.kind === 'round') {
            for (let i = 0; i < 9; i++) {
                const a = r.arrows[i]
                out.push({
                    label: a ? scoreLabel(a) : '',
                    score: a ? a.score : 0,
                    gap: i > 0 && i % r.perEnd === 0,
                    next: i === r.arrows.length && !r.done(),
                })
            }
        } else {
            const end = r.endArrows(shown)
            for (let i = 0; i < r.perEnd; i++) {
                const a = end[i]
                out.push({
                    label: a ? scoreLabel(a) : '',
                    score: a ? a.score : 0,
                    next: i === end.length,
                })
            }
        }
        return out
    }

    function updateHud(): void {
        if (!round) {
            return
        }
        const r = round
        const practice = r.mode.kind === 'practice'
        // After the last arrow of an end (until the next end starts), show
        // the end that just ended.
        const shown = endDone ? r.end() - 1 : r.end()
        const inEnd = endDone ? r.perEnd - 1 : r.arrowInEnd()
        hud.setInfo({
            mode: practice ? 'practice' : 'round',
            end: shown + 1,
            ends: r.ends.length,
            arrow: Math.min(inEnd + 1, r.perEnd),
            perEnd: r.perEnd,
            distance: targets[target]?.distance ?? 0,
        })
        if (practice) {
            hud.setScores(chips(shown), r.endTotal(shown), null)
        } else {
            hud.setScores(chips(shown), r.total(), ROUND_MAX)
        }
        const speed = Math.hypot(wind.x, wind.z)
        hud.setWind(speed, wrapPi(Math.atan2(wind.z, wind.x) - aimYaw))
    }

    function newWind(): void {
        wind = roundWind(rand)
        deps.audio?.setWind(Math.hypot(wind.x, wind.z))
    }

    // --- Phases ------------------------------------------------------------

    function toAim(): void {
        phase = 'aim'
        phaseT = 0
        hud.setPhase('aim')
        input.setSkippable(false)
        input.setEnabled(running && !paused && !hud.cardOpen())
        reloadT = 0.35
        sway = createSway(rand)
        swayT = 0
        updateHud()
        if (!hintShown && !hintOff) {
            hintShown = true
            hud.showHint(true)
        }
    }

    function begin(mode: 'round' | 'practice', practiceTarget = 0): void {
        hud.hideCard()
        round = createArcheryRound(
            range,
            mode === 'round'
                ? { kind: 'round' }
                : { kind: 'practice', target: practiceTarget }
        )
        newWind()
        // The arrows of the last session are pulled.
        stuck.length = 0
        render.setArrows(stuck)
        render.setFlying(null)
        flight = null
        setTarget(round.target(), true)
        toAim()
    }

    function showStart(): void {
        phase = 'menu'
        input.setEnabled(false)
        input.setSkippable(false)
        hud.setPhase('aim')
        const best = storage.best()
        const order = targets
            .map((t, i) => ({ t, i }))
            .sort((a, b) => a.t.distance - b.t.distance)
        hud.showStart({
            best: best ? { total: best.total, xs: best.xs } : null,
            practice: order.map(({ t, i }) => ({
                label: `${Math.round(t.distance)} m`,
                onClick: () => begin('practice', i),
            })),
            onRound: () => begin('round'),
            onLeave: () => deps.onLeave(),
        })
    }

    function showPause(): void {
        if (!running || phase === 'menu' || phase === 'result') {
            return
        }
        input.setEnabled(false)
        const practice = round?.mode.kind === 'practice'
        hud.showPause(practice ? 'Archery practice' : 'Archery round', [
            {
                label: 'Resume',
                kind: 'primary',
                onClick: () => {
                    hud.hideCard()
                    if (phase === 'aim') {
                        input.setEnabled(running && !paused)
                    }
                },
            },
            {
                label: practice ? 'Shoot a round' : 'Restart the round',
                onClick: () => begin('round'),
            },
            { label: 'Change the mode', onClick: () => showStart() },
            { label: 'Leave the range', onClick: () => deps.onLeave() },
        ])
    }

    function showResult(): void {
        const r = round
        if (!r) {
            return
        }
        phase = 'result'
        input.setEnabled(false)
        input.setSkippable(false)
        hud.setPhase('aim')
        const result = {
            total: r.total(),
            xs: r.xs(),
            arrows: r.arrows.map((a) => a.score),
            date: today(),
        }
        const before = storage.best()
        const newBest = storage.saveBest(result)
        const best = newBest ? result : before
        hud.showResult({
            total: result.total,
            max: ROUND_MAX,
            xs: result.xs,
            tens: r.tens(),
            arrows: r.arrows.map((a) => ({
                u: a.faceRadius > 0 ? a.u / a.faceRadius : 0,
                v: a.faceRadius > 0 ? a.v / a.faceRadius : 0,
                score: a.score,
                x: a.x,
            })),
            ends: r.ends.map((t, e) => ({
                distance: Math.round(targets[t]?.distance ?? 0),
                labels: r.endArrows(e).map(scoreLabel),
                total: r.endTotal(e),
            })),
            best: best ? { total: best.total, xs: best.xs } : null,
            newBest,
            onAgain: () => begin('round'),
            onPractice: () => showStart(),
            onLeave: () => deps.onLeave(),
        })
    }

    // --- Shooting -----------------------------------------------------------

    function release(
        draw: number,
        yaw: number,
        pitch: number
    ): ArrowHit | null {
        if (!round || phase !== 'aim' || round.done()) {
            return null
        }
        if (draw < MIN_RELEASE_DRAW) {
            sound.letDown()
            return null
        }
        hud.showHint(false)
        const sight = sights[target] ?? 0
        flight = simulateArrow(
            { origin, yaw, pitch: pitch + sight, speed: launchSpeed(draw) },
            { wind, airDensity },
            world
        )
        flightT = 0
        impactDone = false
        whooshed = false
        chasing = false
        endDone = false
        loaded = false
        follow = 1
        sound.release(draw)
        phase = 'flight'
        phaseT = 0
        input.setEnabled(false)
        input.setSkippable(true)
        hud.setPhase('flight')
        hud.setDraw(0, false)
        return flight.hit
    }

    function followsShot(f: ArrowFlight): boolean {
        const t = targets[target]
        return !!t && t.distance >= FOLLOW_MIN_DISTANCE && f.duration > 0.45
    }

    function impact(): void {
        if (!flight || impactDone || !round) {
            return
        }
        impactDone = true
        const hit = flight.hit
        render.setFlying(null)
        if (
            hit.kind === 'face' ||
            hit.kind === 'bale' ||
            hit.kind === 'ground'
        ) {
            stuck.push({ tip: hit.tip, dir: hit.dir })
            render.setArrows(stuck)
        }
        let s: { score: ArrowScore; x: boolean } = { score: 0, x: false }
        let faceRadius = 0
        if (hit.kind === 'face') {
            faceRadius = targets[hit.target].radius
            s = scoreAt(hit.u, hit.v, faceRadius)
        } else if (hit.target >= 0) {
            faceRadius = targets[hit.target].radius
        }
        // A hit on another target than the one of the end is a miss.
        if (hit.kind === 'face' && hit.target !== target) {
            s = { score: 0, x: false }
        }
        const rec = round.record({
            score: s.score,
            x: s.x,
            kind: hit.kind,
            u: hit.kind === 'face' || hit.kind === 'bale' ? hit.u : 0,
            v: hit.kind === 'face' || hit.kind === 'bale' ? hit.v : 0,
            faceRadius: faceRadius || (targets[target]?.radius ?? 1),
        })
        endDone = rec.endDone
        if (hit.kind !== 'none') {
            sound.impact(
                hit.kind,
                hit.speed,
                Math.hypot(
                    hit.point.x - cam.x,
                    hit.point.y - cam.y,
                    hit.point.z - cam.z
                )
            )
        }
        if (s.score > 0 && hit.kind === 'face') {
            render.highlight(hit.target, s.score)
        }
        if (s.score === 10) {
            sound.applause()
        }
        const label =
            s.score === 0
                ? hit.kind === 'bale'
                    ? 'Miss - in the straw'
                    : 'Miss'
                : s.x
                  ? 'X - 10'
                  : String(s.score)
        hud.toast(label, s.score >= 9 ? 'accent' : 'neutral', 1600)
        updateHud()
    }

    /** After the zoom (or a skip): the next arrow, the next end or the
     *  result. */
    function afterShot(): void {
        const r = round
        if (!r) {
            return
        }
        flight = null
        if (r.done()) {
            showResult()
            return
        }
        if (endDone) {
            endDone = false
            const e = r.end() - 1
            const total = r.endTotal(e)
            hud.toast(
                r.mode.kind === 'round'
                    ? `End ${e + 1}: ${total}`
                    : `End total: ${total}`,
                'neutral',
                2200
            )
            // The arrows are pulled for the next end.
            stuck.length = 0
            render.setArrows(stuck)
            setTarget(r.target(), true)
        }
        toAim()
    }

    function skip(): void {
        if (phase !== 'flight' && phase !== 'zoom' && phase !== 'back') {
            return
        }
        if (phase === 'flight') {
            impact()
        }
        cam.x = eye.x
        cam.y = eye.y
        cam.z = eye.z
        cam.yaw = aimYaw
        cam.pitch = aimPitch
        glideT = 1
        afterShot()
    }

    // --- Camera shots ---------------------------------------------------------

    function archerView(out: View): View {
        sway.at(swayT, swayAmp, swayOut)
        out.x = eye.x
        out.y = eye.y
        out.z = eye.z
        out.yaw = aimYaw + swayOut.yaw
        out.pitch = aimPitch + swayOut.pitch
        return out
    }

    const tmpEye = { x: 0, y: 0, z: 0 }
    const tmpAt = { x: 0, y: 0, z: 0 }

    function chaseView(out: View): View {
        if (!flight) {
            return archerView(out)
        }
        flightAt(flight, flightT, pos, vel)
        const sp = Math.hypot(vel.x, vel.y, vel.z) || 1
        const dx = vel.x / sp
        const dy = vel.y / sp
        const dz = vel.z / sp
        const h = Math.hypot(dx, dz) || 1
        // Behind, a little above and to the right of the arrow.
        tmpEye.x = pos.x - (dx / h) * 1.5 - (dz / h) * 0.14
        tmpEye.y = pos.y - dy * 1.5 + 0.18
        tmpEye.z = pos.z - (dz / h) * 1.5 + (dx / h) * 0.14
        tmpAt.x = pos.x + dx * 5
        tmpAt.y = pos.y + dy * 5
        tmpAt.z = pos.z + dz * 5
        return lookFrom(tmpEye, tmpAt, out)
    }

    function zoomView(i: number, out: View): View {
        const t = targets[i]
        if (!t) {
            return archerView(out)
        }
        const d = Math.max(1.6, t.radius * ZOOM_DISTANCE)
        const c = t.centre
        const cs = Math.cos(ZOOM_SIDE)
        const sn = Math.sin(ZOOM_SIDE)
        tmpEye.x = c.x + t.nx * d * cs + t.rx * d * sn
        tmpEye.y = c.y + 0.22
        tmpEye.z = c.z + t.nz * d * cs + t.rz * d * sn
        return lookFrom(tmpEye, c, out)
    }

    function setCamera(dt: number): void {
        let target: View
        switch (phase) {
            case 'flight':
                target = chasing ? chaseView(live) : archerView(live)
                break
            case 'zoom':
                target = zoomView(
                    flight?.hit.target ?? round?.target() ?? 0,
                    live
                )
                break
            default:
                target = archerView(live)
        }
        if (glideT < 1) {
            glideT = Math.min(1, glideT + dt / glideDur)
            lerpView(from, target, smooth(glideT), cam)
        } else {
            cam.x = target.x
            cam.y = target.y
            cam.z = target.z
            cam.yaw = target.yaw
            cam.pitch = target.pitch
        }
        renderer.setWalkView(cam, cam.yaw, cam.pitch)
        render.setView(cam, cam.yaw, cam.pitch)
        listenerPos.x = cam.x
        listenerPos.y = cam.y
        listenerPos.z = cam.z
    }

    // --- Input -------------------------------------------------------------

    input.on('drawStart', () => {
        wasFull = false
        lastDraw = 0
    })
    input.on('release', (draw) => {
        if (phase !== 'aim') {
            return
        }
        // The arrow leaves along the view, sway included.
        archerView(live)
        if (draw < MIN_RELEASE_DRAW) {
            sound.letDown()
            hud.toast('Let down', 'neutral', 1000)
            return
        }
        release(draw, live.yaw, live.pitch)
    })
    input.on('cancel', () => {
        sound.letDown()
        hud.toast('Let down', 'neutral', 1000)
    })
    input.on('skip', () => skip())
    input.on('menu', () => showPause())
    hud.onSkip(() => skip())
    hud.onMenu(() => showPause())
    hud.onHintDismiss(() => {
        hintOff = true
    })

    // --- The activity ----------------------------------------------------------

    const activity: ArcheryActivity = {
        id: 'archery',
        range,
        targets,
        render,
        hud,
        input,
        phase: () => phase,
        round: () => round,
        wind: () => wind,
        handlesEscape: () =>
            running &&
            (input.drawing() ||
                phase === 'flight' ||
                phase === 'zoom' ||
                phase === 'back' ||
                hud.cardOpen()),
        start() {
            running = true
            paused = false
            hud.setVisible(true)
            setTarget(targets.length ? 0 : -1, false)
            cam.x = eye.x
            cam.y = eye.y
            cam.z = eye.z
            cam.yaw = aimYaw
            cam.pitch = aimPitch
            glideT = 1
            raise = 0
            loaded = true
            follow = 0
            render.setBow({
                visible: true,
                draw: 0,
                raise: 0,
                loaded: true,
                follow: 0,
            })
            setCamera(0)
            showStart()
        },
        step(dt) {
            if (!running) {
                return
            }
            const d = Math.min(Math.max(dt, 0), 0.1)
            phaseT += d
            swayT += d
            input.update(d)
            // Aim.
            input.readAim(aimIn)
            if (phase === 'aim') {
                const base = targetDir(target)
                aimYaw =
                    base.yaw +
                    Math.max(
                        -AIM_YAW_RANGE,
                        Math.min(
                            AIM_YAW_RANGE,
                            wrapPi(aimYaw + aimIn.yaw - base.yaw)
                        )
                    )
                aimPitch = Math.max(
                    AIM_PITCH_MIN,
                    Math.min(AIM_PITCH_MAX, aimPitch + aimIn.pitch)
                )
            }
            // Draw, sway and the bow.
            const drawing = input.drawing() && phase === 'aim'
            let draw = drawing ? input.draw() : 0
            if (debugDrawValue !== null) {
                draw = debugDrawValue
            }
            const full = drawing ? input.fullHold() : 0
            const wantAmp = swayAmplitude(
                drawing || debugDrawValue !== null,
                draw,
                full
            )
            swayAmp += (wantAmp - swayAmp) * Math.min(1, d * 3)
            if (drawing) {
                sound.drawing(draw, (draw - lastDraw) / Math.max(d, 1e-3))
                if (draw >= 1 && !wasFull) {
                    wasFull = true
                    sound.fullDraw()
                }
            }
            lastDraw = draw
            if (phase === 'aim') {
                hud.setDraw(draw, drawing)
                if (reloadT > 0) {
                    reloadT -= d
                    if (reloadT <= 0) {
                        loaded = true
                    }
                }
            }
            const wantRaise =
                drawing || debugDrawValue !== null
                    ? 1
                    : phase === 'aim'
                      ? 0.3
                      : phase === 'flight' && phaseT < 0.6
                        ? 1
                        : 0
            raise +=
                (wantRaise - raise) *
                Math.min(1, d * (wantRaise > raise ? 7 : 3))
            follow = Math.max(0, follow - d * 1.6)
            render.setBow({
                visible: phase !== 'zoom' && !(phase === 'flight' && chasing),
                draw,
                raise,
                loaded,
                follow,
            })

            // The flight.
            if (phase === 'flight' && flight) {
                flightT += d
                if (flightT < flight.duration) {
                    flightAt(flight, flightT, pos, vel)
                    render.setFlying(pos, vel)
                    if (followsShot(flight) && !whooshed && flightT > 0.3) {
                        whooshed = true
                        sound.whoosh(0.6)
                    }
                    if (!chasing && followsShot(flight) && flightT > 0.08) {
                        chasing = true
                        startGlide(FOLLOW_BLEND_S)
                    }
                } else {
                    impact()
                    const hit = flight.hit
                    if (hit.kind === 'face' || hit.kind === 'bale') {
                        phase = 'zoom'
                        phaseT = 0
                        startGlide(ZOOM_GLIDE_S)
                    } else {
                        // Into the ground or the water: stay, then go on.
                        phase = 'back'
                        phaseT = 0
                        startGlide(BACK_GLIDE_S)
                    }
                }
            } else if (
                phase === 'zoom' &&
                phaseT >= ZOOM_GLIDE_S + ZOOM_HOLD_S
            ) {
                phase = 'back'
                phaseT = 0
                startGlide(BACK_GLIDE_S)
            } else if (phase === 'back' && phaseT >= BACK_GLIDE_S + 0.25) {
                afterShot()
            }
            setCamera(d)
            render.update(d)
        },
        stop() {
            running = false
            paused = false
            input.setEnabled(false)
            input.setSkippable(false)
            input.unlock()
            hud.hideCard()
            hud.showHint(false)
            hud.setVisible(false)
            render.setBow({
                visible: false,
                draw: 0,
                raise: 0,
                loaded: true,
                follow: 0,
            })
            render.setFlying(null)
            if (phase === 'flight') {
                impact()
            }
            flight = null
            phase = 'idle'
            // An unfinished round is lost; its arrows stay in the targets.
            round = null
        },
        setPaused(p) {
            paused = p
            if (p) {
                input.setEnabled(false)
            } else if (phase === 'aim' && !hud.cardOpen()) {
                input.setEnabled(running)
            }
        },
        exitSpot() {
            // Behind the line, facing the targets.
            const back = 2.5
            return {
                x: line.x - Math.cos(range.heading) * back,
                z: line.z - Math.sin(range.heading) * back,
                yaw: range.heading,
            }
        },
        listener: () => listenerPos,
        startRound: () => begin('round'),
        startPractice: (t) => begin('practice', t),
        showStart,
        shoot(draw, yawOffset = 0, pitchOffset = 0) {
            if (phase !== 'aim') {
                return null
            }
            const base = targetDir(target)
            aimYaw = base.yaw + yawOffset
            aimPitch = base.pitch + pitchOffset
            return release(draw, aimYaw, aimPitch)
        },
        skip,
        debugDraw(v) {
            debugDrawValue = v
        },
        lastFlight: () => flight,
        setWind(w) {
            wind = { x: w.x, z: w.z }
            updateHud()
        },
        dispose() {
            activity.stop()
            input.dispose()
            hud.dispose()
            render.dispose()
        },
    }
    return activity
}
