import { describe, expect, it } from 'vitest'

import { generateHole } from '../../../games/fairway/src/course'
import {
    bunkerKind,
    insidePolygon,
    lieDetail,
    lieDetailLabel,
    lieQuality,
} from '../../../games/fairway/src/game/lie'
import type { HoleData } from '../../../games/fairway/src/shared/hole'

const square = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 10 },
    { x: 0, z: 10 },
]

function holeWithBunkers(): HoleData {
    const base = generateHole('alpha')
    return {
        ...base,
        bunkers: [
            { outline: square, greenside: true },
            {
                outline: square.map((p) => ({ x: p.x + 50, z: p.z })),
                greenside: false,
            },
        ],
    }
}

describe('lie details', () => {
    it('tests points against a polygon', () => {
        expect(insidePolygon({ x: 5, z: 5 }, square)).toBe(true)
        expect(insidePolygon({ x: 11, z: 5 }, square)).toBe(false)
        expect(insidePolygon({ x: 5, z: -0.1 }, square)).toBe(false)
    })

    it('tells greenside from fairway bunkers', () => {
        const hole = holeWithBunkers()
        expect(bunkerKind(hole, { x: 5, z: 5 })).toBe('greenside')
        expect(bunkerKind(hole, { x: 55, z: 5 })).toBe('fairway')
        // Outside every outline: a fairway bunker.
        expect(bunkerKind(hole, { x: 30, z: 5 })).toBe('fairway')
        expect(lieDetail(hole, 'bunker', { x: 5, z: 5 })).toEqual({
            bunker: 'greenside',
        })
    })

    it('gives deterministic rough lies in the expected shares', () => {
        const hole = generateHole('alpha')
        const counts = { good: 0, normal: 0, poor: 0 }
        for (let i = 0; i < 2000; i++) {
            const p = { x: (i % 50) * 0.7, z: Math.floor(i / 50) * 0.7 }
            const q = lieQuality(hole, 'rough', p)
            expect(lieQuality(hole, 'rough', p)).toBe(q)
            counts[q]++
        }
        expect(counts.good / 2000).toBeGreaterThan(0.18)
        expect(counts.good / 2000).toBeLessThan(0.32)
        expect(counts.poor / 2000).toBeGreaterThan(0.18)
        expect(counts.poor / 2000).toBeLessThan(0.32)
    })

    it('has no quality on fairway, tee and green', () => {
        const hole = generateHole('alpha')
        for (const lie of ['fairway', 'tee', 'green'] as const) {
            expect(lieDetail(hole, lie, { x: 1, z: 1 })).toBeUndefined()
            expect(lieQuality(hole, lie, { x: 1, z: 1 })).toBe('normal')
        }
    })

    it('labels lies for the HUD', () => {
        expect(lieDetailLabel({ quality: 'good' })).toBe('sitting up')
        expect(lieDetailLabel({ quality: 'poor' })).toBe('sitting down')
        expect(lieDetailLabel({ quality: 'normal' })).toBe('')
        expect(lieDetailLabel({ bunker: 'greenside' })).toBe('greenside')
        expect(lieDetailLabel(undefined)).toBe('')
    })
})
