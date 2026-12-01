// The data for the life on the island: the walking network, the life
// spots, the vehicles and the archery range.
import { describe, expect, it } from 'vitest'

import {
    createIslandGround,
    generateIsland,
} from '../../../games/resort/src/island'
import type { Vec3 } from '../../../games/resort/src/shared/hole'
import {
    type LifeSpotKind,
    SEA_LEVEL,
    type VehicleKind,
} from '../../../games/resort/src/shared/island'

const island = generateIsland()
const ground = createIslandGround(island)
const { nodes, edges } = island.nav

const flat = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z)

/** True if the point is on a deck (a pier, a bridge, a terrace). */
function onDeck(x: number, z: number): boolean {
    const y = ground.walkHeight(x, z)
    return y !== null && y > ground.height(x, z) + 0.08
}

/**
 * Why a person cannot walk in a straight line from a to b, or null if
 * the way is free. A strict way stays dry and off greens, tees and
 * bunkers.
 */
function blockedWay(a: Vec3, b: Vec3, strict: boolean): string | null {
    const length = flat(a, b)
    const steps = Math.max(1, Math.ceil(length / 0.5))
    let last = ground.walkHeight(a.x, a.z)
    if (last === null) {
        return 'the start is not walkable'
    }
    for (let k = 1; k <= steps; k++) {
        const x = a.x + ((b.x - a.x) * k) / steps
        const z = a.z + ((b.z - a.z) * k) / steps
        const at = `at ${x.toFixed(1)}, ${z.toFixed(1)}`
        const y = ground.walkHeight(x, z)
        if (y === null) {
            return `not walkable ${at}`
        }
        // The walker of the game climbs 0.5 m and 1.1 m for each metre.
        if (Math.abs(y - last) > 0.5 + 1.1 * (length / steps)) {
            return `a step of ${Math.abs(y - last).toFixed(2)} m ${at}`
        }
        last = y
        if (strict && !onDeck(x, z)) {
            const surface = ground.surface(x, z)
            if (
                surface === 'green' ||
                surface === 'tee' ||
                surface === 'bunker' ||
                surface === 'water' ||
                surface === 'sea'
            ) {
                return `on ${surface} ${at}`
            }
        }
    }
    return null
}

function nearestNode(x: number, z: number): { index: number; d: number } {
    let index = -1
    let d = Infinity
    for (let i = 0; i < nodes.length; i++) {
        const q = Math.hypot(nodes[i].x - x, nodes[i].z - z)
        if (q < d) {
            d = q
            index = i
        }
    }
    return { index, d }
}

