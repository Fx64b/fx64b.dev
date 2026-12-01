// The rental bike: a pedal bike that the player rides on the island. No
// DOM and no rendering.
//
// - The model is a single-track vehicle: the rear wheel moves along the
//   heading and the heading turns with the handlebar. The handlebar angle
//   is limited by a side acceleration, and the bike leans into the turn.
// - The rider pedals up to the top speed of the surface (7.5 m/s on paths,
//   paving and decks, less on lawn, sand and forest floor). With no input
//   the bike freewheels for a long time; a slope pulls on it.
// - A bike can go where a walker can go (decks and bridges too), but not on
//   a green or a tee box, not into water deeper than 0.3 m and not on
//   ground steeper than 35%.
// - A blocked move slides along the edge and loses its speed softly.
//
// The step function does not allocate.
import type { IslandSurfaceId, TeeBox } from '../../shared/island'
import type { Obstacles } from '../walk'
import { findExit } from './exit'
import {
    DECK_LIFT,
    type ExitState,
    type Vehicle,
    type VehicleGround,
    type VehicleHud,
    type VehicleIntent,
    type VehiclePose,
    type VehicleSound,
    approach,
    clamp,
    wrapAngle,
} from './types'

/** Top speed on paths, paving and decks, in m/s (27 km/h). */
export const BIKE_TOP_SPEED = 7.5
/** Distance between the wheel centres, and the wheel radius, in m. */
export const BIKE_WHEELBASE = 1.05
export const BIKE_WHEEL_RADIUS = 0.34
/** The steepest ground for a bike: a grade of 35%. */
export const BIKE_MAX_GRADE = 0.35
/** The rider can get off below this speed, in m/s. */
export const BIKE_EXIT_SPEED = 0.6
export const BIKE_ENTER_RANGE = 2.2
export const BIKE_LEAVE_RANGE = 2.8
/** Largest lean into a turn, in rad. */
export const BIKE_MAX_LEAN = 0.5

const ACCEL = 2.6
const ACCEL_FADE = 0.6
const BRAKE = 5.5
const HANDBRAKE = 6.5
/** The rider pushes the bike back at this speed, in m/s. */
const BACK_SPEED = 1.2
/** Freewheel: a constant part and a part per m/s. */
const COAST = 0.22
const COAST_DRAG = 0.055
const OVER_DECEL = 3.5
/** Part of gravity along the slope that the bike feels. */
const SLOPE_PULL = 0.6 * 9.81
/** Downhill the bike can be this much faster than the top speed. */
const DOWNHILL_GAIN = 1.3
const SIDE_ACCEL = 4.6
const MAX_STEER = 0.62
const STEER_RATE = 2.8
const HOLD_SPEED = 0.2
const SUBSTEP = 1 / 30
/** Radius of the bike for obstacles, in m. */
const BODY_RADIUS = 0.4
/** Water can be this deep under a wheel, in m. */
const WET_DEPTH = 0.3
const GRADE_REACH = 0.8
const MAX_GRADE_2 = BIKE_MAX_GRADE * BIKE_MAX_GRADE
const TEE_MARGIN = 0.3
/** The slide tries these turns, in rad. */
const SLIDE_ANGLES = [0.22, 0.5, 0.85, 1.25]
const SLIDE_KEEP = 0.4
const SOFT_STOP = 10
const CREEP = 0.5
/** The pedals turn once for this many turns of the wheel. */
const GEAR = 2.6
const LEAN_TAU = 0.16
const BODY_TAU = 0.09

export type BikeSurface = IslandSurfaceId | 'deck'

const TOP_SPEED: Record<BikeSurface, number> = {
    deck: BIKE_TOP_SPEED,
    path: BIKE_TOP_SPEED,
    paved: BIKE_TOP_SPEED,
    grass: 5.6,
    fairway: 5.6,
    firstCut: 5.4,
    rough: 4.4,
    forest: 4,
    rock: 4,
    beach: 3.2,
    bunker: 3,
    tee: 3,
    green: 3,
    water: 2.2,
    sea: 2.2,
}

const GRIT: Record<BikeSurface, number> = {
    deck: 0.5,
    path: 1,
    paved: 0.25,
    grass: 0.12,
    fairway: 0.1,
    firstCut: 0.12,
    rough: 0.2,
    forest: 0.4,
    rock: 0.5,
    beach: 0.9,
    bunker: 0.9,
    tee: 0.1,
    green: 0.1,
    water: 0.7,
    sea: 0.7,
}

/** Top speed of a bike on this surface, in m/s. */
export function bikeTopSpeed(surface: BikeSurface): number {
    return TOP_SPEED[surface] ?? 5
}

