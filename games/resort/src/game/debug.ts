// window.__resort: a small hook for scripted screenshots and manual tests.
// It is not a public API and may change with the game.
//
//   __resort.mode                       'title', 'explore' or 'golf'
//   __resort.walk                       walker state: x, y, z, yaw, pitch,
//                                       speed, steps, tee (hole index or -1)
//   __resort.teleport(x, z, yaw)        put the walker there at once
//   __resort.explore()                  walk on the island
//   __resort.startHole(n)               practice hole n (1..9)
//   __resort.startRound()               a 9-hole round from hole 1
//   __resort.startDaily()               today's daily challenge
//   __resort.travel({kind, ...})        fast travel (explore mode)
//   __resort.openMap() / openPause()    the map and the pause menu
//   __resort.title()                    the title screen
//   __resort.screen                     the screen on show, or null
//   __resort.shoot(power, aimOffset?, club?)   hit a shot now (aim phase)
//   __resort.phase / round / golf       the golf state
//   __resort.island / renderer / hud / input / walkInput / audio
import type { GameAudio } from '../audio'
import type { Input } from '../input'
import type { WalkInput } from '../input/walk'
import type { Renderer } from '../render'
import type { IslandData } from '../shared/island'
import type { Hud, Screens } from '../ui'
import type { RoundController } from './controller'
import type { Flow } from './flow'

export interface DebugDeps {
    island: IslandData
    renderer: Renderer
    hud: Hud
    screens: Screens
    input: Input
    walkInput: WalkInput
    audio: GameAudio
    controller: RoundController
    flow: Flow
}

export function installDebugHook(deps: DebugDeps): void {
    const { island, renderer, hud, screens, input, walkInput, audio } = deps
    const { controller, flow } = deps
    Object.assign(window, {
        __resort: {
            island,
            renderer,
            hud,
            input,
            walkInput,
            audio,
            get mode() {
                return flow.mode()
            },
            get screen() {
                return screens.current()
            },
            get walk() {
                const s = flow.walker.state
                return {
                    x: s.x,
                    y: s.y,
                    z: s.z,
                    yaw: s.yaw,
                    pitch: s.pitch,
                    speed: s.speed,
                    steps: s.steps,
                    eyeY: flow.walker.eye.y,
                    tee: flow.teeIndex(),
                }
            },
            get round() {
                return controller.round()
            },
            get phase() {
                return controller.phase()
            },
            get golf() {
                return flow.golf()
            },
            teleport: flow.teleport,
            explore: flow.explore,
            startHole: (n: number) => flow.startHole(n - 1),
            startRound: flow.startRound,
            startDaily: flow.startDaily,
            travel: flow.travel,
            openMap: flow.openMap,
            openPause: flow.openPause,
            title: flow.showTitle,
            shoot: controller.shoot,
        },
    })
}
