// The rules of an archery round. Pure logic, no DOM and no Three.js.
//
// Round: 9 arrows in three ends of 3 arrows: the first end at the target
// near 20 m, then 40 m, then 60 m. Each arrow scores 10 (with an X in the
// inner ring) down to 1, or 0 for a miss. The total is out of 90.
// Practice: endless arrows at one target, in ends of 6.
import type { ArcheryRange } from '../../shared/island'
import type { ArrowHitKind } from './flight'
import type { ArrowScore } from './scoring'

export const ARROWS_PER_END = 3
export const ROUND_ENDS = 3
export const ROUND_ARROWS = ARROWS_PER_END * ROUND_ENDS
export const ROUND_MAX = ROUND_ARROWS * 10
/** Distances of the three ends, in m. */
export const ROUND_DISTANCES: readonly number[] = [20, 40, 60]
/** Arrows in one practice end (then the arrows are pulled). */
export const PRACTICE_END = 6

export type ArcheryMode =
    { kind: 'round' } | { kind: 'practice'; target: number }

export interface ArrowRecord {
    /** End number, 0 first. */
    end: number
    /** Index of the target in the range. */
    target: number
    score: ArrowScore
    x: boolean
    kind: ArrowHitKind
    /** Place on the face, m from the centre (0 for ground and water). */
    u: number
    v: number
    /** Face radius of the target, m. */
    faceRadius: number
}

export type ArrowInput = Omit<ArrowRecord, 'end' | 'target'>

/**
 * The target index for each end of a round: the target nearest to each
 * of ROUND_DISTANCES. A range with fewer targets uses a target again.
 */
export function pickRoundTargets(range: ArcheryRange): number[] {
    const ts = range.targets
    if (ts.length === 0) {
        return []
    }
    const used = new Set<number>()
    return ROUND_DISTANCES.map((want) => {
        let best = -1
        let bestD = Infinity
        for (let i = 0; i < ts.length; i++) {
            const d = Math.abs(ts[i].distance - want) + (used.has(i) ? 1e4 : 0)
            if (d < bestD) {
                bestD = d
                best = i
            }
        }
        used.add(best)
        return best
    })
}

export interface ArcheryRound {
    readonly mode: ArcheryMode
    /** Target of each end of a round; one entry in practice. */
    readonly ends: readonly number[]
    readonly arrows: readonly ArrowRecord[]
    /** The end of the next arrow (0 first). */
    end(): number
    /** The next arrow in its end (0 first). */
    arrowInEnd(): number
    /** Arrows in one end. */
    readonly perEnd: number
    /** Target of the next arrow. */
    target(): number
    done(): boolean
    total(): number
    xs(): number
    tens(): number
    /** The arrows of an end. */
    endArrows(end: number): ArrowRecord[]
    endTotal(end: number): number
    /** Record the next arrow. */
    record(a: ArrowInput): { record: ArrowRecord; endDone: boolean }
    /** Practice only: shoot at another target from the next arrow on. A
     *  new end starts. */
    setPracticeTarget(target: number): void
}

export function createArcheryRound(
    range: ArcheryRange,
    mode: ArcheryMode
): ArcheryRound {
    const practice = mode.kind === 'practice'
    const ends: number[] = practice ? [mode.target] : pickRoundTargets(range)
    const perEnd = practice ? PRACTICE_END : ARROWS_PER_END
    const arrows: ArrowRecord[] = []
    // Arrows shot before the current practice end, and that end's number.
    let endStart = 0
    let endIndex = 0
    let practiceTarget = practice ? mode.target : -1

    const sum = (list: readonly ArrowRecord[]) =>
        list.reduce((s, a) => s + a.score, 0)

    const round: ArcheryRound = {
        mode,
        get ends() {
            return ends
        },
        arrows,
        perEnd,
        end: () => endIndex,
        arrowInEnd: () => arrows.length - endStart,
        target() {
            if (practice) {
                return practiceTarget
            }
            return ends[Math.min(endIndex, ends.length - 1)] ?? -1
        },
        done: () => !practice && arrows.length >= ROUND_ARROWS,
        total: () => sum(arrows),
        xs: () => arrows.filter((a) => a.x).length,
        tens: () => arrows.filter((a) => a.score === 10).length,
        endArrows: (end) => arrows.filter((a) => a.end === end),
        endTotal: (end) => sum(arrows.filter((a) => a.end === end)),
        record(a) {
            if (round.done()) {
                throw new Error('The round is complete')
            }
            const rec: ArrowRecord = {
                ...a,
                end: endIndex,
                target: round.target(),
            }
            arrows.push(rec)
            const endDone = arrows.length - endStart >= perEnd
            if (endDone) {
                endIndex++
                endStart = arrows.length
            }
            return { record: rec, endDone }
        },
        setPracticeTarget(target) {
            if (!practice) {
                return
            }
            practiceTarget = target
            ends[0] = target
            if (arrows.length > endStart) {
                endIndex++
                endStart = arrows.length
            }
        },
    }
    return round
}
