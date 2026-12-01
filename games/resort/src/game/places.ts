// Places on the island: names for the explore HUD, the distance to the
// coast for the sea sound, the footstep surface, and the spots where fast
// travel and the end of a hole put the walker. No DOM.
import type { StepSurface } from '../audio'
import type { IslandGround } from '../island'
import type { HoleData, Vec2 } from '../shared/hole'
import type {
    IslandData,
    IslandHole,
    IslandSurfaceId,
    Landmark,
} from '../shared/island'
import { type WalkWorld, findStandingSpot } from './walk'

/** A landmark names the place up to this distance, in m. */
export const LANDMARK_RANGE = 220
/** Up to this distance from the line of a hole, the place is that hole. */
export const HOLE_RANGE = 45
/** Name of a place far from every landmark and hole. */
export const DEFAULT_PLACE = 'Resort island'

/** Distance from (x, z) to the segment a-b, squared. */
function segDist2(
    x: number,
    z: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
): number {
    const ex = bx - ax
    const ez = bz - az
    const l2 = ex * ex + ez * ez
    let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const dx = ax + ex * t - x
    const dz = az + ez * t - z
    return dx * dx + dz * dz
}

/** Distance from (x, z) to the nearest coastline, in m. Infinity without
 *  coastlines. Does not allocate. */
export function coastDistance(
    coastlines: readonly (readonly Vec2[])[],
    x: number,
    z: number
): number {
    let best = Infinity
    for (let k = 0; k < coastlines.length; k++) {
        const line = coastlines[k]
        const n = line.length
        for (let i = 0; i < n; i++) {
            const a = line[i]
            const b = line[(i + 1) % n]
            const d = segDist2(x, z, a.x, a.z, b.x, b.z)
            if (d < best) {
                best = d
            }
        }
    }
    return Math.sqrt(best)
}

/** Distance from (x, z) to the line of a hole (tee, centre line, pin). */
export function holeLineDistance(hole: IslandHole, x: number, z: number) {
    const h = hole.hole
    let best = segDist2(
        x,
        z,
        h.tee.x,
        h.tee.z,
        h.centerline[0]?.x ?? h.pin.x,
        h.centerline[0]?.z ?? h.pin.z
    )
    const line = h.centerline
    for (let i = 0; i + 1 < line.length; i++) {
        const d = segDist2(
            x,
            z,
            line[i].x,
            line[i].z,
            line[i + 1].x,
            line[i + 1].z
        )
        if (d < best) {
            best = d
        }
    }
    const last = line[line.length - 1] ?? h.tee
    const d = segDist2(x, z, last.x, last.z, h.pin.x, h.pin.z)
    return Math.sqrt(Math.min(best, d))
}

/** The nearest landmark and its distance, or null without landmarks. */
export function nearestLandmark(
    landmarks: readonly Landmark[],
    x: number,
    z: number
): { landmark: Landmark; distance: number } | null {
    let best: Landmark | null = null
    let bestD = Infinity
    for (const l of landmarks) {
        const d = Math.hypot(l.position.x - x, l.position.z - z)
        if (d < bestD) {
            bestD = d
            best = l
        }
    }
    return best ? { landmark: best, distance: bestD } : null
}

/** "Hole 4 - Island Green". */
export function holeTitle(hole: IslandHole): string {
    return `Hole ${hole.number} - ${hole.name}`
}

/**
 * The name of the place at (x, z) for the explore HUD: a near landmark,
 * else the hole the walker is on, else a farther landmark, else the
 * island.
 */
export function placeName(island: IslandData, x: number, z: number): string {
    const near = nearestLandmark(island.landmarks, x, z)
    if (near && near.distance <= LANDMARK_RANGE * 0.4) {
        return near.landmark.name
    }
    let hole: IslandHole | null = null
    let holeD = HOLE_RANGE
    for (const h of island.holes) {
        const d = holeLineDistance(h, x, z)
        if (d < holeD) {
            holeD = d
            hole = h
        }
    }
    if (hole) {
        return holeTitle(hole)
    }
    if (near && near.distance <= LANDMARK_RANGE) {
        return near.landmark.name
    }
    return DEFAULT_PLACE
}