describe('the walking network', () => {
    it('has nodes on walkable ground and valid edges', () => {
        expect(nodes.length).toBeGreaterThan(500)
        expect(nodes.length).toBeLessThan(1600)
        expect(edges.length).toBeGreaterThanOrEqual(nodes.length - 1)
        for (const n of nodes) {
            const y = ground.walkHeight(n.x, n.z)
            expect(y).not.toBeNull()
            expect(n.y).toBeCloseTo(y!, 5)
        }
        const seen = new Set<number>()
        for (const [a, b] of edges) {
            expect(Number.isInteger(a) && a >= 0 && a < nodes.length).toBe(true)
            expect(Number.isInteger(b) && b >= 0 && b < nodes.length).toBe(true)
            expect(a).not.toBe(b)
            const key = Math.min(a, b) * nodes.length + Math.max(a, b)
            expect(seen.has(key)).toBe(false)
            seen.add(key)
            expect(flat(nodes[a], nodes[b])).toBeLessThan(75)
        }
    })

    it('is one connected network that starts at the spawn point', () => {
        const next: number[][] = nodes.map(() => [])
        for (const [a, b] of edges) {
            next[a].push(b)
            next[b].push(a)
        }
        const start = nearestNode(
            island.spawn.position.x,
            island.spawn.position.z
        )
        expect(start.d).toBeLessThan(12)
        expect(
            blockedWay(island.spawn.position, nodes[start.index], false)
        ).toBeNull()
        const reached = new Uint8Array(nodes.length)
        const queue = [start.index]
        reached[start.index] = 1
        for (let head = 0; head < queue.length; head++) {
            for (const j of next[queue[head]]) {
                if (reached[j] === 0) {
                    reached[j] = 1
                    queue.push(j)
                }
            }
        }
        expect(queue.length).toBe(nodes.length)
    })

    it('has only edges that a person can walk in a straight line', () => {
        const bad: string[] = []
        for (const [a, b] of edges) {
            const why = blockedWay(nodes[a], nodes[b], true)
            if (why) {
                bad.push(`${a}-${b}: ${why}`)
            }
        }
        expect(bad).toEqual([])
    })

    it('keeps the edges out of the buildings and off the greens', () => {
        // A person is 0.35 m wide: both sides of each edge are free.
        for (const [a, b] of edges) {
            const p = nodes[a]
            const q = nodes[b]
            const length = flat(p, q)
            const ux = (q.x - p.x) / length
            const uz = (q.z - p.z) / length
            for (let s = 0; s <= length; s += 1) {
                for (const side of [-0.35, 0.35]) {
                    const x = p.x + ux * s - uz * side
                    const z = p.z + uz * s + ux * side
                    expect(
                        ground.walkHeight(x, z),
                        `edge ${a}-${b} at ${x.toFixed(1)}, ${z.toFixed(1)}`
                    ).not.toBeNull()
                }
            }
        }
        for (const n of nodes) {
            if (!onDeck(n.x, n.z)) {
                expect([
                    'green',
                    'tee',
                    'bunker',
                    'water',
                    'sea',
                ]).not.toContain(ground.surface(n.x, n.z))
            }
        }
    })

    it('goes to every part of the island', () => {
        // Each tee, each landmark, the town, the piers, the paths.
        for (const h of island.holes) {
            const c = h.teeBox.center
            expect(nearestNode(c.x, c.z).d, `tee ${h.number}`).toBeLessThan(20)
            expect(
                nearestNode(h.hole.pin.x, h.hole.pin.z).d,
                `green ${h.number}`
            ).toBeLessThan(40)
        }
        for (const l of island.landmarks) {
            expect(
                nearestNode(l.position.x, l.position.z).d,
                l.id
            ).toBeLessThan(40)
        }
        for (const d of island.decks) {
            for (const p of d.points) {
                expect(nearestNode(p.x, p.z).d).toBeLessThan(16)
            }
        }
        let far = 0
        let count = 0
        for (const path of island.paths) {
            for (const p of path.points) {
                count++
                if (nearestNode(p.x, p.z).d > 16) {
                    far++
                }
            }
        }
        // Nearly all of the paths; a path can cross a creek or a bunker.
        expect(far / count).toBeLessThan(0.02)
    })
})

