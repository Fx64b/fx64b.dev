// The views from a vehicle: a seated view at the head of the rider (the
// cockpit of the seaplane) and a chase view behind the vehicle. One model
// with numbers for each kind. The golf cart has its own view
// (game/cart.ts), with the same interface.
//
// - Seated: the eye sits at a fixed place in the frame of the vehicle and
//   moves with its pitch and roll. The view can take a part of the roll
//   (the horizon tilts in a turn).
// - Chase: behind and above the vehicle. The heading of the camera follows
//   the vehicle with a small delay, the height follows through a filter,
//   and the camera stays above the ground and the sea.
// - The look input (mouse or drag) turns the view; after a moment with no
//   input it goes back to forward.
//
// update() does not allocate.
import type { VehicleKind } from '../../shared/island'
import {
    type Vehicle,
    type VehicleGround,
    type VehicleView,
    approach,
    clamp,
    wrapAngle,
} from './types'

export interface ViewParams {
    /** The seat in the frame of the vehicle: forward, left and up, in m. */
    seatForward: number
    seatLeft: number
    seatUp: number
    /** The seated view looks down by this angle, in rad (down < 0). */
    seatPitch: number
    /** The part of the pitch and the roll of the vehicle that the seated
     *  view takes, 0..1. */
    pitchShare: number
    rollShare: number
    /** The chase view: distance behind, height above, and the height of
     *  the point that it looks at, in m. */
    chaseBack: number
    chaseUp: number
    chaseAimUp: number
    /** Time constants of the chase heading and height, in s. */
    chaseTau: number
    chaseHeightTau: number
    /** The part of the roll that the chase view takes, 0..1. */
    chaseRollShare: number
    /** True for the chase view at the start. */
    chase: boolean
}

export const VIEW_PARAMS: Record<Exclude<VehicleKind, 'cart'>, ViewParams> = {
    bike: {
        seatForward: -0.36,
        seatLeft: 0,
        seatUp: 1.58,
        seatPitch: -0.27,
        pitchShare: 0.6,
        rollShare: 0.5,
        chaseBack: 4.4,
        chaseUp: 2.1,
        chaseAimUp: 1.1,
        chaseTau: 0.22,
        chaseHeightTau: 0.18,
        chaseRollShare: 0,
        chase: false,
    },
    jetski: {
        seatForward: -0.25,
        seatLeft: 0,
        seatUp: 1.22,
        seatPitch: -0.1,
        pitchShare: 0.5,
        rollShare: 0.5,
        chaseBack: 7,
        chaseUp: 2.7,
        chaseAimUp: 0.9,
        chaseTau: 0.28,
        chaseHeightTau: 0.3,
        chaseRollShare: 0,
        chase: true,
    },
    plane: {
        seatForward: 0.5,
        seatLeft: 0.24,
        seatUp: 2.18,
        seatPitch: -0.06,
        pitchShare: 1,
        rollShare: 1,
        chaseBack: 15,
        chaseUp: 4.4,
        chaseAimUp: 1.6,
        chaseTau: 0.4,
        chaseHeightTau: 0.22,
        chaseRollShare: 0.3,
        chase: true,
    },
}

const LOOK_YAW = 2.6
const LOOK_UP = 0.6
const LOOK_DOWN = 0.6
const LOOK_WAIT = 1.1
const LOOK_TAU = 0.55
const VIEW_BLEND = 0.45

export function createRideView(
    ground: Pick<VehicleGround, 'walkHeight' | 'height'>,
    params: ViewParams
): VehicleView {
    const eye = { x: 0, y: 0, z: 0 }
    let yaw = 0
    let pitch = 0
    let roll = 0
    let chase = params.chase
    /** 0 = seated, 1 = chase. */
    let blend = chase ? 1 : 0
    let lookYaw = 0
    let lookPitch = 0
    let lookIdle = 0
    let chaseYaw = 0
    let chaseY = 0

    function floor(x: number, z: number): number {
        return Math.max(0, ground.walkHeight(x, z) ?? ground.height(x, z))
    }

    function update(dt: number, v: Vehicle, dYaw: number, dPitch: number) {
        const p = v.pose
        const d = Math.min(Math.max(dt, 0), 0.1)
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
        const sp = Math.sin(p.pitch)
        const cp = Math.cos(p.pitch)
        const sr = Math.sin(p.roll)
        const cr = Math.cos(p.roll)
        // Seated. The left of the heading is (fz, -fx). A roll moves the
        // seat to the low side; a pitch moves it along the heading.
        const side = params.seatLeft * cr + params.seatUp * -sr
        const up = params.seatUp * cr + params.seatLeft * sr
        const along = params.seatForward * cp - up * sp
        const sx = p.x + fx * along + fz * side
        const sz = p.z + fz * along - fx * side
        const sy = p.y + up * cp + params.seatForward * sp
        const seatYaw = p.heading + lookYaw
        const seatPitch =
            params.seatPitch + p.pitch * params.pitchShare + lookPitch
        const seatRoll = p.roll * params.rollShare

        // Chase.
        chaseYaw +=
            wrapAngle(p.heading - chaseYaw) *
            (1 - Math.exp(-d / params.chaseTau))
        const cy = chaseYaw + lookYaw
        const cx = p.x - Math.cos(cy) * params.chaseBack
        const cz = p.z - Math.sin(cy) * params.chaseBack
        const wantY = Math.max(p.y + params.chaseUp, floor(cx, cz) + 1)
        chaseY += (wantY - chaseY) * (1 - Math.exp(-d / params.chaseHeightTau))
        const ax = p.x + fx * 0.8 - cx
        const az = p.z + fz * 0.8 - cz
        const ay = p.y + params.chaseAimUp - chaseY
        const aimYaw = Math.atan2(az, ax)
        const aimPitch = Math.atan2(ay, Math.hypot(ax, az)) + lookPitch * 0.6
        const chaseRoll = p.roll * params.chaseRollShare

        eye.x = sx + (cx - sx) * e
        eye.y = sy + (chaseY - sy) * e
        eye.z = sz + (cz - sz) * e
        yaw = wrapAngle(seatYaw + wrapAngle(aimYaw - seatYaw) * e)
        pitch = seatPitch + (aimPitch - seatPitch) * e
        roll = seatRoll + (chaseRoll - seatRoll) * e
    }

    return {
        eye,
        get yaw() {
            return yaw
        },
        get pitch() {
            return pitch
        },
        get roll() {
            return roll
        },
        get chase() {
            return chase
        },
        set chase(v: boolean) {
            chase = v
        },
        snap(v) {
            blend = chase ? 1 : 0
            lookYaw = 0
            lookPitch = 0
            lookIdle = 0
            chaseYaw = v.pose.heading
            chaseY = v.pose.y + params.chaseUp
            update(0, v, 0, 0)
        },
        update,
    }
}
