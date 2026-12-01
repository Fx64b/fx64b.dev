// The rental jetski: a small planing boat on the sea. No DOM and no
// rendering.
//
// - It floats only on the sea where the water is deep enough (0.35 m). In
//   shallow water the top speed falls, so the jetski stops softly at the
//   beach; the rider can wade out there. The inland water is closed.
// - Planing-boat feel: the motor needs a moment to come up, the hull must
//   climb over a drag hump at about 4 m/s and then runs free up to 18 m/s.
//   The steering needs speed and works best with the throttle open. The
//   hull drifts a little in a turn, banks into it and bobs on the swell.
// - A shore, a pier or the edge of the sea area takes the speed toward it
//   softly; the jetski slides along it.
//
// The step function does not allocate.
import { findExit } from './exit'
import {
    type ExitState,
    type Vehicle,
    type VehicleGround,
    type VehicleHud,
    type VehicleIntent,
    type VehiclePose,
    type VehicleSound,
    approach,
    clamp,
    seaDepth,
    wrapAngle,
} from './types'

/** Top speed, in m/s (65 km/h). */
export const JETSKI_TOP_SPEED = 18
/** The jetski floats in water this deep, at least, in m. */
export const JETSKI_MIN_DEPTH = 0.35
/** Below this depth the top speed falls, in m. */
export const JETSKI_SLOW_DEPTH = 1.1
/** In water of the least depth the jetski goes this fast, in m/s. */
const SHALLOW_SPEED = 0.7
/** The depth this many seconds ahead also limits the speed. */
const LOOK_AHEAD = 0.7
/** The rider can get off below this speed, in m/s. */
export const JETSKI_EXIT_SPEED = 1
export const JETSKI_ENTER_RANGE = 4.4
export const JETSKI_LEAVE_RANGE = 5.2
/** The jetski stays within this distance of the map area, in m. */
export const JETSKI_SEA_MARGIN = 250
export const JETSKI_REVERSE_SPEED = 2.5

/** Thrust at rest and the gain to the top speed, in m/s^2. */
const THRUST = 7
const THRUST_GAIN = 3.08
/** Water drag: a constant, a part per m/s and a part per (m/s)^2. */
const DRAG_0 = 0.15
const DRAG_1 = 0.2
const DRAG_2 = 0.02
/** The drag hump before the hull planes: its height (m/s^2), the speed of
 *  its top and its width (m/s). */
const HUMP = 1.6
const HUMP_SPEED = 4
const HUMP_WIDTH = 2.2
const BRAKE = 6
const REVERSE_ACCEL = 2
/** Time constant of the motor, in s. */
const ENGINE_TAU = 0.3
/** Largest turn rate, in rad/s, and the largest side acceleration. */
const YAW_RATE = 1.5
const SIDE_ACCEL = 8.5
const YAW_TAU = 0.14
/** Rate at which the side slip goes, in 1/s. */
const SIDE_GRIP = 3.2
/** Rate of the speed loss into a shore, in 1/s. */
const SHORE_STOP = 12
const SUBSTEP = 1 / 60
/** The nose is this far in front of the centre, in m. */
const NOSE = 1.3

export interface JetskiPose extends VehiclePose {
    /** Spray behind the hull, 0..1. */
    spray: number
    /** Turn rate, in rad/s (for the spray to the side). */
    turn: number
}

export interface Jetski extends Vehicle<JetskiPose> {
    readonly kind: 'jetski'
    /** Motor level, 0..1. */
    readonly engine: number
}

export interface SeaWorld {
    ground: VehicleGround
    bounds: { minX: number; minZ: number; maxX: number; maxZ: number }
}

/** The swell at a place and a time: a height in m and its slope along x
 *  and z. Shared by the jetski and the seaplane. */
export function swell(x: number, z: number, t: number): number {
    return (
        0.07 * Math.sin(0.33 * x + 0.21 * z + 0.9 * t) +
        0.045 * Math.sin(0.19 * z - 0.4 * x + 1.4 * t + 1.3)
    )
}

/** Depth for a boat at (x, z): 0 outside the sea area of the map. */
export function boatDepth(
    world: SeaWorld,
    margin: number,
    x: number,
    z: number
): number {
    const b = world.bounds
    if (
        x < b.minX - margin ||
        x > b.maxX + margin ||
        z < b.minZ - margin ||
        z > b.maxZ + margin
    ) {
        return 0
    }
    return seaDepth(world.ground, x, z)
}

