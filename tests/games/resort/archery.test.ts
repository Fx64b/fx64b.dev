import { describe, expect, it } from 'vitest'

import {
    FATIGUE_START_S,
    SWAY_STEADY,
    swayAmplitude,
} from '../../../games/resort/src/game/archery/aim'
import {
    type ArrowWorld,
    FULL_DRAW_SPEED,
    type HitBox,
    baleBoxes,
    boxEntry,
    launchSpeed,
    sightElevation,
    simulateArrow,
    targetGeoms,
} from '../../../games/resort/src/game/archery/flight'
import {
    ROUND_MAX,
    createArcheryRound,
    pickRoundTargets,
} from '../../../games/resort/src/game/archery/round'
import {
    ARROW_RADIUS,
    ringColour,
    scoreAt,
    scoreLabel,
    scoreRing,
} from '../../../games/resort/src/game/archery/scoring'
import {
    ARCHERY_BEST_KEY,
    createArcheryStorage,
} from '../../../games/resort/src/game/archery/storage'
import { makeTestRange } from '../../../games/resort/src/game/archery/testRange'
import type { Prop } from '../../../games/resort/src/shared/island'

const R = 0.61
const W = R / 10

describe('scoring', () => {
    it('scores the rings from 10 out to 1, and 0 outside', () => {
        // Shaft centre in the middle of each ring (no line touched).
        for (let s = 10; s >= 1; s--) {
            const mid = (10 - s + 0.5) * W + ARROW_RADIUS
            expect(scoreRing(mid, R).score).toBe(s)
        }
        expect(scoreRing(R + ARROW_RADIUS + 0.001, R).score).toBe(0)
        expect(scoreRing(5, R).score).toBe(0)
    })

    it('gives the higher ring to an arrow that touches the line', () => {
        // The shaft edge exactly on the 10/9 line, and just inside it.
        expect(scoreRing(W + ARROW_RADIUS, R).score).toBe(10)
        expect(scoreRing(W + ARROW_RADIUS - 1e-4, R).score).toBe(10)
        expect(scoreRing(W + ARROW_RADIUS + 1e-4, R).score).toBe(9)
        // On the 7/6 line.
        expect(scoreRing(4 * W + ARROW_RADIUS, R).score).toBe(7)
        // The outer edge of the 1 ring still counts.
        expect(scoreRing(R + ARROW_RADIUS, R).score).toBe(1)
        expect(scoreRing(R + ARROW_RADIUS + 1e-4, R).score).toBe(0)
    })

    it('marks the inner X ring', () => {
        expect(scoreRing(0, R)).toEqual({ score: 10, x: true })
        expect(scoreRing(R * 0.05 + ARROW_RADIUS, R)).toEqual({
            score: 10,
            x: true,
        })
        expect(scoreRing(R * 0.05 + ARROW_RADIUS + 1e-3, R)).toEqual({
            score: 10,
            x: false,
        })
        expect(scoreAt(0.003, -0.004, R).x).toBe(true)
    })

    it('labels and colours scores', () => {
        expect(scoreLabel({ score: 10, x: true })).toBe('X')
        expect(scoreLabel({ score: 10, x: false })).toBe('10')
        expect(scoreLabel({ score: 0, x: false })).toBe('M')
        expect(ringColour(9)).toBe('gold')
        expect(ringColour(7)).toBe('red')
        expect(ringColour(6)).toBe('blue')
        expect(ringColour(3)).toBe('black')
        expect(ringColour(1)).toBe('white')
        expect(ringColour(0)).toBe('miss')
    })

    it('is safe with bad input', () => {
        expect(scoreRing(Number.NaN, R).score).toBe(0)
        expect(scoreRing(0.1, 0).score).toBe(0)
    })
})

// A flat range along +x at y = 0, targets at 20, 40 and 60 m.
const flat = () => 0
const range = makeTestRange(0, 0, 0, flat, [20, 40, 60], [0, 0, 0])
const geoms = targetGeoms(range)
const eye = { x: 0, y: 1.64, z: 0 }
const origin = { x: 0, y: 1.555, z: 0 }
const calm = { wind: { x: 0, z: 0 }, airDensity: 1.2 }

/** A world with only one target face of any size (the plane of the face). */
function planeWorld(i: number): ArrowWorld {
    return {
        height: () => -1000,
        targets: [{ ...geoms[i], radius: 1e5, bossHalf: 1e5 }],
    }
}

