// Golf carts on the island: the physics of a cart that the player drives,
// the places where a cart can stand, and the spot where the driver gets
// out. No DOM and no rendering, so it is fully testable.
//
// - The model is a kinematic bicycle: the rear axle moves along the
//   heading, and the heading turns with the steering angle. There is no
//   tyre slip. The steering angle is limited by a side acceleration, so the
//   steering is less sharp at speed.
// - A pose is good when the ground carries all four wheels, the nose and
//   the tail (walkHeight is not null) and the body touches no building,
//   tree trunk or other cart; and when the place is open: the ground there
//   is not steeper than 30%, and no green, tee box or water is within
//   1.2 m of the centre. The place test does not look at the heading, and
//   no test looks at the direction of the move. So a turn cannot wedge the
//   cart at a green, and a cart can always go back the way it came.
// - A blocked move slides: the nose moves along the edge and the cart turns
//   about its trailing axle, as a car that touches a wall at an angle.
//   Speed that goes into the edge is lost in a short, soft stop; a creep is
//   left, which turns the cart along the edge while the driver pushes.
// - The body follows the ground: height, pitch and roll come from the four
//   wheel heights through springs, with a little dive, squat and lean.
//
// The step function does not allocate. Headings are atan2(dz, dx), as in
// the rest of the game; the right of a heading (fx, fz) is (-fz, fx).
import type { IslandGround } from '../island'
import type { Vec3 } from '../shared/hole'
import type { IslandData, IslandSurfaceId, TeeBox } from '../shared/island'
import type {
    DriveIntent,
    ExitState,
    Vehicle,
    VehicleHud,
    VehicleSound,
} from './vehicles/types'
import {
    type MutablePoint,
    type Obstacles,
    WALKER_RADIUS,
    type WalkWorld,
    findStandingSpot,
} from './walk'

export type { DriveIntent } from './vehicles/types'

/** Top speed on paths and lawn, in m/s (50 km/h). */
export const CART_TOP_SPEED = 13.9
/** Top speed in reverse, in m/s. */
export const CART_REVERSE_SPEED = 3.5
/** Distance between the axles, and between the wheels of one axle, in m. */
export const CART_WHEELBASE = 1.66
export const CART_TRACK = 1
/** Body length and width, in m. */
export const CART_LENGTH = 2.4
export const CART_WIDTH = 1.2
/** Wheel radius, in m. */
export const CART_WHEEL_RADIUS = 0.23
/** Largest steering angle, in rad: a turning radius of 3.5 m. */
export const CART_MAX_STEER = Math.atan(CART_WHEELBASE / 3.5)
/** The player can get in from this distance to the cart centre, in m. */
export const CART_ENTER_RANGE = 2.5
/** The cart prompt stays until this distance, in m. */
export const CART_LEAVE_RANGE = 3.1
/** The steepest ground that a cart can stand on: a grade of 30% (the slope
 *  of the ground under the cart, in any direction). */
export const CART_MAX_GRADE = 0.3
/** The driver can get out below this speed, in m/s. */
export const CART_EXIT_SPEED = 0.4

/** Acceleration from rest at full throttle, in m/s^2. */
const ACCEL = 5.3
/** The acceleration falls by this part at top speed. */
const ACCEL_FADE = 0.6
const REVERSE_ACCEL = 3
/** Foot brake (the opposite key) and handbrake, in m/s^2. */
const BRAKE = 7
const HANDBRAKE = 8.5
/** Coasting: a constant part and a part per m/s. */
const COAST = 1.1
const COAST_DRAG = 0.14
/** Above the top speed of the surface the cart slows at this rate. */
const OVER_DECEL = 6
/** Part of gravity along the slope that the cart feels. */
const SLOPE_PULL = 0.35 * 9.81
/** Largest side acceleration, in m/s^2: it limits the steering at speed. */
const SIDE_ACCEL = 5.5
/** Speed of the steering angle at low speed, in rad/s. At speed it is
 *  slower in the same ratio as the largest angle, so full lock always takes
 *  about 0.23 s and the cart does not twitch. */
const STEER_RATE = 1.9
/** Below this speed with no throttle, the cart holds, in m/s. */
const HOLD_SPEED = 0.25
/** The slide tries these angles to the edge, as the sine of the angle. */
const SLIDE_PARTS = [0.2, 0.45, 0.7, 0.9, 1]
/** Distance from the trailing axle to the nose, in m. */
const SLIDE_ARM = CART_WHEELBASE / 2 + CART_LENGTH / 2
/** The cart gives way by this much for each rad of a slide turn, in m. */
const SLIDE_GIVE = 0.65
/** A slide keeps its side for this time, in s. */
const SLIDE_KEEP = 0.4
/** Rate of the speed loss into an edge, in 1/s. */
const SOFT_STOP = 14
/** A blocked cart keeps this speed, in m/s: it turns it along the edge. */
const CREEP = 0.8
/** Longest physics step, in s. */
const SUBSTEP = 1 / 30
/** Body springs: stiffness in rad/s and damping ratio. */
const BODY_OMEGA = 11
const BODY_ZETA = 0.55
/** Squat and dive per m/s^2, and lean per m/s^2, in rad. */
const SQUAT = 0.007
const LEAN = 0.006
/** Radius of each of the three circles of the body, and their spacing. */
const BODY_RADIUS = 0.6
const BODY_SPACING = 0.6
/** Two carts keep this distance between their centres, in m. */
const CART_GAP = 2
/** The sea floor can be this deep under a wheel, in m. */
const WET_DEPTH = 0.15
/** A deck is this much above the terrain, at least, in m. */
const DECK_LIFT = 0.12
/** No closed ground (a green, a tee, a pond) or tee box can be this near
 *  the centre of a cart, in m. It is more than the distance from the
 *  centre to a wheel, so no wheel is ever on a green. */
