// Trees as obstacles for the ball: a solid trunk and a porous canopy.
//
// The shapes follow the visible trees of render/trees.ts. There a tree is a
// unit model scaled by (radius, height, radius) and set 0.1 m into the
// ground. With H = height and R = canopy radius of the hole data:
//
// | Kind      | Trunk top | Trunk radius      | Canopy                         |
// | --------- | --------- | ----------------- | ------------------------------ |
// | broadleaf | 0.42 H    | 0.065 R to 0.04 R | ellipsoid, 0.24 H to 1.00 H,   |
// |           |           |                   | radius 0.92 R                  |
// | birch     | 0.60 H    | 0.05 R to 0.022 R | ellipsoid, 0.30 H to 1.02 H,   |
// |           |           |                   | radius 0.80 R                  |
// | pine      | 0.90 H    | 0.075 R to 0.012 R| cone, 0.14 H to 1.00 H, radius |
// |           |           |                   | R at the bottom, 0.1 R on top  |
// | palm      | 0.90 H    | 0.03 H to 0.02 H  | flat ellipsoid, 0.80 H to      |
// |           |           |                   | 1.04 H, radius R, thin fronds  |
//
// The palm follows the contract in shared/hole.ts. Its trunk radius is a
// part of the height, not of the canopy radius.
//
// The trunk is a vertical cylinder whose radius narrows evenly to the top.
// The lumps and the lean of the drawn trees are not modelled.
import type { Tree, TreeKind } from '../shared/hole'
import * as constants from './constants'

const BALL_RADIUS = constants.BALL_RADIUS
const DT = constants.DT

/** Depth of the tree model below the ground, as in the renderer. */
const SINK = 0.1

interface KindShape {
    trunkTop: number
    trunkBottomRadius: number
    trunkTopRadius: number
    cone: boolean
    canopyLow: number
    canopyHigh: number
    canopyRadius: number
    /** Foliage density in the middle of the canopy, in 1/m (see below). */
    density: number
    /** True if the trunk radii are parts of the height (palm), not of the
     *  canopy radius. */
    trunkByHeight?: boolean
}

// --- Canopy -----------------------------------------------------------------
//
// Leaves and twigs take speed from the ball like a very thick fluid:
//   dv/dt = -c |v| v
// so the ball loses the same part of its speed on every metre of its path,
// v = v0 exp(-c s). The density c is highest in the middle of the canopy
// and falls to zero at its surface: c = density * (1 - q^2), where q is the
// distance from the middle as a part of the canopy size (q = 1 on the
// surface; for a pine q is the distance from the trunk over the radius of
// the cone at that height).
//
// For a straight path through a broadleaf tree of radius 4 m this gives:
//   through the middle       about 13% of the speed left
//   half way out             about 26% left
//   0.4 m inside the edge    about 85% left
//   0.2 m inside the edge    about 94% left
// A birch is more open (about 46% left through the middle of a 2.4 m tree).
// A pine is dense but narrow, and its trunk runs up through the middle.
// A slow ball keeps falling through the leaves at about 4 to 6 m/s.
// The spin is damped by the same factor as the speed.
//
// Twigs also turn the ball a little: a kick when it enters a tree and one
// for every KICK_SPACING of path inside. A kick turns the direction by up
// to KICK_SIDE (sideways) and KICK_UP (up or down), in rad, times the local
// (1 - q^2), and does not change the speed. The two numbers of a kick come
// from a hash of the tree index, the point where the ball entered the tree
// (rounded to 1/16 m) and the kick number, so the same shot always gets the
// same kicks.

