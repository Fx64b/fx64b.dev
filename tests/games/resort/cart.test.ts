import { describe, expect, it } from 'vitest'

import {
    CART_MAX_GRADE,
    CART_MAX_STEER,
    CART_REVERSE_SPEED,
    CART_TOP_SPEED,
    type Cart,
    type CartWorld,
    type DriveIntent,
    cartTopSpeed,
    createCart,
    createCartView,
    createCartWorld,
    createCarts,
    exitSpot,
    nearestCart,
    parkNear,
    propHeading,
    tyreGrit,
    withCarts,
} from '../../../games/resort/src/game/cart'
import {
    WALKER_RADIUS,
    type WalkWorld,
    createWalkWorld,
    inTeeBox,
} from '../../../games/resort/src/game/walk'
import type { IslandGround } from '../../../games/resort/src/island'
import type { IslandSurfaceId } from '../../../games/resort/src/shared/island'
import { LAND, LAND_Y, PIER_Y, testGround, testIsland } from './islandFixture'

const DT = 1 / 60
const island = testIsland()
const ground = testGround()

function intent(throttle = 0, steer = 0, brake = false): DriveIntent {
    return { throttle, steer, brake, yaw: 0, pitch: 0 }
}

/** A world of the test island with no carts in it yet. */
function islandWorld(g: IslandGround = ground): {
    cart: CartWorld
    walk: WalkWorld
} {
    const base = createWalkWorld(island, g)
    const cart = createCartWorld(island, g, base.obstacles)
    return {
        cart,
        walk: { ...base, obstacles: withCarts(base.obstacles, cart.carts) },
    }
}

/** A plain world with no obstacles: only a ground. */
function plainWorld(g: Partial<IslandGround> = {}): CartWorld {
    const full: IslandGround = {
        height: () => 0,
        walkHeight: (x, z) => full.height(x, z),
        surface: () => 'grass',
        ...g,
    }
    return {
        ground: full,
        obstacles: {
            hits: () => false,
            pushOut(x, z, _r, out) {
                out.x = x
                out.z = z
            },
            circleCount: 0,
            boxCount: 0,
        },
        tees: [],
        carts: [],
    }
}

function run(cart: Cart, seconds: number, i: DriveIntent): void {
    for (let t = 0; t < seconds; t += DT) {
        cart.step(DT, i)
    }
}

