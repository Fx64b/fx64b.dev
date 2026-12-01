// The other golfers of the island: small groups who play the nine holes
// in order, again and again. They play real shots with the physics of the
// game (game/round.ts) and a simple caddie: the suggested club, the
// default aim with the safe plan of the hole, and an error in power and
// aim that depends on the skill of the golfer.
//
// Manners: a golfer never hits while the player or another person stands
// in front, in the line of play. The group keeps off the hole that the
// player plays.
import { createGround } from '../../course'
import { holeVariant } from '../../island'
import {
    CLUB_ORDER,
    type ClubId,
    type ShotResult,
    createTreeObstacles,
    environmentFromHole,
    nominalCarry,
} from '../../physics'
import type { IslandData, IslandHole } from '../../shared/island'
import {
    type Round,
    type RoundOptions,
    createRound,
    defaultAim,
    distanceToPin,
    playShot,
    suggestClub,
} from '../round'
import type { MutablePoint } from '../walk'
import { makeLook } from './looks'
import { type Crowd, type MoveWorld, SimPerson, walkToward } from './mover'
import type { LifeNet } from './network'
import {
    GESTURE,
    type LifeActor,
    type LifeBall,
    PICKUP_TIME,
    POSE,
    PROP,
    PUTT_HIT,
    PUTT_TIME,
    SWING_HIT,
    SWING_TIME,
} from './types'

/** A golfer picks up after this many strokes over par. */
const OVER_PAR_LIMIT = 4
/** A putt that stops this near the cup is given, in m. */
const GIMME = 0.7
/** Full roll of a full putt on a green of Stimp 10, in m. */
const PUTT_FULL_ROLL = 24
/** A group gives up a hole after this long with the line not clear, in s. */
const BLOCKED_LIMIT = 80
/** The line must be clear for this long before the swing, in s. */
const CLEAR_TIME = 1
/** A golfer who cannot walk to the target for this long is put there. */
const STUCK_LIMIT = 9
/** A ball that comes this near the player gets a "Fore!", in m. */
const FORE_RANGE = 12

/** Half width of the line of play at the ball, and its growth per metre. */
const LINE_HALF_WIDTH = 4
const LINE_SPREAD = 0.11
/** People this far past the planned end of the shot still count, in m. */
const LINE_PAST = 30
const PUTT_HALF_WIDTH = 0.9

/**
 * True when a body at (x, z) is in the line of play of a shot from
 * (bx, bz) along `aim` that goes about `range` metres.
 */
export function inLineOfPlay(
    bx: number,
    bz: number,
    aim: number,
    range: number,
    putt: boolean,
    x: number,
    z: number
): boolean {
    const ux = Math.cos(aim)
    const uz = Math.sin(aim)
    const rx = x - bx
    const rz = z - bz
    const along = rx * ux + rz * uz
    const side = Math.abs(-rx * uz + rz * ux)
    if (putt) {
        return along > 0.25 && along < range + 1.5 && side < PUTT_HALF_WIDTH
    }
    return (
        along > 1.5 &&
        along < range + LINE_PAST &&
        side < LINE_HALF_WIDTH + along * LINE_SPREAD
    )
}

export interface ShotPlan {
    club: ClubId
    aim: number
    power: number
    /** About how far the ball goes, in m. */
    range: number
}

/** The furthest target of the safe plan in reach, or the next one. */
function planTarget(round: Round, reach: number): { x: number; z: number } {
    const pin = round.hole.pin
    const b = round.ball
    const toPin = Math.hypot(pin.x - b.x, pin.z - b.z)
    let next: { x: number; z: number } | null = null
    let best: { x: number; z: number } | null = null
    for (const t of round.targets) {
        if (Math.hypot(pin.x - t.x, pin.z - t.z) > toPin - 8) {
            continue
        }
        next ??= t
        if (Math.hypot(t.x - b.x, t.z - b.z) <= reach * 1.05) {
            best = t
        }
    }
    return best ?? next ?? pin
}

/**
 * The shot a careful golfer wants to play: the club and the aim of the
 * caddie, and the power for the distance. No error yet.
 */