const SHAPES: Record<TreeKind, KindShape> = {
    broadleaf: {
        trunkTop: 0.42,
        trunkBottomRadius: 0.065,
        trunkTopRadius: 0.04,
        cone: false,
        canopyLow: 0.24,
        canopyHigh: 1.0,
        canopyRadius: 0.92,
        density: 0.42,
    },
    birch: {
        trunkTop: 0.6,
        trunkBottomRadius: 0.05,
        trunkTopRadius: 0.022,
        cone: false,
        canopyLow: 0.3,
        canopyHigh: 1.02,
        canopyRadius: 0.8,
        density: 0.26,
    },
    pine: {
        trunkTop: 0.9,
        trunkBottomRadius: 0.075,
        trunkTopRadius: 0.012,
        cone: true,
        canopyLow: 0.14,
        canopyHigh: 1.0,
        canopyRadius: 1,
        density: 0.7,
    },
    // The contract in shared/hole.ts: a thin trunk to 0.9 H and a flat
    // crown of fronds centred at 0.92 H with a vertical half axis of
    // 0.12 H, half as dense as a broadleaf canopy.
    palm: {
        trunkTop: 0.9,
        trunkBottomRadius: 0.03,
        trunkTopRadius: 0.02,
        cone: false,
        canopyLow: 0.8,
        canopyHigh: 1.04,
        canopyRadius: 1,
        density: 0.21,
        trunkByHeight: true,
    },
}

/** Part of the bottom radius that is left at the top of a pine's cone. */
const CONE_TOP = 0.1

const KICK_SPACING = 1.2
const KICK_SIDE = 0.14
const KICK_UP = 0.08

// --- Trunk ------------------------------------------------------------------
//
// A trunk is hard. The horizontal velocity is split at the hit point into a
// part along the normal of the trunk and a part along its side. The normal
// part comes back with TRUNK_RESTITUTION. How much else is lost depends on
// how square the hit is (h = normal part / horizontal speed, 1 for a hit in
// the middle, near 0 for a graze): the side part keeps 1 - 0.3 h, the
// vertical speed 1 - 0.4 h and the spin 1 - 0.7 h. A ball that hits a trunk
// in the middle comes back at about 35% of its speed and falls; a graze
// only bends the path.

const TRUNK_RESTITUTION = 0.35
const TRUNK_SIDE_LOSS = 0.3
const TRUNK_VERTICAL_LOSS = 0.4
const TRUNK_SPIN_LOSS = 0.7

// --- Data -------------------------------------------------------------------

// Values of one tree in `data`, STRIDE numbers per tree.
const X = 0
const Z = 1
/** Bottom of the trunk (y). */
const BASE = 2
/** Top of the trunk (y). */
const TRUNK_TOP = 3
const TRUNK_R0 = 4
const TRUNK_R1 = 5
/** 0: ellipsoid, 1: cone. */
const CONE = 6
const CANOPY_LOW = 7
const CANOPY_HIGH = 8
const CANOPY_R = 9
const DENSITY = 10
const STRIDE = 11

/** Size of a grid cell in m. A canopy is 4 to 10 m across. */
const CELL = 6
/** A flight step is at most 0.3 m long, so look this far past a tree. */
const MARGIN = 0.5

/**
 * The trees of a hole, prepared for the simulation. Make it once per hole
 * with `createTreeObstacles` and pass it in the options of `simulateShot`.
 */
export interface TreeObstacles {
    /** Number of trees. A tree's index is its index in the input list. */
    readonly count: number
    /** Highest canopy top (y). Above it nothing can be hit. */
    readonly top: number
    /** @internal */
    readonly data: Float64Array
    /** @internal Grid origin and size. */
    readonly minX: number
    /** @internal */
    readonly minZ: number
    /** @internal */
    readonly cols: number
    /** @internal */
    readonly rows: number
    /** @internal Cell c holds items[cellStart[c]] to items[cellStart[c + 1] - 1]. */
    readonly cellStart: Int32Array
    /** @internal */
    readonly items: Int32Array
}

/**
 * Prepare trees for `simulateShot`. The trees are sorted into a grid, so a
 * shot only tests the few trees near the ball.
 */
