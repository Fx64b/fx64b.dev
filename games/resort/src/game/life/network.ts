// The walking network and the life spots, prepared for the simulation.
//
// The data comes from the island (IslandData.nav and lifeSpots). An island
// without them (a test island, or an island that is not ready) gets a
// network from its paths and decks, and spots from its props and
// buildings. Each edge and each spot is checked against the walk heights:
// a person never gets a route through a wall or deep water.
import type { IslandGround } from '../../island'
import type { IslandData, LifeSpotKind, Prop } from '../../shared/island'
import { FURNITURE, type FurnitureId } from './types'

type WalkGround = Pick<IslandGround, 'walkHeight'>

/** A place where people stop, with room for `capacity` people. */
export interface Spot {
    kind: LifeSpotKind
    x: number
    y: number
    z: number
    heading: number
    /** Network node from which the people walk to the spot. */
    node: number
    capacity: number
    used: number
    /** Height of the seat or the towel above the ground, in m. */
    seat: number
    furniture: FurnitureId
}

export interface LifeNet {
    readonly nodeCount: number
    readonly nx: Float64Array
    readonly ny: Float64Array
    readonly nz: Float64Array
    /** Edges of node i: adjTo[adjStart[i] .. adjStart[i + 1]). */
    readonly adjStart: Int32Array
    readonly adjTo: Int32Array
    readonly adjLen: Float32Array
    /** Number of the connected part of each node. */
    readonly part: Int32Array
    readonly spots: Spot[]
    /** True when the network came from IslandData.nav. */
    readonly fromIsland: boolean
    /** Edges that failed the walk test and were removed. */
    readonly droppedEdges: number
    /** The nearest node within `maxDistance`, or -1. */
    nearestNode(x: number, z: number, maxDistance?: number): number
    /** The shortest route from node a to node b, as node numbers in
     *  `out` (a first). Returns the length in m, or -1 without a route. */
    route(a: number, b: number, out: number[]): number
    /** The length of the shortest way from node a to each node, in m,
     *  into `out` (Infinity for nodes without a way). */
    distances(a: number, out: Float32Array): void
    /** True when a person can walk the straight line. */
    walkable(ax: number, az: number, bx: number, bz: number): boolean
}

/** Largest change of height along one metre of a walk, in m. */
const MAX_RISE = 1.1
/** Step of the walk test along a line, in m. */
const TEST_STEP = 1
/** Distance between the nodes of a derived network, in m. */
const NODE_SPACING = 11
/** Derived nodes nearer than this become one node, in m. */
const MERGE_DISTANCE = 2.5
/** Derived chains are joined across a gap of up to this, in m. */
const JOIN_DISTANCE = 13
const GRID = 24

/** True when a person can walk the straight line from a to b. */
export function lineWalkable(
    ground: WalkGround,
    ax: number,
    az: number,
    bx: number,
    bz: number
): boolean {
    const len = Math.hypot(bx - ax, bz - az)
    const steps = Math.max(1, Math.ceil(len / TEST_STEP))
    let last = ground.walkHeight(ax, az)
    if (last === null) {
        return false
    }
    const stepLen = len / steps
    for (let i = 1; i <= steps; i++) {
        const f = i / steps
        const h = ground.walkHeight(ax + (bx - ax) * f, az + (bz - az) * f)
        if (h === null || Math.abs(h - last) > 0.5 + MAX_RISE * stepLen) {
            return false
        }
        last = h
    }
    return true
}

interface RawNet {
    x: number[]
    z: number[]
    edges: [number, number][]
}

