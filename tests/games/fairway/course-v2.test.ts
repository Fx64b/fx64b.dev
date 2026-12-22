import { describe, expect, it, vi } from 'vitest'

import {
    createGround,
    generateHole,
    validateHole,
} from '../../../games/fairway/src/course'
import type {
    HoleData,
    HoleFeature,
} from '../../../games/fairway/src/shared/hole'

const YD = 0.9144

vi.setConfig({ testTimeout: 180_000 })

/** Challenge holes of every par, until each feature turned up a few times. */
function challengeHoles(): Map<HoleFeature, HoleData[]> {
    const byFeature = new Map<HoleFeature, HoleData[]>()
    for (let i = 0; i < 60; i++) {
        for (const par of [3, 4, 5] as const) {
            const h = generateHole(`challenge-${i}`, {
                version: 2,
                par,
                challenge: true,
            })
            const list = byFeature.get(h.feature!) ?? []
            if (list.length < 4) {
                list.push(h)
                byFeature.set(h.feature!, list)
            }
        }
        if (
            byFeature.size === 7 &&
            [...byFeature.values()].every((l) => l.length >= 4)
        ) {
            break
        }
    }
    return byFeature
}
const challenge = challengeHoles()

/** Point at distance s along the centre line. */
function along(h: HoleData, s: number): { x: number; z: number } {
    let run = 0
    const line = h.centerline
    for (let i = 1; i < line.length; i++) {
        const dx = line[i].x - line[i - 1].x
        const dz = line[i].z - line[i - 1].z
        const len = Math.sqrt(dx * dx + dz * dz)
        if (run + len >= s) {
            const t = (s - run) / len
            return { x: line[i - 1].x + dx * t, z: line[i - 1].z + dz * t }
        }
        run += len
    }
    return line[line.length - 1]
}

