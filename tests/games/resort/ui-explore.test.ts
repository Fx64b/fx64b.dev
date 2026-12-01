import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    type ExploreHud,
    type MapTarget,
    coastBounds,
    createExploreHud,
    createIslandMap,
    createIslandMapTransform,
    mapLandmarks,
} from '../../../games/resort/src/ui'
import { testIsland } from './islandFixture'

function text(root: ParentNode, sel: string): string {
    return (
        root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    )
}

describe('explore HUD', () => {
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

    it('starts hidden and shows the place and heading', () => {
        expect(hud.el.hasAttribute('data-hidden')).toBe(true)
        hud.setVisible(true)
        expect(hud.el.hasAttribute('data-hidden')).toBe(false)
        hud.setPlace('Harbor')
        expect(text(root, '.rs-place-name')).toBe('Harbor')
        // Facing -z is north; +x is east.
        hud.setHeading(-Math.PI / 2)
        expect(text(root, '.rs-place-heading')).toBe('N 0°')
        hud.setHeading(0)
        expect(text(root, '.rs-place-heading')).toBe('E 90°')
        hud.setHeading(Math.PI * 0.75)
        expect(text(root, '.rs-place-heading')).toBe('SW 225°')
    })

    it('shows the calm tee prompt with the keys', () => {
        const play = vi.fn()
        const round = vi.fn()
        hud.onPlay(play)
        hud.onStartRound(round)
        hud.showTee({
            number: 4,
            name: 'Island Green',
            par: 3,
            lengthM: 139,
            round: false,
        })
        const tee = root.querySelector<HTMLElement>('.rs-tee')!
        expect(tee.hidden).toBe(false)
        expect(text(tee, '.rs-tee-title')).toBe('Hole 4 - Island Green')
        expect(text(tee, '.rs-tee-facts')).toBe('Par 3 - 152 yd')
        expect(text(tee, '.rs-tee-play span')).toBe('Play hole')
        expect(text(tee, '.rs-tee-play kbd')).toBe('E')
        expect(tee.querySelector<HTMLElement>('.rs-tee-round')!.hidden).toBe(
            true
        )
        hud.showTee({
            number: 1,
            name: 'First',
            par: 4,
            lengthM: 300,
            round: true,
        })
        expect(tee.querySelector<HTMLElement>('.rs-tee-round')!.hidden).toBe(
            false
        )
        tee.querySelector<HTMLElement>('.rs-tee-play')!.click()
        tee.querySelector<HTMLElement>('.rs-tee-round')!.click()
        expect(play).toHaveBeenCalledTimes(1)
        expect(round).toHaveBeenCalledTimes(1)
        hud.showTee(null)
        expect(tee.hidden).toBe(true)
    })

    it('has touch controls only on touch screens', () => {
        const run = vi.fn()
        hud.onRun(run)
        expect(hud.el.hasAttribute('data-touch')).toBe(false)
        hud.setTouch(true)
        expect(hud.el.hasAttribute('data-touch')).toBe(true)
        hud.showHint(true)
        expect(text(root, '.rs-walk-hint')).toContain('Left thumb to walk')
        root.querySelector<HTMLElement>('.rs-run')!.click()
        expect(run).toHaveBeenCalledTimes(1)
        hud.setRun(true)
        expect(
            root.querySelector('.rs-run')!.getAttribute('aria-pressed')
        ).toBe('true')
        hud.setStick({ active: true, baseX: 80, baseY: 600, x: 0.5, y: -1 })
        const stick = root.querySelector<HTMLElement>('.rs-stick')!
        expect(stick.hasAttribute('data-active')).toBe(true)
        expect(stick.style.left).toBe('80px')
        hud.setStick({ active: false, baseX: 0, baseY: 0, x: 0, y: 0 })
        expect(stick.hasAttribute('data-active')).toBe(false)
    })

    it('reports the map and menu buttons, and contains no emoji', () => {
        const map = vi.fn()
        const menu = vi.fn()
        hud.onMap(map)
        hud.onMenu(menu)
        root.querySelector<HTMLElement>('.rs-map-btn')!.click()
        root.querySelector<HTMLElement>('.rs-hud-btn')!.click()
        expect(map).toHaveBeenCalledTimes(1)
        expect(menu).toHaveBeenCalledTimes(1)
        hud.showHint(true)
        expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    })
})

