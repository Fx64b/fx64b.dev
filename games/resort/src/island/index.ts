// The island module: the fixed resort island and queries on it. No Three.js
// and no DOM.
//
// STUB: this first version only fixes the API. It builds a plain round
// island and places nine Fairway seed holes on it, moved into the world
// frame. The island generator (a later version of this folder) replaces
// the inside of these functions; the exported names and types stay.
import { createGround, generateHole } from '../course'
import { hashString } from '../course/prng'
import type {
    Heightfield,
    HoleConditions,
    HoleData,
    Tree,
    Vec2,
    Vec3,
} from '../shared/hole'
import {
    ISLAND_SURFACE_IDS,
    type IslandData,
    type IslandHole,
    type IslandSurfaceId,
    SEA_LEVEL,
} from '../shared/island'

export const ISLAND_VERSION = 0

/** Ground queries on the island, for walking and the map. */
export interface IslandGround {
    /** Terrain height (the sea floor below SEA_LEVEL). */
    height(x: number, z: number): number
    /** Height of the surface a walker stands on: a deck (pier, bridge,
     *  terrace) where there is one, else the terrain. null where a walker
     *  cannot go: water deeper than 0.6 m, inside a building, off the map. */
    walkHeight(x: number, z: number): number | null
    surface(x: number, z: number): IslandSurfaceId
}

let cached: IslandData | null = null

/** The island. Built once, then cached; identical on every device. */
export function generateIsland(): IslandData {
    if (!cached) {
        cached = buildStub()
    }
    return cached
}

export function createIslandGround(island: IslandData): IslandGround {
    const t = island.terrain
    const s = island.surfaces
    const height = (x: number, z: number) => sampleField(t, x, z)
    const surface = (x: number, z: number): IslandSurfaceId => {
        const c = Math.floor((x - s.originX) / s.cellSize)
        const r = Math.floor((z - s.originZ) / s.cellSize)
        if (c < 0 || r < 0 || c >= s.cols || r >= s.rows) {
            return 'sea'
        }
        return ISLAND_SURFACE_IDS[s.data[r * s.cols + c]]
    }
    const b = island.bounds
    return {
        height,
        surface,
        walkHeight(x, z) {
            if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) {
                return null
            }
            const h = height(x, z)
            return h < SEA_LEVEL - 0.6 ? null : Math.max(h, SEA_LEVEL - 0.6)
        },
    }
}

/** Options for one play of an island hole. */
export interface HoleVariant {
    /** Index into IslandHole.pins. */
    pin?: number
    conditions?: Partial<HoleConditions>
}

/** The HoleData for one play of an island hole: the same hole with another
 *  pin and other conditions. */
export function holeVariant(hole: IslandHole, variant: HoleVariant): HoleData {
    const pin = hole.pins[variant.pin ?? 0] ?? hole.hole.pin
    return {
        ...hole.hole,
        pin: { ...pin },
        conditions: { ...hole.hole.conditions, ...variant.conditions },
    }
}

/** The daily challenge: one island hole per day, with its own pin and
 *  wind. `date` is 'YYYY-MM-DD'. */
export function dailyIslandHole(
    island: IslandData,
    date: string
): { hole: IslandHole; data: HoleData } {
    const h = hashString(`resort:daily:${date}`)
    const hole = island.holes[h[0] % island.holes.length]
    const pin = h[1] % hole.pins.length
    const windSpeed = ((h[2] % 1000) / 1000) * 6
    const windDirection = (h[3] % 6283) / 1000 - Math.PI
    return {
        hole,
        data: holeVariant(hole, {
            pin,
            conditions: { windSpeed, windDirection },
        }),
    }
}

// --- Stub island -------------------------------------------------------------

const RADIUS = 1300
const HALF = 1800
const CELL = 4
const SURFACE_CELL = 4