describe('arrow flight', () => {
    it('launches at about 60 m/s at full draw, slower when drawn short', () => {
        expect(launchSpeed(1)).toBe(FULL_DRAW_SPEED)
        expect(FULL_DRAW_SPEED).toBeGreaterThan(55)
        expect(FULL_DRAW_SPEED).toBeLessThan(65)
        expect(launchSpeed(0.5)).toBeLessThan(launchSpeed(1))
        expect(launchSpeed(0)).toBeGreaterThan(0)
    })

    it('drops a sensible amount at 20, 40 and 60 m (level launch, full draw)', () => {
        // High above the ground, so the sea does not stop the arrow.
        const high = { x: 0, y: 50, z: 0 }
        const drops = [0, 1, 2].map((i) => {
            const f = simulateArrow(
                { origin: high, yaw: 0, pitch: 0, speed: FULL_DRAW_SPEED },
                calm,
                planeWorld(i)
            )
            expect(f.hit.kind).toBe('face')
            return { drop: high.y - f.hit.point.y, f }
        })
        // Free fall over the flight time, a little more with drag.
        expect(drops[0].drop).toBeGreaterThan(0.5)
        expect(drops[0].drop).toBeLessThan(0.7)
        expect(drops[1].drop).toBeGreaterThan(2.2)
        expect(drops[1].drop).toBeLessThan(2.7)
        expect(drops[2].drop).toBeGreaterThan(5.1)
        expect(drops[2].drop).toBeLessThan(6.1)
        // Drag: the arrow keeps most of its speed (about 88% at 60 m).
        const keep = drops[2].f.hit.speed / FULL_DRAW_SPEED
        expect(keep).toBeGreaterThan(0.84)
        expect(keep).toBeLessThan(0.92)
        expect(drops[2].f.duration).toBeGreaterThan(1)
        expect(drops[2].f.duration).toBeLessThan(1.15)
    })

    it('sets the sight so that a full draw with no wind hits the centre', () => {
        for (let i = 0; i < 3; i++) {
            const sight = sightElevation(eye, origin, geoms[i], 1.2)
            const los = Math.atan2(geoms[i].centre.y - eye.y, geoms[i].distance)
            // About 1.9, 3.5 and 5.2 degrees.
            expect(sight).toBeGreaterThan(0)
            expect(sight).toBeLessThan(0.1)
            const f = simulateArrow(
                { origin, yaw: 0, pitch: los + sight, speed: FULL_DRAW_SPEED },
                calm,
                { height: flat, targets: geoms }
            )
            expect(f.hit.kind).toBe('face')
            expect(f.hit.target).toBe(i)
            expect(Math.hypot(f.hit.u, f.hit.v)).toBeLessThan(0.005)
        }
    })

    it('drifts downwind, more at a longer distance and in a stronger wind', () => {
        const shoot = (i: number, wz: number) => {
            const sight = sightElevation(eye, origin, geoms[i], 1.2)
            const los = Math.atan2(geoms[i].centre.y - eye.y, geoms[i].distance)
            return simulateArrow(
                { origin, yaw: 0, pitch: los + sight, speed: FULL_DRAW_SPEED },
                { wind: { x: 0, z: wz }, airDensity: 1.2 },
                planeWorld(i)
            ).hit
        }
        // Range along +x: the archer's right is +z (u > 0).
        const right = shoot(2, 4)
        const left = shoot(2, -4)
        expect(right.u).toBeGreaterThan(0.1)
        expect(left.u).toBeCloseTo(-right.u, 3)
        expect(shoot(0, 4).u).toBeLessThan(shoot(1, 4).u)
        expect(shoot(1, 4).u).toBeLessThan(right.u)
        expect(shoot(2, 6).u).toBeGreaterThan(right.u)
        // A light to moderate wind moves the arrow by centimetres, not
        // metres.
        expect(right.u).toBeLessThan(0.4)
        // A head wind makes it fall a little short (low).
        const head = sightElevation(eye, origin, geoms[2], 1.2)
        const los = Math.atan2(geoms[2].centre.y - eye.y, 60)
        const into = simulateArrow(
            { origin, yaw: 0, pitch: los + head, speed: FULL_DRAW_SPEED },
            { wind: { x: -5, z: 0 }, airDensity: 1.2 },
            planeWorld(2)
        ).hit
        expect(into.v).toBeLessThan(-0.01)
    })

    it('hits the face, the straw boss, the ground, or flies on', () => {
        const world: ArrowWorld = { height: flat, targets: geoms }
        const sight = sightElevation(eye, origin, geoms[0], 1.2)
        const los = Math.atan2(geoms[0].centre.y - eye.y, 20)
        const at = (yaw: number, dp: number, draw = 1) =>
            simulateArrow(
                {
                    origin,
                    yaw,
                    pitch: los + sight + dp,
                    speed: launchSpeed(draw),
                },
                calm,
                world
            ).hit
        const face = at(0, 0)
        expect(face.kind).toBe('face')
        expect(face.target).toBe(0)
        // The point stops inside the straw, behind the face plane.
        expect(face.tip.x).toBeGreaterThan(face.point.x + 0.1)
        // 0.46 m to the side at 20 m: past the face (0.4 m), in the boss.
        const bale = at(Math.atan2(0.46, 20), 0)
        expect(bale.kind).toBe('bale')
        expect(bale.target).toBe(0)
        expect(Math.abs(bale.u)).toBeGreaterThan(geoms[0].radius)
        // Low and short: into the ground, stuck at an angle.
        const ground = at(0, -0.08)
        expect(ground.kind).toBe('ground')
        expect(ground.point.y).toBeCloseTo(0, 5)
        expect(ground.dir.y).toBeLessThan(0)
        expect(ground.tip.y).toBeLessThan(0)
        // Far to the side: it flies on past all targets and lands.
        const wide = at(0.3, 0.02)
        expect(wide.kind).toBe('ground')
        expect(Math.hypot(wide.point.x, wide.point.z)).toBeGreaterThan(25)
        // A weak, early release falls low.
        const weak = at(0, 0, 0.6)
        expect(weak.kind === 'ground' || weak.v < -0.2).toBe(true)
    })

    it('lands in the sea as water', () => {
        const hit = simulateArrow(
            { origin, yaw: 0, pitch: 0.2, speed: 60 },
            calm,
            { height: (x) => (x > 30 ? -3 : 0), targets: [] }
        ).hit
        expect(hit.kind).toBe('water')
    })

    it('stops in a bale prop', () => {
        const props: Prop[] = [
            {
                kind: 'bale',
                x: 30,
                z: 0,
                y: 0,
                rotation: Math.PI / 2,
                scale: 1,
                variant: 0,
            },
            {
                kind: 'bench',
                x: 31,
                z: 0,
                y: 0,
                rotation: 0,
                scale: 1,
                variant: 0,
            },
        ]
        const boxes = baleBoxes(props, { x: 0, y: 0, z: 0 }, 100)
        expect(boxes).toHaveLength(1)
        // Turned by pi/2: long along z (1.2 m), thin along x (0.5 m).
        const b: HitBox = boxes[0]
        expect(boxEntry(b, 29, 0.5, 0.5, 31, 0.5, 0.5)).toBeGreaterThan(0)
        expect(boxEntry(b, 29, 0.5, 0.7, 31, 0.5, 0.7)).toBe(-1)
        expect(boxEntry(b, 29, 1.0, 0, 31, 1.0, 0)).toBe(-1)
        const hit = simulateArrow(
            { origin: { x: 0, y: 0.5, z: 0 }, yaw: 0, pitch: 0.042, speed: 60 },
            calm,
            { height: flat, targets: [], boxes }
        ).hit
        expect(hit.kind).toBe('bale')
        expect(hit.target).toBe(-1)
        expect(hit.point.x).toBeCloseTo(29.75, 1)
    })

    it('is deterministic', () => {
        const run = () =>
            simulateArrow(
                { origin, yaw: 0.01, pitch: 0.05, speed: 57 },
                { wind: { x: 1, z: 2 }, airDensity: 1.2 },
                { height: flat, targets: geoms }
            )
        const a = run()
        const b = run()
        expect(a.hit).toEqual(b.hit)
        expect(Array.from(a.samples)).toEqual(Array.from(b.samples))
    })
})

