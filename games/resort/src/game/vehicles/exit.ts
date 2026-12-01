// Exit spots: where the rider stands after the exit from a vehicle. The
// search runs once per exit, so it can allocate.
import { WALKER_RADIUS, type WalkWorld } from '../walk'
import { DECK_LIFT, type VehicleGround, type VehiclePose } from './types'

export interface ExitRules {
    /** First tries, in the frame of the vehicle: metres along the heading
     *  and metres to the left. */
    tries: readonly (readonly [along: number, left: number])[]
    /** Then rings from `ringFrom` to `ringTo` around the centre, in m. */
    ringFrom: number
    ringTo: number
    /** The spot can be this much higher or lower than `level`, in m. */
    step: number
    /** The height that the step is measured from. Default: pose.y. */
    level?: number
    /** 'dry': land or a deck, not in water. 'deck': only a deck. 'wade':
     *  water that a walker can stand in (not a deck, not dry land higher
     *  than 0.3 m). 'any': every walkable spot. */
    accept: 'dry' | 'deck' | 'wade' | 'any'
}

/** The first spot that follows the rules, or null. */
export function findExit(
    pose: VehiclePose,
    world: WalkWorld,
    ground: VehicleGround,
    rules: ExitRules
): { x: number; z: number } | null {
    const fx = Math.cos(pose.heading)
    const fz = Math.sin(pose.heading)
    // The left of the heading.
    const lx = fz
    const lz = -fx
    const level = rules.level ?? pose.y
    const ok = (x: number, z: number): boolean => {
        const h = world.ground.walkHeight(x, z)
        if (h === null || Math.abs(h - level) > rules.step) {
            return false
        }
        if (world.obstacles.hits(x, z, WALKER_RADIUS)) {
            return false
        }
        const deck = h - ground.height(x, z) > DECK_LIFT
        const s = ground.surface(x, z)
        const wet = !deck && (h < 0 || s === 'water' || s === 'sea')
        switch (rules.accept) {
            case 'any':
                return true
            case 'deck':
                return deck
            case 'dry':
                return !wet
            case 'wade':
                return !deck && h <= 0.3
        }
    }
    for (const [along, left] of rules.tries) {
        const x = pose.x + fx * along + lx * left
        const z = pose.z + fz * along + lz * left
        if (ok(x, z)) {
            return { x, z }
        }
    }
    for (let r = rules.ringFrom; r <= rules.ringTo + 1e-6; r += 0.5) {
        const n = Math.max(10, Math.round(r * 5))
        for (let i = 0; i < n; i++) {
            // Start on the left, then go around to both sides in turn.
            const k = Math.ceil(i / 2) * (i % 2 === 0 ? 1 : -1)
            const a = pose.heading - Math.PI / 2 + (k / n) * Math.PI * 2
            const x = pose.x + Math.cos(a) * r
            const z = pose.z + Math.sin(a) * r
            if (ok(x, z)) {
                return { x, z }
            }
        }
    }
    return null
}