describe('life spots', () => {
    const spots = island.lifeSpots

    it('has 80 to 160 spots of every kind', () => {
        expect(spots.length).toBeGreaterThanOrEqual(80)
        expect(spots.length).toBeLessThanOrEqual(160)
        const count = new Map<LifeSpotKind, number>()
        for (const s of spots) {
            count.set(s.kind, (count.get(s.kind) ?? 0) + 1)
        }
        const kinds: LifeSpotKind[] = [
            'bench',
            'cafe',
            'beach',
            'swim',
            'fishing',
            'market',
            'shop',
            'viewpoint',
            'chat',
        ]
        for (const kind of kinds) {
            expect(count.get(kind) ?? 0, kind).toBeGreaterThanOrEqual(4)
        }
    })

    it('links each spot to a near node with a free way', () => {
        for (const s of spots) {
            const label = `${s.kind} at ${s.position.x.toFixed(0)}, ${s.position.z.toFixed(0)}`
            expect(Number.isInteger(s.node), label).toBe(true)
            expect(s.node).toBeGreaterThanOrEqual(0)
            expect(s.node).toBeLessThan(nodes.length)
            const y = ground.walkHeight(s.position.x, s.position.z)
            expect(y, label).not.toBeNull()
            expect(s.position.y).toBeCloseTo(y!, 5)
            expect(flat(s.position, nodes[s.node]), label).toBeLessThanOrEqual(
                45
            )
            expect(
                blockedWay(nodes[s.node], s.position, false),
                label
            ).toBeNull()
            expect(s.heading).toBeGreaterThanOrEqual(-Math.PI - 1e-9)
            expect(s.heading).toBeLessThanOrEqual(Math.PI + 1e-9)
        }
        // No two spots at the same place.
        for (let i = 0; i < spots.length; i++) {
            for (let j = i + 1; j < spots.length; j++) {
                expect(
                    flat(spots[i].position, spots[j].position)
                ).toBeGreaterThan(0.9)
            }
        }
    })

    it('puts each kind of spot at the right kind of place', () => {
        const props = island.props
        const nearProp = (s: Vec3, kind: string, range: number): boolean =>
            props.some(
                (p) =>
                    p.kind === kind && Math.hypot(p.x - s.x, p.z - s.z) < range
            )
        for (const s of spots) {
            const p = s.position
            const label = `${s.kind} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`
            const ahead = {
                x: p.x + Math.cos(s.heading),
                z: p.z + Math.sin(s.heading),
            }
            const wet = ground.height(p.x, p.z) < SEA_LEVEL
            if (s.kind === 'swim') {
                // In the sea, not deeper than a walker can wade.
                expect(ground.surface(p.x, p.z), label).toBe('sea')
                expect(ground.height(p.x, p.z), label).toBeLessThan(-0.15)
                expect(ground.height(p.x, p.z), label).toBeGreaterThan(-0.6)
            } else if (!onDeck(p.x, p.z)) {
                expect(wet, label).toBe(false)
            }
            if (s.kind === 'bench') {
                expect(nearProp(p, 'bench', 0.1), label).toBe(true)
            } else if (s.kind === 'cafe') {
                expect(nearProp(p, 'table', 1.2), label).toBe(true)
            } else if (s.kind === 'market') {
                expect(nearProp(p, 'stall', 3), label).toBe(true)
            } else if (s.kind === 'beach') {
                expect(ground.surface(p.x, p.z), label).toBe('beach')
            } else if (s.kind === 'shop') {
                // The door of a shop is ahead.
                expect(
                    island.buildings.some(
                        (b) =>
                            b.kind === 'shop' &&
                            Math.hypot(b.x - ahead.x, b.z - ahead.z) <
                                Math.hypot(b.x - p.x, b.z - p.z) &&
                            Math.hypot(b.x - p.x, b.z - p.z) < 10
                    ),
                    label
                ).toBe(true)
            } else if (s.kind === 'fishing') {
                // Water of at least 0.5 m within 5 m ahead.
                let depth = 0
                for (let d = 1; d <= 5; d += 0.5) {
                    const x = p.x + Math.cos(s.heading) * d
                    const z = p.z + Math.sin(s.heading) * d
                    const level =
                        ground.surface(x, z) === 'water' ? 2.2 : SEA_LEVEL
                    depth = Math.max(depth, level - ground.height(x, z))
                }
                expect(depth, label).toBeGreaterThan(0.5)
            }
        }
        // People fish from the pier and the quay; they look out from the
        // lighthouse, the summit and the cliffs.
        const at = (kind: LifeSpotKind, id: string, range: number): boolean => {
            const l = island.landmarks.find((m) => m.id === id)!
            return spots.some(
                (s) => s.kind === kind && flat(s.position, l.position) < range
            )
        }
        expect(at('fishing', 'harbor', 150)).toBe(true)
        expect(at('viewpoint', 'lighthouse', 30)).toBe(true)
        expect(at('viewpoint', 'summit', 30)).toBe(true)
        expect(at('viewpoint', 'north-head', 30)).toBe(true)
        expect(at('chat', 'plaza', 30)).toBe(true)
        expect(at('chat', 'clubhouse', 30)).toBe(true)
        expect(at('cafe', 'clubhouse', 30)).toBe(true)
        expect(at('bench', 'plaza', 30)).toBe(true)
    })
})

