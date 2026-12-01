import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    type GameAudio,
    createAudio,
    motorLevel,
    motorPitch,
    tyreLevel,
} from '../../../games/resort/src/audio'
import { createCartSound } from '../../../games/resort/src/audio/cart'
import type { DriveIntent } from '../../../games/resort/src/game/cart'
import type {
    Phase,
    RoundController,
} from '../../../games/resort/src/game/controller'
import {
    CART_FOLLOW_RANGE,
    CART_TEE_RANGE,
    type Flow,
    createFlow,
} from '../../../games/resort/src/game/flow'
import type { Round } from '../../../games/resort/src/game/round'
import {
    type KeyValueStore,
    createStorage,
} from '../../../games/resort/src/game/storage'
import { inTeeBox } from '../../../games/resort/src/game/walk'
import {
    STICK_RADIUS,
    type WalkInput,
    createWalkInput,
} from '../../../games/resort/src/input/walk'
import type { Renderer } from '../../../games/resort/src/render'
import type { HoleData } from '../../../games/resort/src/shared/hole'
import type { IslandData, Prop } from '../../../games/resort/src/shared/island'
import {
    DRIVE_HINT,
    type ExploreHud,
    type HoleInfo,
    type Hud,
    type Screens,
    createExploreHud,
    createHud,
    createIslandMap,
    createScreens,
} from '../../../games/resort/src/ui'
import { LAND_Y, testGround, testIsland } from './islandFixture'

function cartProp(x: number, z: number, rotation: number): Prop {
    return { kind: 'cart', x, z, y: LAND_Y, rotation, scale: 1, variant: 0.3 }
}

/** The test island with two carts side by side; their fronts face -z. */
const island: IslandData = {
    ...testIsland(),
    props: [cartProp(-30, 20, Math.PI), cartProp(-26.6, 20, Math.PI)],
}
const ground = testGround()
const DT = 1 / 60

function memory(): KeyValueStore {
    const map = new Map<string, string>()
    return {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => void map.set(k, v),
    }
}

function fakeController() {
    let finishCb: ((r: Round) => void) | null = null
    let round: Round | null = null
    let phase: Phase['name'] = 'idle'
    const started: { hole: HoleData; info: HoleInfo }[] = []
    const ctl: RoundController & {
        started: typeof started
        finish(strokes: number): void
    } = {
        started,
        startRound(hole, info) {
            started.push({ hole, info })
            phase = 'aim'
            round = {
                hole,
                ball: { ...hole.tee },
                lie: 'tee',
                stats: { strokes: 0, putts: 0, penalties: 0, bunkers: 0 },
                shots: [],
                holed: false,
                done: false,
            } as unknown as Round
        },
        onFinish(cb) {
            finishCb = cb
        },
        stop() {
            phase = 'idle'
        },
        setPaused() {},
        setContext() {},
        step() {},
        round: () => round,
        phase: () => phase,
        shoot() {},
        finish(strokes) {
            const r = round!
            r.stats.strokes = strokes
            r.holed = true
            r.done = true
            phase = 'idle'
            finishCb?.(r)
        },
    }
    return ctl
}

function fakeAudio() {
    const calls: { name: string; args: unknown[] }[] = []
    const audio = new Proxy(
        {},
        {
            get(_t, name: string) {
                return (...args: unknown[]) => {
                    calls.push({ name, args })
                    return name === 'enabled' || name === 'musicEnabled'
                        ? true
                        : undefined
                }
            },
        }
    ) as GameAudio
    return { audio, calls }
}

function key(code: string, type: 'keydown' | 'keyup' = 'keydown') {
    window.dispatchEvent(
        new KeyboardEvent(type, { code, key: code, cancelable: true })
    )
}

function pointer(
    target: EventTarget,
    type: string,
    x: number,
    y: number,
    id = 1,
    pointerType = 'touch'
) {
    const e = new MouseEvent(type, {
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
    })
    Object.defineProperty(e, 'pointerId', { value: id })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    target.dispatchEvent(e)
}

function button(root: ParentNode, label: string): HTMLElement {
    const b = [...root.querySelectorAll<HTMLElement>('button')].find((x) =>
        x.textContent?.replace(/\s+/g, ' ').trim().startsWith(label)
    )
    if (!b) {
        throw new Error(`No button "${label}"`)
    }
    return b
}

function text(root: ParentNode, sel: string): string {
    return (
        root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    )
}

async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
        await Promise.resolve()
    }
}

