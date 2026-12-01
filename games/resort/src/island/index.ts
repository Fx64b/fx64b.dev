// The island module: the fixed resort island and queries on it. No Three.js
// and no DOM.
//
// The island is made by hand (layout.ts) and built by build.ts. It is
// always the same: there is no seed to choose.
import { cos, sin } from '../course/dmath'
import { hashString } from '../course/prng'
import type { HoleConditions, HoleData, Vec2 } from '../shared/hole'
import {
    ISLAND_SURFACE_IDS,
    type IslandData,
    type IslandHole,
    type IslandSurfaceId,
} from '../shared/island'
import { ISLAND_VERSION, buildIsland } from './build'

export { ISLAND_VERSION }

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
        cached = buildIsland()
    }
    return cached
}

/** A walker can wade this deep. */
const WADE_DEPTH = 0.6
/** A walker stays this far inside the edge of the map. */
const MAP_EDGE = 6
/** Cell size of the lookup grid for decks and buildings, in m. */
const LOOKUP_CELL = 16

export function createIslandGround(island: IslandData): IslandGround {
    const t = island.terrain
    const tH = t.heights
    const tCols = t.cols
    const tMaxC = t.cols - 1
    const tMaxR = t.rows - 1
    const tInv = 1 / t.cellSize
    const s = island.surfaces
    const b = island.bounds

    const height = (x: number, z: number): number => {
        let fx = (x - t.originX) * tInv
        let fz = (z - t.originZ) * tInv
        fx = fx < 0 ? 0 : fx > tMaxC ? tMaxC : fx
        fz = fz < 0 ? 0 : fz > tMaxR ? tMaxR : fz
        let c = Math.floor(fx)
        let r = Math.floor(fz)
        if (c >= tMaxC) {
            c = tMaxC - 1
        }
        if (r >= tMaxR) {
            r = tMaxR - 1
        }
        const u = fx - c
        const v = fz - r
        const i = r * tCols + c
        const h0 = tH[i] + (tH[i + 1] - tH[i]) * u
        const h1 = tH[i + tCols] + (tH[i + tCols + 1] - tH[i + tCols]) * u
        return h0 + (h1 - h0) * v
    }
    const surface = (x: number, z: number): IslandSurfaceId => {
        const c = Math.floor((x - s.originX) / s.cellSize)
        const r = Math.floor((z - s.originZ) / s.cellSize)
        if (c < 0 || r < 0 || c >= s.cols || r >= s.rows) {
            return 'sea'
        }
        return ISLAND_SURFACE_IDS[s.data[r * s.cols + c]]
    }

    // Deck segments and solid buildings, sorted into a coarse grid.
    // A deck segment: ax, az, ay, bx, bz, by, half width.
    const seg: number[] = []
    for (const d of island.decks) {
        for (let i = 1; i < d.points.length; i++) {
            const p = d.points[i - 1]
            const q = d.points[i]
            seg.push(p.x, p.z, p.y, q.x, q.z, q.y, d.width / 2)
        }
    }
    // A building: x, z, cos, sin, half width, half depth.
    const box: number[] = []
    for (const g of island.buildings) {
        if (g.kind === 'pavilion') {
            // An open roof on posts.
            continue
        }
        box.push(
            g.x,
            g.z,
            cos(g.rotation),
            sin(g.rotation),
            g.width / 2,
            g.depth / 2
        )
    }
    const lCols = Math.ceil((b.maxX - b.minX) / LOOKUP_CELL)
    const lRows = Math.ceil((b.maxZ - b.minZ) / LOOKUP_CELL)
    const deckCells: (number[] | undefined)[] = new Array<number[] | undefined>(
        lCols * lRows
    )
    const boxCells: (number[] | undefined)[] = new Array<number[] | undefined>(
        lCols * lRows
    )
    const put = (
        cells: (number[] | undefined)[],
        item: number,
        minX: number,
        maxX: number,
        minZ: number,
        maxZ: number
    ): void => {
        const c0 = Math.max(0, Math.floor((minX - b.minX) / LOOKUP_CELL))
        const c1 = Math.min(
            lCols - 1,
            Math.floor((maxX - b.minX) / LOOKUP_CELL)
        )
        const r0 = Math.max(0, Math.floor((minZ - b.minZ) / LOOKUP_CELL))
        const r1 = Math.min(
            lRows - 1,
            Math.floor((maxZ - b.minZ) / LOOKUP_CELL)
        )
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = r * lCols + c
                const list = cells[k]
                if (list) {
                    list.push(item)
                } else {
                    cells[k] = [item]
                }
            }
        }
    }
    for (let o = 0; o < seg.length; o += 7) {
        const w = seg[o + 6]
        put(
            deckCells,
            o,
            Math.min(seg[o], seg[o + 3]) - w,
            Math.max(seg[o], seg[o + 3]) + w,
            Math.min(seg[o + 1], seg[o + 4]) - w,
            Math.max(seg[o + 1], seg[o + 4]) + w
        )
    }
    for (let o = 0; o < box.length; o += 6) {
        const reach = Math.sqrt(
            box[o + 4] * box[o + 4] + box[o + 5] * box[o + 5]
        )
        put(
            boxCells,
            o,
            box[o] - reach,
            box[o] + reach,
            box[o + 1] - reach,
            box[o + 1] + reach
        )
    }

    const ponds = island.water.map((w) => {
        let minX = Infinity
        let maxX = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        for (const p of w.outline) {
            minX = Math.min(minX, p.x)
            maxX = Math.max(maxX, p.x)
            minZ = Math.min(minZ, p.z)
            maxZ = Math.max(maxZ, p.z)
        }
        return { outline: w.outline, level: w.level, minX, maxX, minZ, maxZ }
    })

    return {
        height,
        surface,
        walkHeight(x, z) {
            if (
                x < b.minX + MAP_EDGE ||
                x > b.maxX - MAP_EDGE ||
                z < b.minZ + MAP_EDGE ||
                z > b.maxZ - MAP_EDGE
            ) {
                return null
            }
            const cell =
                Math.floor((z - b.minZ) / LOOKUP_CELL) * lCols +
                Math.floor((x - b.minX) / LOOKUP_CELL)
            const boxes = boxCells[cell]
            if (boxes) {
                for (let k = 0; k < boxes.length; k++) {
                    const o = boxes[k]
                    const dx = x - box[o]
                    const dz = z - box[o + 1]
                    // Into the frame of the building.
                    const lx = dx * box[o + 2] - dz * box[o + 3]
                    const lz = dx * box[o + 3] + dz * box[o + 2]
                    if (
                        lx > -box[o + 4] &&
                        lx < box[o + 4] &&
                        lz > -box[o + 5] &&
                        lz < box[o + 5]
                    ) {
                        return null
                    }
                }
            }
            const h = height(x, z)
            const list = deckCells[cell]
            if (list) {
                // The highest deck over this point.
                let top = -Infinity
                for (let k = 0; k < list.length; k++) {
                    const o = list[k]
                    const ax = seg[o]
                    const az = seg[o + 1]
                    const dx = seg[o + 3] - ax
                    const dz = seg[o + 4] - az
                    const len2 = dx * dx + dz * dz
                    let f =
                        len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0
                    f = f < 0 ? 0 : f > 1 ? 1 : f
                    const qx = x - (ax + dx * f)
                    const qz = z - (az + dz * f)
                    const w = seg[o + 6]
                    if (qx * qx + qz * qz <= w * w) {
                        const y = seg[o + 2] + (seg[o + 5] - seg[o + 2]) * f
                        if (y > top) {
                            top = y
                        }
                    }
                }
                if (top > h - 0.1) {
                    return top
                }
            }
            if (h < -WADE_DEPTH) {
                return null
            }
            if (ponds.length > 0 && surface(x, z) === 'water') {
                // A pond or a creek above sea level.
                for (const pond of ponds) {
                    if (
                        pond.level - h > WADE_DEPTH &&
                        x >= pond.minX &&
                        x <= pond.maxX &&
                        z >= pond.minZ &&
                        z <= pond.maxZ &&
                        insideOutline(pond.outline, x, z)
                    ) {
                        return null
                    }
                }
            }
            return h
        },
    }
}

