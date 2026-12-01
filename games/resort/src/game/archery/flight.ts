// Arrow flight: gravity, air drag and wind, with hits on the target faces,
// the straw bosses behind them and the ground. Pure TypeScript, no Three.js.
//
// Model: a point mass with a quadratic drag on the velocity relative to the
// air. An arrow turns into its flight path (the vanes), so one effective
// drag area (Cd * A) is enough. It is chosen so that a 60 m/s arrow keeps
// about 88% of its speed over 60 m, as measured for target arrows
// (about 58 m/s at the bow, 50 m/s at 70 m).
//
// The wind is the island wind at 10 m height, with the log profile of the
// golf physics (physics/aero.ts windFactor): at the 1.5 m of an arrow the
// air moves at about 68% of it. The drift is downwind: a 4 m/s cross wind
// moves an arrow about 20 cm at 60 m.
import { GRAVITY, SEA_LEVEL_AIR_DENSITY, windFactor } from '../../physics'
import type { Vec2, Vec3 } from '../../shared/hole'
import type { ArcheryRange, Prop } from '../../shared/island'

/** Mass of a target arrow, in kg (300 grain). */
export const ARROW_MASS = 0.0194
/** Length of the arrow, in m (point to nock). */
export const ARROW_LENGTH = 0.74
/** Effective drag area Cd * A of the arrow (shaft, point and vanes), m^2. */
export const ARROW_DRAG_AREA = 6.6e-5
/** Launch speed at full draw, in m/s. */
export const FULL_DRAW_SPEED = 60
/** Launch speed at the smallest draw that shoots, as a part of full. */
export const MIN_SPEED_PART = 0.4
/** Simulation step, in s. */
export const ARROW_DT = 1 / 240
/** The flight is kept for playback at this interval, in s. */
export const SAMPLE_DT = 1 / 60
/** A flight longer than this ends where it is (it cannot happen on land). */
export const MAX_FLIGHT_S = 8

/** The straw boss around a face: the face radius plus this, in m. */
export const BOSS_MARGIN = 0.12
/** The smallest half size of a boss, in m. */
export const BOSS_MIN_HALF = 0.5
/** Depth of a boss behind its face, in m. */
export const BOSS_DEPTH = 0.45

/** Launch speed for a draw of 0..1. */
export function launchSpeed(draw: number): number {
    const d = Math.min(1, Math.max(0, draw))
    return FULL_DRAW_SPEED * (MIN_SPEED_PART + (1 - MIN_SPEED_PART) * d)
}

/** One target as the flight sees it. */
export interface TargetGeom {
    /** Centre of the face. */
    centre: Vec3
    /** Unit horizontal normal of the face, toward the shooting line. */
    nx: number
    nz: number
    /** Unit horizontal direction along the face, to the right of an
     *  archer who looks at it. */
    rx: number
    rz: number
    /** Face radius, in m. */
    radius: number
    /** Half width and half height of the square boss, in m. */
    bossHalf: number
    /** Depth of the boss behind the face, in m. */
    bossDepth: number
    /** Horizontal distance from the shooting line, in m. */
    distance: number
}

/** The target geometry of a range. Each face looks at the archer on the
 *  centre of the shooting line. */
export function targetGeoms(range: ArcheryRange): TargetGeom[] {
    const line = range.shootingLine
    return range.targets.map((t) => {
        let nx = line.x - t.position.x
        let nz = line.z - t.position.z
        const len = Math.hypot(nx, nz)
        if (len > 1e-6) {
            nx /= len
            nz /= len
        } else {
            nx = -Math.cos(range.heading)
            nz = -Math.sin(range.heading)
        }
        // Looking at the face (along -n), right is (-fz, fx) with f = -n.
        return {
            centre: { ...t.position },
            nx,
            nz,
            rx: nz,
            rz: -nx,
            radius: t.radius,
            bossHalf: Math.max(BOSS_MIN_HALF, t.radius + BOSS_MARGIN),
            bossDepth: BOSS_DEPTH,
            distance: t.distance,
        }
    })
}

export interface ArrowLaunch {
    /** Where the arrow leaves the bow (the nock at the anchor), world. */
    origin: Vec3
    /** Direction, atan2(dz, dx), and elevation (up > 0), in rad. */
    yaw: number
    pitch: number
    /** Launch speed, m/s. */
    speed: number
}

export interface ArrowAir {
    /** Wind at 10 m height, m/s, the direction the air moves to. */
    wind: Vec2
    /** kg/m^3 */
    airDensity: number
}

export interface ArrowWorld {
    /** Ground height. Below SEA_LEVEL (0) it is the sea floor. */
    height(x: number, z: number): number
    /** True where the ground is open water (a pond). Optional. */
    isWater?(x: number, z: number): boolean
    targets: readonly TargetGeom[]
    /** Solid boxes that stop an arrow as straw (the bales of the range). */
    boxes?: readonly HitBox[]
}

