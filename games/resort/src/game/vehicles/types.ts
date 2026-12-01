// The vehicle contract: one interface for every thing that the player can
// ride (a golf cart, a bike, a jetski, the seaplane). The game flow talks
// only to this interface; each kind has its own physics file. No DOM and no
// rendering.
//
// - `step(dt, intent)` moves the vehicle by one frame. It does not allocate.
// - `pose` is the same object for the whole life of the vehicle. The
//   renderer and the map read it. A kind can add fields to its pose.
// - `hud` holds the readouts for the explore HUD, `sound` the values for
//   the audio. Both are the same object every frame.
// - `exitState()` and `exitSpot()` tell the flow if and where the rider can
//   get out. A vehicle keeps its place for the session.
//
// Headings are atan2(dz, dx). The right of a heading (fx, fz) is (-fz, fx).
import type { IslandGround } from '../../island'
import type { VehicleKind } from '../../shared/island'
import type { WalkWorld } from '../walk'

export type { VehicleKind }

/** What the rider asks for in one frame. */
export interface DriveIntent {
    /** +1 = full forward, -1 = brake and then reverse. For the seaplane:
     *  the rate of the throttle lever (+1 = open, -1 = close). */
    throttle: number
    /** +1 = full right, -1 = full left. For the seaplane: the roll in the
     *  air and the rudder on the water. */
    steer: number
    /** The handbrake (the seaplane: close the throttle fast). */
    brake: boolean
    /** Look change since the last frame, in rad (as WalkIntent). */
    yaw: number
    pitch: number
}

export interface VehicleIntent extends DriveIntent {
    /** The seaplane only: +1 = full climb, -1 = full dive. */
    elevator: number
}

export function createIntent(): VehicleIntent {
    return {
        throttle: 0,
        steer: 0,
        brake: false,
        yaw: 0,
        pitch: 0,
        elevator: 0,
    }
}

/** Where a vehicle is, for the renderer and the map. */
export interface VehiclePose {
    /** Centre of the vehicle on the ground or on the water. */
    x: number
    y: number
    z: number
    /** Heading atan2(dz, dx) of the front. */
    heading: number
    /** Nose up > 0, in rad. */
    pitch: number
    /** Left side up > 0, in rad (a right turn leans to the right). */
    roll: number
    /** Angle of the front wheel or the handlebar, to the right > 0, in
     *  rad. */
    steer: number
    /** How far the wheels (or the propeller) have turned, in rad. */
    spin: number
    /** Free number for the body colour, 0..1. */
    variant: number
}

/** Readouts for the explore HUD. NaN = not shown for this vehicle. */
export interface VehicleHud {
    speedKmh: number
    /** Height above the sea, in m. */
    altitude: number
    /** Throttle lever, 0..1. */
    throttle: number
}

/** Values for the sound of the vehicle, each 0..1. */
export interface VehicleSound {
    /** The motor or the drive: its pitch and level follow this value. */
    drive: number
    /** The noise of the ground or the water under the vehicle. */
    rush: number
    /** A third voice: the chain of the bike, the wind on the seaplane. */
    extra: number
    /** Counts the bumps and splashes; a change means a new one. */
    bumps: number
    /** Strength of the last bump, 0..1. */
    bumpStrength: number
}

/** 'ready': the rider can get out now. 'moving': the vehicle must brake
 *  first (the flow brakes it). 'no': not possible here (see exitHint). */
export type ExitState = 'ready' | 'moving' | 'no'

export type VehicleGround = Pick<
    IslandGround,
    'walkHeight' | 'surface' | 'height'
>

