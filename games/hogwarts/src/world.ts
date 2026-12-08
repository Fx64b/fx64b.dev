/*
 * The land: one map, made from a seed, that always follows the same plan.
 *
 *   mountains behind the castle, the castle on its plateau, the grounds round
 *   it, the Black Lake below to the left, the Forbidden Forest to the right,
 *   and Hogsmeade with its station in the valley below.
 *
 * The map is still cut into regions (cells of CS tiles) for ownership and for
 * what has been seen. The school, the grounds and the village are yours from
 * the start. The forest and the mountains are claimed with a gamekeeper's hut.
 * The deep forest stays hidden until a hut stands next to it.
 */
import { CS, DEF, GRID, HOME, KX, KY, N, NN } from './config'
import { buildVeil, staleGround } from './ground'
import { hsh, mulberry, vnoise } from './noise'
import { baseTerr, bmap, rebuildProps, reg, terrain } from './state'
import { GV } from './vars'

/** Terrain of land that has not opened yet. Nothing can enter it. */
export const VOID = 5
/* Zones: what each tile is part of. */
export const Z_VALLEY = 0,
    Z_GROUNDS = 1,
    Z_CASTLE = 2,
    Z_LAKE = 3,
    Z_FOREST = 4,
    Z_MOUNT = 5
export const zone = new Uint8Array(NN)
/** Terrain height of each tile, in levels 0 to 3. */
export const hgt = new Uint8Array(NN)
/** 1 on the ramp where the castle road climbs onto the plateau. */
export const ramp = new Uint8Array(NN)
/** How high the ground of each tile is drawn, in world pixels. */
export const gez = new Uint8Array(NN)
/** Pixels of height for one level. */
export const LH = 8
/* How high each level is drawn: the valley and the grounds are flat, the
   castle stands on a tall rock, and the crag higher still. */
export const LPX = [0, 0, 28, 44]
/** The most pixels any ground is raised. */
export const MAXEZ = 48
/** The level a walker on tile i stands at. A viaduct is at castle height. */
export function lvl(i?) {
    const b = bmap[i]
    return b && b.t === 'viaduct' ? 2 : hgt[i]
}
/* A tile that joins two levels: the castle road's ramp, stairs, the Grand
   Staircase and the viaduct. */
export function linkT(i?) {
    if (ramp[i]) {
        return true
    }
    const b = bmap[i]
    return !!(b && (DEF[b.t].stairs || b.t === 'viaduct'))
}
/** Can a walker step from tile m to the tile n next to it? */
export function canStep(m?, n?) {
    const a = lvl(m),
        b = lvl(n)
    if (a === b || (a <= 1 && b <= 1)) {
        return true
    }
    return Math.abs(a - b) === 1 && (linkT(m) || linkT(n))
}
/** The height in world pixels at which things on a point are drawn. */
export function ezAt(x?, y?) {
    const tx = Math.round(x),
        ty = Math.round(y)
    if (tx < 0 || ty < 0 || tx >= N || ty >= N) {
        return 0
    }
    const i = tx + ty * N,
        b = bmap[i]
    return b && b.t === 'viaduct' ? LPX[2] : gez[i]
}
/* The fixed points of the plan, in tiles. */
export const CX = KX + 1,
    CY = KY + 1
/** The village square: idle villagers stand here and new ones arrive here. */
export const VX = 96,
    VY = 88
/** Where the station stands at the start (its top corner). */
export const STX = 91,
    STY = 106
const LAKES = [
    [62, 93, 12.5],
    [73, 104, 10.5],
    [52, 101, 7],
]
const FORESTS = [
    [104, 38, 27],
    [132, 66, 24],
    [138, 30, 26],
]
const MOUNTS = [
    [28, 28, 30],
    [10, 90, 16],
    [90, 8, 16],
]
const PLATEAU_R = 12.5
GV.wb = { x0: 0, y0: 0, x1: N - 1, y1: N - 1 }
GV.wCd = 0
GV.fcm = []

export const cellAt = (gx?, gy?) =>
    gx >= 0 && gy >= 0 && gx < GRID && gy < GRID
        ? GV.regs[gx + gy * GRID]
        : null
