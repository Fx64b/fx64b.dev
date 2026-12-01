// How a person of the island moves: a body with a heading that turns
// smoothly, a walk test against the ground and the obstacles, and a cheap
// grid to keep people apart. Nothing here allocates per step.
import type { IslandGround } from '../../island'
import type { MutablePoint, Obstacles } from '../walk'
import {
    FURNITURE,
    type FurnitureId,
    GESTURE,
    type GestureId,
    type LifeActor,
    type Look,
    POSE,
    PROP,
    type Person,
    type PoseId,
    type PropId,
    type Role,
    wrapAngle,
} from './types'

export interface MoveWorld {
    ground: Pick<IslandGround, 'walkHeight'>
    /** Buildings and tree trunks, or null (then only the ground counts). */
    obstacles: Pick<Obstacles, 'pushOut'> | null
}

/** Radius of a person for obstacles, in m. */
export const PERSON_RADIUS = 0.3
/** How fast a person turns, in rad/s. */
const TURN_RATE = 3.6
/** Step length as a part of the body height (for the stride phase). */
const STEP_SHARE = 0.44
/** People keep this far apart, in m. */
const KEEP_APART = 1.3
/** People keep this far from the player, in m. */
const KEEP_FROM_PLAYER = 1.9
/** A vehicle is a danger this many seconds ahead of it. */
const VEHICLE_LOOK_AHEAD = 2.4
/** Side room that people give a vehicle, in m. */
const VEHICLE_SIDE = 2.3

/** One person in the simulation. */
export class SimPerson implements Person {
    title = ''
    x = 0
    y = 0
    z = 0
    heading = 0
    speed = 0
    pose: PoseId = POSE.stand
    poseTime = 0
    stride = 0
    seat = 0
    furniture: FurnitureId = FURNITURE.none
    gesture: GestureId = GESTURE.none
    gestureTime = 0
    prop: PropId = PROP.none
    looking = false
    lookX = 0
    lookZ = 0
    shown = true
    /** Time that the last moves were blocked, in s. */
    stuck = 0
    /** Seconds left of a talk with the player (0: no talk). */
    talk = 0
    /** Seconds until the person may wave again. */
    waveWait: number
    /** A text tag for the talk lines: what the person does now. */
    doing = 'walk'
    /** True for a jogger: a longer stride. */
    jog = false

    constructor(
        readonly index: number,
        readonly role: Role,
        readonly look: Look,
        readonly quirk: number
    ) {
        this.waveWait = 5 + quirk * 40
    }

    setPose(pose: PoseId): void {
        if (this.pose !== pose) {
            this.pose = pose
            this.poseTime = 0
        }
    }

    /** Put the person there at once. */
    place(x: number, y: number, z: number, heading: number): void {
        this.x = x
        this.y = y
        this.z = z
        this.heading = heading
        this.speed = 0
        this.stuck = 0
    }

    /** Turn toward a heading, at most as fast as a person turns. */
    turnTo(heading: number, dt: number): void {
        const d = wrapAngle(heading - this.heading)
        const max = TURN_RATE * dt
        this.heading = wrapAngle(
            this.heading + (d > max ? max : d < -max ? -max : d)
        )
    }
}

const moved: MutablePoint = { x: 0, z: 0 }

/** Try to stand at (x, z). On success the person is there. */
function tryStep(
    world: MoveWorld,
    p: SimPerson,
    x: number,
    z: number,
    step: number,
    dt: number
): boolean {
    moved.x = x
    moved.z = z
    if (world.obstacles) {
        world.obstacles.pushOut(x, z, PERSON_RADIUS, moved)
    }
    const h = world.ground.walkHeight(moved.x, moved.z)
    if (h === null || h - p.y > 0.5 + 1.1 * step) {
        return false
    }
    p.x = moved.x
    p.z = moved.z
    // The height follows the ground quickly, without a jump at a step.
    const k = dt * 14
    p.y += (h - p.y) * (k > 1 ? 1 : k)
    return true
}