export function planShot(round: Round): ShotPlan {
    const d = distanceToPin(round)
    let club = suggestClub(round)
    if (club === 'putter') {
        // More for an uphill putt, less downhill, and by the green speed.
        const rise = round.hole.pin.y - round.ball.y
        const slope = Math.max(-0.05, Math.min(0.08, rise / Math.max(d, 0.5)))
        const roll = PUTT_FULL_ROLL * (round.env.stimp / 10)
        const power = ((d + 0.35) / roll) * (1 + slope / 0.055)
        return {
            club,
            aim: defaultAim(round, club),
            power: Math.min(1, Math.max(0.035, power)),
            range: d,
        }
    }
    const full = nominalCarry(club)
    if (d <= full * 1.05) {
        // In reach: fly most of the way and let the ball run out.
        return {
            club,
            aim: defaultAim(round, club),
            power: Math.min(1, Math.max(0.08, (d * 0.94) / full)),
            range: d,
        }
    }
    // Not in reach: play to the safe plan, with the shortest club that
    // gets there. Without a plan, a full shot down the middle.
    if (round.targets.length > 0) {
        const t = planTarget(round, full)
        const td = Math.hypot(t.x - round.ball.x, t.z - round.ball.z)
        const clubs = CLUB_ORDER.filter((c) => c !== 'putter')
        for (let i = clubs.length - 1; i >= 0; i--) {
            if (nominalCarry(clubs[i]) >= td * 0.97) {
                club = clubs[i]
                break
            }
        }
        return {
            club,
            aim: Math.atan2(t.z - round.ball.z, t.x - round.ball.x),
            power: Math.min(1, Math.max(0.3, (td * 0.96) / nominalCarry(club))),
            range: Math.min(td, nominalCarry(club)),
        }
    }
    return { club, aim: defaultAim(round, club), power: 1, range: full }
}

export interface Golfer {
    readonly p: SimPerson
    readonly ball: LifeBall
    /** 0 (a beginner) to 1 (a steady player). */
    readonly skill: number
    round: Round | null
    /** True when the golfer has finished the hole. */
    done: boolean
    plan: ShotPlan | null
    /** The walk: a target, and network nodes on the way to it. */
    hasDest: boolean
    destX: number
    destZ: number
    destHeading: number
    readonly route: number[]
    routeAt: number
    routed: boolean
    /** Playback of the last shot. */
    result: ShotResult | null
    flightT: number
    cursor: number
    /** Where the ball lies after the flight (after a drop, too). */
    nextX: number
    nextY: number
    nextZ: number
    /** Strokes on the holes that the golfer finished (for tests). */
    holesPlayed: number
    holesHoled: number
}

const STEP = {
    pick: 0,
    gather: 1,
    address: 2,
    wait: 3,
    swing: 4,
    flight: 5,
    toPickup: 6,
    pickup: 7,
} as const
type StepId = (typeof STEP)[keyof typeof STEP]

export interface Group {
    readonly index: number
    readonly members: Golfer[]
    /** Index of the hole, 0 to 8. */
    hole: number
    phase: 'travel' | 'play'
    step: StepId
    hitter: Golfer | null
    timer: number
    /** Seconds that the line was not clear for the hitter. */
    blocked: number
    clear: number
    hit: boolean
    /** Counts the shots of the group (for tests and sounds). */
    shots: number
    /** Counts the holes that the group left because of the player or a
     *  line that did not clear. */
    skipped: number
}

export interface GolferEvents {
    /** A golfer hit the ball at (x, z). */
    shot?(x: number, z: number, putt: boolean): void
    /** A ball flies toward the player. */
    fore?(x: number, z: number): void
}

export interface GolferOptions {
    island: IslandData
    net: LifeNet
    world: MoveWorld
    crowd: Crowd
    rand: () => number
    /** Number of golfers in each group. */
    groups: readonly number[]
    /** Index of the first golfer in the list of all people. */
    firstIndex: number
    /** All people of the island (filled by the caller before an update). */
    everybody: readonly SimPerson[]
    events?: GolferEvents
}

