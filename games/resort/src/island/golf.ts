// The nine holes: geometry from the layout, the grading of the ground, the
// detail of the terrain (ponds, greens, tees, bunkers), the golf surfaces
// and the HoleData of each hole.
import { cos, lerp, sin, smoothstep } from '../course/dmath'
import { createGround } from '../course/ground'
import { createNoise2D } from '../course/noise'
import type { Noise2D } from '../course/noise'
import { createRng } from '../course/prng'
import { MAX_PIN_SLOPE, pinSlope } from '../course/validate'
import type {
    Bunker,
    Heightfield,
    HoleData,
    Tree,
    Vec2,
    Vec3,
    WaterBody,
} from '../shared/hole'
import { SURFACE_IDS } from '../shared/hole'
import { ISLAND_SURFACE_IDS } from '../shared/island'
import type { IslandHole, IslandSurfaceId } from '../shared/island'
import { HOLES, type HoleSpec, ISLAND_SEED, MAP, PONDS } from './layout'
import {
    NEAR,
    atan2,
    nearestOnLine,
    pointAt,
    resample,
    resampleSmooth,
    sampleField,
    smoothOpen,
    stationsOf,
} from './math'
import {
    CELL,
    type Shape,
    blobShape,
    lineDistance2,
    lineShape,
    shapeOutline,
} from './terrain'

// Island surface codes.
export const S = Object.fromEntries(
    ISLAND_SURFACE_IDS.map((id, i) => [id, i])
) as Record<IslandSurfaceId, number>

/** A grid of island surface codes. */
export interface Raster {
    originX: number
    originZ: number
    cellSize: number
    cols: number
    rows: number
    data: Uint8Array
}

/** Width of the first cut around the fairway and of the collar. */
const FIRST_CUT_WIDTH = 2.6
/** Sand stays this far from the green. */
const SAND_GAP = 3.6

export interface Pond {
    id: string
    shape: Shape
    level: number
    depth: number
    bank: number
    outline: Vec2[]
}

export interface HoleGeom {
    spec: HoleSpec
    /** Centre line with a point every 10 m: tee first, green centre last. */
    line: Vec2[]
    stations: Float64Array
    length: number
    tee: Vec2
    green: Vec2
    /** Unit direction of play at the tee and at the green. */
    teeDir: Vec2
    greenDir: Vec2
    greenShape: Shape
    greenLevel: number
    teeLevel: number
    bunkers: { shape: Shape; greenside: boolean; x: number; z: number }[]
    fairways: { from: number; to: number; half: number }[]
    /** Signed distance to the fairway edge on a 2 m grid, or null. */
    fairSd: Heightfield | null
    targets: Vec2[]
}

export function buildPonds(): Pond[] {
    return PONDS.map((spec, i) => {
        let shape: Shape
        let outline: Vec2[]
        if (spec.blob) {
            const b = spec.blob
            shape = blobShape(b.x, b.z, b.a, b.b, b.rot, 0.07, 1.3 + i)
            outline = shapeOutline(shape, b.x, b.z, 48)
        } else {
            const line = resample(
                smoothOpen(
                    (spec.line ?? []).map(([x, z]) => ({ x, z })),
                    6
                ),
                8
            )
            const half = spec.half ?? 4
            shape = lineShape(line, half)
            // Outline: down the left bank and back up the right bank.
            const left: Vec2[] = []
            const right: Vec2[] = []
            const st = stationsOf(line)
            for (let k = 0; k < line.length; k++) {
                const p = pointAt(line, st, st[k] + (k === 0 ? 0.01 : 0))
                left.push({
                    x: line[k].x + p.dz * half,
                    z: line[k].z - p.dx * half,
                })
                right.push({
                    x: line[k].x - p.dz * half,
                    z: line[k].z + p.dx * half,
                })
            }
            outline = [...left, ...right.reverse()]
        }
        return {
            id: spec.id,
            shape,
            level: spec.level,
            depth: spec.depth,
            bank: spec.bank,
            outline,
        }
    })
}

/** Half width of the fairway at a station (it waves a little). */
function halfAt(part: { half: number }, s: number): number {
    return part.half * (1 + 0.1 * sin(s / 38))
}