/** An upright box, turned about y like a prop (local +z is its front). */
export interface HitBox {
    x: number
    z: number
    /** Height of the bottom. */
    y: number
    rotation: number
    halfX: number
    halfZ: number
    height: number
}

/** Size of a 'bale' prop at scale 1: length (local x), depth, height. */
export const BALE_SIZE = { x: 1.2, z: 0.5, y: 0.9 }

/** Hit boxes of the 'bale' props within `radius` m of a point. */
export function baleBoxes(
    props: readonly Prop[],
    near: Vec3,
    radius: number
): HitBox[] {
    return props
        .filter(
            (p) =>
                p.kind === 'bale' &&
                Math.hypot(p.x - near.x, p.z - near.z) <= radius
        )
        .map((p) => ({
            x: p.x,
            z: p.z,
            y: p.y,
            rotation: p.rotation,
            halfX: (BALE_SIZE.x / 2) * p.scale,
            halfZ: (BALE_SIZE.z / 2) * p.scale,
            height: BALE_SIZE.y * p.scale,
        }))
}

/**
 * Where the segment p0-p1 enters a box, as a part of the segment (0..1),
 * or -1 if it does not.
 */
export function boxEntry(
    b: HitBox,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
): number {
    const c = Math.cos(b.rotation)
    const s = Math.sin(b.rotation)
    // World to local: the inverse of the turn about y.
    const ax = (x0 - b.x) * c - (z0 - b.z) * s
    const az = (x0 - b.x) * s + (z0 - b.z) * c
    const bx = (x1 - b.x) * c - (z1 - b.z) * s
    const bz = (x1 - b.x) * s + (z1 - b.z) * c
    let lo = 0
    let hi = 1
    const slab = (a: number, d: number, min: number, max: number): boolean => {
        if (Math.abs(d) < 1e-12) {
            return a >= min && a <= max
        }
        let t0 = (min - a) / d
        let t1 = (max - a) / d
        if (t0 > t1) {
            const t = t0
            t0 = t1
            t1 = t
        }
        lo = Math.max(lo, t0)
        hi = Math.min(hi, t1)
        return lo <= hi
    }
    if (
        slab(ax, bx - ax, -b.halfX, b.halfX) &&
        slab(az, bz - az, -b.halfZ, b.halfZ) &&
        slab(y0 - b.y, y1 - y0, 0, b.height)
    ) {
        return lo
    }
    return -1
}

/** face: in the scoring face. bale: in the straw boss, outside the face.
 *  ground: stuck in the ground. water: lost in the sea or a pond. none:
 *  the flight ended in the air (only with a short time limit). */
export type ArrowHitKind = 'face' | 'bale' | 'ground' | 'water' | 'none'

export interface ArrowHit {
    kind: ArrowHitKind
    /** Index of the target for 'face' and 'bale', else -1. */
    target: number
    /** Where the arrow crossed the face plane or met the ground. */
    point: Vec3
    /** Where the point of the arrow rests (in the straw or the ground). */
    tip: Vec3
    /** Unit direction of flight at the hit. */
    dir: Vec3
    /** Speed at the hit, m/s. */
    speed: number
    /** Time of flight to the hit, s. */
    time: number
    /** Place on the face for 'face' and 'bale', in m from the centre
     *  (u to the right, v up), else 0. */
    u: number
    v: number
}

export interface ArrowFlight {
    hit: ArrowHit
    /** Flight samples every SAMPLE_DT: t, x, y, z, vx, vy, vz. The last
     *  sample is the hit. */
    samples: Float64Array
    /** Number of samples. */
    count: number
    duration: number
}

/** A stride of the samples array. */
export const SAMPLE_STRIDE = 7

function dragFactor(airDensity: number): number {
    return (0.5 * airDensity * ARROW_DRAG_AREA) / ARROW_MASS
}

/** Unit direction of a yaw and a pitch. */
export function direction(yaw: number, pitch: number): Vec3 {
    const c = Math.cos(pitch)
    return { x: Math.cos(yaw) * c, y: Math.sin(pitch), z: Math.sin(yaw) * c }
}

/** How deep the point goes into straw or turf at a speed, in m. */
export function penetration(speed: number, kind: ArrowHitKind): number {
    if (kind === 'face' || kind === 'bale') {
        return Math.min(BOSS_DEPTH - 0.08, 0.06 + speed * 0.0042)
    }
    if (kind === 'ground') {
        return Math.min(0.26, 0.03 + speed * 0.0036)
    }
    return 0
}

