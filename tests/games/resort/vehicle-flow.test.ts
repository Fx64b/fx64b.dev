import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    type GameAudio,
    createAudio,
    freewheelRate,
    planeWindLevel,
    vehicleMotorLevel,
    vehiclePitch,
} from '../../../games/resort/src/audio'
import type {
    Phase,
    RoundController,
} from '../../../games/resort/src/game/controller'
import { type Flow, createFlow } from '../../../games/resort/src/game/flow'
import {
    type Activity,
    PRIORITY,
    type Prompt,
} from '../../../games/resort/src/game/interact'
import type { Round } from '../../../games/resort/src/game/round'
import {
    type KeyValueStore,
    createStorage,
} from '../../../games/resort/src/game/storage'
import {
    type Plane,
    type VehicleScene,
    createIntent,
} from '../../../games/resort/src/game/vehicles'
import {
    FLIGHT_MOUSE_PX,
    type WalkInput,
    createWalkInput,
} from '../../../games/resort/src/input/walk'
import type { Renderer } from '../../../games/resort/src/render'
import type { IslandData } from '../../../games/resort/src/shared/island'
import {
    type ExploreHud,
    type Hud,
    RIDE_HINTS,
    type Screens,
    createExploreHud,
    createHud,
    createIslandMap,
    createScreens,
} from '../../../games/resort/src/ui'
import { LAND_Y, PIER_Y, testGround, testIsland } from './islandFixture'

/** The test island with a cart, two bikes in a rack, a jetski beside the
 *  pier and the seaplane at the end of the pier. */
const island: IslandData = {
    ...testIsland(),
    vehicles: [
        { kind: 'cart', position: { x: -30, y: LAND_Y, z: 20 }, heading: 0 },
        { kind: 'bike', position: { x: -15, y: LAND_Y, z: 45 }, heading: 0 },
        { kind: 'bike', position: { x: -15, y: LAND_Y, z: 45.7 }, heading: 0 },
        { kind: 'jetski', position: { x: 4, y: 0, z: -170 }, heading: 0 },
        { kind: 'plane', position: { x: 9, y: 0, z: -184 }, heading: 0 },
    ],
}
const CART = 0
const BIKE = 1
const JETSKI = 3
const PLANE = 4
const ground = testGround()
const DT = 1 / 60

function memory(): KeyValueStore {
    const map = new Map<string, string>()
    return {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => void map.set(k, v),
    }
}

