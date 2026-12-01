import { describe, expect, it } from 'vitest'

import { createGround, validateHole } from '../../../games/resort/src/course'
import { pinSlope } from '../../../games/resort/src/course/validate'
import {
    ISLAND_VERSION,
    createIslandGround,
    dailyIslandHole,
    generateIsland,
    holeVariant,
} from '../../../games/resort/src/island'
import {
    atan2,
    resampleSmooth,
    sampleField,
    sampleSmooth,
} from '../../../games/resort/src/island/math'
import type { HoleData, Vec2 } from '../../../games/resort/src/shared/hole'
import { ISLAND_SURFACE_IDS } from '../../../games/resort/src/shared/island'

const island = generateIsland()
const ground = createIslandGround(island)

/** FNV-1a over the bytes of typed arrays and numbers. */
function fingerprint(parts: (ArrayBufferView | number[])[]): string {
    let h = 0x811c9dc5
    for (const part of parts) {
        const view = Array.isArray(part) ? Float64Array.from(part) : part
        const bytes = new Uint8Array(
            view.buffer,
            view.byteOffset,
            view.byteLength
        )
        for (let i = 0; i < bytes.length; i++) {
            h = Math.imul(h ^ bytes[i], 0x01000193)
        }
    }
    return (h >>> 0).toString(16).padStart(8, '0')
}

function lineLength(line: readonly Vec2[]): number {
    let total = 0
    for (let i = 1; i < line.length; i++) {
        total += Math.hypot(
            line[i].x - line[i - 1].x,
            line[i].z - line[i - 1].z
        )
    }
    return total
}

