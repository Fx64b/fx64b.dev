import { describe, expect, it } from 'vitest'

import {
    EYE_HEIGHT,
    MAX_PITCH,
    RUN_SPEED,
    WALKER_RADIUS,
    WALK_SPEED,
    type WalkIntent,
    createObstacles,
    createTeeTracker,
    createWalkWorld,
    createWalker,
    findStandingSpot,
    inTeeBox,
    teeBoxAt,
    trunkRadius,
} from '../../../games/resort/src/game/walk'
import type { TeeBox } from '../../../games/resort/src/shared/island'
import { LAND_Y, PIER_Y, testGround, testIsland } from './islandFixture'

const island = testIsland()
const ground = testGround()
const world = createWalkWorld(island, ground)

function intent(over: Partial<WalkIntent> = {}): WalkIntent {
    return { forward: 0, right: 0, run: false, yaw: 0, pitch: 0, ...over }
}

/** Walk for `seconds` at 60 fps with a fixed intent. */
function walk(
    w: ReturnType<typeof createWalker>,
    seconds: number,
    i: WalkIntent,
    fps = 60
) {
    const n = Math.round(seconds * fps)
    for (let k = 0; k < n; k++) {
        w.step(1 / fps, { ...i })
    }
}

describe('walking', () => {
    it('starts on the ground with the eye at eye height', () => {
        const w = createWalker(world, { x: 0, z: -40, yaw: 0 })
        expect(w.state.y).toBe(LAND_Y)
        expect(w.eye.y).toBeCloseTo(LAND_Y + EYE_HEIGHT, 6)
        expect(EYE_HEIGHT).toBe(1.7)
    })

    it('walks forward along the heading at walk and run speed', () => {
        // Heading -z (north on the map), away from every obstacle.
        const w = createWalker(world, { x: -100, z: 100, yaw: -Math.PI / 2 })
        walk(w, 3, intent({ forward: 1 }))
        expect(w.state.speed).toBeCloseTo(WALK_SPEED, 1)
        expect(w.state.x).toBeCloseTo(-100, 6)
        expect(w.state.z).toBeLessThan(100 - WALK_SPEED * 2.5)

        walk(w, 2, intent({ forward: 1, run: true }))
        expect(w.state.speed).toBeCloseTo(RUN_SPEED, 1)
        expect(RUN_SPEED).toBeGreaterThan(5)
    })

    it('strafes to the right of the heading and turns with the look', () => {
        // Facing +x, the right is +z.
        const w = createWalker(world, { x: -100, z: -100, yaw: 0 })
        walk(w, 1, intent({ right: 1 }))
        expect(w.state.z).toBeGreaterThan(-100 + 1)
        expect(Math.abs(w.state.x + 100)).toBeLessThan(0.01)
        w.step(1 / 60, intent({ yaw: 0.5, pitch: 5 }))
        expect(w.state.yaw).toBeCloseTo(0.5, 6)
        expect(w.state.pitch).toBe(MAX_PITCH)
    })

    it('limits a diagonal move to the full speed', () => {
        const w = createWalker(world, { x: -100, z: 0, yaw: 0 })
        walk(w, 2, intent({ forward: 1, right: 1 }))
        expect(w.state.speed).toBeCloseTo(WALK_SPEED, 1)
    })

    it('slides along the coast instead of stopping dead', () => {
        // Run at the north coast (z = -153 is the end of the shallow
        // water) at 30 deg off the coast line: the walker must keep moving
        // west along it.
        const w = createWalker(world, {
            x: 100,
            z: -140,
            yaw: -Math.PI / 2 - 0.5,
        })
        walk(w, 6, intent({ forward: 1, run: true }), 30)
        expect(w.state.z).toBeGreaterThanOrEqual(-153.01)
        expect(w.state.x).toBeLessThan(100 - 15)
        expect(w.state.speed).toBeGreaterThan(1)
        expect(w.state.blocked).toBe(true)
        expect(ground.walkHeight(w.state.x, w.state.z)).not.toBe(null)
    })

    it('stops at a wall straight ahead without jitter', () => {
        // Walk straight into the cliff face at x = 60.
        const w = createWalker(world, { x: 50, z: 0, yaw: 0 })
        walk(w, 8, intent({ forward: 1 }))
        const x = w.state.x
        expect(x).toBeLessThan(60)
        expect(x).toBeGreaterThan(58)
        walk(w, 1, intent({ forward: 1 }))
        expect(Math.abs(w.state.z)).toBeLessThan(1.5)
        expect(w.state.y).toBe(LAND_Y)
    })

    it('does not climb a cliff but steps onto a deck', () => {
        const w = createWalker(world, { x: 0, z: -145, yaw: -Math.PI / 2 })
        walk(w, 6, intent({ forward: 1 }))
        // On the pier, over the deep sea.
        expect(w.state.z).toBeLessThan(-155)
        expect(w.state.y).toBe(PIER_Y)
        expect(w.eye.y).toBeCloseTo(PIER_Y + EYE_HEIGHT, 1)
    })

    it('follows a height step smoothly', () => {
        const w = createWalker(world, { x: 0, z: -146, yaw: -Math.PI / 2 })
        let prev = w.eye.y
        let maxJump = 0
        for (let k = 0; k < 240; k++) {
            w.step(1 / 60, intent({ forward: 1 }))
            maxJump = Math.max(maxJump, Math.abs(w.eye.y - prev))
            prev = w.eye.y
        }
        // The deck is 0.4 m higher; no frame jumps by more than a few cm.
        expect(w.state.y).toBe(PIER_Y)
        expect(maxJump).toBeLessThan(0.06)
    })

    it('keeps the eye height stable while standing', () => {
        const w = createWalker(world, { x: 10, z: -50, yaw: 0 })
        walk(w, 1, intent())
        expect(w.eye.y).toBeCloseTo(LAND_Y + EYE_HEIGHT, 6)
        expect(w.state.speed).toBe(0)
    })

    it('collides with a turned building', () => {
        // Walk at the house centre from the west.
        const w = createWalker(world, { x: -10, z: -12, yaw: 0 })
        walk(w, 15, intent({ forward: 1 }))
        expect(
            world.obstacles.hits(w.state.x, w.state.z, WALKER_RADIUS * 0.9)
        ).toBe(false)
        // It stopped (or slid) outside the footprint, west of the centre.
        expect(w.state.x).toBeLessThan(15)
    })

    it('goes under a pavilion roof', () => {
        const w = createWalker(world, { x: -55, z: -60, yaw: 0 })
        walk(w, 12, intent({ forward: 1 }))
        expect(w.state.x).toBeGreaterThan(-35)
    })

    it('slides around a palm trunk', () => {
        const w = createWalker(world, { x: 0, z: 20, yaw: Math.PI / 2 + 0.05 })
        walk(w, 12, intent({ forward: 1 }))
        // Past the trunk at z = 30, and never inside it.
        expect(w.state.z).toBeGreaterThan(33)
        expect(
            world.obstacles.hits(w.state.x, w.state.z, WALKER_RADIUS * 0.9)
        ).toBe(false)
    })

    it('teleports to a free spot near a blocked point', () => {
        const w = createWalker(world, { x: 0, z: 0, yaw: 0 })
        w.teleport(15, -12, 1)
        expect(world.obstacles.hits(w.state.x, w.state.z, WALKER_RADIUS)).toBe(
            false
        )
        expect(Math.hypot(w.state.x - 15, w.state.z + 12)).toBeLessThan(10)
        expect(w.state.yaw).toBe(1)
        expect(w.state.speed).toBe(0)
        expect(findStandingSpot(world, 0, -400, 5)).toBe(null)
    })

    it('counts footsteps by distance and keeps the same eye object', () => {
        const w = createWalker(world, { x: -100, z: 120, yaw: -Math.PI / 2 })
        const eye = w.eye
        walk(w, 10, intent({ forward: 1 }))
        // About 18 m at about 0.9 m per step.
        expect(w.state.steps).toBeGreaterThan(14)
        expect(w.state.steps).toBeLessThan(26)
        expect(w.eye).toBe(eye)
    })

    it('handles a zero or huge frame time', () => {
        const w = createWalker(world, { x: -100, z: 100, yaw: 0 })
        w.step(0, intent({ forward: 1 }))
        expect(w.state.x).toBe(-100)
        w.step(5, intent({ forward: 1 }))
        // A long stall moves at most one 0.1 s step.
        expect(w.state.x - -100).toBeLessThan(1)
    })
})