describe('fairway hole generator, version 2', () => {
    it('is deterministic with options', () => {
        const a = generateHole('opts', { version: 2, par: 4, challenge: true })
        const b = generateHole('opts', { version: 2, par: 4, challenge: true })
        expect(a.terrain.heights).toEqual(b.terrain.heights)
        expect(a.surfaces.data).toEqual(b.surfaces.data)
        expect(a.trees).toEqual(b.trees)
        expect(a.pin).toEqual(b.pin)
        expect(a.feature).toBe(b.feature)
    })

    it('takes the par from the options', () => {
        for (const par of [3, 4, 5] as const) {
            for (let i = 0; i < 4; i++) {
                const h = generateHole(`par-${i}`, { version: 2, par })
                expect(h.par).toBe(par)
                expect(h.version).toBe(2)
                expect(h.feature ?? null).toBeNull()
            }
        }
    })

    it('makes every challenge feature, and only on challenge holes', () => {
        expect([...challenge.keys()].sort()).toEqual([
            'cape',
            'carry',
            'downhill',
            'hillside',
            'island',
            'narrow',
            'uphill',
        ])
        expect(generateHole('plain', { version: 2 }).feature ?? null).toBeNull()
    })

    it('keeps every challenge hole playable', () => {
        const range = { 3: [140, 220], 4: [330, 470], 5: [470, 600] }
        for (const [feature, holes] of challenge) {
            for (const h of holes) {
                const result = validateHole(h)
                expect(result.issues, `${feature} ${h.seed}`).toEqual([])
                const yards =
                    Math.hypot(h.pin.x - h.tee.x, h.pin.z - h.tee.z) / YD
                expect(yards).toBeLessThanOrEqual(range[h.par][1])
                // Harder than the average hole.
                expect(h.difficulty).toBeGreaterThanOrEqual(0.4)
            }
        }
    })

    it('puts an island green in a ring of water', () => {
        for (const h of challenge.get('island')!) {
            expect(h.par).toBe(3)
            const g = createGround(h)
            for (let k = 0; k < 24; k++) {
                const a = (2 * Math.PI * k) / 24
                let wet = false
                for (let d = 0; d < 70 && !wet; d += 0.5) {
                    wet =
                        g.surface(
                            h.pin.x + Math.cos(a) * d,
                            h.pin.z + Math.sin(a) * d
                        ) === 'water'
                }
                expect(wet, `${h.seed} direction ${k}`).toBe(true)
            }
            // The green stands clear above the water.
            for (const w of h.water) {
                expect(h.pin.y).toBeGreaterThan(w.level + 0.5)
            }
        }
    })

    it('makes steep holes steep', () => {
        for (const h of challenge.get('downhill')!) {
            expect(h.tee.y - h.pin.y, h.seed).toBeGreaterThan(8)
        }
        for (const h of challenge.get('uphill')!) {
            expect(h.pin.y - h.tee.y, h.seed).toBeGreaterThan(6)
        }
        for (const h of challenge.get('hillside')!) {
            // The ground falls across the line of play.
            const g = createGround(h)
            let fall = 0
            let n = 0
            for (let s = 40; s < 120; s += 10) {
                const p = along(h, s)
                fall += Math.abs(
                    g.height(p.x + 15, p.z) - g.height(p.x - 15, p.z)
                )
                n++
            }
            expect(fall / n / 30, h.seed).toBeGreaterThan(0.025)
        }
    })

    it('puts a lake to carry in front of the tee', () => {
        for (const h of challenge.get('carry')!) {
            const g = createGround(h)
            let wet = 0
            let firstDry = -1
            for (let s = 40; s < 260; s += 2) {
                const p = along(h, s)
                const at = g.surface(p.x, p.z)
                if (at === 'water') {
                    wet++
                } else if (wet > 0 && firstDry < 0) {
                    firstDry = s
                }
            }
            // A real carry, but one a driver or a 3 wood makes.
            expect(wet * 2, h.seed).toBeGreaterThan(50)
            expect(firstDry, h.seed).toBeGreaterThan(120)
            expect(firstDry, h.seed).toBeLessThan(190)
        }
    })

    it('narrows the fairway of a chute', () => {
        const width = (h: HoleData): number => {
            // Fairway width across the line, in the landing zone.
            const g = createGround(h)
            const p = along(h, 215)
            const q = along(h, 217)
            const tx = (q.x - p.x) / 2
            const tz = (q.z - p.z) / 2
            let cells = 0
            for (let d = -40; d <= 40; d += 0.25) {
                if (g.surface(p.x - tz * d, p.z + tx * d) === 'fairway') {
                    cells++
                }
            }
            return cells * 0.25
        }
        for (const h of challenge.get('narrow')!) {
            expect(width(h), h.seed).toBeLessThan(25 * YD)
            expect(width(h), h.seed).toBeGreaterThan(18 * YD)
        }
    })

    it('wraps a cape hole around a lake', () => {
        for (const h of challenge.get('cape')!) {
            expect(h.par).toBeGreaterThan(3)
            expect(h.water.length).toBeGreaterThan(0)
            // The hole bends.
            const a = along(h, 0)
            const b = along(h, 150)
            const c = h.centerline[h.centerline.length - 1]
            const h1 = Math.atan2(b.z - a.z, b.x - a.x)
            const h2 = Math.atan2(c.z - b.z, c.x - b.x)
            expect(Math.abs(h2 - h1), h.seed).toBeGreaterThan(0.3)
        }
    })

    it('gives plain holes more variety than version 1', () => {
        let raisedTees = 0
        let ponds = 0
        let relief = 0
        for (let i = 0; i < 30; i++) {
            const h = generateHole(`variety-${i}`, { version: 2 })
            if (h.tee.y > 1) {
                raisedTees++
            }
            // Small ponds in the rough: short outlines.
            for (const w of h.water) {
                let minX = Infinity
                let maxX = -Infinity
                for (const p of w.outline) {
                    minX = Math.min(minX, p.x)
                    maxX = Math.max(maxX, p.x)
                }
                if (maxX - minX < 26) {
                    ponds++
                }
            }
            const t = h.terrain.heights
            let lo = Infinity
            let hi = -Infinity
            for (let k = 0; k < t.length; k++) {
                lo = Math.min(lo, t[k])
                hi = Math.max(hi, t[k])
            }
            relief += hi - lo
        }
        expect(raisedTees).toBeGreaterThan(4)
        expect(raisedTees).toBeLessThan(20)
        expect(ponds).toBeGreaterThan(3)
        expect(relief / 30).toBeGreaterThan(4)
    })
})