describe('golf carts in the game flow', () => {
    let root: HTMLElement
    let canvas: HTMLCanvasElement
    let hud: Hud
    let exploreHud: ExploreHud
    let screens: Screens
    let walkInput: WalkInput
    let ctl: ReturnType<typeof fakeController>
    let audio: ReturnType<typeof fakeAudio>
    let renderer: Renderer
    let setWalkView: ReturnType<typeof vi.fn>
    let setCarts: ReturnType<typeof vi.fn>
    let flow: Flow
    let deps: Parameters<typeof createFlow>[0]

    function run(seconds: number): void {
        for (let t = 0; t < seconds; t += DT) {
            flow.step(DT)
        }
    }

    /** A point beside the tee box of hole `n`: `across` m to the right of
     *  its centre (seen along the hole), `along` m toward the green. */
    function besideTee(n: number, across: number, along = 0) {
        const b = island.holes[n].teeBox
        return {
            x:
                b.center.x +
                Math.cos(b.heading) * along -
                Math.sin(b.heading) * across,
            z:
                b.center.z +
                Math.sin(b.heading) * along +
                Math.cos(b.heading) * across,
        }
    }

    const cartEl = () =>
        exploreHud.el.querySelector<HTMLElement>('.rs-cart-prompt')!
    const teeEl = () => exploreHud.el.querySelector<HTMLElement>('.rs-tee')!

    beforeEach(() => {
        root = document.createElement('div')
        canvas = document.createElement('canvas')
        document.body.append(canvas, root)
        hud = createHud(root)
        exploreHud = createExploreHud(root)
        screens = createScreens(root)
        walkInput = createWalkInput({ canvas })
        ctl = fakeController()
        audio = fakeAudio()
        setWalkView = vi.fn()
        setCarts = vi.fn()
        renderer = {
            setMode: vi.fn(),
            setWalkView,
            setCarts,
            camera: { position: { x: 0, y: 5, z: 0 } },
        } as unknown as Renderer
        deps = {
            island,
            ground,
            renderer,
            hud,
            exploreHud,
            screens,
            map: createIslandMap(island),
            fader: {
                run: (action) => {
                    action()
                    return Promise.resolve()
                },
                busy: () => false,
            },
            walkInput,
            audio: audio.audio,
            storage: createStorage(memory()),
            controller: ctl,
            today: () => '2026-12-05',
        }
        flow = createFlow(deps)
        flow.showTitle()
    })

    afterEach(() => {
        flow.dispose()
        walkInput.dispose()
        screens.dispose()
        exploreHud.dispose()
        hud.dispose()
        root.remove()
        canvas.remove()
    })

    it('makes the carts of the island and gives them to the renderer', () => {
        expect(flow.carts).toHaveLength(2)
        expect(flow.carts[0].pose).toMatchObject({ x: -30, z: 20, y: LAND_Y })
        // The front of the prop: rotation pi faces -z.
        expect(Math.sin(flow.carts[0].pose.heading)).toBeCloseTo(-1, 9)
        expect(setCarts).toHaveBeenCalled()
        const poses = setCarts.mock.calls[0][0] as unknown[]
        expect(poses).toHaveLength(2)
        expect(poses[0]).toBe(flow.carts[0].pose)
    })

    it('shows the cart prompt near a cart, and E gets in', async () => {
        await flow.explore()
        flow.step(DT)
        expect(cartEl().hidden).toBe(true)
        expect(flow.cartPrompt()).toBe(-1)
        // 2.2 m from the first cart.
        flow.teleport(-32.2, 20, 0)
        expect(flow.cartPrompt()).toBe(0)
        expect(cartEl().hidden).toBe(false)
        expect(text(cartEl(), '.rs-tee-title')).toBe('Golf cart')
        expect(text(cartEl(), '.rs-cart-drive')).toBe('DriveE')
        // 4 m away: no prompt.
        flow.teleport(-34.2, 20, 0)
        expect(flow.cartPrompt()).toBe(-1)
        expect(cartEl().hidden).toBe(true)
        key('KeyE')
        expect(flow.driving()).toBe(-1)

        flow.teleport(-32.2, 20, 0)
        key('KeyE')
        expect(flow.driving()).toBe(0)
        expect(cartEl().hidden).toBe(true)
        expect(exploreHud.el.hasAttribute('data-driving')).toBe(true)
        expect(
            exploreHud.el.querySelector<HTMLElement>('.rs-speed')!.hidden
        ).toBe(false)
        expect(text(exploreHud.el, '.rs-drive-hint')).toBe(DRIVE_HINT)
        // The seated view: 1.45 m over the ground, in the cart.
        flow.step(DT)
        const [eye, yaw] = setWalkView.mock.calls.at(-1)! as [
            { x: number; y: number; z: number },
            number,
        ]
        expect(eye.y).toBeCloseTo(LAND_Y + 1.45, 2)
        expect(Math.hypot(eye.x + 30, eye.z - 20)).toBeLessThan(0.6)
        expect(yaw).toBeCloseTo(-Math.PI / 2, 6)
        expect(flow.listener()).toBe(flow.cartView.eye)
    })

    it('walks around a cart, not through it', async () => {
        await flow.explore()
        flow.teleport(-30, 26, -Math.PI / 2)
        key('KeyW')
        run(4)
        key('KeyW', 'keyup')
        const st = flow.walker.state
        expect(flow.world.obstacles.hits(st.x, st.z, 0.3)).toBe(false)
        const p = flow.carts[0].pose
        expect(Math.hypot(st.x - p.x, st.z - p.z)).toBeGreaterThan(0.9)
    })

    it('drives with the keys, with no footsteps, and shows the speed', async () => {
        await flow.explore()
        flow.enterCart(0)
        flow.step(DT)
        const before = audio.calls.length
        key('KeyW')
        run(4.5)
        const c = flow.carts[0]
        // The front faces -z.
        expect(c.pose.z).toBeLessThan(20 - 10)
        expect(c.pose.x).toBeCloseTo(-30, 3)
        expect(c.speed).toBeGreaterThan(13.5)
        expect(Number(text(exploreHud.el, '.rs-speed-value'))).toBeGreaterThan(
            48
        )
        const since = audio.calls.slice(before)
        expect(since.some((x) => x.name === 'footstep')).toBe(false)
        const motor = since.filter((x) => x.name === 'setCart').at(-1)!
        expect(motor.args[0]).toBe(true)
        expect(motor.args[1]).toBeGreaterThan(0.9)
        // The walker does not move while the player drives.
        expect(flow.walker.state.speed).toBe(0)
        // Steering: D turns to the right (the heading grows).
        const h0 = c.pose.heading
        key('KeyD')
        run(0.5)
        expect(c.pose.heading).toBeGreaterThan(h0 + 0.05)
        key('KeyD', 'keyup')
        key('KeyW', 'keyup')
        // The other cart did not move.
        expect(flow.carts[1].pose).toMatchObject({ x: -26.6, z: 20 })
    })

    it('releases the controls on blur and brakes under a menu', async () => {
        await flow.explore()
        flow.enterCart(0)
        key('KeyW')
        key('KeyA')
        run(2)
        const c = flow.carts[0]
        expect(c.speed).toBeGreaterThan(5)
        window.dispatchEvent(new Event('blur'))
        // The cart coasts to a stop and the steering goes back.
        run(8)
        expect(c.speed).toBe(0)
        expect(c.pose.steer).toBeCloseTo(0, 6)

        key('KeyW')
        run(3)
        expect(c.speed).toBeGreaterThan(8)
        flow.openPause()
        expect(screens.current()).toBe('pause')
        run(1.5)
        expect(c.speed).toBe(0)
        // The key was released by the menu: the cart stays after it.
        button(root, 'Resume').click()
        run(1)
        expect(c.speed).toBe(0)
        expect(flow.driving()).toBe(0)
    })

    it('gets out beside the driver seat, and the cart keeps its place', async () => {
        await flow.explore()
        flow.enterCart(0)
        flow.setCartInput({ throttle: 1, steer: 0 })
        run(2)
        flow.setCartInput(null)
        run(8)
        const c = flow.carts[0]
        const place = { x: c.pose.x, z: c.pose.z }
        expect(place.z).toBeLessThan(5)
        key('KeyE')
        expect(flow.driving()).toBe(-1)
        expect(exploreHud.el.hasAttribute('data-driving')).toBe(false)
        const st = flow.walker.state
        // The cart faces -z: the left of the driver is -x.
        expect(st.x).toBeCloseTo(place.x - 1.35, 2)
        expect(Math.abs(st.z - place.z)).toBeLessThan(0.5)
        expect(st.y).toBe(LAND_Y)
        expect(st.yaw).toBeCloseTo(c.pose.heading, 6)
        expect(flow.world.obstacles.hits(st.x, st.z, 0.35)).toBe(false)
        // The prompt comes back: the player stands beside the cart.
        expect(flow.cartPrompt()).toBe(0)
        expect(
            audio.calls.filter((x) => x.name === 'setCart').at(-1)!.args[0]
        ).toBe(false)
        // The player walks away; the cart stays.
        key('KeyA')
        run(3)
        key('KeyA', 'keyup')
        expect(flow.cartPrompt()).toBe(-1)
        expect(c.pose.x).toBe(place.x)
        expect(c.pose.z).toBe(place.z)
        flow.showTitle()
        await flow.explore()
        expect(c.pose.x).toBe(place.x)
    })

    it('brakes first when the driver asks to get out at speed', async () => {
        await flow.explore()
        flow.enterCart(0)
        key('KeyW')
        run(3)
        key('KeyE')
        // Still in the cart: it brakes, even with the throttle down.
        expect(flow.driving()).toBe(0)
        run(1.6)
        expect(flow.driving()).toBe(-1)
        expect(flow.carts[0].speed).toBe(0)
        key('KeyW', 'keyup')
        const st = flow.walker.state
        const p = flow.carts[0].pose
        expect(Math.hypot(st.x - p.x, st.z - p.z)).toBeGreaterThan(1.2)
        expect(Math.hypot(st.x - p.x, st.z - p.z)).toBeLessThan(2.2)
    })

    it('changes the view with C and the view button', async () => {
        await flow.explore()
        flow.enterCart(0)
        expect(flow.cartView.chase).toBe(false)
        key('KeyC')
        expect(flow.cartView.chase).toBe(true)
        const view = exploreHud.el.querySelector<HTMLElement>('.rs-view')!
        expect(view.getAttribute('aria-pressed')).toBe('true')
        run(1)
        // Behind and above the cart (its front faces -z).
        expect(flow.cartView.eye.z).toBeGreaterThan(20 + 4)
        expect(flow.cartView.eye.y).toBeGreaterThan(LAND_Y + 2)
        view.click()
        expect(flow.cartView.chase).toBe(false)
        // C does nothing on foot.
        flow.exitCart()
        key('KeyC')
        expect(flow.cartView.chase).toBe(false)
    })

    it('starts in the chase view on touch devices', async () => {
        flow.dispose()
        flow = createFlow({ ...deps, touch: true })
        flow.showTitle()
        await flow.explore()
        flow.enterCart(0)
        expect(flow.cartView.chase).toBe(true)
    })

    it('has touch buttons for the brake, the view and the exit', async () => {
        await flow.explore()
        flow.teleport(-32.2, 20, 0)
        button(cartEl(), 'Drive').click()
        expect(flow.driving()).toBe(0)
        flow.setCartInput({ throttle: 1, steer: 0 })
        run(3)
        flow.setCartInput(null)
        const brake = exploreHud.el.querySelector<HTMLElement>('.rs-brake')!
        pointer(brake, 'pointerdown', 5, 5, 7)
        expect(brake.hasAttribute('data-held')).toBe(true)
        run(1.4)
        expect(flow.carts[0].speed).toBe(0)
        pointer(brake, 'pointerup', 5, 5, 7)
        expect(brake.hasAttribute('data-held')).toBe(false)
        button(exploreHud.el, 'Exit').click()
        expect(flow.driving()).toBe(-1)
    })

    it('lets the tee prompt win in the tee box, and the cart near it', async () => {
        await flow.explore()
        const box = island.holes[0].teeBox
        const c = flow.carts[0]
        const park = besideTee(0, 5.6)
        expect(c.fits(park.x, park.z, box.heading)).toBe(true)
        c.place(park.x, park.z, box.heading)

        // In the tee box, 2.1 m from the cart: the tee prompt.
        const inside = besideTee(0, 3.5)
        flow.teleport(inside.x, inside.z, 0)
        expect(inTeeBox(box, inside.x, inside.z)).toBe(true)
        expect(flow.teeIndex()).toBe(0)
        expect(flow.cartPrompt()).toBe(-1)
        expect(teeEl().hidden).toBe(false)
        expect(cartEl().hidden).toBe(true)
        expect(text(teeEl(), '.rs-tee-play')).toBe('Play holeE')

        // One step out of the tee box (still in its leave margin, but the
        // cart is nearer): the cart prompt.
        key('KeyD')
        for (let i = 0; i < 240 && flow.cartPrompt() < 0; i++) {
            flow.step(DT)
        }
        key('KeyD', 'keyup')
        const st = flow.walker.state
        expect(inTeeBox(box, st.x, st.z)).toBe(false)
        expect(inTeeBox(box, st.x, st.z, 1.2)).toBe(true)
        expect(flow.cartPrompt()).toBe(0)
        expect(flow.teeIndex()).toBe(-1)
        expect(teeEl().hidden).toBe(true)
        expect(cartEl().hidden).toBe(false)
        // E gets into the cart; it does not start the hole.
        key('KeyE')
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(flow.driving()).toBe(0)
    })

    it('offers the hole to a driver beside a tee box', async () => {
        await flow.explore()
        const box = island.holes[0].teeBox
        const c = flow.carts[0]
        const far = besideTee(0, 4 + CART_TEE_RANGE + 3)
        c.place(far.x, far.z, box.heading)
        flow.enterCart(0)
        flow.step(DT)
        expect(flow.teeIndex()).toBe(-1)
        expect(teeEl().hidden).toBe(true)

        const park = besideTee(0, 5.6)
        c.place(park.x, park.z, box.heading)
        flow.step(DT)
        expect(flow.teeIndex()).toBe(0)
        expect(teeEl().hidden).toBe(false)
        // In a cart E is the exit, so the prompt shows Enter.
        expect(text(teeEl(), '.rs-tee-play')).toBe('Play holeEnter')
        expect(cartEl().hidden).toBe(true)
        key('KeyE')
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(flow.driving()).toBe(-1)
        // On foot beside the cart: the cart prompt, with E again.
        expect(flow.cartPrompt()).toBe(0)
        key('KeyE')
        expect(flow.driving()).toBe(0)
        flow.step(DT)

        key('Enter')
        await settle()
        expect(flow.mode()).toBe('golf')
        expect(flow.golf()).toEqual({ kind: 'practice', index: 0 })
        expect(flow.driving()).toBe(-1)
        // The cart is parked beside the tee box.
        expect(c.pose.x).toBeCloseTo(park.x, 6)
        expect(c.speed).toBe(0)
        expect(inTeeBox(box, c.pose.x, c.pose.z, 0.9)).toBe(false)
    })

    it('brings the cart to the green after the hole', async () => {
        await flow.explore()
        const box = island.holes[0].teeBox
        const c = flow.carts[0]
        const park = besideTee(0, 5.6)
        c.place(park.x, park.z, box.heading)
        flow.enterCart(0)
        flow.step(DT)
        key('Enter')
        await settle()
        expect(flow.mode()).toBe('golf')
        setCarts.mockClear()
        ctl.finish(4)
        button(root, 'Back to the island').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(flow.driving()).toBe(-1)
        const st = flow.walker.state
        const pin = island.holes[0].hole.pin
        expect(Math.hypot(st.x - pin.x, st.z - pin.z)).toBeLessThan(25)
        // The cart stands beside the player, on a good spot.
        const d = Math.hypot(c.pose.x - st.x, c.pose.z - st.z)
        expect(d).toBeGreaterThanOrEqual(2.3)
        expect(d).toBeLessThan(6)
        expect(c.fits(c.pose.x, c.pose.z, c.pose.heading)).toBe(true)
        expect(flow.world.obstacles.hits(st.x, st.z, 0.35)).toBe(false)
        expect(setCarts).toHaveBeenCalled()
        // The other cart stays at the clubhouse.
        expect(flow.carts[1].pose).toMatchObject({ x: -26.6, z: 20 })
        // The player can drive on at once.
        flow.step(DT)
        expect(flow.cartPrompt()).toBe(0)
    })

    it('brings a cart that is parked at the tee, and no cart from far', async () => {
        await flow.explore()
        const box = island.holes[2].teeBox
        const c = flow.carts[1]
        const park = besideTee(2, 9)
        expect(
            Math.hypot(park.x - box.center.x, park.z - box.center.z)
        ).toBeLessThan(CART_FOLLOW_RANGE)
        c.place(park.x, park.z, box.heading)
        // On foot in the tee box.
        flow.teleport(box.center.x, box.center.z, box.heading)
        expect(flow.teeIndex()).toBe(2)
        key('KeyE')
        await settle()
        expect(flow.mode()).toBe('golf')
        // The player leaves the hole early: the cart is beside the ball.
        flow.openPause()
        button(root, 'Back to the island').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        const st = flow.walker.state
        expect(Math.hypot(c.pose.x - st.x, c.pose.z - st.z)).toBeLessThan(8)
        expect(inTeeBox(box, c.pose.x, c.pose.z, 0.9)).toBe(false)

        // A hole from the title takes no cart along.
        const before = { x: c.pose.x, z: c.pose.z }
        flow.showTitle()
        await flow.startHole(6)
        ctl.finish(3)
        button(root, 'Back to the island').click()
        await settle()
        expect(c.pose.x).toBe(before.x)
        expect(c.pose.z).toBe(before.z)
        expect(flow.carts[0].pose).toMatchObject({ x: -30, z: 20 })
    })

    it('takes the cart along on a fast travel when the player drives', async () => {
        await flow.explore()
        // On foot: the carts stay.
        await flow.travel({ kind: 'hole', index: 6 })
        expect(flow.carts[0].pose).toMatchObject({ x: -30, z: 20 })

        flow.teleport(-32.2, 20, 0)
        flow.enterCart(0)
        await flow.travel({ kind: 'hole', index: 4 })
        expect(flow.driving()).toBe(0)
        const c = flow.carts[0]
        const box = island.holes[4].teeBox
        const d = Math.hypot(c.pose.x - box.center.x, c.pose.z - box.center.z)
        expect(d).toBeLessThan(12)
        expect(inTeeBox(box, c.pose.x, c.pose.z, 0.9)).toBe(false)
        expect(c.fits(c.pose.x, c.pose.z, c.pose.heading)).toBe(true)
        // The tee prompt shows at once, for the driver.
        expect(flow.teeIndex()).toBe(4)
        expect(text(teeEl(), '.rs-tee-play')).toBe('Play holeEnter')
        flow.step(DT)
        const eye = setWalkView.mock.calls.at(-1)![0] as {
            x: number
            z: number
        }
        expect(Math.hypot(eye.x - c.pose.x, eye.z - c.pose.z)).toBeLessThan(0.6)
    })

    it('shows the parked carts and the driver on the map', async () => {
        await flow.explore()
        flow.openMap()
        expect(root.querySelectorAll('.rs-map-cart')).toHaveLength(2)
        key('KeyM')
        flow.enterCart(1)
        flow.setCartInput({ throttle: 1, steer: 0 })
        run(2)
        flow.setCartInput(null)
        flow.openMap()
        // The cart of the driver is the player arrow.
        expect(root.querySelectorAll('.rs-map-cart')).toHaveLength(1)
        const arrow = root.querySelector<HTMLElement>('.rs-map-player')!
        expect(arrow.hidden).toBe(false)
        // Its front faces -z, which is north: the arrow points up.
        expect(arrow.style.transform).toContain('rotate(0.0deg)')
    })

    it('leaves the cart when the game goes to the title', async () => {
        await flow.explore()
        flow.enterCart(0)
        flow.setCartInput({ throttle: 1, steer: 0 })
        run(1)
        flow.showTitle()
        expect(flow.mode()).toBe('title')
        expect(flow.driving()).toBe(-1)
        expect(flow.carts[0].speed).toBe(0)
        expect(exploreHud.el.hasAttribute('data-driving')).toBe(false)
        // The title view is the walker again.
        expect(flow.listener()).toBe(flow.walker.eye)
        // No cart without the walk: enterCart needs explore mode.
        expect(flow.enterCart(0)).toBe(false)
    })
})

