// The seaplane: a small high-wing plane on floats. Arcade-real flight that
// a casual player can fly. No DOM and no rendering.
//
// On the water it is a boat: the propeller pulls, the floats drag (less as
// the wing takes the weight), and the rudder steers. At 25 m/s it lifts off
// when the pilot pulls (at 28 m/s by itself).
//
// In the air the model is a point with a speed, a climb angle and a bank:
// - The pilot asks for a climb angle (the stick up and down) and a bank
//   (the stick to the side). With the stick free the plane goes back to
//   level flight: wings level, no climb.
// - The wing can carry (speed / 21 m/s)^2 times the weight. A turn needs
//   more lift (1 / cos bank). Below 21 m/s the wing cannot carry the plane:
//   the nose drops, the plane sinks and gains speed again (a soft stall).
// - A banked wing turns the plane (a coordinated turn, no rudder input).
// - Thrust falls with the speed; drag grows with its square, and with the
//   lift at low speed. Level speed: about 39 m/s at 40% throttle, 47 m/s at
//   60% and 56 m/s at full throttle.
// - When the plane is slower than 26 m/s the nose goes down by itself to
//   keep the speed, so a closed throttle gives a calm glide.
// - Close to the water the plane flares by itself: the sink rate goes down
//   to less than 1 m/s, so a landing with a closed throttle is gentle.
//
// A landing on water is good when the sink rate is at most 3.2 m/s and the
// bank at most 0.22 rad. A hard landing, or a touch of the land, a deck, a
// building or a tree, ends the flight: `resets` counts up, the plane does
// not move, and the game puts it back at its mooring under a fade
// (`reset()`). About 1.5 km outside the map the plane turns back by itself.
//
// The step function does not allocate.
import type { Tree } from '../../shared/hole'
import type { Building } from '../../shared/island'
import { findExit } from './exit'
import { type SeaWorld, boatDepth, swell } from './jetski'
import {
    type ExitState,
    type Vehicle,
    type VehicleHud,
    type VehicleIntent,
    type VehiclePose,
    type VehicleSound,
    approach,
    clamp,
    wrapAngle,
} from './types'

/** Below this speed the wing cannot carry the plane, in m/s. */
export const PLANE_STALL_SPEED = 21
/** The plane can lift off the water from this speed, in m/s. */
export const PLANE_TAKEOFF_SPEED = 25
/** At this speed on the water it lifts off by itself, in m/s. */
export const PLANE_AUTO_TAKEOFF = 28
/** Level speed at full throttle, in m/s (about). */
export const PLANE_TOP_SPEED = 56
/** A landing is good up to this sink rate (m/s) and this bank (rad). */
export const PLANE_MAX_SINK = 3.2
export const PLANE_MAX_LAND_BANK = 0.22
/** The plane turns back this far outside the map, in m. */
export const PLANE_RANGE = 1500
/** The turn back starts this far before the limit, in m. */
const TURN_BACK_ZONE = 400
/** The floats need water this deep, in m. */
export const PLANE_MIN_DEPTH = 0.5
/** The pilot can get out below this speed on the water, in m/s. */
export const PLANE_EXIT_SPEED = 1.5
export const PLANE_ENTER_RANGE = 9.5
export const PLANE_LEAVE_RANGE = 11
/** Largest climb and dive angle that the stick asks for, in rad. */
export const PLANE_MAX_CLIMB = 0.4
export const PLANE_MAX_DIVE = 0.42
/** Largest bank that the stick asks for, in rad. */
export const PLANE_MAX_BANK = 0.95
/** The plane does not climb above this height, in m. */
export const PLANE_CEILING = 600
/** Faster than this into a shore on the water ends the trip, in m/s. */
const SHORE_CRASH_SPEED = 14

const G = 9.81
/** Thrust at rest at full throttle (m/s^2); it is 0 at THRUST_FADE m/s. */
const THRUST = 5.2
const THRUST_FADE = 95
/** Air drag per (m/s)^2, and the drag of the lift at the stall speed. */
const DRAG_AIR = 0.00062
const DRAG_LIFT = 0.9
/** Water drag of the floats: per m/s, and the hump (height, speed, width). */
const DRAG_WATER = 0.2
const WATER_HUMP = 0.9
const WATER_HUMP_SPEED = 8
const WATER_HUMP_WIDTH = 4
/** The throttle lever goes from closed to open in this time, in s. */
const LEVER_TIME = 1.6
const ENGINE_TAU = 0.5
/** How fast the climb angle follows the stick, in 1/s. */
const CLIMB_GAIN = 1.7
const MAX_LOAD = 2.6
/** The turn is a little faster than the bank alone gives (an arcade
 *  help). */
