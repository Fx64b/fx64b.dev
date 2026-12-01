import { describe, expect, it } from 'vitest'

import {
    BIKE_MAX_GRADE,
    BIKE_MAX_LEAN,
    BIKE_TOP_SPEED,
    type Bike,
    JETSKI_MIN_DEPTH,
    JETSKI_SEA_MARGIN,
    JETSKI_TOP_SPEED,
    PLANE_AUTO_TAKEOFF,
    PLANE_CEILING,
    PLANE_RANGE,
    PLANE_STALL_SPEED,
    PLANE_TAKEOFF_SPEED,
    PLANE_TOP_SPEED,
    type Plane,
    VIEW_PARAMS,
    type VehicleGround,
    type VehicleIntent,
    bikeTopSpeed,
    createAirObstacles,
    createBike,
    createIntent,
    createJetski,
    createPlane,
    createRideView,
    createVehicleSystem,
    seaDepth,
} from '../../../games/resort/src/game/vehicles'
import {
    type Obstacles,
    createWalkWorld,
} from '../../../games/resort/src/game/walk'
import type { IslandSurfaceId } from '../../../games/resort/src/shared/island'
import { LAND, LAND_Y, PIER_Y, testGround, testIsland } from './islandFixture'

const DT = 1 / 60
const island = testIsland()
const ground = testGround()
const bounds = island.bounds
const noObstacles: Obstacles = {
    circleCount: 0,
    boxCount: 0,
    pushOut() {},
    hits: () => false,
}

function intent(throttle = 0, steer = 0, elevator = 0, brake = false) {
    return { ...createIntent(), throttle, steer, elevator, brake }
}

function run(
    v: { step(dt: number, i: VehicleIntent): void },
    seconds: number,
    i: VehicleIntent
): void {
    for (let t = 0; t < seconds; t += DT) {
        v.step(DT, i)
    }
}

/** Flat ground of one surface, with no end. */
function flat(surface: IslandSurfaceId, slope = 0): VehicleGround {
    return {
        height: (x) => 2 + slope * x,
        walkHeight: (x) => 2 + slope * x,
        surface: () => surface,
    }
}

function bikeOn(g: VehicleGround, x = 0, z = 0, heading = 0): Bike {
    return createBike(
        { ground: g, obstacles: noObstacles, tees: [] },
        { x, z, heading }
    )
}