describe('vehicles', () => {
    const of = (kind: VehicleKind) =>
        island.vehicles.filter((v) => v.kind === kind)

    it('has carts, bikes, jetskis and one seaplane', () => {
        expect(of('cart').length).toBeGreaterThanOrEqual(6)
        expect(of('cart').length).toBeLessThanOrEqual(12)
        expect(of('bike').length).toBeGreaterThanOrEqual(12)
        expect(of('bike').length).toBeLessThanOrEqual(30)
        expect(of('jetski').length).toBeGreaterThanOrEqual(3)
        expect(of('jetski').length).toBeLessThanOrEqual(4)
        expect(of('plane').length).toBe(1)
        for (const v of island.vehicles) {
            expect(v.heading).toBeGreaterThanOrEqual(-Math.PI - 1e-9)
            expect(v.heading).toBeLessThanOrEqual(Math.PI + 1e-9)
        }
    })

    it('parks the carts and the bikes on flat, walkable ground', () => {
        for (const v of [...of('cart'), ...of('bike')]) {
            const p = v.position
            const label = `${v.kind} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`
            const y = ground.walkHeight(p.x, p.z)
            expect(y, label).not.toBeNull()
            expect(p.y, label).toBeCloseTo(y!, 5)
            expect(p.y, label).toBeGreaterThan(0.5)
            const reach = v.kind === 'cart' ? 1.5 : 1
            for (let k = 0; k < 8; k++) {
                const a = (k * Math.PI) / 4
                const x = p.x + Math.cos(a) * reach
                const z = p.z + Math.sin(a) * reach
                const h = ground.walkHeight(x, z)
                expect(h, label).not.toBeNull()
                // Not steeper than 12%.
                expect(Math.abs(h! - p.y) / reach, label).toBeLessThan(0.12)
                expect(
                    ['green', 'tee', 'bunker', 'water', 'sea', 'fairway'],
                    label
                ).not.toContain(ground.surface(x, z))
            }
            // A way to the walking network.
            const near = nearestNode(p.x, p.z)
            expect(near.d, label).toBeLessThan(30)
            expect(blockedWay(nodes[near.index], p, false), label).toBeNull()
        }
        // No tree and no other vehicle is in the way.
        for (const v of island.vehicles) {
            for (const w of island.vehicles) {
                if (v !== w) {
                    const gap =
                        v.kind === 'cart' || w.kind === 'cart' ? 2.5 : 0.6
                    expect(flat(v.position, w.position)).toBeGreaterThan(gap)
                }
            }
            for (const t of island.trees) {
                expect(
                    Math.hypot(t.x - v.position.x, t.z - v.position.z)
                ).toBeGreaterThan(2)
            }
        }
    })

    it('has a cart prop for each cart and a rack for the bikes', () => {
        const cartProps = island.props.filter((p) => p.kind === 'cart')
        expect(cartProps.length).toBe(of('cart').length)
        for (const v of of('cart')) {
            const prop = cartProps.find(
                (p) => p.x === v.position.x && p.z === v.position.z
            )
            expect(prop).toBeDefined()
            // The prop and the vehicle point the same way: the front of a
            // prop is its local +z.
            expect(Math.sin(prop!.rotation)).toBeCloseTo(Math.cos(v.heading), 5)
            expect(Math.cos(prop!.rotation)).toBeCloseTo(Math.sin(v.heading), 5)
        }
        // Carts at the clubhouse, the harbor and some far tees.
        const near = (id: string): number => {
            const l = island.landmarks.find((m) => m.id === id)!
            return of('cart').filter((v) => flat(v.position, l.position) < 45)
                .length
        }
        expect(near('clubhouse')).toBe(4)
        expect(near('harbor')).toBeGreaterThanOrEqual(2)
        expect(near('tee-5') + near('tee-7')).toBeGreaterThanOrEqual(2)

        const racks = island.props.filter((p) => p.kind === 'bikeRack')
        expect(racks.length).toBeGreaterThanOrEqual(4)
        for (const rack of racks) {
            const bikes = of('bike').filter(
                (v) =>
                    Math.hypot(v.position.x - rack.x, v.position.z - rack.z) <
                    2.5
            )
            expect(bikes.length).toBeGreaterThanOrEqual(3)
            expect(bikes.length).toBeLessThanOrEqual(6)
        }
        for (const v of of('bike')) {
            expect(
                racks.some(
                    (r) =>
                        Math.hypot(v.position.x - r.x, v.position.z - r.z) < 2.5
                )
            ).toBe(true)
        }
        for (const id of ['plaza', 'harbor', 'clubhouse', 'south-beach']) {
            const l = island.landmarks.find((m) => m.id === id)!
            expect(
                racks.some(
                    (r) =>
                        Math.hypot(r.x - l.position.x, r.z - l.position.z) < 80
                ),
                id
            ).toBe(true)
        }
    })

    it('floats the jetskis in free water of 1 m or more at a dock', () => {
        for (const v of of('jetski')) {
            const p = v.position
            expect(p.y).toBe(SEA_LEVEL)
            expect(ground.height(p.x, p.z)).toBeLessThanOrEqual(-1)
            // Free water ahead for 60 m, as wide as the jetski.
            for (let d = 0; d <= 60; d += 2) {
                for (const side of [-1.2, 0, 1.2]) {
                    const x =
                        p.x +
                        Math.cos(v.heading) * d -
                        Math.sin(v.heading) * side
                    const z =
                        p.z +
                        Math.sin(v.heading) * d +
                        Math.cos(v.heading) * side
                    expect(ground.height(x, z)).toBeLessThan(-0.7)
                    if (d > 3) {
                        expect(ground.walkHeight(x, z)).toBeNull()
                    }
                }
            }
            // A deck to step on within 4 m, and the walking network on it.
            let deck = false
            for (let k = 0; k < 16; k++) {
                const a = (k * Math.PI) / 8
                for (const r of [2, 3, 4]) {
                    deck ||= onDeck(
                        p.x + Math.cos(a) * r,
                        p.z + Math.sin(a) * r
                    )
                }
            }
            expect(deck).toBe(true)
            expect(nearestNode(p.x, p.z).d).toBeLessThan(12)
            for (const prop of island.props) {
                if (
                    prop.kind === 'boat' ||
                    prop.kind === 'buoy' ||
                    prop.kind === 'rock'
                ) {
                    expect(
                        Math.hypot(prop.x - p.x, prop.z - p.z)
                    ).toBeGreaterThan(25)
                }
            }
        }
    })

    it('moors the seaplane with a free run of 400 m and more', () => {
        const plane = of('plane')[0]
        const p = plane.position
        expect(p.y).toBe(SEA_LEVEL)
        const ux = Math.cos(plane.heading)
        const uz = Math.sin(plane.heading)
        // Out of the harbor bay to the east.
        expect(ux).toBeGreaterThan(0.9)
        for (let d = 0; d <= 450; d += 5) {
            for (const side of [-25, -12, 0, 12, 25]) {
                const x = p.x + ux * d - uz * side
                const z = p.z + uz * d + ux * side
                if (d >= 15 || Math.abs(side) < 5) {
                    expect(
                        ground.height(x, z),
                        `depth at ${x.toFixed(0)}, ${z.toFixed(0)}`
                    ).toBeLessThanOrEqual(-1)
                }
                if (d >= 15) {
                    expect(ground.walkHeight(x, z)).toBeNull()
                }
            }
        }
        // No boat, buoy or rock within 30 m of the run.
        for (const prop of island.props) {
            if (
                prop.kind !== 'boat' &&
                prop.kind !== 'buoy' &&
                prop.kind !== 'rock'
            ) {
                continue
            }
            const along = (prop.x - p.x) * ux + (prop.z - p.z) * uz
            const across = Math.abs((prop.z - p.z) * ux - (prop.x - p.x) * uz)
            if (along > -10 && along < 460) {
                expect(
                    across,
                    `${prop.kind} at ${prop.x}, ${prop.z}`
                ).toBeGreaterThan(30)
            }
        }
        // The run stays on the map.
        expect(p.x + ux * 450).toBeLessThan(island.bounds.maxX - 100)
        // The dock is beside the plane, and the network goes onto it.
        let deck = Infinity
        for (let k = 0; k < 32; k++) {
            const a = (k * Math.PI) / 16
            for (let r = 3; r <= 9; r += 0.5) {
                if (onDeck(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r)) {
                    deck = Math.min(deck, r)
                }
            }
        }
        expect(deck).toBeLessThanOrEqual(7)
        expect(deck).toBeGreaterThanOrEqual(3)
        expect(nearestNode(p.x, p.z).d).toBeLessThan(16)
    })
})