/**
 * Fly one arrow until it hits something. The same input always gives the
 * same flight.
 */
export function simulateArrow(
    launch: ArrowLaunch,
    air: ArrowAir,
    world: ArrowWorld,
    maxTime = MAX_FLIGHT_S
): ArrowFlight {
    const k = dragFactor(air.airDensity || SEA_LEVEL_AIR_DENSITY)
    const d0 = direction(launch.yaw, launch.pitch)
    let x = launch.origin.x
    let y = launch.origin.y
    let z = launch.origin.z
    let vx = d0.x * launch.speed
    let vy = d0.y * launch.speed
    let vz = d0.z * launch.speed
    const out: number[] = [0, x, y, z, vx, vy, vz]
    let nextSample = SAMPLE_DT
    let t = 0
    const targets = world.targets

    const finish = (hit: ArrowHit): ArrowFlight => {
        out.push(
            hit.time,
            hit.point.x,
            hit.point.y,
            hit.point.z,
            hit.dir.x * hit.speed,
            hit.dir.y * hit.speed,
            hit.dir.z * hit.speed
        )
        return {
            hit,
            samples: Float64Array.from(out),
            count: out.length / SAMPLE_STRIDE,
            duration: hit.time,
        }
    }

    const makeHit = (
        kind: ArrowHitKind,
        target: number,
        px: number,
        py: number,
        pz: number,
        hvx: number,
        hvy: number,
        hvz: number,
        time: number,
        u = 0,
        v = 0
    ): ArrowHit => {
        const speed = Math.hypot(hvx, hvy, hvz) || 1
        const dir = { x: hvx / speed, y: hvy / speed, z: hvz / speed }
        const depth = penetration(speed, kind)
        return {
            kind,
            target,
            point: { x: px, y: py, z: pz },
            tip: {
                x: px + dir.x * depth,
                y: py + dir.y * depth,
                z: pz + dir.z * depth,
            },
            dir,
            speed,
            time,
            u,
            v,
        }
    }

    while (t < maxTime) {
        const g = world.height(x, z)
        const f = windFactor(y - Math.max(g, 0))
        const ax0 = vx - air.wind.x * f
        const ay0 = vy
        const az0 = vz - air.wind.z * f
        const rel = Math.hypot(ax0, ay0, az0)
        // Semi-implicit Euler: the velocity first, then the place.
        const nvx = vx - k * rel * ax0 * ARROW_DT
        const nvy = vy - (k * rel * ay0 + GRAVITY) * ARROW_DT
        const nvz = vz - k * rel * az0 * ARROW_DT
        const nx = x + nvx * ARROW_DT
        const ny = y + nvy * ARROW_DT
        const nz = z + nvz * ARROW_DT
        const nt = t + ARROW_DT

        // Target planes: the first one the step crosses from the front.
        let best = 2
        let bestHit: ArrowHit | null = null
        for (let i = 0; i < targets.length; i++) {
            const tg = targets[i]
            const c = tg.centre
            const s0 = (x - c.x) * tg.nx + (z - c.z) * tg.nz
            const s1 = (nx - c.x) * tg.nx + (nz - c.z) * tg.nz
            if (!(s0 > 0 && s1 <= 0)) {
                continue
            }
            const a = s0 / (s0 - s1)
            if (a >= best) {
                continue
            }
            const px = x + (nx - x) * a
            const py = y + (ny - y) * a
            const pz = z + (nz - z) * a
            const u = (px - c.x) * tg.rx + (pz - c.z) * tg.rz
            const v = py - c.y
            const inFace = Math.hypot(u, v) <= tg.radius
            const inBoss =
                Math.abs(u) <= tg.bossHalf && Math.abs(v) <= tg.bossHalf
            if (!inFace && !inBoss) {
                continue
            }
            best = a
            bestHit = makeHit(
                inFace ? 'face' : 'bale',
                i,
                px,
                py,
                pz,
                vx + (nvx - vx) * a,
                vy + (nvy - vy) * a,
                vz + (nvz - vz) * a,
                t + ARROW_DT * a,
                u,
                v
            )
        }

        // The bales of the range.
        const boxes = world.boxes
        if (boxes) {
            for (let i = 0; i < boxes.length; i++) {
                const b = boxes[i]
                const r = Math.max(b.halfX, b.halfZ) + 1
                if (Math.abs(nx - b.x) > r || Math.abs(nz - b.z) > r) {
                    continue
                }
                const a = boxEntry(b, x, y, z, nx, ny, nz)
                if (a < 0 || a >= best) {
                    continue
                }
                best = a
                bestHit = makeHit(
                    'bale',
                    -1,
                    x + (nx - x) * a,
                    y + (ny - y) * a,
                    z + (nz - z) * a,
                    vx + (nvx - vx) * a,
                    vy + (nvy - vy) * a,
                    vz + (nvz - vz) * a,
                    t + ARROW_DT * a
                )
            }
        }

        // The ground (or the sea surface) along the step.
        const gn = world.height(nx, nz)
        const floor = Math.max(gn, 0)
        if (ny <= floor) {
            // Find where the step meets the ground (bisection).
            let lo = 0
            let hi = 1
            for (let it = 0; it < 18; it++) {
                const m = (lo + hi) / 2
                const mx = x + (nx - x) * m
                const my = y + (ny - y) * m
                const mz = z + (nz - z) * m
                if (my <= Math.max(world.height(mx, mz), 0)) {
                    hi = m
                } else {
                    lo = m
                }
            }
            if (hi < best) {
                const px = x + (nx - x) * hi
                const pz = z + (nz - z) * hi
                const gh = world.height(px, pz)
                const wet = gh < 0 || world.isWater?.(px, pz) === true
                return finish(
                    makeHit(
                        wet ? 'water' : 'ground',
                        -1,
                        px,
                        Math.max(gh, 0),
                        pz,
                        vx + (nvx - vx) * hi,
                        vy + (nvy - vy) * hi,
                        vz + (nvz - vz) * hi,
                        t + ARROW_DT * hi
                    )
                )
            }
        }
        if (bestHit) {
            return finish(bestHit)
        }

        x = nx
        y = ny
        z = nz
        vx = nvx
        vy = nvy
        vz = nvz
        t = nt
        if (t >= nextSample - 1e-9) {
            out.push(t, x, y, z, vx, vy, vz)
            nextSample += SAMPLE_DT
        }
    }
    return finish(makeHit('none', -1, x, y, z, vx, vy, vz, t))
}

