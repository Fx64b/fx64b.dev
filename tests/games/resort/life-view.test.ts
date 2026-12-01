// The people in the scene (render/people.ts), the speech bubble
// (ui/talk.ts) and the runtime that connects them to the simulation.
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { createLife } from '../../../games/resort/src/game/life'
import { createLifeRuntime } from '../../../games/resort/src/game/life/runtime'
import {
    createIslandGround,
    generateIsland,
} from '../../../games/resort/src/island'
import {
    MAX_DISTANCE,
    createPeopleView,
} from '../../../games/resort/src/render/people'
import { createTalkBubble } from '../../../games/resort/src/ui/talk'

vi.setConfig({ testTimeout: 60_000 })

function camera(x: number, y: number, z: number, lookX: number, lookZ: number) {
    const c = new THREE.PerspectiveCamera(70, 16 / 9, 0.2, 2000)
    c.position.set(x, y, z)
    c.lookAt(lookX, y - 0.2, lookZ)
    c.updateMatrixWorld(true)
    return c
}

describe('people view', () => {
    const island = generateIsland()
    const ground = createIslandGround(island)

    it('draws all people with about ten draw calls and few triangles', () => {
        for (const quality of ['high', 'low'] as const) {
            const low = quality === 'low'
            const life = createLife({
                island,
                ground,
                citizens: low ? 34 : 56,
                groups: low ? [2, 3] : [3, 2, 4],
            })
            // The worst case: everybody stands in front of the camera.
            life.people.forEach((p, i) => {
                const q = p as { x: number; y: number; z: number }
                q.x = 600 + (i % 10) * 2
                q.z = 400 + Math.floor(i / 10) * 3
                q.y = 2
            })
            const view = createPeopleView({
                quality,
                capacity: life.people.length,
                balls: life.balls.length,
            })
            view.update(
                1 / 60,
                camera(609, 3.7, 380, 609, 410),
                life.people,
                life.balls
            )
            const st = view.stats()
            expect(st.near + st.mid + st.far).toBe(life.people.length)
            expect(st.drawCalls).toBeLessThanOrEqual(11)
            expect(st.triangles).toBeLessThan(low ? 40_000 : 60_000)
            expect(st.near).toBeLessThanOrEqual(low ? 7 : 16)
            // All matrices are finite numbers.
            for (const child of view.group.children) {
                if (child instanceof THREE.InstancedMesh) {
                    const a = child.instanceMatrix.array
                    for (let i = 0; i < child.count * 16; i++) {
                        expect(Number.isFinite(a[i])).toBe(true)
                    }
                }
            }
            view.dispose()
        }
    })

    it('draws nobody behind the camera or far away', () => {
        const life = createLife({ island, ground, citizens: 20, groups: [] })
        life.people.forEach((p, i) => {
            const q = p as { x: number; z: number }
            q.x = 600 + i
            q.z = 400
        })
        const view = createPeopleView({ quality: 'high', capacity: 20 })
        // The camera looks away from the people.
        view.update(0.016, camera(610, 3, 380, 610, 300), life.people, [])
        expect(view.stats().triangles).toBe(0)
        // The camera is too far.
        view.update(
            0.016,
            camera(610, 3, 400 - MAX_DISTANCE - 20, 610, 400),
            life.people,
            []
        )
        expect(view.stats().near + view.stats().far).toBe(0)
        view.dispose()
    })

    it('poses each activity with finite joints over time', () => {
        const life = createLife({ island, ground, citizens: 30, groups: [3] })
        const view = createPeopleView({
            quality: 'high',
            capacity: life.people.length,
            balls: 3,
        })
        const player = { x: 640, z: 410, yaw: 0, mode: 'walk' as const }
        for (let f = 0; f < 600; f++) {
            life.update(1 / 20, player)
            if (f % 10 === 0) {
                const p = life.people[f % life.people.length]
                view.update(
                    1 / 20,
                    camera(p.x + 5, p.y + 1.7, p.z + 5, p.x, p.z),
                    life.people,
                    life.balls
                )
                const head = view.headOf(p, new THREE.Vector3())
                expect(head.y).toBeGreaterThan(p.y + 0.3)
                expect(head.y).toBeLessThan(p.y + 2.2)
            }
        }
        expect(view.stats().triangles).toBeGreaterThan(0)
        view.dispose()
    })
})

describe('talk bubble', () => {
    it('shows one or two lines and hides again', () => {
        const root = document.createElement('div')
        document.body.append(root)
        const bubble = createTalkBubble(root)
        expect(bubble.element.hidden).toBe(true)
        bubble.show('Islander', ['Lovely day.', 'The seaplane is to the east.'])
        expect(bubble.shown).toBe(true)
        expect(bubble.element.hidden).toBe(false)
        expect(bubble.element.querySelectorAll('.rs-talk-line').length).toBe(2)
        expect(bubble.element.textContent).toContain('Islander')
        expect(bubble.element.getAttribute('aria-live')).toBe('polite')
        bubble.place(300, 200, true)
        expect(bubble.element.style.transform).toContain('translate(')
        bubble.show('Golfer', ['Go ahead.'])
        expect(bubble.element.querySelectorAll('.rs-talk-line').length).toBe(1)
        bubble.hide()
        expect(bubble.shown).toBe(false)
        // One style element for all bubbles.
        createTalkBubble(root).dispose()
        expect(document.querySelectorAll('#rs-talk-style').length).toBe(1)
        bubble.dispose()
        expect(root.querySelector('.rs-talk')).toBeNull()
    })
})

describe('life runtime', () => {
    it('connects the people, the scene and the bubble', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        const scene = new THREE.Scene()
        const cam = camera(640, 4, 410, 700, 410)
        const root = document.createElement('div')
        document.body.append(root)
        const renderer = { scene, camera: cam, quality: 'low' as const }
        const life = createLifeRuntime({ island, ground, renderer, root })
        expect(scene.children.length).toBe(1)
        // The low tier has fewer people.
        expect(life.life.people.length).toBe(34 + 5)
        const p = life.life.people[0]
        const player = { x: p.x - 2, z: p.z, yaw: 0, mode: 'walk' as const }
        life.update(1 / 30, player)
        const prompt = life.provider({
            x: player.x,
            y: 0,
            z: player.z,
            yaw: 0,
            riding: null,
            isCurrent: () => false,
        })
        expect(prompt?.action).toBe('Talk')
        prompt?.run()
        life.update(1 / 30, player)
        const bubble = root.querySelector('.rs-talk') as HTMLElement
        expect(bubble.hidden).toBe(false)
        expect(bubble.textContent?.length).toBeGreaterThan(10)
        // A menu: no time passes, but the people are still drawn.
        life.update(0, null)
        expect(life.stats().drawCalls).toBeGreaterThanOrEqual(0)
        life.setShown(false)
        expect(scene.children[0].visible).toBe(false)
        expect(life.life.speech).toBeNull()
        life.dispose()
        expect(scene.children.length).toBe(0)
        expect(root.querySelector('.rs-talk')).toBeNull()
    })
})