describe('cart handling', () => {
    it('reaches the top speed of 50 km/h in about 4 s and holds it', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        let t = 0
        while (c.speed < CART_TOP_SPEED - 0.01 && t < 10) {
            c.step(DT, intent(1))
            t += DT
        }
        expect(CART_TOP_SPEED * 3.6).toBeCloseTo(50, 0)
        expect(t).toBeGreaterThan(3.6)
        expect(t).toBeLessThan(4.4)
        run(c, 3, intent(1))
        expect(c.speed).toBeCloseTo(CART_TOP_SPEED, 6)
        // Straight along the heading.
        expect(c.pose.z).toBeCloseTo(0, 6)
        expect(c.pose.x).toBeGreaterThan(30)
        // The wheels turn with the move.
        expect(c.pose.spin).not.toBe(0)
    })

    it('brakes from the top speed in about 2 s', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(c, 5, intent(1))
        const x0 = c.pose.x
        let t = 0
        while (c.speed > 0 && t < 10) {
            c.step(DT, intent(-1))
            t += DT
        }
        expect(t).toBeGreaterThan(1.7)
        expect(t).toBeLessThan(2.3)
        expect(c.pose.x - x0).toBeLessThan(16)

        // The handbrake is a little stronger.
        run(c, 5, intent(1))
        let h = 0
        while (c.speed > 0 && h < 10) {
            c.step(DT, intent(1, 0, true))
            h += DT
        }
        expect(h).toBeLessThan(t)
        expect(h).toBeGreaterThan(0.9)
    })

    it('coasts to a stop, and reverses slowly', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(c, 5, intent(1))
        let t = 0
        while (c.speed > 0 && t < 20) {
            c.step(DT, intent(0))
            t += DT
        }
        expect(t).toBeGreaterThan(3.5)
        expect(t).toBeLessThan(8)
        expect(c.speed).toBe(0)
        const x0 = c.pose.x
        run(c, 4, intent(-1))
        expect(c.speed).toBeCloseTo(-CART_REVERSE_SPEED, 6)
        expect(c.pose.x).toBeLessThan(x0 - 5)
        // The throttle first brakes a cart in reverse, then drives forward.
        run(c, 3, intent(1))
        expect(c.speed).toBeGreaterThan(5)
    })

    it('turns in a circle of about 3.5 m at low speed', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(c, 6, intent(0.3, 1))
        let minX = Infinity
        let maxX = -Infinity
        for (let i = 0; i < 900; i++) {
            c.step(DT, intent(0.3, 1))
            minX = Math.min(minX, c.pose.x)
            maxX = Math.max(maxX, c.pose.x)
        }
        const radius = (maxX - minX) / 2
        expect(radius).toBeGreaterThan(3.2)
        expect(radius).toBeLessThan(4)
        expect(c.pose.steer).toBeCloseTo(CART_MAX_STEER, 6)
    })

    it('steers less sharply at speed, and to the right for +1', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(c, 5, intent(1))
        const h0 = c.pose.heading
        run(c, 1, intent(1, 1))
        // +1 is right: the heading atan2(dz, dx) grows.
        expect(c.pose.heading).toBeGreaterThan(h0)
        expect(c.pose.steer).toBeGreaterThan(0.04)
        expect(c.pose.steer).toBeLessThan(CART_MAX_STEER / 4)
        // The side acceleration stays calm: v^2 / r below about 0.6 g. At
        // 50 km/h the turning circle has a radius of about 35 m.
        const r = 1.66 / Math.tan(c.pose.steer)
        expect((c.speed * c.speed) / r).toBeLessThan(6)
        expect(r).toBeGreaterThan(32)
        expect(r).toBeLessThan(40)
        // The body leans only a little, and the lean has no overshoot.
        expect(Math.abs(c.pose.roll)).toBeLessThan(0.06)
        // The steering is not sudden at speed: full lock takes about
        // 0.23 s, so after 0.1 s the wheels are not yet half way.
        const d = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(d, 6, intent(1))
        run(d, 0.1, intent(1, 1))
        expect(d.pose.steer).toBeLessThan(c.pose.steer * 0.55)
        expect(d.pose.steer).toBeGreaterThan(0)
        // The body leans out of the turn (the left side goes down).
        expect(c.pose.roll).toBeLessThan(-0.01)
        run(c, 1, intent(1, -1))
        expect(c.pose.steer).toBeLessThan(-0.04)
    })

    it('ignores a zero or a bad time step, and limits a long one', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        c.step(0, intent(1))
        c.step(NaN, intent(1))
        expect(c.speed).toBe(0)
        c.step(5, intent(1))
        expect(c.speed).toBeLessThan(0.6)
    })
})

