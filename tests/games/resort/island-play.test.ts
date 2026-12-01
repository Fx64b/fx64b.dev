// The nine island holes, played with the real rules and physics.
import { describe, expect, it } from 'vitest'

import { createGround } from '../../../games/resort/src/course'
import { createRound, playShot } from '../../../games/resort/src/game/round'
import { generateIsland } from '../../../games/resort/src/island'
import type { ClubId } from '../../../games/resort/src/physics'
import type { HoleData, Vec2 } from '../../../games/resort/src/shared/hole'
import { clubFor, playHole } from './island-helpers'

const island = generateIsland()
const hole = (n: number) => island.holes[n - 1]

/**
 * Walk the straight line from a to b. Returns the distances from a where
 * the water starts and where it ends (the last water point), or null.
 */
function waterOnLine(
    data: HoleData,
    a: Vec2,
    b: Vec2
): { from: number; to: number; length: number } | null {
    const g = createGround(data)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    let from = -1
    let to = -1
    for (let s = 0; s <= length; s += 0.5) {
        const t = s / length
        if (
            g.surface(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) === 'water'
        ) {
            if (from < 0) {
                from = s
            }
            to = s
        }
    }
    return from < 0 ? null : { from, to, length }
}

/** Distance from a along the line to b where the fairway starts. */
function fairwayStart(data: HoleData, a: Vec2, b: Vec2): number {
    const g = createGround(data)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    for (let s = 0; s <= length; s += 0.5) {
        const t = s / length
        if (
            g.surface(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) ===
            'fairway'
        ) {
            return s
        }
    }
    return Infinity
}

function shot(
    data: HoleData,
    from: Vec2 | null,
    club: ClubId,
    target: Vec2,
    power: number
) {
    const round = createRound(data)
    if (from) {
        round.ball = {
            x: from.x,
            y: round.ground.height(from.x, from.z),
            z: from.z,
        }
        round.lie = round.ground.surface(from.x, from.z)
    }
    const start = { ...round.ball }
    const aim = Math.atan2(target.z - start.z, target.x - start.x)
    const out = playShot(round, { club, aim, power })
    return { round, out, start }
}

describe('a round on the island', () => {
    it('can be played to par or near it along the plan of each hole', () => {
        let total = 0
        for (const h of island.holes) {
            const r = playHole(h)
            expect(r.holed, `hole ${h.number}`).toBe(true)
            expect(r.penalties, `hole ${h.number}`).toBe(0)
            expect(r.strokes, `hole ${h.number}`).toBeLessThanOrEqual(
                h.hole.par + 2
            )
            total += r.strokes
        }
        expect(total).toBeLessThanOrEqual(36 + 9)
    })

    it('can be played with every pin', () => {
        for (const h of island.holes) {
            for (let i = 1; i < h.pins.length; i++) {
                const data = { ...h.hole, pin: { ...h.pins[i] } }
                const r = playHole(h, data)
                expect(r.holed, `hole ${h.number} pin ${i}`).toBe(true)
                expect(r.strokes).toBeLessThanOrEqual(h.hole.par + 3)
            }
        }
    })
})

describe('hole 3, the island green', () => {
    const h = hole(3)
    const data = h.hole

    it('is a par 3 over the sea onto a small island', () => {
        expect(data.par).toBe(3)
        const length = Math.hypot(
            data.pin.x - data.tee.x,
            data.pin.z - data.tee.z
        )
        expect(length).toBeGreaterThan(125)
        expect(length).toBeLessThan(155)
        const water = waterOnLine(data, data.tee, data.pin)!
        // The sea starts in front of the tee and ends at the island.
        expect(water.from).toBeLessThan(50)
        expect(water.to).toBeGreaterThan(105)
        expect(water.to).toBeLessThan(length - 12)
        // The sea is all around the green: go 45 m from the pin in eight
        // directions.
        const g = createGround(data)
        for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4
            expect(
                g.surface(
                    data.pin.x + 45 * Math.cos(a),
                    data.pin.z + 45 * Math.sin(a)
                )
            ).toBe('water')
        }
        expect(data.bunkers.some((b) => b.greenside)).toBe(true)
    })

    it('holds a full shot and drowns a weak one', () => {
        const good = shot(data, null, 'iron7', data.pin, 0.95)
        expect(good.out.penalty).toBe(0)
        expect(['green', 'firstCut', 'rough', 'bunker']).toContain(good.out.lie)
        const weak = shot(data, null, 'iron7', data.pin, 0.7)
        expect(weak.out.notes).toContain('water')
        expect(weak.out.penalty).toBe(1)
    })
})