describe('bike', () => {
    it('reaches 7.5 m/s on a path and is slower on lawn, sand and forest', () => {
        const top = (s: IslandSurfaceId) => {
            const b = bikeOn(flat(s))
            run(b, 12, intent(1))
            return b.groundSpeed
        }
        expect(top('path')).toBeCloseTo(BIKE_TOP_SPEED, 2)
        expect(top('paved')).toBeCloseTo(7.5, 2)
        expect(top('grass')).toBeCloseTo(bikeTopSpeed('grass'), 2)
        expect(top('grass')).toBeLessThan(6)
        expect(top('beach')).toBeLessThan(3.5)
        expect(top('forest')).toBeLessThan(4.5)
        expect(bikeTopSpeed('deck')).toBe(BIKE_TOP_SPEED)
    })

    it('takes about four seconds to the top speed and freewheels long', () => {
        const b = bikeOn(flat('path'))
        run(b, 2, intent(1))
        expect(b.speed).toBeGreaterThan(3.5)
        expect(b.speed).toBeLessThan(6.5)
        run(b, 3, intent(1))
        expect(b.speed).toBeCloseTo(7.5, 1)
        expect(b.pose.pedal).toBeGreaterThan(0.2)
        // Freewheel: after 5 s the bike still rolls; the pedals are still.
        const crank = b.pose.crank
        run(b, 5, intent(0))
        expect(b.speed).toBeGreaterThan(3)
        expect(b.pose.crank).toBe(crank)
        expect(b.pose.pedal).toBeLessThan(0.01)
        expect(b.sound.extra).toBeLessThan(0.01)
        // The brake stops it in less than 2 s.
        run(b, 2, intent(-1))
        expect(b.speed).toBeLessThanOrEqual(0)
        expect(b.hud.altitude).toBeNaN()
    })

    it('leans into a turn and turns to the right with a right steer', () => {
        const b = bikeOn(flat('path'))
        run(b, 5, intent(1))
        const h0 = b.pose.heading
        run(b, 1, intent(1, 1))
        expect(b.pose.heading).toBeGreaterThan(h0 + 0.3)
        // A right turn leans to the right: the left side is up.
        expect(b.pose.roll).toBeGreaterThan(0.25)
        expect(b.pose.roll).toBeLessThanOrEqual(BIKE_MAX_LEAN + 1e-9)
        run(b, 1.5, intent(1, -1))
        expect(b.pose.roll).toBeLessThan(-0.25)
        run(b, 1.5, intent(1, 0))
        expect(Math.abs(b.pose.roll)).toBeLessThan(0.02)
    })

    it('does not go on a green, a tee, deep water or a steep slope', () => {
        // A green from x = 20.
        const green: VehicleGround = {
            ...flat('grass'),
            surface: (x) => (x > 20 ? 'green' : 'grass'),
        }
        const a = bikeOn(green)
        run(a, 10, intent(1))
        expect(a.pose.x).toBeLessThan(20)
        expect(a.pose.x).toBeGreaterThan(18)
        expect(a.fits(25, 0, 0)).toBe(false)
        // Water that gets deep.
        const sea: VehicleGround = {
            height: (x) => (x > 20 ? -1 : 2),
            walkHeight: (x) => (x > 20 ? null : 2),
            surface: (x) => (x > 20 ? 'sea' : 'beach'),
        }
        const b = bikeOn(sea)
        run(b, 12, intent(1))
        expect(b.pose.x).toBeLessThan(20)
        expect(sea.walkHeight(b.pose.x, b.pose.z)).toBe(2)
        // A slope of 45% is closed, 25% is open.
        expect(bikeOn(flat('grass', 0.45)).fits(10, 0, 0)).toBe(false)
        expect(bikeOn(flat('grass', 0.25)).fits(10, 0, 0)).toBe(true)
        expect(BIKE_MAX_GRADE).toBe(0.35)
        // A tee box.
        const tee = createBike(
            {
                ground: flat('grass'),
                obstacles: noObstacles,
                tees: [island.holes[0].teeBox],
            },
            { x: 0, z: 0, heading: 0 }
        )
        const c = island.holes[0].teeBox.center
        expect(tee.fits(c.x, c.z, 0)).toBe(false)
    })

    it('rides on a deck and slides along a wall', () => {
        // The pier of the test island.
        const b = createBike(
            { ground, obstacles: noObstacles, tees: [] },
            { x: 0, z: -140, heading: -Math.PI / 2 }
        )
        run(b, 10, intent(1))
        expect(b.pose.z).toBeLessThan(-165)
        expect(b.surface).toBe('deck')
        expect(b.pose.y).toBeCloseTo(PIER_Y, 1)
        // The end of the pier stops it; it does not fall into the sea.
        run(b, 6, intent(1))
        expect(b.pose.z).toBeGreaterThan(-190.6)
        expect(ground.walkHeight(b.pose.x, b.pose.z)).not.toBeNull()
        // The house of the test island: the bike goes around, not through.
        const world = createWalkWorld(island, ground)
        const w = createBike(
            { ground, obstacles: world.obstacles, tees: [] },
            { x: 0, z: -12, heading: 0 }
        )
        run(w, 8, intent(1))
        expect(world.obstacles.hits(w.pose.x, w.pose.z, 0.3)).toBe(false)
        expect(w.pose.x).toBeGreaterThan(2)
    })

    it('puts the rider beside the bike on dry ground', () => {
        const world = createWalkWorld(island, ground)
        const b = createBike(
            { ground, obstacles: world.obstacles, tees: [] },
            { x: -50, z: 30, heading: 0 }
        )
        expect(b.exitState()).toBe('ready')
        const s = b.exitSpot(world)!
        // The left of heading 0 is -z.
        expect(s.x).toBeCloseTo(-50, 6)
        expect(s.z).toBeCloseTo(30 - 0.75, 6)
        run(b, 3, intent(1))
        expect(b.exitState()).toBe('moving')
        b.halt()
        expect(b.speed).toBe(0)
        b.reset()
        expect(b.pose.x).toBe(-50)
    })
})

