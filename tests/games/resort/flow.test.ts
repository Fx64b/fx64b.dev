import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GameAudio } from '../../../games/resort/src/audio'
import type {
    Phase,
    RoundController,
} from '../../../games/resort/src/game/controller'
import { type Flow, createFlow } from '../../../games/resort/src/game/flow'
import type { Round } from '../../../games/resort/src/game/round'
import {
    type KeyValueStore,
    createStorage,
} from '../../../games/resort/src/game/storage'
import { inTeeBox } from '../../../games/resort/src/game/walk'
import {
    type WalkInput,
    createWalkInput,
} from '../../../games/resort/src/input/walk'
import type { Renderer } from '../../../games/resort/src/render'
import type { HoleData } from '../../../games/resort/src/shared/hole'
import {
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

const island = testIsland()
const ground = testGround()

function memory(): KeyValueStore {
    const map = new Map<string, string>()
    return {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => void map.set(k, v),
    }
}

/** A stand-in for the golf controller: it records what the flow asks. */
function fakeController() {
    let finishCb: ((r: Round) => void) | null = null
    let round: Round | null = null
    let phase: Phase['name'] = 'idle'
    const started: { hole: HoleData; info: HoleInfo }[] = []
    const ctl: RoundController & {
        started: typeof started
        paused: boolean
        stops: number
        /** End the hole with this many strokes. */
        finish(strokes: number, holed?: boolean): void
    } = {
        started,
        paused: false,
        stops: 0,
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
            ctl.stops++
            phase = 'idle'
        },
        setPaused(p) {
            ctl.paused = p
        },
        setContext() {},
        step() {},
        round: () => round,
        phase: () => phase,
        shoot() {},
        finish(strokes, holed = true) {
            const r = round!
            r.stats.strokes = strokes
            r.stats.putts = 2
            r.holed = holed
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

function button(root: ParentNode, label: string): HTMLElement {
    const b = [...root.querySelectorAll<HTMLElement>('button')].find((x) =>
        x.textContent?.replace(/\s+/g, ' ').trim().startsWith(label)
    )
    if (!b) {
        throw new Error(`No button "${label}"`)
    }
    return b
}

/** Let the promise of a fade settle. */
async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) {
        await Promise.resolve()
    }
}

describe('game flow', () => {
    let root: HTMLElement
    let canvas: HTMLCanvasElement
    let hud: Hud
    let exploreHud: ExploreHud
    let screens: Screens
    let walkInput: WalkInput
    let ctl: ReturnType<typeof fakeController>
    let audio: ReturnType<typeof fakeAudio>
    let store: KeyValueStore
    let renderer: Renderer & { modes: string[] }
    let flow: Flow
    let date = '2026-12-05'

    function make(): Flow {
        const storage = createStorage(store)
        return createFlow({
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
            storage,
            controller: ctl,
            today: () => date,
        })
    }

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
        store = memory()
        date = '2026-12-05'
        const modes: string[] = []
        renderer = {
            modes,
            setMode: (m: string) => modes.push(m),
            setWalkView: vi.fn(),
            setCarts: vi.fn(),
            camera: { position: { x: 0, y: 5, z: 0 } },
        } as unknown as Renderer & { modes: string[] }
        flow = make()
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

    it('starts at the title and goes for a walk', async () => {
        expect(flow.mode()).toBe('title')
        expect(screens.current()).toBe('title')
        expect(walkInput.isEnabled()).toBe(false)
        button(root, 'Explore the island').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(screens.current()).toBe(null)
        flow.step(1 / 60)
        expect(walkInput.isEnabled()).toBe(true)
        expect(exploreHud.el.hasAttribute('data-hidden')).toBe(false)
        expect(renderer.modes.at(-1)).toBe('explore')
        expect(renderer.setWalkView).toHaveBeenCalled()
    })

    it('walks with the keys, plays footsteps and sets the sea level', async () => {
        await flow.explore()
        flow.teleport(0, 0, 0)
        flow.step(1 / 60)
        key('KeyW')
        for (let i = 0; i < 90; i++) {
            flow.step(1 / 60)
        }
        key('KeyW', 'keyup')
        expect(flow.walker.state.x).toBeGreaterThan(1.5)
        const steps = audio.calls.filter((c) => c.name === 'footstep')
        expect(steps.length).toBeGreaterThan(0)
        // The plaza is paved: stone steps.
        expect(steps[0].args[0]).toBe('stone')
        const shore = audio.calls.filter((c) => c.name === 'setShore')
        expect(shore.length).toBeGreaterThan(0)
        expect(text(exploreHud.el, '.rs-place-name')).toBe('Plaza')
    })

    it('shows the tee prompt on a tee box and starts the hole', async () => {
        await flow.explore()
        const t1 = island.holes[0].teeBox.center
        flow.teleport(t1.x, t1.z, 0)
        expect(flow.teeIndex()).toBe(0)
        const tee = exploreHud.el.querySelector<HTMLElement>('.rs-tee')!
        expect(tee.hidden).toBe(false)
        expect(text(tee, '.rs-tee-title')).toBe('Hole 1 - Test 1')
        expect(text(tee, '.rs-tee-facts')).toMatch(/^Par 4 - \d+ yd$/)
        expect(tee.querySelector<HTMLElement>('.rs-tee-round')!.hidden).toBe(
            false
        )

        const t4 = island.holes[3].teeBox.center
        flow.teleport(t4.x, t4.z, 0)
        expect(flow.teeIndex()).toBe(3)
        expect(tee.querySelector<HTMLElement>('.rs-tee-round')!.hidden).toBe(
            true
        )
        key('KeyR')
        await settle()
        expect(flow.mode()).toBe('explore')

        key('KeyE')
        await settle()
        expect(flow.mode()).toBe('golf')
        expect(flow.golf()).toEqual({ kind: 'practice', index: 3 })
        expect(renderer.modes.at(-1)).toBe('golf')
        expect(ctl.started[0].info).toMatchObject({
            number: 4,
            name: 'Test 4',
            context: 'Practice',
        })
        // In world coordinates: the tee of the island hole.
        expect(ctl.started[0].hole.tee).toEqual(island.holes[3].hole.tee)
        flow.step(1 / 60)
        expect(walkInput.isEnabled()).toBe(false)
        expect(exploreHud.el.hasAttribute('data-hidden')).toBe(true)
    })

    it('opens the pause menu and the map, and goes back', async () => {
        await flow.explore()
        key('Escape')
        expect(screens.current()).toBe('pause')
        flow.step(1 / 60)
        expect(walkInput.isEnabled()).toBe(false)
        document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
        )
        expect(screens.current()).toBe(null)

        key('KeyM')
        expect(screens.current()).toBe('map')
        key('KeyM')
        expect(screens.current()).toBe(null)

        flow.openPause()
        button(root, 'Island map').click()
        expect(screens.current()).toBe('map')
        button(root, 'Close').click()
        expect(screens.current()).toBe('pause')
        button(root, 'Main menu').click()
        expect(flow.mode()).toBe('title')
        expect(screens.current()).toBe('title')
    })

    it('fast travels from the map to a hole and to a landmark', async () => {
        await flow.explore()
        flow.openMap()
        root.querySelector<HTMLElement>('.rs-map-hole[data-hole="5"]')!.click()
        await settle()
        expect(screens.current()).toBe(null)
        const st = flow.walker.state
        expect(inTeeBox(island.holes[4].teeBox, st.x, st.z)).toBe(true)
        expect(st.yaw).toBeCloseTo(island.holes[4].teeBox.heading, 6)
        expect(flow.teeIndex()).toBe(4)

        flow.openMap()
        root.querySelector<HTMLElement>(
            '.rs-map-mark[data-landmark="house"]'
        )!.click()
        await settle()
        const d = Math.hypot(st.x - 15, st.z + 12)
        expect(d).toBeGreaterThan(4)
        expect(d).toBeLessThan(26)
        // Facing the house.
        const toHouse = Math.atan2(-12 - st.z, 15 - st.x)
        expect(Math.cos(st.yaw - toHouse)).toBeGreaterThan(0.99)
        expect(st.y).toBe(LAND_Y)
    })

    it('plays a round of 9, keeps the card and saves the best round', async () => {
        await flow.startRound()
        const scores = [4, 3, 5, 4, 6, 2, 4, 5, 4]
        for (let i = 0; i < 9; i++) {
            expect(flow.golf()).toMatchObject({ kind: 'round', index: i })
            expect(ctl.started.at(-1)!.info.number).toBe(i + 1)
            ctl.finish(scores[i])
            if (i < 8) {
                expect(screens.current()).toBe('holeDone')
                button(root, `Next: hole ${i + 2}`).click()
                await settle()
            }
        }
        expect(ctl.started.at(-1)!.info.context).toMatch(/^9-hole round, /)
        expect(screens.current()).toBe('roundResult')
        const total = scores.reduce((a, b) => a + b, 0)
        expect(text(root, '.fw-result-strokes')).toBe(String(total))
        const best = createStorage(store).bestRound()
        expect(best).toMatchObject({ strokes: total, holes: scores })

        // A worse round does not replace the best one.
        button(root, 'Play again').click()
        await settle()
        for (let i = 0; i < 9; i++) {
            ctl.finish(6)
            if (i < 8) {
                button(root, 'Next: hole').click()
                await settle()
            }
        }
        expect(createStorage(store).bestRound()?.strokes).toBe(total)
        expect(text(root, '.rs-round-note')).toBe(`Best round ${total}.`)

        button(root, 'Back to the island').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(flow.golf()).toBe(null)
    })

    it('asks before it leaves a round, and the round is lost', async () => {
        await flow.startRound()
        ctl.finish(4)
        button(root, 'Next: hole 2').click()
        await settle()
        key('Escape')
        expect(screens.current()).toBe('pause')
        flow.step(1 / 60)
        expect(ctl.paused).toBe(true)
        button(root, 'Back to the island').click()
        expect(screens.current()).toBe('confirm')
        button(root, 'Stay').click()
        expect(screens.current()).toBe('pause')
        button(root, 'Back to the island').click()
        button(root, 'Leave the round').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        expect(flow.golf()).toBe(null)
        // Beside the ball (on the tee of hole 2), facing the pin.
        const tee = island.holes[1].hole.tee
        const st = flow.walker.state
        expect(Math.hypot(st.x - tee.x, st.z - tee.z)).toBeLessThan(3)
        expect(createStorage(store).bestRound()).toBe(null)
    })

    it('saves the first daily result only', async () => {
        await flow.startDaily()
        const g = flow.golf()
        expect(g).toMatchObject({ kind: 'daily', date, official: true })
        expect(ctl.started[0].info.context).toBe('Daily challenge')
        ctl.finish(3)
        expect(screens.current()).toBe('dailyResult')
        const saved = createStorage(store).result(date)
        expect(saved).toMatchObject({ strokes: 3, version: island.version })
        expect(saved?.hole).toBe(ctl.started[0].info.number)
        expect(root.querySelector('.fw-share-text')?.textContent).toMatch(
            /^Resort #5, hole \d - 3 \(par \d\)/
        )

        button(root, 'Play again (practice)').click()
        await settle()
        expect(flow.golf()).toMatchObject({ kind: 'daily', official: false })
        expect(ctl.started[1].info.context).toBe('Daily, practice')
        ctl.finish(2)
        expect(createStorage(store).result(date)?.strokes).toBe(3)
        expect(text(root, '.fw-result-sub')).toContain('Practice')

        // The title shows the official score.
        button(root, 'Back to the island').click()
        await settle()
        flow.showTitle()
        expect(text(root, '.fw-today-result')).toContain('3')
    })

    it('uses the daily pin and wind of the date', async () => {
        await flow.startDaily()
        const a = ctl.started[0].hole
        date = '2026-12-06'
        flow.showTitle()
        await flow.startDaily()
        const b = ctl.started[1].hole
        expect(a).not.toEqual(b)
        expect(a.conditions.windSpeed).toBeLessThanOrEqual(6)
    })

    it('offers play again or the island after practice', async () => {
        await flow.startHole(2)
        ctl.finish(5)
        expect(screens.current()).toBe('practiceDone')
        button(root, 'Play again').click()
        await settle()
        expect(ctl.started).toHaveLength(2)
        expect(flow.golf()).toEqual({ kind: 'practice', index: 2 })

        ctl.finish(4)
        button(root, 'Back to the island').click()
        await settle()
        expect(flow.mode()).toBe('explore')
        // Beside the green of hole 3, facing the tee of hole 4.
        const st = flow.walker.state
        const pin = island.holes[2].hole.pin
        const next = island.holes[3].teeBox.center
        expect(Math.hypot(st.x - pin.x, st.z - pin.z)).toBeLessThan(25)
        const want = Math.atan2(next.z - st.z, next.x - st.x)
        expect(Math.cos(st.yaw - want)).toBeGreaterThan(0.999)
    })

    it('picks up in practice from the pause menu', async () => {
        await flow.startHole(0)
        flow.openPause()
        button(root, 'Pick up').click()
        expect(ctl.stops).toBeGreaterThan(0)
        expect(screens.current()).toBe('practiceDone')
        expect(text(root, '.fw-result-score')).toBe('Picked up')
    })

    it('opens the map in golf as a view only', async () => {
        await flow.startHole(0)
        key('KeyM')
        expect(screens.current()).toBe('map')
        root.querySelector<HTMLElement>('.rs-map-hole[data-hole="5"]')!.click()
        await settle()
        expect(flow.mode()).toBe('golf')
        expect(text(root, '.rs-map-note')).toBe(
            'Finish or leave the hole to travel.'
        )
    })

    it('releases the walk keys on blur', async () => {
        await flow.explore()
        flow.teleport(-100, 100, -Math.PI / 2)
        flow.step(1 / 60)
        key('KeyW')
        flow.step(1 / 60)
        window.dispatchEvent(new Event('blur'))
        for (let i = 0; i < 60; i++) {
            flow.step(1 / 60)
        }
        expect(flow.walker.state.speed).toBe(0)
    })
})

function text(root: ParentNode, sel: string): string {
    return (
        root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    )
}
