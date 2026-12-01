// Resort: the composition root. It builds the island, creates the renderer,
// the UI, the inputs, the storage and the audio, connects them through the
// golf controller and the game flow (src/game/), and runs the frame loop.
import { createAudio } from './audio'
import { createRoundController } from './game/controller'
import { installDebugHook } from './game/debug'
import { createFlow } from './game/flow'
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

let last = performance.now()
function frame(now: number): void {
    const dt = Math.min(MAX_FRAME_S, Math.max(0, (now - last) / 1000))
    last = now
    flow.step(dt)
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
        renderer.update(dt)
        vehicleMeshes.update(dt, renderer.camera)
    },
})
