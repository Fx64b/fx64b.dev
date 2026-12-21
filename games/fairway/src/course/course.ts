// A course of nine holes from one seed: the par of each hole, its seed and
// which holes are challenge holes. The plan is plain data and depends only
// on (seed, version, challenge), so a link to a course gives every player
// the same nine holes.
import { createRng } from './prng'

/** Holes in a course. */
export const COURSE_HOLES = 9

/**
 * The first generator version that obeys HoleOptions (par and challenge).
 * Courses need it: version 1 ignores the par of the plan.
 */
export const COURSE_MIN_VERSION = 2

export interface CourseHole {
    /** Seed of the hole. */
    seed: string
    par: 3 | 4 | 5
    /** True for a challenge hole (see HoleOptions). */
    challenge: boolean
}

export interface CoursePlan {
    seed: string
    /** Generator version of every hole. */
    version: number
    /** True if the player asked for challenge holes. */
    challenge: boolean
    holes: CourseHole[]
}

export interface CourseOptions {
    version: number
    challenge?: boolean
}

/**
 * Par mixes of real nine-hole courses: two par 3s and two par 5s (par 36),
 * or one par 5 less or one par 3 more (par 35).
 */
const MIXES: { weight: number; pars: (3 | 4 | 5)[] }[] = [
    { weight: 0.6, pars: [3, 3, 4, 4, 4, 4, 4, 5, 5] },
    { weight: 0.25, pars: [3, 3, 4, 4, 4, 4, 4, 4, 5] },
    { weight: 0.15, pars: [3, 3, 3, 4, 4, 4, 4, 5, 5] },
]

/** Challenge holes in a course with the challenge option on. */
const CHALLENGE_HOLES = 5

export function planCourse(seed: string, opts: CourseOptions): CoursePlan {
    const rng = createRng(`course:${seed}`, 'plan')
    const roll = rng.next()
    let run = 0
    let pars = MIXES[MIXES.length - 1].pars
    for (const mix of MIXES) {
        run += mix.weight
        if (roll < run) {
            pars = mix.pars
            break
        }
    }
    // The par 4s and 5s in a random order, then each par 3 into its own
    // gap between them: never as the first hole and never two in a row.
    const longer = pars.filter((p) => p !== 3)
    for (let i = longer.length - 1; i > 0; i--) {
        const j = rng.int(0, i)
        const t = longer[i]
        longer[i] = longer[j]
        longer[j] = t
    }
    const gaps = new Set<number>()
    const threes = pars.length - longer.length
    while (gaps.size < threes) {
        gaps.add(rng.int(1, longer.length))
    }
    const order: (3 | 4 | 5)[] = []
    for (let i = 0; i < longer.length; i++) {
        order.push(longer[i])
        if (gaps.has(i + 1)) {
            order.push(3)
        }
    }
    // Which holes are challenge holes: spread over the round, always at
    // least one par 3 (the island greens are par 3s).
    const picked = new Set<number>()
    if (opts.challenge) {
        const short = order
            .map((p, i) => (p === 3 ? i : -1))
            .filter((i) => i >= 0)
        picked.add(short[rng.int(0, short.length - 1)])
        while (picked.size < CHALLENGE_HOLES) {
            picked.add(rng.int(0, COURSE_HOLES - 1))
        }
    }
    return {
        seed,
        version: opts.version,
        challenge: opts.challenge === true,
        holes: order.map((par, i) => ({
            seed: `${seed}/${i + 1}`,
            par,
            challenge: picked.has(i),
        })),
    }
}

/** Total par of a course. */
export function coursePar(plan: CoursePlan): number {
    let total = 0
    for (const h of plan.holes) {
        total += h.par
    }
    return total
}