const sea = { ground, bounds }

describe('jetski', () => {
    it('reaches about 18 m/s on deep water, with a slow start', () => {
        const j = createJetski(sea, { x: 0, z: 170, heading: 0 })
        expect(j.pose.y).toBeCloseTo(0, 0)
        run(j, 1, intent(1))
        // The motor comes up and the hull climbs the hump.
        expect(j.speed).toBeGreaterThan(2)
        expect(j.speed).toBeLessThan(7)
        expect(j.pose.pitch).toBeGreaterThan(0.05)
        const far = createJetski(
            {
                ground: { ...ground, height: () => -5, walkHeight: () => null },
                bounds,
            },
            { x: 0, z: 0, heading: 0 }
        )
        run(far, 12, intent(1))
        expect(far.groundSpeed).toBeGreaterThan(17.2)
        expect(far.groundSpeed).toBeLessThan(18.4)
        expect(JETSKI_TOP_SPEED).toBe(18)
        expect(far.pose.spray).toBe(1)
        expect(far.hud.speedKmh).toBeCloseTo(far.groundSpeed * 3.6, 6)
        // With the throttle closed the water stops it.
        run(far, 6, intent(0))
        expect(far.groundSpeed).toBeLessThan(1)
    })

    it('needs speed to steer, and banks into the turn', () => {
        const deep = {
            ground: { ...ground, height: () => -5, walkHeight: () => null },
            bounds: { minX: -5000, minZ: -5000, maxX: 5000, maxZ: 5000 },
        }
        const still = createJetski(deep, { x: 0, z: 0, heading: 0 })
        run(still, 2, intent(0, 1))
        expect(Math.abs(still.pose.heading)).toBeLessThan(0.02)
        const j = createJetski(deep, { x: 0, z: 0, heading: 0 })
        run(j, 6, intent(1))
        run(j, 1.5, intent(1, 1))
        expect(j.pose.heading).toBeGreaterThan(0.5)
        expect(j.pose.roll).toBeGreaterThan(0.2)
        // With the throttle closed the same steer turns less.
        const a = createJetski(deep, { x: 0, z: 0, heading: 0 })
        run(a, 6, intent(1))
        const h = a.pose.heading
        run(a, 0.6, intent(0, 1))
        const off = a.pose.heading - h
        const b = createJetski(deep, { x: 0, z: 0, heading: 0 })
        run(b, 6, intent(1))
        run(b, 0.6, intent(1, 1))
        expect(off).toBeLessThan(b.pose.heading * 0.8)
    })

    it('stops softly at the beach and never goes on land', () => {
        // A beach that rises slowly: 1 m of depth for each 20 m.
        const beach: VehicleGround = {
            height: (x) => -5 + Math.max(0, x) / 20,
            walkHeight: (x) => {
                const h = -5 + Math.max(0, x) / 20
                return h < -0.6 ? null : h
            },
            surface: (x) => (x > 100 ? 'beach' : 'sea'),
        }
        const j = createJetski(
            {
                ground: beach,
                bounds: { minX: -900, minZ: -900, maxX: 900, maxZ: 900 },
            },
            { x: -150, z: 0, heading: 0 }
        )
        let fastest = 0
        let hardest = 0
        let touch = -1
        let last = 0
        for (let t = 0; t < 40; t += DT) {
            j.step(DT, intent(1))
            fastest = Math.max(fastest, j.groundSpeed)
            if (j.blocked && touch < 0) {
                touch = last
            }
            if (touch < 0) {
                hardest = Math.max(hardest, (last - j.groundSpeed) / DT)
            }
            last = j.groundSpeed
        }
        expect(fastest).toBeGreaterThan(17)
        // It stands where the water is about 0.35 m deep (x = 93).
        expect(seaDepth(beach, j.pose.x, 0)).toBeGreaterThanOrEqual(
            JETSKI_MIN_DEPTH - 0.08
        )
        expect(j.pose.x).toBeGreaterThan(80)
        expect(j.pose.x).toBeLessThan(93.1)
        expect(j.groundSpeed).toBeLessThan(0.3)
        // No hard stop: the water slows the jetski at less than 1.2 g, and
        // it touches the sand at less than 2 m/s.
        expect(hardest).toBeLessThan(12)
        expect(touch).toBeGreaterThanOrEqual(0)
        expect(touch).toBeLessThan(2)
        // The rider can wade out from here.
        expect(j.fits(50, 0, 0)).toBe(true)
        expect(j.fits(99, 0, 0)).toBe(false)
        // And reverse gets the jetski back to deep water.
        run(j, 6, intent(-1))
        expect(j.pose.x).toBeLessThan(88)
    })

    it('stays on the sea: no inland water, no pier, no way off the map', () => {
        const lagoon: VehicleGround = {
            height: () => -2,
            walkHeight: () => null,
            surface: () => 'water',
        }
        expect(seaDepth(lagoon, 0, 0)).toBe(0)
        expect(
            createJetski(
                { ground: lagoon, bounds },
                { x: 0, z: 0, heading: 0 }
            ).fits(0, 0, 0)
        ).toBe(false)
        // Under the pier of the test island there is no way.
        expect(seaDepth(ground, 0, -170)).toBe(0)
        expect(seaDepth(ground, 20, -170)).toBe(4)
        const j = createJetski(sea, { x: -40, z: -170, heading: 0 })
        run(j, 10, intent(1))
        expect(j.pose.x).toBeLessThan(-1.5)
        // The land of the test island.
        const k = createJetski(sea, { x: 0, z: 180, heading: -Math.PI / 2 })
        run(k, 10, intent(1))
        expect(k.pose.z).toBeGreaterThan(LAND)
        expect(k.blocked).toBe(true)
        // The edge of the sea area.
        const m = createJetski(sea, { x: 180, z: 180, heading: 0 })
        run(m, 60, intent(1))
        expect(m.pose.x).toBeLessThanOrEqual(bounds.maxX + JETSKI_SEA_MARGIN)
        expect(m.pose.x).toBeGreaterThan(bounds.maxX + JETSKI_SEA_MARGIN - 8)
    })

    it('lets the rider out on the dock or in shallow water, not at sea', () => {
        const world = createWalkWorld(island, ground)
        // Beside the pier.
        const dock = createJetski(sea, { x: 4, z: -170, heading: -Math.PI / 2 })
        const a = dock.exitSpot(world)!
        expect(ground.walkHeight(a.x, a.z)).toBe(PIER_Y)
        expect(Math.hypot(a.x - 4, a.z + 170)).toBeLessThan(5.6)
        // At the beach: in the shallow water (the test island has a band
        // of 0.3 m of water around the land).
        const shore = createJetski(sea, {
            x: 60,
            z: 155,
            heading: -Math.PI / 2,
        })
        const b = shore.exitSpot(world)!
        expect(ground.walkHeight(b.x, b.z)).toBeCloseTo(-0.3, 6)
        // At sea: no spot.
        const out = createJetski(sea, { x: 60, z: 185, heading: 0 })
        expect(out.exitSpot(world)).toBeNull()
        expect(out.exitHint).toMatch(/dock/)
        expect(out.exitState()).toBe('ready')
        run(out, 3, intent(1))
        expect(out.exitState()).toBe('moving')
        run(out, 4, intent(0, 0, 0, true))
        expect(out.exitState()).toBe('ready')
    })
})

