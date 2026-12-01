// Small deterministic helpers for the island generator: angles, curves,
// grid sampling. Only + - * / and Math.sqrt, so the island is the same in
// every JavaScript engine.
import { PI } from '../course/dmath'
import { atan } from '../physics/detmath'
import type { Heightfield, Vec2 } from '../shared/hole'

/** atan2(z, x) with deterministic maths, in (-pi, pi]. */
export function atan2(z: number, x: number): number {
    if (x === 0 && z === 0) {
        return 0
    }
    const ax = x < 0 ? -x : x
    const az = z < 0 ? -z : z
    let a = ax >= az ? atan(az / ax) : PI / 2 - atan(ax / az)
    if (x < 0) {
        a = PI - a
    }
    return z < 0 ? -a : a
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax
    const dz = bz - az
    return Math.sqrt(dx * dx + dz * dz)
}

/** One Catmull-Rom value between p1 and p2. */
function cr(p0: number, p1: number, p2: number, p3: number, t: number): number {
    const t2 = t * t
    const t3 = t2 * t
    return (
        0.5 *
        (2 * p1 +
            (p2 - p0) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (3 * p1 - p0 - 3 * p2 + p3) * t3)
    )
}

/** A closed smooth curve through the points, `steps` parts per point. */
export function smoothClosed(points: readonly Vec2[], steps: number): Vec2[] {
    const n = points.length
    const out: Vec2[] = []
    for (let i = 0; i < n; i++) {
        const p0 = points[(i + n - 1) % n]
        const p1 = points[i]
        const p2 = points[(i + 1) % n]
        const p3 = points[(i + 2) % n]
        for (let k = 0; k < steps; k++) {
            const t = k / steps
            out.push({
                x: cr(p0.x, p1.x, p2.x, p3.x, t),
                z: cr(p0.z, p1.z, p2.z, p3.z, t),
            })
        }
    }
    return out
}

/** An open smooth curve through the points, `steps` parts per segment. */
export function smoothOpen(points: readonly Vec2[], steps: number): Vec2[] {
    const n = points.length
    if (n < 3) {
        return points.map((p) => ({ x: p.x, z: p.z }))
    }
    const out: Vec2[] = []
    for (let i = 0; i < n - 1; i++) {
        const p0 = points[i === 0 ? 0 : i - 1]
        const p1 = points[i]
        const p2 = points[i + 1]
        const p3 = points[i + 2 < n ? i + 2 : n - 1]
        for (let k = 0; k < steps; k++) {
            const t = k / steps
            out.push({
                x: cr(p0.x, p1.x, p2.x, p3.x, t),
                z: cr(p0.z, p1.z, p2.z, p3.z, t),
            })
        }
    }
    out.push({ x: points[n - 1].x, z: points[n - 1].z })
    return out
}

export function polylineLength(line: readonly Vec2[]): number {
    let total = 0
    for (let i = 1; i < line.length; i++) {
        total += dist(line[i - 1].x, line[i - 1].z, line[i].x, line[i].z)
    }
    return total
}

/** The polyline again, with points at equal distances of about `step`. */
export function resample(line: readonly Vec2[], step: number): Vec2[] {
    const length = polylineLength(line)
    const count = Math.max(1, Math.round(length / step))
    const out: Vec2[] = [{ x: line[0].x, z: line[0].z }]
    let seg = 1
    let run = 0
    for (let i = 1; i < count; i++) {
        const s = (length * i) / count
        for (;;) {
            const len = dist(
                line[seg - 1].x,
                line[seg - 1].z,
                line[seg].x,
                line[seg].z
            )
            if (run + len >= s || seg === line.length - 1) {
                const t = len > 0 ? (s - run) / len : 0
                out.push({
                    x: line[seg - 1].x + (line[seg].x - line[seg - 1].x) * t,
                    z: line[seg - 1].z + (line[seg].z - line[seg - 1].z) * t,
                })
                break
            }
            run += len
            seg++
        }
    }
    const last = line[line.length - 1]
    out.push({ x: last.x, z: last.z })
    return out
}

/** Result of `nearestOnLine`: station along the line, signed offset (left
 *  of the direction of travel is negative) and distance. */
export const NEAR = new Float64Array(3)

/** The nearest point of a polyline. `stations[i]` is the length to point i. */
export function nearestOnLine(
    line: readonly Vec2[],
    stations: ArrayLike<number>,
    x: number,
    z: number
): void {
    let best = Infinity
    let bestS = 0
    let bestSide = 1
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
            bestS = stations[i - 1] + (stations[i] - stations[i - 1]) * t
            bestSide = dx * qz - dz * qx < 0 ? -1 : 1
        }
    }
    NEAR[0] = bestS
    NEAR[1] = bestSide * Math.sqrt(best)
    NEAR[2] = Math.sqrt(best)
}

export function stationsOf(line: readonly Vec2[]): Float64Array {
    const s = new Float64Array(line.length)
    for (let i = 1; i < line.length; i++) {
        s[i] =
            s[i - 1] + dist(line[i - 1].x, line[i - 1].z, line[i].x, line[i].z)
    }
    return s
}