describe('island map', () => {
    const island = testIsland()

    it('fits the coast into the map with north up', () => {
        const box = coastBounds(island.coastlines, island.bounds)
        expect(box).toEqual({ minX: -150, minZ: -150, maxX: 150, maxZ: 150 })
        const t = createIslandMapTransform(box, 400, 600, 0)
        expect(t.scale).toBeCloseTo(400 / 300, 6)
        const centre = t.toMap(0, 0)
        expect(centre).toEqual({ x: 200, y: 300 })
        // North (-z) is up, east (+x) is right.
        expect(t.toMap(0, -100).y).toBeLessThan(300)
        expect(t.toMap(100, 0).x).toBeGreaterThan(200)
        const back = t.toWorld(t.toMap(37, -12).x, t.toMap(37, -12).y)
        expect(back.x).toBeCloseTo(37, 6)
        expect(back.z).toBeCloseTo(-12, 6)
        expect(coastBounds([], island.bounds)).toBe(island.bounds)
    })

    it('has a button per hole and landmark, and asks for travel', () => {
        const map = createIslandMap(island)
        document.body.append(map.el)
        map.render()
        const holes = map.el.querySelectorAll<HTMLElement>('.rs-map-hole')
        const marks = map.el.querySelectorAll<HTMLElement>('.rs-map-mark')
        expect(holes).toHaveLength(9)
        expect(marks).toHaveLength(3)
        expect(holes[3].getAttribute('aria-label')).toBe(
            'Hole 4, Test 4, par 4'
        )
        // The hole badge is at the tee box.
        const t = map.transform()!
        const tee = t.toMap(
            island.holes[3].teeBox.center.x,
            island.holes[3].teeBox.center.z
        )
        expect(holes[3].style.left).toBe(`${tee.x.toFixed(1)}px`)

        const got: MapTarget[] = []
        const off = map.onTravel((x) => got.push(x))
        holes[3].click()
        marks[1].click()
        expect(got).toEqual([
            { kind: 'hole', index: 3 },
            { kind: 'landmark', id: 'house' },
        ])
        map.setTravel(false)
        holes[0].click()
        expect(got).toHaveLength(2)
        expect(holes[0].getAttribute('aria-disabled')).toBe('true')
        off()
        map.dispose()
    })

    it('turns the player arrow with the heading', () => {
        const map = createIslandMap(island)
        document.body.append(map.el)
        map.render()
        const arrow = map.el.querySelector<HTMLElement>('.rs-map-player')!
        expect(arrow.hidden).toBe(true)
        map.setPlayer({ x: 0, z: 0, yaw: 0 })
        expect(arrow.hidden).toBe(false)
        // Facing east: the arrow is turned 90 deg from north.
        expect(arrow.style.transform).toContain('rotate(90.0deg)')
        map.setPlayer(null)
        expect(arrow.hidden).toBe(true)
        map.dispose()
    })
})

describe('map landmarks', () => {
    it('leaves out the landmarks at a tee box', () => {
        const island = testIsland()
        const tee = island.holes[2].teeBox.center
        const withTee = {
            ...island,
            landmarks: [
                ...island.landmarks,
                {
                    id: 'hole-3',
                    name: 'Hole 3: Test',
                    position: { x: tee.x + 5, y: 2, z: tee.z },
                },
            ],
        }
        expect(mapLandmarks(withTee).map((l) => l.id)).toEqual([
            'plaza',
            'house',
            'pier',
        ])
        const map = createIslandMap(withTee)
        document.body.append(map.el)
        map.render()
        expect(map.el.querySelectorAll('.rs-map-mark')).toHaveLength(3)
        map.dispose()
    })
})

describe('map zoom', () => {
    it('zooms with the buttons and keeps the marks at screen size', () => {
        const map = createIslandMap(testIsland())
        document.body.append(map.el)
        map.render()
        expect(map.zoom()).toBe(1)
        const [zoomIn, zoomOut] = [
            ...map.el.querySelectorAll<HTMLButtonElement>('.rs-map-zoom-btn'),
        ]
        expect(zoomOut.disabled).toBe(true)
        zoomIn.click()
        expect(map.zoom()).toBeCloseTo(1.6, 6)
        const stage = map.el.querySelector<HTMLElement>('.rs-map-stage')!
        expect(stage.style.transform).toContain('scale(1.6)')
        expect(stage.style.getPropertyValue('--rs-map-k')).toBe(String(1 / 1.6))
        for (let i = 0; i < 6; i++) {
            zoomIn.click()
        }
        expect(map.zoom()).toBe(4)
        expect(zoomIn.disabled).toBe(true)
        // The holes are still there and still ask for travel.
        const got: unknown[] = []
        map.onTravel((t) => got.push(t))
        map.el.querySelector<HTMLElement>('.rs-map-hole')!.click()
        expect(got).toHaveLength(1)
        map.dispose()
    })
})
