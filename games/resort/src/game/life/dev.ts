/*
 * Dev page for the island life (dev-life.html). Not part of the game build.
 *
 * Walk with W A S D, turn with the arrow keys or by dragging, Shift runs,
 * F toggles a fast flying mode (R and V go up and down). E talks to the
 * person in front. 1 to 9 jump to that tee, G jumps to the first golfer
 * group, P to the plaza, T speeds the time up.
 *
 * Parameters: ?quality=low, ?clean=1 (no text). `window.__life` is a hook
 * for scripts: teleport, advance, talk, stats.
 */
import { createIslandGround, generateIsland } from '../../island'
import { createRenderer } from '../../render'
import { createInteractions } from '../interact'
import { createWalkWorld } from '../walk'
import { createLifeRuntime } from './runtime'

const params = new URLSearchParams(location.search)
const quality = params.get('quality') === 'low' ? 'low' : 'high'
if (params.get('clean')) {
    document.body.classList.add('clean')
}
const canvas = document.getElementById('view') as HTMLCanvasElement
const uiRoot = document.getElementById('ui') as HTMLElement
const hud = document.getElementById('hud') as HTMLElement

const island = generateIsland()
const ground = createIslandGround(island)
const world = createWalkWorld(island, ground)
const renderer = createRenderer(canvas, { quality })
renderer.setIsland(island)
renderer.setMode('explore')
const life = createLifeRuntime({
    island,
    ground,
    obstacles: world.obstacles,
    renderer,
    root: uiRoot,
})
const interactions = createInteractions()
interactions.register(life.provider)

const walker = {
    x: island.spawn.position.x,
    z: island.spawn.position.z,
    lift: 0,
    yaw: island.spawn.heading,
    pitch: 0,
    fly: false,
}
const eye = { x: 0, y: 0, z: 0 }
const player = { x: 0, z: 0, yaw: 0, mode: 'walk' as 'walk' | 'none' }
const keys = new Set<string>()
let speedUp = 1
let paused = false
let frames = 0
let simMs = 0

function resize(): void {
    renderer.resize(
        window.innerWidth,
        window.innerHeight,
        window.devicePixelRatio || 1
    )
}
window.addEventListener('resize', resize)
resize()

function teleport(x: number, z: number, yaw: number, pitch = 0, lift = 0) {
    walker.x = x
    walker.z = z
    walker.yaw = yaw
    walker.pitch = pitch
    walker.lift = lift
}

window.addEventListener('keydown', (e) => {
    keys.add(e.code)
    if (e.code === 'KeyF') {
        walker.fly = !walker.fly
    } else if (e.code === 'KeyE') {
        interactions.current()?.run()
    } else if (e.code === 'KeyT') {
        speedUp = speedUp === 1 ? 8 : 1
    } else if (e.code === 'KeyP') {
        const plaza = island.landmarks.find((l) => l.id === 'plaza')
        if (plaza) {
            teleport(plaza.position.x, plaza.position.z, walker.yaw)
        }
    } else if (e.code === 'KeyG') {
        const g = life.life.golfers.list[0]
        if (g) {
            teleport(g.p.x - 6, g.p.z - 6, Math.PI / 4)
        }
    } else if (/^Digit[1-9]$/.test(e.code)) {
        const h = island.holes[Number(e.code.slice(5)) - 1]
        if (h) {
            const a = h.teeBox.heading
            teleport(
                h.hole.tee.x - Math.cos(a) * 9,
                h.hole.tee.z - Math.sin(a) * 9,
                a
            )
        }
    }
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
let drag = false
canvas.addEventListener('pointerdown', () => (drag = true))
window.addEventListener('pointerup', () => (drag = false))
window.addEventListener('pointermove', (e) => {
    if (drag) {
        walker.yaw += e.movementX * 0.004
        walker.pitch = Math.max(
            -1.2,
            Math.min(1.2, walker.pitch - e.movementY * 0.004)
        )
    }
})

function step(dt: number): void {
    const turn =
        (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)
    walker.yaw += turn * dt * 1.8
    const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)
    const s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
    const speed = walker.fly ? 60 : keys.has('ShiftLeft') ? 6 : 1.8
    const fx = Math.cos(walker.yaw)
    const fz = Math.sin(walker.yaw)
    const nx = walker.x + (fx * f - fz * s) * speed * dt
    const nz = walker.z + (fz * f + fx * s) * speed * dt
    if (walker.fly || ground.walkHeight(nx, nz) !== null) {
        walker.x = nx
        walker.z = nz
    }
    if (walker.fly) {
        walker.lift +=
            ((keys.has('KeyR') ? 1 : 0) - (keys.has('KeyV') ? 1 : 0)) * 30 * dt
        walker.lift = Math.max(0, walker.lift)
    }
    eye.x = walker.x
    eye.z = walker.z
    eye.y = (ground.walkHeight(walker.x, walker.z) ?? 0) + 1.7 + walker.lift
    renderer.setWalkView(eye, walker.yaw, walker.pitch)
    player.x = walker.x
    player.z = walker.z
    player.yaw = walker.yaw
    player.mode = walker.lift > 3 ? 'none' : 'walk'
    const t0 = performance.now()
    life.update(paused ? 0 : dt * speedUp, player)
    simMs += performance.now() - t0
    interactions.update({
        x: walker.x,
        y: eye.y,
        z: walker.z,
        yaw: walker.yaw,
        riding: walker.lift > 3 ? 'air' : null,
    })
}

let last = performance.now()
function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    step(dt)
    renderer.update(dt)
    renderer.render()
    frames++
    if (frames % 20 === 0) {
        const st = life.stats()
        const rs = renderer.stats()
        const p = interactions.current()
        hud.textContent =
            `people ${st.near}/${st.mid}/${st.far}  tris ${st.triangles}  calls ${st.drawCalls}` +
            `  life ${(simMs / 20).toFixed(2)} ms  scene ${rs.drawCalls} calls ${rs.triangles} tris\n` +
            `${walker.x.toFixed(0)}, ${walker.z.toFixed(0)}  x${speedUp}` +
            (p ? `  [E] ${p.action}: ${p.title} - ${p.subtitle ?? ''}` : '')
        simMs = 0
    }
    requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

/** A hook for scripts and screenshots. */
const hook = {
    island,
    life,
    renderer,
    interactions,
    walker,
    teleport,
    /** Stop the time (the view still draws). */
    pause(on: boolean) {
        paused = on
    },
    /** Run the life (not the view) for some seconds. */
    advance(seconds: number, dt = 1 / 30) {
        for (let t = 0; t < seconds; t += dt) {
            life.life.update(dt, player)
        }
    },
    /** Talk to the person of the prompt. */
    talk() {
        interactions.current()?.run()
        return life.life.speech
    },
    stats: () => ({ people: { ...life.stats() }, scene: renderer.stats() }),
}
;(window as unknown as { __life: typeof hook }).__life = hook