describe('the archery range', () => {
    const range = island.archery!

    it('has targets at 20, 40, 60 and 80 m in front of the line', () => {
        expect(range).not.toBeNull()
        const line = range.shootingLine
        expect(line.y).toBeCloseTo(ground.height(line.x, line.z), 5)
        expect(ground.walkHeight(line.x, line.z)).toBeCloseTo(line.y, 5)
        expect(range.width).toBeGreaterThanOrEqual(8)
        const ux = Math.cos(range.heading)
        const uz = Math.sin(range.heading)
        expect(range.targets.map((t) => t.distance)).toEqual([20, 40, 60, 80])
        for (const t of range.targets) {
            const dx = t.position.x - line.x
            const dz = t.position.z - line.z
            expect(dx * ux + dz * uz).toBeCloseTo(t.distance, 6)
            expect(Math.abs(dz * ux - dx * uz)).toBeLessThan(range.width / 2)
            expect(t.radius).toBeCloseTo(0.6, 6)
            const above =
                t.position.y - ground.height(t.position.x, t.position.z)
            expect(above).toBeGreaterThan(1)
            expect(above).toBeLessThan(1.6)
            // An arrow from the line sees the whole face: the ground
            // between is lower than the bottom of the target.
            for (let s = 0; s <= 1; s += 0.02) {
                const x = line.x + dx * s
                const z = line.z + dz * s
                const sight =
                    line.y + 1.5 + (t.position.y - t.radius - line.y - 1.5) * s
                expect(ground.height(x, z)).toBeLessThan(sight)
            }
        }
        // The targets do not hide each other.
        for (const a of range.targets) {
            for (const b of range.targets) {
                if (a !== b) {
                    const offA =
                        (a.position.z - line.z) * ux -
                        (a.position.x - line.x) * uz
                    const offB =
                        (b.position.z - line.z) * ux -
                        (b.position.x - line.x) * uz
                    expect(Math.abs(offA - offB)).toBeGreaterThan(
                        2 * a.radius + 1
                    )
                }
            }
        }
    })

    it('is on flat, open ground, clear of paths and holes', () => {
        const line = range.shootingLine
        const ux = Math.cos(range.heading)
        const uz = Math.sin(range.heading)
        const half = range.width / 2 + 2
        let low = Infinity
        let high = -Infinity
        for (let d = -2; d <= 83; d += 1) {
            for (let side = -half; side <= half; side += 1) {
                const x = line.x + ux * d - uz * side
                const z = line.z + uz * d + ux * side
                const h = ground.height(x, z)
                low = Math.min(low, h)
                high = Math.max(high, h)
                expect(ground.surface(x, z)).toBe('grass')
                expect(ground.walkHeight(x, z)).not.toBeNull()
                for (const hole of island.holes) {
                    const b = hole.hole.bounds
                    expect(
                        x > b.minX - 100 &&
                            x < b.maxX + 100 &&
                            z > b.minZ - 100 &&
                            z < b.maxZ + 100
                    ).toBe(false)
                }
            }
        }
        expect(high - low).toBeLessThan(1.5)
        const inRange = (x: number, z: number, pad: number): boolean => {
            const d = (x - line.x) * ux + (z - line.z) * uz
            const side = (z - line.z) * ux - (x - line.x) * uz
            return d > -1 && d < 84 + pad && Math.abs(side) < half + pad
        }
        for (const t of island.trees) {
            expect(inRange(t.x, t.z, t.radius)).toBe(false)
        }
        for (const path of island.paths) {
            for (const p of path.points) {
                expect(inRange(p.x, p.z, path.width / 2 + 3)).toBe(false)
            }
        }
        for (const n of nodes) {
            expect(inRange(n.x, n.z, 2)).toBe(false)
        }
        for (const s of island.lifeSpots) {
            expect(inRange(s.position.x, s.position.z, 2)).toBe(false)
        }
        for (const b of island.buildings) {
            expect(inRange(b.x, b.z, 6)).toBe(false)
        }
    })

    it('has a bank behind the targets, straw bales and a way to it', () => {
        const line = range.shootingLine
        const ux = Math.cos(range.heading)
        const uz = Math.sin(range.heading)
        const last = range.targets[range.targets.length - 1]
        const base = ground.height(last.position.x, last.position.z)
        let top = -Infinity
        for (let d = 4; d <= 30; d += 1) {
            top = Math.max(
                top,
                ground.height(
                    last.position.x + ux * d,
                    last.position.z + uz * d
                )
            )
        }
        expect(top - base).toBeGreaterThan(2)
        for (const t of range.targets) {
            expect(
                island.props.filter(
                    (p) =>
                        p.kind === 'bale' &&
                        Math.hypot(p.x - t.position.x, p.z - t.position.z) < 2.5
                ).length
            ).toBeGreaterThanOrEqual(3)
        }
        expect(
            island.props.some((p) => p.kind === 'sign' && p.label === 'Archery')
        ).toBe(true)
        const near = nearestNode(line.x, line.z)
        expect(near.d).toBeLessThan(20)
        expect(blockedWay(nodes[near.index], line, false)).toBeNull()
        expect(island.landmarks.some((l) => l.id === 'archery')).toBe(true)
    })
})