/** A network from the paths and the decks of the island. */
function deriveNet(island: IslandData, ground: WalkGround): RawNet {
    const x: number[] = []
    const z: number[] = []
    const chain: number[] = []
    const edges: [number, number][] = []
    const cells = new Map<number, number[]>()
    const key = (px: number, pz: number) =>
        Math.floor(px / MERGE_DISTANCE) * 100003 +
        Math.floor(pz / MERGE_DISTANCE)
    const find = (px: number, pz: number): number => {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const list = cells.get(
                    key(px + dx * MERGE_DISTANCE, pz + dz * MERGE_DISTANCE)
                )
                if (!list) {
                    continue
                }
                for (const i of list) {
                    if (Math.hypot(x[i] - px, z[i] - pz) < MERGE_DISTANCE) {
                        return i
                    }
                }
            }
        }
        return -1
    }
    const add = (px: number, pz: number, c: number): number => {
        const old = find(px, pz)
        if (old >= 0) {
            return old
        }
        const i = x.length
        x.push(px)
        z.push(pz)
        chain.push(c)
        const k = key(px, pz)
        const list = cells.get(k)
        if (list) {
            list.push(i)
        } else {
            cells.set(k, [i])
        }
        return i
    }
    const lines: { x: number; z: number }[][] = [
        ...island.paths.map((p) => p.points),
        ...island.decks.map((d) => d.points),
    ]
    lines.forEach((points, c) => {
        let prev = -1
        const put = (px: number, pz: number): void => {
            if (ground.walkHeight(px, pz) === null) {
                return
            }
            const n = add(px, pz, c)
            if (prev >= 0 && prev !== n) {
                edges.push([prev, n])
            }
            prev = n
        }
        // A node each NODE_SPACING along the line, and one at its end.
        let since = NODE_SPACING
        for (let i = 0; i < points.length; i++) {
            const p = points[i]
            if (i === 0) {
                put(p.x, p.z)
                since = 0
                continue
            }
            const q = points[i - 1]
            const len = Math.hypot(p.x - q.x, p.z - q.z)
            let at = NODE_SPACING - since
            while (at < len) {
                const f = at / len
                put(q.x + (p.x - q.x) * f, q.z + (p.z - q.z) * f)
                at += NODE_SPACING
            }
            since = len - (at - NODE_SPACING)
            if (i === points.length - 1 && since > MERGE_DISTANCE) {
                put(p.x, p.z)
            }
        }
    })
    // Join the chains: each node gets an edge to the nearest node of each
    // other chain in reach.
    const n = x.length
    for (let i = 0; i < n; i++) {
        const best = new Map<number, [number, number]>()
        for (let j = 0; j < n; j++) {
            if (chain[j] === chain[i]) {
                continue
            }
            const d = Math.hypot(x[j] - x[i], z[j] - z[i])
            if (d > JOIN_DISTANCE) {
                continue
            }
            const b = best.get(chain[j])
            if (!b || d < b[1]) {
                best.set(chain[j], [j, d])
            }
        }
        for (const [j] of best.values()) {
            edges.push([i, j])
        }
    }
    return { x, z, edges }
}

function fromIslandNav(island: IslandData): RawNet {
    return {
        x: island.nav.nodes.map((p) => p.x),
        z: island.nav.nodes.map((p) => p.z),
        edges: island.nav.edges.map(([a, b]) => [a, b]),
    }
}

/** Seat heights of the island furniture, in m. */
const BENCH_SEAT = 0.46
const LOUNGER_SEAT = 0.42
/** Where the hips are on a lounger, along its local z, in m. */
const LOUNGER_HIPS = 0.28
const CHAIR_SEAT = 0.45

const DEFAULTS: Record<
    LifeSpotKind,
    { capacity: number; seat: number; furniture: FurnitureId }
> = {
    bench: { capacity: 1, seat: BENCH_SEAT, furniture: FURNITURE.none },
    cafe: { capacity: 1, seat: CHAIR_SEAT, furniture: FURNITURE.none },
    beach: { capacity: 1, seat: 0.03, furniture: FURNITURE.towel },
    swim: { capacity: 1, seat: 0, furniture: FURNITURE.none },
    fishing: { capacity: 1, seat: 0, furniture: FURNITURE.none },
    market: { capacity: 1, seat: 0, furniture: FURNITURE.none },
    shop: { capacity: 1, seat: 0, furniture: FURNITURE.none },
    viewpoint: { capacity: 1, seat: 0, furniture: FURNITURE.none },
    chat: { capacity: 3, seat: 0, furniture: FURNITURE.none },
}