function buildGeom(spec: HoleSpec): HoleGeom {
    const control = spec.line.map(([x, z]) => ({ x, z }))
    const line = resample(
        control.length > 2 ? smoothOpen(control, 10) : control,
        10
    )
    const stations = stationsOf(line)
    const length = stations[stations.length - 1]
    const tee = line[0]
    const green = line[line.length - 1]
    const t0 = pointAt(line, stations, 0.01)
    const t1 = pointAt(line, stations, length)
    const g = spec.green
    const greenShape = blobShape(
        green.x,
        green.z,
        g.a,
        g.b,
        g.rot,
        0.06,
        spec.number * 1.9
    )
    const fairways = spec.fairways.map((f) => ({
        from: f.from,
        to: f.to < 0 ? length + f.to : f.to,
        half: f.half,
    }))
    const bunkers: HoleGeom['bunkers'] = []
    spec.bunkers.forEach((b, i) => {
        let x: number
        let z: number
        let rot: number
        if (b.at === 'green') {
            // Direction from the green centre, turned from the play line.
            const ca = cos(b.angle)
            const sa = sin(b.angle)
            const ux = t1.dx * ca - t1.dz * sa
            const uz = t1.dx * sa + t1.dz * ca
            // Radius of the green along this ray.
            let lo = 0
            let hi = 40
            for (let k = 0; k < 14; k++) {
                const mid = (lo + hi) / 2
                if (greenShape.sd(green.x + ux * mid, green.z + uz * mid) < 0) {
                    lo = mid
                } else {
                    hi = mid
                }
            }
            const r = lo + b.gap + b.b
            x = green.x + ux * r
            z = green.z + uz * r
            // The long axis lies along the green edge.
            rot = atan2(ux, -uz)
        } else {
            const p = pointAt(line, stations, b.s)
            x = p.x - p.dz * b.off
            z = p.z + p.dx * b.off
            rot = atan2(p.dz, p.dx)
        }
        bunkers.push({
            shape: blobShape(x, z, b.a, b.b, rot, 0.1, spec.number + i * 2.3),
            greenside: b.at === 'green',
            x,
            z,
        })
    })
    // The safe plan: landing points, then the green.
    let targets: Vec2[]
    if (spec.targets) {
        targets = spec.targets.map(([x, z]) => ({ x, z }))
    } else {
        targets = []
        if (spec.par >= 4) {
            const p = pointAt(line, stations, Math.min(222, length - 95))
            targets.push({ x: p.x, z: p.z })
        }
        if (spec.par === 5) {
            const p = pointAt(line, stations, length - 105)
            targets.push({ x: p.x, z: p.z })
        }
    }
    targets.push({ x: green.x, z: green.z })
    return {
        spec,
        line,
        stations,
        length,
        tee,
        green,
        teeDir: { x: t0.dx, z: t0.dz },
        greenDir: { x: t1.dx, z: t1.dz },
        greenShape,
        greenLevel: 0,
        teeLevel: 0,
        bunkers,
        fairways,
        fairSd: null,
        targets,
    }
}

/** Signed distance to the fairway of a hole on a 2 m grid. */
function buildFairSd(geom: HoleGeom): Heightfield | null {
    const parts: {
        line: Vec2[]
        st: Float64Array
        part: { half: number }
        s0: number
    }[] = []
    for (const f of geom.fairways) {
        const pts: Vec2[] = []
        for (let s = f.from; s < f.to; s += 5) {
            pts.push(pointAt(geom.line, geom.stations, s))
        }
        pts.push(pointAt(geom.line, geom.stations, f.to))
        parts.push({ line: pts, st: stationsOf(pts), part: f, s0: f.from })
    }
    for (const e of geom.spec.extra ?? []) {
        const pts = e.line.map(([x, z]) => ({ x, z }))
        parts.push({ line: pts, st: stationsOf(pts), part: e, s0: 0 })
    }
    if (parts.length === 0) {
        return null
    }
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of parts) {
        for (const q of p.line) {
            minX = Math.min(minX, q.x)
            maxX = Math.max(maxX, q.x)
            minZ = Math.min(minZ, q.z)
            maxZ = Math.max(maxZ, q.z)
        }
    }
    // Room for the widest fairway and its first cut.
    let pad = 8
    for (const p of parts) {
        pad = Math.max(pad, p.part.half * 1.1 + 6)
    }
    const cell = 2
    const originX = Math.floor(minX - pad)
    const originZ = Math.floor(minZ - pad)
    const cols = Math.ceil((maxX + pad - originX) / cell) + 1
    const rows = Math.ceil((maxZ + pad - originZ) / cell) + 1
    const heights = new Float32Array(cols * rows)
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = originX + c * cell
            const z = originZ + r * cell
            let best = 8
            for (const p of parts) {
                nearestOnLine(p.line, p.st, x, z)
                const d = NEAR[2] - halfAt(p.part, p.s0 + NEAR[0])
                if (d < best) {
                    best = d
                }
            }
            heights[r * cols + c] = best
        }
    }
    return { originX, originZ, cellSize: cell, cols, rows, heights }
}

/**
 * Make the hole geometry and grade the base terrain along the holes: the
 * ground under a fairway follows a smooth line from the tee to the green.
 * Changes `base` in place.
 */
