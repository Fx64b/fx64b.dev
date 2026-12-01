/*
 * Dev page for the renderer (dev-render.html). Not part of the game build.
 *
 * It shows the island. Walk with W A S D, turn with the arrow keys or by
 * dragging, F toggles a fast flying mode (R and V go up and down).
 * 1 to 9 play that hole (golf views: T tee, Y fairway, U approach, I green,
 * O overview, P flight), 0 goes back to walking. Q changes the quality.
 *
 * Parameters: ?quality=low, ?hole=test (the test hole alone, without the
 * island), ?seed=... (a generated hole alone), ?species=1 (give every tree
 * without a variant a species from its place, to see all species).
 */
import { generateHole } from '../../course'
import { generateIsland } from '../../island'
import type { HoleData, Vec3 } from '../../shared/hole'
import type { IslandData } from '../../shared/island'
import { EYE_HEIGHT } from '../cameraRig'
import { type Quality, type Renderer, createRenderer } from '../index'
import { createTestHole } from './testHole'

type GolfView = 'tee' | 'fairway' | 'approach' | 'green' | 'overview' | 'flight'

const params = new URLSearchParams(location.search)
const seed = params.get('seed')
const alone = params.get('hole') === 'test' || seed !== null
const island: IslandData | null = alone ? null : generateIsland()
if (island && params.get('species')) {
    for (const t of island.trees) {
        if (t.variant === undefined) {
            const v = Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453
            t.variant = v - Math.floor(v)
        }
    }
}
let quality: Quality = params.get('quality') === 'low' ? 'low' : 'high'
let canvas = document.getElementById('view') as HTMLCanvasElement
let renderer: Renderer = createRenderer(canvas, { quality })
const hud = document.getElementById('hud')!

let hole: HoleData | null = alone
    ? seed
        ? generateHole(seed)
        : createTestHole()
    : null
let golfView: GolfView = 'tee'
let exploring = !alone
let flightT = 0
let paused = false
let dirty = true
let buildMs = 0
let holeMs = 0

// The walker.
const walker = {
    x: island ? island.spawn.position.x : 0,
    z: island ? island.spawn.position.z : 0,
    lift: 0,
    yaw: island ? island.spawn.heading : 0,
    pitch: 0,
    fly: false,
}
const keys = new Set<string>()

const spot = (x: number, z: number): Vec3 => ({
    x,
    y: renderer.groundHeight(x, z),
    z,
})

function linePoints(h: HoleData) {
    return [h.tee, ...h.centerline, h.pin].filter(
        (p, i, all) =>
            i === 0 || Math.hypot(p.x - all[i - 1].x, p.z - all[i - 1].z) > 0.5
    )
}
function lineLength(h: HoleData): number {
    const pts = linePoints(h)
    let sum = 0
    for (let i = 1; i < pts.length; i++) {
        sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
    }
    return sum
}
function along(h: HoleData, dist: number): Vec3 {
    const pts = linePoints(h)
    let left = Math.min(Math.max(dist, 0), lineLength(h))
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const seg = Math.hypot(b.x - a.x, b.z - a.z)
        if (left <= seg || i === pts.length - 1) {
            const t = Math.min(1, left / seg)
            return spot(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)
        }
        left -= seg
    }
    return { ...h.pin }
}
const aimAt = (from: Vec3, to: Vec3) => Math.atan2(to.z - from.z, to.x - from.x)

function flightState(h: HoleData, t: number): { pos: Vec3; vel: Vec3 } {
    const len = lineLength(h)
    const time = 6.2
    const carry = Math.min(205, len * 0.92)
    const apex = Math.min(27, len * 0.14)
    const k = Math.min(Math.max(t / time, 0), 1)
    const a = aimAt(h.tee, len < 230 ? h.pin : along(h, 210))
    const d = carry * k
    const x = h.tee.x + Math.cos(a) * d
    const z = h.tee.z + Math.sin(a) * d
    const y = Math.max(
        renderer.groundHeight(x, z),
        h.tee.y + 4 * apex * k * (1 - k)
    )
    const v = carry / time
    return {
        pos: { x, y, z },
        vel: {
            x: Math.cos(a) * v,
            y: (4 * apex * (1 - 2 * k)) / time,
            z: Math.sin(a) * v,
        },
    }
}