describe('island data', () => {
    it('is version 1 and is cached', () => {
        expect(ISLAND_VERSION).toBe(1)
        expect(island.version).toBe(1)
        expect(generateIsland()).toBe(island)
    })

    it('has a fixed fingerprint', () => {
        // The island is the same on every device and in every session. A
        // change here means saved rounds and daily holes change: make a
        // new island version for that.
        const print = fingerprint([
            island.terrain.heights,
            island.surfaces.data,
            island.trees.flatMap((t) => [
                t.x,
                t.z,
                t.y,
                t.height,
                t.radius,
                t.variant ?? -1,
            ]),
            island.buildings.flatMap((b) => [b.x, b.z, b.y, b.rotation]),
            island.props.flatMap((p) => [p.x, p.z, p.y]),
            island.vehicles.flatMap((v) => [
                v.position.x,
                v.position.y,
                v.position.z,
                v.heading,
            ]),
            island.nav.nodes.flatMap((n) => [n.x, n.y, n.z]),
            island.nav.edges.flatMap((e) => e),
            island.lifeSpots.flatMap((l) => [
                l.position.x,
                l.position.y,
                l.position.z,
                l.heading,
                l.node,
            ]),
            island.archery!.targets.flatMap((t) => [
                t.position.x,
                t.position.y,
                t.position.z,
            ]),
            ...island.holes.flatMap((h) => [
                h.hole.terrain.heights,
                h.hole.greenField.heights,
                h.hole.surfaces.data,
                h.pins.flatMap((p) => [p.x, p.y, p.z]),
            ]),
        ])
        expect(print).toBe('15b71243')
    })

    it('keeps the ground of the nine holes of the first island', () => {
        // The scenery of the island can change; the holes cannot. This is
        // the print of the island before the vehicles and the island life
        // came: the terrain, the green, the surfaces, the pins, the plan,
        // the tee and the bounds of each hole.
        const print = fingerprint(
            island.holes.flatMap((h) => [
                h.hole.terrain.heights,
                h.hole.greenField.heights,
                h.hole.surfaces.data,
                h.pins.flatMap((p) => [p.x, p.y, p.z]),
                (h.targets ?? []).flatMap((p) => [p.x, p.z]),
                [
                    h.hole.tee.x,
                    h.hole.tee.y,
                    h.hole.tee.z,
                    h.hole.pin.x,
                    h.hole.pin.y,
                    h.hole.pin.z,
                ],
                [
                    h.hole.bounds.minX,
                    h.hole.bounds.minZ,
                    h.hole.bounds.maxX,
                    h.hole.bounds.maxZ,
                ],
            ])
        )
        expect(print).toBe('71e9b0fc')
    })

    it('has the map size of the contract', () => {
        const b = island.bounds
        expect(b.maxX - b.minX).toBe(3400)
        expect(b.maxZ - b.minZ).toBe(2600)
        expect(island.terrain.cellSize).toBe(4)
        expect(island.surfaces.cellSize).toBe(2)
        expect(island.terrain.heights.length).toBe(
            island.terrain.cols * island.terrain.rows
        )
        expect(island.surfaces.data.length).toBe(
            island.surfaces.cols * island.surfaces.rows
        )
        // Land: about 2.4 km by 1.6 km, with a mountain of 100 to 180 m.
        const main = island.coastlines[0]
        const xs = main.map((p) => p.x)
        const zs = main.map((p) => p.z)
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2200)
        expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(1500)
        let top = -Infinity
        for (const h of island.terrain.heights) {
            top = Math.max(top, h)
        }
        expect(top).toBeGreaterThan(100)
        expect(top).toBeLessThan(185)
        // The edge of the map is sea.
        expect(ground.surface(b.minX + 3, 0)).toBe('sea')
        expect(ground.surface(0, b.maxZ - 3)).toBe('sea')
    })

    it('has every kind of ground', () => {
        const seen = new Set<number>()
        for (const v of island.surfaces.data) {
            seen.add(v)
        }
        expect(seen.size).toBe(ISLAND_SURFACE_IDS.length)
    })

    it('has a town, a harbor, a clubhouse and a lighthouse', () => {
        const kinds = island.buildings.map((b) => b.kind)
        for (const kind of [
            'clubhouse',
            'lighthouse',
            'hotel',
            'cafe',
            'shop',
            'house',
            'boathouse',
            'hut',
            'pavilion',
            'chapel',
            'townhall',
            'school',
        ]) {
            expect(kinds).toContain(kind)
        }
        // The town: buildings within 170 m of the plaza.
        const plaza = island.landmarks.find((l) => l.id === 'plaza')!
        const town = island.buildings.filter(
            (b) =>
                Math.hypot(b.x - plaza.position.x, b.z - plaza.position.z) < 170
        )
        expect(town.length).toBeGreaterThanOrEqual(25)
        expect(town.length).toBeLessThanOrEqual(45)
        expect(island.buildings.length).toBeLessThanOrEqual(60)
        // Buildings stand on dry land and do not overlap.
        for (const b of island.buildings) {
            expect(b.y).toBeGreaterThan(1)
            expect(b.y).toBeCloseTo(ground.height(b.x, b.z), 5)
            for (const other of island.buildings) {
                if (other !== b) {
                    expect(
                        Math.hypot(b.x - other.x, b.z - other.z)
                    ).toBeGreaterThan(
                        (Math.min(b.width, b.depth) +
                            Math.min(other.width, other.depth)) /
                            2
                    )
                }
            }
        }
        const propKinds = new Set(island.props.map((p) => p.kind))
        for (const kind of [
            'fountain',
            'bench',
            'lamp',
            'stall',
            'umbrella',
            'lounger',
            'boat',
            'buoy',
            'flagpole',
            'sign',
            'ballWasher',
            'cart',
            'planter',
            'rock',
            'bikeRack',
            'table',
            'crate',
            'bale',
            'hedge',
            'wall',
            'shrub',
            'flowers',
            'reeds',
            'fuelPump',
            'busStop',
            'windsock',
        ] as const) {
            expect(propKinds).toContain(kind)
        }
        // Boats and buoys float on the sea.
        for (const p of island.props) {
            if (p.kind === 'boat' || p.kind === 'buoy') {
                expect(p.y).toBe(0)
                expect(ground.height(p.x, p.z)).toBeLessThan(-0.5)
            }
        }
        expect(island.decks.map((d) => d.kind)).toEqual(
            expect.arrayContaining(['pier', 'bridge', 'boardwalk', 'terrace'])
        )
        const ids = island.landmarks.map((l) => l.id)
        for (const id of [
            'harbor',
            'plaza',
            'clubhouse',
            'lighthouse',
            'summit',
            'south-beach',
            'tee-1',
            'tee-9',
        ]) {
            expect(ids).toContain(id)
        }
    })

    it('keeps the number of trees low enough for phones', () => {
        expect(island.trees.length).toBeGreaterThan(2500)
        expect(island.trees.length).toBeLessThan(5000)
        const kinds = new Set(island.trees.map((t) => t.kind))
        expect([...kinds].sort()).toEqual(['broadleaf', 'palm', 'pine'])
        // Each tree has a look, and each look of the renderer is there:
        // three palms and four broadleaf trees.
        const looks = new Set<string>()
        for (const t of island.trees) {
            expect(t.variant).toBeGreaterThanOrEqual(0)
            expect(t.variant).toBeLessThanOrEqual(1)
            const v = t.variant!
            if (t.kind === 'palm') {
                looks.add(v < 0.5 ? 'coconut' : v < 0.8 ? 'royal' : 'fan')
            } else if (t.kind === 'broadleaf') {
                looks.add(
                    v < 0.45
                        ? 'mango'
                        : v < 0.7
                          ? 'spreading'
                          : v < 0.85
                            ? 'pink'
                            : 'flame'
                )
            }
        }
        expect(looks.size).toBe(7)
        // The small plants are props, not trees.
        const plants = island.props.filter(
            (p) =>
                p.kind === 'shrub' || p.kind === 'reeds' || p.kind === 'flowers'
        )
        expect(plants.length).toBeGreaterThan(150)
        expect(island.props.length).toBeLessThan(1300)
        // No tree stands in the water, on sand, on short grass or on a path.
        for (const t of island.trees) {
            expect(['grass', 'rough', 'forest']).toContain(
                ground.surface(t.x, t.z)
            )
            expect(t.y).toBeCloseTo(ground.height(t.x, t.z), 5)
        }
    })
})

