import { describe, expect, it } from 'vitest'

import {
    COURSE_HOLES,
    COURSE_MIN_VERSION,
    CURRENT_VERSION,
    GENERATORS,
    coursePar,
    generateHole,
    planCourse,
    validateHole,
} from '../../../games/fairway/src/course'
import { createStorage } from '../../../games/fairway/src/game/storage'

describe('course plan', () => {
    const seeds = Array.from({ length: 60 }, (_, i) => `course-${i}`)

    it('has nine holes with the par of a real nine-hole course', () => {
        const totals = new Set<number>()
        for (const seed of seeds) {
            const plan = planCourse(seed, { version: CURRENT_VERSION })
            expect(plan.holes).toHaveLength(COURSE_HOLES)
            const par = coursePar(plan)
            expect([35, 36]).toContain(par)
            totals.add(par)
            const threes = plan.holes.filter((x) => x.par === 3).length
            expect(threes).toBeGreaterThanOrEqual(2)
            expect(threes).toBeLessThanOrEqual(3)
        }
        expect(totals).toEqual(new Set([35, 36]))
    })

    it('never starts with a par 3 and never has two in a row', () => {
        for (const seed of seeds) {
            const pars = planCourse(seed, {
                version: CURRENT_VERSION,
            }).holes.map((x) => x.par)
            expect(pars[0]).not.toBe(3)
            for (let i = 1; i < pars.length; i++) {
                expect(pars[i] === 3 && pars[i - 1] === 3).toBe(false)
            }
        }
    })

    it('is deterministic and gives each hole its own seed', () => {
        const a = planCourse('maple', { version: 2, challenge: true })
        const b = planCourse('maple', { version: 2, challenge: true })
        expect(a).toEqual(b)
        expect(new Set(a.holes.map((x) => x.seed)).size).toBe(COURSE_HOLES)
        expect(a.seed).toBe('maple')
        expect(a.version).toBe(2)
        expect(a.challenge).toBe(true)
        expect(
            planCourse('maple', { version: 2 }).holes.map((x) => x.par)
        ).toEqual(a.holes.map((x) => x.par))
        expect(planCourse('birch', { version: 2 })).not.toEqual(
            planCourse('maple', { version: 2 })
        )
    })

    it('marks five challenge holes, a par 3 among them, only when asked', () => {
        for (const seed of seeds) {
            const plain = planCourse(seed, { version: CURRENT_VERSION })
            expect(plain.holes.some((x) => x.challenge)).toBe(false)
            const hard = planCourse(seed, {
                version: CURRENT_VERSION,
                challenge: true,
            })
            const marked = hard.holes.filter((x) => x.challenge)
            expect(marked).toHaveLength(5)
            expect(marked.some((x) => x.par === 3)).toBe(true)
        }
    })

    it('generates every hole with the par of the plan', () => {
        expect(GENERATORS[COURSE_MIN_VERSION]).toBeDefined()
        const plan = planCourse('pine', {
            version: CURRENT_VERSION,
            challenge: true,
        })
        plan.holes.forEach((spec) => {
            const hole = generateHole(spec.seed, {
                version: plan.version,
                par: spec.par,
                challenge: spec.challenge,
            })
            expect(hole.par).toBe(spec.par)
            expect(validateHole(hole).ok).toBe(true)
            if (!spec.challenge) {
                expect(hole.feature ?? null).toBe(null)
            }
        })
    })
})

describe('challenge setting', () => {
    function memory() {
        const map = new Map<string, string>()
        return {
            getItem: (k: string) => map.get(k) ?? null,
            setItem: (k: string, v: string) => void map.set(k, v),
        }
    }

    it('is off by default and is kept', () => {
        const store = memory()
        const s = createStorage(store)
        expect(s.challengeOn()).toBe(false)
        s.setChallengeOn(true)
        expect(createStorage(store).challengeOn()).toBe(true)
        s.setChallengeOn(false)
        expect(createStorage(store).challengeOn()).toBe(false)
        store.setItem('fairway:challenge', '{not json')
        expect(createStorage(store).challengeOn()).toBe(false)
    })
})
