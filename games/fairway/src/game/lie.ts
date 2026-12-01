// The details of a lie that the surface type alone does not give: which
// kind of bunker the ball is in, and how the ball sits in the rough. Both
// are deterministic from the hole and the ball position, so a replay of a
// round gives the same lies.
import { hashString } from '../course/prng'
import type { HoleData, SurfaceId, Vec2 } from '../shared/hole'

export type BunkerKind = 'fairway' | 'greenside'
export type LieQuality = 'good' | 'normal' | 'poor'

export interface LieDetail {
    bunker?: BunkerKind
    quality?: LieQuality
}

/** Grid for the lie quality, in m: a small move can change the lie. */
const QUALITY_CELL = 0.5

/** Share of good and poor lies; the rest is normal. */
const QUALITY_SHARE: Partial<
    Record<SurfaceId, { good: number; poor: number }>
> = {
    rough: { good: 0.25, poor: 0.25 },
    firstCut: { good: 0.35, poor: 0.1 },
}

/** True if p is inside the closed polygon (even-odd rule). */
export function insidePolygon(p: Vec2, poly: readonly Vec2[]): boolean {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]
        const b = poly[j]
        if (
            a.z > p.z !== b.z > p.z &&
            p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x
        ) {
            inside = !inside
        }
    }
    return inside
}

/**
 * The kind of bunker at p: greenside if p is in a greenside bunker outline,
 * else fairway. A point on the bunker surface outside every outline (the
 * surface grid is coarser than the outline) counts as a fairway bunker.
 */
export function bunkerKind(hole: HoleData, p: Vec2): BunkerKind {
    for (const b of hole.bunkers) {
        if (b.greenside && insidePolygon(p, b.outline)) {
            return 'greenside'
        }
    }
    return 'fairway'
}

/** How the ball sits at p, for a lie that has a quality (rough, first cut). */
export function lieQuality(
    hole: HoleData,
    lie: SurfaceId,
    p: Vec2
): LieQuality {
    const share = QUALITY_SHARE[lie]
    if (!share) {
        return 'normal'
    }
    const cx = Math.floor(p.x / QUALITY_CELL)
    const cz = Math.floor(p.z / QUALITY_CELL)
    const u = hashString(`${hole.seed}:lie:${cx}:${cz}`)[0] / 4294967296
    if (u < share.good) {
        return 'good'
    }
    if (u > 1 - share.poor) {
        return 'poor'
    }
    return 'normal'
}

/** The full lie detail for the physics, or undefined for a plain lie. */
export function lieDetail(
    hole: HoleData,
    lie: SurfaceId,
    p: Vec2
): LieDetail | undefined {
    if (lie === 'bunker') {
        return { bunker: bunkerKind(hole, p) }
    }
    if (QUALITY_SHARE[lie]) {
        return { quality: lieQuality(hole, lie, p) }
    }
    return undefined
}

/** A short text for the HUD, e.g. 'sitting up' or 'greenside'. */
export function lieDetailLabel(detail: LieDetail | undefined): string {
    if (!detail) {
        return ''
    }
    if (detail.bunker) {
        return detail.bunker === 'greenside' ? 'greenside' : 'fairway bunker'
    }
    if (detail.quality === 'good') {
        return 'sitting up'
    }
    if (detail.quality === 'poor') {
        return 'sitting down'
    }
    return ''
}
