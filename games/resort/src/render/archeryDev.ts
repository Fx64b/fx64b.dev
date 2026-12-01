/*
 * Dev page for archery (dev-archery.html). Not part of the game build.
 *
 * It shows the island with the archery range (island.archery, or a test
 * range at the place of the planned range) and runs the archery activity
 * at once. window.__archery is the activity (startRound, shoot, skip,
 * debugDraw, ...). ?quality=low for the low tier.
 */
import { createArcheryActivity, makeTestRange } from '../game/archery'
import { createIslandGround, generateIsland } from '../island'
import { createRenderer } from './index'

const params = new URLSearchParams(location.search)
const canvas = document.getElementById('view') as HTMLCanvasElement
const uiRoot = document.getElementById('ui') as HTMLElement
const island = generateIsland()
const ground = createIslandGround(island)
const renderer = createRenderer(canvas, {
    quality: params.get('quality') === 'low' ? 'low' : 'high',
})
renderer.setIsland(island)
renderer.setMode('explore')

const range = island.archery ?? makeTestRange(706, -112, Math.PI, ground.height)

function resize(): void {
    renderer.resize(
        window.innerWidth,
        window.innerHeight,
        window.devicePixelRatio || 1
    )
}
window.addEventListener('resize', resize)
resize()

const activity = createArcheryActivity({
    range,
    height: ground.height,
    isWater: (x, z) => ground.surface(x, z) === 'water',
    props: island.props,
    renderer,
    uiRoot,
    canvas,
    escapeMenu: true,
    onLeave: () => activity.showStart(),
})
activity.start()
;(window as unknown as { __archery: unknown }).__archery = activity

// Manual time for screenshots on a slow machine: __dev.hold(true) stops
// the clock, __dev.advance(s) steps the game by s seconds.
let held = false
const dev = {
    hold(v: boolean) {
        held = v
    },
    advance(seconds: number) {
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
            activity.step(1 / 60)
            renderer.update(1 / 60)
        }
    },
}
;(window as unknown as { __dev: unknown }).__dev = dev

let last = performance.now()
function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    if (!held) {
        activity.step(dt)
        renderer.update(dt)
    }
    renderer.render()
    requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