/** Point of a polyline at station s (clamped), with the unit direction. */
export function pointAt(
    line: readonly Vec2[],
    stations: ArrayLike<number>,
    s: number
): { x: number; z: number; dx: number; dz: number } {
    let i = 1
    while (i < line.length - 1 && stations[i] < s) {
        i++
    }
    const a = line[i - 1]
    const b = line[i]
    const len = stations[i] - stations[i - 1]
    let t = len > 0 ? (s - stations[i - 1]) / len : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const dx = len > 0 ? (b.x - a.x) / len : 1
    const dz = len > 0 ? (b.z - a.z) / len : 0
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz }
}

/** Bilinear sample of a heightfield. Outside, the edge continues. */
export function sampleField(f: Heightfield, x: number, z: number): number {
    let fx = (x - f.originX) / f.cellSize
    let fz = (z - f.originZ) / f.cellSize
    const maxC = f.cols - 1
    const maxR = f.rows - 1
    fx = fx < 0 ? 0 : fx > maxC ? maxC : fx
    fz = fz < 0 ? 0 : fz > maxR ? maxR : fz
    let c = Math.floor(fx)
    let r = Math.floor(fz)
    if (c >= maxC) {
        c = maxC - 1
    }
    if (r >= maxR) {
        r = maxR - 1
    }
    const u = fx - c
    const v = fz - r
    const h = f.heights
    const i = r * f.cols + c
    const a = h[i] + (h[i + 1] - h[i]) * u
    const b = h[i + f.cols] + (h[i + f.cols + 1] - h[i + f.cols]) * u
    return a + (b - a) * v
}

/**
 * Smooth (Catmull-Rom) sample of a heightfield. It gives the stored value
 * exactly at a grid point, and has no creases between the cells.
 */
export function sampleSmooth(f: Heightfield, x: number, z: number): number {
    const maxC = f.cols - 1
    const maxR = f.rows - 1
    let fx = (x - f.originX) / f.cellSize
    let fz = (z - f.originZ) / f.cellSize
    fx = fx < 0 ? 0 : fx > maxC ? maxC : fx
    fz = fz < 0 ? 0 : fz > maxR ? maxR : fz
    let c = Math.floor(fx)
    let r = Math.floor(fz)
    if (c >= maxC) {
        c = maxC - 1
    }
    if (r >= maxR) {
        r = maxR - 1
    }
    const u = fx - c
    const v = fz - r
    const c0 = c > 0 ? c - 1 : 0
    const c3 = c + 2 <= maxC ? c + 2 : maxC
    const h = f.heights
    let p0 = 0
    let p1 = 0
    let p2 = 0
    let p3 = 0
    for (let k = 0; k < 4; k++) {
        let rr = r - 1 + k
        rr = rr < 0 ? 0 : rr > maxR ? maxR : rr
        const o = rr * f.cols
        const row = cr(h[o + c0], h[o + c], h[o + c + 1], h[o + c3], u)
        if (k === 0) {
            p0 = row
        } else if (k === 1) {
            p1 = row
        } else if (k === 2) {
            p2 = row
        } else {
            p3 = row
        }
    }
    return cr(p0, p1, p2, p3, v)
}

/**
 * Smooth samples of a heightfield on a finer grid: the same values as
 * `sampleSmooth` gives (to the last bits), but faster for a whole grid.
 * The fine grid must lie inside the heightfield.
 */
export function resampleSmooth(
    f: Heightfield,
    originX: number,
    originZ: number,
    cell: number,
    cols: number,
    rows: number
): Float32Array {
    const out = new Float32Array(cols * rows)
    const maxC = f.cols - 1
    const maxR = f.rows - 1
    const h = f.heights
    // Coarse columns that the fine grid touches, with one more on each side.
    const c0 = Math.max(0, Math.floor((originX - f.originX) / f.cellSize) - 1)
    const c1 = Math.min(
        maxC,
        Math.floor((originX + (cols - 1) * cell - f.originX) / f.cellSize) + 2
    )
    const line = new Float64Array(c1 - c0 + 1)
    for (let r = 0; r < rows; r++) {
        let fz = (originZ + r * cell - f.originZ) / f.cellSize
        fz = fz < 0 ? 0 : fz > maxR ? maxR : fz
        let rr = Math.floor(fz)
        if (rr >= maxR) {
            rr = maxR - 1
        }
        const v = fz - rr
        const o0 = (rr > 0 ? rr - 1 : 0) * f.cols
        const o1 = rr * f.cols
        const o2 = (rr + 1) * f.cols
        const o3 = (rr + 2 <= maxR ? rr + 2 : maxR) * f.cols
        // This row of the fine grid on the coarse columns.
        for (let c = c0; c <= c1; c++) {
            line[c - c0] = cr(h[o0 + c], h[o1 + c], h[o2 + c], h[o3 + c], v)
        }
        for (let c = 0; c < cols; c++) {
            let fx = (originX + c * cell - f.originX) / f.cellSize
            fx = fx < 0 ? 0 : fx > maxC ? maxC : fx
            let cc = Math.floor(fx)
            if (cc >= maxC) {
                cc = maxC - 1
            }
            const u = fx - cc
            const k = cc - c0
            out[r * cols + c] = cr(
                line[cc > 0 ? k - 1 : k],
                line[k],
                line[k + 1],
                line[cc + 2 <= maxC ? k + 2 : k + 1],
                u
            )
        }
    }
    return out
}
