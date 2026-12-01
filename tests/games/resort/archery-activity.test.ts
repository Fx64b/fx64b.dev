import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ArcherySound } from '../../../games/resort/src/audio/archery'
import {
    type ArcheryActivity,
    WIND_MAX,
    WIND_MIN,
    createArcheryActivity,
    roundWind,
} from '../../../games/resort/src/game/archery/activity'
import {
    archeryProvider,
    atShootingLine,
} from '../../../games/resort/src/game/archery/provider'
import { createArcheryStorage } from '../../../games/resort/src/game/archery/storage'
import { makeTestRange } from '../../../games/resort/src/game/archery/testRange'
import {
    PRIORITY,
    createInteractions,
} from '../../../games/resort/src/game/interact'
import type { Vec3 } from '../../../games/resort/src/shared/hole'

const flat = () => 0
const range = makeTestRange(0, 0, 0, flat)

function memory() {
    const m = new Map<string, string>()
    return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => {
            m.set(k, v)
        },
    }
}

function silentSound(): ArcherySound & { calls: string[] } {
    const calls: string[] = []
    const rec =
        (name: string) =>
        (..._args: unknown[]) => {
            calls.push(name)
        }
    return {
        calls,
        drawing: rec('drawing'),
        fullDraw: rec('fullDraw'),
        release: rec('release'),
        whoosh: rec('whoosh'),
        impact: rec('impact'),
        applause: rec('applause'),
        letDown: rec('letDown'),
    }
}

describe('archery activity', () => {
    let root: HTMLElement
    let canvas: HTMLCanvasElement
    let scene: THREE.Scene
    let views: { eye: Vec3; yaw: number; pitch: number }[]
    let act: ArcheryActivity
    let sound: ReturnType<typeof silentSound>
    let storageStore: ReturnType<typeof memory>
    const onLeave = vi.fn()

    beforeEach(() => {
        root = document.createElement('div')
        canvas = document.createElement('canvas')
        document.body.append(root, canvas)
        scene = new THREE.Scene()
        views = []
        sound = silentSound()
        storageStore = memory()
        let seed = 1
        act = createArcheryActivity({
            range,
            height: flat,
            renderer: {
                scene,
                setWalkView: (eye, yaw, pitch) =>
                    views.push({ eye: { ...eye }, yaw, pitch }),
            },
            uiRoot: root,
            canvas,
            storage: createArcheryStorage(storageStore),
            sound,
            rand: () => {
                seed = (seed * 16807) % 2147483647
                return seed / 2147483647
            },
            onLeave,
            today: () => '2026-12-01',
        })
    })

    afterEach(() => {
        act.dispose()
        root.remove()
        canvas.remove()
    })

    it('puts the range in the scene and shows the start card', () => {
        expect(scene.children).toContain(act.render.group)
        act.start()
        expect(act.phase()).toBe('menu')
        expect(act.hud.cardOpen()).toBe(true)
        expect(root.textContent).toContain('Shoot a round')
        expect(act.handlesEscape()).toBe(true)
        // The camera is at the line, about the eye height, looking at the
        // first target.
        const v = views.at(-1)!
        expect(v.eye.y).toBeGreaterThan(1.5)
        expect(Math.abs(v.yaw)).toBeLessThan(0.3)
    })

    it('plays a whole round and keeps the best score', () => {
        act.start()
        act.startRound()
        act.setWind({ x: 0, z: 0 })
        expect(act.phase()).toBe('aim')
        expect(act.handlesEscape()).toBe(false)
        const r = act.round()!
        const seen: number[] = []
        for (let i = 0; i < 9; i++) {
            expect(act.phase()).toBe('aim')
            seen.push(r.target())
            const hit = act.shoot(1, 0, 0)
            expect(hit?.kind).toBe('face')
            expect(act.phase()).toBe('flight')
            act.skip()
        }
        expect(seen).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2])
        expect(act.phase()).toBe('result')
        expect(r.total()).toBe(90)
        expect(r.xs()).toBe(9)
        expect(root.textContent).toContain('New best round')
        expect(createArcheryStorage(storageStore).best()?.total).toBe(90)
        expect(sound.calls.filter((c) => c === 'applause')).toHaveLength(9)
    })

    it('runs the camera shots: flight, zoom at the face, back to the archer', () => {
        act.start()
        act.startRound()
        act.setWind({ x: 0, z: 0 })
        // Go to the 60 m end.
        for (let i = 0; i < 6; i++) {
            act.shoot(1, 0, 0)
            act.skip()
        }
        act.step(1)
        expect(act.round()!.target()).toBe(2)
        act.shoot(1, 0, 0)
        const phases = new Set<string>()
        let nearFace = Infinity
        const face = act.targets[2].centre
        for (let i = 0; i < 400 && act.phase() !== 'aim'; i++) {
            act.step(1 / 60)
            phases.add(act.phase())
            const v = views.at(-1)!
            nearFace = Math.min(
                nearFace,
                Math.hypot(v.eye.x - face.x, v.eye.z - face.z)
            )
        }
        expect([...phases]).toEqual(
            expect.arrayContaining(['flight', 'zoom', 'back', 'aim'])
        )
        // The chase and the zoom come near the face.
        expect(nearFace).toBeLessThan(3)
        // Back at the line.
        const last = views.at(-1)!
        expect(Math.hypot(last.eye.x, last.eye.z)).toBeLessThan(0.01)
        expect(act.round()!.arrows).toHaveLength(7)
    })

    it('scores a miss into the ground and a let down shoots nothing', () => {
        act.start()
        act.startRound()
        expect(act.shoot(0.05)).toBeNull()
        expect(act.round()!.arrows).toHaveLength(0)
        expect(sound.calls).toContain('letDown')
        const hit = act.shoot(1, 0, -0.15)
        expect(hit?.kind).toBe('ground')
        act.skip()
        expect(act.round()!.arrows[0].score).toBe(0)
        expect(root.querySelector('.ar-chip')?.textContent).toBe('M')
    })

    it('pulls the arrows of an end before the next one', () => {
        act.start()
        act.startRound()
        act.setWind({ x: 0, z: 0 })
        for (let i = 0; i < 2; i++) {
            act.shoot(1, 0, 0)
            act.skip()
        }
        const mesh = act.render.group.children.find(
            (c) => c instanceof THREE.InstancedMesh
        ) as THREE.InstancedMesh
        expect(mesh.count).toBe(2)
        act.shoot(1, 0, 0)
        act.skip()
        expect(mesh.count).toBe(0)
    })

    it('practice shoots at the chosen target', () => {
        act.start()
        act.startPractice(1)
        for (let i = 0; i < 7; i++) {
            expect(act.round()!.target()).toBe(1)
            act.shoot(1, 0, 0)
            act.skip()
        }
        expect(act.phase()).toBe('aim')
        expect(act.round()!.done()).toBe(false)
        expect(act.round()!.end()).toBe(1)
    })

    it('pause stops the input; stop hides everything', () => {
        act.start()
        act.startRound()
        expect(act.input.isEnabled()).toBe(true)
        act.setPaused?.(true)
        expect(act.input.isEnabled()).toBe(false)
        act.setPaused?.(false)
        expect(act.input.isEnabled()).toBe(true)
        act.stop()
        expect(act.input.isEnabled()).toBe(false)
        expect(act.phase()).toBe('idle')
        expect(act.round()).toBeNull()
        expect(act.hud.el.hasAttribute('data-hidden')).toBe(true)
        const spot = act.exitSpot?.()
        expect(spot).toBeTruthy()
        expect(spot!.x).toBeLessThan(0)
    })

    it('the Leave button calls onLeave', () => {
        act.start()
        const leave = [...root.querySelectorAll('button')].find(
            (b) => b.textContent === 'Leave the range'
        )
        leave?.click()
        expect(onLeave).toHaveBeenCalled()
    })
})

