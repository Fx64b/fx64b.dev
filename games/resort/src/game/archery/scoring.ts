// Archery scoring on a classic ten-ring face (World Archery style).
//
// The face has ten rings of equal width (the face radius / 10). The inner
// ring (10) has a small inner X ring of half that width. The colours from
// the centre out: gold (10, 9), red (8, 7), blue (6, 5), black (4, 3),
// white (2, 1).
//
// Line cutter rule: an arrow that touches the line between two rings gets
// the higher score. The test uses the edge of the shaft, so the distance
// of the shaft centre from the face centre less the shaft radius.

/** Radius of the arrow shaft, in m (a 5.5 mm carbon shaft). */
export const ARROW_RADIUS = 0.00275

/** The X ring is this part of the face radius. */
export const X_RING = 0.05

/** Scores of one arrow: 0 (a miss) to 10. */
export type ArrowScore = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export interface RingScore {
    score: ArrowScore
    /** True for an arrow in the inner X ring (it also scores 10). */
    x: boolean
}

// A tiny tolerance, so that an arrow exactly on a line counts as touching
// it in spite of rounding.
const EPS = 1e-9

/**
 * The score of an arrow whose shaft centre is `distance` m from the face
 * centre, on a face of radius `faceRadius`.
 */
export function scoreRing(
    distance: number,
    faceRadius: number,
    arrowRadius = ARROW_RADIUS
): RingScore {
    if (!(faceRadius > 0) || !Number.isFinite(distance)) {
        return { score: 0, x: false }
    }
    // The nearest point of the shaft to the centre.
    const edge = Math.max(0, Math.abs(distance) - arrowRadius)
    const x = edge <= faceRadius * X_RING + EPS
    const width = faceRadius / 10
    const ring = Math.max(1, Math.ceil(edge / width - EPS))
    const score = 11 - ring
    if (score < 1) {
        return { score: 0, x: false }
    }
    return { score: score as ArrowScore, x }
}

/** Score of a hit at (u, v) on the face, in m from the centre. */
export function scoreAt(
    u: number,
    v: number,
    faceRadius: number,
    arrowRadius = ARROW_RADIUS
): RingScore {
    return scoreRing(Math.hypot(u, v), faceRadius, arrowRadius)
}

/** The colour name of a ring score, for the UI and the face texture. */
export type RingColour = 'gold' | 'red' | 'blue' | 'black' | 'white' | 'miss'

export function ringColour(score: number): RingColour {
    if (score >= 9) {
        return 'gold'
    }
    if (score >= 7) {
        return 'red'
    }
    if (score >= 5) {
        return 'blue'
    }
    if (score >= 3) {
        return 'black'
    }
    if (score >= 1) {
        return 'white'
    }
    return 'miss'
}

/** Short text of an arrow score: 'X', '10' to '1', or 'M' for a miss. */
export function scoreLabel(s: RingScore): string {
    if (s.score === 0) {
        return 'M'
    }
    return s.x ? 'X' : String(s.score)
}

/** The outer radius of the ring of a score (1..10), in m. */
export function ringOuterRadius(score: number, faceRadius: number): number {
    const s = Math.min(10, Math.max(1, Math.round(score)))
    return (faceRadius * (11 - s)) / 10
}