describe('drive input', () => {
    let canvas: HTMLCanvasElement
    let input: WalkInput
    const intent: DriveIntent = {
        throttle: 0,
        steer: 0,
        brake: false,
        yaw: 0,
        pitch: 0,
    }

    beforeEach(() => {
        canvas = document.createElement('canvas')
        Object.defineProperty(canvas, 'clientWidth', { value: 1000 })
        document.body.append(canvas)
        input = createWalkInput({ canvas })
        input.setEnabled(true)
    })

    afterEach(() => {
        input.dispose()
        canvas.remove()
    })

    it('maps the keys to the throttle, the steering and the handbrake', () => {
        key('KeyW')
        key('ArrowRight')
        input.readDrive(intent)
        expect(intent).toMatchObject({ throttle: 1, steer: 1, brake: false })
        key('KeyW', 'keyup')
        key('ArrowRight', 'keyup')
        key('ArrowDown')
        key('KeyA')
        key('Space')
        input.readDrive(intent)
        expect(intent).toMatchObject({ throttle: -1, steer: -1, brake: true })
        key('ArrowDown', 'keyup')
        key('KeyA', 'keyup')
        key('Space', 'keyup')
        key('KeyD')
        key('ArrowUp')
        input.readDrive(intent)
        expect(intent).toMatchObject({ throttle: 1, steer: 1, brake: false })
    })

    it('drives and steers with the joystick, and looks with a drag', () => {
        pointer(canvas, 'pointerdown', 100, 400, 1)
        pointer(window, 'pointermove', 100, 400 - STICK_RADIUS, 1)
        input.readDrive(intent)
        expect(intent.throttle).toBeCloseTo(1, 6)
        expect(intent.steer).toBeCloseTo(0, 6)
        // Down and to the right: brake or reverse, steer right.
        pointer(
            window,
            'pointermove',
            100 + STICK_RADIUS,
            400 + STICK_RADIUS,
            1
        )
        input.readDrive(intent)
        expect(intent.throttle).toBeLessThan(-0.6)
        expect(intent.steer).toBeGreaterThan(0.6)
        // A drag on the right turns the view, not the cart.
        pointer(canvas, 'pointerdown', 800, 300, 2)
        pointer(window, 'pointermove', 840, 290, 2)
        input.readDrive(intent)
        expect(intent.yaw).toBeGreaterThan(0)
        expect(intent.pitch).toBeGreaterThan(0)
        input.readDrive(intent)
        expect(intent.yaw).toBe(0)
        pointer(window, 'pointerup', 0, 0, 1)
        input.readDrive(intent)
        expect(intent.throttle).toBe(0)
        expect(intent.steer).toBe(0)
    })

    it('releases every control on blur, a hidden page and when it is off', () => {
        const hold = () => {
            key('KeyW')
            key('KeyD')
            key('Space')
            input.setBrake(true)
            pointer(canvas, 'pointerdown', 100, 400, 1)
            pointer(window, 'pointermove', 140, 360, 1)
        }
        const expectFree = () => {
            input.readDrive(intent)
            expect(intent).toMatchObject({
                throttle: 0,
                steer: 0,
                brake: false,
            })
        }
        hold()
        input.readDrive(intent)
        expect(intent.brake).toBe(true)
        window.dispatchEvent(new Event('blur'))
        expectFree()

        hold()
        Object.defineProperty(document, 'visibilityState', {
            value: 'hidden',
            configurable: true,
        })
        document.dispatchEvent(new Event('visibilitychange'))
        Object.defineProperty(document, 'visibilityState', {
            value: 'visible',
            configurable: true,
        })
        expectFree()

        hold()
        input.setEnabled(false)
        expectFree()
        input.setEnabled(true)
        expectFree()

        // The touch brake alone, and its release.
        input.setBrake(true)
        input.readDrive(intent)
        expect(intent.brake).toBe(true)
        input.setBrake(false)
        expectFree()
        // Off: the brake button does nothing.
        input.setEnabled(false)
        input.setBrake(true)
        input.setEnabled(true)
        expectFree()
    })
})