describe('obstacles', () => {
    it('uses thin trunks', () => {
        expect(
            trunkRadius({
                x: 0,
                z: 0,
                y: 0,
                height: 10,
                radius: 3,
                kind: 'palm',
            })
        ).toBeCloseTo(0.3, 6)
        expect(
            trunkRadius({
                x: 0,
                z: 0,
                y: 0,
                height: 40,
                radius: 9,
                kind: 'pine',
            })
        ).toBe(0.7)
    })

    it('pushes a point out of a turned box along its nearest side', () => {
        const o = createObstacles(
            [],
            [
                {
                    kind: 'shop',
                    x: 0,
                    z: 0,
                    y: 0,
                    rotation: Math.PI / 2,
                    width: 10,
                    depth: 2,
                    height: 3,
                    roof: 'flat',
                    variant: 0,
                },
            ],
            { minX: -50, minZ: -50, maxX: 50, maxZ: 50 }
        )
        // Turned by 90 deg, the 10 m side runs along z.
        expect(o.hits(0, 4, 0.1)).toBe(true)
        expect(o.hits(4, 0, 0.1)).toBe(false)
        const p = { x: 0, z: 0 }
        o.pushOut(0.5, 3, 0.3, p)
        expect(p.x).toBeCloseTo(1.3, 6)
        expect(p.z).toBeCloseTo(3, 6)
    })
})