// --- Footsteps -------------------------------------------------------------------

const STEP_SURFACES: Record<IslandSurfaceId, StepSurface> = {
    grass: 'grass',
    tee: 'grass',
    fairway: 'grass',
    firstCut: 'grass',
    rough: 'grass',
    bunker: 'sand',
    green: 'grass',
    beach: 'sand',
    rock: 'stone',
    path: 'sand',
    paved: 'stone',
    forest: 'grass',
    water: 'water',
    sea: 'water',
}

/** A deck is this much above the terrain, at least, in m. */
const DECK_LIFT = 0.12

/** The footstep sound for a spot: wood on a deck, else by the surface. */
export function stepSurface(
    ground: IslandGround,
    x: number,
    z: number,
    walkY: number
): StepSurface {
    if (walkY - ground.height(x, z) > DECK_LIFT) {
        return 'wood'
    }
    return STEP_SURFACES[ground.surface(x, z)] ?? 'grass'
}

// --- Travel spots ----------------------------------------------------------------

export interface Spot {
    x: number
    z: number
    /** View heading, atan2(dz, dx). */
    yaw: number
}

/** On the tee box of a hole, at its back, facing down the hole. The
 *  tee prompt shows at once. */
export function teeSpot(hole: IslandHole): Spot {
    const b = hole.teeBox
    const back = b.halfDepth * 0.55
    return {
        x: b.center.x - Math.cos(b.heading) * back,
        z: b.center.z - Math.sin(b.heading) * back,
        yaw: b.heading,
    }
}

/** A few metres from a landmark, facing it. The landmark itself can be a
 *  building or a statue, so the walker stands back from it. */
export function landmarkSpot(world: WalkWorld, l: Landmark): Spot {
    const p = l.position
    for (const r of [6, 10, 16, 24]) {
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + Math.PI / 2
            const x = p.x + Math.cos(a) * r
            const z = p.z + Math.sin(a) * r
            const s = findStandingSpot(world, x, z, 2)
            if (s) {
                return {
                    x: s.x,
                    z: s.z,
                    yaw: Math.atan2(p.z - s.z, p.x - s.x),
                }
            }
        }
    }
    return { x: p.x, z: p.z, yaw: 0 }
}

/** Distance from the pin to the spot beside the green, in m. */
const BESIDE_GREEN = 20

/**
 * Beside the green of a hole, on the side of the next tee, facing it.
 * `next` is the hole to face (the next one, or the first after the last).
 */
export function besideGreenSpot(
    world: WalkWorld,
    hole: IslandHole,
    next: IslandHole
): Spot {
    const pin = hole.hole.pin
    const t = next.teeBox.center
    let dx = t.x - pin.x
    let dz = t.z - pin.z
    const len = Math.hypot(dx, dz)
    if (len < 1) {
        dx = -Math.cos(hole.teeBox.heading)
        dz = -Math.sin(hole.teeBox.heading)
    } else {
        dx /= len
        dz /= len
    }
    const r = Math.min(BESIDE_GREEN, Math.max(4, len - 4))
    const s = findStandingSpot(world, pin.x + dx * r, pin.z + dz * r) ?? pin
    return { x: s.x, z: s.z, yaw: Math.atan2(t.z - s.z, t.x - s.x) }
}

/** Beside the ball (a step to its left), facing the pin. For a player who
 *  leaves a hole before the end. */
export function besideBallSpot(
    ball: { x: number; z: number },
    pin: { x: number; z: number }
): Spot {
    const yaw = Math.atan2(pin.z - ball.z, pin.x - ball.x)
    return {
        x: ball.x + Math.sin(yaw) * 1.5,
        z: ball.z - Math.cos(yaw) * 1.5,
        yaw,
    }
}

/** Playing length of a hole along its line, tee to pin, in m. */
export function playLength(
    h: Pick<HoleData, 'tee' | 'pin' | 'centerline'>
): number {
    const pts: Vec2[] = [h.tee, ...h.centerline, h.pin]
    let len = 0
    for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
    }
    return len
}