describe('cart surfaces', () => {
    const bands: [number, IslandSurfaceId][] = [
        [0, 'path'],
        [200, 'rough'],
        [400, 'beach'],
        [600, 'forest'],
    ]
    const world = plainWorld({
        surface: (x) => {
            let s: IslandSurfaceId = 'grass'
            for (const [from, id] of bands) {
                if (x >= from) {
                    s = id
                }
            }
            return s
        },
    })

    it('has its top speed on paths and lawn, and is slower elsewhere', () => {
        expect(cartTopSpeed('path')).toBe(CART_TOP_SPEED)
        expect(cartTopSpeed('paved')).toBe(CART_TOP_SPEED)
        expect(cartTopSpeed('grass')).toBe(CART_TOP_SPEED)
        expect(cartTopSpeed('fairway')).toBe(CART_TOP_SPEED)
        expect(cartTopSpeed('deck')).toBe(CART_TOP_SPEED)
        for (const s of ['rough', 'beach', 'forest', 'bunker'] as const) {
            expect(cartTopSpeed(s)).toBeLessThan(CART_TOP_SPEED - 2)
        }
        expect(tyreGrit('path')).toBeGreaterThan(tyreGrit('paved'))
        expect(tyreGrit('beach')).toBeGreaterThan(tyreGrit('grass'))
    })

    it('slows down when it leaves the path', () => {
        const c = createCart(world, { x: -100, z: 0, heading: 0 })
        const seen = new Map<string, number>()
        for (let i = 0; i < 60 * 200 && c.pose.x < 780; i++) {
            c.step(DT, intent(1))
            // Well inside each band of 200 m.
            if (Math.abs((((c.pose.x % 200) + 200) % 200) - 150) < 2) {
                seen.set(c.surface, c.speed)
            }
        }
        expect(seen.get('grass')).toBeCloseTo(13.9, 3)
        expect(seen.get('path')).toBeCloseTo(13.9, 3)
        expect(seen.get('rough')).toBeCloseTo(10, 3)
        expect(seen.get('beach')).toBeCloseTo(7.7, 3)
        expect(seen.get('forest')).toBeCloseTo(8.5, 3)
    })
})