const air = createAirObstacles(island.trees, island.buildings)
const openSea = {
    ground: {
        ...ground,
        height: () => -8,
        walkHeight: () => null,
    } as VehicleGround,
    bounds,
    air: createAirObstacles([], []),
}

function planeAt(
    x: number,
    z: number,
    heading: number,
    world = openSea
): Plane {
    return createPlane(world, { x, z, heading })
}

describe('seaplane', () => {
    it('takes off from the water at about 25 m/s when the pilot pulls', () => {
        const p = planeAt(0, 0, 0)
        expect(p.airborne).toBe(false)
        expect(p.hud.throttle).toBe(0)
        let liftSpeed = 0
        let time = 0
        while (!p.airborne && time < 40) {
            const pulled = p.speed >= PLANE_TAKEOFF_SPEED
            p.step(DT, intent(1, 0, pulled ? 0.5 : 0))
            time += DT
            liftSpeed = p.speed
        }
        expect(p.airborne).toBe(true)
        expect(liftSpeed).toBeGreaterThanOrEqual(PLANE_TAKEOFF_SPEED - 0.1)
        expect(liftSpeed).toBeLessThan(PLANE_TAKEOFF_SPEED + 0.6)
        // A take-off run of 8 to 16 s.
        expect(time).toBeGreaterThan(8)
        expect(time).toBeLessThan(16)
        expect(p.hud.throttle).toBe(1)
        expect(p.surface).toBe('air')
        expect(p.exitState()).toBe('no')
        expect(p.exitHint).toMatch(/Land/)
    })

    it('does not lift off below 25 m/s, and lifts off by itself at 28 m/s', () => {
        const p = planeAt(0, 0, 0)
        let seen = 0
        for (let t = 0; t < 40 && !p.airborne; t += DT) {
            p.step(DT, intent(1, 0, p.speed < 24 ? 1 : 0))
            seen = p.speed
        }
        expect(p.airborne).toBe(true)
        expect(seen).toBeGreaterThanOrEqual(PLANE_AUTO_TAKEOFF - 0.2)
        // With the stick free it climbs out and then flies level.
        run(p, 20, intent(0))
        expect(p.pose.y).toBeGreaterThan(5)
        expect(p.pose.y).toBeLessThan(12)
        expect(Math.abs(p.pose.climb)).toBeLessThan(0.1)
        expect(Math.abs(p.pose.roll)).toBeLessThan(0.01)
    })

    it('cruises at 40 to 55 m/s and has a top speed of about 56 m/s', () => {
        const level = (throttle: number) => {
            const p = planeAt(0, 0, 0)
            p.launch(150, 45)
            p.setThrottle(throttle)
            run(p, 60, intent(0))
            expect(Math.abs(p.pose.y - 150)).toBeLessThan(3)
            return p.speed
        }
        const full = level(1)
        expect(full).toBeGreaterThan(54)
        expect(full).toBeLessThan(58)
        expect(Math.abs(full - PLANE_TOP_SPEED)).toBeLessThan(2)
        const cruise = level(0.6)
        expect(cruise).toBeGreaterThan(42)
        expect(cruise).toBeLessThan(50)
        expect(level(0.45)).toBeGreaterThan(38)
    })

    it('climbs and dives with the stick, and goes back to level flight', () => {
        const p = planeAt(0, 0, 0)
        p.launch(100, 45)
        p.setThrottle(1)
        run(p, 6, intent(0, 0, 1))
        expect(p.pose.climb).toBeGreaterThan(5)
        expect(p.pose.pitch).toBeGreaterThan(0.15)
        const top = p.pose.y
        expect(top).toBeGreaterThan(120)
        run(p, 5, intent(0, 0, 0))
        expect(Math.abs(p.pose.climb)).toBeLessThan(0.5)
        run(p, 4, intent(0, 0, -1))
        expect(p.pose.climb).toBeLessThan(-8)
        // It does not climb above the ceiling.
        p.launch(PLANE_CEILING - 30, 50)
        run(p, 40, intent(0, 0, 1))
        expect(p.pose.y).toBeLessThan(PLANE_CEILING + 2)
    })

    it('turns with a bank and levels the wings when the stick is free', () => {
        const p = planeAt(0, 0, 0)
        p.launch(120, 45)
        p.setThrottle(0.8)
        run(p, 4, intent(0, 1, 0))
        expect(p.pose.roll).toBeGreaterThan(0.8)
        // A right bank turns to the right: the heading grows.
        expect(p.pose.heading).toBeGreaterThan(0.5)
        // The turn keeps the height (within a few metres).
        expect(Math.abs(p.pose.y - 120)).toBeLessThan(6)
        run(p, 3, intent(0, 0, 0))
        expect(Math.abs(p.pose.roll)).toBeLessThan(0.02)
        const h = p.pose.heading
        run(p, 2, intent(0, 0, 0))
        expect(p.pose.heading).toBeCloseTo(h, 2)
    })

    it('has a soft stall: slow flight sinks and gets its speed back', () => {
        const p = planeAt(0, 0, 0)
        p.launch(300, PLANE_STALL_SPEED - 4)
        // The pilot pulls, with no power.
        let lowest = 0
        let sink = 0
        for (let t = 0; t < 25; t += DT) {
            p.step(DT, intent(0, 0, 1))
            lowest = Math.min(lowest, p.pose.pitch)
            sink = Math.max(sink, -p.pose.climb)
        }
        // The nose went down, the plane sank, and it flies again: a glide.
        expect(lowest).toBeLessThan(-0.1)
        expect(sink).toBeGreaterThan(3)
        expect(sink).toBeLessThan(14)
        expect(p.speed).toBeGreaterThan(PLANE_STALL_SPEED)
        expect(p.speed).toBeLessThan(32)
        expect(-p.pose.climb).toBeGreaterThan(1)
        expect(-p.pose.climb).toBeLessThan(4.5)
        expect(p.down).toBe(false)
    })

    it('lands gently on water with the throttle closed and the stick free', () => {
        const p = planeAt(0, 0, 0)
        p.launch(40, 40)
        p.setThrottle(0)
        const bumps = p.sound.bumps
        let time = 0
        let sinkAtTouch = 0
        while (p.airborne && time < 120) {
            sinkAtTouch = -p.pose.climb
            p.step(DT, intent(0))
            time += DT
        }
        expect(p.airborne).toBe(false)
        expect(p.down).toBe(false)
        expect(p.resets).toBe(0)
        expect(sinkAtTouch).toBeLessThan(2)
        // A splash for the sound.
        expect(p.sound.bumps).toBe(bumps + 1)
        expect(p.pose.y).toBeCloseTo(0, 1)
        // It slows down on the water and the pilot can get out when slow.
        run(p, 30, intent(0))
        expect(p.speed).toBeLessThan(1.5)
        expect(p.exitState()).toBe('ready')
    })

    it('ends the flight on a hard landing, on land, a tree and a building', () => {
        // A dive into the water.
        const a = planeAt(0, 0, 0)
        a.launch(60, 45)
        run(a, 20, intent(0, 0, -1))
        expect(a.down).toBe(true)
        expect(a.resets).toBe(1)
        const at = a.pose.x
        run(a, 2, intent(1, 0, 1))
        expect(a.pose.x).toBe(at)
        a.reset()
        expect(a.down).toBe(false)
        expect(a.airborne).toBe(false)
        expect(a.pose).toMatchObject({ x: 0, z: 0, y: 0 })
        // A landing with a steep bank.
        const b = planeAt(0, 0, 0)
        b.launch(1.5, 30)
        run(b, 6, intent(0, 1, -0.7))
        expect(b.down).toBe(true)
        // The land of the test island (2 m high), at a height of 1.5 m.
        const world = { ground, bounds, air }
        const c = planeAt(190, -100, Math.PI, world)
        c.launch(1.6, 40)
        c.setThrottle(1)
        run(c, 3, intent(0, 0, -0.7))
        expect(c.down).toBe(true)
        expect(c.pose.x).toBeGreaterThan(LAND - 6)
        // The palm at (0, 30) is 10 m high (the land is at 2 m).
        const d = planeAt(60, 30, Math.PI, world)
        d.launch(9, 40)
        d.setThrottle(0.6)
        run(d, 3, intent(0))
        expect(d.down).toBe(true)
        expect(Math.abs(d.pose.x)).toBeLessThan(8)
        // Above the palm there is no touch.
        const e = planeAt(60, 30, Math.PI, world)
        e.launch(20, 40)
        e.setThrottle(0.6)
        run(e, 3, intent(0))
        expect(e.down).toBe(false)
        // The house at (15, -12) is 4 m high.
        expect(air.hits(15, LAND_Y + 3, -12, 1)).toBe(true)
        expect(air.hits(15, LAND_Y + 12, -12, 1)).toBe(false)
        expect(air.hits(-100, 5, 100, 1)).toBe(false)
    })

    it('turns back about 1.5 km outside the map', () => {
        const p = planeAt(bounds.maxX + 600, 0, 0)
        p.launch(150, 50)
        p.setThrottle(0.8)
        let furthest = 0
        let turned = false
        for (let t = 0; t < 50; t += DT) {
            p.step(DT, intent(0))
            furthest = Math.max(furthest, p.pose.x - bounds.maxX)
            turned ||= p.turningBack
        }
        expect(turned).toBe(true)
        expect(furthest).toBeGreaterThan(PLANE_RANGE - 420)
        expect(furthest).toBeLessThan(PLANE_RANGE + 250)
        // It flies back toward the island, with level wings again.
        expect(p.pose.x - bounds.maxX).toBeLessThan(furthest - 500)
        expect(Math.abs(Math.cos(p.pose.heading) + 1)).toBeLessThan(0.2)
        expect(p.turningBack).toBe(false)
        expect(p.notice).toBe('')
        expect(Math.abs(p.pose.y - 150)).toBeLessThan(15)
        // The pilot cannot hold it against the turn.
        const q = planeAt(bounds.maxX + 600, 0, 0)
        q.launch(150, 50)
        q.setThrottle(1)
        let far = 0
        for (let t = 0; t < 120; t += DT) {
            q.step(DT, intent(0, q.pose.heading > 0 ? -1 : 1, 0))
            far = Math.max(far, Math.hypot(q.pose.x, q.pose.z))
        }
        expect(far).toBeLessThan(bounds.maxX + PLANE_RANGE + 600)
    })

    it('taxis with the rudder, stops at the beach and lets the pilot out there', () => {
        const world = { ground, bounds, air }
        const walk = createWalkWorld(island, ground)
        const p = planeAt(60, 185, -Math.PI / 2, world)
        // At sea there is no exit.
        expect(p.exitSpot(walk)).toBeNull()
        expect(p.exitHint).toMatch(/dock/)
        // The rudder turns the plane on the water.
        const r = planeAt(60, 185, 0, world)
        r.setThrottle(0.2)
        run(r, 3, intent(0, 1))
        expect(r.pose.heading).toBeGreaterThan(0.2)
        expect(r.airborne).toBe(false)
        // Taxi with a little power toward the beach.
        p.setThrottle(0.2)
        run(p, 30, intent(0))
        expect(p.speed).toBeLessThan(6)
        expect(p.pose.z).toBeGreaterThan(LAND + 3)
        expect(p.down).toBe(false)
        expect(p.blocked).toBe(true)
        p.setThrottle(0)
        run(p, 4, intent(0))
        expect(p.exitState()).toBe('ready')
        const s = p.exitSpot(walk)!
        expect(ground.walkHeight(s.x, s.z)).toBeCloseTo(-0.3, 6)
        // At the pier: on the deck.
        const q = planeAt(7, -175, -Math.PI / 2, world)
        const d = q.exitSpot(walk)!
        expect(ground.walkHeight(d.x, d.z)).toBe(PIER_Y)
        // The pilot can paddle back with the throttle closed.
        const z0 = p.pose.z
        run(p, 3, intent(-1))
        expect(p.pose.z).toBeGreaterThan(z0 + 1)
    })
})