/** Place and velocity of a flight at time t (linear between samples). */
export function flightAt(
    flight: ArrowFlight,
    t: number,
    pos: { x: number; y: number; z: number },
    vel: { x: number; y: number; z: number }
): void {
    const s = flight.samples
    const n = flight.count
    if (t <= 0 || n < 2) {
        pos.x = s[1]
        pos.y = s[2]
        pos.z = s[3]
        vel.x = s[4]
        vel.y = s[5]
        vel.z = s[6]
        return
    }
    let i = Math.min(n - 2, Math.floor(t / SAMPLE_DT))
    // The last sample is the hit, at a time off the grid.
    while (i > 0 && s[i * SAMPLE_STRIDE] > t) {
        i--
    }
    while (i < n - 2 && s[(i + 1) * SAMPLE_STRIDE] < t) {
        i++
    }
    const a = i * SAMPLE_STRIDE
    const b = a + SAMPLE_STRIDE
    const span = s[b] - s[a]
    const f = span > 0 ? Math.min(1, Math.max(0, (t - s[a]) / span)) : 1
    pos.x = s[a + 1] + (s[b + 1] - s[a + 1]) * f
    pos.y = s[a + 2] + (s[b + 2] - s[a + 2]) * f
    pos.z = s[a + 3] + (s[b + 3] - s[a + 3]) * f
    vel.x = s[a + 4] + (s[b + 4] - s[a + 4]) * f
    vel.y = s[a + 5] + (s[b + 5] - s[a + 5]) * f
    vel.z = s[a + 6] + (s[b + 6] - s[a + 6]) * f
}

/**
 * The sight setting for a target: the extra elevation (rad) above the
 * line from `eye` to the face centre that a full-draw arrow from `origin`
 * needs to reach the centre with no wind. A real archer sets the sight for
 * each distance in the same way.
 */
export function sightElevation(
    eye: Vec3,
    origin: Vec3,
    target: TargetGeom,
    airDensity: number
): number {
    const c = target.centre
    const yaw = Math.atan2(c.z - origin.z, c.x - origin.x)
    const lineOfSight = Math.atan2(
        c.y - eye.y,
        Math.hypot(c.x - eye.x, c.z - eye.z)
    )
    const plane: ArrowWorld = {
        height: () => -1000,
        targets: [{ ...target, radius: 1e6, bossHalf: 1e6 }],
    }
    const air: ArrowAir = { wind: { x: 0, z: 0 }, airDensity }
    let lo = -0.2
    let hi = 0.4
    for (let it = 0; it < 32; it++) {
        const m = (lo + hi) / 2
        const f = simulateArrow(
            {
                origin,
                yaw,
                pitch: lineOfSight + m,
                speed: FULL_DRAW_SPEED,
            },
            air,
            plane,
            4
        )
        if (f.hit.kind === 'face' && f.hit.v >= 0) {
            hi = m
        } else {
            lo = m
        }
    }
    return (lo + hi) / 2
}