function applyGolf(snap: boolean) {
    if (!hole) {
        return
    }
    const h = hole
    const len = lineLength(h)
    if (golfView === 'overview') {
        renderer.setBall(h.tee, true)
        renderer.setAimRing(null)
        renderer.cameraOverview()
        return
    }
    if (golfView === 'flight') {
        return
    }
    const p =
        golfView === 'tee'
            ? { ...h.tee }
            : golfView === 'fairway'
              ? along(h, len * 0.5)
              : golfView === 'approach'
                ? along(h, len - 48)
                : along(h, len - 9)
    const target =
        golfView === 'tee' ? (len < 230 ? h.pin : along(h, 210)) : h.pin
    const a = aimAt(p, target)
    renderer.setBall(p, true)
    const carry = golfView === 'tee' ? 215 : golfView === 'fairway' ? 145 : 0
    renderer.setAimRing(
        carry > 0 && carry < len
            ? spot(p.x + Math.cos(a) * carry, p.z + Math.sin(a) * carry)
            : null
    )
    if (snap) {
        renderer.cameraGlideTo(p, a, 0)
    }
    renderer.cameraAddress(p, a)
}

function setGolfView(view: GolfView, t?: number) {
    golfView = view
    exploring = false
    renderer.setMode('golf')
    if (view === 'flight' && hole) {
        const h = hole
        renderer.setAimRing(null)
        const a = aimAt(h.tee, lineLength(h) < 230 ? h.pin : along(h, 210))
        renderer.cameraGlideTo(h.tee, a, 0)
        renderer.cameraAddress(h.tee, a)
        renderer.update(0)
        flightT = 0
        const end = t ?? 0
        while (flightT < end) {
            flightT += 1 / 60
            const s = flightState(h, flightT)
            renderer.setBall(s.pos, true)
            renderer.cameraFollow(s.pos, s.vel)
            renderer.update(1 / 60)
        }
        return
    }
    applyGolf(true)
    renderer.update(0)
}

/** Play a hole of the island (1 to 9). */
function playHole(number: number, view: GolfView = 'tee') {
    if (!island) {
        return
    }
    const ih = island.holes.find((h) => h.number === number)
    if (!ih) {
        return
    }
    const t0 = performance.now()
    hole = ih.hole
    renderer.setHole(ih.hole)
    holeMs = performance.now() - t0
    setGolfView(view)
}

function applyWalk() {
    const g = renderer.groundHeight(walker.x, walker.z)
    renderer.setWalkView(
        {
            x: walker.x,
            y: Math.max(g, 0) + EYE_HEIGHT + walker.lift,
            z: walker.z,
        },
        walker.yaw,
        walker.pitch
    )
}

function explore() {
    exploring = true
    renderer.setMode('explore')
    applyWalk()
    renderer.update(0)
}

function build() {
    const t0 = performance.now()
    if (island) {
        renderer.setIsland(island)
    }
    if (hole) {
        renderer.setHole(hole)
    }
    buildMs = performance.now() - t0
}

function setQuality(q: Quality) {
    // A new canvas and renderer: antialiasing is fixed at context creation.
    quality = q
    renderer.dispose()
    const fresh = document.createElement('canvas')
    fresh.id = 'view'
    canvas.replaceWith(fresh)
    canvas = fresh
    renderer = createRenderer(canvas, { quality })
    build()
    resize()
    if (exploring) {
        explore()
    } else {
        setGolfView(golfView)
    }
}

function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, devicePixelRatio)
}

window.addEventListener('resize', resize)
window.addEventListener('keydown', (e) => {
    keys.add(e.key.toLowerCase())
    const golfKeys: Record<string, GolfView> = {
        t: 'tee',
        y: 'fairway',
        u: 'approach',
        i: 'green',
        o: 'overview',
        p: 'flight',
    }
    if (e.key >= '1' && e.key <= '9' && island) {
        playHole(Number(e.key))
    } else if (e.key === '0' && island) {
        explore()
    } else if (golfKeys[e.key] && hole) {
        setGolfView(golfKeys[e.key])
    } else if (e.key === 'q') {
        setQuality(quality === 'high' ? 'low' : 'high')
    } else if (e.key === 'f') {
        walker.fly = !walker.fly
    }
})
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
let drag: { x: number; y: number } | null = null
window.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).tagName === 'CANVAS') {
        drag = { x: e.clientX, y: e.clientY }
    }
})
window.addEventListener('pointerup', () => (drag = null))
window.addEventListener('pointermove', (e) => {
    if (drag && exploring) {
        walker.yaw += (e.clientX - drag.x) * 0.004
        walker.pitch = Math.min(
            1.4,
            Math.max(-1.4, walker.pitch - (e.clientY - drag.y) * 0.004)
        )
        drag = { x: e.clientX, y: e.clientY }
    }
})
document
    .querySelectorAll<HTMLButtonElement>('button[data-view]')
    .forEach((b) => {
        b.addEventListener('click', () => {
            const v = b.dataset.view as GolfView | 'walk'
            if (v === 'walk') {
                explore()
            } else if (hole) {
                setGolfView(v)
            } else {
                playHole(1, v)
            }
        })
    })