export function createTreeObstacles(trees: readonly Tree[]): TreeObstacles {
    const count = trees.length
    const data = new Float64Array(count * STRIDE)
    const reach = new Float64Array(count)
    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    let top = -Infinity
    for (let i = 0; i < count; i++) {
        const t = trees[i]
        const shape = SHAPES[t.kind]
        const base = t.y - SINK
        const o = i * STRIDE
        data[o + X] = t.x
        data[o + Z] = t.z
        data[o + BASE] = base
        data[o + TRUNK_TOP] = base + shape.trunkTop * t.height
        const trunkScale = shape.trunkByHeight ? t.height : t.radius
        data[o + TRUNK_R0] = shape.trunkBottomRadius * trunkScale
        data[o + TRUNK_R1] = shape.trunkTopRadius * trunkScale
        data[o + CONE] = shape.cone ? 1 : 0
        data[o + CANOPY_LOW] = base + shape.canopyLow * t.height
        data[o + CANOPY_HIGH] = base + shape.canopyHigh * t.height
        data[o + CANOPY_R] = shape.canopyRadius * t.radius
        data[o + DENSITY] = shape.density
        reach[i] =
            Math.max(data[o + CANOPY_R], data[o + TRUNK_R0] + BALL_RADIUS) +
            MARGIN
        minX = Math.min(minX, t.x - reach[i])
        minZ = Math.min(minZ, t.z - reach[i])
        maxX = Math.max(maxX, t.x + reach[i])
        maxZ = Math.max(maxZ, t.z + reach[i])
        top = Math.max(top, data[o + CANOPY_HIGH], data[o + TRUNK_TOP])
    }
    if (count === 0) {
        minX = 0
        minZ = 0
        maxX = 0
        maxZ = 0
    }
    const cols = Math.max(1, Math.ceil((maxX - minX) / CELL))
    const rows = Math.max(1, Math.ceil((maxZ - minZ) / CELL))
    // Two passes: count the trees of every cell, then fill the lists.
    const cellStart = new Int32Array(cols * rows + 1)
    const span = (i: number, visit: (cell: number) => void): void => {
        const o = i * STRIDE
        const c0 = Math.floor((data[o + X] - reach[i] - minX) / CELL)
        const c1 = Math.floor((data[o + X] + reach[i] - minX) / CELL)
        const r0 = Math.floor((data[o + Z] - reach[i] - minZ) / CELL)
        const r1 = Math.floor((data[o + Z] + reach[i] - minZ) / CELL)
        for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
            for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) {
                visit(r * cols + c)
            }
        }
    }
    for (let i = 0; i < count; i++) {
        span(i, (cell) => {
            cellStart[cell + 1]++
        })
    }
    for (let c = 0; c < cols * rows; c++) {
        cellStart[c + 1] += cellStart[c]
    }
    const items = new Int32Array(cellStart[cols * rows])
    const fill = cellStart.slice(0, cols * rows)
    for (let i = 0; i < count; i++) {
        span(i, (cell) => {
            items[fill[cell]++] = i
        })
    }
    return { count, top, data, minX, minZ, cols, rows, cellStart, items }
}

// --- Simulation steps ---------------------------------------------------------
//
// simulate.ts and this file talk through one typed array, so that a step
// does not allocate. The caller fills the inputs, the step changes them.

/** Start of the step: position of the bottom of the ball. */
export const T_PREV = 0
/** End of the step: position (3) and velocity (3). A hit changes both. */
export const T_POS = 3
export const T_VEL = 6
/** Out: factor on the spin. */
export const T_SPIN = 9
/** Out: part of the step that was used before a trunk hit. */
export const T_FRACTION = 10
/** Out: 0, or EVENT_CANOPY or EVENT_TRUNK if the game should hear of it. */
export const T_EVENT = 11
/** Out: ball speed before the contact and the index of the tree. */
export const T_SPEED_IN = 12
export const T_TREE = 13

export const EVENT_CANOPY = 1
export const EVENT_TRUNK = 2

export const T = new Float64Array(14)