export function buildGeoms(base: Heightfield, sd: Heightfield): HoleGeom[] {
    const geoms = HOLES.map(buildGeom)
    const h = base.heights
    for (const geom of geoms) {
        const { line, stations, spec } = geom
        if (spec.grade) {
            const n = line.length
            // Points in the sea or on the beach do not take part.
            let target = new Float64Array(n)
            for (let i = 0; i < n; i++) {
                const raw = sampleField(base, line[i].x, line[i].z)
                target[i] = raw < 1 ? NaN : raw
            }
            for (let pass = 0; pass < 3; pass++) {
                const next = new Float64Array(n)
                for (let i = 0; i < n; i++) {
                    let sum = 0
                    let count = 0
                    for (let k = -3; k <= 3; k++) {
                        const j = i + k
                        if (j >= 0 && j < n && target[j] === target[j]) {
                            sum += target[j]
                            count++
                        }
                    }
                    next[i] = target[i] === target[i] ? sum / count : NaN
                }
                target = next
            }
            if (spec.teeLevel !== undefined) {
                // The tee is on other ground (an islet): start the grade
                // at the first fairway.
                const from = geom.fairways[0]?.from ?? 0
                for (let i = 0; i < n; i++) {
                    if (stations[i] < from) {
                        target[i] = NaN
                    }
                }
            }
            // Where there is no target, the grade fades out: `strength`
            // goes to 0 there, and the nearest target fills the gap.
            let strength = new Float64Array(n)
            for (let i = 0; i < n; i++) {
                strength[i] = target[i] === target[i] ? 1 : 0
            }
            for (let pass = 0; pass < 2; pass++) {
                const next = new Float64Array(n)
                for (let i = 0; i < n; i++) {
                    const a = strength[i > 0 ? i - 1 : 0]
                    const b = strength[i < n - 1 ? i + 1 : n - 1]
                    next[i] = Math.min(strength[i], (a + strength[i] + b) / 3)
                }
                strength = next
            }
            for (let i = 1; i < n; i++) {
                if (target[i] !== target[i]) {
                    target[i] = target[i - 1]
                }
            }
            for (let i = n - 2; i >= 0; i--) {
                if (target[i] !== target[i]) {
                    target[i] = target[i + 1]
                }
            }
            const half = Math.max(20, ...geom.fairways.map((f) => f.half))
            const reach = half + 44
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
            const c0 = Math.max(0, Math.floor((minX - base.originX) / CELL))
            const c1 = Math.min(
                base.cols - 1,
                Math.ceil((maxX - base.originX) / CELL)
            )
            const r0 = Math.max(0, Math.floor((minZ - base.originZ) / CELL))
            const r1 = Math.min(
                base.rows - 1,
                Math.ceil((maxZ - base.originZ) / CELL)
            )
            for (let r = r0; r <= r1; r++) {
                for (let c = c0; c <= c1; c++) {
                    const i = r * base.cols + c
                    const e = -sd.heights[i]
                    if (e < 6) {
                        continue
                    }
                    const x = base.originX + c * CELL
                    const z = base.originZ + r * CELL
                    nearestOnLine(line, stations, x, z)
                    const off = NEAR[2]
                    if (off >= reach) {
                        continue
                    }
                    const f = NEAR[0] / 10
                    const k = Math.min(n - 2, Math.floor(f))
                    const t = lerp(target[k], target[k + 1], f - k)
                    const w =
                        0.88 *
                        lerp(strength[k], strength[k + 1], f - k) *
                        (1 - smoothstep(half + 6, reach, off)) *
                        smoothstep(6, 26, e)
                    h[i] = lerp(h[i], t, w)
                }
            }
        }
        geom.greenLevel =
            spec.green.level ?? sampleField(base, geom.green.x, geom.green.z)
        geom.teeLevel =
            spec.teeLevel ?? sampleField(base, geom.tee.x, geom.tee.z) + 0.3
        geom.fairSd = buildFairSd(geom)
    }
    return geoms
}

// --- Terrain detail -------------------------------------------------------------

const BUCKET = 32
const B_COLS = Math.ceil((MAP.maxX - MAP.minX) / BUCKET)
const B_ROWS = Math.ceil((MAP.maxZ - MAP.minZ) / BUCKET)

type Feature =
    | { kind: 'pond'; pond: Pond }
    | { kind: 'green'; geom: HoleGeom }
    | { kind: 'tee'; geom: HoleGeom }
    | { kind: 'bunker'; shape: Shape }

/** Reach of a feature beyond its shape, in m. */
const POND_REACH = 34
const GREEN_BLEND = 10
const TEE_FLAT = 6
const TEE_BLEND = 8
const BUNKER_DEPTH = 0.7

/** Adds ponds, greens, tees and bunkers to a base height. */
export interface Detail {
    apply(x: number, z: number, h: number): number
    /** `apply` on every sample of a grid of heights, in place. */
    applyGrid(
        heights: Float32Array,
        originX: number,
        originZ: number,
        cell: number,
        cols: number,
        rows: number
    ): void
}

