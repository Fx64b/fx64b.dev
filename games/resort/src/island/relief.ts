// The natural detail of the land: an uneven lookout hill, crags on the
// mountain, a stream valley, dunes behind the beaches, low knolls, and
// shoals and reefs in the sea. All of it stays outside the golf holes: the
// ground inside the bounds of a hole does not change.
import { cos, lerp, sin, smoothstep } from '../course/dmath'
import { createNoise2D } from '../course/noise'
import { createRng } from '../course/prng'
import type { Heightfield, Vec2 } from '../shared/hole'
import {
    FLATS,
    HARBOR_BASIN,
    ISLAND_SEED,
    KNOLLS,
    MAP,
    SHOALS,
    STREAM,
    STREAM_DEPTH,
    SUMMIT_TRAIL,
} from './layout'
import { CELL, GRID, lineDistance2 } from './terrain'

export interface Box {
    minX: number
    minZ: number
    maxX: number
    maxZ: number
}

/** The ground changes only this far outside the bounds of a hole, and the
 *  change is full from `FREE_FAR` on, in m. A hole reads the terrain up to
 *  8 m outside its bounds. */
const FREE_NEAR = 12
const FREE_FAR = 60

export interface Relief {
    /** 1 where the ground can change, 0 in and near the holes and on the
     *  flat ground of the buildings. On the island grid. */
    free: Heightfield
    /** Dune sand: 0 = none, 1 = the sand goes far inland. A smooth field
     *  on the island grid. */
    dune: Heightfield
}

/**
 * Add the natural detail to the base terrain. Changes `base` and `mount`
 * in place.
 */