describe('cart limits', () => {
    it('stops softly at the sea and never drives into it', () => {
        const { cart: world } = islandWorld()
        const c = createCart(world, { x: 100, z: 100, heading: 0 })
        let hit = -1
        let after = Infinity
        for (let i = 0; i < 60 * 12; i++) {
            c.step(DT, intent(1))
            // The sea starts at 150: all of the cart stays on the land.
            expect(c.pose.x).toBeLessThan(LAND - 0.45)
            expect(ground.walkHeight(c.pose.x, c.pose.z)).toBe(LAND_Y)
            if (hit < 0 && c.blocked) {
                hit = i
                expect(c.speed).toBeGreaterThan(4)
                expect(c.pose.x).toBeGreaterThan(146)
            }
            if (hit >= 0 && i === hit + 30) {
                after = c.groundSpeed
            }
        }
        expect(hit).toBeGreaterThan(0)
        // Half a second later the cart only creeps along the edge.
        expect(after).toBeLessThan(1)
        expect(c.pose.y).toBeCloseTo(LAND_Y, 3)
    })

    it('slides along the shore when it comes at an angle', () => {
        const { cart: world } = islandWorld()
        const c = createCart(world, { x: 120, z: 0, heading: 0.5 })
        let maxX = 0
        for (let i = 0; i < 60 * 12; i++) {
            c.step(DT, intent(1))
            maxX = Math.max(maxX, c.pose.x)
        }
        expect(maxX).toBeLessThan(LAND)
        // It went on along the shore, and its heading turned that way.
        expect(c.pose.z).toBeGreaterThan(35)
        expect(Math.sin(c.pose.heading)).toBeGreaterThan(0.99)
        // The beach of the test island: 5 m/s.
        expect(c.speed).toBeGreaterThan(4.9)
    })

    it('does not drive onto a green, and slides along its edge', () => {
        const green = (x: number, z: number) =>
            Math.hypot(x - 40, z) < 12 ? 'green' : 'grass'
        const world = plainWorld({ surface: green })
        // Straight at the middle: it stops in front of the green.
        const a = createCart(world, { x: 0, z: 0, heading: 0 })
        // Off the middle: it slides around the green.
        const b = createCart(world, { x: 0, z: 7, heading: 0 })
        for (const c of [a, b]) {
            for (let i = 0; i < 60 * 14; i++) {
                c.step(DT, intent(1))
                const p = c.pose
                // No wheel is ever on the green.
                for (const sx of [-1, 1]) {
                    for (const sz of [-1, 1]) {
                        const wx =
                            p.x +
                            Math.cos(p.heading) * 0.83 * sz -
                            Math.sin(p.heading) * 0.5 * sx
                        const wz =
                            p.z +
                            Math.sin(p.heading) * 0.83 * sz +
                            Math.cos(p.heading) * 0.5 * sx
                        expect(Math.hypot(wx - 40, wz)).toBeGreaterThan(12)
                    }
                }
            }
        }
        expect(b.pose.x).toBeGreaterThan(60)
        expect(a.fits(40, 0, 0)).toBe(false)
        expect(a.fits(40, 20, 0)).toBe(true)
    })

    it('does not drive onto a tee box', () => {
        const { cart: world } = islandWorld()
        const box = island.holes[0].teeBox
        const from = {
            x: box.center.x - Math.cos(box.heading) * 25,
            z: box.center.z - Math.sin(box.heading) * 25,
        }
        const c = createCart(world, { ...from, heading: box.heading })
        for (let i = 0; i < 60 * 8; i++) {
            c.step(DT, intent(0.6))
            expect(inTeeBox(box, c.pose.x, c.pose.z)).toBe(false)
        }
        expect(c.fits(box.center.x, box.center.z, 0)).toBe(false)
    })

    it('climbs a 20% slope and not a 40% slope', () => {
        const ramp = (grade: number) =>
            plainWorld({ height: (x) => Math.max(0, x) * grade })
        const easy = createCart(ramp(0.2), { x: -20, z: 0, heading: 0 })
        run(easy, 10, intent(1))
        expect(easy.pose.x).toBeGreaterThan(40)
        expect(easy.pose.pitch).toBeCloseTo(Math.atan(0.2), 2)

        const steep = createCart(ramp(0.4), { x: -20, z: 0, heading: 0 })
        run(steep, 10, intent(1))
        // The front wheels are at the foot of the slope.
        expect(steep.pose.x).toBeLessThan(1.5)
        expect(steep.fits(10, 0, 0)).toBe(false)
        expect(steep.fits(10, 0, Math.PI)).toBe(false)
        // The ground is too steep in every direction of the cart.
        expect(steep.fits(10, 0, Math.PI / 2)).toBe(false)
        expect(steep.fits(10, 0, 0.8)).toBe(false)
        expect(CART_MAX_GRADE).toBeCloseTo(0.3, 6)
        // It can come back down the slope that it climbed.
        const back = createCart(ramp(0.28), { x: 30, z: 0, heading: 0 })
        run(back, 6, intent(-1))
        expect(back.pose.x).toBeLessThan(15)
    })

    it('does not climb the cliff of the island', () => {
        const { cart: world } = islandWorld()
        const c = createCart(world, { x: 30, z: 5, heading: 0 })
        run(c, 8, intent(1))
        expect(c.pose.x).toBeLessThan(60)
        expect(c.pose.y).toBeLessThan(LAND_Y + 0.3)
    })

    it('stops softly at a building and stays out of it', () => {
        const { cart: world, walk } = islandWorld()
        // The house is at (15, -12), 10 x 8 m, turned 0.5 rad.
        const c = createCart(world, { x: -20, z: -12, heading: 0 })
        let before = 0
        let touched = false
        let lowest = Infinity
        for (let i = 0; i < 60 * 8; i++) {
            before = Math.max(before, c.speed)
            c.step(DT, intent(1))
            touched ||= c.blocked
            lowest = Math.min(lowest, c.speed)
            const p = c.pose
            expect(ground.walkHeight(p.x, p.z)).not.toBe(null)
            for (const k of [-0.6, 0, 0.6]) {
                expect(
                    walk.obstacles.hits(
                        p.x + Math.cos(p.heading) * k,
                        p.z + Math.sin(p.heading) * k,
                        0.55
                    ) && nearestCart(world.carts, p.x, p.z, 0.1) < 0
                ).toBe(false)
            }
        }
        expect(before).toBeGreaterThan(8)
        expect(touched).toBe(true)
        // A soft stop with no bounce: the cart never goes backwards.
        expect(lowest).toBeGreaterThanOrEqual(0)
        expect(lowest).toBeLessThan(3)
    })

    it('goes around a tree trunk', () => {
        const { cart: world } = islandWorld()
        // The palm is at (0, 30).
        const c = createCart(world, { x: -20, z: 30.3, heading: 0 })
        let near = Infinity
        for (let i = 0; i < 60 * 10; i++) {
            c.step(DT, intent(0.5))
            near = Math.min(near, Math.hypot(c.pose.x, c.pose.z - 30))
        }
        expect(near).toBeGreaterThan(0.6)
        expect(c.pose.x).toBeGreaterThan(10)
    })

    it('keeps a gap to the other carts', () => {
        const { cart: world } = islandWorld()
        const a = createCart(world, { x: -100, z: 100, heading: 0 })
        const b = createCart(world, { x: -90, z: 100, heading: 0 })
        world.carts.push(a, b)
        run(a, 5, intent(1))
        const d = Math.hypot(a.pose.x - b.pose.x, a.pose.z - b.pose.z)
        expect(d).toBeGreaterThanOrEqual(2)
        expect(b.pose.x).toBe(-90)
    })

    it('drives on the pier, and not off its side', () => {
        const { cart: world } = islandWorld()
        const c = createCart(world, { x: 0, z: -120, heading: -Math.PI / 2 })
        run(c, 8, intent(1))
        expect(c.surface).toBe('deck')
        expect(c.pose.y).toBeCloseTo(PIER_Y, 2)
        expect(c.pose.z).toBeLessThan(-160)
        // The pier ends at -190.
        expect(c.pose.z).toBeGreaterThan(-190)
        expect(c.fits(0, -170, -Math.PI / 2)).toBe(true)
        expect(c.fits(1.4, -170, -Math.PI / 2)).toBe(false)
        expect(c.fits(0.9, -170, 0)).toBe(false)
    })

    it('can drive out of a spot where it does not fit', () => {
        const green = (x: number) => (x > 0 ? 'green' : 'grass')
        const world = plainWorld({ surface: green })
        const c = createCart(world, { x: 3, z: 0, heading: Math.PI })
        expect(c.fits(3, 0, Math.PI)).toBe(false)
        run(c, 4, intent(1))
        expect(c.pose.x).toBeLessThan(-5)
        // Once it is out, the green is closed again.
        run(c, 6, intent(-1))
        expect(c.pose.x).toBeLessThan(-0.8)
    })
})

