// The life of the island: citizens and other golfers, their talk with the
// player and their sounds. No Three.js and no DOM: render/people.ts draws
// the people and ui/talk.ts shows the speech bubble (game/life/runtime.ts
// connects the three).
import type { IslandGround } from '../../island'
import type { IslandData } from '../../shared/island'
import { type InteractContext, PRIORITY, type Prompt } from '../interact'
import { holeLineDistance } from '../places'
import type { Obstacles } from '../walk'
import { type Citizens, createCitizens } from './citizens'
import { type Golfers, createGolfers } from './golfers'
import {
    type HintTarget,
    type LinePicker,
    createLinePicker,
    wayText,
} from './lines'
import { type Crowd, SimPerson, createCrowd } from './mover'
import { type LifeNet, createLifeNet } from './network'
import {
    GESTURE,
    type LifeActor,
    type LifeBall,
    type LifeSoundSink,
    POSE,
    type Person,
    type Speech,
    lifeRandom,
    wrapAngle,
} from './types'

export * from './types'
export type { LifeNet, Spot } from './network'
export { createLifeNet } from './network'

/** The player can talk to a person within this distance, in m. */
export const TALK_RANGE = 3
/** The person must be within this angle of the view direction, in rad. */
export const TALK_VIEW = 1
/** A talk ends when the player is further away than this, in m. */
const TALK_LEAVE = 6.5
/** The prompt on show stays up to this distance, so it does not blink. */
export const TALK_KEEP = 3.6
/** The crowd sound counts people within this distance, in m. */
const CROWD_RANGE = 42
/** The click of a golf shot can be heard this far, in m. */
const SHOT_RANGE = 260
/** People keep off a hole within this distance of its line, in m. */
const HOLE_CLEAR = 22

export type PlayerMode = 'walk' | 'vehicle' | 'golf' | 'none'

export interface LifePlayer {
    x: number
    z: number
    /** View direction, atan2(dz, dx). */
    yaw: number
    /**
     * 'walk': on foot. 'vehicle': in a cart or another vehicle (people
     * step aside; no talk). 'golf': the player plays a hole and (x, z) is
     * the ball. 'none': a menu or the title (no talk, nobody steps aside).
     */
    mode: PlayerMode
}

/** A vehicle of the game: a golf cart has this form. */
export interface LifeVehicle {
    readonly pose: { x: number; z: number; heading: number }
    readonly speed: number
    /** 'cart', 'bike', 'jetski' or 'plane'. People step aside only for
     *  the vehicles of the land. */
    readonly kind?: string
}

export interface LifeOptions {
    island: IslandData
    ground: Pick<IslandGround, 'walkHeight'>
    /** Buildings and tree trunks (WalkWorld.obstacles). */
    obstacles?: Pick<Obstacles, 'pushOut'> | null
    /** Number of citizens. Default 56. */
    citizens?: number
    /** Number of golfers in each group. Default [3, 2, 4]. */
    groups?: readonly number[]
    /** The same seed gives the same people. Default 2026. */
    seed?: number
    sound?: LifeSoundSink | null
}

export interface Life {
    readonly people: readonly Person[]
    readonly balls: readonly LifeBall[]
    readonly net: LifeNet
    readonly citizens: Citizens
    readonly golfers: Golfers
    /** What a person says now, or null. */
    readonly speech: Speech | null
    /**
     * One step. `player` null: no player in the world. `vehicles`: the
     * carts and other vehicles, the one of the player too.
     */
    update(
        dt: number,
        player: LifePlayer | null,
        vehicles?: readonly LifeVehicle[]
    ): void
    /**
     * The "Talk" prompt for the person in front of the player, or null:
     * a provider for the interaction system (game/interact.ts). Register
     * it with `flow.interactions.register(life.provider)`.
     */
    provider(ctx: InteractContext): Prompt | null
    /** Talk to a person (index into `people`). */
    talk(index: number): Speech | null
    /** Close the bubble and let the person go. */
    endTalk(): void
    /** The hole (0 to 8) that the player plays, or -1 for none. Call it
     *  under the fade: groups on that hole move to the next tee at once. */
    setPlayerHole(index: number): void
    setSound(sound: LifeSoundSink | null): void
}

const NO_VEHICLES: readonly LifeVehicle[] = []