describe('vehicle views', () => {
    it('follows the seaplane from behind and from the cockpit', () => {
        const p = planeAt(0, 0, 0)
        p.launch(100, 45)
        p.setThrottle(0.7)
        const view = createRideView(openSea.ground, VIEW_PARAMS.plane)
        expect(view.chase).toBe(true)
        view.snap(p)
        let jump = 0
        let last = view.eye.x
        for (let t = 0; t < 4; t += DT) {
            p.step(DT, intent(0, 1, 0.3))
            view.update(DT, p, 0, 0)
            jump = Math.max(
                jump,
                Math.abs(
                    view.eye.x - last - (45 / 60) * Math.cos(p.pose.heading)
                )
            )
            last = view.eye.x
        }
        // Behind and above; no jump from frame to frame.
        expect(
            Math.hypot(view.eye.x - p.pose.x, view.eye.z - p.pose.z)
        ).toBeCloseTo(15, 0)
        expect(view.eye.y).toBeGreaterThan(p.pose.y + 2)
        expect(jump).toBeLessThan(0.6)
        expect(Math.abs(view.roll)).toBeLessThan(Math.abs(p.pose.roll) * 0.5)
        view.chase = false
        for (let t = 0; t < 1; t += DT) {
            p.step(DT, intent(0, 1, 0))
            view.update(DT, p, 0, 0)
        }
        // In the cockpit: at the plane, with its bank.
        expect(
            Math.hypot(view.eye.x - p.pose.x, view.eye.z - p.pose.z)
        ).toBeLessThan(2.5)
        expect(view.roll).toBeCloseTo(p.pose.roll, 6)
        expect(view.yaw).toBeCloseTo(p.pose.heading, 6)
    })

    it('never puts the chase view under the ground', () => {
        const b = bikeOn(testGround(), 55, 0, 0)
        const view = createRideView(ground, {
            ...VIEW_PARAMS.bike,
            chase: true,
        })
        view.snap(b)
        // The cliff of the test island is behind a bike that rides away.
        const c = bikeOn(testGround(), 104, 0, 0)
        view.snap(c)
        for (let t = 0; t < 1; t += DT) {
            view.update(DT, c, 0, 0)
        }
        expect(view.eye.x).toBeLessThan(100)
        expect(view.eye.y).toBeGreaterThan(12.9)
    })
})

