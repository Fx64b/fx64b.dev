import { describe, expect, it } from 'vitest'

import {
    CLUBS,
    CLUB_ORDER,
    type ClubId,
    type LieDetail,
    type SurfaceId,
    launchFor,
    lieEffectFor,
    lieLabel,
    nominalCarry,
} from '../../../games/fairway/src/physics'
import { hit } from './helpers'

const FULL_CLUBS = CLUB_ORDER.filter((id) => id !== 'putter')

/** A full shot from this lie, landing on flat fairway. */
function from(club: ClubId, lie: SurfaceId, detail?: LieDetail, power = 1) {
    const launch = launchFor(club, power, lie, detail)
    const result = hit(launch)
    return {
        launch,
        result,
        /** Carry and total as parts of the carry from the fairway. */
        carry: result.carry / nominalCarry(club),
        total: result.total / nominalCarry(club),
    }
}

describe('lie without detail', () => {
    it('plays as before', () => {
        for (const id of FULL_CLUBS) {
            const c = CLUBS[id]
            expect(launchFor(id, 1, 'fairway')).toEqual({
                speed: c.ballSpeed,
                launchAngle: c.launchAngle,
                spin: c.spin,
                rolling: false,
            })
            // Rough: the speed for 85% of the carry, then 70% of the spin.
            const rough = launchFor(id, 0.8, 'rough')
            const fair = launchFor(id, 0.8 * 0.85, 'fairway')
            expect(rough.speed).toBe(fair.speed)
            expect(rough.spin).toBeCloseTo(fair.spin * 0.7, 9)
            expect(rough.launchAngle).toBe(c.launchAngle)
            const bunker = launchFor(id, 0.8, 'bunker')
            expect(bunker.speed).toBe(launchFor(id, 0.8 * 0.8).speed)
        }
    })

    it('is the same as normal quality', () => {
        for (const lie of ['rough', 'firstCut', 'fairway', 'tee'] as const) {
            expect(launchFor('iron7', 0.7, lie, { quality: 'normal' })).toEqual(
                launchFor('iron7', 0.7, lie)
            )
            expect(launchFor('iron7', 0.7, lie, {})).toEqual(
                launchFor('iron7', 0.7, lie)
            )
        }
    })

    it('does not change fairway, tee and green with any detail', () => {
        const detail: LieDetail = { quality: 'poor', bunker: 'greenside' }
        for (const lie of ['fairway', 'tee', 'green'] as const) {
            expect(launchFor('iron5', 0.9, lie, detail)).toEqual(
                launchFor('iron5', 0.9)
            )
        }
        expect(launchFor('putter', 0.5, 'bunker', detail)).toEqual(
            launchFor('putter', 0.5)
        )
    })
})

describe('rough quality', () => {
    it.each(FULL_CLUBS)('%s: poor < normal < good', (id) => {
        const good = from(id, 'rough', { quality: 'good' })
        const normal = from(id, 'rough', { quality: 'normal' })
        const poor = from(id, 'rough', { quality: 'poor' })
        expect(poor.carry).toBeLessThan(normal.carry)
        expect(normal.carry).toBeLessThan(good.carry)
        expect(poor.total).toBeLessThan(normal.total)
        expect(normal.total).toBeLessThan(good.total)
        expect(poor.carry).toBeGreaterThan(0.64)
        expect(poor.carry).toBeLessThan(0.73)
        // A poor lie has a bit more spin for its speed than a normal one.
        expect(poor.launch.spin / poor.launch.speed).toBeGreaterThan(
            normal.launch.spin / normal.launch.speed
        )
    })

    it('makes a flyer from a good lie', () => {
        for (const id of ['iron5', 'iron7', 'iron9', 'pw'] as const) {
            const fairway = from(id, 'fairway')
            const flyer = from(id, 'rough', { quality: 'good' })
            // About as far through the air ...
            expect(flyer.carry).toBeGreaterThan(0.95)
            expect(flyer.carry).toBeLessThan(0.99)
            // ... with about half the spin, lower, and with much more roll.
            const spinRate = (l: typeof flyer.launch) => l.spin / l.speed
            expect(
                spinRate(flyer.launch) / spinRate(fairway.launch)
            ).toBeCloseTo(0.5, 9)
            expect(flyer.result.apex!.position.y).toBeLessThan(
                fairway.result.apex!.position.y
            )
            const roll = (r: typeof flyer.result) => r.total - r.carry
            expect(roll(flyer.result)).toBeGreaterThan(roll(fairway.result) + 8)
            expect(flyer.total).toBeGreaterThan(fairway.total)
        }
        // A driver needs its spin to stay up: its flyer falls short.
        const driver = from('driver', 'rough', { quality: 'good' })
        expect(driver.carry).toBeGreaterThan(0.9)
        expect(driver.carry).toBeLessThan(0.97)
    })

    it('scales with power', () => {
        const full = from('iron7', 'rough', { quality: 'poor' })
        const half = from('iron7', 'rough', { quality: 'poor' }, 0.5)
        expect(half.carry / full.carry).toBeCloseTo(0.5, 2)
    })

    it('has a light effect in the first cut', () => {
        const good = from('iron7', 'firstCut', { quality: 'good' })
        const normal = from('iron7', 'firstCut', { quality: 'normal' })
        const poor = from('iron7', 'firstCut', { quality: 'poor' })
        expect(good.carry).toBeCloseTo(0.98, 2)
        expect(normal.carry).toBeCloseTo(0.95, 2)
        expect(poor.carry).toBeCloseTo(0.9, 2)
        expect(poor.carry).toBeGreaterThan(
            from('iron7', 'rough', { quality: 'normal' }).carry - 0.05
        )
    })
})

