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
//   __resort.carts                      the carts: x, y, z, heading, pitch,
//                                       roll, steer, speed, surface, blocked
//   __resort.drive                      the cart of the driver (as above,
//                                       with index and chase), or null
//   __resort.enterCart(i) / exitCart()  get into cart i, get out at once
//   __resort.setCartInput(throttle, steer, brake?)   drive by script; call
//                                       it with no arguments to stop that
//   __resort.placeCart(i, x, z, heading)   put cart i there at once
//   __resort.advance(seconds)           run the game flow for this time in
//                                       steps of 1/60 s, without a render
//   __resort.setCartView(chase)         the chase view or the seated view
//   __resort.cartPrompt                 index of the cart of the cart
//                                       prompt, or -1
//   __resort.island / renderer / hud / input / walkInput / audio
import type { GameAudio } from '../audio'
import type { Input } from '../input'
import type { WalkInput } from '../input/walk'
import type { Renderer } from '../render'
import type { IslandData } from '../shared/island'
import type { Hud, Screens } from '../ui'
import type { Cart } from './cart'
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

function cartInfo(c: Cart) {
    const p = c.pose
    return {
        x: p.x,
        y: p.y,
        z: p.z,
        heading: p.heading,
        pitch: p.pitch,
        roll: p.roll,
        steer: p.steer,
        speed: c.speed,
        surface: c.surface,
        blocked: c.blocked,
    }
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
            get carts() {
                return flow.carts.map(cartInfo)
            },
            get drive() {
                const i = flow.driving()
                return i < 0
                    ? null
                    : {
                          index: i,
                          chase: flow.cartView.chase,
                          ...cartInfo(flow.carts[i]),
                      }
            },
            get cartPrompt() {
                return flow.cartPrompt()
            },
            enterCart: flow.enterCart,
            exitCart: flow.exitCart,
            setCartInput(throttle?: number, steer?: number, brake?: boolean) {
                flow.setCartInput(
                    throttle === undefined
                        ? null
                        : { throttle, steer: steer ?? 0, brake }
                )
            },
            placeCart(i: number, x: number, z: number, heading: number) {
                flow.carts[i]?.place(x, z, heading)
                renderer.setCarts(flow.carts.map((c) => c.pose))
            },
            advance(seconds: number) {
                for (let t = 0; t < seconds; t += 1 / 60) {
                    flow.step(1 / 60)
                }
            },
            setCartView(chase: boolean) {
                flow.cartView.chase = chase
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