describe('vehicle registry', () => {
    it('makes a vehicle for each spot, and carts from props too', () => {
        const isl = {
            ...island,
            props: [
                {
                    kind: 'cart' as const,
                    x: -30,
                    z: 20,
                    y: LAND_Y,
                    rotation: Math.PI,
                    scale: 1,
                    variant: 0.3,
                },
            ],
            vehicles: [
                {
                    kind: 'cart' as const,
                    position: { x: -60, y: LAND_Y, z: 20 },
                    heading: 0,
                },
                {
                    kind: 'bike' as const,
                    position: { x: -40, y: LAND_Y, z: 40 },
                    heading: 0,
                },
                {
                    kind: 'bike' as const,
                    position: { x: -40, y: LAND_Y, z: 40.7 },
                    heading: 0,
                },
                {
                    kind: 'jetski' as const,
                    position: { x: 4, y: 0, z: -170 },
                    heading: 0,
                },
                {
                    kind: 'plane' as const,
                    position: { x: 30, y: 0, z: -175 },
                    heading: 0,
                },
            ],
        }
        const walk = createWalkWorld(isl, ground)
        const sys = createVehicleSystem(isl, ground, walk.obstacles)
        expect(sys.list.map((v) => v.kind)).toEqual([
            'cart',
            'cart',
            'bike',
            'bike',
            'jetski',
            'plane',
        ])
        expect(sys.carts).toHaveLength(2)
        expect(sys.carts[0].pose).toMatchObject({ x: -60, z: 20 })
        expect(sys.list[0]).toBe(sys.carts[0])
        // A bike in a rack can ride out past its neighbour.
        const bike = sys.list[2]
        run(bike, 3, intent(1))
        expect(bike.pose.x).toBeGreaterThan(-36)
        // The walker cannot stand in a parked bike or a cart.
        expect(sys.walkObstacles.hits(-40, 40.7, 0.35)).toBe(true)
        expect(sys.walkObstacles.hits(-60, 20, 0.35)).toBe(true)
        expect(sys.walkObstacles.hits(-45, 45, 0.35)).toBe(false)
        // The nearest vehicle in its own range.
        expect(sys.nearest(-40, 42.5, -1)).toBe(3)
        expect(sys.nearest(-40, 43.2, -1)).toBe(-1)
        expect(sys.nearest(-40, 43.2, 3)).toBe(3)
        expect(sys.nearest(1, -170, -1)).toBe(4)
        // The debug hook can add one.
        const extra = sys.add('jetski', 60, 180, 0)
        expect(sys.list).toHaveLength(7)
        expect(sys.list[6]).toBe(extra)
        expect(sys.views.plane.chase).toBe(true)
        expect(sys.views.jetski.chase).toBe(true)
        expect(sys.views.bike.chase).toBe(false)
        expect(
            createVehicleSystem(isl, ground, walk.obstacles, { touch: true })
                .views.bike.chase
        ).toBe(true)
    })
})
