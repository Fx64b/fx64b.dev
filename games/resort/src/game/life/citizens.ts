// The citizens of the island: guests, locals, staff and children. Each one
// picks a life spot, walks there along the network, stays for a while with
// the activity of the spot, then moves on. Some go in pairs; a few jog.
//
// The update is cheap: people far from the player move at a lower rate,
// only one person plans a route per update, and nothing allocates per step.
import type { LifeSpotKind } from '../../shared/island'
import type { MutablePoint } from '../walk'
import { makeLook } from './looks'
import { type Crowd, type MoveWorld, SimPerson, walkToward } from './mover'
import type { LifeNet, Spot } from './network'
import {
    FURNITURE,
    GESTURE,
    type LifeActor,
    POSE,
    PROP,
    type PoseId,
    type Role,
    WAVE_TIME,
    wrapAngle,
} from './types'

const STATE = { plan: 0, walk: 1, approach: 2, stay: 3, leave: 4 } as const
type StateId = (typeof STATE)[keyof typeof STATE]

export interface Citizen {
    readonly p: SimPerson
    state: StateId
    /** Network nodes of the walk, and the next one to reach. */
    readonly route: number[]
    routeAt: number
    /** The node where the person is, or was last. */
    node: number
    spot: Spot | null
    /** Place in a spot for more than one person. */
    slot: number
    /** Where the person stands or sits at the spot. */
    spotX: number
    spotZ: number
    spotHeading: number
    /** Seconds left at the spot, or to wait before the next plan. */
    timer: number
    /** Walk speed of this person, in m/s. */
    readonly pace: number
    /** Side offset from the middle of a path, in m. */
    side: number
    /** The other person of a pair (the one who picks the spots), or null. */
    leader: Citizen | null
    follower: Citizen | null
    /** Time since the last update of a far person, in s. */
    wait: number
    /** Seconds of stepping out of the way of a vehicle while at a spot. */
    dodge: number
    /** The pose at the spot (the person may step away for a moment). */
    stayPose: PoseId
}

/** How much each role likes each kind of spot. */
const LIKES: Record<Role, Partial<Record<LifeSpotKind, number>>> = {
    guest: {
        bench: 1,
        cafe: 1.6,
        beach: 2.2,
        swim: 1,
        fishing: 0.3,
        market: 1,
        shop: 1,
        viewpoint: 1,
        chat: 1,
    },
    local: {
        bench: 1,
        cafe: 1,
        beach: 0.3,
        swim: 0.2,
        fishing: 1.6,
        market: 1.5,
        shop: 0.8,
        viewpoint: 0.4,
        chat: 1.6,
    },
    staff: {
        bench: 0.3,
        cafe: 0.6,
        market: 1,
        shop: 1,
        chat: 1,
        viewpoint: 0.2,
    },
    child: {
        bench: 0.2,
        beach: 1.6,
        swim: 2,
        market: 0.5,
        viewpoint: 0.5,
        chat: 0.8,
    },
    golfer: {},
}

/** Shortest and longest stay at a spot, in s. */
const STAY: Record<LifeSpotKind, [number, number]> = {
    bench: [40, 110],
    cafe: [60, 150],
    beach: [80, 200],
    swim: [35, 70],
    fishing: [80, 180],
    market: [18, 40],
    shop: [14, 30],
    viewpoint: [20, 50],
    chat: [30, 80],
}

/** People like spots within about this distance, in m. */
const LOCAL_RANGE = 220
/** Spots within this distance make a place busy, in m. */
const BUSY_RANGE = 120

/** People further than this from the player move at a lower rate, in m. */
const FAR = 130
const FAR_EVERY = 5
/** A walker is at a node within this distance, in m. */
const NODE_REACH = 1.3
/** Radius of the ring of a chat spot, in m. */
const CHAT_RING = 0.8
/** A friendly person waves at a player within this distance, in m. */
const WAVE_RANGE = 7
/** A blocked walker makes a new plan after this time, in s. */
const STUCK_REPLAN = 4

const TITLES: Record<Role, string> = {
    guest: 'Resort guest',
    local: 'Islander',
    staff: 'Resort staff',
    child: 'Young guest',
    golfer: 'Golfer',
}