describe('island ground', () => {
    it('starts the walk on dry land in the town', () => {
        const s = island.spawn.position
        expect(ground.walkHeight(s.x, s.z)).toBeCloseTo(s.y, 5)
        expect(ground.surface(s.x, s.z)).toBe('paved')
    })

    it('stops a walker at deep water, buildings and the map edge', () => {
        const b = island.bounds
        expect(ground.walkHeight(b.minX + 50, b.minZ + 50)).toBeNull()
        expect(ground.walkHeight(b.minX - 5, 0)).toBeNull()
        expect(ground.walkHeight(b.maxX - 2, 0)).toBeNull()
        const club = island.buildings.find((g) => g.kind === 'clubhouse')!
        expect(ground.walkHeight(club.x, club.z)).toBeNull()
        expect(
            ground.walkHeight(club.x + club.depth / 2 + 3, club.z)
        ).not.toBeNull()
        // A pavilion is an open roof.
        const roof = island.buildings.find((g) => g.kind === 'pavilion')!
        expect(ground.walkHeight(roof.x, roof.z)).not.toBeNull()
    })

    it('carries a walker on the decks over the water', () => {
        for (const deck of island.decks) {
            for (let i = 1; i < deck.points.length; i++) {
                const p = deck.points[i - 1]
                const q = deck.points[i]
                const x = (p.x + q.x) / 2
                const z = (p.z + q.z) / 2
                const y = ground.walkHeight(x, z)
                expect(y).not.toBeNull()
                expect(y!).toBeGreaterThanOrEqual((p.y + q.y) / 2 - 1e-6)
                // A deck is a ramp that a walker can go up.
                const run = Math.hypot(q.x - p.x, q.z - p.z)
                expect(Math.abs(q.y - p.y) / run).toBeLessThan(0.3)
            }
        }
        const pier = island.decks.find((d) => d.kind === 'pier')!
        const end = pier.points[pier.points.length - 1]
        expect(ground.height(end.x, end.z)).toBeLessThan(-1)
        expect(ground.walkHeight(end.x, end.z)).toBeCloseTo(end.y, 5)
        // Beside the pier the water is too deep.
        expect(ground.walkHeight(end.x - 10, end.z + 12)).toBeNull()
    })

    it('stops a walker at the lagoon', () => {
        expect(island.water.length).toBeGreaterThanOrEqual(3)
        for (const w of island.water) {
            expect(w.level).toBeGreaterThan(0)
            expect(w.outline.length).toBeGreaterThan(3)
        }
        // The lagoon is too deep to wade (a creek is not).
        const lagoon = island.water[0]
        let x = 0
        let z = 0
        for (const p of lagoon.outline) {
            x += p.x / lagoon.outline.length
            z += p.z / lagoon.outline.length
        }
        expect(ground.surface(x, z)).toBe('water')
        expect(ground.height(x, z)).toBeLessThan(lagoon.level - 1)
        expect(ground.walkHeight(x, z)).toBeNull()
        // The shore of the lagoon is dry.
        expect(ground.walkHeight(-100, 132)).not.toBeNull()
    })

    it('lets a walker reach every tee, green and landmark from the start', () => {
        // Flood fill on a 2 m grid over walkHeight. A step may not be
        // steeper than 1.3 m in 2 m, so cliffs do not count as ways.
        const b = island.bounds
        const cell = 2
        const cols = Math.floor((b.maxX - b.minX) / cell)
        const rows = Math.floor((b.maxZ - b.minZ) / cell)
        const heights = new Float32Array(cols * rows)
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const y = ground.walkHeight(
                    b.minX + c * cell,
                    b.minZ + r * cell
                )
                heights[r * cols + c] = y === null ? NaN : y
            }
        }
        const index = (x: number, z: number): number =>
            Math.round((z - b.minZ) / cell) * cols +
            Math.round((x - b.minX) / cell)
        const reached = new Uint8Array(cols * rows)
        const start = index(island.spawn.position.x, island.spawn.position.z)
        const queue = new Int32Array(cols * rows)
        let head = 0
        let tail = 0
        queue[tail++] = start
        reached[start] = 1
        while (head < tail) {
            const i = queue[head++]
            const c = i % cols
            const r = (i - c) / cols
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    const nc = c + dc
                    const nr = r + dr
                    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) {
                        continue
                    }
                    const j = nr * cols + nc
                    if (
                        reached[j] === 0 &&
                        Math.abs(heights[j] - heights[i]) < 1.3
                    ) {
                        reached[j] = 1
                        queue[tail++] = j
                    }
                }
            }
        }
        const missing: string[] = []
        for (const h of island.holes) {
            if (!reached[index(h.teeBox.center.x, h.teeBox.center.z)]) {
                missing.push(`tee ${h.number}`)
            }
            if (!reached[index(h.hole.pin.x, h.hole.pin.z)]) {
                missing.push(`green ${h.number}`)
            }
        }
        for (const l of island.landmarks) {
            if (!reached[index(l.position.x, l.position.z)]) {
                missing.push(l.id)
            }
        }
        expect(missing).toEqual([])
    })
})

