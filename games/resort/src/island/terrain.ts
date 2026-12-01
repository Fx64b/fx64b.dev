// The land: the coast as a distance field, and the base terrain (beaches,
// cliffs, the mountain, hills, flat ground for buildings) on the coarse
// island grid. Golf detail (greens, tees, bunkers) and ponds are added by
// build.ts on top of this.
import { clamp, cos, lerp, sin, smoothstep } from '../course/dmath'
import { createNoise2D } from '../course/noise'
import { createRng } from '../course/prng'
import type { Heightfield, Vec2 } from '../shared/hole'
import {
    CLIFF_ZONES,
    FLATS,
    HILLS,
    ISLAND_SEED,
    ISLETS,
    MAIN_COAST,
    MAP,
    RIDGE,
    RIDGE_RADIUS,
} from './layout'
import { smoothClosed } from './math'

/** Cell size of the island terrain, in m. */
export const CELL = 4
/** The coast distance is exact up to this distance, and clamped beyond. */
export const COAST_RANGE = 120

/** A closed area as a signed distance (negative inside), with a box. */
export interface Shape {
    sd(x: number, z: number): number
    minX: number
    maxX: number
    minZ: number
    maxZ: number
}

/** An ellipse with a wavy edge. The distance is measured along the ray
 *  from the centre, which is good enough near the edge. */
export function blobShape(
    cx: number,
    cz: number,
    a: number,
    b: number,
    rot: number,
    wave = 0,
    phase = 0
): Shape {
    const cr = cos(rot)
    const sr = sin(rot)
    const c2 = cos(phase)
    const s2 = sin(phase)
    const c3 = cos(phase * 1.7 + 1)
    const s3 = sin(phase * 1.7 + 1)
    const reach = (a > b ? a : b) * (1 + 2 * wave) + 1
    return {
        sd(x, z) {
            const dx = x - cx
            const dz = z - cz
            const u = (dx * cr + dz * sr) / a
            const v = (-dx * sr + dz * cr) / b
            const rho = Math.sqrt(u * u + v * v)
            const len = Math.sqrt(dx * dx + dz * dz)
            if (rho < 1e-6) {
                return -(a < b ? a : b)
            }
            let scale = 1
            if (wave !== 0) {
                const c = u / rho
                const s = v / rho
                // cos and sin of 2 and 3 times the angle.
                const cos2 = c * c - s * s
                const sin2 = 2 * s * c
                const cos3 = c * (4 * c * c - 3)
                const sin3 = s * (3 - 4 * s * s)
                scale =
                    1 +
                    wave * (cos2 * c2 + sin2 * s2) +
                    wave * 0.6 * (cos3 * c3 + sin3 * s3)
            }
            return len * (1 - scale / rho)
        },
        minX: cx - reach,
        maxX: cx + reach,
        minZ: cz - reach,
        maxZ: cz + reach,
    }
}

/** A line with a half width (round ends). */
export function lineShape(line: readonly Vec2[], half: number): Shape {
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of line) {
        minX = Math.min(minX, p.x - half)
        maxX = Math.max(maxX, p.x + half)
        minZ = Math.min(minZ, p.z - half)
        maxZ = Math.max(maxZ, p.z + half)
    }
    return {
        sd(x, z) {
            return Math.sqrt(lineDistance2(line, x, z)) - half
        },
        minX,
        maxX,
        minZ,
        maxZ,
    }
}

/** Squared distance from a point to a polyline (or to its only point). */
export function lineDistance2(
    line: readonly Vec2[],
    x: number,
    z: number
): number {
    if (line.length === 1) {
        const dx = x - line[0].x
        const dz = z - line[0].z
        return dx * dx + dz * dz
    }
    let best = Infinity
    for (let i = 1; i < line.length; i++) {
        const ax = line[i - 1].x
        const az = line[i - 1].z
        const dx = line[i].x - ax
        const dz = line[i].z - az
        const len2 = dx * dx + dz * dz
        let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const qx = x - (ax + dx * t)
        const qz = z - (az + dz * t)
        const d2 = qx * qx + qz * qz
        if (d2 < best) {
            best = d2
        }
    }
    return best
}

/** Outline of a shape around a centre inside it, by bisection on rays. */
export function shapeOutline(
    shape: Shape,
    cx: number,
    cz: number,
    points: number
): Vec2[] {
    const reach = Math.max(shape.maxX - shape.minX, shape.maxZ - shape.minZ)
    const out: Vec2[] = []
    for (let i = 0; i < points; i++) {
        const a = (6.283185307179586 * i) / points
        const ux = cos(a)
        const uz = sin(a)
        let lo = 0
        let hi = reach
        for (let k = 0; k < 18; k++) {
            const mid = (lo + hi) * 0.5
            if (shape.sd(cx + ux * mid, cz + uz * mid) < 0) {
                lo = mid
            } else {
                hi = mid
            }
        }
        out.push({ x: cx + ux * lo, z: cz + uz * lo })
    }
    return out
}