export function buildDetail(geoms: HoleGeom[], ponds: Pond[]): Detail {
    const greenNoise: Noise2D = createNoise2D(createRng(ISLAND_SEED, 'greens'))
    const buckets: Feature[][] = new Array<Feature[]>(B_COLS * B_ROWS)
    const add = (
        f: Feature,
        minX: number,
        maxX: number,
        minZ: number,
        maxZ: number
    ): void => {
        const c0 = Math.max(0, Math.floor((minX - MAP.minX) / BUCKET))
        const c1 = Math.min(B_COLS - 1, Math.floor((maxX - MAP.minX) / BUCKET))
        const r0 = Math.max(0, Math.floor((minZ - MAP.minZ) / BUCKET))
        const r1 = Math.min(B_ROWS - 1, Math.floor((maxZ - MAP.minZ) / BUCKET))
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = r * B_COLS + c
                if (buckets[k]) {
                    buckets[k].push(f)
                } else {
                    buckets[k] = [f]
                }
            }
        }
    }
    const addShape = (f: Feature, s: Shape, pad: number): void =>
        add(f, s.minX - pad, s.maxX + pad, s.minZ - pad, s.maxZ + pad)
    // Order matters: ponds, then greens and tees, then bunkers.
    for (const pond of ponds) {
        addShape({ kind: 'pond', pond }, pond.shape, POND_REACH)
    }
    for (const geom of geoms) {
        addShape({ kind: 'green', geom }, geom.greenShape, GREEN_BLEND)
        const reach = TEE_FLAT + TEE_BLEND
        add(
            { kind: 'tee', geom },
            geom.tee.x - reach,
            geom.tee.x + reach,
            geom.tee.z - reach,
            geom.tee.z + reach
        )
    }
    for (const geom of geoms) {
        for (const b of geom.bunkers) {
            addShape({ kind: 'bunker', shape: b.shape }, b.shape, 0)
        }
    }

    const applyGrid: Detail['applyGrid'] = (
        heights,
        originX,
        originZ,
        cell,
        cols,
        rows
    ) => {
        // Most buckets hold no feature: visit only the samples of the
        // buckets that do.
        const bc0 = Math.max(0, Math.floor((originX - MAP.minX) / BUCKET))
        const bc1 = Math.min(
            B_COLS - 1,
            Math.floor((originX + (cols - 1) * cell - MAP.minX) / BUCKET)
        )
        const br0 = Math.max(0, Math.floor((originZ - MAP.minZ) / BUCKET))
        const br1 = Math.min(
            B_ROWS - 1,
            Math.floor((originZ + (rows - 1) * cell - MAP.minZ) / BUCKET)
        )
        for (let br = br0; br <= br1; br++) {
            for (let bc = bc0; bc <= bc1; bc++) {
                if (!buckets[br * B_COLS + bc]) {
                    continue
                }
                const x0 = MAP.minX + bc * BUCKET
                const z0 = MAP.minZ + br * BUCKET
                const c0 = Math.max(0, Math.ceil((x0 - originX) / cell))
                const c1 = Math.min(
                    cols - 1,
                    Math.ceil((x0 + BUCKET - originX) / cell) - 1
                )
                const r0 = Math.max(0, Math.ceil((z0 - originZ) / cell))
                const r1 = Math.min(
                    rows - 1,
                    Math.ceil((z0 + BUCKET - originZ) / cell) - 1
                )
                for (let r = r0; r <= r1; r++) {
                    const z = originZ + r * cell
                    for (let c = c0; c <= c1; c++) {
                        const i = r * cols + c
                        heights[i] = apply(originX + c * cell, z, heights[i])
                    }
                }
            }
        }
    }
    const apply = (x: number, z: number, h: number): number => {
        const c = Math.floor((x - MAP.minX) / BUCKET)
        const r = Math.floor((z - MAP.minZ) / BUCKET)
        if (c < 0 || r < 0 || c >= B_COLS || r >= B_ROWS) {
            return h
        }
        const list = buckets[r * B_COLS + c]
        if (!list) {
            return h
        }
        for (let i = 0; i < list.length; i++) {
            const f = list[i]
            if (f.kind === 'pond') {
                const p = f.pond
                const d = p.shape.sd(x, z)
                if (d < POND_REACH) {
                    const bank =
                        d >= 0
                            ? p.level - 0.05 + p.bank * d
                            : p.level - 0.05 - p.depth * smoothstep(0, 8, -d)
                    if (bank < h) {
                        h = bank
                    }
                }
            } else if (f.kind === 'green') {
                const g = f.geom
                const d = g.greenShape.sd(x, z)
                if (d < GREEN_BLEND) {
                    const tilt = g.spec.tilt
                    const pad =
                        g.greenLevel +
                        tilt[0] * (x - g.green.x) +
                        tilt[1] * (z - g.green.z) +
                        0.04 * greenNoise(x / 15, z / 15)
                    h = lerp(pad, h, smoothstep(1, GREEN_BLEND, d))
                }
            } else if (f.kind === 'tee') {
                const g = f.geom
                const dx = x - g.tee.x
                const dz = z - g.tee.z
                const d = Math.sqrt(dx * dx + dz * dz)
                if (d < TEE_FLAT + TEE_BLEND) {
                    h = lerp(
                        g.teeLevel,
                        h,
                        smoothstep(TEE_FLAT, TEE_FLAT + TEE_BLEND, d)
                    )
                }
            } else {
                const d = f.shape.sd(x, z)
                if (d < 0) {
                    h -= BUNKER_DEPTH * smoothstep(0, 3, -d)
                }
            }
        }
        return h
    }
    return { apply, applyGrid }
}

// --- Surfaces -------------------------------------------------------------------

/** Visit the cells of a raster whose centres are in a box. */
function eachCell(
    raster: Raster,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    visit: (i: number, x: number, z: number) => void
): void {
    const cs = raster.cellSize
    const c0 = Math.max(0, Math.floor((minX - raster.originX) / cs))
    const c1 = Math.min(
        raster.cols - 1,
        Math.floor((maxX - raster.originX) / cs)
    )
    const r0 = Math.max(0, Math.floor((minZ - raster.originZ) / cs))
    const r1 = Math.min(
        raster.rows - 1,
        Math.floor((maxZ - raster.originZ) / cs)
    )
    for (let r = r0; r <= r1; r++) {
        const z = raster.originZ + (r + 0.5) * cs
        for (let c = c0; c <= c1; c++) {
            visit(r * raster.cols + c, raster.originX + (c + 0.5) * cs, z)
        }
    }
}