export interface Vehicle<P extends VehiclePose = VehiclePose> {
    readonly kind: VehicleKind
    readonly pose: P
    /** Speed along the heading, in m/s (reverse < 0). */
    readonly speed: number
    /** The real speed over the ground, in m/s. */
    readonly groundSpeed: number
    /** The surface under the vehicle ('deck', 'air' or an island surface). */
    readonly surface: string
    /** True when the last move was blocked or turned to slide. */
    readonly blocked: boolean
    readonly hud: VehicleHud
    readonly sound: VehicleSound
    /** The player can get in from this distance to the centre, in m, and
     *  the prompt stays until `leaveRange`. */
    readonly enterRange: number
    readonly leaveRange: number
    /** Counts the ends of a trip that put the vehicle back at its start (a
     *  seaplane that touched the land). The flow shows a fade for it. */
    readonly resets: number
    /** Move by one frame. Does not allocate. */
    step(dt: number, intent: VehicleIntent): void
    /** True when the vehicle can stand at this pose. */
    fits(x: number, z: number, heading: number): boolean
    /** Put the vehicle there at once, at rest. */
    place(x: number, z: number, heading: number): void
    /** Stop at once. */
    halt(): void
    /** Put the vehicle back at its start place, at rest. */
    reset(): void
    /** Set the throttle lever (0..1) at once. Only the seaplane has one. */
    setThrottle?(value: number): void
    /** A short message for the rider while it is not '' (the seaplane
     *  turns back to the island). The flow shows it when it changes. */
    readonly notice?: string
    exitState(): ExitState
    /** Why the rider cannot get out (for a short message), or ''. */
    readonly exitHint: string
    /**
     * Where the rider stands after the exit: a free and dry spot (shallow
     * water only where the vehicle is on the water). null when there is no
     * spot here. `world` is the walk world with the vehicles as obstacles.
     */
    exitSpot(world: WalkWorld): { x: number; z: number } | null
}

/** The view from a vehicle: a seated (or cockpit) view and a chase view. */
export interface VehicleView {
    /** The eye. The same object every frame. */
    readonly eye: { x: number; y: number; z: number }
    /** View heading atan2(dz, dx), pitch and roll, in rad. */
    readonly yaw: number
    readonly pitch: number
    /** Roll of the camera about its view axis (the horizon tilts), in rad. */
    readonly roll: number
    /** True for the chase view, false for the seated view. */
    chase: boolean
    /** Go to the view of this vehicle at once (when the rider gets in). */
    snap(vehicle: Vehicle): void
    /** Follow the vehicle by one frame. `yaw` and `pitch` are the look
     *  change of the frame. Does not allocate. */
    update(dt: number, vehicle: Vehicle, yaw: number, pitch: number): void
}

export function wrapAngle(a: number): number {
    const t = Math.PI * 2
    return a - t * Math.floor((a + Math.PI) / t)
}

export function clamp(v: number, lo: number, hi: number): number {
    return v < lo ? lo : v > hi ? hi : v
}

/** Move `v` toward `target` by at most `step`. */
export function approach(v: number, target: number, step: number): number {
    return v < target ? Math.min(target, v + step) : Math.max(target, v - step)
}

/** A deck is this much above the terrain, at least, in m. */
export const DECK_LIFT = 0.12

/** True where (x, z) is on a deck (a pier, a bridge, a terrace). */
export function onDeck(ground: VehicleGround, x: number, z: number): boolean {
    const h = ground.walkHeight(x, z)
    return h !== null && h - ground.height(x, z) > DECK_LIFT
}

/**
 * Depth of the sea at (x, z), in m: above 0 where a boat can float. 0 on
 * land, on the inland water (ponds and the lagoon) and under a deck.
 */
export function seaDepth(ground: VehicleGround, x: number, z: number): number {
    const h = ground.height(x, z)
    if (h >= 0 || ground.surface(x, z) === 'water') {
        return 0
    }
    const w = ground.walkHeight(x, z)
    if (w !== null && w - h > DECK_LIFT && w > 0) {
        // A deck over the water: posts and beams.
        return 0
    }
    return -h
}

/** The meshes of the vehicles (render/vehicles.ts), as the flow sees them.
 *  The golf carts are not in it: the renderer draws them (setCarts). */
export interface VehicleScene {
    /** Every vehicle of the game, in the order of the registry. The scene
     *  keeps the list and reads the poses each frame. Call it again when
     *  the list grows. */
    setVehicles(list: readonly Vehicle[]): void
    /** Index of the vehicle that the player rides (-1 on foot), and true
     *  when the view is the seated view (the rider is then not drawn). */
    setRider(index: number, seated: boolean): void
    /** Roll of the camera about its view axis, in rad (the right side
     *  down > 0). 0 on foot. */
    setCameraRoll(roll: number): void
}