export interface Grid {
    originX: number
    originZ: number
    cellSize: number
    cols: number
    rows: number
}

export const GRID: Grid = {
    originX: MAP.minX,
    originZ: MAP.minZ,
    cellSize: CELL,
    cols: Math.round((MAP.maxX - MAP.minX) / CELL) + 1,
    rows: Math.round((MAP.maxZ - MAP.minZ) / CELL) + 1,
}

function field(heights: Float32Array): Heightfield {
    return { ...GRID, heights }
}

export interface Coast {
    /** Smooth outlines: the main island first, then the islets. */
    polys: Vec2[][]
    /** Signed distance to the coast on the island grid: negative on land,
     *  clamped to +-COAST_RANGE. */
    sd: Heightfield
}

/** The outlines of the land and their distance field. */
export function buildCoast(): Coast {
    const rng = createRng(ISLAND_SEED, 'coast')
    const polys: Vec2[][] = [
        smoothClosed(
            MAIN_COAST.map(([x, z]) => ({ x, z })),
            6
        ),
    ]
    for (const islet of ISLETS) {
        const pts: Vec2[] = []
        const n = 12
        const cr = cos(islet.rot)
        const sr = sin(islet.rot)
        for (let i = 0; i < n; i++) {
            const a = (6.283185307179586 * i) / n
            const r = 1 + islet.wobble * rng.range(-1, 1)
            const u = islet.a * cos(a) * r
            const v = islet.b * sin(a) * r
            pts.push({
                x: islet.x + u * cr - v * sr,
                z: islet.z + u * sr + v * cr,
            })
        }
        polys.push(smoothClosed(pts, 4))
    }

    // All segments, and tiles that list the segments near them.
    const segs: number[] = []
    for (const poly of polys) {
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i]
            const b = poly[(i + 1) % poly.length]
            segs.push(a.x, a.z, b.x, b.z)
        }
    }
    const seg = Float64Array.from(segs)
    const count = seg.length / 4
    const TILE = 64
    const tCols = Math.ceil((MAP.maxX - MAP.minX) / TILE) + 1
    const tRows = Math.ceil((MAP.maxZ - MAP.minZ) / TILE) + 1
    const tiles: number[][] = new Array<number[]>(tCols * tRows)
    for (let i = 0; i < count; i++) {
        const o = i * 4
        const x0 = Math.min(seg[o], seg[o + 2]) - COAST_RANGE
        const x1 = Math.max(seg[o], seg[o + 2]) + COAST_RANGE
        const z0 = Math.min(seg[o + 1], seg[o + 3]) - COAST_RANGE
        const z1 = Math.max(seg[o + 1], seg[o + 3]) + COAST_RANGE
        const c0 = Math.max(0, Math.floor((x0 - MAP.minX) / TILE))
        const c1 = Math.min(tCols - 1, Math.floor((x1 - MAP.minX) / TILE))
        const r0 = Math.max(0, Math.floor((z0 - MAP.minZ) / TILE))
        const r1 = Math.min(tRows - 1, Math.floor((z1 - MAP.minZ) / TILE))
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = r * tCols + c
                if (tiles[k]) {
                    tiles[k].push(o)
                } else {
                    tiles[k] = [o]
                }
            }
        }
    }

    const { cols, rows } = GRID
    const sd = new Float32Array(cols * rows)
    const cross: number[] = []
    const range2 = COAST_RANGE * COAST_RANGE
    for (let r = 0; r < rows; r++) {
        // A little off the grid line, so that no vertex lies on it.
        const z = MAP.minZ + r * CELL
        const zs = z + 0.0137
        cross.length = 0
        for (let o = 0; o < seg.length; o += 4) {
            const az = seg[o + 1]
            const bz = seg[o + 3]
            if (az <= zs !== bz <= zs) {
                cross.push(
                    seg[o] + ((zs - az) / (bz - az)) * (seg[o + 2] - seg[o])
                )
            }
        }
        cross.sort((a, b) => a - b)
        let k = 0
        let inside = false
        const tr = Math.floor((z - MAP.minZ) / TILE) * tCols
        for (let c = 0; c < cols; c++) {
            const x = MAP.minX + c * CELL
            while (k < cross.length && cross[k] <= x) {
                inside = !inside
                k++
            }
            let best = range2
            const list = tiles[tr + Math.floor((x - MAP.minX) / TILE)]
            if (list) {
                for (let j = 0; j < list.length; j++) {
                    const o = list[j]
                    const ax = seg[o]
                    const az = seg[o + 1]
                    const dx = seg[o + 2] - ax
                    const dz = seg[o + 3] - az
                    const len2 = dx * dx + dz * dz
                    let t = ((x - ax) * dx + (z - az) * dz) / len2
                    t = t < 0 ? 0 : t > 1 ? 1 : t
                    const qx = x - (ax + dx * t)
                    const qz = z - (az + dz * t)
                    const d2 = qx * qx + qz * qz
                    if (d2 < best) {
                        best = d2
                    }
                }
            }
            const d = Math.sqrt(best)
            sd[r * cols + c] = inside ? -d : d
        }
    }
    return { polys, sd: field(sd) }
}