function buildStub(): IslandData {
    const cols = Math.round((2 * HALF) / CELL) + 1
    const heights = new Float32Array(cols * cols)
    for (let r = 0; r < cols; r++) {
        for (let c = 0; c < cols; c++) {
            const x = -HALF + c * CELL
            const z = -HALF + r * CELL
            heights[r * cols + c] = stubHeight(x, z)
        }
    }
    const terrain: Heightfield = {
        originX: -HALF,
        originZ: -HALF,
        cellSize: CELL,
        cols,
        rows: cols,
        heights,
    }

    const holes: IslandHole[] = []
    for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        const at = { x: Math.cos(a) * 700, z: Math.sin(a) * 700 }
        const raw = generateHole(`resort-stub-${i + 1}`)
        const hole = moveHole(raw, at.x - raw.tee.x, at.z - raw.tee.z, 4)
        holes.push({
            number: i + 1,
            name: `Hole ${i + 1}`,
            hole,
            teeBox: {
                center: { ...hole.tee },
                heading: Math.atan2(
                    hole.pin.z - hole.tee.z,
                    hole.pin.x - hole.tee.x
                ),
                halfWidth: 4,
                halfDepth: 5,
            },
            pins: [{ ...hole.pin }],
        })
    }

    const scols = Math.round((2 * HALF) / SURFACE_CELL)
    const data = new Uint8Array(scols * scols)
    const idx = (id: IslandSurfaceId) => ISLAND_SURFACE_IDS.indexOf(id)
    const grounds = holes.map((h) => ({ h: h.hole, g: createGround(h.hole) }))
    for (let r = 0; r < scols; r++) {
        for (let c = 0; c < scols; c++) {
            const x = -HALF + (c + 0.5) * SURFACE_CELL
            const z = -HALF + (r + 0.5) * SURFACE_CELL
            const d = Math.hypot(x, z)
            let id: IslandSurfaceId =
                d > RADIUS ? 'sea' : d > RADIUS - 40 ? 'beach' : 'grass'
            for (const { h, g } of grounds) {
                const b = h.bounds
                if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) {
                    const s = g.surface(x, z)
                    if (s !== 'ob' && s !== 'rough') {
                        id = s
                    }
                }
            }
            data[r * scols + c] = idx(id)
        }
    }

    const trees: Tree[] = holes.flatMap((h) => h.hole.trees)
    const coast: Vec2[] = []
    for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2
        coast.push({ x: Math.cos(a) * RADIUS, z: Math.sin(a) * RADIUS })
    }
    return {
        version: ISLAND_VERSION,
        bounds: { minX: -HALF, minZ: -HALF, maxX: HALF, maxZ: HALF },
        terrain,
        surfaces: {
            originX: -HALF,
            originZ: -HALF,
            cellSize: SURFACE_CELL,
            cols: scols,
            rows: scols,
            data,
        },
        coastlines: [coast],
        water: holes.flatMap((h) => h.hole.water),
        trees,
        buildings: [],
        props: [],
        paths: [],
        decks: [],
        landmarks: [],
        holes,
        spawn: {
            position: { x: 0, y: stubHeight(0, 0), z: 0 },
            heading: 0,
        },
    }
}

function stubHeight(x: number, z: number): number {
    const d = Math.hypot(x, z)
    // A plateau at 4 m that falls to the sea floor past the beach.
    if (d < RADIUS - 60) {
        return 4
    }
    if (d < RADIUS + 60) {
        return 4 - ((d - (RADIUS - 60)) / 120) * 8
    }
    return -4
}

/** A copy of a hole moved by (dx, dz) and lifted by dy. */
function moveHole(h: HoleData, dx: number, dz: number, dy: number): HoleData {
    const p2 = (p: Vec2): Vec2 => ({ x: p.x + dx, z: p.z + dz })
    const p3 = (p: Vec3): Vec3 => ({ x: p.x + dx, y: p.y + dy, z: p.z + dz })
    const field = (f: Heightfield): Heightfield => ({
        ...f,
        originX: f.originX + dx,
        originZ: f.originZ + dz,
        heights: f.heights.map((v) => v + dy),
    })
    return {
        ...h,
        bounds: {
            minX: h.bounds.minX + dx,
            minZ: h.bounds.minZ + dz,
            maxX: h.bounds.maxX + dx,
            maxZ: h.bounds.maxZ + dz,
        },
        tee: p3(h.tee),
        pin: p3(h.pin),
        centerline: h.centerline.map(p2),
        terrain: field(h.terrain),
        greenField: field(h.greenField),
        surfaces: {
            ...h.surfaces,
            originX: h.surfaces.originX + dx,
            originZ: h.surfaces.originZ + dz,
        },
        bunkers: h.bunkers.map((b) => ({ ...b, outline: b.outline.map(p2) })),
        water: h.water.map((w) => ({
            outline: w.outline.map(p2),
            level: w.level + dy,
        })),
        trees: h.trees.map((t) => ({
            ...t,
            x: t.x + dx,
            y: t.y + dy,
            z: t.z + dz,
        })),
    }
}

function sampleField(f: Heightfield, x: number, z: number): number {
    let fx = (x - f.originX) / f.cellSize
    let fz = (z - f.originZ) / f.cellSize
    fx = Math.min(Math.max(fx, 0), f.cols - 1.001)
    fz = Math.min(Math.max(fz, 0), f.rows - 1.001)
    const c = Math.floor(fx)
    const r = Math.floor(fz)
    const u = fx - c
    const v = fz - r
    const i = r * f.cols + c
    const a = f.heights[i] + (f.heights[i + 1] - f.heights[i]) * u
    const b =
        f.heights[i + f.cols] +
        (f.heights[i + f.cols + 1] - f.heights[i + f.cols]) * u
    return a + (b - a) * v
}