const CLEAR_RADIUS = 1.2
const TEE_MARGIN = CLEAR_RADIUS
/** Offsets of the eight points of the test for closed ground. */
const CLEAR_RING: number[] = []
for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    CLEAR_RING.push(Math.cos(a) * CLEAR_RADIUS, Math.sin(a) * CLEAR_RADIUS)
}
/** The slope of the ground is measured over twice this distance, in m. */
const GRADE_REACH = 0.8
const MAX_GRADE_2 = CART_MAX_GRADE * CART_MAX_GRADE
/** Ground change rate that makes the body creak, in rad/s. */
const BUMP_RATE = 0.4
const BUMP_COOLDOWN = 0.45

export type CartSurface = IslandSurfaceId | 'deck'

/** Top speed by surface, in m/s. A green and a tee are closed. */
const TOP_SPEED: Record<CartSurface, number> = {
    deck: CART_TOP_SPEED,
    grass: CART_TOP_SPEED,
    fairway: CART_TOP_SPEED,
    firstCut: CART_TOP_SPEED,
    path: CART_TOP_SPEED,
    paved: CART_TOP_SPEED,
    rough: 10,
    forest: 8.5,
    beach: 7.7,
    rock: 7.7,
    bunker: 6.2,
    tee: 4,
    green: 4,
    water: 3,
    sea: 3,
}

/** Tyre noise by surface, 0..1 (gravel and sand are loud, lawn is quiet). */
const TYRE_GRIT: Record<CartSurface, number> = {
    deck: 0.5,
    grass: 0.1,
    fairway: 0.08,
    firstCut: 0.1,
    path: 1,
    paved: 0.3,
    rough: 0.2,
    forest: 0.4,
    beach: 0.9,
    rock: 0.6,
    bunker: 0.9,
    tee: 0.1,
    green: 0.1,
    water: 0.7,
    sea: 0.7,
}

/** Top speed of a cart on this surface, in m/s. */
export function cartTopSpeed(surface: CartSurface): number {
    return TOP_SPEED[surface] ?? CART_TOP_SPEED
}

/** Tyre noise of this surface, 0..1. */
export function tyreGrit(surface: CartSurface): number {
    return TYRE_GRIT[surface] ?? 0.2
}

/** Where a cart is, for the renderer and the map. The same object for the
 *  whole life of the cart. */
export interface CartPose {
    /** Centre of the cart on the ground. */
    x: number
    y: number
    z: number
    /** Heading atan2(dz, dx) of the front. */
    heading: number
    /** Nose up > 0, in rad. */
    pitch: number
    /** Left side up > 0, in rad. */
    roll: number
    /** Angle of the front wheels, to the right > 0, in rad. */
    steer: number
    /** How far the wheels have turned, in rad (forward > 0). */
    spin: number
    /** Free number for the body colour, 0..1. */
    variant: number
}

/** A golf cart. It is a Vehicle (game/vehicles/types.ts) of the kind
 *  'cart'; `step` reads only the drive part of the intent. */
export interface Cart extends Vehicle<CartPose> {
    readonly kind: 'cart'
    /** The real speed over the ground, in m/s (0 when a wall holds the
     *  cart). For the speed display and the sound. */
    readonly groundSpeed: number
    readonly surface: CartSurface
    /** Counts the bumps; a change means a new one. */
    readonly bumps: number
    /** Strength of the last bump, 0..1. */
    readonly bumpStrength: number
    /** Move by one frame. Does not allocate. */
    step(dt: number, intent: DriveIntent): void
}

export interface CartWorld {
    ground: Pick<IslandGround, 'walkHeight' | 'surface' | 'height'>
    /** Buildings, tree trunks and the vehicles of the other kinds (not the
     *  carts). */
    obstacles: Obstacles
    /** Tee boxes: closed for carts. */
    tees: readonly TeeBox[]
    /** All carts, for the gap between them. Filled by createCarts. */
    carts: Cart[]
}

function wrapAngle(a: number): number {
    const t = Math.PI * 2
    return a - t * Math.floor((a + Math.PI) / t)
}

function clamp(v: number, lo: number, hi: number): number {
    return v < lo ? lo : v > hi ? hi : v
}

/** Move `v` toward `target` by at most `step`. */
function approach(v: number, target: number, step: number): number {
    return v < target ? Math.min(target, v + step) : Math.max(target, v - step)
}