describe('cart body', () => {
    // Rolling ground: long waves with a short ripple.
    const height = (x: number, z: number) =>
        5 +
        1.2 * Math.sin(x / 14) +
        0.8 * Math.sin(z / 11) +
        0.04 * Math.sin(x / 0.7)
    const world = plainWorld({ height })

    it('follows the ground with its height, pitch and roll', () => {
        const c = createCart(world, { x: 0, z: 0, heading: 0.4 })
        let maxStep = 0
        let maxTurn = 0
        let worst = 0
        for (let i = 0; i < 60 * 20; i++) {
            const y = c.pose.y
            const pitch = c.pose.pitch
            c.step(DT, intent(1, Math.sin(i / 90) * 0.5))
            maxStep = Math.max(maxStep, Math.abs(c.pose.y - y))
            maxTurn = Math.max(maxTurn, Math.abs(c.pose.pitch - pitch))
            worst = Math.max(
                worst,
                Math.abs(c.pose.y - height(c.pose.x, c.pose.z))
            )
        }
        expect(c.speed).toBeGreaterThan(5)
        // The body stays near the ground and moves smoothly.
        expect(worst).toBeLessThan(0.25)
        expect(maxStep).toBeLessThan(0.03)
        expect(maxTurn).toBeLessThan(0.02)
    })

    it('stands on a slope with the pitch and the roll of the ground', () => {
        const slope = plainWorld({ height: (x, z) => 0.15 * x + 0.1 * z })
        const c = createCart(slope, { x: 5, z: 5, heading: 0 })
        expect(c.pose.pitch).toBeCloseTo(Math.atan(0.15), 3)
        // The right side (+z for heading 0) is higher: the roll is < 0.
        expect(c.pose.roll).toBeCloseTo(-Math.atan(0.1), 3)
        expect(c.pose.y).toBeCloseTo(0.15 * 5 + 0.1 * 5, 3)
        // It holds on the slope with no input.
        run(c, 3, intent(0))
        expect(c.speed).toBe(0)
        expect(c.pose.x).toBe(5)
    })

    it('dives under the brake and squats under the throttle', () => {
        const c = createCart(plainWorld(), { x: 0, z: 0, heading: 0 })
        run(c, 0.5, intent(1))
        expect(c.pose.pitch).toBeGreaterThan(0.01)
        run(c, 4, intent(1))
        run(c, 0.4, intent(-1))
        expect(c.pose.pitch).toBeLessThan(-0.02)
    })

    it('counts a bump over a kerb', () => {
        const kerb = plainWorld({ height: (x) => (x > 20 ? 0.12 : 0) })
        const c = createCart(kerb, { x: 0, z: 0, heading: 0 })
        run(c, 6, intent(0.5))
        expect(c.pose.x).toBeGreaterThan(22)
        expect(c.bumps).toBeGreaterThan(0)
        expect(c.bumpStrength).toBeGreaterThan(0)
        expect(c.bumpStrength).toBeLessThanOrEqual(1)
    })
})