describe('round wind', () => {
    it('is light to moderate', () => {
        for (let i = 0; i < 50; i++) {
            const w = roundWind()
            const s = Math.hypot(w.x, w.z)
            expect(s).toBeGreaterThanOrEqual(WIND_MIN - 1e-9)
            expect(s).toBeLessThanOrEqual(WIND_MAX + 1e-9)
        }
    })
})

describe('archery prompt', () => {
    it('offers "Archery - Shoot" at the shooting line only', () => {
        const run = vi.fn()
        const interactions = createInteractions()
        interactions.register(
            archeryProvider(range, { run, subtitle: () => 'Best 80 of 90' })
        )
        const at = (x: number, z: number, riding: string | null = null) =>
            interactions.update({ x, y: 0, z, yaw: 0, riding })
        const p = at(-1, 2)
        expect(p?.title).toBe('Archery')
        expect(p?.action).toBe('Shoot')
        expect(p?.priority).toBe(PRIORITY.activity)
        expect(p?.subtitle).toBe('Best 80 of 90')
        p?.run()
        expect(run).toHaveBeenCalled()
        expect(at(-1, 2, 'bike')).toBeNull()
        expect(at(10, 0)).toBeNull()
        expect(at(-20, 0)).toBeNull()
        // The prompt on show stays a little further out.
        at(-3.5, 0)
        expect(at(-4.6, 0)).not.toBeNull()
        expect(at(-6, 0)).toBeNull()
    })

    it('knows the line area', () => {
        expect(atShootingLine(range, 0, 0)).toBe(true)
        expect(atShootingLine(range, 0, 7.9)).toBe(true)
        expect(atShootingLine(range, 0, 9)).toBe(false)
    })
})
