import { describe, expect, it } from 'vitest'

import {
    cardComplete,
    cardTotals,
    createCard,
    recordHole,
} from '../../../games/resort/src/game/card'
import {
    besideBallSpot,
    coastDistance,
    placeName,
    playLength,
    stepSurface,
    teeSpot,
} from '../../../games/resort/src/game/places'
import {
    type KeyValueStore,
    createStorage,
} from '../../../games/resort/src/game/storage'
import { inTeeBox } from '../../../games/resort/src/game/walk'
import { testGround, testIsland } from './islandFixture'

function memory(): KeyValueStore {
    const map = new Map<string, string>()
    return {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => void map.set(k, v),
    }
}

const PARS = [4, 3, 5, 4, 4, 3, 4, 5, 4]
const holes = PARS.map((par, i) => ({ number: i + 1, name: `H${i + 1}`, par }))

describe('scorecard', () => {
    it('adds up a round of 9', () => {
        let card = createCard(holes)
        expect(cardTotals(card)).toEqual({
            strokes: 0,
            par: 0,
            parAll: 36,
            played: 0,
            toPar: 0,
        })
        const scores = [4, 2, 6, 4, 5, 3, 4, 4, 4]
        scores.forEach((s, i) => {
            const before = card
            card = recordHole(card, i, s)
            // The old card does not change.
            expect(before.strokes[i]).toBe(null)
        })
        expect(cardComplete(card)).toBe(true)
        expect(cardTotals(card)).toMatchObject({
            strokes: 36,
            par: 36,
            played: 9,
            toPar: 0,
        })
        expect(() => recordHole(card, 9, 3)).toThrow()
    })

    it('counts only the played holes for the score to par', () => {
        const card = recordHole(recordHole(createCard(holes), 0, 3), 1, 5)
        expect(cardTotals(card)).toMatchObject({
            strokes: 8,
            par: 7,
            toPar: 1,
            played: 2,
        })
        expect(cardComplete(card)).toBe(false)
    })
})

describe('storage', () => {
    it('keeps the best round only', () => {
        const store = memory()
        const s = createStorage(store)
        expect(s.bestRound()).toBe(null)
        const round = {
            strokes: 38,
            par: 36,
            holes: [4, 4, 5, 4, 4, 4, 4, 5, 4],
            date: '2026-12-01',
            version: 1,
        }
        expect(s.saveRound(round)).toBe(true)
        expect(s.saveRound({ ...round, strokes: 40 })).toBe(false)
        expect(s.saveRound({ ...round, strokes: 38 })).toBe(false)
        expect(createStorage(store).bestRound()?.strokes).toBe(38)
        expect(s.saveRound({ ...round, strokes: 35 })).toBe(true)
        expect(createStorage(store).bestRound()?.strokes).toBe(35)
    })

    it('keeps the first daily result of a date', () => {
        const store = memory()
        const s = createStorage(store)
        const r = {
            hole: 4,
            strokes: 3,
            par: 3,
            putts: 2,
            penalties: 0,
            bunkers: 0,
            version: 1,
        }
        expect(s.result('2026-12-01')).toBe(null)
        expect(s.saveResult('2026-12-01', r)).toBe(true)
        expect(s.saveResult('2026-12-01', { ...r, strokes: 2 })).toBe(false)
        expect(createStorage(store).result('2026-12-01')?.strokes).toBe(3)
        expect(s.saveResult('2026-12-02', { ...r, strokes: 5 })).toBe(true)
        expect(Object.keys(s.results())).toEqual(['2026-12-01', '2026-12-02'])
    })

    it('uses the resort prefix and survives broken data', () => {
        const store = memory()
        store.setItem('resort:best-round', '{"strokes": "x"}')
        store.setItem('resort:daily-results', 'not json')
        const s = createStorage(store)
        expect(s.bestRound()).toBe(null)
        expect(s.results()).toEqual({})
        s.dismissWalkHint()
        expect(store.getItem('resort:walk-hint-dismissed')).toBe('true')
        expect(
            createStorage(null).saveRound({
                strokes: 1,
                par: 1,
                holes: [1],
                date: 'x',
                version: 0,
            })
        ).toBe(true)
    })
})

describe('places', () => {
    const island = testIsland()
    const ground = testGround()

    it('measures the distance to the coast', () => {
        expect(coastDistance(island.coastlines, 0, 0)).toBeCloseTo(150, 6)
        expect(coastDistance(island.coastlines, 140, 0)).toBeCloseTo(10, 6)
        expect(coastDistance(island.coastlines, 0, -170)).toBeCloseTo(20, 6)
        expect(coastDistance([], 0, 0)).toBe(Infinity)
    })

    it('names the place: landmark, hole or island', () => {
        expect(placeName(island, 2, 3)).toBe('Plaza')
        const mid = island.holes[4].hole.centerline[1]
        expect(placeName(island, mid.x, mid.z)).toBe('Hole 5 - Test 5')
        expect(placeName(island, 0, -175)).toBe('Pier')
    })

    it('picks the footstep sound', () => {
        expect(stepSurface(ground, 0, 0, 2)).toBe('stone')
        expect(stepSurface(ground, 50, -100, 2)).toBe('grass')
        expect(stepSurface(ground, 145, 0, 2)).toBe('sand')
        expect(stepSurface(ground, 0, -170, 2.4)).toBe('wood')
        expect(stepSurface(ground, 152, 0, -0.3)).toBe('water')
    })

    it('puts fast travel on the tee box, facing down the hole', () => {
        for (const h of island.holes) {
            const s = teeSpot(h)
            expect(inTeeBox(h.teeBox, s.x, s.z)).toBe(true)
            expect(s.yaw).toBe(h.teeBox.heading)
        }
    })

    it('stands beside the ball, facing the pin', () => {
        const s = besideBallSpot({ x: 10, z: 10 }, { x: 10, z: 110 })
        expect(Math.hypot(s.x - 10, s.z - 10)).toBeCloseTo(1.5, 6)
        expect(s.yaw).toBeCloseTo(Math.PI / 2, 6)
    })

    it('measures the hole along its line', () => {
        const h = island.holes[0].hole
        expect(playLength(h)).toBeCloseTo(70, 6)
    })
})