describe('aim sway', () => {
    it('is steady at full draw, then grows slowly with fatigue', () => {
        const drawingStart = swayAmplitude(true, 0.2, 0)
        const steady = swayAmplitude(true, 1, 0)
        expect(drawingStart).toBeGreaterThan(steady)
        expect(steady).toBe(SWAY_STEADY)
        expect(swayAmplitude(true, 1, FATIGUE_START_S)).toBe(SWAY_STEADY)
        const tired = swayAmplitude(true, 1, FATIGUE_START_S + 4)
        const very = swayAmplitude(true, 1, FATIGUE_START_S + 30)
        expect(tired).toBeGreaterThan(steady)
        expect(very).toBeGreaterThan(tired)
        expect(very).toBe(swayAmplitude(true, 1, FATIGUE_START_S + 60))
    })
})

describe('round rules', () => {
    const big = makeTestRange(0, 0, 0, flat, [18, 41, 59, 80], [0, 0, 0, 0])

    it('picks the targets nearest to 20, 40 and 60 m', () => {
        expect(pickRoundTargets(big)).toEqual([0, 1, 2])
        const two = makeTestRange(0, 0, 0, flat, [30, 50], [0, 0])
        const picked = pickRoundTargets(two)
        expect(picked).toHaveLength(3)
        expect(picked[0]).toBe(0)
    })

    it('plays 9 arrows in three ends, totals out of 90', () => {
        const r = createArcheryRound(big, { kind: 'round' })
        expect(ROUND_MAX).toBe(90)
        const scores = [10, 9, 9, 8, 7, 0, 6, 5, 10] as const
        const ends: boolean[] = []
        scores.forEach((s, i) => {
            expect(r.end()).toBe(Math.floor(i / 3))
            expect(r.target()).toBe(Math.floor(i / 3))
            expect(r.arrowInEnd()).toBe(i % 3)
            const { endDone, record } = r.record({
                score: s,
                x: i === 0,
                kind: s ? 'face' : 'ground',
                u: 0,
                v: 0,
                faceRadius: 0.61,
            })
            expect(record.target).toBe(Math.floor(i / 3))
            ends.push(endDone)
        })
        expect(ends).toEqual([
            false,
            false,
            true,
            false,
            false,
            true,
            false,
            false,
            true,
        ])
        expect(r.done()).toBe(true)
        expect(r.total()).toBe(64)
        expect(r.xs()).toBe(1)
        expect(r.tens()).toBe(2)
        expect(r.endTotal(0)).toBe(28)
        expect(r.endTotal(1)).toBe(15)
        expect(r.endArrows(2).map((a) => a.score)).toEqual([6, 5, 10])
        expect(() =>
            r.record({
                score: 1,
                x: false,
                kind: 'face',
                u: 0,
                v: 0,
                faceRadius: 1,
            })
        ).toThrow()
    })

    it('practice runs in ends of 6 at one target, and can change target', () => {
        const r = createArcheryRound(big, { kind: 'practice', target: 3 })
        const a = {
            score: 5 as const,
            x: false,
            kind: 'face' as const,
            u: 0,
            v: 0,
            faceRadius: 0.6,
        }
        for (let i = 0; i < 6; i++) {
            expect(r.target()).toBe(3)
            const res = r.record(a)
            expect(res.endDone).toBe(i === 5)
        }
        expect(r.end()).toBe(1)
        expect(r.done()).toBe(false)
        r.record(a)
        r.setPracticeTarget(0)
        expect(r.end()).toBe(2)
        expect(r.target()).toBe(0)
        expect(r.arrowInEnd()).toBe(0)
    })
})