export function createJetski(
    world: SeaWorld,
    start: { x: number; z: number; heading: number; variant?: number }
): Jetski {
    const { ground } = world
    const pose: JetskiPose = {
        x: start.x,
        y: 0,
        z: start.z,
        heading: wrapAngle(start.heading),
        pitch: 0,
        roll: 0,
        steer: 0,
        spin: 0,
        variant: start.variant ?? 0,
        spray: 0,
        turn: 0,
    }
    const hud: VehicleHud = { speedKmh: 0, altitude: NaN, throttle: NaN }
    const sound: VehicleSound = {
        drive: 0,
        rush: 0,
        extra: 0,
        bumps: 0,
        bumpStrength: 0,
    }
    // Velocity in the world, in m/s.
    let vx = 0
    let vz = 0
    /** Speed along the heading. */
    let u = 0
    let engine = 0
    let yawRate = 0
    let blocked = false
    let groundSpeed = 0
    let time = 0
    /** Phase of the slap of the hull on the swell at speed. */
    let slap = 0

    const depth = (x: number, z: number): number =>
        boatDepth(world, JETSKI_SEA_MARGIN, x, z)

    function substep(d: number, intent: VehicleIntent): void {
        time += d
        const thr = clamp(intent.throttle, -1, 1)
        const fwd = intent.brake ? 0 : Math.max(0, thr)
        engine += (fwd - engine) * (1 - Math.exp(-d / ENGINE_TAU))

        // --- Turn --------------------------------------------------------
        const speed = Math.abs(u)
        // The jet steers: a little at rest with the throttle open, more
        // with speed, and less with the throttle closed.
        const authority =
            Math.min(1, 0.3 * engine + speed / 5) * (0.5 + 0.5 * engine)
        const most = Math.min(YAW_RATE, SIDE_ACCEL / Math.max(1, speed))
        const steer = clamp(intent.steer, -1, 1)
        const want = steer * most * authority * (u < -0.2 ? -1 : 1)
        yawRate += (want - yawRate) * (1 - Math.exp(-d / YAW_TAU))
        pose.steer = approach(pose.steer, steer * 0.5, 3 * d)
        const heading = wrapAngle(pose.heading + yawRate * d)
        pose.heading = heading
        const fx = Math.cos(heading)
        const fz = Math.sin(heading)

        // --- Speed -------------------------------------------------------
        // The velocity in the frame of the hull: along and to the right.
        u = vx * fx + vz * fz
        let w = -vx * fz + vz * fx
        w *= Math.exp(-d * SIDE_GRIP)
        const here = depth(pose.x, pose.z)
        const hump =
            HUMP *
            Math.exp(
                -(((u - HUMP_SPEED) / HUMP_WIDTH) * (u - HUMP_SPEED)) /
                    HUMP_WIDTH
            )
        if (u >= 0) {
            const drag = DRAG_0 + DRAG_1 * u + DRAG_2 * u * u + hump
            u += engine * (THRUST + (THRUST_GAIN * u) / JETSKI_TOP_SPEED) * d
            u = Math.max(0, u - drag * d)
        } else {
            u = Math.min(0, u + (DRAG_0 + 1.2 * -u) * d)
        }
        if (intent.brake) {
            u = approach(u, 0, BRAKE * d)
        } else if (thr < -0.02) {
            if (u > 0.4) {
                u = Math.max(0, u + BRAKE * thr * d)
            } else {
                u = Math.max(JETSKI_REVERSE_SPEED * thr, u - REVERSE_ACCEL * d)
            }
        }
        // Shallow water: the hull drags, the top speed falls.
        // The rider sees the beach come: the depth a moment ahead counts.
        const ahead = depth(pose.x + vx * LOOK_AHEAD, pose.z + vz * LOOK_AHEAD)
        const room = clamp(
            (Math.min(here, ahead) - JETSKI_MIN_DEPTH) /
                (JETSKI_SLOW_DEPTH - JETSKI_MIN_DEPTH),
            0,
            1
        )
        const cap = SHALLOW_SPEED + (JETSKI_TOP_SPEED - SHALLOW_SPEED) * room
        if (u > cap) {
            u = Math.max(cap, u - (3 + 4 * (u - cap)) * d)
        }
        vx = fx * u - fz * w
        vz = fz * u + fx * w

        // --- Move --------------------------------------------------------
        blocked = false
        const ox = pose.x
        const oz = pose.z
        let nx = ox + vx * d
        let nz = oz + vz * d
        const lead = u < 0 ? -NOSE : NOSE
        if (
            depth(nx, nz) < JETSKI_MIN_DEPTH ||
            depth(nx + fx * lead, nz + fz * lead) < JETSKI_MIN_DEPTH
        ) {
            // A shore, a pier or the edge of the sea area. The way to
            // shallow water is the slope of the depth.
            const px = ox + fx * lead * 0.5
            const pz = oz + fz * lead * 0.5
            let gx = depth(px - 1.5, pz) - depth(px + 1.5, pz)
            let gz = depth(px, pz - 1.5) - depth(px, pz + 1.5)
            const g = Math.hypot(gx, gz)
            if (g > 1e-6) {
                gx /= g
                gz /= g
            } else {
                gx = fx * (u < 0 ? -1 : 1)
                gz = fz * (u < 0 ? -1 : 1)
            }
            const into = vx * gx + vz * gz
            if (into > 0) {
                const lose = into * Math.min(1, d * SHORE_STOP)
                vx -= gx * lose
                vz -= gz * lose
                // The rest of the move goes along the shore.
                const along = into - lose
                nx = ox + (vx - gx * along) * d
                nz = oz + (vz - gz * along) * d
            }
            blocked = true
            const deeper = depth(nx, nz) >= here
            if (
                depth(nx, nz) < JETSKI_MIN_DEPTH &&
                !(deeper && depth(nx, nz) > 0)
            ) {
                nx = ox
                nz = oz
            }
            u = vx * fx + vz * fz
        }
        pose.x = nx
        pose.z = nz
        groundSpeed = Math.hypot(nx - ox, nz - oz) / d

        // --- Hull --------------------------------------------------------
        const fast = clamp(groundSpeed / JETSKI_TOP_SPEED, 0, 1)
        slap += groundSpeed * 0.55 * d
        if (slap > Math.PI * 2) {
            slap -= Math.PI * 2
            if (groundSpeed > 8) {
                sound.bumps++
                sound.bumpStrength = 0.25 + 0.5 * fast
            }
        }
        const sw = swell(pose.x, pose.z, time)
        const front = swell(pose.x + fx * 1.2, pose.z + fz * 1.2, time)
        const side = swell(pose.x - fz * 0.6, pose.z + fx * 0.6, time)
        // The hull rides a little higher when it planes.
        const k = 1 - Math.exp(-d / 0.12)
        pose.y += (sw * (1 - 0.5 * fast) + 0.06 * fast - pose.y) * k
        const nose =
            0.02 +
            (0.1 * hump) / HUMP +
            0.035 * fast +
            (front - sw) / 1.2 +
            0.018 * fast * Math.sin(slap)
        pose.pitch += (nose - pose.pitch) * k
        // It banks into the turn.
        const bank =
            clamp(0.05 * groundSpeed * yawRate, -0.5, 0.5) - (side - sw) / 0.6
        pose.roll += (bank - pose.roll) * (1 - Math.exp(-d / 0.18))
        pose.spray = clamp((groundSpeed - 2.5) / 8, 0, 1)
        pose.turn = yawRate
        pose.spin = (pose.spin + engine * 40 * d) % (Math.PI * 2)
    }

    function report(): void {
        hud.speedKmh = groundSpeed * 3.6
        sound.drive = clamp(
            0.55 * engine + (0.45 * groundSpeed) / JETSKI_TOP_SPEED,
            0,
            1
        )
        sound.rush = clamp(groundSpeed / JETSKI_TOP_SPEED, 0, 1)
    }

    function place(x: number, z: number, heading: number): void {
        pose.x = x
        pose.z = z
        pose.heading = wrapAngle(heading)
        vx = 0
        vz = 0
        u = 0
        engine = 0
        yawRate = 0
        groundSpeed = 0
        blocked = false
        pose.y = swell(x, z, time)
        pose.pitch = 0.02
        pose.roll = 0
        pose.steer = 0
        pose.spray = 0
        pose.turn = 0
        report()
    }

    const jetski: Jetski = {
        kind: 'jetski',
        pose,
        hud,
        sound,
        enterRange: JETSKI_ENTER_RANGE,
        leaveRange: JETSKI_LEAVE_RANGE,
        resets: 0,
        exitHint: 'Go to the dock or to a beach to get out.',
        surface: 'sea',
        get speed() {
            return u
        },
        get groundSpeed() {
            return groundSpeed
        },
        get blocked() {
            return blocked
        },
        get engine() {
            return engine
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
        fits(x, z) {
            return depth(x, z) >= JETSKI_MIN_DEPTH
        },
        place,
        halt() {
            vx = 0
            vz = 0
            u = 0
            engine = 0
            yawRate = 0
            groundSpeed = 0
            pose.spray = 0
            report()
        },
        reset() {
            place(start.x, start.z, start.heading)
        },
        exitState(): ExitState {
            return Math.hypot(vx, vz) <= JETSKI_EXIT_SPEED ? 'ready' : 'moving'
        },
        exitSpot(walk) {
            return boatExit(pose, walk, ground, 5.5)
        },
    }
    place(start.x, start.z, start.heading)
    return jetski
}

/**
 * Where the rider of a boat gets out: on a dock (a deck not higher than
 * 2.6 m over the water) within `reach`, else in shallow water where a
 * walker can stand. null when the boat is not at a dock or a beach.
 */
export function boatExit(
    pose: VehiclePose,
    walk: Parameters<Vehicle['exitSpot']>[0],
    ground: VehicleGround,
    reach: number
): { x: number; z: number } | null {
    return (
        findExit(pose, walk, ground, {
            tries: [],
            ringFrom: 1,
            ringTo: reach,
            step: 2.6,
            level: 0,
            accept: 'deck',
        }) ??
        findExit(pose, walk, ground, {
            tries: [[0, 0]],
            ringFrom: 1,
            ringTo: reach,
            step: 0.8,
            level: 0,
            accept: 'wade',
        })
    )
}