export function stampShape(
    raster: Raster,
    shape: Shape,
    pad: number,
    visit: (i: number, d: number, x: number, z: number) => void
): void {
    eachCell(
        raster,
        shape.minX - pad,
        shape.maxX + pad,
        shape.minZ - pad,
        shape.maxZ + pad,
        (i, x, z) => {
            const d = shape.sd(x, z)
            if (d < pad) {
                visit(i, d, x, z)
            }
        }
    )
}

/** Visit the cells within `half` of a polyline (or of its only point).
 *  A cell can come more than once. */
export function stampLine(
    raster: Raster,
    line: readonly Vec2[],
    half: number,
    visit: (i: number) => void
): void {
    const h2 = half * half
    const count = line.length === 1 ? 1 : line.length - 1
    for (let k = 0; k < count; k++) {
        const a = line[k]
        const b = line[line.length === 1 ? 0 : k + 1]
        const dx = b.x - a.x
        const dz = b.z - a.z
        const len2 = dx * dx + dz * dz
        eachCell(
            raster,
            Math.min(a.x, b.x) - half,
            Math.max(a.x, b.x) + half,
            Math.min(a.z, b.z) - half,
            Math.max(a.z, b.z) + half,
            (i, x, z) => {
                let t = len2 > 0 ? ((x - a.x) * dx + (z - a.z) * dz) / len2 : 0
                t = t < 0 ? 0 : t > 1 ? 1 : t
                const qx = x - (a.x + dx * t)
                const qz = z - (a.z + dz * t)
                if (qx * qx + qz * qz < h2) {
                    visit(i)
                }
            }
        )
    }
}

/** Codes for the golf surfaces of one hole in a raster. */
interface GolfCodes {
    tee: number
    fairway: number
    firstCut: number
    green: number
    bunker: number
}

const OWN: GolfCodes = {
    tee: S.tee,
    fairway: S.fairway,
    firstCut: S.firstCut,
    green: S.green,
    bunker: S.bunker,
}
/** Another hole seen from inside a hole: its tee and green are short
 *  grass, not a second tee and green. */
const OTHER: GolfCodes = { ...OWN, tee: S.fairway, green: S.fairway }

/** Half size of a tee box across and along the line of play. */
export const TEE_HALF_WIDTH = 4
export const TEE_HALF_DEPTH = 5

/**
 * Draw the golf surfaces of a hole into a raster. Short grass only goes on
 * dry land that is not sand or rock (`land` says so for a cell centre).
 */
export function stampGolf(
    raster: Raster,
    geom: HoleGeom,
    codes: GolfCodes,
    land: (x: number, z: number) => boolean
): void {
    const data = raster.data
    const wet = (v: number): boolean => v === S.water || v === S.sea
    const fair = geom.fairSd
    if (fair) {
        const f = fair
        const fh = f.heights
        const cs = raster.cellSize
        const inv = 1 / f.cellSize
        const c0 = Math.max(0, Math.floor((f.originX - raster.originX) / cs))
        const c1 = Math.min(
            raster.cols - 1,
            Math.floor(
                (f.originX + (f.cols - 1) * f.cellSize - raster.originX) / cs
            ) - 1
        )
        const r0 = Math.max(0, Math.floor((f.originZ - raster.originZ) / cs))
        const r1 = Math.min(
            raster.rows - 1,
            Math.floor(
                (f.originZ + (f.rows - 1) * f.cellSize - raster.originZ) / cs
            ) - 1
        )
        const limit = FIRST_CUT_WIDTH + 1
        for (let r = r0; r <= r1; r++) {
            const z = raster.originZ + (r + 0.5) * cs
            const fz = (z - f.originZ) * inv
            const fr = Math.floor(fz)
            if (fr < 0 || fr >= f.rows - 1) {
                continue
            }
            const v = fz - fr
            for (let c = c0; c <= c1; c++) {
                const x = raster.originX + (c + 0.5) * cs
                const fx = (x - f.originX) * inv
                const fc = Math.floor(fx)
                if (fc < 0 || fc >= f.cols - 1) {
                    continue
                }
                const k = fr * f.cols + fc
                const d00 = fh[k]
                const d10 = fh[k + 1]
                const d01 = fh[k + f.cols]
                const d11 = fh[k + f.cols + 1]
                // Most cells are far from the fairway and need no work.
                if (
                    d00 >= limit &&
                    d10 >= limit &&
                    d01 >= limit &&
                    d11 >= limit
                ) {
                    continue
                }
                const u = fx - fc
                const a = d00 + (d10 - d00) * u
                const b = d01 + (d11 - d01) * u
                const d = a + (b - a) * v
                const i = r * raster.cols + c
                if (d >= FIRST_CUT_WIDTH || wet(data[i]) || !land(x, z)) {
                    continue
                }
                if (d < 0) {
                    data[i] = codes.fairway
                } else if (data[i] !== codes.fairway && data[i] !== S.fairway) {
                    data[i] = codes.firstCut
                }
            }
        }
    }
    stampShape(raster, geom.greenShape, FIRST_CUT_WIDTH, (i, d) => {
        if (wet(data[i])) {
            return
        }
        data[i] = d < 0 ? codes.green : codes.firstCut
    })
    // The tee box: a rectangle along the line of play.
    const { tee, teeDir } = geom
    const reach = TEE_HALF_DEPTH + TEE_HALF_WIDTH
    eachCell(
        raster,
        tee.x - reach,
        tee.x + reach,
        tee.z - reach,
        tee.z + reach,
        (i, x, z) => {
            const dx = x - tee.x
            const dz = z - tee.z
            const along = dx * teeDir.x + dz * teeDir.z
            const across = -dx * teeDir.z + dz * teeDir.x
            if (
                along > -TEE_HALF_DEPTH &&
                along < TEE_HALF_DEPTH &&
                across > -TEE_HALF_WIDTH &&
                across < TEE_HALF_WIDTH
            ) {
                data[i] = codes.tee
            }
        }
    )
    for (const b of geom.bunkers) {
        stampShape(raster, b.shape, 0, (i, _d, x, z) => {
            if (wet(data[i]) || geom.greenShape.sd(x, z) < SAND_GAP) {
                return
            }
            data[i] = codes.bunker
        })
    }
}

