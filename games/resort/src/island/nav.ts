// The walking network of the island people, and the test for a straight
// walk between two points.
import type { Vec2, Vec3 } from '../shared/hole'
import type {
    IslandSurfaceId,
    LifeSpot,
    LifeSpotKind,
    NavGraph,
} from '../shared/island'
import type { IslandGround } from './ground'
import { MAP } from './layout'
import { resample } from './math'

/** A thing that a person walks around: a circle on the ground. */
export interface Obstacle {
    x: number
    z: number
    r: number
}

/** Distance between the nodes along a path, in m. */
const NODE_STEP = 14
/** Two nodes this near are one node. */
const MERGE = 3.5
/** Nodes of different lines this near get an edge, if the way is free. */
const JOIN = 13
/** Parts of the network that do not touch get an edge up to this length. */
const STITCH = 70
/** A person keeps this far from an obstacle. */
const CLEARANCE = 0.45
/** Largest climb in one step of a walk: this, and 0.6 m for each metre.
 *  The walker of the game climbs a little more (see game/walk.ts). */
const MAX_STEP = 0.4
/** A life spot is at most this far from its node. */
export const SPOT_REACH = 45

const CELL = 16
const COLS = Math.ceil((MAP.maxX - MAP.minX) / CELL)
const ROWS = Math.ceil((MAP.maxZ - MAP.minZ) / CELL)

function cellOf(x: number, z: number): number {
    let c = Math.floor((x - MAP.minX) / CELL)
    let r = Math.floor((z - MAP.minZ) / CELL)
    c = c < 0 ? 0 : c >= COLS ? COLS - 1 : c
    r = r < 0 ? 0 : r >= ROWS ? ROWS - 1 : r
    return r * COLS + c
}

const NO_WALK: Partial<Record<IslandSurfaceId, true>> = {
    green: true,
    tee: true,
    bunker: true,
    water: true,
    sea: true,
}

export interface NavBuilder {
    nav: NavGraph
    /** True if a person can walk in a straight line from a to b. A strict
     *  walk stays dry, goes round obstacles and stays off greens, tees
     *  and bunkers. */
    walkable(
        ax: number,
        az: number,
        bx: number,
        bz: number,
        strict: boolean
    ): boolean
    /** Make a life spot at a point, with the nearest node that a person
     *  can walk from. null if there is no such node. */
    spot(
        kind: LifeSpotKind,
        x: number,
        z: number,
        heading: number
    ): LifeSpot | null
}