/** A cliff zone with a top at or above this height is a high cliff. */
const HIGH_CLIFF = 10

export interface BaseTerrain {
    /** Height before ponds and golf detail. */
    base: Heightfield
    /** 0 = beach coast, 1 = cliff coast. */
    cliff: Heightfield
    /** The same for the high cliffs only (a ball that goes over one is
     *  out of bounds, not in a water hazard). */
    highCliff: Heightfield
    /** Height that the mountain and the hills add. */
    mount: Heightfield
}

/** Height of the mountain ridge and the hills at a point. */
function mountainAt(
    x: number,
    z: number,
    rough: number,
    gully: number
): number {
    let h = 0
    // The ridge: the nearest point of the ridge line gives the height.
    let best = Infinity
    let top = 0
    for (let i = 1; i < RIDGE.length; i++) {
        const ax = RIDGE[i - 1][0]
        const az = RIDGE[i - 1][1]
        const dx = RIDGE[i][0] - ax
        const dz = RIDGE[i][1] - az
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const qx = x - (ax + dx * t)
        const qz = z - (az + dz * t)
        const d2 = qx * qx + qz * qz
        if (d2 < best) {
            best = d2
            top = lerp(RIDGE[i - 1][2], RIDGE[i][2], t * t * (3 - 2 * t))
        }
    }
    const R = RIDGE_RADIUS * (1 + 0.12 * rough)
    if (best < R * R) {
        const t = Math.sqrt(best) / R
        const u = 1 - t * t
        const v = 1 - t
        // A round foot with a sharper ridge on top.
        const f = 0.55 * u * u + 0.45 * v * v
        h += top * f * (1 + 0.1 * rough) + gully * 7 * f * (1 - f) * 4
    }
    for (const [hx, hz, hr, hh] of HILLS) {
        const dx = x - hx
        const dz = z - hz
        const d2 = dx * dx + dz * dz
        // The foot of a hill is not a circle.
        const r = hr * (1 + 0.16 * rough)
        if (d2 < r * r) {
            const u = 1 - d2 / (r * r)
            h += hh * u * u
        }
    }
    return h
}