describe('the nine holes', () => {
    const holes = island.holes

    it('has the right pars and lengths', () => {
        expect(holes.map((h) => h.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
        expect(holes.map((h) => h.hole.par)).toEqual([
            4, 5, 3, 4, 4, 3, 5, 4, 4,
        ])
        const yards =
            holes.reduce((sum, h) => sum + lineLength(h.hole.centerline), 0) /
            0.9144
        expect(yards).toBeGreaterThan(2900)
        expect(yards).toBeLessThan(3300)
        for (const h of holes) {
            expect(h.name.length).toBeGreaterThan(3)
            expect(h.hole.number).toBe(h.number)
            expect(h.hole.version).toBe(1)
            expect(h.hole.conditions).toEqual({
                windSpeed: 0,
                windDirection: 0,
                airDensity: 1.225,
                stimp: 10,
            })
        }
    })

    it('makes a walking loop from the clubhouse', () => {
        const club = island.buildings.find((g) => g.kind === 'clubhouse')!
        const first = holes[0].hole.tee
        const last = holes[8].hole.pin
        expect(Math.hypot(first.x - club.x, first.z - club.z)).toBeLessThan(130)
        expect(Math.hypot(last.x - club.x, last.z - club.z)).toBeLessThan(130)
        for (let i = 0; i < 8; i++) {
            const green = holes[i].hole.pin
            const tee = holes[i + 1].hole.tee
            expect(Math.hypot(tee.x - green.x, tee.z - green.z)).toBeLessThan(
                200
            )
        }
    })

    it('passes the playability checks of the course module', () => {
        for (const h of holes) {
            const check = validateHole(h.hole)
            expect(check.issues, `hole ${h.number}`).toEqual([])
        }
    })

    it('has a tee box that fits the tee', () => {
        for (const h of holes) {
            const g = createGround(h.hole)
            const t = h.teeBox
            expect(t.center).toEqual(h.hole.tee)
            const next = h.hole.centerline[1]
            expect(t.heading).toBeCloseTo(
                Math.atan2(next.z - h.hole.tee.z, next.x - h.hole.tee.x),
                1
            )
            // The corners of the box are on the tee surface.
            const ux = Math.cos(t.heading)
            const uz = Math.sin(t.heading)
            for (const [a, c] of [
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
            ]) {
                const along = a * (t.halfDepth - 0.8)
                const across = c * (t.halfWidth - 0.8)
                expect(
                    g.surface(
                        t.center.x + ux * along - uz * across,
                        t.center.z + uz * along + ux * across
                    )
                ).toBe('tee')
            }
            expect(h.hole.tee.y).toBeCloseTo(
                g.height(h.hole.tee.x, h.hole.tee.z),
                5
            )
        }
    })

    it('fits each hole into the island terrain', () => {
        const t = island.terrain
        for (const h of holes) {
            const g = createGround(h.hole)
            const b = h.hole.bounds
            let worst = 0
            // At the points of the island grid the two terrains agree.
            for (let z = b.minZ; z <= b.maxZ; z += 4) {
                for (let x = b.minX; x <= b.maxX; x += 4) {
                    worst = Math.max(
                        worst,
                        Math.abs(g.height(x, z) - sampleField(t, x, z))
                    )
                }
            }
            expect(worst, `hole ${h.number}`).toBeLessThan(0.03)
            // On the edge of the hole they agree everywhere.
            let seam = 0
            for (let x = b.minX; x <= b.maxX; x += 1) {
                for (const z of [b.minZ, b.maxZ]) {
                    seam = Math.max(
                        seam,
                        Math.abs(g.height(x, z) - sampleField(t, x, z))
                    )
                }
            }
            for (let z = b.minZ; z <= b.maxZ; z += 1) {
                for (const x of [b.minX, b.maxX]) {
                    seam = Math.max(
                        seam,
                        Math.abs(g.height(x, z) - sampleField(t, x, z))
                    )
                }
            }
            expect(seam, `hole ${h.number}`).toBeLessThan(0.001)
            // The sea in the hole is water, and it is inside the bounds.
            expect(b.minX).toBeGreaterThanOrEqual(island.bounds.minX)
            expect(b.maxX).toBeLessThanOrEqual(island.bounds.maxX)
            const data = h.hole.surfaces.data
            expect(data.length).toBe(
                h.hole.surfaces.cols * h.hole.surfaces.rows
            )
            // Inside the bounds only the high cliffs of hole 5 are out of
            // bounds.
            expect(data.includes(7)).toBe(h.number === 5)
        }
    })

    it('has 3 to 5 fair pins on each green', () => {
        for (const h of holes) {
            expect(h.pins.length).toBeGreaterThanOrEqual(3)
            expect(h.pins.length).toBeLessThanOrEqual(5)
            expect(h.pins[0]).toEqual(h.hole.pin)
            const g = createGround(h.hole)
            for (const p of h.pins) {
                expect(p.y).toBeCloseTo(g.height(p.x, p.z), 5)
                expect(pinSlope(g, p.x, p.z)).toBeLessThanOrEqual(0.026)
                for (let k = 0; k < 8; k++) {
                    const a = (k * Math.PI) / 4
                    expect(
                        g.surface(p.x + 3 * Math.cos(a), p.z + 3 * Math.sin(a))
                    ).toBe('green')
                }
            }
            // The pins are apart from each other.
            for (let i = 0; i < h.pins.length; i++) {
                for (let j = 0; j < i; j++) {
                    expect(
                        Math.hypot(
                            h.pins[i].x - h.pins[j].x,
                            h.pins[i].z - h.pins[j].z
                        )
                    ).toBeGreaterThan(3)
                }
            }
            // Each pin gives a valid hole.
            for (let i = 1; i < h.pins.length; i++) {
                const data: HoleData = holeVariant(h, { pin: i })
                expect(data.pin).toEqual(h.pins[i])
                expect(validateHole(data).issues).toEqual([])
            }
        }
    })

    it('keeps the holes apart', () => {
        for (let i = 0; i < holes.length; i++) {
            for (let j = 0; j < i; j++) {
                const a = holes[i].hole.centerline
                const b = holes[j].hole.centerline
                let nearest = Infinity
                for (const p of a) {
                    for (const q of b) {
                        nearest = Math.min(
                            nearest,
                            Math.hypot(p.x - q.x, p.z - q.z)
                        )
                    }
                }
                // Only a green and the next tee are near each other.
                expect(
                    nearest,
                    `holes ${holes[j].number} and ${holes[i].number}`
                ).toBeGreaterThan(50)
            }
        }
        // Fairways, greens and tees of two holes never share ground: in
        // the island surfaces every golf cell is at least 20 m from the
        // centre line of every other hole... checked by the distance above.
    })

    it('gives a plan for each hole', () => {
        for (const h of holes) {
            const targets = h.targets!
            expect(targets.length).toBe(h.hole.par - 2)
            const g = createGround(h.hole)
            const last = targets[targets.length - 1]
            expect(g.surface(last.x, last.z)).toBe('green')
            for (const p of targets.slice(0, -1)) {
                expect(g.surface(p.x, p.z)).toBe('fairway')
            }
        }
    })
})

describe('island maths', () => {
    it('gives the same smooth samples one by one and for a grid', () => {
        const t = island.terrain
        const grid = resampleSmooth(t, -700, 400, 0.5, 40, 30)
        let worst = 0
        for (let r = 0; r < 30; r++) {
            for (let c = 0; c < 40; c++) {
                const x = -700 + c * 0.5
                const z = 400 + r * 0.5
                worst = Math.max(
                    worst,
                    Math.abs(grid[r * 40 + c] - sampleSmooth(t, x, z))
                )
                if (x % 4 === 0 && z % 4 === 0) {
                    // Exact at the points of the coarse grid.
                    expect(grid[r * 40 + c]).toBe(sampleField(t, x, z))
                }
            }
        }
        expect(worst).toBeLessThan(1e-4)
    })

    it('has a deterministic atan2', () => {
        for (const [z, x] of [
            [0, 1],
            [1, 0],
            [0, -1],
            [-1, 0],
            [3, 4],
            [-2, 5],
            [2, -7],
            [-6, -1],
        ]) {
            expect(atan2(z, x)).toBeCloseTo(Math.atan2(z, x), 12)
        }
    })
})

describe('hole 5 on the cliffs', () => {
    it('has the cliff edge and the sea below as out of bounds', () => {
        const data = island.holes[4].hole
        const g = createGround(data)
        const mid = data.centerline[Math.floor(data.centerline.length / 2)]
        // Go west from the middle of the fairway: fairway, rough, then out
        // of bounds at the cliff, and no water.
        const seen: string[] = []
        for (let x = mid.x; x > data.bounds.minX + 1; x -= 1) {
            const s = g.surface(x, mid.z)
            if (seen[seen.length - 1] !== s) {
                seen.push(s)
            }
        }
        expect(seen[0]).toBe('fairway')
        expect(seen[seen.length - 1]).toBe('ob')
        expect(seen).not.toContain('water')
        // The cliff is high there.
        let edge = mid.x
        while (g.surface(edge, mid.z) !== 'ob') {
            edge -= 1
        }
        expect(g.height(edge + 4, mid.z)).toBeGreaterThan(8)
        expect(mid.x - edge).toBeGreaterThan(30)
    })
})

describe('daily hole', () => {
    it('is the same for the same date', () => {
        const a = dailyIslandHole(island, '2026-12-01')
        const b = dailyIslandHole(island, '2026-12-01')
        expect(a.hole.number).toBe(b.hole.number)
        expect(a.data.pin).toEqual(b.data.pin)
        expect(a.data.conditions).toEqual(b.data.conditions)
    })

    it('changes the hole, the pin and the wind over the days', () => {
        const numbers = new Set<number>()
        const pins = new Set<string>()
        let strongest = 0
        for (let day = 1; day <= 90; day++) {
            const date = `2027-${String(1 + Math.floor((day - 1) / 30)).padStart(2, '0')}-${String(1 + ((day - 1) % 30)).padStart(2, '0')}`
            const d = dailyIslandHole(island, date)
            numbers.add(d.hole.number)
            pins.add(`${d.hole.number}:${d.data.pin.x}:${d.data.pin.z}`)
            const c = d.data.conditions
            expect(c.windSpeed).toBeGreaterThanOrEqual(0)
            expect(c.windSpeed).toBeLessThanOrEqual(5.6)
            expect(Math.abs(c.windDirection)).toBeLessThanOrEqual(Math.PI)
            expect(c.stimp).toBe(10)
            expect(d.hole.pins).toContainEqual(d.data.pin)
            strongest = Math.max(strongest, c.windSpeed)
        }
        expect(numbers.size).toBe(9)
        expect(pins.size).toBeGreaterThan(20)
        expect(strongest).toBeGreaterThan(3.5)
    })
})