describe('tee boxes', () => {
    const box: TeeBox = {
        center: { x: 10, y: 0, z: 20 },
        heading: Math.PI / 4,
        halfWidth: 4,
        halfDepth: 6,
    }

    it('tests a turned box', () => {
        const along = (d: number) => ({
            x: 10 + Math.cos(Math.PI / 4) * d,
            z: 20 + Math.sin(Math.PI / 4) * d,
        })
        const across = (d: number) => ({
            x: 10 - Math.sin(Math.PI / 4) * d,
            z: 20 + Math.cos(Math.PI / 4) * d,
        })
        expect(inTeeBox(box, along(5.9).x, along(5.9).z)).toBe(true)
        expect(inTeeBox(box, along(6.1).x, along(6.1).z)).toBe(false)
        expect(inTeeBox(box, across(3.9).x, across(3.9).z)).toBe(true)
        expect(inTeeBox(box, across(4.1).x, across(4.1).z)).toBe(false)
        expect(inTeeBox(box, across(4.1).x, across(4.1).z, 0.5)).toBe(true)
    })

    it('finds the hole of a tee box on the island', () => {
        for (const h of island.holes) {
            const c = h.teeBox.center
            expect(teeBoxAt(island.holes, c.x, c.z)).toBe(h.number - 1)
        }
        expect(teeBoxAt(island.holes, 0, 0)).toBe(-1)
    })

    it('enters at the edge and leaves only a margin outside', () => {
        const t = createTeeTracker([{ teeBox: box }])
        const out = (d: number) => ({
            x: 10 - Math.sin(Math.PI / 4) * d,
            z: 20 + Math.cos(Math.PI / 4) * d,
        })
        expect(t.update(out(4.5).x, out(4.5).z)).toBe(-1)
        expect(t.update(out(3.5).x, out(3.5).z)).toBe(0)
        // Just outside: still on the tee (no blinking prompt).
        expect(t.update(out(4.6).x, out(4.6).z)).toBe(0)
        expect(t.update(out(6).x, out(6).z)).toBe(-1)
        expect(t.current()).toBe(-1)
    })
})