describe('carts of the island', () => {
    it('makes a cart for each cart prop, with the front of the prop', () => {
        // The front of a prop faces (sin r, cos r).
        expect(Math.cos(propHeading(0))).toBeCloseTo(0, 9)
        expect(Math.sin(propHeading(0))).toBeCloseTo(1, 9)
        expect(Math.cos(propHeading(Math.PI / 2))).toBeCloseTo(1, 9)
        const { cart: world } = islandWorld()
        const carts = createCarts(
            {
                props: [
                    {
                        kind: 'cart',
                        x: 20,
                        z: 60,
                        y: 2,
                        rotation: Math.PI,
                        scale: 1,
                        variant: 0.7,
                    },
                    {
                        kind: 'bench',
                        x: 0,
                        z: 0,
                        y: 2,
                        rotation: 0,
                        scale: 1,
                        variant: 0,
                    },
                    {
                        kind: 'cart',
                        x: 24,
                        z: 60,
                        y: 2,
                        rotation: 0,
                        scale: 1,
                        variant: 0.2,
                    },
                ],
            },
            world
        )
        expect(carts).toHaveLength(2)
        expect(carts[0].pose).toMatchObject({
            x: 20,
            z: 60,
            y: LAND_Y,
            variant: 0.7,
        })
        expect(Math.sin(carts[0].pose.heading)).toBeCloseTo(-1, 9)
        expect(nearestCart(carts, 21, 61, 2.5)).toBe(0)
        expect(nearestCart(carts, 23.5, 61, 2.5)).toBe(1)
        expect(nearestCart(carts, 40, 61, 2.5)).toBe(-1)
    })

    it('pushes the walker out of a cart', () => {
        const { cart: world, walk } = islandWorld()
        world.carts.push(createCart(world, { x: -80, z: 50, heading: 0 }))
        expect(walk.obstacles.hits(-80, 50, WALKER_RADIUS)).toBe(true)
        expect(walk.obstacles.hits(-79, 50.2, WALKER_RADIUS)).toBe(true)
        expect(walk.obstacles.hits(-80, 52, WALKER_RADIUS)).toBe(false)
        const out = { x: 0, z: 0 }
        walk.obstacles.pushOut(-80.6, 50.3, WALKER_RADIUS, out)
        expect(walk.obstacles.hits(out.x, out.z, WALKER_RADIUS - 0.01)).toBe(
            false
        )
        // The static obstacles still count.
        expect(walk.obstacles.hits(15, -12, WALKER_RADIUS)).toBe(true)
    })
})