/**
 * Walk toward (tx, tz) for one step. (pushX, pushZ) is the push away from
 * other people and vehicles (see Crowd.push). Returns the distance left.
 * The pose is not changed.
 */
export function walkToward(
    world: MoveWorld,
    p: SimPerson,
    tx: number,
    tz: number,
    speed: number,
    dt: number,
    pushX = 0,
    pushZ = 0
): number {
    const dx = tx - p.x
    const dz = tz - p.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.02 || !(dt > 0)) {
        p.speed = 0
        return dist
    }
    const ux = dx / dist
    const uz = dz / dist
    // Near the target the push matters less: the person arrives.
    const pushShare = dist < 1.5 ? dist / 1.5 : 1
    const wx = ux + pushX * pushShare
    const wz = uz + pushZ * pushShare
    const want = Math.atan2(wz, wx)
    const off = Math.abs(wrapAngle(want - p.heading))
    p.turnTo(want, dt)
    // A person who must turn far slows down first.
    const facing = off > 1.7 ? 0.12 : off > 0.6 ? 0.55 : 1
    let step = speed * facing * dt
    if (step > dist) {
        step = dist
    }
    const hx = Math.cos(p.heading)
    const hz = Math.sin(p.heading)
    let ok = tryStep(world, p, p.x + hx * step, p.z + hz * step, step, dt)
    if (!ok) {
        // Straight at the target, then to each side of it.
        ok =
            tryStep(world, p, p.x + ux * step, p.z + uz * step, step, dt) ||
            tryStep(
                world,
                p,
                p.x + (ux * 0.7 - uz * 0.7) * step,
                p.z + (uz * 0.7 + ux * 0.7) * step,
                step,
                dt
            ) ||
            tryStep(
                world,
                p,
                p.x + (ux * 0.7 + uz * 0.7) * step,
                p.z + (uz * 0.7 - ux * 0.7) * step,
                step,
                dt
            )
    }
    if (!ok) {
        p.speed = 0
        p.stuck += dt
        return dist
    }
    if (step > speed * dt * 0.3) {
        p.stuck = 0
    } else {
        p.stuck += dt * 0.5
    }
    p.speed = step / dt
    p.stride +=
        (step * Math.PI) /
        (STEP_SHARE * 1.72 * p.look.height * (p.jog ? 1.5 : 1))
    return Math.hypot(tx - p.x, tz - p.z)
}

/** The people in a hashed grid, to find neighbours fast. */
export interface Crowd {
    /** Sort the people into the grid. Call once per update. */
    rebuild(people: readonly SimPerson[]): void
    /**
     * The push on a person away from the people, the player and the
     * vehicles near it, into `out` (length 0 to about 2). Returns true
     * when a vehicle comes at the person.
     */
    push(
        p: SimPerson,
        player: LifeActor | null,
        vehicles: readonly LifeActor[],
        out: MutablePoint
    ): boolean
    /** Number of other people within `radius` of the person. */
    count(p: SimPerson, radius: number): number
}

const CELL = 3
const HASH = 1024