export const zoneAt = (x?, y?) =>
    x >= 0 && y >= 0 && x < N && y < N ? zone[x + y * N] : Z_MOUNT
export const hAt = (x?, y?) =>
    x >= 0 && y >= 0 && x < N && y < N ? hgt[x + y * N] : 0
const blankRegion = (gx?, gy?) => ({
    id: gx + gy * GRID,
    gx,
    gy,
    sx: (gx + 0.5) * CS,
    sy: (gy + 0.5) * CS,
    type: 'meadow',
    owner: -1,
    disc: false,
    adj: [],
    all: [],
    poi: null,
    gen: true,
})

/** World fields of a new game state. */
export function worldInit(s?) {
    s.wo = []
}

/* ---------- the land ---------- */
/* Distance from a point to the edge of a set of noisy circles: below 0 is inside. */
function blobD(x?, y?, list?, sd?, wob?) {
    let best = 1e9
    for (const [cx, cy, r] of list) {
        const d =
            Math.hypot(x - cx, y - cy) -
            r +
            (vnoise(x * 0.11, y * 0.11, sd) - 0.5) * wob
        if (d < best) {
            best = d
        }
    }
    return best
}
/** Make the land of a new world. */
export function genWorld(seed?) {
    const sd = seed % 9973,
        r = mulberry(seed)
    GV.regs = []
    for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
            const rg = blankRegion(gx, gy)
            if (rg.id === HOME) {
                rg.sx = CX
                rg.sy = CY
            } else {
                rg.sx += (hsh(gx, gy, sd + 101) - 0.5) * 4.5
                rg.sy += (hsh(gx, gy, sd + 102) - 0.5) * 4.5
            }
            GV.regs.push(rg)
        }
    }
    GV.rivSpots = []
    // Regions: the nearest region centre, with a wobble.
    for (let y = 0; y < N; y++) {
        const cy = Math.floor(y / CS)
        for (let x = 0; x < N; x++) {
            const cx = Math.floor(x / CS)
            let best = HOME,
                bd = 1e9
            for (let j = cy - 1; j <= cy + 1; j++) {
                for (let i = cx - 1; i <= cx + 1; i++) {
                    const rg = cellAt(i, j)
                    if (!rg) {
                        continue
                    }
                    const d =
                        Math.hypot(x - rg.sx, y - rg.sy) +
                        (vnoise(x * 0.22, y * 0.22, sd + rg.id * 17) - 0.5) *
                            4.5
                    if (d < bd) {
                        bd = d
                        best = rg.id
                    }
                }
            }
            if (Math.hypot(x - CX, y - CY) < PLATEAU_R) {
                best = HOME
            }
            reg[x + y * N] = best
        }
    }
    // Zones.
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const i = x + y * N,
                dc =
                    Math.hypot(x - CX, y - CY) +
                    (vnoise(x * 0.2, y * 0.2, sd + 21) - 0.5) * 4,
                edge = Math.min(x, y, N - 1 - x, N - 1 - y)
            let z = Z_VALLEY
            if (dc < PLATEAU_R) {
                z = Z_CASTLE
            } else if (blobD(x, y, LAKES, sd + 22, 5) < 0) {
                z = Z_LAKE
            } else if (
                edge < 6 + vnoise(x * 0.15, y * 0.15, sd + 23) * 6 ||
                blobD(x, y, MOUNTS, sd + 24, 10) < 0
            ) {
                z = Z_MOUNT
            } else if (blobD(x, y, FORESTS, sd + 25, 12) < 0) {
                z = Z_FOREST
            } else if (dc < 30) {
                z = Z_GROUNDS
            }
            zone[i] = z
            hgt[i] = z === Z_CASTLE ? 2 : z === Z_GROUNDS ? 1 : 0
        }
    }
    levels(sd)
    // Terrain: 0 grass, 1 tree, 2 rock, 3 water.
    baseTerr.fill(0)
    for (let y = 1; y < N - 1; y++) {
        for (let x = 1; x < N - 1; x++) {
            const i = x + y * N,
                z = zone[i],
                tv = vnoise(x * 0.21, y * 0.21, sd + 1),
                rv = vnoise(x * 0.33, y * 0.33, sd + 2),
                q = hsh(x, y, sd + 5)
            let t = 0
            switch (z) {
                case Z_LAKE:
                    t = 3
                    break
                case Z_MOUNT:
                    t = rv > 0.42 ? 2 : tv > 0.5 && q < 0.7 ? 1 : 0
                    break
                case Z_FOREST: {
                    const deep = -blobD(x, y, FORESTS, sd + 25, 12)
                    t =
                        q < 0.62 + Math.min(0.3, deep * 0.04)
                            ? 1
                            : rv > 0.78
                              ? 2
                              : 0
                    break
                }
                case Z_GROUNDS:
                    t = tv > 0.72 && q < 0.6 ? 1 : rv > 0.84 ? 2 : 0
                    break
                case Z_VALLEY:
                    t = tv > 0.66 && q < 0.75 ? 1 : rv > 0.82 ? 2 : 0
                    break
            }
            baseTerr[i] = t
        }
    }
    // The village square and the station stand on open grass.
    clearRound(VX, VY, 6.5)
    clearRound(STX + 1, STY + 1, 3.5)
    clearRound(CX, CY, 4)
    // A stream from the mountains into the lake.
    stream(r)
    // Regions take the zone most of their tiles have.
    const cnt = GV.regs.map(() => [0, 0, 0, 0, 0, 0])
    for (let i = 0; i < NN; i++) {
        cnt[reg[i]][zone[i]]++
    }
    const TYPE = ['meadow', 'grounds', 'castle', 'lake', 'forest', 'hills']
    for (const rg of GV.regs) {
        const c = cnt[rg.id]
        let best = 0
        for (let z = 1; z < 6; z++) {
            if (c[z] > c[best]) {
                best = z
            }
        }
        rg.type = rg.id === HOME ? 'castle' : TYPE[best]
        rg.home =
            rg.id === HOME ||
            (rg.type !== 'forest' &&
                rg.type !== 'hills' &&
                (Math.hypot(rg.sx - CX, rg.sy - CY) < 34 ||
                    Math.hypot(rg.sx - VX, rg.sy - VY) < 26 ||
                    Math.hypot(rg.sx - STX, rg.sy - STY) < 14))
    }
    frameEdge()
    computeAdj()
}
/* The high crag at the back of the plateau (level 3, for the Astronomy
   Tower), and the ramp where the castle road climbs from the grounds. */