// --- Hole data ---------------------------------------------------------------------

/** A code for out of bounds, used only while a hole is drawn. */
const OB_CODE = ISLAND_SURFACE_IDS.length

const TO_HOLE = new Uint8Array(ISLAND_SURFACE_IDS.length + 1)
{
    const id = (s: (typeof SURFACE_IDS)[number]): number =>
        SURFACE_IDS.indexOf(s)
    TO_HOLE.fill(id('rough'))
    TO_HOLE[S.tee] = id('tee')
    TO_HOLE[S.fairway] = id('fairway')
    TO_HOLE[S.firstCut] = id('firstCut')
    TO_HOLE[S.bunker] = id('bunker')
    TO_HOLE[S.green] = id('green')
    // A beach plays as sand.
    TO_HOLE[S.beach] = id('bunker')
    TO_HOLE[S.water] = id('water')
    TO_HOLE[S.sea] = id('water')
    TO_HOLE[OB_CODE] = id('ob')
}

/** What a hole takes from the coarse island surfaces before its own
 *  detail is drawn: no water (the hole finds the water line itself) and
 *  no golf surfaces (drawn again at the cell size of the hole). */
const HOLE_BASE = new Uint8Array(ISLAND_SURFACE_IDS.length)
for (let i = 0; i < HOLE_BASE.length; i++) {
    HOLE_BASE[i] =
        i === S.sea || i === S.water
            ? S.grass
            : i === S.tee ||
                i === S.fairway ||
                i === S.firstCut ||
                i === S.green ||
                i === S.bunker
              ? S.rough
              : i
}

/** A high cliff is out of bounds from this far inside the coast, in m
 *  (the upper part of the cliff face). */
const CLIFF_EDGE = 10

/** Width of the band at the edge of a hole where its terrain goes over
 *  into the island terrain, in m. */
const EDGE_BLEND = 8

/** The ball is in the water where the ground is this far below the sea. */
export const WATER_LINE = -0.02

export interface HoleContext {
    base: Heightfield
    /** The island terrain (4 m cells). */
    terrain: Heightfield
    sd: Heightfield
    highCliff: Heightfield
    detail: Detail
    geoms: HoleGeom[]
    ponds: Pond[]
    /** The island surfaces (2 m cells). */
    surfaces: Raster
    trees: Tree[]
    version: number
}

/** Dry land that can carry short grass: off the beach and the rocks. */
export function landTest(ctx: {
    sd: Heightfield
    surfaces: Raster
}): (x: number, z: number) => boolean {
    const { sd, surfaces } = ctx
    return (x, z) => {
        if (sampleField(sd, x, z) > -9) {
            return false
        }
        const c = Math.floor((x - surfaces.originX) / surfaces.cellSize)
        const r = Math.floor((z - surfaces.originZ) / surfaces.cellSize)
        const v = surfaces.data[r * surfaces.cols + c]
        return v !== S.beach && v !== S.rock && v !== S.sea
    }
}

/** The bounds of a hole: the hole with a margin, on the 4 m island grid. */
export function holeBox(geom: HoleGeom): {
    minX: number
    minZ: number
    maxX: number
    maxZ: number
} {
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    const grow = (x: number, z: number, pad: number): void => {
        minX = Math.min(minX, x - pad)
        maxX = Math.max(maxX, x + pad)
        minZ = Math.min(minZ, z - pad)
        maxZ = Math.max(maxZ, z + pad)
    }
    for (const p of geom.line) {
        grow(p.x, p.z, 56)
    }
    for (const e of geom.spec.extra ?? []) {
        for (const [x, z] of e.line) {
            grow(x, z, 56)
        }
    }
    grow(geom.green.x, geom.green.z, 70)
    const snap = (v: number, up: boolean): number =>
        (up ? Math.ceil(v / CELL) : Math.floor(v / CELL)) * CELL
    return {
        minX: Math.max(MAP.minX + 8, snap(minX, false)),
        maxX: Math.min(MAP.maxX - 8, snap(maxX, true)),
        minZ: Math.max(MAP.minZ + 8, snap(minZ, false)),
        maxZ: Math.min(MAP.maxZ - 8, snap(maxZ, true)),
    }
}