interface RawSpot {
    kind: LifeSpotKind
    x: number
    z: number
    heading: number
    node?: number
    seat?: number
    furniture?: FurnitureId
}

/** The heading of local +z of a prop or building with this rotation. */
function frontHeading(rotation: number): number {
    return Math.PI / 2 - rotation
}

/** Spots from the props, buildings, decks and landmarks of the island. */
function deriveSpots(island: IslandData, ground: WalkGround): RawSpot[] {
    const out: RawSpot[] = []
    const local = (
        o: { x: number; z: number; rotation: number },
        lx: number,
        lz: number
    ): [number, number] => {
        const c = Math.cos(o.rotation)
        const s = Math.sin(o.rotation)
        return [o.x + lx * c + lz * s, o.z - lx * s + lz * c]
    }
    for (const p of island.props) {
        if (p.kind === 'bench') {
            for (const lx of [-0.4, 0.4]) {
                const [x, z] = local(p, lx * p.scale, 0.05)
                out.push({
                    kind: 'bench',
                    x,
                    z,
                    heading: frontHeading(p.rotation),
                })
            }
        } else if (p.kind === 'lounger') {
            const [x, z] = local(p, 0, LOUNGER_HIPS * p.scale)
            out.push({
                kind: 'beach',
                x,
                z,
                // The back rest is at local +z: the feet point to -z.
                heading: frontHeading(p.rotation) + Math.PI,
                seat: LOUNGER_SEAT * p.scale,
                furniture: FURNITURE.none,
            })
        } else if (p.kind === 'stall') {
            const [x, z] = local(p, 0, 1.75)
            out.push({
                kind: 'market',
                x,
                z,
                heading: frontHeading(p.rotation) + Math.PI,
            })
        } else if (p.kind === 'umbrella') {
            // A towel in the shade.
            const a = p.variant * Math.PI * 2
            out.push({
                kind: 'beach',
                x: p.x + Math.cos(a) * 1.1,
                z: p.z + Math.sin(a) * 1.1,
                heading: a + 1.2,
            })
        } else if (p.kind === 'fountain' || p.kind === 'statue') {
            for (let k = 0; k < 2; k++) {
                const a = p.variant * 6 + k * 2.6
                out.push({
                    kind: 'chat',
                    x: p.x + Math.cos(a) * 5.5,
                    z: p.z + Math.sin(a) * 5.5,
                    heading: a + Math.PI,
                })
            }
        }
    }
    for (const b of island.buildings) {
        const front = b.depth / 2
        if (b.kind === 'cafe') {
            for (let k = 0; k < 4; k++) {
                const lx = (k - 1.5) * Math.min(2.2, b.width / 4)
                const [x, z] = local(b, lx, front + 2.2 + (k % 2) * 1.6)
                out.push({
                    kind: 'cafe',
                    x,
                    z,
                    heading: frontHeading(b.rotation) + (k % 2 ? Math.PI : 0),
                    furniture: FURNITURE.stool,
                })
            }
        } else if (b.kind === 'shop') {
            const [x, z] = local(b, b.width * 0.2, front + 1.3)
            out.push({
                kind: 'shop',
                x,
                z,
                heading: frontHeading(b.rotation) + Math.PI,
            })
        } else if (b.kind === 'clubhouse' || b.kind === 'hotel') {
            const [x, z] = local(b, -b.width * 0.2, front + 5)
            out.push({
                kind: 'chat',
                x,
                z,
                heading: frontHeading(b.rotation),
            })
        }
    }
    for (const d of island.decks) {
        if (d.kind !== 'pier' || d.points.length < 2) {
            continue
        }
        // Fishing from both sides near the outer end of a pier.
        const a = d.points[d.points.length - 2]
        const e = d.points[d.points.length - 1]
        const len = Math.hypot(e.x - a.x, e.z - a.z) || 1
        const ux = (e.x - a.x) / len
        const uz = (e.z - a.z) / len
        const side = d.width / 2 - 0.55
        for (const [back, s] of [
            [2, 1],
            [5, -1],
            [9, 1],
        ]) {
            out.push({
                kind: 'fishing',
                x: e.x - ux * back - uz * side * s,
                z: e.z - uz * back + ux * side * s,
                heading: Math.atan2(ux * s, -uz * s),
            })
        }
    }
    for (const l of island.landmarks) {
        if (l.id.startsWith('tee-')) {
            continue
        }
        const away = Math.atan2(l.position.z, l.position.x)
        if (l.id.includes('beach')) {
            // People stand in the shallow water in front of the beach.
            let found = false
            for (let k = 0; k < 16 && !found; k++) {
                const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35
                for (let r = 4; r < 90; r += 2) {
                    const x = l.position.x + Math.cos(a) * r
                    const z = l.position.z + Math.sin(a) * r
                    const h = ground.walkHeight(x, z)
                    if (h === null) {
                        break
                    }
                    if (h < -0.28 && h > -0.5) {
                        out.push({ kind: 'swim', x, z, heading: a + 2 })
                        out.push({
                            kind: 'swim',
                            x: x + 2.5 * Math.sin(a),
                            z: z - 2.5 * Math.cos(a),
                            heading: a - 1.5,
                        })
                        found = true
                        break
                    }
                }
            }
        } else {
            out.push({
                kind: l.id === 'plaza' ? 'chat' : 'viewpoint',
                x: l.position.x + Math.cos(away) * 3,
                z: l.position.z + Math.sin(away) * 3,
                heading: away,
            })
        }
    }
    return out
}

