// The vehicles of the island: the registry that the game flow uses. It
// makes one vehicle for each spot of `island.vehicles` (golf carts, bikes,
// jetskis, the seaplane), the obstacles that they are for each other and
// for the walker, and one view for each kind.
//
// To add a kind: write its physics as a Vehicle (types.ts), add its view
// numbers (view.ts), and make it in `add` below.
import type { IslandData, VehicleKind } from '../../shared/island'
import {
    type Cart,
    type CartView,
    createCart,
    createCartView,
    createCartWorld,
    createCarts,
    withCarts,
} from '../cart'
import type { MutablePoint, Obstacles } from '../walk'
import {
    BIKE_BODY_RADIUS,
    BIKE_RACK_RADIUS,
    type Bike,
    createBike,
} from './bike'
import { type Jetski, createJetski } from './jetski'
import { type Plane, createAirObstacles, createPlane } from './plane'
import type { Vehicle, VehicleGround, VehicleView } from './types'
import { VIEW_PARAMS, createRideView } from './view'

export * from './types'
export * from './bike'
export * from './jetski'
export * from './plane'
export * from './view'
export * from './exit'

/** The name of a kind and the label of its action, for the prompts. */
export const VEHICLE_NAMES: Record<
    VehicleKind,
    { title: string; action: string; exit: string }
> = {
    cart: { title: 'Golf cart', action: 'Drive', exit: 'Exit the cart' },
    bike: { title: 'Rental bike', action: 'Ride', exit: 'Get off the bike' },
    jetski: { title: 'Jetski', action: 'Ride', exit: 'Get off the jetski' },
    plane: { title: 'Seaplane', action: 'Fly', exit: 'Leave the seaplane' },
}

export interface VehicleSystem {
    /** Every vehicle. The index of a vehicle never changes. */
    readonly list: readonly Vehicle[]
    /** The golf carts (they are also in `list`). */
    readonly carts: readonly Cart[]
    /** One view for each kind. */
    readonly views: Record<VehicleKind, VehicleView> & { cart: CartView }
    /** The static obstacles and the vehicles, for the walker. */
    readonly walkObstacles: Obstacles
    /** Make one more vehicle (the debug hook). */
    add(kind: VehicleKind, x: number, z: number, heading: number): Vehicle
    /** Index of the nearest vehicle within its enter range of (x, z), or
     *  -1. `held` is the index of the vehicle of the current prompt: it
     *  stays until its leave range. */
    nearest(x: number, z: number, held: number): number
}

/** The base obstacles and a circle for each item of `list` (not `skip`).
 *  The queries do not allocate. */
export function withCircles(
    base: Obstacles,
    list: readonly { pose: { x: number; z: number } }[],
    r: number,
    skip: { self: unknown } = { self: null }
): Obstacles {
    const probe: MutablePoint = { x: 0, z: 0 }
    function push(radius: number, out: MutablePoint): boolean {
        let moved = false
        const min = r + radius
        for (let i = 0; i < list.length; i++) {
            const item = list[i]
            if (item === skip.self) {
                continue
            }
            const dx = out.x - item.pose.x
            const dz = out.z - item.pose.z
            const d2 = dx * dx + dz * dz
            if (d2 >= min * min) {
                continue
            }
            const d = Math.sqrt(d2)
            if (d < 1e-6) {
                out.x = item.pose.x + min
            } else {
                out.x = item.pose.x + (dx * min) / d
                out.z = item.pose.z + (dz * min) / d
            }
            moved = true
        }
        return moved
    }
    return {
        circleCount: base.circleCount,
        boxCount: base.boxCount,
        pushOut(x, z, radius, out) {
            base.pushOut(x, z, radius, out)
            push(radius, out)
        },
        hits(x, z, radius) {
            if (base.hits(x, z, radius)) {
                return true
            }
            probe.x = x
            probe.z = z
            return push(radius, probe)
        },
    }
}

export function createVehicleSystem(
    island: IslandData,
    ground: VehicleGround,
    staticObstacles: Obstacles,
    opts: { touch?: boolean } = {}
): VehicleSystem {
    const list: Vehicle[] = []
    const bikes: Bike[] = []
    const tees = island.holes.map((h) => h.teeBox)
    // Carts keep away from the parked bikes; a bike keeps away from the
    // carts and the other bikes; the walker from both.
    const cartWorld = createCartWorld(
        island,
        ground,
        withCircles(staticObstacles, bikes, BIKE_BODY_RADIUS)
    )
    const carts = createCarts(island, cartWorld)
    list.push(...carts)
    const withCartsToo = withCarts(staticObstacles, carts)
    const walkObstacles = withCircles(withCartsToo, bikes, BIKE_BODY_RADIUS)
    const sea = { ground, bounds: island.bounds }
    const air = createAirObstacles(island.trees, island.buildings)
    let made = 0

    function add(
        kind: VehicleKind,
        x: number,
        z: number,
        heading: number
    ): Vehicle {
        const start = { x, z, heading, variant: (made++ * 0.618) % 1 }
        let v: Vehicle
        if (kind === 'cart') {
            const cart = createCart(cartWorld, start)
            cartWorld.carts.push(cart)
            v = cart
        } else if (kind === 'bike') {
            const skip = { self: null as unknown }
            const bike: Bike = createBike(
                {
                    ground,
                    obstacles: withCircles(
                        withCartsToo,
                        bikes,
                        BIKE_RACK_RADIUS,
                        skip
                    ),
                    tees,
                },
                start
            )
            skip.self = bike
            bikes.push(bike)
            v = bike
        } else if (kind === 'jetski') {
            const jetski: Jetski = createJetski(sea, start)
            v = jetski
        } else {
            const plane: Plane = createPlane({ ...sea, air }, start)
            v = plane
        }
        list.push(v)
        return v
    }

    for (const spot of island.vehicles) {
        if (spot.kind !== 'cart') {
            add(spot.kind, spot.position.x, spot.position.z, spot.heading)
        }
    }

    const cartView = createCartView(ground)
    // On a phone the seated view is mostly canopy and steering wheel, so
    // touch devices start in the chase view (the View button switches).
    cartView.chase = opts.touch === true
    const bikeView = createRideView(ground, {
        ...VIEW_PARAMS.bike,
        chase: opts.touch === true,
    })
    const views = {
        cart: cartView,
        bike: bikeView,
        jetski: createRideView(ground, VIEW_PARAMS.jetski),
        plane: createRideView(ground, VIEW_PARAMS.plane),
    }

    return {
        list,
        carts,
        views,
        walkObstacles,
        add,
        nearest(x, z, held) {
            let best = -1
            let bestD = Infinity
            for (let i = 0; i < list.length; i++) {
                const v = list[i]
                const range = i === held ? v.leaveRange : v.enterRange
                const dx = v.pose.x - x
                const dz = v.pose.z - z
                const d = dx * dx + dz * dz
                if (d <= range * range && d < bestD) {
                    bestD = d
                    best = i
                }
            }
            return best
        },
    }
}