const TURN_GAIN = 1.25
const ROLL_GAIN = 3.2
const ROLL_RATE = 1.4
const ROLL_TAU = 0.12
/** The flare: below this height over the water the sink rate is limited. */
const FLARE_HEIGHT = 9
const FLARE_SINK = 0.03
/** Below this speed the nose goes down: per m/s, this many rad. */
const PROTECT_SPEED = 26
const PROTECT_GAIN = 0.06
/** With more than 60% power the plane climbs out of this height by itself
 *  at this angle. */
const CLIMB_OUT_HEIGHT = 6
const CLIMB_OUT = 0.07
const SUBSTEP = 1 / 60
/** Radius of the plane for trees and buildings, in m. */
const BODY_RADIUS = 2.4
const NOSE = 3

export interface PlanePose extends VehiclePose {
    /** True in the air, false on the water. */
    airborne: boolean
    /** Throttle lever and motor level, 0..1. */
    throttle: number
    engine: number
    /** The stick, for the control surfaces: -1..1. */
    elevator: number
    aileron: number
    /** Spray of the floats, 0..1. */
    spray: number
    /** Climb rate, in m/s. */
    climb: number
}

export interface Plane extends Vehicle<PlanePose> {
    readonly kind: 'plane'
    readonly airborne: boolean
    /** True while the plane turns back to the island by itself. */
    readonly turningBack: boolean
    /** True after the end of a flight, until reset(). */
    readonly down: boolean
    setThrottle(value: number): void
    /** Put the plane in the air (for tests and the debug hook). */
    launch(y: number, speed: number, climb?: number): void
}

/** Things that a plane can touch in the air: trees and buildings. */
export interface AirObstacles {
    /** True when a ball at (x, y, z) touches a tree or a building. */
    hits(x: number, y: number, z: number, radius: number): boolean
}

const AIR_CELL = 24

export function createAirObstacles(
    trees: readonly Tree[],
    buildings: readonly Building[]
): AirObstacles {
    // A tree: x, z, radius, top. A building: x, z, cos, sin, half width,
    // half depth, top.
    const tree: number[] = []
    const box: number[] = []
    const treeCells = new Map<number, number[]>()
    const boxCells = new Map<number, number[]>()
    const key = (c: number, r: number) => (r + 4096) * 8192 + (c + 4096)
    const put = (
        cells: Map<number, number[]>,
        o: number,
        x: number,
        z: number,
        reach: number
    ) => {
        const c0 = Math.floor((x - reach) / AIR_CELL)
        const c1 = Math.floor((x + reach) / AIR_CELL)
        const r0 = Math.floor((z - reach) / AIR_CELL)
        const r1 = Math.floor((z + reach) / AIR_CELL)
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = key(c, r)
                let list = cells.get(k)
                if (!list) {
                    list = []
                    cells.set(k, list)
                }
                list.push(o)
            }
        }
    }
    for (const t of trees) {
        const o = tree.length
        const r = Math.max(0.6, t.radius * 0.8)
        tree.push(t.x, t.z, r, t.y + t.height)
        put(treeCells, o, t.x, t.z, r + 4)
    }
    for (const b of buildings) {
        const o = box.length
        // The roof is higher than the walls.
        const top = b.y + b.height * (b.roof === 'flat' ? 1.05 : 1.45)
        box.push(
            b.x,
            b.z,
            Math.cos(b.rotation),
            Math.sin(b.rotation),
            b.width / 2,
            b.depth / 2,
            top
        )
        put(boxCells, o, b.x, b.z, Math.hypot(b.width, b.depth) / 2 + 4)
    }
    return {
        hits(x, y, z, radius) {
            const k = key(Math.floor(x / AIR_CELL), Math.floor(z / AIR_CELL))
            const ts = treeCells.get(k)
            if (ts) {
                for (let i = 0; i < ts.length; i++) {
                    const o = ts[i]
                    if (y - radius * 0.4 > tree[o + 3]) {
                        continue
                    }
                    const dx = x - tree[o]
                    const dz = z - tree[o + 1]
                    const min = tree[o + 2] + radius
                    if (dx * dx + dz * dz < min * min) {
                        return true
                    }
                }
            }
            const bs = boxCells.get(k)
            if (bs) {
                for (let i = 0; i < bs.length; i++) {
                    const o = bs[i]
                    if (y - radius * 0.4 > box[o + 6]) {
                        continue
                    }
                    const dx = x - box[o]
                    const dz = z - box[o + 1]
                    const lx = dx * box[o + 2] - dz * box[o + 3]
                    const lz = dx * box[o + 3] + dz * box[o + 2]
                    if (
                        Math.abs(lx) < box[o + 4] + radius &&
                        Math.abs(lz) < box[o + 5] + radius
                    ) {
                        return true
                    }
                }
            }
            return false
        },
    }
}