// State of the ball in the trees during one shot, in typed arrays (a module
// level `let` number is boxed on every write).
// ST: 0 foliage density at the end of the last step, 1 path inside canopies
// so far, 2 the path at which the next kick is due.
// SI: 0 number of kicks in this tree, 1 hash of the tree and the point where
// the ball entered it, 2 number of trees in `reported`.
const ST = new Float64Array(3)
const SI = new Int32Array(3)
/** Trees whose canopy was already reported in this shot. */
const reported = new Int32Array(32)

/** Call at the start of every shot. */
export function resetTreeState(): void {
    ST.fill(0)
    SI.fill(0)
}

/** Mix two 32-bit integers into one (murmur3 style). */
function mix(a: number, b: number): number {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b)
    h ^= h >>> 15
    h = Math.imul(h ^ b, 0xc2b2ae35)
    h ^= h >>> 13
    h = Math.imul(h, 0x27d4eb2f)
    return h ^ (h >>> 16)
}

/** A hash as a number from -1 to 1. */
function signedUnit(h: number): number {
    return (h >>> 0) / 2147483648 - 1
}

/**
 * Where the segment from (x0, z0) to (x1, z1) first meets the circle, as a
 * part of the segment, or -1. A segment that starts inside counts as a hit
 * at 0 only if it moves toward the centre.
 */
function segmentCircle(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    cx: number,
    cz: number,
    radius: number
): number {
    const ox = x0 - cx
    const oz = z0 - cz
    const dx = x1 - x0
    const dz = z1 - z0
    const b = ox * dx + oz * dz
    if (b >= 0) {
        // Moving away from the centre.
        return -1
    }
    const c = ox * ox + oz * oz - radius * radius
    if (c <= 0) {
        return 0
    }
    const a = dx * dx + dz * dz
    const disc = b * b - a * c
    if (disc < 0) {
        return -1
    }
    const f = (-b - Math.sqrt(disc)) / a
    return f <= 1 ? f : -1
}

/** Index of the grid cell of a point, or -1 outside the grid. */
function cellOf(set: TreeObstacles, x: number, z: number): number {
    const c = Math.floor((x - set.minX) / CELL)
    const r = Math.floor((z - set.minZ) / CELL)
    if (c < 0 || r < 0 || c >= set.cols || r >= set.rows) {
        return -1
    }
    return r * set.cols + c
}

/** Bounce the horizontal velocity in T off a trunk with the given normal. */
function bounceOffTrunk(nx: number, nz: number): number {
    const vx = T[T_VEL]
    const vz = T[T_VEL + 2]
    const vn = vx * nx + vz * nz
    const vh = Math.sqrt(vx * vx + vz * vz)
    const square = vh > 1e-9 ? Math.min(1, -vn / vh) : 1
    const side = 1 - TRUNK_SIDE_LOSS * square
    T[T_VEL] = (vx - vn * nx) * side - TRUNK_RESTITUTION * vn * nx
    T[T_VEL + 2] = (vz - vn * nz) * side - TRUNK_RESTITUTION * vn * nz
    return square
}

/**
 * One flight step among the trees. In: T_PREV, T_POS, T_VEL. Returns 0 if
 * nothing happened, 1 if the canopy slowed the ball (T_VEL and T_SPIN
 * changed) and 2 for a trunk hit (also T_POS and T_FRACTION).
 */