export function createLife(opts: LifeOptions): Life {
    const { island, ground } = opts
    const rand = lifeRandom(opts.seed ?? 2026)
    const net = createLifeNet(island, ground)
    const world = { ground, obstacles: opts.obstacles ?? null }
    const citizenCount = opts.citizens ?? 56
    const groupSizes = opts.groups ?? [3, 2, 4]
    const golferCount = groupSizes.reduce((a, b) => a + b, 0)
    const crowd: Crowd = createCrowd(citizenCount + golferCount)
    const everybody: SimPerson[] = []
    let sound = opts.sound ?? null

    /** Things that a person does not stand in. */
    const solidProps = island.props.filter(
        (p) =>
            p.kind === 'bench' ||
            p.kind === 'table' ||
            p.kind === 'planter' ||
            p.kind === 'lamp' ||
            p.kind === 'stall' ||
            p.kind === 'fountain' ||
            p.kind === 'statue'
    )
    const citizens = createCitizens({
        count: citizenCount,
        net,
        world,
        crowd,
        rand,
        firstIndex: 0,
        blocked: (x, z) => {
            for (const p of solidProps) {
                if (Math.abs(p.x - x) < 1 && Math.hypot(p.x - x, p.z - z) < 1) {
                    return true
                }
            }
            return false
        },
        // Nobody sits or stands in the line of a golf hole.
        closed: (x, z) => {
            for (const h of island.holes) {
                if (holeLineDistance(h, x, z) < HOLE_CLEAR) {
                    return true
                }
            }
            return false
        },
    })
    const playerActor: LifeActor = { x: 0, z: 0, vx: 0, vz: 0, radius: 0.35 }
    let hasPlayer = false
    let playerMode: PlayerMode = 'none'
    const golfers = createGolfers({
        island,
        net,
        world,
        crowd,
        rand,
        groups: groupSizes,
        firstIndex: citizenCount,
        everybody,
        events: {
            shot(x, z, putt) {
                if (!sound || !hasPlayer) {
                    return
                }
                const d = Math.hypot(x - playerActor.x, z - playerActor.z)
                const range = putt ? 30 : SHOT_RANGE
                if (d < range) {
                    const g = 1 - d / range
                    sound.shot((putt ? 0.35 : 1) * g * g)
                }
            },
            fore(x, z) {
                if (sound && hasPlayer && playerMode !== 'none') {
                    const d = Math.hypot(x - playerActor.x, z - playerActor.z)
                    sound.fore(Math.max(0.25, 1 - d / 300))
                }
            },
        },
    })
    for (const c of citizens.list) {
        everybody.push(c.p)
    }
    for (const g of golfers.list) {
        everybody.push(g.p)
    }
    const balls = golfers.list.map((g) => g.ball)

    // --- Talk ---------------------------------------------------------------------
    const picker: LinePicker = createLinePicker(rand)
    let speech: Speech | null = null
    let serial = 0
    const hints = new Map<HintTarget, string>()
    const landmarks = island.landmarks.filter((l) => !l.id.startsWith('tee-'))
    /** The hole with a green in the sea, if the island has one. */
    const islandGreen = island.holes.find((h) => {
        let wet = 0
        for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2
            const x = h.hole.pin.x + Math.cos(a) * 42
            const z = h.hole.pin.z + Math.sin(a) * 42
            const y = ground.walkHeight(x, z)
            if (y === null || y < 0) {
                wet++
            }
        }
        return wet >= 12
    })

    function nearestLandmark(x: number, z: number, reach: number, from = 0) {
        let best: (typeof landmarks)[number] | null = null
        let bestD = reach
        for (const l of landmarks) {
            const d = Math.hypot(l.position.x - x, l.position.z - z)
            if (d < bestD && d >= from) {
                bestD = d
                best = l
            }
        }
        return best
    }

    function hintTo(
        target: HintTarget,
        from: SimPerson,
        to: { x: number; z: number } | undefined
    ): void {
        if (!to) {
            return
        }
        // Not the landmark of the place itself ('the range is near the
        // range').
        const near = nearestLandmark(to.x, to.z, 260, 45)
        // 'near the Harbor', but 'near South Beach'.
        const name = near?.name ?? ''
        const phrase = !name
            ? ''
            : /beach|cove|bay|point|hole/i.test(name)
              ? `near ${name}`
              : `near the ${name.replace(/^the /i, '')}`
        const text = wayText(from.x, from.z, to.x, to.z, phrase)
        hints.set(target, text)
    }

    function fillHints(p: SimPerson): void {
        hints.clear()
        const spot = (kind: string) =>
            nearestOf(
                island.vehicles.filter((v) => v.kind === kind),
                p
            )
        hintTo('jetski', p, spot('jetski'))
        hintTo('plane', p, spot('plane'))
        hintTo('bike', p, spot('bike'))
        hintTo('cart', p, spot('cart'))
        if (island.archery) {
            hintTo('archery', p, island.archery.shootingLine)
        }
        const mark = (id: string) =>
            landmarks.find((l) => l.id === id)?.position
        const lighthouse = mark('lighthouse')
        if (
            lighthouse &&
            Math.hypot(lighthouse.x - p.x, lighthouse.z - p.z) > 150
        ) {
            hints.set(
                'lighthouse',
                wayText(p.x, p.z, lighthouse.x, lighthouse.z, '').replace(
                    'a good walk to',
                    'far to'
                )
            )
        }
        const summit = mark('summit')
        if (summit && Math.hypot(summit.x - p.x, summit.z - p.z) > 150) {
            hints.set(
                'summit',
                wayText(p.x, p.z, summit.x, summit.z, '').replace(
                    'a good walk to',
                    'up the hill to'
                )
            )
        }
        if (islandGreen) {
            hints.set(
                'islandGreen',
                `hole ${islandGreen.number} (${islandGreen.name})`
            )
        }
    }

    function nearestOf(
        list: readonly { position: { x: number; z: number } }[],
        p: SimPerson
    ): { x: number; z: number } | undefined {
        let best: { x: number; z: number } | undefined
        let bestD = Infinity
        for (const v of list) {
            const d = Math.hypot(v.position.x - p.x, v.position.z - p.z)
            if (d < bestD) {
                bestD = d
                best = v.position
            }
        }
        return best
    }

    /** The hole for a golf tip: the hole of a golfer, or a tee near by. */
    function tipHole(p: SimPerson): number {
        const g = golfers.of(p)
        if (g) {
            return island.holes[golfers.groupOf(g).hole]?.number ?? 0
        }
        let best = 0
        let bestD = 160
        for (const h of island.holes) {
            const d = Math.hypot(h.hole.tee.x - p.x, h.hole.tee.z - p.z)
            if (d < bestD) {
                bestD = d
                best = h.number
            }
        }
        return best
    }

    function canTalk(p: SimPerson): boolean {
        return (
            p.shown &&
            p.pose !== POSE.address &&
            p.pose !== POSE.swing &&
            p.pose !== POSE.putt &&
            p.pose !== POSE.pickup
        )
    }

    const SUBTITLES: Record<string, string> = {
        walk: 'On a walk',
        jog: 'Out for a run',
        bench: 'On a bench',
        cafe: 'At the cafe',
        beach: 'On the beach',
        swim: 'In the water',
        fishing: 'Fishing',
        market: 'At the market',
        shop: 'At a shop window',
        viewpoint: 'Looks at the view',
        chat: 'In a chat',
        'golf-tee': 'On the tee',
        'golf-wait': 'Waits to play',
        'golf-green': 'On the green',
        'golf-walk': 'Plays a round',
    }
    let candidate: SimPerson | null = null
    const prompt: Prompt = {
        id: 'talk',
        title: '',
        subtitle: '',
        action: 'Talk',
        priority: PRIORITY.talk,
        distance: 0,
        run() {
            if (candidate) {
                life.talk(candidate.index)
            }
        },
    }

    /** The person in front of the player, in reach and in view. */
    function provider(ctx: InteractContext): Prompt | null {
        if (ctx.riding !== null) {
            candidate = null
            return null
        }
        let found: SimPerson | null = null
        let best = Infinity
        for (let i = 0; i < everybody.length; i++) {
            const p = everybody[i]
            const dx = p.x - ctx.x
            const dz = p.z - ctx.z
            if (dx > TALK_KEEP || dx < -TALK_KEEP) {
                continue
            }
            // The prompt on show stays a little longer and wider.
            const shown = candidate === p && ctx.isCurrent(prompt.id)
            const d = Math.hypot(dx, dz)
            if (d > (shown ? TALK_KEEP : TALK_RANGE) || !canTalk(p)) {
                continue
            }
            // In view: near the middle of the screen. Very near people
            // count in a wider angle.
            const off = Math.abs(wrapAngle(Math.atan2(dz, dx) - ctx.yaw))
            if (off > (shown ? TALK_VIEW + 0.3 : TALK_VIEW) && d > 0.9) {
                continue
            }
            // Keep the person on show against a rival who is a bit nearer.
            const score = shown ? d - 0.5 : d
            if (score < best) {
                best = score
                found = p
            }
        }
        candidate = found
        // While this person speaks, the bubble is on show: no prompt card
        // under it. It comes back when the speech ends.
        if (!found || speech?.person === found.index) {
            return null
        }
        prompt.id = `talk:${found.index}`
        prompt.title = found.title
        prompt.subtitle = SUBTITLES[found.doing] ?? ''
        prompt.distance = Math.hypot(found.x - ctx.x, found.z - ctx.z)
        return prompt
    }

    // --- Sound -------------------------------------------------------------------------
    let crowdTimer = 0
    let laughTimer = 6

    function soundStep(dt: number): void {
        crowdTimer -= dt
        if (crowdTimer > 0 || !sound) {
            return
        }
        const step = 0.3 - crowdTimer
        crowdTimer = 0.3
        if (!hasPlayer || playerMode === 'none') {
            sound.setCrowd(0)
            return
        }
        let sum = 0
        let talkers = 0
        for (const c of citizens.list) {
            const p = c.p
            const d = Math.hypot(p.x - playerActor.x, p.z - playerActor.z)
            if (d >= CROWD_RANGE) {
                continue
            }
            const w = 1 - d / CROWD_RANGE
            const lively =
                p.pose === POSE.chat ||
                p.pose === POSE.eat ||
                p.pose === POSE.browse
            sum += w * w * (lively ? 1 : 0.4)
            if (lively && d < 30) {
                talkers++
            }
        }
        const level = 1 - Math.exp(-sum / 3)
        sound.setCrowd(level)
        laughTimer -= step
        if (laughTimer <= 0) {
            laughTimer = 9 + rand() * 22
            if (talkers >= 2) {
                sound.laugh(Math.min(1, 0.35 + level * 0.6))
            }
        }
    }

    const vehicleActors: LifeActor[] = []
    let lastX = 0
    let lastZ = 0

    const life: Life = {
        people: everybody,
        balls,
        net,
        citizens,
        golfers,
        get speech() {
            return speech
        },
        update(dt, player, vehicles = NO_VEHICLES) {
            if (!(dt > 0)) {
                return
            }
            const step = dt > 0.1 ? 0.1 : dt
            hasPlayer = player !== null
            if (player) {
                playerMode = player.mode
                const jump = Math.hypot(player.x - lastX, player.z - lastZ)
                // A jump is fast travel, not a speed.
                const inv = jump < 4 ? 1 / step : 0
                playerActor.vx = (player.x - lastX) * inv
                playerActor.vz = (player.z - lastZ) * inv
                playerActor.x = lastX = player.x
                playerActor.z = lastZ = player.z
            }
            // The vehicles as bodies; the list grows only when needed.
            while (vehicleActors.length < vehicles.length) {
                vehicleActors.push({ x: 0, z: 0, vx: 0, vz: 0, radius: 1.3 })
            }
            vehicleActors.length = vehicles.length
            for (let i = 0; i < vehicles.length; i++) {
                const v = vehicles[i]
                const a = vehicleActors[i]
                a.x = v.pose.x
                a.z = v.pose.z
                // A jetski or the seaplane is on the water or in the air:
                // no danger, and far from the paths.
                const land = v.kind !== 'jetski' && v.kind !== 'plane'
                a.radius = land ? (v.kind === 'bike' ? 0.8 : 1.3) : 0
                a.vx = land ? Math.cos(v.pose.heading) * v.speed : 0
                a.vz = land ? Math.sin(v.pose.heading) * v.speed : 0
            }
            // People walk around a player on foot and wait for a golfer;
            // in a vehicle the player is one of the vehicles.
            const body =
                player && (playerMode === 'walk' || playerMode === 'golf')
                    ? playerActor
                    : null
            crowd.rebuild(everybody)
            citizens.update(step, body, vehicleActors)
            golfers.update(
                step,
                player && playerMode !== 'none' ? playerActor : null,
                vehicleActors
            )
            if (speech) {
                speech.left -= step
                const p = everybody[speech.person]
                const away =
                    !player ||
                    playerMode !== 'walk' ||
                    Math.hypot(p.x - player.x, p.z - player.z) > TALK_LEAVE
                if (speech.left <= 0 || away) {
                    life.endTalk()
                }
            }
            soundStep(step)
        },
        provider,
        talk(index) {
            const p = everybody[index]
            if (!p || !canTalk(p)) {
                return null
            }
            if (speech && speech.person !== index) {
                life.endTalk()
            }
            fillHints(p)
            const lines = picker.pick(
                {
                    role: p.role,
                    doing: p.doing,
                    near: nearestLandmark(p.x, p.z, 170)?.id ?? '',
                    hints,
                    hole: tipHole(p),
                },
                index
            )
            if (lines.length === 0) {
                return null
            }
            let chars = 0
            for (const l of lines) {
                chars += l.length
            }
            const left = 2.6 + chars * 0.055
            p.talk = left + 0.4
            p.gesture = GESTURE.talk
            p.gestureTime = 0
            p.looking = true
            p.lookX = playerActor.x
            p.lookZ = playerActor.z
            speech = {
                person: index,
                title: p.title,
                lines,
                left,
                serial: ++serial,
            }
            return speech
        },
        endTalk() {
            if (!speech) {
                return
            }
            const p = everybody[speech.person]
            // The person goes on after a short moment.
            p.talk = Math.min(p.talk, 0.5)
            speech = null
        },
        setPlayerHole(index) {
            golfers.setPlayerHole(index)
        },
        setSound(s) {
            sound = s
        },
    }
    return life
}