export const CRAG_X = CX - 5,
    CRAG_Y = CY - 6
function levels(sd?) {
    ramp.fill(0)
    for (let y = CRAG_Y - 5; y <= CRAG_Y + 5; y++) {
        for (let x = CRAG_X - 5; x <= CRAG_X + 5; x++) {
            const i = x + y * N
            if (
                zone[i] === Z_CASTLE &&
                Math.hypot(x - CRAG_X, y - CRAG_Y) +
                    (vnoise(x * 0.5, y * 0.5, sd + 31) - 0.5) * 1.5 <
                    3.4
            ) {
                hgt[i] = 3
            }
        }
    }
    // Walk from the Great Hall towards the village: where the plateau ends,
    // the road needs a ramp two tiles wide.
    const dx = VX - CX,
        dy = VY - CY,
        d = Math.hypot(dx, dy)
    let px = CX,
        py = CY
    for (let k = 0; k < 40; k++) {
        const x = Math.round(CX + (dx / d) * k),
            y = Math.round(CY + (dy / d) * k)
        if (hgt[x + y * N] < 2) {
            break
        }
        px = x
        py = y
    }
    for (let i = 0; i < NN; i++) {
        gez[i] = LPX[hgt[i]]
    }
    // The ramp: a slope two tiles wide that runs down from the edge, step by
    // step, in the direction of the village.
    let x = px,
        y = py,
        ex = 0
    const sx = Math.sign(dx),
        sy = Math.sign(dy),
        RL = 6
    for (let k = 0; k <= RL; k++) {
        for (const [ox, oy] of [
            [0, 0],
            [sy === 0 ? 0 : 1, sy === 0 ? 1 : 0],
        ]) {
            const i = x + ox + (y + oy) * N
            if (zone[i] === Z_LAKE) {
                continue
            }
            ramp[i] = 1
            hgt[i] = 2
            gez[i] = Math.round(LPX[2] * (1 - k / (RL + 1)))
        }
        // A four-way step along the line, as a road would go.
        ex += Math.abs(dy) / d
        if (ex >= 0.5) {
            y += sy
            ex -= 1
        } else {
            x += sx
        }
    }
    GV.rampAt = [px, py]
}
function clearRound(cx?, cy?, rad?) {
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) {
        for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
            if (
                x > 0 &&
                y > 0 &&
                x < N - 1 &&
                y < N - 1 &&
                Math.hypot(x - cx, y - cy) < rad &&
                baseTerr[x + y * N] !== 3
            ) {
                baseTerr[x + y * N] = 0
            }
        }
    }
}
/* A winding stream that runs down from the mountains on the left into the lake. */
function stream(r?) {
    let x = 14 + r() * 6,
        y = 96 + r() * 10
    const [tx, ty] = LAKES[2]
    for (let k = 0; k < 400; k++) {
        const dx = tx - x,
            dy = ty - y,
            d = Math.hypot(dx, dy)
        if (d < LAKES[2][2] - 1) {
            break
        }
        const a = Math.atan2(dy, dx) + (r() - 0.5) * 1.4
        x += Math.cos(a) * 0.7
        y += Math.sin(a) * 0.7
        const ix = Math.round(x),
            iy = Math.round(y)
        if (ix > 1 && iy > 1 && ix < N - 2 && iy < N - 2) {
            const i = ix + iy * N
            baseTerr[i] = 3
            if (zone[i] !== Z_LAKE) {
                zone[i] = Z_VALLEY
            }
        }
    }
}
/* No water on the outermost ring of tiles. */
function frameEdge() {
    for (let i = 1; i < N - 1; i++) {
        for (const j of [1, N - 2]) {
            if (baseTerr[i + j * N] >= 3) {
                baseTerr[i + j * N] = 0
            }
            if (baseTerr[j + i * N] >= 3) {
                baseTerr[j + i * N] = 0
            }
        }
    }
}
/** Kept for old callers: there are no lords to mark. */
export function markLord(sp?) {
    return sp
}
/** Which regions touch which. */
export function computeAdj() {
    for (const rg of GV.regs) {
        rg.all = []
    }
    const link = (a?, b?) => {
        const A = GV.regs[a]
        if (!A.all.includes(b)) {
            A.all.push(b)
            GV.regs[b].all.push(a)
        }
    }
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const i = x + y * N,
                a = reg[i]
            if (x + 1 < N && reg[i + 1] !== a) {
                link(a, reg[i + 1])
            }
            if (y + 1 < N && reg[i + N] !== a) {
                link(a, reg[i + N])
            }
        }
    }
    for (const rg of GV.regs) {
        rg.adj = rg.all.slice()
    }
}
/** After the terrain is set from the land. The whole map is open. */
export function closeUnopened() {
    GV.wb = { x0: 0, y0: 0, x1: N - 1, y1: N - 1 }
}
/** The whole map is open from the start. */
export function openCells(ids?) {
    return ids ? 0 : 0
}
export const worldFull = () => true
export const worldDone = () => true
export function growAround() {
    return 0
}
export function lordCols() {
    GV.fcm = []
    for (const rv of GV.S.riv) {
        GV.fcm[rv.id] = rv.prof ? rv.prof.col : 10
    }
}
export function newLord() {
    return null
}
export const lordNews = (rv?) => (rv && rv.name) || ''
/** Repaint the land after a large change. */
export function landChanged(x0?, y0?, x1?, y1?) {
    rebuildProps()
    GV.flowDirty = GV.pathsDirty = GV.ownDirty = true
    staleGround(x0, y0, x1, y1)
    if (GV.vcv) {
        buildVeil()
    }
}
export function worldTick(dt?) {
    if ((GV.wCd -= dt) > 0) {
        return
    }
    GV.wCd = 1
    // Keep terrain in step with the land (nothing to do each second yet).
    if (!terrain) {
        return
    }
}