describe('explore HUD for the carts', () => {
    let root: HTMLElement
    let hud: ExploreHud

    beforeEach(() => {
        root = document.createElement('div')
        document.body.append(root)
        hud = createExploreHud(root)
    })

    afterEach(() => {
        hud.dispose()
        root.remove()
    })

    it('shows the cart prompt in the style of the tee prompt', () => {
        const prompt = root.querySelector<HTMLElement>('.rs-cart-prompt')!
        expect(prompt.hidden).toBe(true)
        expect(prompt.classList.contains('rs-tee')).toBe(true)
        const drive = vi.fn()
        hud.onDrive(drive)
        hud.showCart(true)
        expect(prompt.hidden).toBe(false)
        expect(hud.el.hasAttribute('data-cart')).toBe(true)
        prompt.querySelector<HTMLElement>('.rs-cart-drive')!.click()
        expect(drive).toHaveBeenCalledTimes(1)
        hud.showCart(false)
        expect(prompt.hidden).toBe(true)
        expect(hud.el.hasAttribute('data-cart')).toBe(false)
    })

    it('shows the speed, the hints and the buttons of the driver', () => {
        const speed = root.querySelector<HTMLElement>('.rs-speed')!
        const buttons = root.querySelector<HTMLElement>('.rs-drive-btns')!
        expect(speed.hidden).toBe(true)
        expect(buttons.hidden).toBe(true)
        hud.setDriving(true)
        expect(speed.hidden).toBe(false)
        expect(buttons.hidden).toBe(false)
        hud.setSpeed(31.6)
        expect(speed.textContent).toBe('32km/h')
        expect(speed.getAttribute('aria-label')).toBe('Speed 32 km/h')
        hud.setSpeed(-4.2)
        expect(root.querySelector('.rs-speed-value')!.textContent).toBe('4')
        const exit = vi.fn()
        const view = vi.fn()
        hud.onExit(exit)
        hud.onView(view)
        root.querySelector<HTMLElement>('.rs-exit')!.click()
        root.querySelector<HTMLElement>('.rs-view')!.click()
        expect(exit).toHaveBeenCalledTimes(1)
        expect(view).toHaveBeenCalledTimes(1)
        hud.setChase(true)
        expect(
            root.querySelector('.rs-view')!.getAttribute('aria-pressed')
        ).toBe('true')
        expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    })

    it('releases the brake button when the driver HUD goes', () => {
        const held: boolean[] = []
        hud.onBrake((v) => held.push(v))
        hud.setDriving(true)
        const brake = root.querySelector<HTMLElement>('.rs-brake')!
        pointer(brake, 'pointerdown', 1, 1, 3)
        expect(held).toEqual([true])
        // Another pointer does not release it.
        pointer(brake, 'pointerup', 1, 1, 4)
        expect(held).toEqual([true])
        hud.setDriving(false)
        expect(held).toEqual([true, false])
        expect(brake.hasAttribute('data-held')).toBe(false)
        hud.setDriving(true)
        pointer(brake, 'pointerdown', 1, 1, 5)
        pointer(brake, 'pointercancel', 1, 1, 5)
        expect(held).toEqual([true, false, true, false])
    })

    it('shows the key of the play button', () => {
        const info = {
            number: 2,
            name: 'Bay',
            par: 4,
            lengthM: 300,
            round: false,
        }
        hud.showTee(info)
        expect(text(root, '.rs-tee-play')).toBe('Play holeE')
        hud.showTee({ ...info, key: 'Enter' })
        expect(text(root, '.rs-tee-play')).toBe('Play holeEnter')
    })
})