describe('archery storage', () => {
    function memory() {
        const m = new Map<string, string>()
        return {
            getItem: (k: string) => m.get(k) ?? null,
            setItem: (k: string, v: string) => {
                m.set(k, v)
            },
            m,
        }
    }

    it('keeps the best round (higher total, then more Xs)', () => {
        const store = memory()
        const s = createArcheryStorage(store)
        expect(s.best()).toBeNull()
        const round = (total: number, xs: number) => ({
            total,
            xs,
            arrows: [total],
            date: '2026-12-01',
        })
        expect(s.saveBest(round(70, 1))).toBe(true)
        expect(s.saveBest(round(65, 5))).toBe(false)
        expect(s.saveBest(round(70, 1))).toBe(false)
        expect(s.saveBest(round(70, 2))).toBe(true)
        expect(s.saveBest(round(81, 0))).toBe(true)
        expect(s.best()?.total).toBe(81)
        expect(store.m.has(ARCHERY_BEST_KEY)).toBe(true)
        expect(ARCHERY_BEST_KEY.startsWith('resort:')).toBe(true)
    })

    it('works without storage and with broken data', () => {
        const none = createArcheryStorage(null)
        expect(none.best()).toBeNull()
        expect(none.saveBest({ total: 1, xs: 0, arrows: [], date: '' })).toBe(
            true
        )
        const broken = createArcheryStorage({
            getItem: () => '{not json',
            setItem: () => {
                throw new Error('full')
            },
        })
        expect(broken.best()).toBeNull()
        expect(
            broken.saveBest({ total: 50, xs: 0, arrows: [], date: '' })
        ).toBe(false)
    })
})