/** True when (x, z) is in a tee box (with the cart margin). */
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

export function createCart(
    world: CartWorld,
    start: { x: number; z: number; heading: number; variant?: number }
): Cart {
    const { ground, obstacles, tees } = world
    const halfL = CART_WHEELBASE / 2
    const halfT = CART_TRACK / 2
    const pose: CartPose = {
        x: start.x,
        y: 0,
        z: start.z,
        heading: wrapAngle(start.heading),
        pitch: 0,
        roll: 0,
        steer: 0,
        spin: 0,
        variant: start.variant ?? 0,
    }
    let v = 0
    let surface: CartSurface = 'grass'
    let blocked = false
    /** The real speed over the ground of the last step. */
    let groundSpeed = 0
    let bumps = 0
    let bumpStrength = 0
    let bumpTimer = 0
    const hud: VehicleHud = { speedKmh: 0, altitude: NaN, throttle: NaN }
    const sound: VehicleSound = {
        drive: 0,
        rush: 0,
        extra: 0,
        bumps: 0,
        bumpStrength: 0,
    }
    let slideSide = 0
    /** Time until the side of the slide is free again, in s. */
    let slideTimer = 0
    /** True when the current pose passes the full test. */
    let good = true
    // Ground under the cart: mean height, pitch and roll of the four wheels.
    let groundY = 0
    let groundPitch = 0
    let groundRoll = 0
    // Springs of the body: speed of the height, the pitch and the roll.
    let yV = 0
    let pitchV = 0
    let rollV = 0
    // Wheel heights of the last sample.
    let hFL = 0
    let hFR = 0
    let hRL = 0
    let hRR = 0

    /** True where the ground type is closed for carts. */
    function closedCell(x: number, z: number): boolean {
        const s = ground.surface(x, z)
        return s === 'green' || s === 'tee' || s === 'water'
    }

    /**
     * The limits that only depend on the place of the cart, not on its
     * heading: the ground is not steeper than 30%, it is not too deep under
     * water, and no closed ground (a green, a tee, a pond) or tee box is
     * within CLEAR_RADIUS of the centre. Because the heading does not
     * count, a turn can never wedge the cart against these limits.
     */
    function openPlace(x: number, z: number, h: number): boolean {
        // The slope of the ground over the length of the cart.
        const r = GRADE_REACH
        const hx1 = ground.walkHeight(x + r, z)
        const hx0 = ground.walkHeight(x - r, z)
        const hz1 = ground.walkHeight(x, z + r)
        const hz0 = ground.walkHeight(x, z - r)
        if (hx1 === null || hx0 === null || hz1 === null || hz0 === null) {
            return false
        }
        const gx = (hx1 - hx0) / (2 * r)
        const gz = (hz1 - hz0) / (2 * r)
        if (gx * gx + gz * gz > MAX_GRADE_2) {
            return false
        }
        if (inAnyTee(tees, x, z)) {
            return false
        }
        if (h - ground.height(x, z) > DECK_LIFT) {
            // On a deck: the ground type below does not matter.
            return true
        }
        if (
            h < -WET_DEPTH ||
            hx1 < -WET_DEPTH ||
            hx0 < -WET_DEPTH ||
            hz1 < -WET_DEPTH ||
            hz0 < -WET_DEPTH
        ) {
            return false
        }
        if (closedCell(x, z)) {
            return false
        }
        for (let i = 0; i < CLEAR_RING.length; i += 2) {
            if (closedCell(x + CLEAR_RING[i], z + CLEAR_RING[i + 1])) {
                return false
            }
        }
        return true
    }

    /** Walk height at a point for a wheel, or NaN where there is no ground
     *  for it. */
    function wheelHeight(x: number, z: number): number {
        const h = ground.walkHeight(x, z)
        return h === null ? NaN : h
    }

    /** Fill the wheel heights for a pose. False where the cart cannot
     *  stand. Not strict: only the hard limits (ground under the wheels,
     *  obstacles and other carts). */
    function sample(
        x: number,
        z: number,
        heading: number,
        strict: boolean
    ): boolean {
        const fx = Math.cos(heading)
        const fz = Math.sin(heading)
        // The right of the heading.
        const rx = -fz
        const rz = fx
        const centre = wheelHeight(x, z)
        if (centre !== centre) {
            return false
        }
        hFL = wheelHeight(
            x + fx * halfL - rx * halfT,
            z + fz * halfL - rz * halfT
        )
        hFR = wheelHeight(
            x + fx * halfL + rx * halfT,
            z + fz * halfL + rz * halfT
        )
        hRL = wheelHeight(
            x - fx * halfL - rx * halfT,
            z - fz * halfL - rz * halfT
        )
        hRR = wheelHeight(
            x - fx * halfL + rx * halfT,
            z - fz * halfL + rz * halfT
        )
        if (hFL !== hFL || hFR !== hFR || hRL !== hRL || hRR !== hRR) {
            return false
        }
        if (strict) {
            // The nose and the tail must be over ground too.
            const half = CART_LENGTH / 2
            if (
                ground.walkHeight(x + fx * half, z + fz * half) === null ||
                ground.walkHeight(x - fx * half, z - fz * half) === null
            ) {
                return false
            }
            if (!openPlace(x, z, centre)) {
                return false
            }
        }
        // Buildings and trunks: three circles along the body.
        if (
            obstacles.hits(x, z, BODY_RADIUS) ||
            obstacles.hits(
                x + fx * BODY_SPACING,
                z + fz * BODY_SPACING,
                BODY_RADIUS
            ) ||
            obstacles.hits(
                x - fx * BODY_SPACING,
                z - fz * BODY_SPACING,
                BODY_RADIUS
            )
        ) {
            return false
        }
        const carts = world.carts
        for (let i = 0; i < carts.length; i++) {
            const o = carts[i]
            if (o === cart) {
                continue
            }
            const dx = o.pose.x - x
            const dz = o.pose.z - z
            if (dx * dx + dz * dz < CART_GAP * CART_GAP) {
                return false
            }
        }
        return true
    }

    /** Take the ground values from the wheel heights of the last sample. */
    function readGround(): void {
        groundY = (hFL + hFR + hRL + hRR) * 0.25
        groundPitch = Math.atan2((hFL + hFR - hRL - hRR) * 0.5, CART_WHEELBASE)
        groundRoll = Math.atan2((hFL + hRL - hFR - hRR) * 0.5, CART_TRACK)
    }

    function readSurface(): void {
        const h = ground.walkHeight(pose.x, pose.z)
        if (h !== null && h - ground.height(pose.x, pose.z) > DECK_LIFT) {
            surface = 'deck'
        } else {
            surface = ground.surface(pose.x, pose.z)
        }
    }

    /** Bring the ground values up to date for the current pose. */
    function settle(): void {
        if (sample(pose.x, pose.z, pose.heading, false)) {
            readGround()
        } else {
            const h = ground.walkHeight(pose.x, pose.z)
            groundY = h ?? ground.height(pose.x, pose.z)
            groundPitch = 0
            groundRoll = 0
        }
        readSurface()
    }

    function place(x: number, z: number, heading: number): void {
        pose.x = x
        pose.z = z
        pose.heading = wrapAngle(heading)
        v = 0
        groundSpeed = 0
        slideSide = 0
        blocked = false
        good = sample(x, z, pose.heading, true)
        settle()
        pose.y = groundY
        pose.pitch = groundPitch
        pose.roll = groundRoll
        pose.steer = 0
        yV = 0
        pitchV = 0
        rollV = 0
    }

    /** The test for a move: the full test from a good pose. From a bad pose
     *  (a cart that was put on a closed spot) only the hard limits count,
     *  so the cart can drive out. */
    function canMove(x: number, z: number, heading: number): boolean {
        if (sample(x, z, heading, true)) {
            good = true
            return true
        }
        return !good && sample(x, z, heading, false)
    }

    /**
     * The direct move by `ds` along the heading was blocked: slide. The nose
     * (the tail in reverse) moves along the edge, as on a real car that
     * touches a wall at an angle: the cart turns about its trailing axle,
     * and that axle moves on by the part of the step that is along the
     * edge. Each try is a larger angle to the edge; the last one is a turn
     * with no move. Returns the part of the speed that is left, 0..1.
     */
    function slide(ds: number, steer: number, d: number): number {
        const dir = ds < 0 ? -1 : 1
        const h = pose.heading
        // The trailing axle: the rear one, or the front one in reverse.
        const tx = pose.x - dir * halfL * Math.cos(h)
        const tz = pose.z - dir * halfL * Math.sin(h)
        // A slide keeps its side: a cart in a corner does not flip from
        // side to side. Without a side, the side of the steering is first.
        const first = slideSide !== 0 ? slideSide : steer < 0 ? -1 : 1
        const sides = slideSide !== 0 ? 1 : 2
        const reach = Math.abs(ds) / SLIDE_ARM
        for (let i = 0; i < SLIDE_PARTS.length; i++) {
            const part = SLIDE_PARTS[i]
            const k = Math.sqrt(1 - part * part)
            for (let j = 0; j < sides; j++) {
                const side = j === 0 ? first : -first
                // In reverse the tail goes to the side, so the heading
                // turns the other way.
                const turn = part * reach
                const h2 = h + side * dir * turn
                const c = Math.cos(h2)
                const sn = Math.sin(h2)
                // The corner on the outside of the turn moves forward by
                // the turn: the cart gives way by that much.
                const go = ds * k - dir * SLIDE_GIVE * turn + dir * halfL
                const nx = tx + go * c
                const nz = tz + go * sn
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
        // No way on this side. After a moment the other side can try.
        slideTimer -= d
        if (slideTimer <= 0) {
            slideSide = 0
        }
        return 0
    }

    function bump(strength: number): void {
        if (bumpTimer > 0) {
            return
        }
        bumpTimer = BUMP_COOLDOWN
        bumpStrength = clamp(strength, 0, 1)
        bumps++
        sound.bumps = bumps
        sound.bumpStrength = bumpStrength
    }

    /** The readouts for the HUD and the sound. */
    function report(): void {
        hud.speedKmh = groundSpeed * 3.6
        sound.drive = groundSpeed / CART_TOP_SPEED
        sound.rush = tyreGrit(surface)
    }

    function substep(d: number, intent: DriveIntent): void {
        const top = cartTopSpeed(surface)
        const thr = clamp(intent.throttle, -1, 1)
        const before = v

        // --- Speed -----------------------------------------------------
        // The slope pulls the cart: uphill (nose up) slows a forward move.
        const pull = -SLOPE_PULL * Math.sin(groundPitch)
        if (intent.brake) {
            v = approach(v, 0, HANDBRAKE * d)
        } else if (thr > 0.02) {
            if (v < -0.05) {
                v = Math.min(0, v + BRAKE * thr * d)
            } else {
                const target = top * thr
                if (v < target) {
                    const a =
                        ACCEL *
                        (0.4 + 0.6 * thr) *
                        (1 - ACCEL_FADE * clamp(v / top, 0, 1))
                    v = Math.min(target, v + Math.max(0.3, a + pull) * d)
                } else {
                    v = Math.max(target, v - (COAST + COAST_DRAG * v) * d)
                }
            }
        } else if (thr < -0.02) {
            if (v > 0.05) {
                v = Math.max(0, v + BRAKE * thr * d)
            } else {
                const target = CART_REVERSE_SPEED * thr
                if (v > target) {
                    v = Math.max(
                        target,
                        v - Math.max(0.3, REVERSE_ACCEL * -thr - pull) * d
                    )
                } else {
                    v = Math.min(target, v + COAST * d)
                }
            }
        } else {
            // Coasting. The cart holds on a slope when it is slow.
            v += pull * d
            v = approach(v, 0, (COAST + COAST_DRAG * Math.abs(v)) * d)
            if (Math.abs(v) < HOLD_SPEED) {
                v = 0
            }
        }
        if (v > top) {
            v = Math.max(top, v - OVER_DECEL * d)
        } else if (v < -CART_REVERSE_SPEED) {
            v = Math.min(-CART_REVERSE_SPEED, v + OVER_DECEL * d)
        }

        // --- Steering ----------------------------------------------------
        const most = Math.min(
            CART_MAX_STEER,
            Math.atan((SIDE_ACCEL * CART_WHEELBASE) / Math.max(0.01, v * v))
        )
        const want = clamp(intent.steer, -1, 1) * most
        pose.steer = clamp(
            approach(
                pose.steer,
                want,
                ((STEER_RATE * most) / CART_MAX_STEER) * d
            ),
            -most,
            most
        )

        // --- Move ----------------------------------------------------------
        const oldPitch = groundPitch
        const oldRoll = groundRoll
        blocked = false
        groundSpeed = 0
        if (v !== 0) {
            const ds = v * d
            const h1 = pose.heading
            const h2 = h1 + (ds * Math.tan(pose.steer)) / CART_WHEELBASE
            const hm = (h1 + h2) * 0.5
            // The rear axle moves along the heading; the centre follows.
            const dx = Math.cos(hm) * ds + (Math.cos(h2) - Math.cos(h1)) * halfL
            const dz = Math.sin(hm) * ds + (Math.sin(h2) - Math.sin(h1)) * halfL
            const ox = pose.x
            const oz = pose.z
            if (canMove(ox + dx, oz + dz, h2)) {
                pose.x += dx
                pose.z += dz
                pose.heading = wrapAngle(h2)
                if (slideSide !== 0) {
                    slideTimer -= d
                    if (slideTimer <= 0) {
                        slideSide = 0
                    }
                }
            } else {
                const left = slide(ds, pose.steer, d)
                blocked = true
                // A soft stop: the speed into the edge goes in a moment,
                // down to a creep that still turns the cart along the edge.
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
                if (left < 0.5 && speed > 2.5) {
                    bump(speed / CART_TOP_SPEED)
                }
            }
            const moved = Math.hypot(pose.x - ox, pose.z - oz)
            groundSpeed = moved / d
            pose.spin =
                (pose.spin + (v < 0 ? -moved : moved) / CART_WHEEL_RADIUS) %
                (Math.PI * 2)
            if (moved > 0) {
                settle()
            }
        }

        // --- Body ------------------------------------------------------------
        const accel = clamp((v - before) / d, -9, 9)
        const side = (v * v * Math.tan(pose.steer)) / CART_WHEELBASE
        const wantPitch = groundPitch + SQUAT * accel
        const wantRoll = groundRoll - LEAN * clamp(side, -8, 8)
        const k = BODY_OMEGA * BODY_OMEGA
        const c = 2 * BODY_ZETA * BODY_OMEGA
        yV += (k * (groundY - pose.y) - c * yV) * d
        pose.y += yV * d
        pitchV += (k * (wantPitch - pose.pitch) - c * pitchV) * d
        pose.pitch += pitchV * d
        rollV += (k * (wantRoll - pose.roll) - c * rollV) * d
        pose.roll += rollV * d
        // The body stays near the ground, whatever the springs do.
        if (pose.y > groundY + 0.2) {
            pose.y = groundY + 0.2
            yV = Math.min(0, yV)
        } else if (pose.y < groundY - 0.2) {
            pose.y = groundY - 0.2
            yV = Math.max(0, yV)
        }

        // A quick change of the ground under the wheels is a bump.
        bumpTimer -= d
        const rate =
            (Math.abs(groundPitch - oldPitch) +
                Math.abs(groundRoll - oldRoll)) /
            d
        if (rate > BUMP_RATE && Math.abs(v) > 1) {
            bump(0.25 + rate / 3)
        }
    }

    const cart: Cart = {
        kind: 'cart',
        pose,
        hud,
        sound,
        enterRange: CART_ENTER_RANGE,
        leaveRange: CART_LEAVE_RANGE,
        resets: 0,
        exitHint: '',
        exitState(): ExitState {
            return Math.abs(v) <= CART_EXIT_SPEED ? 'ready' : 'moving'
        },
        exitSpot(walk) {
            return exitSpot(cart, walk, ground)
        },
        reset() {
            place(start.x, start.z, start.heading)
            report()
        },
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
        get bumps() {
            return bumps
        },
        get bumpStrength() {
            return bumpStrength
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
            slideSide = 0
            report()
        },
    }
    place(start.x, start.z, start.heading)
    report()
    return cart
}

/** The heading of a prop rotation: the front of a prop faces (sin r, cos r)
 *  in (x, z). */
export function propHeading(rotation: number): number {
    return Math.PI / 2 - rotation
}

/**
 * The carts of the island: one for each 'cart' spot of `island.vehicles`,
 * and one for each 'cart' prop that has no spot (an island with no vehicle
 * list). A cart of a spot takes the colour of the prop at that place. They
 * go into `world.carts`.
 */
export function createCarts(
    island: Pick<IslandData, 'props'> & Partial<Pick<IslandData, 'vehicles'>>,
    world: CartWorld
): Cart[] {
    const props = island.props.filter((p) => p.kind === 'cart')
    const used = new Set<number>()
    let n = 0
    for (const spot of island.vehicles ?? []) {
        if (spot.kind !== 'cart') {
            continue
        }
        const i = props.findIndex(
            (p, k) =>
                !used.has(k) &&
                Math.hypot(p.x - spot.position.x, p.z - spot.position.z) < 1
        )
        if (i >= 0) {
            used.add(i)
        }
        world.carts.push(
            createCart(world, {
                x: spot.position.x,
                z: spot.position.z,
                heading: spot.heading,
                variant: i >= 0 ? props[i].variant : (n * 0.618) % 1,
            })
        )
        n++
    }
    props.forEach((p, k) => {
        if (!used.has(k)) {
            world.carts.push(
                createCart(world, {
                    x: p.x,
                    z: p.z,
                    heading: propHeading(p.rotation),
                    variant: p.variant,
                })
            )
        }
    })
    return world.carts
}

export function createCartWorld(
    island: Pick<IslandData, 'holes'>,
    ground: CartWorld['ground'],
    obstacles: Obstacles
): CartWorld {
    return {
        ground,
        obstacles,
        tees: island.holes.map((h) => h.teeBox),
        carts: [],
    }
}

// --- Carts and the walker --------------------------------------------------

/**
 * The obstacles for the walker: the static ones and the carts (two circles
 * for each cart), so the walker does not go through a cart. The queries do
 * not allocate.
 */
export function withCarts(base: Obstacles, carts: readonly Cart[]): Obstacles {
    const r = BODY_RADIUS
    function pushCircle(
        cx: number,
        cz: number,
        radius: number,
        out: MutablePoint
    ): boolean {
        const dx = out.x - cx
        const dz = out.z - cz
        const min = r + radius
        const d2 = dx * dx + dz * dz
        if (d2 >= min * min) {
            return false
        }
        const d = Math.sqrt(d2)
        if (d < 1e-6) {
            out.x = cx + min
            return true
        }
        out.x = cx + (dx * min) / d
        out.z = cz + (dz * min) / d
        return true
    }
    const probe: MutablePoint = { x: 0, z: 0 }
    function pushCarts(radius: number, out: MutablePoint): boolean {
        let moved = false
        for (let i = 0; i < carts.length; i++) {
            const p = carts[i].pose
            const dx = out.x - p.x
            const dz = out.z - p.z
            if (dx * dx + dz * dz > 9) {
                continue
            }
            const fx = Math.cos(p.heading) * BODY_SPACING
            const fz = Math.sin(p.heading) * BODY_SPACING
            if (pushCircle(p.x + fx, p.z + fz, radius, out)) {
                moved = true
            }
            if (pushCircle(p.x - fx, p.z - fz, radius, out)) {
                moved = true
            }
        }
        return moved
    }
    return {
        circleCount: base.circleCount,
        boxCount: base.boxCount,
        pushOut(x, z, radius, out) {
            base.pushOut(x, z, radius, out)
            pushCarts(radius, out)
        },
        hits(x, z, radius) {
            if (base.hits(x, z, radius)) {
                return true
            }
            probe.x = x
            probe.z = z
            return pushCarts(radius, probe)
        },
    }
}

/** Index of the nearest cart within `range` of (x, z), or -1. */
export function nearestCart(
    carts: readonly Cart[],
    x: number,
    z: number,
    range: number
): number {
    let best = -1
    let bestD = range * range
    for (let i = 0; i < carts.length; i++) {
        const dx = carts[i].pose.x - x
        const dz = carts[i].pose.z - z
        const d = dx * dx + dz * dz
        if (d <= bestD) {
            bestD = d
            best = i
        }
    }
    return best
}

/** The driver sits this far to the left of the centre line, and this far
 *  behind the centre, in m. */
export const SEAT_LEFT = 0.28
export const SEAT_BACK = 0.24
/** The driver stands this far from the centre line after the exit, in m. */
const EXIT_SIDE = 1.35
/** The spot can be this much higher or lower than the cart, in m. */
const EXIT_STEP = 0.9

/**
 * Where the driver stands after the exit: beside the driver seat (the left
 * side), else the other side, else behind or in front of the cart, else
 * the nearest free spot. The spot is walkable, dry, free of obstacles and
 * carts, and about as high as the cart. `world` is the walk world with the
 * carts as obstacles.
 */
export function exitSpot(
    cart: Cart,
    world: WalkWorld,
    ground: Pick<IslandGround, 'surface' | 'height'>
): { x: number; z: number } {
    const p = cart.pose
    const fx = Math.cos(p.heading)
    const fz = Math.sin(p.heading)
    // The left of the heading.
    const lx = fz
    const lz = -fx
    const ok = (x: number, z: number, dry: boolean): boolean => {
        const h = world.ground.walkHeight(x, z)
        if (h === null || Math.abs(h - p.y) > EXIT_STEP) {
            return false
        }
        if (world.obstacles.hits(x, z, WALKER_RADIUS)) {
            return false
        }
        if (!dry) {
            return true
        }
        if (h - ground.height(x, z) > DECK_LIFT) {
            return true
        }
        const s = ground.surface(x, z)
        return h >= 0 && s !== 'water' && s !== 'sea'
    }
    const tries: [along: number, left: number][] = [
        [-SEAT_BACK, EXIT_SIDE],
        [-SEAT_BACK, -EXIT_SIDE],
        [-SEAT_BACK, EXIT_SIDE + 0.6],
        [-SEAT_BACK, -EXIT_SIDE - 0.6],
        [-CART_LENGTH / 2 - 0.9, 0],
        [CART_LENGTH / 2 + 0.9, 0],
    ]
    for (const dry of [true, false]) {
        for (const [along, left] of tries) {
            const x = p.x + fx * along + lx * left
            const z = p.z + fz * along + lz * left
            if (ok(x, z, dry)) {
                return { x, z }
            }
        }
        // Rings around the cart.
        for (let r = 2; r <= 12; r += 1) {
            const n = Math.max(10, Math.round(r * 4))
            for (let i = 0; i < n; i++) {
                const a = p.heading - Math.PI / 2 + (i / n) * Math.PI * 2
                const x = p.x + Math.cos(a) * r
                const z = p.z + Math.sin(a) * r
                if (ok(x, z, dry)) {
                    return { x, z }
                }
            }
        }
    }
    const s = findStandingSpot(
        world,
        p.x + lx * EXIT_SIDE,
        p.z + lz * EXIT_SIDE
    )
    return s ? { x: s.x, z: s.z } : { x: p.x, z: p.z }
}

/** Ring radii of the search for a parking spot, in m. */
const PARK_RINGS = [2.4, 3.2, 4.2, 5.5, 7, 9, 12, 16, 22, 30]

/**
 * Park the cart beside (x, z): the nearest good pose at least 2.4 m away,
 * on the right of `heading` first, with the front along `heading` if it
 * fits. False (and the cart stays) when there is no spot within 30 m.
 */
export function parkNear(
    cart: Cart,
    x: number,
    z: number,
    heading: number
): boolean {
    const turns = [0, Math.PI / 2, -Math.PI / 2, Math.PI, 0.6, -0.6]
    for (let k = 0; k < PARK_RINGS.length; k++) {
        const r = PARK_RINGS[k]
        const n = Math.max(8, Math.round(r * 2.5))
        for (let i = 0; i < n; i++) {
            // Start on the right, then go around to both sides in turn.
            const step = Math.ceil(i / 2) * (i % 2 === 0 ? 1 : -1)
            const a = heading + Math.PI / 2 + (step / n) * Math.PI * 2
            const px = x + Math.cos(a) * r
            const pz = z + Math.sin(a) * r
            for (let t = 0; t < turns.length; t++) {
                const h = heading + turns[t]
                if (cart.fits(px, pz, h)) {
                    cart.place(px, pz, h)
                    return true
                }
            }
        }
    }
    return false
}

// --- The view from the cart --------------------------------------------------

/** Eye height of the driver above the ground, in m. */
export const SEAT_EYE = 1.45
/** The seated view looks down a little, in rad. */
const SEAT_PITCH = -0.1
/** The chase view: distance behind and height above the cart, in m. */
const CHASE_BACK = 5.4
const CHASE_UP = 2.5
/** The chase view looks at this height over the cart, in m. */
const CHASE_AIM_UP = 1.2
/** Time constant of the chase heading, in s. */
const CHASE_TAU = 0.24
/** The look offset: limits, the wait and the time constant of the return. */
const LOOK_YAW = 2.5
const LOOK_UP = 0.55
const LOOK_DOWN = 0.5
const LOOK_WAIT = 1.1
const LOOK_TAU = 0.55
/** Time of the blend between the two views, in s. */
const VIEW_BLEND = 0.45

export interface CartView {
    /** The eye. The same object every frame. */
    readonly eye: Vec3
    /** View heading atan2(dz, dx) and pitch, in rad. */
    readonly yaw: number
    readonly pitch: number
    /** The horizon stays level: always 0. */
    readonly roll: number
    /** True for the chase view, false for the seated view. */
    chase: boolean
    /** Go to the view of this cart at once (when the driver gets in). */
    snap(cart: Cart): void
    /** Follow the cart by one frame. `yaw` and `pitch` are the look change
     *  of the frame. Does not allocate. */
    update(dt: number, cart: Cart, yaw: number, pitch: number): void
}

export function createCartView(
    ground: Pick<IslandGround, 'walkHeight' | 'height'>
): CartView {
    const eye: Vec3 = { x: 0, y: 0, z: 0 }
    let yaw = 0
    let pitch = 0
    let chase = false
    /** 0 = seated, 1 = chase. */
    let blend = 0
    let lookYaw = 0
    let lookPitch = 0
    let lookIdle = 0
    let chaseYaw = 0
    let chaseY = 0

    function floor(x: number, z: number): number {
        return Math.max(0, ground.walkHeight(x, z) ?? ground.height(x, z))
    }

    function update(dt: number, cart: Cart, dYaw: number, dPitch: number) {
        const p = cart.pose
        const d = Math.min(Math.max(dt, 0), 0.1)
        // The look offset: it holds for a moment, then goes back.
        if (dYaw !== 0 || dPitch !== 0) {
            lookIdle = 0
            lookYaw = clamp(lookYaw + dYaw, -LOOK_YAW, LOOK_YAW)
            lookPitch = clamp(lookPitch + dPitch, -LOOK_DOWN, LOOK_UP)
        } else {
            lookIdle += d
            if (lookIdle > LOOK_WAIT) {
                const k = Math.exp(-d / LOOK_TAU)
                lookYaw *= k
                lookPitch *= k
            }
        }
        blend = approach(blend, chase ? 1 : 0, d / VIEW_BLEND)
        const e = blend * blend * (3 - 2 * blend)

        const fx = Math.cos(p.heading)
        const fz = Math.sin(p.heading)
        // Seated: at the head of the driver, on the left of the cart.
        const sx = p.x - fx * SEAT_BACK + fz * SEAT_LEFT
        const sz = p.z - fz * SEAT_BACK - fx * SEAT_LEFT
        const sy =
            p.y +
            SEAT_EYE -
            SEAT_BACK * Math.sin(p.pitch) +
            SEAT_LEFT * Math.sin(p.roll)
        const seatYaw = p.heading + lookYaw
        const seatPitch = SEAT_PITCH + p.pitch * 0.6 + lookPitch

        // Chase: behind the cart; the heading follows with a small delay.
        chaseYaw +=
            wrapAngle(p.heading - chaseYaw) * (1 - Math.exp(-d / CHASE_TAU))
        const cy = chaseYaw + lookYaw
        const cx = p.x - Math.cos(cy) * CHASE_BACK
        const cz = p.z - Math.sin(cy) * CHASE_BACK
        const wantY = Math.max(p.y + CHASE_UP, floor(cx, cz) + 1)
        chaseY += (wantY - chaseY) * (1 - Math.exp(-d / 0.18))
        const ax = p.x + fx * 0.8 - cx
        const az = p.z + fz * 0.8 - cz
        const ay = p.y + CHASE_AIM_UP - chaseY
        const aimYaw = Math.atan2(az, ax)
        const aimPitch = Math.atan2(ay, Math.hypot(ax, az)) + lookPitch * 0.6

        eye.x = sx + (cx - sx) * e
        eye.y = sy + (chaseY - sy) * e
        eye.z = sz + (cz - sz) * e
        yaw = wrapAngle(seatYaw + wrapAngle(aimYaw - seatYaw) * e)
        pitch = seatPitch + (aimPitch - seatPitch) * e
    }

    return {
        eye,
        get yaw() {
            return yaw
        },
        get pitch() {
            return pitch
        },
        roll: 0,
        get chase() {
            return chase
        },
        set chase(v: boolean) {
            chase = v
        },
        snap(cart) {
            blend = chase ? 1 : 0
            lookYaw = 0
            lookPitch = 0
            lookIdle = 0
            chaseYaw = cart.pose.heading
            chaseY = cart.pose.y + CHASE_UP
            update(0, cart, 0, 0)
        },
        update,
    }
}