describe('bunkers', () => {
    it('punishes long clubs in a fairway bunker', () => {
        const carry = (id: ClubId) =>
            from(id, 'bunker', { bunker: 'fairway' }).carry
        // The woods come out slow and low and run: judge them by the total.
        const total = (id: ClubId) =>
            from(id, 'bunker', { bunker: 'fairway' }).total
        expect(carry('driver')).toBeCloseTo(0.29, 2)
        expect(carry('wood3')).toBeCloseTo(0.34, 2)
        expect(total('driver')).toBeGreaterThan(0.5)
        expect(total('driver')).toBeLessThan(0.6)
        expect(total('wood3')).toBeGreaterThan(0.57)
        expect(total('wood3')).toBeLessThan(0.67)
        expect(carry('iron5')).toBeCloseTo(0.73, 2)
        expect(carry('iron7')).toBeCloseTo(0.78, 2)
        expect(carry('iron9')).toBeCloseTo(0.82, 2)
        expect(carry('pw')).toBeCloseTo(0.85, 2)
        expect(carry('sw')).toBeCloseTo(0.85, 2)
        // Shorter clubs lose less, in order.
        const parts = FULL_CLUBS.map(
            (id) => lieEffectFor(id, 'bunker', { bunker: 'fairway' }).distance
        )
        for (let i = 1; i < parts.length; i++) {
            expect(parts[i]).toBeGreaterThanOrEqual(parts[i - 1])
        }
        // Among the irons a longer club still goes further in metres, and
        // a 5 iron now beats a wood.
        const metres = FULL_CLUBS.map(
            (id) => from(id, 'bunker', { bunker: 'fairway' }).result.total
        )
        expect(metres[2]).toBeGreaterThan(metres[3])
        expect(metres[2]).toBeGreaterThan(metres[1])
        // A wood out of the sand comes out low.
        expect(
            from('driver', 'bunker', { bunker: 'fairway' }).launch.launchAngle
        ).toBeLessThan(CLUBS.driver.launchAngle)
    })

    it('wants a wedge in a greenside bunker', () => {
        const greenside: LieDetail = { bunker: 'greenside' }
        for (const wedge of ['pw', 'sw'] as const) {
            const shot = from(wedge, 'bunker', greenside)
            expect(shot.carry).toBeCloseTo(0.88, 2)
            // An explosion shot: higher and with less spin.
            expect(shot.launch.launchAngle).toBeGreaterThan(
                CLUBS[wedge].launchAngle
            )
            expect(shot.launch.spin / shot.launch.speed).toBeLessThan(
                (CLUBS[wedge].spin / CLUBS[wedge].ballSpeed) * 0.7
            )
        }
        for (const id of [
            'driver',
            'wood3',
            'iron5',
            'iron7',
            'iron9',
        ] as const) {
            const shot = from(id, 'bunker', greenside)
            // It catches the lip: a short hop and a run, 0.40 to 0.50 of
            // the normal carry in total.
            expect(shot.carry).toBeLessThan(0.15)
            expect(shot.total).toBeGreaterThan(0.4)
            expect(shot.total).toBeLessThan(0.5)
            expect(shot.launch.launchAngle).toBeLessThan(CLUBS[id].launchAngle)
            expect(shot.result.apex!.position.y).toBeLessThan(2)
            // Worse than the same club from a fairway bunker.
            expect(shot.total).toBeLessThan(
                from(id, 'bunker', { bunker: 'fairway' }).total
            )
        }
        // The wedge keeps far more of its distance than a long club.
        expect(from('sw', 'bunker', greenside).carry).toBeGreaterThan(
            5 * from('iron5', 'bunker', greenside).carry
        )
        expect(from('sw', 'bunker', greenside).total).toBeGreaterThan(
            1.9 * from('iron5', 'bunker', greenside).total
        )
    })
})

describe('lie table and labels', () => {
    it('gives the factors of a lie', () => {
        expect(lieEffectFor('iron7', 'fairway')).toMatchObject({
            distance: 1,
            spin: 1,
            launch: 1,
        })
        expect(lieEffectFor('iron7', 'rough')).toMatchObject({
            distance: 0.85,
            spin: 0.7,
            solved: false,
        })
        expect(lieEffectFor('iron7', 'rough', { quality: 'good' })).toEqual({
            distance: 0.97,
            spin: 0.5,
            launch: 1,
            solved: true,
        })
        expect(
            lieEffectFor('putter', 'bunker', { bunker: 'greenside' })
        ).toEqual(lieEffectFor('putter', 'fairway'))
    })

    it('names the lie', () => {
        expect(lieLabel('fairway')).toBe('Fairway')
        expect(lieLabel('rough')).toBe('Rough')
        expect(lieLabel('rough', { quality: 'good' })).toBe('Rough, sitting up')
        expect(lieLabel('rough', { quality: 'poor' })).toBe(
            'Rough, sitting down'
        )
        expect(lieLabel('firstCut', { quality: 'good' })).toBe(
            'First cut, sitting up'
        )
        expect(lieLabel('bunker')).toBe('Bunker')
        expect(lieLabel('bunker', { bunker: 'fairway' })).toBe('Fairway bunker')
        expect(lieLabel('bunker', { bunker: 'greenside' })).toBe(
            'Greenside bunker'
        )
        expect(lieLabel('fairway', { quality: 'poor' })).toBe('Fairway')
    })
})