describe('exit and parking', () => {
    function setup(x: number, z: number, heading: number) {
        const w = islandWorld()
        const c = createCart(w.cart, { x, z, heading })
        w.cart.carts.push(c)
        return { ...w, c }
    }

    it('puts the driver beside the driver seat, on the left', () => {
        const { c, walk } = setup(-80, 50, 0)
        const s = exitSpot(c, walk, ground)
        // Heading +x: the left is -z.
        expect(s.z).toBeLessThan(50 - 1)
        expect(s.z).toBeGreaterThan(50 - 2)
        expect(Math.abs(s.x - -80)).toBeLessThan(0.5)
        expect(walk.obstacles.hits(s.x, s.z, WALKER_RADIUS)).toBe(false)
    })

    it('uses the other side when a wall is on the left', () => {
        // The pavilion has no walls; the house has. Park along the house
        // wall: the house is at (15, -12), turned 0.5 rad, 10 x 8 m.
        const { c, walk, cart } = setup(0, 0, 0)
        const wallX = 15 + Math.sin(0.5) * 5.2
        const wallZ = -12 + Math.cos(0.5) * 5.2
        // Along the wall, with the wall on the left of the cart.
        expect(parkNear(c, wallX, wallZ, -0.5)).toBe(true)
        c.place(wallX, wallZ, -0.5)
        expect(cart.obstacles.hits(wallX, wallZ, 0.6)).toBe(false)
        const s = exitSpot(c, walk, ground)
        expect(ground.walkHeight(s.x, s.z)).not.toBe(null)
        expect(walk.obstacles.hits(s.x, s.z, WALKER_RADIUS)).toBe(false)
        // Not in the house.
        const dx = s.x - 15
        const dz = s.z + 12
        const lx = dx * Math.cos(0.5) - dz * Math.sin(0.5)
        const lz = dx * Math.sin(0.5) + dz * Math.cos(0.5)
        expect(Math.abs(lx) > 5 || Math.abs(lz) > 4).toBe(true)
    })

    it('never puts the driver in the sea or off the pier', () => {
        // At the shore, the sea on the left.
        const shore = setup(148, 0, Math.PI / 2)
        const a = exitSpot(shore.c, shore.walk, ground)
        expect(Math.max(Math.abs(a.x), Math.abs(a.z))).toBeLessThanOrEqual(LAND)
        expect(ground.walkHeight(a.x, a.z)).toBe(LAND_Y)
        // On the pier (3 m wide): in front of or behind the cart.
        const pier = setup(0, -170, -Math.PI / 2)
        const b = exitSpot(pier.c, pier.walk, ground)
        expect(ground.walkHeight(b.x, b.z)).toBe(PIER_Y)
        expect(Math.hypot(b.x, b.z + 170)).toBeGreaterThan(1.2)
    })

    it('does not put the driver on another cart', () => {
        const { c, walk, cart } = setup(-80, 50, 0)
        cart.carts.push(createCart(cart, { x: -80, z: 47.8, heading: 0 }))
        const s = exitSpot(c, walk, ground)
        expect(walk.obstacles.hits(s.x, s.z, WALKER_RADIUS)).toBe(false)
        expect(s.z).toBeGreaterThan(50)
    })

    it('parks beside a spot, on a good pose', () => {
        const { c } = setup(-80, 50, 0)
        // Beside a point at the shore: the cart stays on the land.
        expect(parkNear(c, 149, 20, 0)).toBe(true)
        const d = Math.hypot(c.pose.x - 149, c.pose.z - 20)
        expect(d).toBeGreaterThanOrEqual(2.3)
        expect(d).toBeLessThan(8)
        expect(c.fits(c.pose.x, c.pose.z, c.pose.heading)).toBe(true)
        expect(c.speed).toBe(0)
        // On the right of the heading first (+z for heading 0).
        expect(parkNear(c, 0, 80, 0)).toBe(true)
        expect(c.pose.z).toBeCloseTo(82.4, 6)
        expect(c.pose.heading).toBeCloseTo(0, 6)
        // Far out at sea there is no spot: the cart stays.
        expect(parkNear(c, 195, 195, 0)).toBe(false)
        expect(c.pose.z).toBeCloseTo(82.4, 6)
    })
})