export function buildBase(coast: Coast): BaseTerrain {
    const { cols, rows } = GRID
    const n = cols * rows
    const sd = coast.sd.heights
    const noiseRng = createRng(ISLAND_SEED, 'terrain')
    const low = createNoise2D(noiseRng)
    const mid = createNoise2D(noiseRng)
    const rough = createNoise2D(noiseRng)

    // Cliff zones: weight, cliff top and face width.
    const cliff = new Float32Array(n)
    const top = new Float32Array(n)
    const ramp = new Float32Array(n).fill(16)
    const deep = new Float32Array(n)
    const high = new Float32Array(n)
    const weight = new Float32Array(n)
    for (const zone of CLIFF_ZONES) {
        const line = zone.line.map(([x, z]) => ({ x, z }))
        const reach = zone.radius + zone.fade
        let minX = Infinity
        let maxX = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        for (const p of line) {
            minX = Math.min(minX, p.x - reach)
            maxX = Math.max(maxX, p.x + reach)
            minZ = Math.min(minZ, p.z - reach)
            maxZ = Math.max(maxZ, p.z + reach)
        }
        const c0 = Math.max(0, Math.floor((minX - MAP.minX) / CELL))
        const c1 = Math.min(cols - 1, Math.ceil((maxX - MAP.minX) / CELL))
        const r0 = Math.max(0, Math.floor((minZ - MAP.minZ) / CELL))
        const r1 = Math.min(rows - 1, Math.ceil((maxZ - MAP.minZ) / CELL))
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const i = r * cols + c
                if (sd[i] > COAST_RANGE - 1 || sd[i] < -reach - 40) {
                    continue
                }
                const x = MAP.minX + c * CELL
                const z = MAP.minZ + r * CELL
                const d = Math.sqrt(lineDistance2(line, x, z))
                const w = 1 - smoothstep(zone.radius, reach, d)
                if (w <= 0) {
                    continue
                }
                top[i] += w * zone.top
                deep[i] = Math.max(deep[i], w * zone.deep)
                if (zone.top >= HIGH_CLIFF && w > high[i]) {
                    high[i] = w
                }
                ramp[i] =
                    weight[i] === 0 ? zone.ramp : Math.min(ramp[i], zone.ramp)
                weight[i] += w
                if (w > cliff[i]) {
                    cliff[i] = w
                }
            }
        }
    }

    // The natural height. `mBox` holds the mountain and the hills.
    const mBox = {
        minX: Infinity,
        maxX: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
    }
    const grow = (x: number, z: number, r: number): void => {
        mBox.minX = Math.min(mBox.minX, x - r)
        mBox.maxX = Math.max(mBox.maxX, x + r)
        mBox.minZ = Math.min(mBox.minZ, z - r)
        mBox.maxZ = Math.max(mBox.maxZ, z + r)
    }
    for (const [x, z] of RIDGE) {
        grow(x, z, RIDGE_RADIUS * 1.25)
    }
    for (const [x, z, r] of HILLS) {
        grow(x, z, r * 1.25)
    }
    const mount = new Float32Array(n)
    const base = new Float32Array(n)
    for (let r = 0; r < rows; r++) {
        const z = MAP.minZ + r * CELL
        for (let c = 0; c < cols; c++) {
            const i = r * cols + c
            const x = MAP.minX + c * CELL
            const d = sd[i]
            const cl = cliff[i]
            if (d > 0) {
                // A gentle shelf; deeper at once below a cliff.
                const beach = d < 60 ? 0.03 * d : 1.8 + (d - 60) * 0.08
                const foot = d < 12 ? d / 12 : 1
                base[i] = -Math.min(6.5, beach + deep[i] * foot)
                continue
            }
            const e = -d
            const inland = smoothstep(30, 115, e)
            const m =
                x > mBox.minX && x < mBox.maxX && z > mBox.minZ && z < mBox.maxZ
                    ? mountainAt(
                          x,
                          z,
                          rough(x / 170, z / 170),
                          rough(x / 48 + 31, z / 48)
                      )
                    : 0
            mount[i] = m
            let bumps = 0
            if (inland > 0) {
                bumps =
                    inland *
                    Math.max(
                        -1.3,
                        0.9 +
                            1.5 * low(x / 330, z / 330) +
                            0.8 * mid(x / 105, z / 105)
                    )
            }
            const beach =
                e < 16 ? 0.07 * e : 1.12 + 2.08 * smoothstep(16, 90, e)
            let h = beach + bumps
            if (cl > 0) {
                const t =
                    (top[i] / weight[i]) *
                    (0.85 + 0.3 * low(x / 210 + 9, z / 210))
                const face = smoothstep(0, ramp[i], e)
                const high = t * face + 0.02 * Math.min(e, 120) + bumps
                h = lerp(h, Math.max(h, high), cl)
            }
            base[i] = h + m * smoothstep(0, 40, e)
        }
    }

    // Flat ground for the town and the buildings.
    const baseField = field(base)
    for (const flat of FLATS) {
        const reach = flat.r + flat.blend
        const c0 = Math.max(0, Math.floor((flat.x - reach - MAP.minX) / CELL))
        const c1 = Math.min(
            cols - 1,
            Math.ceil((flat.x + reach - MAP.minX) / CELL)
        )
        const r0 = Math.max(0, Math.floor((flat.z - reach - MAP.minZ) / CELL))
        const r1 = Math.min(
            rows - 1,
            Math.ceil((flat.z + reach - MAP.minZ) / CELL)
        )
        const level =
            flat.level ??
            base[
                Math.round((flat.z - MAP.minZ) / CELL) * cols +
                    Math.round((flat.x - MAP.minX) / CELL)
            ]
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const i = r * cols + c
                if (sd[i] >= 0) {
                    continue
                }
                const dx = MAP.minX + c * CELL - flat.x
                const dz = MAP.minZ + r * CELL - flat.z
                const d = Math.sqrt(dx * dx + dz * dz)
                // The flat ground goes up to the water (a quay wall).
                const w =
                    (1 - smoothstep(flat.r, reach, d)) * clamp(-sd[i] / 3, 0, 1)
                base[i] = lerp(base[i], level, w)
            }
        }
    }
    return {
        base: baseField,
        cliff: field(cliff),
        highCliff: field(high),
        mount: field(mount),
    }
}
