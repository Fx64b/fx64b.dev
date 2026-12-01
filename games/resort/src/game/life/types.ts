// The people of the island: the data that the simulation (game/life), the
// renderer (render/people.ts) and the talk bubble (ui/talk.ts) share.
// No Three.js and no DOM.
//
// Conventions as in the rest of the game: SI units, y is up, a heading is
// atan2(dz, dx).

/** What the body does. The renderer has one procedural pose for each. */
export const POSE = {
    stand: 0,
    walk: 1,
    /** Sit on a bench or a stool; `seat` is the height of the seat. */
    sit: 2,
    /** Sit and eat or drink (cafe). */
    eat: 3,
    /** Lie on the back; `seat` is the height of the towel or lounger. The
     *  feet point along the heading. */
    lie: 4,
    /** Stand in shallow water and move the arms. */
    swim: 5,
    /** Stand and hold a fishing rod. */
    fish: 6,
    /** Stand at a stall or a shop window and look at the goods. */
    browse: 7,
    /** Stand and look at the view. */
    view: 8,
    /** Stand and talk with the hands. */
    chat: 9,
    /** Golf: stand at the ball. */
    address: 10,
    /** Golf: a full swing. `poseTime` runs from 0 to SWING_TIME. */
    swing: 11,
    /** Golf: a putt stroke. `poseTime` runs from 0 to PUTT_TIME. */
    putt: 12,
    /** Bend down and pick something up (the ball from the cup). */
    pickup: 13,
} as const
export type PoseId = (typeof POSE)[keyof typeof POSE]

/** Length of the swing pose and the time of the hit in it, in s. */
export const SWING_TIME = 1.7
export const SWING_HIT = 0.95
export const PUTT_TIME = 1.5
export const PUTT_HIT = 0.85
export const PICKUP_TIME = 1.5

/** A short move of the arm on top of the pose. */
export const GESTURE = { none: 0, wave: 1, talk: 2 } as const
export type GestureId = (typeof GESTURE)[keyof typeof GESTURE]
export const WAVE_TIME = 1.8

/** A thing in the hands. */
export const PROP = { none: 0, rod: 1, club: 2, putter: 3 } as const
export type PropId = (typeof PROP)[keyof typeof PROP]

/** A thing under a person who sits or lies where the island has none. */
export const FURNITURE = { none: 0, stool: 1, towel: 2 } as const
export type FurnitureId = (typeof FURNITURE)[keyof typeof FURNITURE]

export type Role = 'guest' | 'local' | 'staff' | 'golfer' | 'child'

export const HAIR = { short: 0, long: 1, bun: 2, bald: 3 } as const
export const HAT = { none: 0, cap: 1, sun: 2 } as const
export const TOP = { tee: 0, sleeveless: 1, long: 2, bare: 3 } as const
export const BOTTOM = { shorts: 0, trousers: 1, skirt: 2, swim: 3 } as const

/** How one person looks. Colours are hex RGB. */
export interface Look {
    /** Body height as a part of 1.72 m (a child is about 0.7). */
    height: number
    /** Width of the body, 1 = normal. */
    build: number
    skin: number
    hair: number
    hairStyle: number
    hat: number
    hatColour: number
    top: number
    topStyle: number
    bottom: number
    bottomStyle: number
    shoes: number
}

/** One person, as the renderer and the talk system see it. The simulation
 *  changes these fields in place. */
export interface Person {
    readonly index: number
    readonly role: Role
    readonly look: Look
    /** Short text for the prompt card and the bubble, e.g. 'Golfer'. */
    title: string
    /** Feet position. */
    x: number
    y: number
    z: number
    heading: number
    /** Speed over the ground, in m/s. */
    speed: number
    pose: PoseId
    /** Time in the pose, in s. */
    poseTime: number
    /** Phase of the stride, in rad: one full turn is two steps. */
    stride: number
    /** Height of the seat or the towel above the feet, in m. */
    seat: number
    furniture: FurnitureId
    gesture: GestureId
    gestureTime: number
    prop: PropId
    /** The head turns to this point while `looking` is true. */
    looking: boolean
    lookX: number
    lookZ: number
    /** A fixed number of 0..1 for small differences in the motion. */
    readonly quirk: number
    /** False: not drawn (not used yet, for later). */
    shown: boolean
}

/** A golf ball of a golfer of the island. */
export interface LifeBall {
    x: number
    y: number
    z: number
    /** False: in the pocket or in the cup. */
    shown: boolean
    /** True while the ball moves (a trail follows it). */
    flying: boolean
    /** Counts the shots: a change starts a new trail. */
    shot: number
}

/** Something that people step aside for: the player or a vehicle. */
export interface LifeActor {
    x: number
    z: number
    /** Velocity over the ground, in m/s. */
    vx: number
    vz: number
    /** Radius of the body, in m. */
    radius: number
}

/** Sounds of the island life. The audio module can implement this. */
export interface LifeSoundSink {
    /** 0..1: how much crowd there is around the listener. */
    setCrowd(level: number): void
    /** A short laugh not far away; `gain` 0..1. */
    laugh(gain: number): void
    /** The click of a golf shot; `gain` 0..1 by the distance. */
    shot(gain: number): void
    /** "Fore!": a ball flies toward the player. */
    fore(gain: number): void
}

/** What a person says: one or two short lines. */
export interface Speech {
    person: number
    title: string
    lines: string[]
    /** Seconds until the bubble closes. */
    left: number
    /** Counts the speeches: a change is a new text. */
    serial: number
}

/** A small, fast PRNG (mulberry32). The same seed gives the same people. */
export function lifeRandom(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/** The angle a in (-pi, pi]. */
export function wrapAngle(a: number): number {
    const t = Math.PI * 2
    return a - t * Math.floor((a + Math.PI) / t)
}