/** The bounds of the nine holes, before the terrain is made. */
export function holeBoxes(): ReturnType<typeof holeBox>[] {
    return HOLES.map((spec) => holeBox(buildGeom(spec)))
}

export function buildHole(ctx: HoleContext, geom: HoleGeom): IslandHole {
    const { spec, line } = geom
    const { minX, minZ, maxX, maxZ } = holeBox(geom)

    // Terrain on a 1 m grid: the smooth island base with the detail.
    const cols = maxX - minX + 1
    const rows = maxZ - minZ + 1
    const heights = resampleSmooth(ctx.base, minX, minZ, 1, cols, rows)
    ctx.detail.applyGrid(heights, minX, minZ, 1, cols, rows)
    // At the edge of the hole the terrain goes over into the island
    // terrain (straight lines between the points of the 4 m grid), so the
    // two fit without a seam.
    for (let r = 0; r < rows; r++) {
        const edgeR = r < rows - 1 - r ? r : rows - 1 - r
        for (let c = 0; c < cols; c++) {
            const edgeC = c < cols - 1 - c ? c : cols - 1 - c
            const edge = edgeR < edgeC ? edgeR : edgeC
            if (edge >= EDGE_BLEND) {
                // Jump over the inside of the row.
                if (edgeR >= EDGE_BLEND && c < cols - EDGE_BLEND) {
                    c = cols - EDGE_BLEND - 1
                }
                continue
            }
            const i = r * cols + c
            const t = edge / EDGE_BLEND
            heights[i] = lerp(
                sampleField(ctx.terrain, minX + c, minZ + r),
                heights[i],
                t * t * (3 - 2 * t)
            )
        }
    }
    const terrain: Heightfield = {
        originX: minX,
        originZ: minZ,
        cellSize: 1,
        cols,
        rows,
        heights,
    }

    // The green on a 0.25 m grid.
    const gs = geom.greenShape
    const gx0 = Math.floor(gs.minX - 5)
    const gz0 = Math.floor(gs.minZ - 5)
    const gCols = Math.ceil(gs.maxX + 5 - gx0) * 4 + 1
    const gRows = Math.ceil(gs.maxZ + 5 - gz0) * 4 + 1
    const gHeights = resampleSmooth(ctx.base, gx0, gz0, 0.25, gCols, gRows)
    ctx.detail.applyGrid(gHeights, gx0, gz0, 0.25, gCols, gRows)
    const greenField: Heightfield = {
        originX: gx0,
        originZ: gz0,
        cellSize: 0.25,
        cols: gCols,
        rows: gRows,
        heights: gHeights,
    }

    // Surfaces on a 0.5 m grid, first as island codes.
    const sCols = (maxX - minX) * 2
    const sRows = (maxZ - minZ) * 2
    const raster: Raster = {
        originX: minX,
        originZ: minZ,
        cellSize: 0.5,
        cols: sCols,
        rows: sRows,
        data: new Uint8Array(sCols * sRows),
    }
    const isl = ctx.surfaces
    const data = raster.data
    // One terrain cell (1 m) holds 2 x 2 surface cells. Most terrain cells
    // are all dry or all wet; only a cell on the water line needs the
    // height of each surface cell.
    for (let tr = 0; tr < rows - 1; tr++) {
        const ir =
            Math.floor((minZ + tr + 0.5 - isl.originZ) / isl.cellSize) *
            isl.cols
        for (let tc = 0; tc < cols - 1; tc++) {
            const k = tr * cols + tc
            const h00 = heights[k]
            const h10 = heights[k + 1]
            const h01 = heights[k + cols]
            const h11 = heights[k + cols + 1]
            const o = tr * 2 * sCols + tc * 2
            if (
                h00 < WATER_LINE &&
                h10 < WATER_LINE &&
                h01 < WATER_LINE &&
                h11 < WATER_LINE
            ) {
                data[o] = S.sea
                data[o + 1] = S.sea
                data[o + sCols] = S.sea
                data[o + sCols + 1] = S.sea
                continue
            }
            const code =
                HOLE_BASE[
                    isl.data[
                        ir +
                            Math.floor(
                                (minX + tc + 0.5 - isl.originX) / isl.cellSize
                            )
                    ]
                ]
            if (
                h00 >= WATER_LINE &&
                h10 >= WATER_LINE &&
                h01 >= WATER_LINE &&
                h11 >= WATER_LINE
            ) {
                data[o] = code
                data[o + 1] = code
                data[o + sCols] = code
                data[o + sCols + 1] = code
                continue
            }
            for (let q = 0; q < 4; q++) {
                const u = q % 2 === 0 ? 0.25 : 0.75
                const v = q < 2 ? 0.25 : 0.75
                const a = h00 + (h10 - h00) * u
                const b = h01 + (h11 - h01) * u
                data[o + (q % 2) + (q < 2 ? 0 : sCols)] =
                    a + (b - a) * v < WATER_LINE ? S.sea : code
            }
        }
    }
    // The face of a high cliff and the sea below it are out of bounds: a
    // ball that goes over the edge is played again, not dropped at the
    // foot of the cliff. One block per point of the island grid.
    {
        const hc = ctx.highCliff
        const c0 = Math.round((minX - hc.originX) / CELL)
        const r0 = Math.round((minZ - hc.originZ) / CELL)
        const c1 = Math.round((maxX - hc.originX) / CELL)
        const r1 = Math.round((maxZ - hc.originZ) / CELL)
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = r * hc.cols + c
                if (hc.heights[k] > 0.5 && ctx.sd.heights[k] > -CLIFF_EDGE) {
                    const x = hc.originX + c * CELL
                    const z = hc.originZ + r * CELL
                    eachCell(
                        raster,
                        x - CELL / 2,
                        x + CELL / 2 - 0.01,
                        z - CELL / 2,
                        z + CELL / 2 - 0.01,
                        (i) => {
                            data[i] = OB_CODE
                        }
                    )
                }
            }
        }
    }
    for (const pond of ctx.ponds) {
        stampShape(raster, pond.shape, 0, (i) => {
            data[i] = S.water
        })
    }
    const land = landTest(ctx)
    for (const other of ctx.geoms) {
        if (other !== geom) {
            stampGolf(raster, other, OTHER, land)
        }
    }
    stampGolf(raster, geom, OWN, land)
    for (let i = 0; i < data.length; i++) {
        data[i] = TO_HOLE[data[i]]
    }

    const inside = (x: number, z: number, pad: number): boolean =>
        x > minX + pad && x < maxX - pad && z > minZ + pad && z < maxZ - pad
    const bunkers: Bunker[] = []
    for (const g of ctx.geoms) {
        for (const b of g.bunkers) {
            if (inside(b.x, b.z, 0)) {
                bunkers.push({
                    outline: shapeOutline(b.shape, b.x, b.z, 20),
                    greenside: b.greenside,
                })
            }
        }
    }
    const water: WaterBody[] = []
    for (const p of ctx.ponds) {
        const s = p.shape
        if (s.maxX > minX && s.minX < maxX && s.maxZ > minZ && s.minZ < maxZ) {
            water.push({ outline: p.outline, level: p.level })
        }
    }
    const trees: Tree[] = []
    for (const t of ctx.trees) {
        if (inside(t.x, t.z, 2) && lineDistance2(line, t.x, t.z) < 130 * 130) {
            trees.push(t)
        }
    }

    const hole: HoleData = {
        version: ctx.version,
        seed: `${ISLAND_SEED}:hole-${spec.number}`,
        number: spec.number,
        par: spec.par,
        difficulty: spec.difficulty,
        bounds: { minX, minZ, maxX, maxZ },
        tee: { x: geom.tee.x, y: 0, z: geom.tee.z },
        pin: { x: geom.green.x, y: 0, z: geom.green.z },
        centerline: line.map((p) => ({ x: p.x, z: p.z })),
        terrain,
        greenField,
        surfaces: {
            originX: minX,
            originZ: minZ,
            cellSize: 0.5,
            cols: sCols,
            rows: sRows,
            data,
        },
        bunkers,
        water,
        trees,
        conditions: {
            windSpeed: 0,
            windDirection: 0,
            airDensity: 1.225,
            stimp: 10,
        },
    }

    // Pins: the green centre first, then points around it, where the
    // ground is nearly level and the edge is not near.
    const ground = createGround(hole)
    const pins: Vec3[] = []
    const g = spec.green
    const cr = cos(g.rot)
    const sr = sin(g.rot)
    const tryPin = (u: number, v: number): void => {
        const x = geom.green.x + u * cr - v * sr
        const z = geom.green.z + u * sr + v * cr
        for (let k = 0; k < 8; k++) {
            const a = (k * 6.283185307179586) / 8
            if (
                ground.surface(x + 3.4 * cos(a), z + 3.4 * sin(a)) !== 'green'
            ) {
                return
            }
        }
        if (pinSlope(ground, x, z) > MAX_PIN_SLOPE * 0.92) {
            return
        }
        pins.push({ x, y: ground.height(x, z), z })
    }
    tryPin(0, 0)
    // Front left, back right, front right, back left, then spares.
    const spots = [
        [-0.5, -0.42],
        [0.5, 0.4],
        [-0.45, 0.45],
        [0.5, -0.4],
        [0, 0.5],
        [0, -0.5],
        [0.3, 0],
        [-0.3, 0],
    ]
    for (const [u, v] of spots) {
        if (pins.length < 5) {
            tryPin(u * g.a, v * g.b)
        }
    }
    if (pins.length === 0) {
        pins.push({
            x: geom.green.x,
            y: ground.height(geom.green.x, geom.green.z),
            z: geom.green.z,
        })
    }
    hole.pin = { ...pins[0] }
    hole.tee.y = ground.height(geom.tee.x, geom.tee.z)

    return {
        number: spec.number,
        name: spec.name,
        hole,
        teeBox: {
            center: { ...hole.tee },
            heading: atan2(geom.teeDir.z, geom.teeDir.x),
            halfWidth: TEE_HALF_WIDTH,
            halfDepth: TEE_HALF_DEPTH,
        },
        pins,
        targets: geom.targets.map((p) => ({ x: p.x, z: p.z })),
    }
}