export function treeAirStep(set: TreeObstacles): number {
    const x = T[T_POS]
    const y = T[T_POS + 1] + BALL_RADIUS
    const z = T[T_POS + 2]
    const cell = y <= set.top + MARGIN ? cellOf(set, x, z) : -1
    if (cell < 0 || set.cellStart[cell] === set.cellStart[cell + 1]) {
        ST[0] = 0
        return 0
    }
    const data = set.data
    const x0 = T[T_PREV]
    const y0 = T[T_PREV + 1] + BALL_RADIUS
    const z0 = T[T_PREV + 2]

    let hitAt = 2
    let hitTree = -1
    let density = 0
    let bestWeight = 0
    let bestTree = -1
    const end = set.cellStart[cell + 1]
    for (let k = set.cellStart[cell]; k < end; k++) {
        const i = set.items[k]
        const o = i * STRIDE
        const tx = data[o + X]
        const tz = data[o + Z]

        // Trunk: a circle seen from above, at the height of the ball.
        const base = data[o + BASE]
        const trunkTop = data[o + TRUNK_TOP]
        if (y0 < trunkTop + 1 && y0 > base - 1) {
            const up = Math.min(1, Math.max(0, (y0 - base) / (trunkTop - base)))
            const radius =
                data[o + TRUNK_R0] +
                (data[o + TRUNK_R1] - data[o + TRUNK_R0]) * up +
                BALL_RADIUS
            const f = segmentCircle(x0, z0, x, z, tx, tz, radius)
            if (f >= 0 && f < hitAt) {
                const yHit = y0 + f * (y - y0)
                if (yHit <= trunkTop + BALL_RADIUS && yHit >= base) {
                    hitAt = f
                    hitTree = i
                }
            }
        }

        // Canopy: (1 - q^2) at the end point of the step.
        const low = data[o + CANOPY_LOW]
        const high = data[o + CANOPY_HIGH]
        if (y > low && y < high) {
            const dx = x - tx
            const dz = z - tz
            let radius = data[o + CANOPY_R]
            let q2: number
            if (data[o + CONE] === 1) {
                radius *= 1 - ((1 - CONE_TOP) * (y - low)) / (high - low)
                q2 = (dx * dx + dz * dz) / (radius * radius)
            } else {
                const half = 0.5 * (high - low)
                const dy = (y - (low + half)) / half
                q2 = (dx * dx + dz * dz) / (radius * radius) + dy * dy
            }
            if (q2 < 1) {
                const weight = 1 - q2
                density += weight * data[o + DENSITY]
                if (weight > bestWeight) {
                    bestWeight = weight
                    bestTree = i
                }
            }
        }
    }

    const vx = T[T_VEL]
    const vy = T[T_VEL + 1]
    const vz = T[T_VEL + 2]
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz)
    T[T_EVENT] = 0
    T[T_SPEED_IN] = speed

    if (hitTree >= 0) {
        const o = hitTree * STRIDE
        const hx = x0 + hitAt * (x - x0)
        const hz = z0 + hitAt * (z - z0)
        let nx = hx - data[o + X]
        let nz = hz - data[o + Z]
        const len = Math.sqrt(nx * nx + nz * nz)
        if (len > 1e-9) {
            nx /= len
            nz /= len
        } else {
            // The ball is on the axis of the trunk: send it straight back.
            const vh = Math.sqrt(vx * vx + vz * vz)
            nx = vh > 1e-9 ? -vx / vh : 1
            nz = vh > 1e-9 ? -vz / vh : 0
        }
        const square = bounceOffTrunk(nx, nz)
        T[T_VEL + 1] = vy * (1 - TRUNK_VERTICAL_LOSS * square)
        T[T_SPIN] = 1 - TRUNK_SPIN_LOSS * square
        // A little outside the trunk, so the next step starts clear of it.
        T[T_POS] = hx + nx * 1e-4
        T[T_POS + 1] = T[T_PREV + 1] + hitAt * (T[T_POS + 1] - T[T_PREV + 1])
        T[T_POS + 2] = hz + nz * 1e-4
        T[T_FRACTION] = hitAt
        T[T_EVENT] = EVENT_TRUNK
        T[T_TREE] = hitTree
        ST[0] = 0
        return 2
    }

    // Mean density over the step (start and end), then the exact solution
    // of dv/dt = -c v^2 for one step: v' = v / (1 + c v dt).
    const mean = 0.5 * (ST[0] + density)
    ST[0] = density
    if (mean <= 0) {
        return 0
    }
    const keep = 1 / (1 + mean * speed * DT)
    let nvx = vx * keep
    let nvy = vy * keep
    let nvz = vz * keep
    T[T_SPIN] = keep

    if (bestTree >= 0) {
        let known = false
        for (let k = 0; k < SI[2]; k++) {
            if (reported[k] === bestTree) {
                known = true
                break
            }
        }
        if (!known) {
            if (SI[2] < reported.length) {
                reported[SI[2]++] = bestTree
            }
            T[T_EVENT] = EVENT_CANOPY
            T[T_TREE] = bestTree
            SI[1] = mix(
                mix(bestTree, Math.round(x * 16)),
                mix(Math.round(y * 16), Math.round(z * 16))
            )
            SI[0] = 0
            ST[2] = ST[1]
        }
        ST[1] += speed * DT
        if (ST[1] >= ST[2]) {
            ST[2] += KICK_SPACING
            SI[0]++
            const h = mix(SI[1], SI[0])
            const side = KICK_SIDE * bestWeight * signedUnit(h)
            const up = KICK_UP * bestWeight * signedUnit(mix(h, 0x51ed270b))
            const now = speed * keep
            const vh = Math.sqrt(nvx * nvx + nvz * nvz)
            if (vh > 1e-9) {
                // Sideways: along (-vz, 0, vx), which is level.
                const sx = (-nvz / vh) * side * now
                const sz = (nvx / vh) * side * now
                nvx += sx
                nvz += sz
            }
            nvy += up * now
            const len = Math.sqrt(nvx * nvx + nvy * nvy + nvz * nvz)
            if (len > 1e-9) {
                const k = now / len
                nvx *= k
                nvy *= k
                nvz *= k
            }
        }
    }
    T[T_VEL] = nvx
    T[T_VEL + 1] = nvy
    T[T_VEL + 2] = nvz
    return 1
}