export function shapeLand(
    base: Heightfield,
    sd: Heightfield,
    cliff: Heightfield,
    mount: Heightfield,
    holes: readonly Box[]
): Relief {
    const { cols, rows } = GRID
    const n = cols * rows
    const h = base.heights
    const sdH = sd.heights
    const clH = cliff.heights
    const moH = mount.heights
    const rng = createRng(ISLAND_SEED, 'relief')
    const crag = createNoise2D(rng)
    const lump = createNoise2D(rng)
    const duneNoise = createNoise2D(rng)
    const reefNoise = createNoise2D(rng)

    // ---- Where the ground can change ---------------------------------------
    const free = new Float32Array(n).fill(1)
    for (const b of holes) {
        const c0 = Math.max(
            0,
            Math.floor((b.minX - FREE_FAR - MAP.minX) / CELL)
        )
        const c1 = Math.min(
            cols - 1,
            Math.ceil((b.maxX + FREE_FAR - MAP.minX) / CELL)
        )
        const r0 = Math.max(
            0,
            Math.floor((b.minZ - FREE_FAR - MAP.minZ) / CELL)
        )
        const r1 = Math.min(
            rows - 1,
            Math.ceil((b.maxZ + FREE_FAR - MAP.minZ) / CELL)
        )
        for (let r = r0; r <= r1; r++) {
            const z = MAP.minZ + r * CELL
            const dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0
            for (let c = c0; c <= c1; c++) {
                const x = MAP.minX + c * CELL
                const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0
                const w = smoothstep(
                    FREE_NEAR,
                    FREE_FAR,
                    Math.sqrt(dx * dx + dz * dz)
                )
                const i = r * cols + c
                if (w < free[i]) {
                    free[i] = w
                }
            }
        }
    }
    for (const flat of FLATS) {
        const reach = flat.r + flat.blend + 16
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
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const dx = MAP.minX + c * CELL - flat.x
                const dz = MAP.minZ + r * CELL - flat.z
                const w = smoothstep(
                    flat.r + flat.blend,
                    reach,
                    Math.sqrt(dx * dx + dz * dz)
                )
                const i = r * cols + c
                if (w < free[i]) {
                    free[i] = w
                }
            }
        }
    }

    // ---- Knolls and the lobes of the lookout hill ---------------------------
    for (const k of KNOLLS) {
        const cr = cos(k.rot)
        const sr = sin(k.rot)
        const reach = Math.max(k.a, k.b) * 1.3
        const c0 = Math.max(0, Math.floor((k.x - reach - MAP.minX) / CELL))
        const c1 = Math.min(
            cols - 1,
            Math.ceil((k.x + reach - MAP.minX) / CELL)
        )
        const r0 = Math.max(0, Math.floor((k.z - reach - MAP.minZ) / CELL))
        const r1 = Math.min(
            rows - 1,
            Math.ceil((k.z + reach - MAP.minZ) / CELL)
        )
        for (let r = r0; r <= r1; r++) {
            const z = MAP.minZ + r * CELL
            for (let c = c0; c <= c1; c++) {
                const i = r * cols + c
                if (free[i] <= 0 || sdH[i] > -20) {
                    continue
                }
                const x = MAP.minX + c * CELL
                const dx = x - k.x
                const dz = z - k.z
                // The foot is not an ellipse.
                const wob = 1 + 0.22 * lump(x / 120 + 3, z / 120)
                const u = (dx * cr + dz * sr) / (k.a * wob)
                const v = (-dx * sr + dz * cr) / (k.b * wob)
                const q = 1 - (u * u + v * v)
                if (q <= 0) {
                    continue
                }
                const add = k.h * q * q * free[i] * smoothstep(20, 70, -sdH[i])
                h[i] += add
                if (k.wooded) {
                    moH[i] += add
                }
            }
        }
    }

    // ---- The stream valley ------------------------------------------------------
    const stream: Vec2[] = STREAM.map(([x, z]) => ({ x, z }))
    {
        let minX = Infinity
        let maxX = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        for (const p of stream) {
            minX = Math.min(minX, p.x - 40)
            maxX = Math.max(maxX, p.x + 40)
            minZ = Math.min(minZ, p.z - 40)
            maxZ = Math.max(maxZ, p.z + 40)
        }
        const c0 = Math.floor((minX - MAP.minX) / CELL)
        const c1 = Math.ceil((maxX - MAP.minX) / CELL)
        const r0 = Math.floor((minZ - MAP.minZ) / CELL)
        const r1 = Math.ceil((maxZ - MAP.minZ) / CELL)
        const head = stream[0]
        for (let r = r0; r <= r1; r++) {
            const z = MAP.minZ + r * CELL
            for (let c = c0; c <= c1; c++) {
                const i = r * cols + c
                if (free[i] <= 0) {
                    continue
                }
                const x = MAP.minX + c * CELL
                const d = Math.sqrt(lineDistance2(stream, x, z))
                if (d >= 36) {
                    continue
                }
                // The valley starts shallow at the spring.
                const hx = x - head.x
                const hz = z - head.z
                const start = smoothstep(0, 70, Math.sqrt(hx * hx + hz * hz))
                h[i] -=
                    STREAM_DEPTH *
                    (1 - smoothstep(3, 36, d)) *
                    (0.35 + 0.65 * start) *
                    free[i]
            }
        }
    }

    // ---- The sea floor: the harbor basin, sand bars and reefs ---------------
    /** Visit the points of the island grid in a box. */
    const eachPoint = (
        minX: number,
        maxX: number,
        minZ: number,
        maxZ: number,
        visit: (i: number, x: number, z: number) => void
    ): void => {
        const c0 = Math.max(0, Math.ceil((minX - MAP.minX) / CELL))
        const c1 = Math.min(cols - 1, Math.floor((maxX - MAP.minX) / CELL))
        const r0 = Math.max(0, Math.ceil((minZ - MAP.minZ) / CELL))
        const r1 = Math.min(rows - 1, Math.floor((maxZ - MAP.minZ) / CELL))
        for (let r = r0; r <= r1; r++) {
            const z = MAP.minZ + r * CELL
            for (let c = c0; c <= c1; c++) {
                visit(r * cols + c, MAP.minX + c * CELL, z)
            }
        }
    }
    {
        const b = HARBOR_BASIN
        // The basin is far from the holes; the flat ground of the town
        // does not stop the dredger.
        eachPoint(b.x - b.r, b.x + b.r, b.z - b.r, b.z + b.r, (i, x, z) => {
            const d = sdH[i]
            if (d <= 0) {
                return
            }
            const bx = x - b.x
            const bz = z - b.z
            const floor =
                -b.depth *
                smoothstep(0, 5, d) *
                (1 - smoothstep(b.r * 0.7, b.r, Math.sqrt(bx * bx + bz * bz)))
            if (floor < h[i]) {
                h[i] = floor
            }
        })
    }
    for (const spec of SHOALS) {
        const line = spec.line.map(([x, z]) => ({ x, z }))
        let minX = Infinity
        let maxX = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        for (const p of line) {
            minX = Math.min(minX, p.x - spec.half)
            maxX = Math.max(maxX, p.x + spec.half)
            minZ = Math.min(minZ, p.z - spec.half)
            maxZ = Math.max(maxZ, p.z + spec.half)
        }
        eachPoint(minX, maxX, minZ, maxZ, (i, x, z) => {
            if (sdH[i] <= 0 || free[i] <= 0) {
                return
            }
            const dist = Math.sqrt(lineDistance2(line, x, z))
            if (dist >= spec.half) {
                return
            }
            let w = 1 - smoothstep(spec.half * 0.35, spec.half, dist)
            if (spec.reef) {
                // A reef has gaps and heads.
                w *= smoothstep(
                    -0.35,
                    0.25,
                    reefNoise(x / 46, z / 46) +
                        0.4 * reefNoise(x / 15 + 7, z / 15)
                )
            }
            const top = lerp(h[i], spec.top, w * free[i])
            if (top > h[i]) {
                h[i] = top
            }
        })
    }

    // ---- Crags and dunes ----------------------------------------------------------
    const dune = new Float32Array(n)
    const trail = SUMMIT_TRAIL.map(([x, z]) => ({ x, z }))
    for (let i = 0; i < n; i++) {
        const e = -sdH[i]
        if (e <= 0) {
            continue
        }
        const m = moH[i]
        // The dunes go out in a smooth way toward the cliffs, the high
        // ground and the hills: no hard limit, so the edge of the sand is
        // a soft line.
        const low =
            e < 64 && m < 3 && clH[i] < 0.35 && h[i] < 4.4 && free[i] > 0
        if (m <= 22 && !low) {
            continue
        }
        const f = free[i]
        if (f <= 0) {
            continue
        }
        const c = i % cols
        const x = MAP.minX + c * CELL
        const z = MAP.minZ + ((i - c) / cols) * CELL
        if (m > 22) {
            // Crags on the high slopes: knobs of rock.
            const knob = crag(x / 52, z / 52) + 0.45 * lump(x / 19, z / 19)
            const sharp = smoothstep(0.42, 0.8, knob)
            if (sharp > 0) {
                h[i] +=
                    8 *
                    sharp *
                    smoothstep(22, 60, m) *
                    f *
                    smoothstep(64, 900, lineDistance2(trail, x, z))
            }
        } else {
            // Dunes behind the beaches of the low coast. `sand` is how far
            // the dune sand goes inland here: a slow wave along the coast.
            const slow = 0.55 + 0.6 * duneNoise(x / 70, z / 70)
            const sand =
                (slow < 0 ? 0 : slow > 1 ? 1 : slow) *
                (1 - clH[i] / 0.35) *
                (1 - smoothstep(3, 4.4, h[i])) *
                (1 - smoothstep(0.2, 3, m)) *
                f
            if (sand > 0) {
                dune[i] = sand
                const band = smoothstep(10, 22, e) * (1 - smoothstep(26, 50, e))
                const wave = 0.7 + 0.45 * duneNoise(x / 13 + 5, z / 13)
                h[i] += 1.7 * band * sand * (wave < 0 ? 0 : wave)
            }
        }
    }
    return {
        free: { ...GRID, heights: free },
        dune: { ...GRID, heights: dune },
    }
}