export function createCrowd(capacity: number): Crowd {
    const head = new Int32Array(HASH)
    const next = new Int32Array(capacity)
    let list: readonly SimPerson[] = []
    const hash = (cx: number, cz: number): number =>
        ((cx * 73856093) ^ (cz * 19349663)) & (HASH - 1)

    return {
        rebuild(people) {
            list = people
            head.fill(-1)
            const n = Math.min(people.length, capacity)
            for (let i = 0; i < n; i++) {
                const p = people[i]
                const k = hash(Math.floor(p.x / CELL), Math.floor(p.z / CELL))
                next[i] = head[k]
                head[k] = i
            }
        },
        push(p, player, vehicles, out) {
            let px = 0
            let pz = 0
            const cx = Math.floor(p.x / CELL)
            const cz = Math.floor(p.z / CELL)
            const hx = Math.cos(p.heading)
            const hz = Math.sin(p.heading)
            for (let dx = -1; dx <= 1; dx++) {
                for (let dz = -1; dz <= 1; dz++) {
                    for (
                        let i = head[hash(cx + dx, cz + dz)];
                        i >= 0;
                        i = next[i]
                    ) {
                        const o = list[i]
                        if (o === p) {
                            continue
                        }
                        const rx = p.x - o.x
                        const rz = p.z - o.z
                        const d2 = rx * rx + rz * rz
                        if (d2 >= KEEP_APART * KEEP_APART || d2 < 1e-6) {
                            continue
                        }
                        // Only people in front matter to a walker.
                        if (-(rx * hx + rz * hz) < -0.2) {
                            continue
                        }
                        const d = Math.sqrt(d2)
                        const f = (1 - d / KEEP_APART) * 1.2
                        // Away from the other, and a little to the right:
                        // two people who meet pass on the same side.
                        px += (rx / d) * f - hz * f * 0.6
                        pz += (rz / d) * f + hx * f * 0.6
                    }
                }
            }
            if (player) {
                const rx = p.x - player.x
                const rz = p.z - player.z
                const reach = KEEP_FROM_PLAYER + player.radius
                const d2 = rx * rx + rz * rz
                if (d2 < reach * reach && d2 > 1e-6) {
                    const d = Math.sqrt(d2)
                    const f = (1 - d / reach) * 1.6
                    px += (rx / d) * f
                    pz += (rz / d) * f
                }
            }
            let danger = false
            for (let i = 0; i < vehicles.length; i++) {
                const v = vehicles[i]
                if (v.radius <= 0) {
                    continue
                }
                const rx = p.x - v.x
                const rz = p.z - v.z
                const sp = Math.hypot(v.vx, v.vz)
                if (sp < 0.4) {
                    // A parked vehicle: walk around it.
                    const reach = v.radius + 0.5
                    const d2 = rx * rx + rz * rz
                    if (d2 < reach * reach && d2 > 1e-6) {
                        const d = Math.sqrt(d2)
                        const f = (1 - d / reach) * 2
                        px += (rx / d) * f
                        pz += (rz / d) * f
                    }
                    continue
                }
                const ux = v.vx / sp
                const uz = v.vz / sp
                const along = rx * ux + rz * uz
                const side = -rx * uz + rz * ux
                const reach = v.radius + VEHICLE_SIDE
                if (
                    along < -v.radius ||
                    along > sp * VEHICLE_LOOK_AHEAD + v.radius + 2 ||
                    Math.abs(side) > reach
                ) {
                    continue
                }
                danger = true
                // Step out of the way, to the side the person is on.
                const s = side >= 0 ? 1 : -1
                const f = 2.2 * (1 - Math.abs(side) / reach) + 0.4
                px += -uz * s * f
                pz += ux * s * f
            }
            const len = Math.hypot(px, pz)
            const cap = danger ? 3 : 1.6
            if (len > cap) {
                px *= cap / len
                pz *= cap / len
            }
            out.x = px
            out.z = pz
            return danger
        },
        count(p, radius) {
            let n = 0
            const reach = Math.ceil(radius / CELL)
            const cx = Math.floor(p.x / CELL)
            const cz = Math.floor(p.z / CELL)
            for (let dx = -reach; dx <= reach; dx++) {
                for (let dz = -reach; dz <= reach; dz++) {
                    for (
                        let i = head[hash(cx + dx, cz + dz)];
                        i >= 0;
                        i = next[i]
                    ) {
                        const o = list[i]
                        if (
                            o !== p &&
                            Math.hypot(o.x - p.x, o.z - p.z) < radius
                        ) {
                            n++
                        }
                    }
                }
            }
            return n
        },
    }
}