describe('island map with carts', () => {
    it('draws an icon for each parked cart', () => {
        const map = createIslandMap(island)
        document.body.append(map.el)
        map.render()
        map.setCarts([
            { x: 0, z: 0 },
            { x: 100, z: -50 },
        ])
        const icons = map.el.querySelectorAll<HTMLElement>('.rs-map-cart')
        expect(icons).toHaveLength(2)
        const t = map.transform()!
        const m = t.toMap(100, -50)
        expect(icons[1].style.transform).toContain(
            `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`
        )
        map.setCarts([])
        expect(map.el.querySelectorAll('.rs-map-cart')).toHaveLength(0)
        map.dispose()
    })
})

/** A stand-in for an AudioContext: every node and method exists and does
 *  nothing. It records the calls by name. */
function fakeContext(calls: string[], now = { t: 0 }): AudioContext {
    const make = (name: string): unknown =>
        new Proxy(function () {}, {
            get(_t, prop) {
                if (typeof prop !== 'string' || prop === 'then') {
                    return undefined
                }
                switch (prop) {
                    case 'value':
                        return 0
                    case 'currentTime':
                        return now.t
                    case 'sampleRate':
                        return 2000
                    case 'state':
                        return 'running'
                    case 'createStereoPanner':
                        return undefined
                    case 'createBuffer':
                        return (_c: number, n: number) => ({
                            getChannelData: () => new Float32Array(n),
                        })
                    case 'connect':
                        return (dest: unknown) => dest
                    case 'resume':
                    case 'suspend':
                    case 'close':
                        return () => Promise.resolve()
                }
                return make(prop)
            },
            set: () => true,
            apply() {
                calls.push(name)
                return make(name)
            },
        })
    return make('ctx') as AudioContext
}