describe('cart view', () => {
    it('sits at the head of the driver and looks ahead', () => {
        const world = plainWorld()
        const c = createCart(world, { x: 10, z: 20, heading: 0 })
        const view = createCartView(world.ground)
        view.snap(c)
        // Eye 1.45 m up, a little behind the centre, on the left (-z).
        expect(view.eye.y).toBeCloseTo(1.45, 6)
        expect(view.eye.x).toBeLessThan(10)
        expect(view.eye.x).toBeGreaterThan(9.5)
        expect(view.eye.z).toBeLessThan(20)
        expect(view.yaw).toBeCloseTo(0, 6)
        expect(view.pitch).toBeLessThan(0)
        expect(view.pitch).toBeGreaterThan(-0.2)
    })

    it('looks around and goes back to forward slowly', () => {
        const world = plainWorld()
        const c = createCart(world, { x: 0, z: 0, heading: 1 })
        const view = createCartView(world.ground)
        view.snap(c)
        view.update(DT, c, 0.8, 0.2)
        expect(view.yaw).toBeCloseTo(1.8, 6)
        // It holds for a moment.
        for (let i = 0; i < 30; i++) {
            view.update(DT, c, 0, 0)
        }
        expect(view.yaw).toBeCloseTo(1.8, 6)
        for (let i = 0; i < 60 * 5; i++) {
            view.update(DT, c, 0, 0)
        }
        expect(view.yaw).toBeCloseTo(1, 2)
        // The look has a limit.
        view.update(DT, c, 50, 50)
        expect(view.yaw - 1).toBeLessThan(2.6)
        expect(view.pitch).toBeLessThan(0.6)
    })

    it('has a chase view behind and above the cart, with a smooth change', () => {
        const world = plainWorld()
        const c = createCart(world, { x: 0, z: 0, heading: 0 })
        const view = createCartView(world.ground)
        view.snap(c)
        view.chase = true
        let jump = 0
        for (let i = 0; i < 60; i++) {
            const x = view.eye.x
            const y = view.eye.y
            view.update(DT, c, 0, 0)
            jump = Math.max(jump, Math.hypot(view.eye.x - x, view.eye.y - y))
        }
        expect(jump).toBeLessThan(0.4)
        expect(view.eye.x).toBeLessThan(-4)
        expect(view.eye.y).toBeGreaterThan(2)
        expect(view.pitch).toBeLessThan(-0.1)
        expect(view.yaw).toBeCloseTo(0, 3)
        // It stays over the ground behind a cart at the foot of a hill.
        const hill = plainWorld({ height: (x) => (x < -2 ? (-2 - x) * 2 : 0) })
        const d = createCart(hill, { x: 3, z: 0, heading: 0 })
        const v2 = createCartView(hill.ground)
        v2.chase = true
        v2.snap(d)
        for (let i = 0; i < 120; i++) {
            v2.update(DT, d, 0, 0)
        }
        expect(v2.eye.y).toBeGreaterThan(hill.ground.height(v2.eye.x, 0) + 0.5)
    })
})