/** The nearest prop of a kind within `reach`, or null. */
function nearProp(
    island: IslandData,
    kind: string,
    x: number,
    z: number,
    reach: number
): Prop | null {
    let best: Prop | null = null
    let bestD = reach
    for (const p of island.props) {
        if (p.kind !== kind) {
            continue
        }
        const d = Math.hypot(p.x - x, p.z - z)
        if (d < bestD) {
            bestD = d
            best = p
        }
    }
    return best
}

export function createLifeNet(island: IslandData, ground: WalkGround): LifeNet {
    const fromIsland = island.nav.nodes.length > 1
    const raw = fromIsland ? fromIslandNav(island) : deriveNet(island, ground)
    const count = raw.x.length
    const nx = Float64Array.from(raw.x)
    const nz = Float64Array.from(raw.z)
    const ny = new Float64Array(count)
    const alive = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
        const h = ground.walkHeight(nx[i], nz[i])
        alive[i] = h === null ? 0 : 1
        ny[i] = h ?? 0
    }

    // Keep the edges that a person can walk; no doubles.
    let dropped = 0
    const seen = new Set<number>()
    const good: [number, number, number][] = []
    for (const [a, b] of raw.edges) {
        if (a === b || a < 0 || b < 0 || a >= count || b >= count) {
            continue
        }
        const k = a < b ? a * count + b : b * count + a
        if (seen.has(k)) {
            continue
        }
        seen.add(k)
        if (
            !alive[a] ||
            !alive[b] ||
            !lineWalkable(ground, nx[a], nz[a], nx[b], nz[b])
        ) {
            dropped++
            continue
        }
        good.push([a, b, Math.hypot(nx[b] - nx[a], nz[b] - nz[a])])
    }
    const adjStart = new Int32Array(count + 1)
    for (const [a, b] of good) {
        adjStart[a + 1]++
        adjStart[b + 1]++
    }
    for (let i = 0; i < count; i++) {
        adjStart[i + 1] += adjStart[i]
    }
    const adjTo = new Int32Array(good.length * 2)
    const adjLen = new Float32Array(good.length * 2)
    const fill = adjStart.slice(0, count)
    for (const [a, b, len] of good) {
        adjTo[fill[a]] = b
        adjLen[fill[a]++] = len
        adjTo[fill[b]] = a
        adjLen[fill[b]++] = len
    }

    // Connected parts.
    const part = new Int32Array(count).fill(-1)
    let parts = 0
    const stack: number[] = []
    for (let i = 0; i < count; i++) {
        if (part[i] >= 0 || !alive[i]) {
            continue
        }
        part[i] = parts
        stack.push(i)
        while (stack.length > 0) {
            const n = stack.pop() as number
            for (let e = adjStart[n]; e < adjStart[n + 1]; e++) {
                const m = adjTo[e]
                if (part[m] < 0) {
                    part[m] = parts
                    stack.push(m)
                }
            }
        }
        parts++
    }

    // A grid of the nodes, for nearestNode.
    const grid = new Map<number, number[]>()
    const cellKey = (cx: number, cz: number) => cx * 100003 + cz
    for (let i = 0; i < count; i++) {
        if (!alive[i] || adjStart[i + 1] === adjStart[i]) {
            continue
        }
        const k = cellKey(Math.floor(nx[i] / GRID), Math.floor(nz[i] / GRID))
        const list = grid.get(k)
        if (list) {
            list.push(i)
        } else {
            grid.set(k, [i])
        }
    }
    const nearestNode = (x: number, z: number, maxDistance = 60): number => {
        const cx = Math.floor(x / GRID)
        const cz = Math.floor(z / GRID)
        const reach = Math.ceil(maxDistance / GRID)
        let best = -1
        let bestD = maxDistance
        for (let r = 0; r <= reach; r++) {
            if (best >= 0 && (r - 1) * GRID > bestD) {
                break
            }
            for (let dx = -r; dx <= r; dx++) {
                for (let dz = -r; dz <= r; dz++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) {
                        continue
                    }
                    const list = grid.get(cellKey(cx + dx, cz + dz))
                    if (!list) {
                        continue
                    }
                    for (let k = 0; k < list.length; k++) {
                        const i = list[k]
                        const d = Math.hypot(nx[i] - x, nz[i] - z)
                        if (d < bestD) {
                            bestD = d
                            best = i
                        }
                    }
                }
            }
        }
        return best
    }

    // A* with a binary heap. The work arrays are reused.
    const gCost = new Float32Array(count)
    const came = new Int32Array(count)
    const mark = new Int32Array(count)
    let stamp = 0
    const heapNode: number[] = []
    const heapCost: number[] = []
    const push = (node: number, cost: number): void => {
        let i = heapNode.length
        heapNode.push(node)
        heapCost.push(cost)
        while (i > 0) {
            const p = (i - 1) >> 1
            if (heapCost[p] <= cost) {
                break
            }
            heapNode[i] = heapNode[p]
            heapCost[i] = heapCost[p]
            i = p
        }
        heapNode[i] = node
        heapCost[i] = cost
    }
    const pop = (): number => {
        const top = heapNode[0]
        const node = heapNode.pop() as number
        const cost = heapCost.pop() as number
        const n = heapNode.length
        if (n > 0) {
            let i = 0
            for (;;) {
                let c = i * 2 + 1
                if (c >= n) {
                    break
                }
                if (c + 1 < n && heapCost[c + 1] < heapCost[c]) {
                    c++
                }
                if (heapCost[c] >= cost) {
                    break
                }
                heapNode[i] = heapNode[c]
                heapCost[i] = heapCost[c]
                i = c
            }
            heapNode[i] = node
            heapCost[i] = cost
        }
        return top
    }
    const route = (a: number, b: number, out: number[]): number => {
        out.length = 0
        if (a < 0 || b < 0 || part[a] < 0 || part[a] !== part[b]) {
            return -1
        }
        if (a === b) {
            out.push(a)
            return 0
        }
        stamp++
        heapNode.length = 0
        heapCost.length = 0
        // Search from b, so the `came` links run from a to b.
        gCost[b] = 0
        came[b] = -1
        mark[b] = stamp
        push(b, Math.hypot(nx[a] - nx[b], nz[a] - nz[b]))
        while (heapNode.length > 0) {
            const n = pop()
            if (n === a) {
                break
            }
            const g = gCost[n]
            for (let e = adjStart[n]; e < adjStart[n + 1]; e++) {
                const m = adjTo[e]
                const cost = g + adjLen[e]
                if (mark[m] === stamp && gCost[m] <= cost) {
                    continue
                }
                mark[m] = stamp
                gCost[m] = cost
                came[m] = n
                push(m, cost + Math.hypot(nx[a] - nx[m], nz[a] - nz[m]))
            }
        }
        if (mark[a] !== stamp) {
            return -1
        }
        for (let n = a; n >= 0; n = came[n]) {
            out.push(n)
        }
        return gCost[a]
    }

    const distances = (a: number, out: Float32Array): void => {
        out.fill(Infinity)
        if (a < 0 || a >= count) {
            return
        }
        heapNode.length = 0
        heapCost.length = 0
        out[a] = 0
        push(a, 0)
        while (heapNode.length > 0) {
            const g = heapCost[0]
            const n = pop()
            if (g > out[n]) {
                continue
            }
            for (let e = adjStart[n]; e < adjStart[n + 1]; e++) {
                const m = adjTo[e]
                const cost = g + adjLen[e]
                if (cost < out[m]) {
                    out[m] = cost
                    push(m, cost)
                }
            }
        }
    }

    // The spots. The island gives them; kinds that it does not have come
    // from the props and the buildings.
    const given: RawSpot[] = island.lifeSpots.map((s) => ({
        kind: s.kind,
        x: s.position.x,
        z: s.position.z,
        heading: s.heading,
        node: s.node,
    }))
    const has = new Set(given.map((s) => s.kind))
    const all = given.concat(
        deriveSpots(island, ground).filter((s) => !has.has(s.kind))
    )
    const spots: Spot[] = []
    for (const s of all) {
        const y = ground.walkHeight(s.x, s.z)
        if (y === null) {
            continue
        }
        // The node from which the last metres are a free walk.
        let node = -1
        const hint = s.node ?? -1
        if (
            fromIsland &&
            hint >= 0 &&
            hint < count &&
            part[hint] >= 0 &&
            lineWalkable(ground, nx[hint], nz[hint], s.x, s.z)
        ) {
            node = hint
        } else {
            const near = nearestNode(s.x, s.z, 45)
            if (
                near >= 0 &&
                lineWalkable(ground, nx[near], nz[near], s.x, s.z)
            ) {
                node = near
            }
        }
        if (node < 0) {
            continue
        }
        const def = DEFAULTS[s.kind]
        if (s.furniture === undefined) {
            // A spot of the island: find the thing the person sits on.
            if (s.kind === 'beach') {
                const l = nearProp(island, 'lounger', s.x, s.z, 0.9)
                if (l) {
                    // On the lounger, with the back on its back rest (at
                    // local +z): the feet point to local -z.
                    const c = Math.cos(l.rotation)
                    const sn = Math.sin(l.rotation)
                    s.x = l.x + LOUNGER_HIPS * l.scale * sn
                    s.z = l.z + LOUNGER_HIPS * l.scale * c
                    s.heading = frontHeading(l.rotation) + Math.PI
                    s.seat = LOUNGER_SEAT * l.scale
                    s.furniture = FURNITURE.none
                }
            } else if (
                s.kind === 'cafe' &&
                !nearProp(island, 'table', s.x, s.z, 2.2) &&
                !nearProp(island, 'bench', s.x, s.z, 1.2)
            ) {
                s.furniture = FURNITURE.stool
            }
        }
        spots.push({
            kind: s.kind,
            x: s.x,
            y,
            z: s.z,
            heading: s.heading,
            node,
            capacity: def.capacity,
            used: 0,
            seat: s.seat ?? def.seat,
            furniture: s.furniture ?? def.furniture,
        })
    }

    return {
        nodeCount: count,
        nx,
        ny,
        nz,
        adjStart,
        adjTo,
        adjLen,
        part,
        spots,
        fromIsland,
        droppedEdges: dropped,
        nearestNode,
        route,
        distances,
        walkable: (ax, az, bx, bz) => lineWalkable(ground, ax, az, bx, bz),
    }
}