document.getElementById('btn-quality')?.addEventListener('click', () => {
    setQuality(quality === 'high' ? 'low' : 'high')
})

build()
resize()
if (island) {
    explore()
} else {
    setGolfView((params.get('view') as GolfView) || 'tee')
}

function moveWalker(dt: number) {
    const turn =
        (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0)
    const look = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0)
    walker.yaw += turn * dt * 1.6
    walker.pitch = Math.min(1.4, Math.max(-1.4, walker.pitch + look * dt))
    const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0)
    const s = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0)
    const speed = walker.fly ? 60 + walker.lift : keys.has('shift') ? 9 : 4
    walker.x +=
        (Math.cos(walker.yaw) * f - Math.sin(walker.yaw) * s) * speed * dt
    walker.z +=
        (Math.sin(walker.yaw) * f + Math.cos(walker.yaw) * s) * speed * dt
    if (walker.fly) {
        const up = (keys.has('r') ? 1 : 0) - (keys.has('v') ? 1 : 0)
        walker.lift = Math.max(0, walker.lift + up * dt * (20 + walker.lift))
    }
}

let last = performance.now()
let fps = 60
let frames = 0
function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!paused) {
        if (exploring) {
            moveWalker(dt)
            applyWalk()
        } else if (hole && golfView === 'flight') {
            flightT += dt
            if (flightT > 8.2) {
                setGolfView('flight')
            }
            const s = flightState(hole, flightT)
            renderer.setBall(s.pos, true)
            renderer.cameraFollow(s.pos, s.vel)
        } else if (golfView !== 'overview') {
            applyGolf(false)
        }
        renderer.update(dt)
    }
    // While paused, draw only on request (keeps screenshot runs fast).
    if (!paused || dirty) {
        renderer.render()
    }
    dirty = false
    fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05
    if (frames++ % 20 === 0) {
        const s = renderer.stats()
        hud.textContent =
            `${exploring ? 'walk' : golfView} | ${quality} | ${fps.toFixed(0)} fps | ` +
            `${s.drawCalls} calls | ${(s.triangles / 1000).toFixed(0)}k tris | ` +
            `build ${buildMs.toFixed(0)} ms | ` +
            `${walker.x.toFixed(0)}, ${walker.z.toFixed(0)}`
    }
    requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

declare global {
    interface Window {
        __resortDev: {
            island: IslandData | null
            hole(): HoleData | null
            /** Stand at a place and look: angles in degrees; `lift` is the
             *  height of the eye above normal eye height. */
            walk(
                x: number,
                z: number,
                yawDeg: number,
                pitchDeg?: number,
                lift?: number
            ): void
            /** Stand at a place and look at another place. */
            lookAt(
                x: number,
                z: number,
                tx: number,
                tz: number,
                lift?: number,
                pitchDeg?: number
            ): void
            /** Play a hole of the island in a golf view. */
            play(number: number, view?: GolfView, t?: number): void
            setGolfView: typeof setGolfView
            setQuality: typeof setQuality
            /** Advance the animation clock without waiting. */
            step(seconds: number): void
            pause(on: boolean): void
            /** Draw one frame while paused. */
            draw(): void
            stats(): ReturnType<Renderer['stats']>
            buildMs(): number
            /** Time of the last setHole on the island, in ms. */
            holeMs(): number
            renderer(): Renderer
            ready: boolean
        }
    }
}
window.__resortDev = {
    island,
    hole: () => hole,
    walk(x, z, yawDeg, pitchDeg = 0, lift = 0) {
        walker.x = x
        walker.z = z
        walker.yaw = (yawDeg * Math.PI) / 180
        walker.pitch = (pitchDeg * Math.PI) / 180
        walker.lift = lift
        explore()
    },
    lookAt(x, z, tx, tz, lift = 0, pitchDeg = 0) {
        walker.x = x
        walker.z = z
        walker.yaw = Math.atan2(tz - z, tx - x)
        walker.pitch = (pitchDeg * Math.PI) / 180
        walker.lift = lift
        explore()
    },
    play(number, view = 'tee', t) {
        playHole(number, view)
        if (view === 'flight') {
            setGolfView('flight', t ?? 2.5)
        }
    },
    setGolfView,
    setQuality,
    step(seconds) {
        const n = Math.ceil(seconds * 60)
        for (let i = 0; i < n; i++) {
            renderer.update(1 / 60)
        }
    },
    pause(on) {
        paused = on
    },
    draw() {
        dirty = true
    },
    stats: () => renderer.stats(),
    buildMs: () => buildMs,
    holeMs: () => holeMs,
    renderer: () => renderer,
    ready: true,
}
