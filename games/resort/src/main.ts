// Resort: the composition root. It builds the island, creates the renderer,
// the UI, the inputs, the storage and the audio, connects them through the
// golf controller and the game flow (src/game/), and runs the frame loop.
import { createAudio } from './audio'
import {
    archeryProvider,
    createArcheryActivity,
    createArcheryStorage,
} from './game/archery'
import { createRoundController } from './game/controller'
import { installDebugHook } from './game/debug'
import { createFlow } from './game/flow'
import type { LifePlayer } from './game/life'
import { createLifeRuntime } from './game/life/runtime'
import { wireSoundSettings } from './game/sound'
import { createStorage } from './game/storage'
import { createInput } from './input'
import { createWalkInput } from './input/walk'
import { createIslandGround, generateIsland } from './island'
import { type Quality, createRenderer } from './render'
import { createVehicleMeshes } from './render/vehicles'
import {
    createExploreHud,
    createFader,
    createHud,
    createIslandMap,
    createMinimap,
    createScreens,
    prefersTouch,
} from './ui'

/** Longest frame step in s: a stalled tab does not jump the ball ahead. */
const MAX_FRAME_S = 0.05

/** Phones get the low tier. ?quality=low|high overrides it. */
function pickQuality(params: URLSearchParams): Quality {
    const asked = params.get('quality')
    if (asked === 'low' || asked === 'high') {
        return asked
    }
    return prefersTouch() ? 'low' : 'high'
}

const params = new URLSearchParams(location.search)
const canvas = document.getElementById('view') as HTMLCanvasElement
const uiRoot = document.getElementById('ui') as HTMLElement

const island = generateIsland()
const ground = createIslandGround(island)
const renderer = createRenderer(canvas, { quality: pickQuality(params) })
renderer.setIsland(island)

// The bikes, the jetskis and the seaplane: their own meshes in the scene.
const vehicleMeshes = createVehicleMeshes({
    scene: renderer.scene,
    shadows: renderer.quality === 'high',
})

const hud = createHud(uiRoot)
const minimap = createMinimap(uiRoot)
const exploreHud = createExploreHud(uiRoot)
const screens = createScreens(uiRoot)
const fader = createFader(uiRoot)
const map = createIslandMap(island)
const input = createInput({ canvas, swingPad: hud.swingPad })
input.setEnabled(false)
const walkInput = createWalkInput({ canvas })
const storage = createStorage()
const audio = createAudio({
    enabled: storage.soundOn(),
    music: storage.musicOn(),
})
wireSoundSettings({ audio, storage, hud, screens })

// The renderer caps the pixel ratio for its quality tier.
function resize(): void {
    renderer.resize(
        window.innerWidth,
        window.innerHeight,
        window.devicePixelRatio || 1
    )
}
window.addEventListener('resize', resize)
resize()

const controller = createRoundController({
    renderer,
    hud,
    minimap,
    input,
    audio,
})
const flow = createFlow({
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
    vehicleScene: vehicleMeshes,
    touch: prefersTouch(),
})

// --- Island life: citizens and golfers, with "Talk" prompts ------------------

const life = createLifeRuntime({
    island,
    ground,
    obstacles: flow.world.obstacles,
    renderer,
    root: uiRoot,
    sound: audio.life,
})
flow.interactions.register(life.provider)

const lifePlayer: LifePlayer = { x: 0, z: 0, yaw: 0, mode: 'none' }
let lifeHole = -1

/** One frame of the island life, after the flow step. */
function stepLife(dt: number): void {
    const mode = flow.mode()
    const session = flow.golf()
    // A group on the player's hole moves on; this runs under the fade.
    const hole = mode === 'golf' && session ? session.index : -1
    if (hole !== lifeHole) {
        lifeHole = hole
        life.setPlayerHole(hole)
    }
    lifePlayer.mode = 'none'
    const ride = flow.riding()
    if (mode === 'explore' && ride >= 0) {
        const p = flow.vehicles[ride].pose
        lifePlayer.x = p.x
        lifePlayer.z = p.z
        lifePlayer.yaw = p.heading
        lifePlayer.mode = 'vehicle'
    } else if (mode === 'explore') {
        const st = flow.walker.state
        lifePlayer.x = st.x
        lifePlayer.z = st.z
        lifePlayer.yaw = st.yaw
        lifePlayer.mode = 'walk'
    } else if (mode === 'golf') {
        const r = controller.round()
        if (r) {
            lifePlayer.x = r.ball.x
            lifePlayer.z = r.ball.z
            lifePlayer.mode = 'golf'
        }
    }
    // Under the pause menu and the fades the people stand still.
    const still = screens.current() === 'pause' || fader.busy()
    life.update(still ? 0 : dt, lifePlayer, flow.vehicles)
}

// --- Archery at the range ------------------------------------------------------

const range = island.archery
if (range) {
    const archeryStorage = createArcheryStorage()
    const archery = createArcheryActivity({
        range,
        height: ground.height,
        isWater: (x, z) => ground.surface(x, z) === 'water',
        props: island.props,
        renderer,
        uiRoot,
        canvas,
        storage: archeryStorage,
        audio,
        airDensity: island.holes[0]?.hole.conditions.airDensity,
        onLeave: () => void flow.endActivity(),
    })
    flow.interactions.register(
        archeryProvider(range, {
            run: () => void flow.startActivity(archery),
            subtitle: () => {
                const b = archeryStorage.best()
                return b
                    ? `Best round ${b.total} of 90`
                    : '9 arrows at 20, 40 and 60 m'
            },
        })
    )
}

let last = performance.now()
function frame(now: number): void {
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (now - last) / 1000))
    last = now
    flow.step(dt)
    stepLife(dt)
    renderer.update(dt)
    vehicleMeshes.update(dt, renderer.camera)
    renderer.render()
    audio.setListener(flow.listener())
    audio.update()
    requestAnimationFrame(frame)
}

flow.showTitle()
requestAnimationFrame(frame)
installDebugHook({
    island,
    renderer,
    hud,
    screens,
    input,
    walkInput,
    audio,
    controller,
    flow,
    step(dt) {
        flow.step(dt)
        stepLife(dt)
        renderer.update(dt)
        vehicleMeshes.update(dt, renderer.camera)
    },
})