export function buildNav(input: {
    ground: IslandGround
    /** Lines that people walk along: paths, streets, decks, promenades. */
    lines: readonly (readonly Vec2[])[]
    obstacles: readonly Obstacle[]
    start: Vec2
}): NavBuilder {
    const { ground } = input

    // Obstacles by cell. An obstacle is in each cell that it can reach.
    const blocks: (number[] | undefined)[] = new Array<number[] | undefined>(
        COLS * ROWS
    )
    const obs = input.obstacles
    for (let i = 0; i < obs.length; i++) {
        const o = obs[i]
        const reach = o.r + CLEARANCE
        const c0 = Math.max(0, Math.floor((o.x - reach - MAP.minX) / CELL))
        const c1 = Math.min(
            COLS - 1,
            Math.floor((o.x + reach - MAP.minX) / CELL)
        )
        const r0 = Math.max(0, Math.floor((o.z - reach - MAP.minZ) / CELL))
        const r1 = Math.min(
            ROWS - 1,
            Math.floor((o.z + reach - MAP.minZ) / CELL)
        )
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const k = r * COLS + c
                const list = blocks[k]
                if (list) {
                    list.push(i)
                } else {
                    blocks[k] = [i]
                }
            }
        }
    }
    const blocked = (x: number, z: number): boolean => {
        const list = blocks[cellOf(x, z)]
        if (list) {
            for (let k = 0; k < list.length; k++) {
                const o = obs[list[k]]
                const dx = x - o.x
                const dz = z - o.z
                const reach = o.r + CLEARANCE
                if (dx * dx + dz * dz < reach * reach) {
                    return true
                }
            }
        }
        return false
    }
    const standable = (x: number, z: number, y: number): boolean => {
        if (y > ground.height(x, z) + 0.08) {
            // On a deck.
            return true
        }
        return NO_WALK[ground.surface(x, z)] !== true
    }

    const walkable: NavBuilder['walkable'] = (ax, az, bx, bz, strict) => {
        const dx = bx - ax
        const dz = bz - az
        const len = Math.sqrt(dx * dx + dz * dz)
        // A strict walk has a test to both sides; a loose walk has more
        // steps.
        const n = Math.max(1, Math.ceil(strict ? len : len * 2))
        const step = len / n
        // Half a metre to each side.
        const px = len > 0 ? (-dz / len) * 0.5 : 0
        const pz = len > 0 ? (dx / len) * 0.5 : 0
        let prev = ground.walkHeight(ax, az)
        if (prev === null) {
            return false
        }
        for (let k = 1; k <= n; k++) {
            const x = ax + (dx * k) / n
            const z = az + (dz * k) / n
            const y = ground.walkHeight(x, z)
            if (y === null) {
                return false
            }
            const rise = y > prev ? y - prev : prev - y
            if (rise > MAX_STEP + 0.6 * step) {
                return false
            }
            prev = y
            if (strict) {
                if (
                    !standable(x, z, y) ||
                    blocked(x, z) ||
                    ground.walkHeight(x + px, z + pz) === null ||
                    ground.walkHeight(x - px, z - pz) === null
                ) {
                    return false
                }
            }
        }
        return true
    }

    // ---- Nodes ---------------------------------------------------------------
    const xs: number[] = []
    const zs: number[] = []
    const ys: number[] = []
    const cells: (number[] | undefined)[] = new Array<number[] | undefined>(
        COLS * ROWS
    )
    const near = (
        x: number,
        z: number,
        range: number,
        visit: (i: number, d2: number) => void
    ): void => {
        const c0 = Math.max(0, Math.floor((x - range - MAP.minX) / CELL))
        const c1 = Math.min(COLS - 1, Math.floor((x + range - MAP.minX) / CELL))
        const r0 = Math.max(0, Math.floor((z - range - MAP.minZ) / CELL))
        const r1 = Math.min(ROWS - 1, Math.floor((z + range - MAP.minZ) / CELL))
        const range2 = range * range
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                const list = cells[r * COLS + c]
                if (!list) {
                    continue
                }
                for (let k = 0; k < list.length; k++) {
                    const i = list[k]
                    const dx = xs[i] - x
                    const dz = zs[i] - z
                    const d2 = dx * dx + dz * dz
                    if (d2 <= range2) {
                        visit(i, d2)
                    }
                }
            }
        }
    }
    const addNode = (x: number, z: number): number => {
        const y = ground.walkHeight(x, z)
        if (y === null || !standable(x, z, y) || blocked(x, z)) {
            return -1
        }
        let best = -1
        let bestD = Infinity
        near(x, z, MERGE, (i, d2) => {
            if (d2 < bestD) {
                bestD = d2
                best = i
            }
        })
        if (best >= 0) {
            return best
        }
        const i = xs.length
        xs.push(x)
        zs.push(z)
        ys.push(y)
        const k = cellOf(x, z)
        const list = cells[k]
        if (list) {
            list.push(i)
        } else {
            cells[k] = [i]
        }
        return i
    }

    // ---- Edges ---------------------------------------------------------------
    const links: number[][] = []
    const linked = (a: number, b: number): boolean =>
        links[a] !== undefined && links[a].includes(b)
    const link = (a: number, b: number): void => {
        ;(links[a] ??= []).push(b)
        ;(links[b] ??= []).push(a)
    }
    const tryLink = (a: number, b: number): boolean => {
        if (a === b || linked(a, b)) {
            return false
        }
        if (!walkable(xs[a], zs[a], xs[b], zs[b], true)) {
            return false
        }
        link(a, b)
        return true
    }
    for (const line of input.lines) {
        if (line.length < 2) {
            continue
        }
        const pts = resample(line, NODE_STEP)
        let prev = -1
        for (const p of pts) {
            const i = addNode(p.x, p.z)
            if (i >= 0 && prev >= 0) {
                tryLink(prev, i)
            }
            prev = i
        }
    }
    // Lines that meet or cross: an edge between near nodes that have no
    // short way to each other yet.
    const count = xs.length
    for (let a = 0; a < count; a++) {
        const found: number[] = []
        near(xs[a], zs[a], JOIN, (b) => {
            if (b > a) {
                found.push(b)
            }
        })
        found.sort((p, q) => p - q)
        for (const b of found) {
            if (linked(a, b)) {
                continue
            }
            let shared = false
            const la = links[a] ?? []
            for (const m of la) {
                if (linked(m, b)) {
                    shared = true
                    break
                }
            }
            if (!shared) {
                tryLink(a, b)
            }
        }
    }
    // Join the parts of the network: the shortest free edges first.
    const parent = new Int32Array(count)
    for (let i = 0; i < count; i++) {
        parent[i] = i
    }
    const find = (i: number): number => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]]
            i = parent[i]
        }
        return i
    }
    for (let a = 0; a < count; a++) {
        for (const b of links[a] ?? []) {
            parent[find(a)] = find(b)
        }
    }
    const pairs: [number, number, number][] = []
    for (let a = 0; a < count; a++) {
        near(xs[a], zs[a], STITCH, (b, d2) => {
            if (b > a && find(a) !== find(b)) {
                pairs.push([d2, a, b])
            }
        })
    }
    pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2])
    for (const [, a, b] of pairs) {
        if (find(a) !== find(b) && tryLink(a, b)) {
            parent[find(a)] = find(b)
        }
    }

    // Keep the part that holds the start.
    let first = 0
    let firstD = Infinity
    for (let i = 0; i < count; i++) {
        const dx = xs[i] - input.start.x
        const dz = zs[i] - input.start.z
        const d2 = dx * dx + dz * dz
        if (d2 < firstD) {
            firstD = d2
            first = i
        }
    }
    const root = count > 0 ? find(first) : -1
    const remap = new Int32Array(count).fill(-1)
    const nodes: Vec3[] = []
    for (let i = 0; i < count; i++) {
        if (find(i) === root && links[i] !== undefined) {
            remap[i] = nodes.length
            nodes.push({ x: xs[i], y: ys[i], z: zs[i] })
        }
    }
    const edges: [number, number][] = []
    for (let a = 0; a < count; a++) {
        if (remap[a] < 0) {
            continue
        }
        for (const b of links[a] ?? []) {
            if (b > a && remap[b] >= 0) {
                edges.push([remap[a], remap[b]])
            }
        }
    }

    const spot: NavBuilder['spot'] = (kind, x, z, heading) => {
        const y = ground.walkHeight(x, z)
        if (y === null) {
            return null
        }
        const found: [number, number][] = []
        near(x, z, SPOT_REACH, (i, d2) => {
            if (remap[i] >= 0) {
                found.push([d2, i])
            }
        })
        found.sort((p, q) => p[0] - q[0] || p[1] - q[1])
        for (let k = 0; k < found.length && k < 8; k++) {
            const i = found[k][1]
            if (walkable(xs[i], zs[i], x, z, false)) {
                return { kind, position: { x, y, z }, heading, node: remap[i] }
            }
        }
        return null
    }

    return { nav: { nodes, edges }, walkable, spot }
}