export interface BikePose extends VehiclePose {
    /** Angle of the pedal crank, in rad. */
    crank: number
    /** How hard the rider pedals, 0..1 (0 = freewheel). */
    pedal: number
}

export interface Bike extends Vehicle<BikePose> {
    readonly kind: 'bike'
    readonly surface: BikeSurface
}

export interface BikeWorld {
    ground: VehicleGround
    /** Buildings, tree trunks and the other vehicles. */
    obstacles: Obstacles
    tees: readonly TeeBox[]
}

function inAnyTee(tees: readonly TeeBox[], x: number, z: number): boolean {
    for (let i = 0; i < tees.length; i++) {
        const b = tees[i]
        const dx = x - b.center.x
        const dz = z - b.center.z
        const reach = b.halfDepth + b.halfWidth + TEE_MARGIN
        if (dx > reach || dx < -reach || dz > reach || dz < -reach) {
            continue
        }
        const c = Math.cos(b.heading)
        const s = Math.sin(b.heading)
        if (
            Math.abs(dx * c + dz * s) <= b.halfDepth + TEE_MARGIN &&
            Math.abs(-dx * s + dz * c) <= b.halfWidth + TEE_MARGIN
        ) {
            return true
        }
    }
    return false
}

export function createBike(
    world: BikeWorld,
    start: { x: number; z: number; heading: number; variant?: number }
): Bike {
    const { ground, obstacles, tees } = world
    const halfL = BIKE_WHEELBASE / 2
    const pose: BikePose = {
        x: start.x,
        y: 0,
        z: start.z,
        heading: wrapAngle(start.heading),
        pitch: 0,
        roll: 0,
        steer: 0,
        spin: 0,
        variant: start.variant ?? 0,
        crank: 0,
        pedal: 0,
    }
    const hud: VehicleHud = { speedKmh: 0, altitude: NaN, throttle: NaN }
    const sound: VehicleSound = {
        drive: 0,
        rush: 0,
        extra: 0,
        bumps: 0,
        bumpStrength: 0,
    }
    let v = 0
    let surface: BikeSurface = 'grass'
    let blocked = false
    let groundSpeed = 0
    let good = true
    let slideSide = 0
    let slideTimer = 0
    let yawRate = 0
    // Ground under the wheels of the last good sample.
    let hF = 0
    let hR = 0
    let groundPitch = 0

    function closed(x: number, z: number, h: number): boolean {
        if (h - ground.height(x, z) > DECK_LIFT) {
            return false
        }
        if (h < -WET_DEPTH) {
            return true
        }
        const s = ground.surface(x, z)
        return s === 'green' || s === 'tee'
    }

    /** True where the bike can be. Not strict: only the hard limits (ground
     *  under the wheels and obstacles). Fills the wheel heights. */
    function sample(
        x: number,
        z: number,
        heading: number,
        strict: boolean
    ): boolean {
        const fx = Math.cos(heading)
        const fz = Math.sin(heading)
        const hc = ground.walkHeight(x, z)
        const f = ground.walkHeight(x + fx * halfL, z + fz * halfL)
        const r = ground.walkHeight(x - fx * halfL, z - fz * halfL)
        if (hc === null || f === null || r === null) {
            return false
        }
        if (obstacles.hits(x, z, BODY_RADIUS)) {
            return false
        }
        if (strict) {
            if (
                closed(x, z, hc) ||
                closed(x + fx * halfL, z + fz * halfL, f) ||
                closed(x - fx * halfL, z - fz * halfL, r) ||
                inAnyTee(tees, x, z)
            ) {
                return false
            }
            // The slope of the ground, in any direction.
            const q = GRADE_REACH
            const hx1 = ground.walkHeight(x + q, z)
            const hx0 = ground.walkHeight(x - q, z)
            const hz1 = ground.walkHeight(x, z + q)
            const hz0 = ground.walkHeight(x, z - q)
            if (hx1 !== null && hx0 !== null && hz1 !== null && hz0 !== null) {
                const gx = (hx1 - hx0) / (2 * q)
                const gz = (hz1 - hz0) / (2 * q)
                if (gx * gx + gz * gz > MAX_GRADE_2) {
                    return false
                }
            }
        }
        hF = f
        hR = r
        return true
    }

    function readSurface(): void {
        const h = ground.walkHeight(pose.x, pose.z)
        if (h !== null && h - ground.height(pose.x, pose.z) > DECK_LIFT) {
            surface = 'deck'
        } else {
            surface = ground.surface(pose.x, pose.z)
        }
    }

    function settle(): void {
        if (!sample(pose.x, pose.z, pose.heading, false)) {
            const h =
                ground.walkHeight(pose.x, pose.z) ??
                ground.height(pose.x, pose.z)
            hF = h
            hR = h
        }
        groundPitch = Math.atan2(hF - hR, BIKE_WHEELBASE)
        readSurface()
    }

    function canMove(x: number, z: number, heading: number): boolean {
        if (sample(x, z, heading, true)) {
            good = true
            return true
        }
        return !good && sample(x, z, heading, false)
    }

    /** The direct move was blocked: go along the edge. Returns the part of
     *  the speed that is left, 0..1. */
    function slide(ds: number, d: number): number {
        const first = slideSide !== 0 ? slideSide : pose.steer < 0 ? -1 : 1
        const sides = slideSide !== 0 ? 1 : 2
        const reach = Math.abs(ds) / 0.5
        for (let i = 0; i < SLIDE_ANGLES.length; i++) {
            const a = SLIDE_ANGLES[i]
            const k = Math.cos(a)
            for (let j = 0; j < sides; j++) {
                const side = j === 0 ? first : -first
                const dir = pose.heading + side * a
                const h2 = pose.heading + side * Math.min(a, reach)
                const nx = pose.x + Math.cos(dir) * ds * k
                const nz = pose.z + Math.sin(dir) * ds * k
                if (canMove(nx, nz, h2)) {
                    pose.x = nx
                    pose.z = nz
                    pose.heading = wrapAngle(h2)
                    slideSide = side
                    slideTimer = SLIDE_KEEP
                    return k
                }
            }
        }
        slideTimer -= d
        if (slideTimer <= 0) {
            slideSide = 0
        }
        return 0
    }

    function substep(d: number, intent: VehicleIntent): void {
        const top = bikeTopSpeed(surface)
        const thr = clamp(intent.throttle, -1, 1)
        const pull = -SLOPE_PULL * Math.sin(groundPitch)
        let pedal = 0

        // --- Speed -----------------------------------------------------
        if (intent.brake) {
            v = approach(v, 0, HANDBRAKE * d)
        } else if (thr > 0.02) {
            if (v < -0.05) {
                v = Math.min(0, v + BRAKE * d)
            } else {
                const target = top * thr
                if (v < target) {
                    const a =
                        ACCEL *
                        (0.45 + 0.55 * thr) *
                        (1 - ACCEL_FADE * clamp(v / top, 0, 1))
                    v = Math.min(target, v + Math.max(0.25, a + pull) * d)
                    pedal = thr
                } else {
                    v += pull * d
                    v = Math.max(target, v - (COAST + COAST_DRAG * v) * d)
                    pedal = 0.25 * thr
                }
            }
        } else if (thr < -0.02) {
            if (v > 0.05) {
                v = Math.max(0, v + BRAKE * thr * d)
            } else {
                v = Math.max(BACK_SPEED * thr, v - 2 * d)
            }
        } else {
            v += pull * d
            v = approach(v, 0, (COAST + COAST_DRAG * Math.abs(v)) * d)
            if (Math.abs(v) < HOLD_SPEED) {
                v = 0
            }
        }
        const most = top * (pull > 0.3 ? DOWNHILL_GAIN : 1)
        if (v > most) {
            v = Math.max(most, v - OVER_DECEL * d)
        } else if (v < -BACK_SPEED) {
            v = Math.min(-BACK_SPEED, v + OVER_DECEL * d)
        }

        // --- Handlebar -------------------------------------------------
        const limit = Math.min(
            MAX_STEER,
            Math.atan((SIDE_ACCEL * BIKE_WHEELBASE) / Math.max(0.01, v * v))
        )
        pose.steer = clamp(
            approach(
                pose.steer,
                clamp(intent.steer, -1, 1) * limit,
                STEER_RATE * d
            ),
            -limit,
            limit
        )

        // --- Move ------------------------------------------------------
        blocked = false
        groundSpeed = 0
        yawRate = 0
        if (v !== 0) {
            const ds = v * d
            const h1 = pose.heading
            const h2 = h1 + (ds * Math.tan(pose.steer)) / BIKE_WHEELBASE
            const hm = (h1 + h2) * 0.5
            const dx = Math.cos(hm) * ds + (Math.cos(h2) - Math.cos(h1)) * halfL
            const dz = Math.sin(hm) * ds + (Math.sin(h2) - Math.sin(h1)) * halfL
            const ox = pose.x
            const oz = pose.z
            if (canMove(ox + dx, oz + dz, h2)) {
                pose.x += dx
                pose.z += dz
                pose.heading = wrapAngle(h2)
                yawRate = (h2 - h1) / d
                if (slideSide !== 0) {
                    slideTimer -= d
                    if (slideTimer <= 0) {
                        slideSide = 0
                    }
                }
            } else {
                const left = slide(ds, d)
                blocked = true
                const speed = Math.abs(v)
                if (speed > CREEP) {
                    v =
                        (v < 0 ? -1 : 1) *
                        Math.max(
                            CREEP,
                            speed *
                                (1 - (1 - left) * Math.min(1, d * SOFT_STOP))
                        )
                }
            }
            const moved = Math.hypot(pose.x - ox, pose.z - oz)
            groundSpeed = moved / d
            const turn = (v < 0 ? -moved : moved) / BIKE_WHEEL_RADIUS
            pose.spin = (pose.spin + turn) % (Math.PI * 2)
            if (pedal > 0 && moved > 0) {
                pose.crank = (pose.crank + turn / GEAR) % (Math.PI * 2)
            }
            if (moved > 0) {
                settle()
            }
        }
        pose.pedal += (pedal - pose.pedal) * (1 - Math.exp(-d / 0.12))

        // --- Body ------------------------------------------------------
        const k = 1 - Math.exp(-d / BODY_TAU)
        pose.y += ((hF + hR) * 0.5 - pose.y) * k
        pose.pitch += (groundPitch - pose.pitch) * k
        // The bike leans into the turn.
        const lean = clamp(
            Math.atan((v * yawRate) / 9.81),
            -BIKE_MAX_LEAN,
            BIKE_MAX_LEAN
        )
        pose.roll += (lean - pose.roll) * (1 - Math.exp(-d / LEAN_TAU))
    }

    function report(): void {
        hud.speedKmh = groundSpeed * 3.6
        sound.drive = clamp(groundSpeed / BIKE_TOP_SPEED, 0, 1)
        sound.rush = GRIT[surface] ?? 0.2
        sound.extra = pose.pedal
    }

    function place(x: number, z: number, heading: number): void {
        pose.x = x
        pose.z = z
        pose.heading = wrapAngle(heading)
        v = 0
        groundSpeed = 0
        yawRate = 0
        slideSide = 0
        blocked = false
        good = sample(x, z, pose.heading, true)
        settle()
        pose.y = (hF + hR) * 0.5
        pose.pitch = groundPitch
        pose.roll = 0
        pose.steer = 0
        pose.pedal = 0
        report()
    }

    const bike: Bike = {
        kind: 'bike',
        pose,
        hud,
        sound,
        enterRange: BIKE_ENTER_RANGE,
        leaveRange: BIKE_LEAVE_RANGE,
        resets: 0,
        exitHint: '',
        get speed() {
            return v
        },
        get groundSpeed() {
            return groundSpeed
        },
        get surface() {
            return surface
        },
        get blocked() {
            return blocked
        },
        step(dt, intent) {
            if (!(dt > 0)) {
                return
            }
            let left = Math.min(dt, 0.1)
            while (left > 1e-6) {
                const d = Math.min(left, SUBSTEP)
                substep(d, intent)
                left -= d
            }
            report()
        },
        fits(x, z, heading) {
            return sample(x, z, heading, true)
        },
        place,
        halt() {
            v = 0
            groundSpeed = 0
            yawRate = 0
            slideSide = 0
            pose.pedal = 0
            report()
        },
        reset() {
            place(start.x, start.z, start.heading)
        },
        exitState(): ExitState {
            return Math.abs(v) <= BIKE_EXIT_SPEED ? 'ready' : 'moving'
        },
        exitSpot(walk) {
            return (
                findExit(pose, walk, ground, {
                    tries: [
                        [0, 0.75],
                        [0, -0.75],
                        [0, 1.2],
                        [0, -1.2],
                        [-1.3, 0],
                        [1.3, 0],
                    ],
                    ringFrom: 1.5,
                    ringTo: 8,
                    step: 0.9,
                    accept: 'dry',
                }) ??
                findExit(pose, walk, ground, {
                    tries: [],
                    ringFrom: 1,
                    ringTo: 12,
                    step: 1.5,
                    accept: 'any',
                })
            )
        },
    }
    place(start.x, start.z, start.heading)
    return bike
}

/** The radius of a parked bike for the walker and the carts, and for the
 *  other bikes (bikes stand close together in a rack), in m. */
export const BIKE_BODY_RADIUS = 0.35
export const BIKE_RACK_RADIUS = 0.1