describe('hole 4, the tee on an islet', () => {
    const h = hole(4)
    const data = h.hole
    const target = h.targets![0]
    const bail = { x: -752, z: 372 }

    it('starts on an islet in the sea', () => {
        expect(data.par).toBe(4)
        const g = createGround(data)
        for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4
            expect(
                g.surface(
                    data.tee.x + 40 * Math.cos(a),
                    data.tee.z + 40 * Math.sin(a)
                )
            ).toBe('water')
        }
    })

    it('needs a carry of 150 to 180 m to the fairway, less on the bail-out line', () => {
        const water = waterOnLine(data, data.tee, target)!
        expect(water.from).toBeLessThan(35)
        expect(water.to).toBeGreaterThan(120)
        const carry = fairwayStart(data, data.tee, target)
        expect(carry).toBeGreaterThan(140)
        expect(carry).toBeLessThan(180)
        const easy = fairwayStart(data, data.tee, bail)
        expect(easy).toBeLessThan(carry - 15)
        expect(waterOnLine(data, data.tee, bail)!.to).toBeLessThan(
            water.to - 15
        )
    })

    it('rewards a full drive, drowns a weak one, and has a safe line', () => {
        const drive = shot(data, null, 'wood3', target, 1)
        expect(drive.out.penalty).toBe(0)
        expect(['fairway', 'firstCut']).toContain(drive.out.lie)
        const weak = shot(data, null, 'wood3', target, 0.62)
        expect(weak.out.notes).toContain('water')
        // The same weak swing on the bail-out line stays dry.
        const safe = shot(data, null, 'iron7', bail, 0.92)
        expect(safe.out.penalty).toBe(0)
        expect(['fairway', 'firstCut', 'rough']).toContain(safe.out.lie)
        expect(safe.out.result.carry).toBeLessThan(drive.out.result.carry - 40)
    })
})

describe('hole 2, from island to island', () => {
    const h = hole(2)
    const data = h.hole
    const [first, second] = h.targets!

    it('has sea before the fairway island and before the green island', () => {
        expect(data.par).toBe(5)
        const a = waterOnLine(data, data.tee, first)!
        expect(a.to - a.from).toBeGreaterThan(50)
        const carry = fairwayStart(data, data.tee, first)
        expect(carry).toBeGreaterThan(140)
        expect(carry).toBeLessThan(180)
        const b = waterOnLine(data, second, data.pin)!
        expect(b.to - b.from).toBeGreaterThan(50)
        // Both islands are islands: no dry way from the tee to the green.
        const g = createGround(data)
        expect(g.surface(first.x, first.z)).toBe('fairway')
        expect(g.surface(second.x, second.z)).toBe('fairway')
    })

    it('allows a layup and a short third shot', () => {
        const drive = shot(data, null, 'driver', first, 0.95)
        expect(drive.out.penalty).toBe(0)
        expect(drive.out.lie).toBe('fairway')
        const toSecond = Math.hypot(
            second.x - drive.round.ball.x,
            second.z - drive.round.ball.z
        )
        const pick = clubFor(drive.round, toSecond - 10)
        const layup = shot(
            data,
            drive.round.ball,
            pick.club,
            second,
            pick.power
        )
        expect(layup.out.penalty).toBe(0)
        expect(['fairway', 'firstCut']).toContain(layup.out.lie)
        const left = Math.hypot(
            data.pin.x - layup.round.ball.x,
            data.pin.z - layup.round.ball.z
        )
        expect(left).toBeLessThan(165)
        const weak = shot(data, null, 'driver', first, 0.6)
        expect(weak.out.notes).toContain('water')
    })
})

describe('water drops on the sea holes', () => {
    it('always puts the ball on dry land inside the hole', () => {
        const clubs: ClubId[] = ['driver', 'iron5', 'iron9', 'sw']
        let drops = 0
        for (const n of [2, 3, 4]) {
            const h = hole(n)
            const data = h.hole
            const starts: (Vec2 | null)[] = [null]
            for (const t of h.targets!.slice(0, -1)) {
                starts.push(t)
            }
            for (const from of starts) {
                const origin = from ?? data.tee
                const next =
                    h.targets!.find(
                        (t) => Math.hypot(t.x - origin.x, t.z - origin.z) > 60
                    ) ?? data.pin
                const base = Math.atan2(next.z - origin.z, next.x - origin.x)
                for (const club of clubs) {
                    for (const power of [0.45, 0.75, 1]) {
                        for (let turn = -60; turn <= 60; turn += 15) {
                            const aim = base + (turn * Math.PI) / 180
                            const target = {
                                x: origin.x + Math.cos(aim) * 100,
                                z: origin.z + Math.sin(aim) * 100,
                            }
                            const { round, out, start } = shot(
                                data,
                                from,
                                club,
                                target,
                                power
                            )
                            if (!out.notes.includes('water')) {
                                continue
                            }
                            drops++
                            const b = round.ball
                            const where = `hole ${n} ${club} ${power} ${turn}`
                            expect(out.penalty, where).toBe(1)
                            const lie = round.ground.surface(b.x, b.z)
                            expect(lie, where).not.toBe('water')
                            expect(lie, where).not.toBe('ob')
                            expect(b.y, where).toBeGreaterThan(-0.05)
                            // On the way of the shot, so not past the
                            // point where the ball went in.
                            const flown = Math.hypot(
                                out.result.rest.x - start.x,
                                out.result.rest.z - start.z
                            )
                            expect(
                                Math.hypot(b.x - start.x, b.z - start.z),
                                where
                            ).toBeLessThan(flown + 1)
                            // The ground at the drop is not a cliff.
                            const normal = round.ground.normal(b.x, b.z)
                            expect(normal.y, where).toBeGreaterThan(0.75)
                        }
                    }
                }
            }
        }
        expect(drops).toBeGreaterThan(150)
    })
})