/**
 * One roll step among the trees: a rolling ball only meets trunks. In:
 * T_PREV, T_POS, T_VEL (x and z are used). Returns 2 for a trunk hit, which
 * changes T_POS and T_VEL, else 0.
 */
export function treeRollStep(set: TreeObstacles): number {
    const x = T[T_POS]
    const z = T[T_POS + 2]
    const cell = cellOf(set, x, z)
    if (cell < 0 || set.cellStart[cell] === set.cellStart[cell + 1]) {
        return 0
    }
    const data = set.data
    const x0 = T[T_PREV]
    const z0 = T[T_PREV + 2]
    let hitAt = 2
    let hitTree = -1
    const end = set.cellStart[cell + 1]
    for (let k = set.cellStart[cell]; k < end; k++) {
        const i = set.items[k]
        const o = i * STRIDE
        const radius = data[o + TRUNK_R0] + BALL_RADIUS
        const f = segmentCircle(x0, z0, x, z, data[o + X], data[o + Z], radius)
        if (f >= 0 && f < hitAt) {
            hitAt = f
            hitTree = i
        }
    }
    if (hitTree < 0) {
        return 0
    }
    const o = hitTree * STRIDE
    const hx = x0 + hitAt * (x - x0)
    const hz = z0 + hitAt * (z - z0)
    let nx = hx - data[o + X]
    let nz = hz - data[o + Z]
    const len = Math.sqrt(nx * nx + nz * nz)
    const vx = T[T_VEL]
    const vz = T[T_VEL + 2]
    const vh = Math.sqrt(vx * vx + vz * vz)
    if (len > 1e-9) {
        nx /= len
        nz /= len
    } else {
        nx = vh > 1e-9 ? -vx / vh : 1
        nz = vh > 1e-9 ? -vz / vh : 0
    }
    T[T_SPEED_IN] = vh
    bounceOffTrunk(nx, nz)
    T[T_POS] = hx + nx * 1e-4
    T[T_POS + 2] = hz + nz * 1e-4
    T[T_FRACTION] = hitAt
    T[T_EVENT] = EVENT_TRUNK
    T[T_TREE] = hitTree
    return 2
}