function fakeController(): RoundController {
    let finishCb: ((r: Round) => void) | null = null
    let phase: Phase['name'] = 'idle'
    return {
        startRound() {
            phase = 'aim'
        },
        onFinish(cb) {
            finishCb = cb
        },
        stop() {
            phase = 'idle'
            void finishCb
        },
        setPaused() {},
        setContext() {},
        step() {},
        round: () => null,
        phase: () => phase,
        shoot() {},
    }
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

function text(root: ParentNode, sel: string): string {
    return (
        root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    )
}

describe('vehicles in the game flow', () => {
    let root: HTMLElement
    let canvas: HTMLCanvasElement
    let hud: Hud
    let exploreHud: ExploreHud
    let screens: Screens
    let walkInput: WalkInput
    let audio: ReturnType<typeof fakeAudio>
    let setWalkView: ReturnType<typeof vi.fn>
    let scene: {
        [K in keyof VehicleScene]: ReturnType<typeof vi.fn>
    }
    let fades: number
    let flow: Flow

    function run(seconds: number): void {
        for (let t = 0; t < seconds; t += DT) {
            flow.step(DT)
        }
    }
    const card = () =>
        exploreHud.el.querySelector<HTMLElement>('.rs-cart-prompt')!
    const notice = () => exploreHud.el.querySelector<HTMLElement>('.rs-notice')!

    beforeEach(() => {
        root = document.createElement('div')
        canvas = document.createElement('canvas')
        document.body.append(canvas, root)
        hud = createHud(root)
        exploreHud = createExploreHud(root)
        screens = createScreens(root)
        walkInput = createWalkInput({ canvas })
        audio = fakeAudio()
        setWalkView = vi.fn()
        scene = {
            setVehicles: vi.fn(),
            setRider: vi.fn(),
            setCameraRoll: vi.fn(),
        }
        fades = 0
        flow = createFlow({
            island,
            ground,
            renderer: {
                setMode: vi.fn(),
                setWalkView,
                setCarts: vi.fn(),
                camera: { position: { x: 0, y: 5, z: 0 } },
            } as unknown as Renderer,
            hud,
            exploreHud,
            screens,
            map: createIslandMap(island),
            fader: {
                run: (action) => {
                    fades++
                    action()
                    return Promise.resolve()
                },
                busy: () => false,
            },
            walkInput,
            audio: audio.audio,
            storage: createStorage(memory()),
            controller: fakeController(),
            vehicleScene: scene as unknown as VehicleScene,
            today: () => '2026-12-05',
        })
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

    it('makes every vehicle of the island and gives them to the scene', () => {
        expect(flow.vehicles.map((v) => v.kind)).toEqual([
            'cart',
            'bike',
            'bike',
            'jetski',
            'plane',
        ])
        expect(flow.carts).toHaveLength(1)
        expect(scene.setVehicles).toHaveBeenCalledWith(flow.vehicles)
        expect(flow.vehicles[JETSKI].pose.y).toBeCloseTo(0, 0)
    })

    it('shows a prompt for each kind and gets in with E', async () => {
        await flow.explore()
        flow.teleport(-16.5, 44, 0)
        expect(flow.vehiclePrompt()).toBe(BIKE)
        expect(flow.cartPrompt()).toBe(-1)
        expect(card().hidden).toBe(false)
        expect(text(card(), '.rs-tee-title')).toBe('Rental bike')
        expect(text(card(), '.rs-cart-drive')).toBe('RideE')
        // The pier beside the jetski.
        flow.teleport(1, -170, 0)
        expect(flow.vehiclePrompt()).toBe(JETSKI)
        expect(text(card(), '.rs-tee-title')).toBe('Jetski')
        // The end of the pier: the seaplane.
        flow.teleport(1, -186, 0)
        expect(flow.vehiclePrompt()).toBe(PLANE)
        expect(text(card(), '.rs-tee-title')).toBe('Seaplane')
        expect(text(card(), '.rs-cart-drive')).toBe('FlyE')
        key('KeyE')
        expect(flow.riding()).toBe(PLANE)
        expect(flow.driving()).toBe(-1)
        expect(card().hidden).toBe(true)
        expect(exploreHud.el.getAttribute('data-ride')).toBe('plane')
        expect(text(exploreHud.el, '.rs-drive-hint')).toBe(RIDE_HINTS.plane)
        expect(scene.setRider).toHaveBeenLastCalledWith(PLANE, false)
        // A click on the button works too.
        flow.exitVehicle()
        flow.teleport(-28.5, 21, 0)
        expect(flow.cartPrompt()).toBe(0)
        card().querySelector<HTMLElement>('.rs-cart-drive')!.click()
        expect(flow.riding()).toBe(CART)
        expect(flow.driving()).toBe(0)
    })

    it('rides a bike with the keys and gets off beside it', async () => {
        await flow.explore()
        expect(flow.enterVehicle(BIKE)).toBe(true)
        expect(flow.enterVehicle(CART)).toBe(false)
        const bike = flow.vehicles[BIKE]
        key('KeyW')
        run(5)
        expect(bike.pose.x).toBeGreaterThan(0)
        expect(bike.groundSpeed).toBeCloseTo(5.6, 1)
        expect(Number(text(exploreHud.el, '.rs-speed-value'))).toBe(20)
        // The seated view is at the head of the rider.
        const [eye] = setWalkView.mock.calls.at(-1)! as [{ y: number }]
        expect(eye.y).toBeCloseTo(LAND_Y + 1.58, 1)
        const snd = audio.calls.filter((x) => x.name === 'setVehicle').at(-1)!
        expect(snd.args[0]).toBe('bike')
        expect(snd.args[1]).toBeGreaterThan(0.7)
        expect(audio.calls.some((x) => x.name === 'footstep')).toBe(false)
        // E at speed: the bike brakes, then the rider stands beside it.
        key('KeyE')
        expect(flow.riding()).toBe(BIKE)
        run(1.5)
        key('KeyW', 'keyup')
        expect(flow.riding()).toBe(-1)
        const st = flow.walker.state
        const d = Math.hypot(st.x - bike.pose.x, st.z - bike.pose.z)
        expect(d).toBeGreaterThan(0.7)
        expect(d).toBeLessThan(1.6)
        expect(flow.world.obstacles.hits(st.x, st.z, 0.35)).toBe(false)
        expect(exploreHud.el.hasAttribute('data-ride')).toBe(false)
        expect(
            audio.calls.filter((x) => x.name === 'setVehicle').at(-1)!.args[0]
        ).toBeNull()
        // The bike keeps its place, and the prompt is back.
        expect(flow.vehiclePrompt()).toBe(BIKE)
        const x = bike.pose.x
        flow.showTitle()
        await flow.explore()
        expect(bike.pose.x).toBe(x)
    })

    it('rides the jetski: no exit at sea, an exit on the dock', async () => {
        await flow.explore()
        flow.teleport(1, -170, 0)
        key('KeyE')
        expect(flow.riding()).toBe(JETSKI)
        const ski = flow.vehicles[JETSKI]
        // The chase view by default.
        expect(flow.views.jetski.chase).toBe(true)
        flow.setVehicleInput({ throttle: 1, steer: 0 })
        run(4)
        expect(ski.pose.x).toBeGreaterThan(30)
        expect(ski.groundSpeed).toBeGreaterThan(10)
        flow.setVehicleInput({ throttle: 0, steer: 0 })
        // E at sea: the jetski brakes, then a message, and no exit.
        key('KeyE')
        run(4)
        expect(flow.riding()).toBe(JETSKI)
        expect(notice().hidden).toBe(false)
        expect(notice().textContent).toMatch(/dock/)
        // Back beside the pier: the rider gets out on the deck.
        ski.place(4, -175, Math.PI)
        key('KeyE')
        expect(flow.riding()).toBe(-1)
        const st = flow.walker.state
        expect(st.y).toBe(PIER_Y)
        expect(Math.abs(st.x)).toBeLessThanOrEqual(1.5)
        expect(ski.pose).toMatchObject({ x: 4, z: -175 })
        // At the beach: the rider stands in the shallow water.
        ski.place(60, 155, -Math.PI / 2)
        flow.enterVehicle(JETSKI)
        key('KeyE')
        expect(flow.riding()).toBe(-1)
        expect(flow.walker.state.y).toBeCloseTo(-0.3, 6)
    })

    it('flies the seaplane: throttle, take-off, HUD, and no exit in the air', async () => {
        await flow.explore()
        flow.enterVehicle(PLANE)
        const plane = flow.vehicles[PLANE] as Plane
        expect(text(exploreHud.el, '.rs-alt')).toBe('0m')
        expect(text(exploreHud.el, '.rs-thr')).toBe('0% power')
        expect(
            exploreHud.el.querySelector<HTMLElement>('.rs-flight')!.hidden
        ).toBe(false)
        // W opens the throttle and it stays open.
        key('KeyW')
        run(2)
        key('KeyW', 'keyup')
        expect(plane.hud.throttle).toBe(1)
        expect(text(exploreHud.el, '.rs-thr')).toBe('100% power')
        // The arrow keys are the stick: up climbs.
        run(11)
        expect(plane.speed).toBeGreaterThan(22)
        key('ArrowUp')
        run(8)
        expect(plane.airborne).toBe(true)
        expect(plane.pose.y).toBeGreaterThan(15)
        expect(Number(text(exploreHud.el, '.rs-alt .rs-speed-value'))).toBe(
            Math.round(plane.pose.y)
        )
        expect(Number(text(exploreHud.el, '.rs-speed-value'))).toBeGreaterThan(
            100
        )
        key('ArrowUp', 'keyup')
        // The cockpit view takes the bank of the plane.
        key('KeyC')
        expect(flow.views.plane.chase).toBe(false)
        expect(scene.setRider).toHaveBeenLastCalledWith(PLANE, true)
        key('ArrowRight')
        run(2)
        key('ArrowRight', 'keyup')
        expect(plane.pose.roll).toBeGreaterThan(0.5)
        expect(scene.setCameraRoll.mock.calls.at(-1)![0]).toBeCloseTo(
            plane.pose.roll,
            6
        )
        const snd = audio.calls.filter((x) => x.name === 'setVehicle').at(-1)!
        expect(snd.args[0]).toBe('plane')
        expect(snd.args[1]).toBeCloseTo(1, 6)
        expect(snd.args[3]).toBeGreaterThan(0.4)
        // E in the air: a message, the pilot stays.
        key('KeyE')
        expect(flow.riding()).toBe(PLANE)
        expect(notice().textContent).toMatch(/Land on the water/)
        // Under the pause menu the plane waits in the air.
        const y = plane.pose.y
        const x = plane.pose.x
        flow.openPause()
        run(2)
        expect(plane.pose.x).toBe(x)
        expect(plane.pose.y).toBe(y)
        expect(plane.airborne).toBe(true)
        screens.hide()
        run(0.5)
        expect(plane.pose.x).not.toBe(x)
    })

    it('puts the seaplane back at its mooring after a touch of the land', async () => {
        await flow.explore()
        flow.enterVehicle(PLANE)
        const plane = flow.vehicles[PLANE] as Plane
        // Low over the sea, toward the land.
        plane.place(0, 190, -Math.PI / 2)
        plane.launch(1.5, 40)
        const before = fades
        const splash = audio.calls.filter(
            (x) => x.name === 'vehicleBump'
        ).length
        run(3)
        expect(plane.resets).toBe(1)
        expect(fades).toBe(before + 1)
        expect(flow.riding()).toBe(PLANE)
        expect(plane.down).toBe(false)
        expect(plane.airborne).toBe(false)
        expect(plane.pose).toMatchObject({ x: 9, z: -184 })
        expect(plane.hud.throttle).toBe(0)
        expect(notice().textContent).toMatch(/mooring/)
        expect(audio.calls.filter((x) => x.name === 'vehicleBump').length).toBe(
            splash + 1
        )
        // The pilot gets out on the pier.
        key('KeyE')
        expect(flow.riding()).toBe(-1)
        expect(flow.walker.state.y).toBe(PIER_Y)
        // From the air, the title puts the plane back too.
        flow.enterVehicle(PLANE)
        plane.launch(120, 45)
        flow.showTitle()
        expect(flow.riding()).toBe(-1)
        expect(plane.airborne).toBe(false)
        expect(plane.pose).toMatchObject({ x: 9, z: -184 })
        expect(flow.walker.state.y).toBe(PIER_Y)
    })

    it('sets the throttle with the touch slider and releases it with the HUD', async () => {
        await flow.explore()
        flow.enterVehicle(PLANE)
        const plane = flow.vehicles[PLANE]
        const slider = exploreHud.el.querySelector<HTMLElement>('.rs-throttle')!
        expect(slider.hidden).toBe(false)
        const track = slider.firstElementChild as HTMLElement
        track.getBoundingClientRect = () =>
            ({ top: 100, height: 200, left: 0, width: 8 }) as DOMRect
        const ev = (type: string, y: number) => {
            const e = new MouseEvent(type, {
                clientY: y,
                bubbles: true,
                cancelable: true,
            })
            Object.defineProperty(e, 'pointerId', { value: 7 })
            slider.dispatchEvent(e)
        }
        ev('pointerdown', 150)
        expect(plane.hud.throttle).toBeCloseTo(0.75, 6)
        ev('pointermove', 400)
        expect(plane.hud.throttle).toBe(0)
        ev('pointermove', 100)
        ev('pointerup', 100)
        ev('pointermove', 300)
        expect(plane.hud.throttle).toBe(1)
        flow.step(DT)
        expect(slider.getAttribute('aria-valuenow')).toBe('100')
        flow.exitVehicle()
        expect(slider.hidden).toBe(true)
    })

    it('shows all parked vehicles on the map, and the rider as the arrow', async () => {
        await flow.explore()
        flow.openMap()
        expect(root.querySelectorAll('.rs-map-cart')).toHaveLength(5)
        expect(root.querySelectorAll('.rs-map-bike')).toHaveLength(2)
        expect(root.querySelectorAll('.rs-map-jetski')).toHaveLength(1)
        expect(root.querySelectorAll('.rs-map-plane')).toHaveLength(1)
        screens.hide()
        flow.enterVehicle(PLANE)
        flow.openMap()
        expect(root.querySelectorAll('.rs-map-plane')).toHaveLength(0)
        expect(root.querySelector<HTMLElement>('.rs-map-player')!.hidden).toBe(
            false
        )
    })

    it('places and adds vehicles for the debug hook', async () => {
        await flow.explore()
        expect(flow.placeVehicle('bike', -80, 0, 1)).toBe(BIKE)
        expect(flow.vehicles[BIKE].pose).toMatchObject({
            x: -80,
            z: 0,
            heading: 1,
        })
        expect(flow.placeVehicle('bike', -90, 0, 1, 2)).toBe(2)
        // A wrong kind for the index: a new vehicle.
        const n = flow.placeVehicle('jetski', 60, 180, 0, CART)
        expect(n).toBe(5)
        expect(flow.vehicles).toHaveLength(6)
        expect(scene.setVehicles).toHaveBeenCalledTimes(2)
        expect(flow.enterVehicle(n)).toBe(true)
    })

    it('takes prompts from other providers: priority, keys and riders', async () => {
        await flow.explore()
        const ran = vi.fn()
        const second = vi.fn()
        const talk: Prompt = {
            id: 'talk:mara',
            title: 'Mara',
            subtitle: 'Harbor market',
            eyebrow: 'Citizen',
            action: 'Talk',
            priority: PRIORITY.talk,
            distance: 0,
            run: ran,
            secondary: { label: 'Wave', key: 'G', code: 'KeyG', run: second },
        }
        const off = flow.interactions.register((ctx) => {
            const d = Math.hypot(ctx.x + 16.5, ctx.z - 44)
            if (d > (ctx.isCurrent(talk.id) ? 3.2 : 2.6)) {
                return null
            }
            talk.distance = d
            return talk
        })
        // Beside the bike and the person: the talk has the higher priority.
        flow.teleport(-16.5, 44, 0)
        expect(flow.prompt()).toBe(talk)
        expect(flow.vehiclePrompt()).toBe(-1)
        expect(text(card(), '.rs-tee-title')).toBe('Mara')
        expect(text(card(), '.fw-eyebrow')).toBe('Citizen')
        expect(text(card(), '.rs-tee-facts')).toBe('Harbor market')
        expect(text(card(), '.rs-cart-drive')).toBe('TalkE')
        expect(text(card(), '.rs-prompt-second')).toBe('WaveG')
        key('KeyE')
        key('Enter')
        expect(ran).toHaveBeenCalledTimes(2)
        expect(flow.riding()).toBe(-1)
        key('KeyG')
        card().querySelector<HTMLElement>('.rs-prompt-second')!.click()
        expect(second).toHaveBeenCalledTimes(2)
        // Not under a menu.
        flow.openPause()
        key('KeyE')
        expect(ran).toHaveBeenCalledTimes(2)
        screens.hide()
        // A rider does not get the prompt (it is not made for riders).
        flow.enterVehicle(BIKE)
        expect(flow.prompt()).toBeNull()
        expect(card().hidden).toBe(true)
        flow.exitVehicle()
        expect(flow.prompt()).toBe(talk)
        off()
        flow.step(DT)
        expect(flow.vehiclePrompt()).toBe(BIKE)
        expect(
            card().querySelector<HTMLElement>('.rs-prompt-second')!.hidden
        ).toBe(true)
    })

    it('offers the hole to a bike rider beside a tee box, with Enter', async () => {
        await flow.explore()
        const b = island.holes[0].teeBox
        // 3 m to the side of the box (its half width is 4 m).
        const x = b.center.x - Math.sin(b.heading) * 7
        const z = b.center.z + Math.cos(b.heading) * 7
        flow.placeVehicle('bike', x, z, b.heading, BIKE)
        flow.enterVehicle(BIKE)
        flow.step(DT)
        expect(flow.teeIndex()).toBe(0)
        expect(text(exploreHud.el, '.rs-tee-play')).toBe('Play holeEnter')
        key('Enter')
        await Promise.resolve()
        expect(flow.mode()).toBe('golf')
        expect(flow.riding()).toBe(-1)
    })

    it('runs an activity: it owns the frame until it ends', async () => {
        await flow.explore()
        flow.teleport(-60, -60, 0)
        const log: string[] = []
        let steps = 0
        const activity: Activity = {
            id: 'archery',
            start: () => log.push('start'),
            step: () => void steps++,
            stop: () => log.push('stop'),
            setPaused: (p) => log.push(p ? 'pause' : 'resume'),
            exitSpot: () => ({ x: -70, z: -70, yaw: 1 }),
        }
        flow.enterVehicle(BIKE)
        await flow.startActivity(activity)
        expect(flow.mode()).toBe('activity')
        expect(flow.activity()).toBe(activity)
        expect(flow.riding()).toBe(-1)
        expect(log).toEqual(['start'])
        expect(exploreHud.el.hasAttribute('data-hidden')).toBe(true)
        expect(walkInput.isEnabled()).toBe(false)
        const views = setWalkView.mock.calls.length
        run(0.5)
        const first = steps
        expect(first).toBeGreaterThanOrEqual(30)
        // The flow does not set the camera: the activity does.
        expect(setWalkView.mock.calls.length).toBe(views)
        // A second activity cannot start; no vehicle; no prompt keys.
        await flow.startActivity({ ...activity, id: 'other' })
        expect(flow.activity()).toBe(activity)
        expect(flow.enterVehicle(BIKE)).toBe(false)
        // Escape opens the pause menu: the activity waits.
        key('Escape')
        expect(screens.current()).toBe('pause')
        run(0.2)
        expect(steps).toBe(first)
        expect(log).toEqual(['start', 'pause'])
        screens.hide()
        run(0.1)
        expect(log).toEqual(['start', 'pause', 'resume'])
        expect(steps).toBeGreaterThan(first + 4)
        await flow.endActivity()
        expect(log).toEqual(['start', 'pause', 'resume', 'stop'])
        expect(flow.mode()).toBe('explore')
        expect(flow.activity()).toBeNull()
        expect(flow.walker.state.x).toBeCloseTo(-70, 6)
        expect(flow.walker.state.yaw).toBeCloseTo(1, 6)
        expect(exploreHud.el.hasAttribute('data-hidden')).toBe(false)
        flow.step(DT)
        expect(walkInput.isEnabled()).toBe(true)
        // The title also ends an activity, once.
        await flow.startActivity(activity)
        flow.showTitle()
        expect(flow.mode()).toBe('title')
        expect(log.filter((x) => x === 'stop')).toHaveLength(2)
        expect(flow.activity()).toBeNull()
    })
})

describe('vehicle input', () => {
    let canvas: HTMLCanvasElement
    let input: WalkInput
    const intent = createIntent()

    beforeEach(() => {
        canvas = document.createElement('canvas')
        document.body.append(canvas)
        input = createWalkInput({ canvas })
        input.setEnabled(true)
    })

    afterEach(() => {
        input.dispose()
        canvas.remove()
    })

    it('reads a bike and a jetski as a cart', () => {
        key('KeyW')
        key('ArrowRight')
        intent.elevator = 5
        input.readVehicle(intent, 'bike', DT)
        expect(intent).toMatchObject({ throttle: 1, steer: 1, elevator: 0 })
        key('ArrowUp')
        input.readVehicle(intent, 'jetski', DT)
        expect(intent.throttle).toBe(1)
        expect(intent.elevator).toBe(0)
    })

    it('maps the keys of the seaplane: W/S throttle, arrows stick, A/D rudder', () => {
        key('KeyW')
        key('ArrowUp')
        key('KeyD')
        input.readVehicle(intent, 'plane', DT)
        expect(intent).toMatchObject({ throttle: 1, elevator: 1, steer: 1 })
        key('KeyW', 'keyup')
        key('KeyD', 'keyup')
        key('ArrowUp', 'keyup')
        key('KeyS')
        key('ArrowDown')
        key('ArrowLeft')
        key('Space')
        input.readVehicle(intent, 'plane', DT)
        expect(intent).toMatchObject({
            throttle: -1,
            elevator: -1,
            steer: -1,
            brake: true,
        })
        window.dispatchEvent(new Event('blur'))
        input.readVehicle(intent, 'plane', DT)
        expect(intent).toMatchObject({
            throttle: 0,
            elevator: 0,
            steer: 0,
            brake: false,
        })
    })

    it('uses the mouse as a stick that goes back to the centre', () => {
        const drag = (type: string, x: number, y: number) => {
            const e = new MouseEvent(type, {
                clientX: x,
                clientY: y,
                bubbles: true,
                cancelable: true,
            })
            Object.defineProperty(e, 'pointerId', { value: 1 })
            Object.defineProperty(e, 'pointerType', { value: 'mouse' })
            ;(type === 'pointerdown' ? canvas : window).dispatchEvent(e)
        }
        input.setFlight(true)
        drag('pointerdown', 300, 300)
        drag('pointermove', 300 + FLIGHT_MOUSE_PX / 2, 300 - FLIGHT_MOUSE_PX)
        input.readVehicle(intent, 'plane', DT)
        // Right is roll right, up is climb; no look change.
        expect(intent.steer).toBeCloseTo(0.5, 6)
        expect(intent.elevator).toBeCloseTo(1, 6)
        expect(intent.yaw).toBe(0)
        // The mouse stops: the stick goes back.
        for (let t = 0; t < 2; t += DT) {
            input.readVehicle(intent, 'plane', DT)
        }
        expect(Math.abs(intent.steer)).toBeLessThan(0.01)
        expect(Math.abs(intent.elevator)).toBeLessThan(0.01)
        // Out of the plane the mouse looks again.
        input.setFlight(false)
        drag('pointermove', 400, 300)
        input.readVehicle(intent, 'bike', DT)
        expect(intent.yaw).toBeGreaterThan(0)
        // A menu releases the stick.
        input.setFlight(true)
        drag('pointermove', 600, 300)
        input.setEnabled(false)
        input.setEnabled(true)
        input.readVehicle(intent, 'plane', DT)
        expect(intent.steer).toBe(0)
    })
})

describe('vehicle sounds', () => {
    it('raises the pitch with the drive level', () => {
        for (const kind of ['jetski', 'plane'] as const) {
            expect(vehiclePitch(kind, 1)).toBeGreaterThan(
                vehiclePitch(kind, 0) * 1.8
            )
            expect(vehicleMotorLevel(kind, 1)).toBeGreaterThan(
                vehicleMotorLevel(kind, 0)
            )
            expect(vehicleMotorLevel(kind, 1)).toBeLessThan(0.08)
        }
        expect(vehiclePitch('bike', 1)).toBe(0)
        expect(freewheelRate(1)).toBeGreaterThan(freewheelRate(0.2) * 2)
        expect(planeWindLevel(1)).toBeGreaterThan(planeWindLevel(0.5) * 3)
        expect(planeWindLevel(0)).toBe(0)
    })

    it('is safe through the game audio without Web Audio', () => {
        const silent = createAudio({ createContext: () => null })
        expect(() => {
            silent.setVehicle('plane', 0.5, 0.5, 0.5)
            silent.vehicleBump('jetski', 1)
            silent.update()
            silent.setVehicle(null, 0, 0, 0)
            silent.update()
            silent.dispose()
        }).not.toThrow()
    })
})