export interface Golfers {
    readonly groups: readonly Group[]
    readonly list: readonly Golfer[]
    update(
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[]
    ): void
    /** The hole (0 to 8) that the player plays, or -1. Groups on it move
     *  to the next hole at once: call it under the fade. */
    setPlayerHole(index: number): void
    of(p: SimPerson): Golfer | null
    groupOf(g: Golfer): Group
}

const push: MutablePoint = { x: 0, z: 0 }

/** A standard normal number (Box-Muller). */
function normal(rand: () => number): number {
    const u = Math.max(1e-9, rand())
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

export function createGolfers(opts: GolferOptions): Golfers {
    const { island, net, world, crowd, rand, events } = opts
    const holes = island.holes
    const groups: Group[] = []
    const list: Golfer[] = []
    const groupOf = new Map<Golfer, Group>()
    let playerHole = -1

    // The ground, the trees and the air of each hole are made once.
    const shared: (RoundOptions | undefined)[] = []
    const dataOf = holes.map((h) => holeVariant(h, {}))
    function newRound(holeIndex: number): Round {
        const data = dataOf[holeIndex]
        let s = shared[holeIndex]
        if (!s) {
            s = {
                ground: createGround(data),
                env: environmentFromHole(data.conditions, data.pin),
                obstacles: createTreeObstacles(data.trees),
                targets: holes[holeIndex].targets ?? [],
            }
            shared[holeIndex] = s
        }
        return createRound(data, s)
    }

    let index = opts.firstIndex
    opts.groups.forEach((size, gi) => {
        const members: Golfer[] = []
        for (let k = 0; k < size; k++) {
            const p = new SimPerson(
                index++,
                'golfer',
                makeLook('golfer', rand),
                rand()
            )
            p.title = 'Golfer'
            p.doing = 'golf-walk'
            const g: Golfer = {
                p,
                ball: {
                    x: 0,
                    y: 0,
                    z: 0,
                    shown: false,
                    flying: false,
                    shot: 0,
                },
                skill: 0.25 + rand() * 0.7,
                round: null,
                done: false,
                plan: null,
                hasDest: false,
                destX: 0,
                destZ: 0,
                destHeading: 0,
                route: [],
                routeAt: 0,
                routed: false,
                result: null,
                flightT: 0,
                cursor: 1,
                nextX: 0,
                nextY: 0,
                nextZ: 0,
                holesPlayed: 0,
                holesHoled: 0,
            }
            members.push(g)
            list.push(g)
        }
        const group: Group = {
            index: gi,
            members,
            // Spread over the course; the first group starts on hole 1.
            hole:
                holes.length > 0
                    ? Math.floor((gi * holes.length) / opts.groups.length) %
                      holes.length
                    : 0,
            phase: 'travel',
            step: STEP.pick,
            hitter: null,
            timer: 0,
            blocked: 0,
            clear: 0,
            hit: false,
            shots: 0,
            skipped: 0,
        }
        for (const g of members) {
            groupOf.set(g, group)
        }
        groups.push(group)
    })

    /** A walkable point at or near (x, z), into `push`. */
    function standNear(x: number, z: number): boolean {
        if (world.ground.walkHeight(x, z) !== null) {
            push.x = x
            push.z = z
            return true
        }
        for (let r = 1; r <= 12; r += 1) {
            for (let k = 0; k < 10; k++) {
                const a = (k / 10) * Math.PI * 2 + r
                const px = x + Math.cos(a) * r
                const pz = z + Math.sin(a) * r
                if (world.ground.walkHeight(px, pz) !== null) {
                    push.x = px
                    push.z = pz
                    return true
                }
            }
        }
        return false
    }

    function setDest(g: Golfer, x: number, z: number, heading: number): void {
        if (!standNear(x, z)) {
            push.x = x
            push.z = z
        }
        if (
            g.hasDest &&
            Math.hypot(g.destX - push.x, g.destZ - push.z) < 0.05
        ) {
            g.destHeading = heading
            return
        }
        g.hasDest = true
        g.destX = push.x
        g.destZ = push.z
        g.destHeading = heading
        g.routed = false
        g.route.length = 0
        g.routeAt = 0
        g.p.stuck = 0
        const p = g.p
        const d = Math.hypot(g.destX - p.x, g.destZ - p.z)
        if (d > 60 && !net.walkable(p.x, p.z, g.destX, g.destZ)) {
            planRoute(g)
        }
    }

    /** A way along the network (cart paths, bridges) to the target. */
    function planRoute(g: Golfer): void {
        const p = g.p
        g.routed = true
        const a = net.nearestNode(p.x, p.z, 120)
        const b = net.nearestNode(g.destX, g.destZ, 120)
        if (a < 0 || b < 0 || net.route(a, b, g.route) < 0) {
            g.route.length = 0
        }
        g.routeAt = 0
    }

    /** Put a golfer at the walk target at once (the last way out). */
    function warp(g: Golfer): void {
        const h = world.ground.walkHeight(g.destX, g.destZ)
        if (h !== null) {
            g.p.place(g.destX, h, g.destZ, g.destHeading)
        }
        g.route.length = 0
        g.p.stuck = 0
    }

    /** One step of the walk. True when the golfer is at the target. */
    function move(
        g: Golfer,
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[]
    ): boolean {
        const p = g.p
        if (!g.hasDest) {
            return true
        }
        const left = Math.hypot(g.destX - p.x, g.destZ - p.z)
        if (left < 0.3) {
            p.speed = 0
            p.turnTo(g.destHeading, dt)
            if (p.pose === POSE.walk) {
                p.setPose(POSE.stand)
            }
            return true
        }
        if (p.pose !== POSE.walk) {
            p.setPose(POSE.walk)
        }
        crowd.push(p, player, vehicles, push)
        const speed = 1.42 + p.quirk * 0.2
        if (g.routeAt < g.route.length) {
            const n = g.route[g.routeAt]
            const d = walkToward(
                world,
                p,
                net.nx[n],
                net.nz[n],
                speed,
                dt,
                push.x,
                push.z
            )
            // Leave the network when the rest is a free walk.
            if (d < 1.6) {
                g.routeAt++
                if (
                    g.routeAt < g.route.length - 1 &&
                    Math.hypot(g.destX - p.x, g.destZ - p.z) < 70 &&
                    net.walkable(p.x, p.z, g.destX, g.destZ)
                ) {
                    g.route.length = 0
                }
            }
        } else {
            walkToward(world, p, g.destX, g.destZ, speed, dt, push.x, push.z)
        }
        if (p.stuck > 2.5 && !g.routed) {
            p.stuck = 0
            planRoute(g)
        } else if (p.stuck > STUCK_LIMIT || (p.stuck > 2.5 && left < 1.5)) {
            warp(g)
        }
        return false
    }

    /** Where the members stand at a tee: the tee is at the front. */
    function teeSpots(group: Group, hole: IslandHole): void {
        const t = hole.hole.tee
        const a = hole.teeBox.heading
        const ux = Math.cos(a)
        const uz = Math.sin(a)
        group.members.forEach((g, k) => {
            // Behind the tee and on the side that the hitter faces.
            const back = 2.6 + k * 1.1
            const side = 2.4 + (k % 2) * 0.9
            setDest(
                g,
                t.x - ux * back - uz * side,
                t.z - uz * back + ux * side,
                a
            )
        })
    }

    function nextOpen(hole: number): number {
        let h = (hole + 1) % holes.length
        if (h === playerHole) {
            h = (h + 1) % holes.length
        }
        return h
    }

    function startTravel(group: Group, hole: number): void {
        group.hole = hole
        group.phase = 'travel'
        group.step = STEP.pick
        group.hitter = null
        group.blocked = 0
        for (const g of group.members) {
            g.round = null
            g.done = false
            g.plan = null
            g.result = null
            g.ball.shown = false
            g.ball.flying = false
            g.p.prop = PROP.none
            g.p.doing = 'golf-walk'
            if (g.p.pose !== POSE.walk) {
                g.p.setPose(POSE.stand)
            }
        }
        teeSpots(group, holes[hole])
    }

    function startHole(group: Group): void {
        group.phase = 'play'
        group.step = STEP.pick
        group.blocked = 0
        const tee = holes[group.hole].hole.tee
        for (const g of group.members) {
            g.round = newRound(group.hole)
            g.done = false
            g.ball.x = tee.x
            g.ball.y = g.round.ball.y
            g.ball.z = tee.z
            g.ball.shown = false
            g.ball.flying = false
            g.p.doing = 'golf-tee'
        }
    }

    /** The next golfer to play: first all from the tee, then the one
     *  furthest from the pin. null when everybody has finished. */
    function nextHitter(group: Group): Golfer | null {
        let best: Golfer | null = null
        let bestD = -1
        for (const g of group.members) {
            if (g.done || !g.round) {
                continue
            }
            if (g.round.stats.strokes === 0) {
                return g
            }
            const d = distanceToPin(g.round)
            if (d > bestD) {
                bestD = d
                best = g
            }
        }
        return best
    }

    /** Send the hitter to the ball and the others to the side. */
    function gather(group: Group, hitter: Golfer): void {
        const round = hitter.round as Round
        const plan = planShot(round)
        hitter.plan = plan
        const putt = plan.club === 'putter'
        const b = round.ball
        const ux = Math.cos(plan.aim)
        const uz = Math.sin(plan.aim)
        // The golfer faces a quarter turn from the aim; the target is on
        // the left (a right-handed player).
        const face = plan.aim + Math.PI / 2
        const fx = -uz
        const fz = ux
        const reach = (putt ? 0.42 : 0.72) * hitter.p.look.height
        let sx = b.x - fx * reach
        let sz = b.z - fz * reach
        if (world.ground.walkHeight(sx, sz) === null) {
            sx = b.x - ux * 0.6
            sz = b.z - uz * 0.6
        }
        setDest(hitter, sx, sz, face)
        const onGreen = round.lie === 'green'
        let k = 0
        for (const g of group.members) {
            if (g === hitter) {
                continue
            }
            const own = g.round?.ball
            if (
                onGreen &&
                own &&
                !g.done &&
                g.round?.lie === 'green' &&
                !inLineOfPlay(
                    b.x,
                    b.z,
                    plan.aim,
                    plan.range,
                    true,
                    own.x,
                    own.z
                ) &&
                Math.hypot(own.x - b.x, own.z - b.z) > 1.5
            ) {
                // On the green each golfer waits beside the own ball.
                setDest(
                    g,
                    own.x + 0.5,
                    own.z + 0.3,
                    Math.atan2(b.z - own.z, b.x - own.x)
                )
            } else {
                const front = (onGreen ? 2.4 : 3.4) + (k % 2) * 0.9
                const back = 1 + k * 1.1
                const x = b.x + fx * front - ux * back
                const z = b.z + fz * front - uz * back
                if (world.ground.walkHeight(x, z) !== null) {
                    setDest(g, x, z, face + Math.PI)
                } else {
                    setDest(g, b.x - ux * (2 + k), b.z - uz * (2 + k), plan.aim)
                }
            }
            k++
        }
    }

    /** True when the player or a person is in the line of the shot. */
    function lineBlocked(hitter: Golfer, player: LifeActor | null): boolean {
        const plan = hitter.plan
        const round = hitter.round
        if (!plan || !round) {
            return false
        }
        const b = round.ball
        const putt = plan.club === 'putter'
        if (
            player &&
            inLineOfPlay(
                b.x,
                b.z,
                plan.aim,
                plan.range,
                putt,
                player.x,
                player.z
            )
        ) {
            return true
        }
        const all = opts.everybody
        for (let i = 0; i < all.length; i++) {
            const o = all[i]
            if (
                o !== hitter.p &&
                inLineOfPlay(b.x, b.z, plan.aim, plan.range, putt, o.x, o.z)
            ) {
                return true
            }
        }
        return false
    }

    /** Hit the ball: the plan with the error of this golfer. */
    function hit(group: Group, g: Golfer, player: LifeActor | null): void {
        const round = g.round as Round
        const plan = g.plan as ShotPlan
        const putt = plan.club === 'putter'
        const loose = 1 - g.skill
        const powerError = putt ? 0.03 + loose * 0.06 : 0.025 + loose * 0.06
        const aimError = putt ? 0.006 + loose * 0.022 : 0.015 + loose * 0.05
        const power = Math.min(
            1,
            Math.max(0.035, plan.power * (1 + normal(rand) * powerError))
        )
        const from = round.ball
        g.ball.x = from.x
        g.ball.y = from.y
        g.ball.z = from.z
        const out = playShot(round, {
            club: plan.club,
            aim: plan.aim + normal(rand) * aimError,
            power,
        })
        g.result = out.result
        g.flightT = 0
        g.cursor = 1
        g.nextX = out.next.x
        g.nextY = out.next.y
        g.nextZ = out.next.z
        g.ball.shown = true
        g.ball.flying = true
        g.ball.shot++
        group.shots++
        events?.shot?.(from.x, from.z, putt)
        if (player && !putt) {
            // Does the ball come down near the player?
            const s = out.result.samples
            for (let i = 0; i < s.length; i += 6) {
                if (
                    s[i].t > 0.6 &&
                    Math.hypot(s[i].x - player.x, s[i].z - player.z) <
                        FORE_RANGE
                ) {
                    events?.fore?.(from.x, from.z)
                    break
                }
            }
        }
    }

    /** Move the ball along the recorded path. True at the end. */
    function fly(g: Golfer, dt: number): boolean {
        const r = g.result
        if (!r) {
            return true
        }
        g.flightT += dt
        const s = r.samples
        const t = g.flightT
        let i = g.cursor
        while (i < s.length - 1 && s[i].t < t) {
            i++
        }
        g.cursor = i
        const a = s[i - 1] ?? s[0]
        const b = s[i] ?? a
        const span = b.t - a.t
        const f = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 1
        g.ball.x = a.x + (b.x - a.x) * f
        g.ball.y = a.y + (b.y - a.y) * f
        g.ball.z = a.z + (b.z - a.z) * f
        if (t < r.duration) {
            return false
        }
        g.ball.flying = false
        g.ball.x = g.nextX
        g.ball.y = g.nextY
        g.ball.z = g.nextZ
        g.result = null
        return true
    }

    function finishMember(g: Golfer): void {
        g.done = true
        g.ball.shown = false
        g.holesPlayed++
        const r = g.round
        // In the cup, or a given putt.
        if (r && (r.holed || (r.lie === 'green' && distanceToPin(r) < GIMME))) {
            g.holesHoled++
        }
    }

    function doing(group: Group, tag: string): void {
        for (const g of group.members) {
            g.p.doing = tag
        }
    }

    function play(
        group: Group,
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[]
    ): void {
        // Everybody but a golfer in the swing walks to the place.
        const hitter = group.hitter
        for (const g of group.members) {
            if (g.p.talk > 0) {
                continue
            }
            const busy =
                g === hitter &&
                (group.step === STEP.address ||
                    group.step === STEP.swing ||
                    group.step === STEP.pickup)
            if (!busy) {
                move(g, dt, player, vehicles)
            }
        }
        switch (group.step) {
            case STEP.pick: {
                const next = nextHitter(group)
                if (!next) {
                    startTravel(group, nextOpen(group.hole))
                    return
                }
                group.hitter = next
                group.step = STEP.gather
                group.timer = 0
                gather(group, next)
                doing(
                    group,
                    next.round?.lie === 'green'
                        ? 'golf-green'
                        : next.round?.stats.strokes === 0
                          ? 'golf-tee'
                          : 'golf-walk'
                )
                break
            }
            case STEP.gather: {
                if (!hitter || !hitter.round) {
                    group.step = STEP.pick
                    break
                }
                const b = hitter.round.ball
                if (!hitter.ball.flying) {
                    hitter.ball.x = b.x
                    hitter.ball.y = b.y
                    hitter.ball.z = b.z
                }
                const at =
                    Math.hypot(
                        hitter.destX - hitter.p.x,
                        hitter.destZ - hitter.p.z
                    ) < 0.3
                if (at && hitter.p.talk <= 0) {
                    hitter.ball.shown = true
                    hitter.hasDest = false
                    hitter.p.setPose(POSE.address)
                    hitter.p.prop =
                        hitter.plan?.club === 'putter' ? PROP.putter : PROP.club
                    group.step = STEP.address
                    group.timer = 1.4 + rand() * 1.6
                    group.clear = 0
                }
                break
            }
            case STEP.address:
            case STEP.wait: {
                if (!hitter || !hitter.plan) {
                    group.step = STEP.pick
                    break
                }
                hitter.p.turnTo(hitter.plan.aim + Math.PI / 2, dt)
                group.timer -= dt
                if (lineBlocked(hitter, player)) {
                    // Not now: stand back and wait.
                    group.clear = 0
                    group.blocked += dt
                    if (group.step === STEP.address && group.timer < 0) {
                        group.step = STEP.wait
                        hitter.p.setPose(POSE.stand)
                        doing(group, 'golf-wait')
                    }
                    if (group.blocked > BLOCKED_LIMIT) {
                        group.skipped++
                        startTravel(group, nextOpen(group.hole))
                    }
                    break
                }
                group.clear += dt
                if (group.step === STEP.wait && group.clear > CLEAR_TIME) {
                    group.step = STEP.address
                    group.timer = 1
                    hitter.p.setPose(POSE.address)
                    break
                }
                if (
                    group.step === STEP.address &&
                    group.timer <= 0 &&
                    group.clear > CLEAR_TIME &&
                    hitter.p.talk <= 0
                ) {
                    group.step = STEP.swing
                    group.hit = false
                    group.blocked = 0
                    hitter.p.setPose(
                        hitter.plan.club === 'putter' ? POSE.putt : POSE.swing
                    )
                }
                break
            }
            case STEP.swing: {
                if (!hitter || !hitter.plan) {
                    group.step = STEP.pick
                    break
                }
                const putt = hitter.plan.club === 'putter'
                const t = hitter.p.poseTime
                if (!group.hit && t >= (putt ? PUTT_HIT : SWING_HIT)) {
                    if (lineBlocked(hitter, player)) {
                        // Somebody stepped in: stop the swing.
                        group.step = STEP.wait
                        group.clear = 0
                        hitter.p.setPose(POSE.stand)
                        doing(group, 'golf-wait')
                        break
                    }
                    group.hit = true
                    hit(group, hitter, player)
                }
                if (group.hit) {
                    fly(hitter, dt)
                }
                if (t >= (putt ? PUTT_TIME : SWING_TIME)) {
                    group.step = STEP.flight
                    group.timer = 0.7
                    if (putt) {
                        hitter.p.setPose(POSE.stand)
                    }
                }
                break
            }
            case STEP.flight: {
                if (!hitter || !hitter.round) {
                    group.step = STEP.pick
                    break
                }
                if (hitter.result && !fly(hitter, dt)) {
                    break
                }
                group.timer -= dt
                if (group.timer > 0) {
                    break
                }
                hitter.p.setPose(POSE.stand)
                const round = hitter.round
                const par = round.hole.par
                if (round.holed) {
                    // The ball is in the cup: go and take it out.
                    hitter.ball.shown = false
                    const pin = round.hole.pin
                    const a = Math.atan2(hitter.p.z - pin.z, hitter.p.x - pin.x)
                    setDest(
                        hitter,
                        pin.x + Math.cos(a) * 0.55,
                        pin.z + Math.sin(a) * 0.55,
                        a + Math.PI
                    )
                    group.step = STEP.toPickup
                } else if (
                    round.done ||
                    round.stats.strokes >= par + OVER_PAR_LIMIT ||
                    (round.lie === 'green' && distanceToPin(round) < GIMME)
                ) {
                    // A given putt, or enough strokes: pick the ball up.
                    const b = round.ball
                    const a = Math.atan2(hitter.p.z - b.z, hitter.p.x - b.x)
                    setDest(
                        hitter,
                        b.x + Math.cos(a) * 0.55,
                        b.z + Math.sin(a) * 0.55,
                        a + Math.PI
                    )
                    group.step = STEP.toPickup
                } else {
                    hitter.p.prop = PROP.none
                    group.step = STEP.pick
                }
                break
            }
            case STEP.toPickup: {
                if (!hitter) {
                    group.step = STEP.pick
                    break
                }
                if (
                    Math.hypot(
                        hitter.destX - hitter.p.x,
                        hitter.destZ - hitter.p.z
                    ) < 0.3 &&
                    hitter.p.talk <= 0
                ) {
                    hitter.hasDest = false
                    hitter.p.prop = PROP.none
                    hitter.p.setPose(POSE.pickup)
                    group.step = STEP.pickup
                }
                break
            }
            case STEP.pickup: {
                if (!hitter) {
                    group.step = STEP.pick
                    break
                }
                if (hitter.p.poseTime > PICKUP_TIME * 0.55) {
                    hitter.ball.shown = false
                }
                if (hitter.p.poseTime >= PICKUP_TIME) {
                    hitter.p.setPose(POSE.stand)
                    finishMember(hitter)
                    group.step = STEP.pick
                }
                break
            }
        }
    }

    /** True when another group is still on the tee of this hole. */
    function teeTaken(group: Group): boolean {
        for (const o of groups) {
            if (o === group || o.hole !== group.hole || o.phase !== 'play') {
                continue
            }
            for (const g of o.members) {
                if (!g.done && g.round && g.round.stats.strokes === 0) {
                    return true
                }
            }
        }
        return false
    }

    function travel(
        group: Group,
        dt: number,
        player: LifeActor | null,
        vehicles: readonly LifeActor[]
    ): void {
        if (group.hole === playerHole) {
            // The player plays this hole now: go on to the next one.
            group.skipped++
            startTravel(group, nextOpen(group.hole))
        }
        let all = true
        for (const g of group.members) {
            if (g.p.talk > 0) {
                all = false
                continue
            }
            if (!move(g, dt, player, vehicles)) {
                all = false
            }
        }
        if (all && !teeTaken(group)) {
            startHole(group)
        } else if (all) {
            doing(group, 'golf-wait')
        }
    }

    // The start: each group stands at the tee of its hole.
    if (holes.length > 0) {
        for (const group of groups) {
            startTravel(group, group.hole)
            for (const g of group.members) {
                warp(g)
            }
        }
    }

    return {
        groups,
        list,
        of(p) {
            const g = list[p.index - opts.firstIndex]
            return g && g.p === p ? g : null
        },
        groupOf(g) {
            return groupOf.get(g) as Group
        },
        setPlayerHole(i) {
            playerHole = i >= 0 && i < holes.length ? i : -1
            if (playerHole < 0) {
                return
            }
            for (const group of groups) {
                if (group.hole === playerHole) {
                    // Off the hole at once (the caller hides it with the
                    // fade): the group stands on the next tee.
                    group.skipped++
                    startTravel(group, nextOpen(group.hole))
                    for (const g of group.members) {
                        warp(g)
                    }
                }
            }
        },
        update(dt, player, vehicles) {
            if (holes.length === 0 || !(dt > 0)) {
                return
            }
            for (const g of list) {
                const p = g.p
                p.poseTime += dt
                if (p.talk > 0) {
                    p.talk -= dt
                    p.speed = 0
                    if (p.pose === POSE.walk) {
                        p.setPose(POSE.stand)
                    }
                    if (player) {
                        p.turnTo(Math.atan2(player.z - p.z, player.x - p.x), dt)
                        p.lookX = player.x
                        p.lookZ = player.z
                    }
                    if (p.talk <= 0) {
                        p.gesture = GESTURE.none
                        p.looking = false
                    }
                }
                if (p.gesture !== GESTURE.none) {
                    p.gestureTime += dt
                }
            }
            for (const group of groups) {
                if (group.phase === 'travel') {
                    travel(group, dt, player, vehicles)
                } else {
                    play(group, dt, player, vehicles)
                }
            }
        },
    }
}