/** True if the point is inside the closed outline (even-odd rule). */
function insideOutline(poly: readonly Vec2[], x: number, z: number): boolean {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]
        const b = poly[j]
        if (
            a.z > z !== b.z > z &&
            x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x
        ) {
            inside = !inside
        }
    }
    return inside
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

/** Strongest wind of the daily challenge, in m/s (20 km/h). */
const DAILY_MAX_WIND = 5.6

/** The daily challenge: one island hole per day, with its own pin and
 *  wind. `date` is 'YYYY-MM-DD'. Only integer maths, so every device gets
 *  the same hole. */
export function dailyIslandHole(
    island: IslandData,
    date: string
): { hole: IslandHole; data: HoleData } {
    const h = hashString(`resort:daily:${date}`)
    const hole = island.holes[h[0] % island.holes.length]
    const pin = h[1] % hole.pins.length
    // Two draws, and the lower one more often: most days have a light wind.
    const a = (h[2] % 1000) / 1000
    const c = ((h[2] >>> 12) % 1000) / 1000
    const windSpeed = DAILY_MAX_WIND * (0.7 * Math.min(a, c) + 0.3 * a)
    const windDirection = (h[3] % 6283) / 1000 - 3.1415
    return {
        hole,
        data: holeVariant(hole, {
            pin,
            conditions: { windSpeed, windDirection },
        }),
    }
}