export interface CitizenOptions {
    count: number
    net: LifeNet
    world: MoveWorld
    crowd: Crowd
    rand: () => number
    /** The index of the first citizen in the list of all people. */
    firstIndex?: number
    /** True where people must not stay (the line of a golf hole). */
    closed?: (x: number, z: number) => boolean
    /** True where a thing stands (a bench, a table): nobody stands there. */
    blocked?: (x: number, z: number) => boolean
}

export interface Citizens {
    readonly list: readonly Citizen[]
    update(
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[]
    ): void
    /** The citizen of a person, or null (a golfer). */
    of(p: SimPerson): Citizen | null
}

const push: MutablePoint = { x: 0, z: 0 }

export function createCitizens(opts: CitizenOptions): Citizens {
    const { net, world, crowd, rand } = opts
    const first = opts.firstIndex ?? 0
    const list: Citizen[] = []
    // The spots that people use, by kind and as one list with weights.
    const byKind = new Map<LifeSpotKind, Spot[]>()
    const open: Spot[] = []
    for (const s of net.spots) {
        if (opts.closed?.(s.x, s.z)) {
            continue
        }
        open.push(s)
        const l = byKind.get(s.kind)
        if (l) {
            l.push(s)
        } else {
            byKind.set(s.kind, [s])
        }
    }
    /** A kind with many spots (benches) must not win each time. */
    const kindShare = open.map(
        (s) => 1 / Math.sqrt(byKind.get(s.kind)?.length ?? 1)
    )
    /** How many spots are near each spot: the busy places of the island. */
    const busy = open.map((s) => {
        let n = 0
        for (const o of open) {
            if (Math.hypot(o.x - s.x, o.z - s.z) < BUSY_RANGE) {
                n++
            }
        }
        return n
    })
    const weights = new Float64Array(open.length)
    const wayLength = new Float32Array(net.nodeCount)
    /** Bits of the used places of the spots for more than one person. */
    const slots = new Map<Spot, number>()
    let tick = 0
    let planned = false

    function roleFor(i: number): Role {
        const r = (i * 0.618034 + 0.31) % 1
        return r < 0.5
            ? 'guest'
            : r < 0.76
              ? 'local'
              : r < 0.88
                ? 'child'
                : 'staff'
    }

    for (let i = 0; i < opts.count; i++) {
        const role = roleFor(i)
        const p = new SimPerson(first + i, role, makeLook(role, rand), rand())
        p.title = TITLES[role]
        const jog = role !== 'child' && role !== 'staff' && rand() < 0.07
        p.jog = jog
        list.push({
            p,
            state: STATE.plan,
            route: [],
            routeAt: 0,
            node: -1,
            spot: null,
            slot: 0,
            spotX: 0,
            spotZ: 0,
            spotHeading: 0,
            timer: 0,
            pace: jog
                ? 2.5 + rand() * 0.6
                : role === 'child'
                  ? 1.15 + rand() * 0.35
                  : 1.1 + rand() * 0.4,
            // People keep to the right of a path, as on a road.
            side: 0.2 + rand() * 1.1,
            leader: null,
            follower: null,
            wait: 0,
            dodge: 0,
            stayPose: POSE.stand,
        })
    }
    // Pairs: about one person in three walks with another.
    for (let i = 0; i + 1 < list.length; i += 3) {
        const a = list[i]
        const b = list[i + 1]
        if (a.p.jog || b.p.jog || rand() < 0.25) {
            continue
        }
        b.leader = a
        a.follower = b
        a.side = 0.1 + rand() * 0.4
        b.side = a.side + 0.75
    }

    function freeSlot(s: Spot): number {
        const mask = slots.get(s) ?? 0
        for (let k = 0; k < s.capacity; k++) {
            if ((mask & (1 << k)) === 0) {
                return k
            }
        }
        return -1
    }

    function take(c: Citizen, s: Spot): void {
        const k = Math.max(0, freeSlot(s))
        slots.set(s, (slots.get(s) ?? 0) | (1 << k))
        s.used++
        c.spot = s
        c.slot = k
        if (s.capacity > 1) {
            // A ring around the middle; everybody faces the middle.
            // A place that is free of furniture: turn the ring if not.
            let a = s.heading + (k * Math.PI * 2) / s.capacity
            for (let turn = 0; turn < 4; turn++) {
                c.spotX = s.x + Math.cos(a) * CHAT_RING
                c.spotZ = s.z + Math.sin(a) * CHAT_RING
                if (
                    world.ground.walkHeight(c.spotX, c.spotZ) !== null &&
                    !opts.blocked?.(c.spotX, c.spotZ)
                ) {
                    break
                }
                a += 0.5
            }
            c.spotHeading = a + Math.PI
            if (world.ground.walkHeight(c.spotX, c.spotZ) === null) {
                c.spotX = s.x
                c.spotZ = s.z
            }
        } else {
            c.spotX = s.x
            c.spotZ = s.z
            c.spotHeading = s.heading
        }
    }

    function release(c: Citizen): void {
        const s = c.spot
        if (!s) {
            return
        }
        slots.set(s, (slots.get(s) ?? 0) & ~(1 << c.slot))
        s.used = Math.max(0, s.used - 1)
        c.spot = null
    }

    /**
     * A free spot for the person: a liked kind and not far. With no start
     * node (the first spot of a person) busy places are more likely, so
     * the town and the beaches are full of life and far places are quiet.
     */
    function chooseSpot(c: Citizen, from: number): Spot | null {
        const likes = LIKES[c.p.role]
        let total = 0
        if (from >= 0) {
            net.distances(from, wayLength)
        }
        for (let i = 0; i < open.length; i++) {
            const s = open[i]
            let w = 0
            const like = likes[s.kind] ?? 0
            if (
                like > 0 &&
                s.used < s.capacity &&
                s !== c.spot &&
                (from < 0 || net.part[s.node] === net.part[from])
            ) {
                w = like * kindShare[i]
                if (from >= 0) {
                    // The length of the walk, not the straight line: a
                    // place across the water can be a long way.
                    const d = wayLength[s.node] / LOCAL_RANGE
                    w /= 1 + d * d * d
                } else {
                    w *= busy[i]
                }
            }
            total += w
            weights[i] = w
        }
        if (total <= 0) {
            return null
        }
        let r = rand() * total
        for (let i = 0; i < open.length; i++) {
            r -= weights[i]
            if (r <= 0 && weights[i] > 0) {
                return open[i]
            }
        }
        return null
    }

    /** A free spot beside the spot of the leader of a pair. */
    function spotBeside(s: Spot): Spot | null {
        if (s.used < s.capacity) {
            return s
        }
        let best: Spot | null = null
        let bestD = 9
        for (const o of byKind.get(s.kind) ?? []) {
            const d = Math.hypot(o.x - s.x, o.z - s.z)
            if (o.used < o.capacity && d < bestD) {
                bestD = d
                best = o
            }
        }
        return best
    }

    function startWalk(c: Citizen, s: Spot): boolean {
        const from = c.node >= 0 ? c.node : net.nearestNode(c.p.x, c.p.z, 80)
        if (from < 0 || net.route(from, s.node, c.route) < 0) {
            return false
        }
        release(c)
        take(c, s)
        c.routeAt = 0
        c.state = STATE.walk
        c.p.setPose(POSE.walk)
        c.p.prop = PROP.none
        c.p.furniture = FURNITURE.none
        c.p.seat = 0
        c.p.doing = c.p.jog ? 'jog' : 'walk'
        return true
    }

    function plan(c: Citizen): void {
        const from = c.node >= 0 ? c.node : net.nearestNode(c.p.x, c.p.z, 80)
        for (let t = 0; t < 3; t++) {
            const s = chooseSpot(c, from)
            if (s && startWalk(c, s)) {
                const f = c.follower
                if (f && f.state !== STATE.walk) {
                    const near = spotBeside(s)
                    if (near && f.leader === c) {
                        if (!startWalk(f, near)) {
                            f.state = STATE.plan
                        }
                    }
                }
                return
            }
        }
        // No spot now: try again in a moment.
        c.timer = 2 + rand() * 4
    }

    const POSES: Record<LifeSpotKind, PoseId> = {
        bench: POSE.sit,
        cafe: POSE.eat,
        beach: POSE.lie,
        swim: POSE.swim,
        fishing: POSE.fish,
        market: POSE.browse,
        shop: POSE.browse,
        viewpoint: POSE.view,
        chat: POSE.chat,
    }

    function arrive(c: Citizen, timeShare = 1): void {
        const s = c.spot
        const p = c.p
        if (!s) {
            c.state = STATE.plan
            return
        }
        const h = world.ground.walkHeight(c.spotX, c.spotZ)
        p.place(c.spotX, h ?? s.y, c.spotZ, c.spotHeading)
        c.state = STATE.stay
        const [lo, hi] = STAY[s.kind]
        c.timer = (lo + rand() * (hi - lo)) * timeShare
        if (p.jog) {
            c.timer = 4 + rand() * 6
        }
        let pose = POSES[s.kind]
        if (s.kind === 'beach' && s.furniture !== FURNITURE.none) {
            // On the sand: some people sit, children stand and play.
            pose =
                p.role === 'child' && p.quirk < 0.5
                    ? POSE.stand
                    : p.quirk < 0.3
                      ? POSE.sit
                      : POSE.lie
        }
        if (p.jog) {
            pose = POSE.stand
        }
        p.setPose(pose)
        c.stayPose = pose
        p.seat = pose === POSE.stand ? 0 : s.seat
        p.furniture =
            pose === POSE.lie || pose === POSE.sit || pose === POSE.eat
                ? s.furniture
                : FURNITURE.none
        p.prop = pose === POSE.fish ? PROP.rod : PROP.none
        p.doing = p.jog ? 'jog' : s.kind
        p.speed = 0
    }

    function leave(c: Citizen): void {
        const p = c.p
        c.state = STATE.leave
        p.setPose(POSE.walk)
        p.prop = PROP.none
        p.furniture = FURNITURE.none
        p.seat = 0
        p.doing = p.jog ? 'jog' : 'walk'
    }

    // The start: everybody at a spot or on the way to one.
    for (const c of list) {
        const s = chooseSpot(c, -1)
        if (!s) {
            // An island without spots: stand at a node.
            const n = Math.floor(rand() * net.nodeCount)
            if (net.nodeCount > 0 && net.part[n] >= 0) {
                c.node = n
                c.p.place(net.nx[n], net.ny[n], net.nz[n], rand() * 6.28)
            }
            continue
        }
        c.node = s.node
        c.p.place(net.nx[s.node], net.ny[s.node], net.nz[s.node], rand() * 6.28)
        if (c.leader) {
            continue
        }
        if (rand() < 0.6) {
            take(c, s)
            arrive(c, 0.15 + rand() * 0.85)
        } else {
            c.state = STATE.plan
            c.timer = rand() * 3
        }
    }
    // The second person of each pair starts beside the first.
    for (const c of list) {
        const l = c.leader
        if (!l) {
            continue
        }
        c.node = l.node
        if (l.spot) {
            const near = spotBeside(l.spot)
            if (near) {
                take(c, near)
                arrive(c)
                c.timer = l.timer
                continue
            }
        }
        const n = l.node
        if (n >= 0) {
            c.p.place(net.nx[n], net.ny[n], net.nz[n], l.p.heading)
        }
    }

    /** Pose and small moves of a person who stays at a spot. */
    function stay(c: Citizen, dt: number, danger: boolean): void {
        const p = c.p
        const s = c.spot
        if (!s) {
            c.state = STATE.plan
            return
        }
        const standing =
            p.pose !== POSE.sit && p.pose !== POSE.eat && p.pose !== POSE.lie
        if (danger && standing) {
            c.dodge = 1.2
        }
        if (c.dodge > 0) {
            // Out of the way of a vehicle, then back to the spot.
            c.dodge -= dt
            p.setPose(POSE.walk)
            walkToward(world, p, p.x + push.x * 2, p.z + push.z * 2, 1.9, dt)
            return
        }
        const off = Math.hypot(p.x - c.spotX, p.z - c.spotZ)
        if (off > 0.12) {
            walkToward(world, p, c.spotX, c.spotZ, 1.2, dt)
            return
        }
        if (s.kind === 'chat') {
            // Alone at a meeting place: only stand and wait.
            c.stayPose = s.used > 1 ? POSE.chat : POSE.stand
        }
        p.setPose(c.stayPose)
        p.speed = 0
        if (p.talk <= 0) {
            p.turnTo(c.spotHeading, dt)
        }
        c.timer -= dt
        // A pair leaves together: the first person decides.
        if (c.timer <= 0 && !c.leader) {
            leave(c)
            const f = c.follower
            if (f && f.state === STATE.stay) {
                leave(f)
            }
        } else if (c.timer <= 0 && c.leader && c.leader.state !== STATE.stay) {
            leave(c)
        }
    }

    function walk(c: Citizen, dt: number, pushX: number, pushZ: number): void {
        const p = c.p
        if (c.routeAt >= c.route.length) {
            c.state = STATE.approach
            return
        }
        const n = c.route[c.routeAt]
        let tx = net.nx[n]
        let tz = net.nz[n]
        // Beside the middle of the path, on the right side, so people who
        // meet pass each other.
        const last = c.routeAt >= c.route.length - 1
        if (!last) {
            const m = c.route[c.routeAt + 1]
            const ex = net.nx[m] - tx
            const ez = net.nz[m] - tz
            const el = Math.hypot(ex, ez)
            if (el > 0.01) {
                const sx = tx - (ez / el) * c.side
                const sz = tz + (ex / el) * c.side
                if (world.ground.walkHeight(sx, sz) !== null) {
                    tx = sx
                    tz = sz
                }
            }
        }
        let speed = c.pace * (0.94 + 0.06 * Math.sin(p.stride * 0.11))
        const l = c.leader
        if (l && l.state === STATE.walk) {
            // Stay beside the first person of the pair.
            const ahead =
                (l.p.x - p.x) * Math.cos(p.heading) +
                (l.p.z - p.z) * Math.sin(p.heading)
            speed = l.pace * (1 + Math.max(-0.35, Math.min(0.35, ahead * 0.25)))
        }
        const d = walkToward(world, p, tx, tz, speed, dt, pushX, pushZ)
        if (d < NODE_REACH || (!last && d < 2.6 && passed(c, n))) {
            c.node = n
            c.routeAt++
        }
        if (p.stuck > STUCK_REPLAN) {
            // Blocked: go to the node by the shortest way next time, and
            // make a new plan.
            p.stuck = 0
            release(c)
            c.state = STATE.plan
            c.timer = 1
            c.node = net.nearestNode(p.x, p.z, 80)
        }
    }

    /** True when the walker is past the node on the way to the next. */
    function passed(c: Citizen, n: number): boolean {
        const m = c.route[c.routeAt + 1]
        const ex = net.nx[m] - net.nx[n]
        const ez = net.nz[m] - net.nz[n]
        return (c.p.x - net.nx[n]) * ex + (c.p.z - net.nz[n]) * ez > 0
    }

    function step(
        c: Citizen,
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[],
        near: boolean
    ): void {
        const p = c.p
        p.poseTime += dt
        if (p.gesture !== GESTURE.none) {
            p.gestureTime += dt
            if (p.gesture === GESTURE.wave && p.gestureTime > WAVE_TIME) {
                p.gesture = GESTURE.none
                p.looking = false
            }
        }
        if (p.talk > 0) {
            // A talk with the player: stand (or stay seated) and face them.
            p.talk -= dt
            p.speed = 0
            if (c.state !== STATE.stay) {
                p.setPose(POSE.stand)
            }
            if (player && (c.state !== STATE.stay || p.pose === POSE.chat)) {
                p.turnTo(Math.atan2(player.z - p.z, player.x - p.x), dt)
            }
            if (p.talk <= 0) {
                p.gesture = GESTURE.none
                p.looking = false
                if (c.state !== STATE.stay) {
                    p.setPose(POSE.walk)
                }
            }
            return
        }
        let danger = false
        push.x = 0
        push.z = 0
        if (near) {
            danger = crowd.push(
                p,
                c.state === STATE.stay ? null : player,
                vehicles,
                push
            )
            if (player) {
                wave(c, player)
            }
        }
        switch (c.state) {
            case STATE.plan:
                p.setPose(POSE.stand)
                p.speed = 0
                c.timer -= dt
                if (c.leader) {
                    // The second person of a pair waits for the first.
                    if (c.timer < -12) {
                        c.leader.follower = null
                        c.leader = null
                    }
                } else if (c.timer <= 0 && !planned) {
                    planned = true
                    plan(c)
                }
                break
            case STATE.walk:
                walk(c, dt, push.x, push.z)
                break
            case STATE.approach: {
                const d = walkToward(
                    world,
                    p,
                    c.spotX,
                    c.spotZ,
                    Math.min(c.pace, 1.3),
                    dt,
                    push.x * 0.5,
                    push.z * 0.5
                )
                if (d < 0.3) {
                    arrive(c)
                } else if (d < 1.6 && p.stuck > 1) {
                    // A wall or a trunk is in the way of the last step:
                    // this place is near enough.
                    c.spotX = p.x
                    c.spotZ = p.z
                    arrive(c)
                } else if (p.stuck > STUCK_REPLAN) {
                    p.stuck = 0
                    release(c)
                    c.state = STATE.plan
                    c.timer = 1
                }
                break
            }
            case STATE.stay:
                stay(c, dt, danger)
                break
            case STATE.leave: {
                const s = c.spot
                const n = s ? s.node : c.node
                if (n < 0) {
                    c.state = STATE.plan
                    break
                }
                const d = walkToward(
                    world,
                    p,
                    net.nx[n],
                    net.nz[n],
                    c.pace,
                    dt,
                    push.x,
                    push.z
                )
                if (d < NODE_REACH + 0.6 || p.stuck > STUCK_REPLAN) {
                    p.stuck = 0
                    c.node = n
                    c.state = STATE.plan
                    c.timer = c.leader ? 0 : rand() * 1.5
                    // The spot stays taken until the next plan, so the
                    // person does not pick it again at once.
                    if (c.leader) {
                        release(c)
                    }
                }
                break
            }
        }
    }

    /** Friendly people wave when the player comes by. */
    function wave(c: Citizen, player: LifeActor): void {
        const p = c.p
        if (p.waveWait > 0 || p.gesture !== GESTURE.none) {
            return
        }
        if (p.quirk > 0.62 || p.pose === POSE.lie || p.pose === POSE.fish) {
            return
        }
        const dx = player.x - p.x
        const dz = player.z - p.z
        const d = Math.hypot(dx, dz)
        if (d > WAVE_RANGE || d < 1.5) {
            return
        }
        // Only at a player in front, who moves.
        const facing = Math.abs(wrapAngle(Math.atan2(dz, dx) - p.heading))
        if (facing > 1.3 || Math.hypot(player.vx, player.vz) < 0.5) {
            return
        }
        p.gesture = GESTURE.wave
        p.gestureTime = 0
        p.looking = true
        p.lookX = player.x
        p.lookZ = player.z
        p.waveWait = 40 + p.quirk * 60
    }

    return {
        list,
        of(p) {
            const c = list[p.index - first]
            return c && c.p === p ? c : null
        },
        update(dt, player, vehicles) {
            tick++
            planned = false
            for (let i = 0; i < list.length; i++) {
                const c = list[i]
                const p = c.p
                p.waveWait -= dt
                let near = true
                if (player) {
                    const d =
                        Math.abs(p.x - player.x) + Math.abs(p.z - player.z)
                    near = d < FAR
                }
                if (near) {
                    step(c, dt + c.wait, player, vehicles, true)
                    c.wait = 0
                    if (p.looking && player) {
                        p.lookX = player.x
                        p.lookZ = player.z
                    }
                    continue
                }
                c.wait += dt
                if ((tick + i) % FAR_EVERY === 0) {
                    // One long step in place of some short steps.
                    let left = c.wait
                    c.wait = 0
                    while (left > 1e-4) {
                        const d = Math.min(left, 0.25)
                        step(c, d, null, vehicles, false)
                        left -= d
                    }
                }
            }
        },
    }
}