export interface PlaneWorld extends SeaWorld {
    air: AirObstacles
}

export function createPlane(
    world: PlaneWorld,
    start: { x: number; z: number; heading: number; variant?: number }
): Plane {
    const { ground, bounds, air } = world
    const pose: PlanePose = {
        x: start.x,
        y: 0,
        z: start.z,
        heading: wrapAngle(start.heading),
        pitch: 0,
        roll: 0,
        steer: 0,
        spin: 0,
        variant: start.variant ?? 0,
        airborne: false,
        throttle: 0,
        engine: 0,
        elevator: 0,
        aileron: 0,
        spray: 0,
        climb: 0,
    }
    const hud: VehicleHud = { speedKmh: 0, altitude: 0, throttle: 0 }
    const sound: VehicleSound = {
        drive: 0,
        rush: 0,
        extra: 0,
        bumps: 0,
        bumpStrength: 0,
    }
    let airborne = false
    let down = false
    let resets = 0
    /** Speed along the path, in m/s. */
    let v = 0
    /** Climb angle of the path, in rad. */
    let gamma = 0
    /** Height of the keel line over the sea, in m (0 on the water). */
    let alt = 0
    let bank = 0
    let bankRate = 0
    let yawRate = 0
    let lever = 0
    let engine = 0
    let blocked = false
    let turningBack = false
    let time = 0
    const midX = (bounds.minX + bounds.maxX) / 2
    const midZ = (bounds.minZ + bounds.maxZ) / 2

    const depth = (x: number, z: number): number =>
        boatDepth(world, PLANE_RANGE + 200, x, z)

    /** The top of the solid world at (x, z): land or a deck. -1 over water
     *  that the floats can use. */
    function solidTop(x: number, z: number): number {
        if (depth(x, z) >= PLANE_MIN_DEPTH) {
            return -1
        }
        const h = ground.height(x, z)
        const w = ground.walkHeight(x, z)
        return Math.max(0, h, w ?? h)
    }

    function end(): void {
        if (!down) {
            down = true
            resets++
            v = 0
            engine = 0
            sound.bumps++
            sound.bumpStrength = 1
        }
    }

    /** How far (x, z) is past the start of the turn-back zone, in m. */
    function outside(x: number, z: number): number {
        const m = PLANE_RANGE - TURN_BACK_ZONE
        const dx = Math.max(bounds.minX - m - x, x - bounds.maxX - m, 0)
        const dz = Math.max(bounds.minZ - m - z, z - bounds.maxZ - m, 0)
        return Math.hypot(dx, dz)
    }

    function throttle(d: number, intent: VehicleIntent): void {
        if (intent.brake) {
            lever = approach(lever, 0, (2.5 / LEVER_TIME) * d)
        } else {
            lever = clamp(
                lever + (clamp(intent.throttle, -1, 1) / LEVER_TIME) * d,
                0,
                1
            )
        }
        engine += (lever - engine) * (1 - Math.exp(-d / ENGINE_TAU))
    }

    function stepWater(d: number, intent: VehicleIntent): void {
        const steer = clamp(intent.steer, -1, 1)
        const pull = clamp(intent.elevator, -1, 1)
        const lift = clamp(
            (v / PLANE_TAKEOFF_SPEED) * (v / PLANE_TAKEOFF_SPEED),
            0,
            1
        )
        // --- Speed -------------------------------------------------------
        const hw = (v - WATER_HUMP_SPEED) / WATER_HUMP_WIDTH
        const drag =
            (DRAG_WATER * v + WATER_HUMP * Math.exp(-hw * hw)) *
                (1 - 0.8 * lift) +
            DRAG_AIR * v * v +
            0.08
        v += engine * THRUST * (1 - v / THRUST_FADE) * d
        v = Math.max(0, v - drag * d)
        // With the throttle closed the pilot can paddle back.
        let back = 0
        if (lever <= 0 && v < 0.6 && intent.throttle < -0.3 && !intent.brake) {
            back = 1
        }
        const here = depth(pose.x, pose.z)
        const room = clamp((here - PLANE_MIN_DEPTH) / 1.2, 0, 1)
        const cap = 1.6 + 60 * room
        if (v > cap) {
            if (v > SHORE_CRASH_SPEED) {
                end()
                return
            }
            v = Math.max(cap, v - (2 + 3 * (v - cap)) * d)
        }

        // --- Rudder ------------------------------------------------------
        const authority =
            (0.9 * Math.min(1, v / 4) + 0.35 * engine) / (1 + v / 14)
        const want = steer * authority * (back ? -0.6 : 1)
        yawRate += (want - yawRate) * (1 - Math.exp(-d / 0.25))
        pose.heading = wrapAngle(pose.heading + yawRate * d)
        const fx = Math.cos(pose.heading)
        const fz = Math.sin(pose.heading)

        // --- Move --------------------------------------------------------
        blocked = false
        const move = back ? -1 : v
        const ox = pose.x
        const oz = pose.z
        let nx = ox + fx * move * d
        let nz = oz + fz * move * d
        const lead = back ? -NOSE : NOSE
        if (
            depth(nx, nz) < PLANE_MIN_DEPTH ||
            depth(nx + fx * lead, nz + fz * lead) < PLANE_MIN_DEPTH
        ) {
            blocked = true
            if (v > SHORE_CRASH_SPEED) {
                end()
                return
            }
            v *= 1 - Math.min(1, d * 10)
            const deeper = depth(nx, nz) > here
            if (!(deeper && depth(nx, nz) > 0)) {
                nx = ox
                nz = oz
            }
        }
        pose.x = nx
        pose.z = nz

        // --- Hull --------------------------------------------------------
        const sw = swell(nx, nz, time) * (1 - lift)
        const k = 1 - Math.exp(-d / 0.2)
        alt += (sw * 0.6 - alt) * k
        const front = swell(nx + fx * 2, nz + fz * 2, time) * (1 - lift)
        const nose =
            0.035 +
            0.07 * Math.exp(-hw * hw) +
            Math.max(0, pull) * 0.1 * lift +
            (front - sw) / 4
        pose.pitch += (nose - pose.pitch) * k
        // The plane leans a little out of a turn on the water.
        bank += (-0.012 * v * yawRate - bank) * k
        bankRate = 0
        gamma = 0
        pose.spray = clamp(v / 10, 0, 1) * (1 - 0.7 * lift)
        pose.climb = 0

        // --- Lift off ------------------------------------------------------
        if (
            v >= PLANE_AUTO_TAKEOFF ||
            (v >= PLANE_TAKEOFF_SPEED && pull > 0.1)
        ) {
            airborne = true
            gamma = 0.02
            alt = Math.max(alt, 0.05)
            yawRate = 0
        }
    }

    function stepAir(d: number, intent: VehicleIntent): void {
        let wantBank = clamp(intent.steer, -1, 1) * PLANE_MAX_BANK
        const pull = clamp(intent.elevator, -1, 1)
        let wantClimb =
            pull > 0 ? pull * PLANE_MAX_CLIMB : pull * PLANE_MAX_DIVE

        // --- The soft boundary -------------------------------------------
        const out = outside(pose.x, pose.z)
        turningBack = false
        if (out > 0) {
            const home = Math.atan2(midZ - pose.z, midX - pose.x)
            const err = wrapAngle(home - pose.heading)
            const w = clamp(out / 250, 0, 1) * clamp(Math.abs(err) / 0.5, 0, 1)
            if (w > 0.05) {
                turningBack = true
                wantBank += ((err < 0 ? -0.7 : 0.7) - wantBank) * w
                wantClimb = Math.max(wantClimb, -0.05 * (1 - w))
            }
        }
        // The ceiling.
        if (alt > PLANE_CEILING - 80) {
            wantClimb = Math.min(wantClimb, ((PLANE_CEILING - alt) / 80) * 0.3)
        }

        // --- The wing ----------------------------------------------------
        const q = v / PLANE_STALL_SPEED
        const maxLoad = Math.min(MAX_LOAD, q * q)
        // A turn needs lift: near the stall the bank is limited.
        const turnLoad = Math.max(1, 0.92 * maxLoad)
        const bankLimit = Math.max(0.2, Math.acos(Math.min(1, 1 / turnLoad)))
        wantBank = clamp(wantBank, -bankLimit, bankLimit)
        // Speed protection: when the plane is slow, the nose goes down to
        // keep the wing flying (a glide with the throttle closed).
        wantClimb = Math.min(wantClimb, (v - PROTECT_SPEED) * PROTECT_GAIN)
        const over = solidTop(pose.x, pose.z) < 0
        // The climb out: with power on, the plane leaves the water.
        if (over && alt < CLIMB_OUT_HEIGHT && engine > 0.6 && pull >= 0) {
            wantClimb = Math.max(wantClimb, CLIMB_OUT)
        }
        // The flare: close to the water the plane does not sink fast, as
        // long as the pilot does not push hard.
        if (over && alt < FLARE_HEIGHT && pull > -0.6) {
            wantClimb = Math.max(
                wantClimb,
                -(FLARE_SINK + (0.3 * alt) / FLARE_HEIGHT)
            )
            if (alt < 3) {
                wantBank *= 0.35 + (0.65 * alt) / 3
            }
        }

        // --- Bank ----------------------------------------------------------
        const rate = clamp((wantBank - bank) * ROLL_GAIN, -ROLL_RATE, ROLL_RATE)
        bankRate += (rate - bankRate) * (1 - Math.exp(-d / ROLL_TAU))
        bank += bankRate * d

        // --- Path ----------------------------------------------------------
        const cb = Math.cos(bank)
        const cg = Math.cos(gamma)
        let load =
            cg / Math.max(0.5, cb) + ((wantClimb - gamma) * CLIMB_GAIN * v) / G
        load = clamp(load, -0.3, maxLoad)
        gamma += (G / v) * (load * cb - cg) * d
        gamma = clamp(gamma, -1, 0.7)
        yawRate =
            (TURN_GAIN * G * load * Math.sin(bank)) / (v * Math.max(0.3, cg))
        pose.heading = wrapAngle(pose.heading + yawRate * d)
        const thrust = engine * THRUST * Math.max(0, 1 - v / THRUST_FADE)
        const dragLift = (DRAG_LIFT * load * load) / Math.max(0.25, q * q)
        v += (thrust - DRAG_AIR * v * v - dragLift - G * Math.sin(gamma)) * d
        v = Math.max(10, v)

        // --- Move ----------------------------------------------------------
        const fx = Math.cos(pose.heading)
        const fz = Math.sin(pose.heading)
        const run = v * Math.cos(gamma) * d
        pose.x += fx * run
        pose.z += fz * run
        const climb = v * Math.sin(gamma)
        alt += climb * d
        pose.climb = climb
        pose.spray = 0

        // The nose is above the path at low speed.
        const attack = clamp(
            0.02 + (0.13 * load) / Math.max(0.3, q * q),
            0,
            0.26
        )
        const k = 1 - Math.exp(-d / 0.15)
        pose.pitch += (gamma + attack * cb - pose.pitch) * k

        // --- Contact -------------------------------------------------------
        const top = Math.max(
            solidTop(pose.x, pose.z),
            solidTop(pose.x + fx * NOSE, pose.z + fz * NOSE)
        )
        if (top >= 0) {
            if (alt < top + 0.4) {
                end()
                return
            }
        } else if (alt <= 0) {
            // The floats touch the water.
            if (
                -climb <= PLANE_MAX_SINK &&
                Math.abs(bank) <= PLANE_MAX_LAND_BANK
            ) {
                airborne = false
                alt = 0
                v = v * Math.cos(gamma)
                gamma = 0
                yawRate = 0
                sound.bumps++
                sound.bumpStrength = clamp(0.3 + -climb / PLANE_MAX_SINK, 0, 1)
            } else {
                end()
                return
            }
        }
        if (alt < 60 && air.hits(pose.x, alt, pose.z, BODY_RADIUS)) {
            end()
        }
    }

    function substep(d: number, intent: VehicleIntent): void {
        time += d
        throttle(d, intent)
        pose.elevator = clamp(intent.elevator, -1, 1)
        pose.aileron = clamp(intent.steer, -1, 1)
        if (airborne) {
            stepAir(d, intent)
        } else {
            turningBack = false
            stepWater(d, intent)
        }
        pose.spin = (pose.spin + (8 + 150 * engine) * d) % (Math.PI * 2)
    }

    function report(): void {
        pose.y = alt
        pose.roll = bank
        pose.airborne = airborne
        pose.throttle = lever
        pose.engine = engine
        pose.steer = pose.aileron
        hud.speedKmh = v * 3.6
        hud.altitude = Math.max(0, alt)
        hud.throttle = lever
        sound.drive = clamp(0.25 + 0.75 * engine, 0, 1)
        sound.rush = airborne ? 0 : pose.spray
        sound.extra = clamp(v / PLANE_TOP_SPEED, 0, 1)
    }

    function place(x: number, z: number, heading: number): void {
        pose.x = x
        pose.z = z
        pose.heading = wrapAngle(heading)
        airborne = false
        down = false
        v = 0
        gamma = 0
        alt = 0
        bank = 0
        bankRate = 0
        yawRate = 0
        lever = 0
        engine = 0
        blocked = false
        turningBack = false
        pose.pitch = 0.035
        pose.spray = 0
        pose.climb = 0
        pose.elevator = 0
        pose.aileron = 0
        report()
    }

    const plane: Plane = {
        kind: 'plane',
        pose,
        hud,
        sound,
        enterRange: PLANE_ENTER_RANGE,
        leaveRange: PLANE_LEAVE_RANGE,
        get resets() {
            return resets
        },
        get exitHint() {
            return airborne
                ? 'Land on the water first.'
                : 'Taxi to the dock or to a beach to get out.'
        },
        get surface() {
            return airborne ? 'air' : 'sea'
        },
        get notice() {
            return turningBack ? 'Too far out: the plane turns back.' : ''
        },
        get speed() {
            return v
        },
        get groundSpeed() {
            return airborne ? v * Math.cos(gamma) : v
        },
        get blocked() {
            return blocked
        },
        get airborne() {
            return airborne
        },
        get turningBack() {
            return turningBack
        },
        get down() {
            return down
        },
        step(dt, intent) {
            if (!(dt > 0) || down) {
                return
            }
            let left = Math.min(dt, 0.1)
            while (left > 1e-6 && !down) {
                const d = Math.min(left, SUBSTEP)
                substep(d, intent)
                left -= d
            }
            report()
        },
        fits(x, z) {
            return depth(x, z) >= PLANE_MIN_DEPTH
        },
        place,
        halt() {
            if (!airborne) {
                v = 0
                lever = 0
                engine = 0
                yawRate = 0
                report()
            }
        },
        reset() {
            place(start.x, start.z, start.heading)
        },
        setThrottle(value) {
            lever = clamp(Number.isFinite(value) ? value : 0, 0, 1)
            hud.throttle = lever
            pose.throttle = lever
        },
        launch(y, speed, climb = 0) {
            down = false
            airborne = true
            alt = y
            v = Math.max(10, speed)
            gamma = climb
            bank = 0
            bankRate = 0
            report()
        },
        exitState(): ExitState {
            if (airborne || down) {
                return 'no'
            }
            return v <= PLANE_EXIT_SPEED ? 'ready' : 'moving'
        },
        exitSpot(walk) {
            return (
                findExit(pose, walk, ground, {
                    tries: [],
                    ringFrom: 1.5,
                    ringTo: 10.5,
                    step: 2.6,
                    level: 0,
                    accept: 'deck',
                }) ??
                findExit(pose, walk, ground, {
                    tries: [],
                    ringFrom: 1.5,
                    ringTo: 10.5,
                    step: 0.8,
                    level: 0,
                    accept: 'wade',
                })
            )
        },
    }
    place(start.x, start.z, start.heading)
    return plane
}