describe('cart sound', () => {
    it('raises the pitch of the motor with the speed', () => {
        expect(motorPitch(0)).toBeLessThan(120)
        expect(motorPitch(1)).toBeGreaterThan(400)
        for (let s = 0; s < 0.85; s += 0.1) {
            expect(motorPitch(s + 0.1)).toBeGreaterThan(motorPitch(s))
            expect(motorLevel(s + 0.1)).toBeGreaterThan(motorLevel(s))
        }
        // Soft: far below the level of an effect.
        expect(motorLevel(1)).toBeLessThan(0.03)
        expect(motorPitch(5)).toBe(motorPitch(1))
    })

    it('has tyre noise on gravel and sand, and almost none on lawn', () => {
        expect(tyreLevel(0, 1)).toBe(0)
        expect(tyreLevel(1, 0)).toBe(0)
        expect(tyreLevel(1, 1)).toBeGreaterThan(tyreLevel(1, 0.1) * 5)
        expect(tyreLevel(1, 1)).toBeGreaterThan(tyreLevel(0.3, 1))
        expect(tyreLevel(1, 1)).toBeLessThan(0.08)
    })

    it('runs two voices and plays a creak', () => {
        const calls: string[] = []
        const now = { t: 0 }
        const ctx = fakeContext(calls, now)
        const sound = createCartSound(
            ctx,
            ctx as unknown as AudioNode,
            () => 0.5
        )
        expect(calls.filter((c) => c === 'createOscillator')).toHaveLength(3)
        expect(calls).toContain('createBufferSource')
        sound.set(true, 0.6, 1)
        const before = calls.length
        sound.tick(0)
        expect(calls.slice(before)).toContain('setTargetAtTime')
        // Not on every frame.
        const mid = calls.length
        sound.tick(0.01)
        expect(calls.length).toBe(mid)
        sound.tick(0.1)
        expect(calls.length).toBeGreaterThan(mid)
        const pre = calls.length
        sound.creak(1, 0.8)
        expect(calls.slice(pre)).toContain('createOscillator')
        const none = calls.length
        sound.creak(1, 0)
        expect(calls.length).toBe(none)
        expect(() => sound.dispose()).not.toThrow()
    })

    it('is safe through the game audio, with and without Web Audio', () => {
        const silent = createAudio({})
        expect(() => {
            silent.setCart(true, 0.5, 0.5)
            silent.cartCreak(1)
            silent.update()
            silent.setCart(false, 0, 0)
        }).not.toThrow()
        silent.dispose()

        const calls: string[] = []
        const audio = createAudio({ createContext: () => fakeContext(calls) })
        audio.unlock()
        audio.setScene('explore')
        audio.update()
        // No cart voices before the first drive.
        const idle = calls.filter((c) => c === 'createOscillator').length
        audio.setCart(true, 0.5, 1)
        audio.update()
        expect(
            calls.filter((c) => c === 'createOscillator').length
        ).toBeGreaterThanOrEqual(idle + 3)
        audio.cartCreak(0.7)
        audio.setCart(false, 0, 0)
        audio.update()
        audio.dispose()
    })
})
