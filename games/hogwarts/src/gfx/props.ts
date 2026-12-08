/* Room props: furniture and outdoor things for the isometric rooms, drawn
   with the voxel kit. A prop's footprint is world X in [0, w*16], Y in
   [0, h*16], Z >= 0; the sprite's (ox, oy) is the canvas pixel of world
   (0, 0, 0), the back corner of the footprint. Wall props are drawn along
   X with their back at Y = 0; side 'w' mirrors them (X and Y swapped). */
import { C, hsh, mix, tw, vnoise } from './noise'
import {
    Canvas,
    LL,
    LT,
    R,
    SS,
    TX,
    blob,
    box,
    chunk,
    cone,
    curCanvas,
    cyl,
    cylLight,
    finish,
    foliage,
    line3,
    pineTier,
    plot,
    pyramid,
    quant,
    shadow,
    surf,
} from './vox'

export interface PropSpr {
    cv: HTMLCanvasElement
    ox: number
    oy: number
}
export interface PropDef {
    w: number
    h: number
    wall?: boolean
    seat?: [number, number][]
    block?: boolean
}
export interface PropOpt {
    house?: number
    col?: number
    side?: 'n' | 'w'
    night?: boolean
    lit?: boolean
}

const B = true
export const PROPS: Record<string, PropDef> = {
    table: { w: 4, h: 1, block: B },
    bench: {
        w: 4,
        h: 1,
        block: B,
        seat: [
            [0.5, 0.5],
            [1.5, 0.5],
            [2.5, 0.5],
            [3.5, 0.5],
        ],
    },
    desk: { w: 1, h: 1, block: B, seat: [[0.5, 0.8]] },
    tdesk: { w: 2, h: 1, block: B, seat: [[1, 0.2]] },
    chair: { w: 1, h: 1, block: B, seat: [[0.5, 0.5]] },
    armchair: { w: 1, h: 1, block: B, seat: [[0.5, 0.55]] },
    sofa: {
        w: 2,
        h: 1,
        block: B,
        seat: [
            [0.55, 0.55],
            [1.45, 0.55],
        ],
    },
    rug: { w: 3, h: 2 },
    shelf: { w: 2, h: 1, wall: B, block: B },
    jars: { w: 2, h: 1, wall: B, block: B },
    board: { w: 2, h: 1, wall: B },
    fireplace: { w: 2, h: 1, wall: B, block: B },
    window: { w: 1, h: 1, wall: B },
    door: { w: 1, h: 1, wall: B },
    banner: { w: 1, h: 1, wall: B },
    portrait: { w: 1, h: 1, wall: B },
    cauldron: { w: 1, h: 1, block: B },
    bed: { w: 1, h: 2, block: B, seat: [[0.5, 1.35]] },
    trunk: { w: 1, h: 1, block: B },
    plant: { w: 1, h: 1, block: B },
    gbench: { w: 2, h: 1, block: B, seat: [[1, 0.82]] },
    telescope: { w: 1, h: 1, block: B },
    armour: { w: 1, h: 1, block: B },
    statue: { w: 1, h: 1, block: B },
    hourglass: { w: 1, h: 1, block: B },
    perch: { w: 2, h: 1, block: B },
    lectern: { w: 1, h: 1, block: B, seat: [[0.5, 0.12]] },
    counter: { w: 2, h: 1, block: B, seat: [[1, 0.85]] },
    sweets: { w: 2, h: 1, block: B },
    barrel: { w: 1, h: 1, block: B },
    crate: { w: 1, h: 1, block: B },
    books: { w: 1, h: 1 },
    candles: { w: 1, h: 1, block: B },
    tree: { w: 1, h: 1, block: B },
    pine: { w: 1, h: 1, block: B },
    bush: { w: 1, h: 1, block: B },
    rock: { w: 1, h: 1, block: B },
    flowers: { w: 1, h: 1 },
    pumpkin: { w: 1, h: 1, block: B },
    xmas: { w: 1, h: 1, block: B },
    fence: { w: 1, h: 1, block: B },
    lamp: { w: 1, h: 1, block: B },
    hoop: { w: 1, h: 1, block: B },
    stand: { w: 3, h: 1, block: B },
    hut: { w: 3, h: 3, block: B },
    boat: { w: 1, h: 2, block: B },
    broom: { w: 1, h: 1, block: B },
    stairs: { w: 2, h: 2, block: B },
    pillar: { w: 1, h: 1, block: B },
}

/* ---------- colours and textures ---------- */
const HOUSE = [0xa8261e, 0xe2b02a, 0x2a4c96, 0x24704a]
const HOUSE2 = [0xe0b440, 0x2a2420, 0xb4793a, 0xc4ccd4]
const K = {
    st: 0x8c96a3,
    st2: 0x6c7583,
    frame: 0x40454f,
    sill: 0xa4aab2,
    iron: 0x3a3c44,
    steel: 0xa2abb4,
    brass: 0xc0903e,
    wood: C.wood,
    woodD: C.woodD,
    woodL: 0xa47a4a,
    shelf: 0x4e3622,
    cream: 0xe8dcb8,
    red: 0x7e2026,
    flame: 0xffd27a,
}
const BOOK = [
    0x8a2a24, 0x2a4c7a, 0x3a6a3a, 0x6a3a6a, 0x9a7a2a, 0x4a3426, 0x2a5a5a,
    0xa04a2a, 0x5a2a3a, 0x30343c,
]
const POTION = [0x4aa040, 0xd08a28, 0x8a4ab0, 0xb83a3a, 0x3a9a9a, 0x7a7a2a]
const hcol = (o: PropOpt, d = K.red) =>
    o.house! >= 0 && o.house! < 4 ? HOUSE[o.house!] : d
const hcol2 = (o: PropOpt) =>
    o.house! >= 0 && o.house! < 4 ? HOUSE2[o.house!] : C.gold

const F = TX.flat
const sp = (c?, s = 1) => TX.speck(c, s)
const wd = (s?, c = K.wood) => TX.plank(c, s)
const hw = (s?, c = K.wood) => TX.hplank(c, s)
const cst = (s?, c = K.st) => TX.stone(c, s)

/* Light for a surface normal, matching the box faces: +Y 0.95, +X 0.72,
   top 1.12. It follows the mirror for wall props on the other wall. */
function lit(nx: number, ny: number, nz: number) {
    if (curCanvas().swap) {
        const t = nx
        nx = ny
        ny = t
    }
    return quant(0.8 + 0.32 * nz + 0.15 * ny - 0.08 * nx)
}

/* Where a texel falls in a shape with a round top: 0 outside, 1 on the
   frame, 2 inside. */
function archAt(U?, V?, NU?, NV?) {
    const hw2 = NU / 2,
        cx = (NU - 1) / 2,
        sp2 = NV - hw2
    const out = (x?, y?) =>
        y >= sp2 &&
        (x - cx) * (x - cx) + (y - sp2 + 0.5) * (y - sp2 + 0.5) >
            hw2 * hw2 + 0.01
    if (out(U, V)) {
        return 0
    }
    return U === 0 || U === NU - 1 || V === 0 || out(U, V + 1) ? 1 : 2
}

/* Panelled wood: a frame and sunken panels pw texels wide. */
const panel =
    (c: number, pw = 14) =>
    (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        if (V < 2 || V >= NV - 2 || U < 2 || U >= NU - 2) {
            return tw(c, V >= NV - 2 ? 1.1 : 1)
        }
        const k = (U - 2) % pw
        if (k < 2) {
            return c
        }
        if (V === NV - 3 || k === 2) {
            return tw(c, 0.72)
        }
        if (V === 2 || k === pw - 1) {
            return tw(c, 1.14)
        }
        return tw(c, hsh(U >> 1, V >> 2, 5) < 0.2 ? 0.86 : 0.92)
    }

/* ---------- shapes ---------- */
/* A shape turned on a lathe: radius rf(z) round (cx, cy), from z0 to z1. */
function lathe(
    cx: number,
    cy: number,
    z0: number,
    z1: number,
    rf: (z: number) => number,
    tex: any,
    top?: any
) {
    for (let z = z0 + SS / 2; z < z1; z += SS) {
        const r = rf(z),
            dr = (rf(z + 0.25) - rf(z - 0.25)) * 2,
            st = 0.45 / Math.max(0.3, r) / R,
            nl = Math.hypot(1, dr)
        for (let a = 0; a < 6.2832; a += st) {
            const ca = Math.cos(a),
                sa = Math.sin(a)
            plot(
                cx + r * ca,
                cy + r * sa,
                z,
                tex(
                    (a * r) | 0,
                    (z - z0) | 0,
                    0,
                    0,
                    (a * r * R) | 0,
                    ((z - z0) * R) | 0
                ),
                lit(ca / nl, sa / nl, -dr / nl)
            )
        }
    }
    if (top) {
        disc(cx, cy, z1, rf(z1), top)
    }
}
/* A flat disc facing up. */
function disc(cx: number, cy: number, z: number, r: number, tex: any, l = LT, bias = 0) {
    for (let x = -r; x <= r; x += SS) {
        for (let y = -r; y <= r; y += SS) {
            const d = Math.hypot(x, y)
            if (d <= r) {
                plot(
                    cx + x,
                    cy + y,
                    z,
                    tex(d, Math.atan2(y, x), r, 0, ((x + r) * R) | 0, ((y + r) * R) | 0),
                    l,
                    bias
                )
            }
        }
    }
}
/* A round rod from a to b, radius r0 at a and r1 at b. */
function tube(a: number[], b: number[], r0: number, r1: number, tex: any) {
    const dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        L = Math.hypot(dx, dy, dz),
        ax = dx / L,
        ay = dy / L,
        az = dz / L
    let ex = -ay,
        ey = ax,
        ez = 0
    if (Math.abs(az) > 0.9) {
        ex = 0
        ey = -az
        ez = ay
    }
    const el = Math.hypot(ex, ey, ez)
    ex /= el
    ey /= el
    ez /= el
    const fx = ay * ez - az * ey,
        fy = az * ex - ax * ez,
        fz = ax * ey - ay * ex,
        st = 0.45 / Math.max(0.35, r0, r1) / R
    for (let t = SS / 2; t < L; t += SS / 1.5) {
        const r = r0 + ((r1 - r0) * t) / L
        for (let g = 0; g < 6.2832; g += st) {
            const c = Math.cos(g),
                s = Math.sin(g),
                nx = c * ex + s * fx,
                ny = c * ey + s * fy,
                nz = c * ez + s * fz
            plot(
                a[0] + ax * t + nx * r,
                a[1] + ay * t + ny * r,
                a[2] + az * t + nz * r,
                tex((g * r) | 0, t | 0, 0, 0, (g * r * R) | 0, (t * R) | 0),
                lit(nx, ny, nz)
            )
        }
    }
}
/* A ring standing upright, in the X-Z plane (ax 'x') or the Y-Z plane. */
function ring(x?, y?, z?, r?, c?, ax?, th?) {
    for (let a = 0; a < 6.2832; a += 0.4 / r / R) {
        for (let k = 0; k < (th || 1); k += SS) {
            const rr = r - k,
                p = Math.cos(a) * rr,
                q = Math.sin(a) * rr
            plot(
                ax === 'x' ? x + p : x,
                ax === 'x' ? y : y + p,
                z + q,
                c,
                quant(0.8 + 0.3 * Math.sin(a)),
                0.6
            )
        }
    }
}
/* Four legs of a table or chair, t thick, inside the given rectangle. */
function legs(x0, y0, x1, y1, z, t, tex) {
    for (const [x, y] of [
        [x0, y0],
        [x1 - t, y0],
        [x0, y1 - t],
        [x1 - t, y1 - t],
    ]) {
        box(x, y, x + t, y + t, 0, z, tex)
    }
}
/* A small flame standing on (x, y, z). */
function flame(x: number, y: number, z: number, s = 1) {
    const P: [number, number, number, number][] = [
        [0, 0, 0.2, 0xe8862e],
        [0.25, -0.25, 0.5, 0xf0a040],
        [-0.25, 0.25, 0.5, 0xf0a040],
        [0, 0, 0.7, 0xffd070],
        [0, 0, 1.2, 0xffe8a8],
        [0, 0, 1.7, 0xfff4d0],
    ]
    for (const [dx, dy, dz, c] of P) {
        plot(x + dx * s, y + dy * s, z + dz * s, c, 1.15, 2)
    }
}
function candle(x: number, y: number, z: number, h: number, lit2 = true) {
    box(x - 0.45, y - 0.45, x + 0.45, y + 0.45, z, z + h, F(0xeee4c8))
    if (lit2) {
        flame(x, y, z + h)
    }
}
/* A wood fire: two logs and tongues of flame. */
function fire(x: number, y: number, z: number, s: number, on: boolean) {
    const bark = wd(301, C.bark)
    tube([x - 4 * s, y - 0.6, z + 0.9 * s], [x + 4 * s, y + 0.6, z + 0.9 * s], 0.9 * s, 0.9 * s, bark)
    tube([x - 3 * s, y + 1.4, z + 0.9 * s], [x + 3.4 * s, y - 1.2, z + 2.2 * s], 0.8 * s, 0.8 * s, bark)
    if (!on) {
        for (let k = 0; k < 10; k++) {
            plot(x + (hsh(k, 1, 302) - 0.5) * 8 * s, y + (hsh(k, 2, 302) - 0.5) * 3, z + 0.1, 0x6a6460, 1)
        }
        return
    }
    cone(x, y, 2.6 * s, z + 1.2 * s, 7 * s, F(0xd85a24))
    cone(x - 2.2 * s, y + 0.4, 1.7 * s, z + 1, 4.6 * s, F(0xe8822e))
    cone(x + 2.2 * s, y - 0.4, 1.6 * s, z + 1, 5 * s, F(0xe8822e))
    cone(x + 0.3 * s, y + 0.9, 1.5 * s, z + 1.4 * s, 4.4 * s, F(0xffc860))
    cone(x + 0.2 * s, y + 1.2, 0.8 * s, z + 1.6 * s, 2.6 * s, F(0xfff0b8))
    for (let k = 0; k < 7; k++) {
        plot(x + (hsh(k, 3, 303) - 0.5) * 7 * s, y + 1.5, z + 0.3, k % 2 ? 0xffb040 : 0xf06a2a, 1.15, 1)
    }
}
/* Smoke: small puffs drifting up and away. */
function smoke(x: number, y: number, z: number) {
    blob(x + 0.3, y, z + 1.5, 1.8, 1.5, F(0xc8cbce))
    blob(x + 2, y - 0.6, z + 5.4, 1.5, 1.3, F(0xd2d4d6))
    blob(x + 3.8, y - 1.2, z + 8.8, 1.1, 1, F(0xdcdee0))
}
/* Upholstery: soft cloth with buttons. */
const cloth = (c: number, s = 60, btn = 0) => (u?, v?, nu?, nv?, U?, V?) => {
    if (btn && U % btn === btn >> 1 && V % btn === btn >> 1) {
        return tw(c, 0.6)
    }
    const h = hsh(U, V, s)
    return tw(c, h < 0.15 ? 0.9 : h > 0.92 ? 1.08 : 1)
}
/* A book spine (standing books): colour, a lighter edge, gold bands. */
const spine = (c: number) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
    V === NV - 2 || V === 2
        ? tw(C.gold, 0.9)
        : U === 0
          ? tw(c, 0.72)
          : tw(c, U === 1 ? 1.12 : 1)
/* A book lying flat: pages on the sides between the covers. */
const pages = (c: number) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
    V === 0 || V === NV - 1 ? c : V % 2 ? K.cream : tw(K.cream, 0.9)
function flatBook(x0, y0, x1, y1, z0, h, c) {
    box(x0, y0, x1, y1, z0, z0 + h, pages(c), (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
        U === 1 ? tw(c, 0.75) : V === NV - 2 ? tw(C.gold, 0.85) : c
    )
}
/* A row of standing books from x0 to x1 on a shelf at height z. */
function bookRow(x0, x1, y0, y1, z, hmax, s) {
    let x = x0,
        k = 0
    while (x < x1 - 0.8) {
        const r = hsh(k, 1, s),
            bw = 0.9 + hsh(k, 2, s) * 0.9
        if (r < 0.06 && x + 4 < x1) {
            // A gap, and a book lying in it.
            flatBook(x + 0.2, y0 + 0.4, x + 3.2, y1 - 0.3, z, 1, BOOK[(k * 3) % BOOK.length])
            x += 3.4
            k++
            continue
        }
        const bh = hmax * (0.62 + hsh(k, 3, s) * 0.38),
            col = BOOK[(hsh(k, 4, s) * BOOK.length) | 0],
            e = Math.min(x + bw, x1)
        box(x, y0 + hsh(k, 5, s) * 0.8, e, y1, z, z + bh, spine(col), F(tw(K.cream, 0.85)))
        x = e
        k++
    }
}
/* A glass jar with something in it and a cork. */
function jar(x, y, z, r, h, col, s) {
    const fill = 0.45 + hsh(s, 1, 7) * 0.4
    lathe(
        x,
        y,
        z,
        z + h,
        (zz) => (zz > z + h - 0.8 ? r * 0.75 : r),
        (u?, v?, nu?, nv?, U?, V?) =>
            V > h * R * fill
                ? hsh(U, V, s) < 0.5
                    ? 0xc4d6da
                    : 0xb4c8cc
                : tw(col, hsh(U, V, s) < 0.2 ? 0.8 : hsh(U, V, s) > 0.9 ? 1.3 : 1)
    )
    cyl(x, y, r * 0.6, z + h, z + h + 0.7, F(0x9a7650))
    plot(x + r * Math.cos(2.2), y + r * Math.sin(2.2), z + h * 0.6, 0xf4fbff, 1.1, 0.5)
    plot(x + r * Math.cos(2.2), y + r * Math.sin(2.2), z + h * 0.6 + 0.5, 0xf4fbff, 1.1, 0.5)
}
/* A clay pot with a rim and soil. */
function pot(x, y, z, r, h, c = 0xa85a3a) {
    lathe(x, y, z, z + h, (zz) => r * (0.72 + (0.28 * (zz - z)) / h), wd(410, c))
    cyl(x, y, r * 1.08, z + h - 0.9, z + h, F(tw(c, 1.08)), F(0x3a2a20))
}
/* The bed of a shelf unit: back, sides, boards and a cornice. */
function carcass(top: number, boards: number[], c: number, s: number) {
    shadow(1, 0, 31, 6.5)
    box(1, 0, 31, 1, 0, top, F(tw(c, 0.6)))
    box(1, 0, 31, 5.5, 0, 1.6, wd(s, c))
    for (const z of boards) {
        box(2.2, 0.5, 29.8, 5.2, z, z + 0.8, hw(s + 1, tw(c, 1.25)))
    }
    box(1, 0, 2.2, 5.5, 0, top, wd(s + 2, c))
    box(29.8, 0, 31, 5.5, 0, top, wd(s + 2, c))
    box(0.5, 0, 31.5, 6.2, top, top + 1.6, hw(s + 3, c), F(tw(c, 1.1)))
}

/* ---------- small pieces used by several props ---------- */
function owl(x: number, y: number, z: number, c: number, belly: number, s: number) {
    blob(x, y, z + 2.8, 2, 2.8, sp(c, s))
    blob(x + 0.7, y + 0.7, z + 2.6, 1.4, 2.1, (u?, v?, nu?, nv?, U?, V?) =>
        hsh(U, V, s) < 0.15 ? tw(belly, 0.75) : belly
    )
    blob(x, y, z + 6.2, 1.9, 1.7, sp(c, s + 1))
    // Face disc, eyes and beak toward the viewer.
    for (const [ex, ey] of [
        [1.5, 0.5],
        [0.5, 1.5],
    ]) {
        plot(x + ex, y + ey, z + 6.5, 0xf0b030, 1.1, 1)
        plot(x + ex, y + ey, z + 6.0, 0x1a1418, 1.1, 1)
    }
    plot(x + 1.3, y + 1.3, z + 5.6, 0xd8a040, 1, 1)
    plot(x - 0.5, y - 0.5, z + 8, tw(c, 0.8), 1, 0.5)
    // Tail and feet.
    box(x - 1.4, y - 1.4, x - 0.2, y - 0.2, z, z + 1.2, F(tw(c, 0.8)))
    plot(x + 1, y + 0.4, z, 0x5a4a30, 1, 1)
    plot(x + 0.4, y + 1, z, 0x5a4a30, 1, 1)
}
function skull(x: number, y: number, z: number) {
    blob(x, y, z + 2, 2.1, 1.9, sp(0xe2dac2, 7))
    box(x - 0.9, y - 0.4, x + 1.4, y + 1.4, z, z + 1, F(0xd8d0b8))
    for (const [ex, ey] of [
        [1.8, 0.6],
        [0.6, 1.8],
    ]) {
        plot(x + ex, y + ey, z + 2.2, 0x2a2420, 1, 2)
        plot(x + ex, y + ey, z + 1.8, 0x2a2420, 1, 2)
    }
}
function goblet(x: number, y: number, z: number) {
    cyl(x, y, 0.55, z, z + 0.4, F(C.gold))
    cyl(x, y, 0.25, z + 0.4, z + 1.2, F(C.gold))
    cyl(x, y, 0.75, z + 1.2, z + 2.4, sp(C.gold, 3), F(0x6a1a2a))
}

/* ---------- recipes ---------- */
type Rec = (v: number, o: PropOpt) => void
const RECIPES: Record<string, Rec> = {
    table(v, o) {
        shadow(1, 3, 63, 13)
        for (const x of [5, 32, 59]) {
            box(x - 1.2, 5, x + 1.2, 11, 0, 8, wd(11, K.woodD))
            box(x - 1.6, 4, x + 1.6, 12, 0, 1.2, F(K.woodD))
        }
        box(3, 7.3, 61, 8.7, 3.5, 4.7, F(K.woodD))
        box(1, 3, 63, 13, 8, 9, hw(12, K.woodD), hw(13, K.wood))
        for (let i = 0; i < 7; i++) {
            const x = 5 + i * 9
            for (const y of [5, 11]) {
                cyl(x, y, 1.6, 9, 9.25, F(C.gold), (d?) => (d > 1.1 ? tw(C.gold, 1.1) : tw(C.gold, 0.9)))
                goblet(x + 3, y + (y < 8 ? -0.6 : 0.6), 9)
            }
        }
        // Down the middle: candles and dishes.
        for (let i = 0; i < 4; i++) {
            const x = 9 + i * 15.5,
                k = (hsh(i, v, 14) * 3) | 0
            candle(x, 8, 9, 3.4, o.lit !== false)
            const dx = x + 7
            if (i === 3) {
                break
            }
            cyl(dx, 8, 2.2, 9, 9.4, F(0xd0d4d8))
            if (k === 0) {
                blob(dx, 8, 10.4, 1.7, 1.2, sp(0xb06a2a, 15))
            } else if (k === 1) {
                for (let j = 0; j < 5; j++) {
                    blob(dx + Math.cos(j * 1.3) * 1, 8 + Math.sin(j * 1.3) * 1, 10 + (j % 2) * 0.6, 0.7, 0.7,
                        F([0xc8302a, 0xe8b83a, 0x6aa83a, 0xd86a2a, 0x8a3a8a][j]))
                }
            } else {
                blob(dx - 0.6, 8, 10.1, 1.4, 0.9, sp(0xd8a860, 16))
                blob(dx + 1, 8.4, 10, 1, 0.8, sp(0xc89850, 17))
            }
        }
    },
    bench() {
        shadow(1, 5, 63, 11)
        for (const x of [4, 32, 60]) {
            box(x - 1, 5.8, x + 1, 10.2, 0, 4.8, wd(21, K.woodD))
        }
        box(3, 7.4, 61, 8.6, 2, 3, F(K.woodD))
        box(1, 5, 63, 11, 4.8, 6, hw(22, K.woodD), hw(23, K.wood))
    },
    desk(v) {
        shadow(1, 1.5, 15, 15)
        legs(1.4, 2, 14.6, 9.6, 7, 1.2, wd(31, K.woodD))
        box(1.4, 2, 14.6, 3, 3.5, 7, wd(32, K.woodD))
        box(1, 1.5, 15, 10, 7, 8, hw(33, K.woodD), hw(34, K.wood))
        // Parchment with lines of writing, an inkpot and a quill.
        surf([2.5, 3.5, 8.06], [1, 0, 0], [0, 1, 0], 7, 5.5, (u?, v2?, nu?, nv?, U?, V?) =>
            V % 2 === 1 && U > 1 && U < 12 && hsh(U >> 1, V, 35 + v) < 0.8 ? 0x6a5a48 : hsh(U, V, 36) < 0.1 ? 0xd8c898 : 0xeadcb4, 1
        )
        const b = BOOK[v % BOOK.length]
        flatBook(10.2, 4.5, 14, 8.8, 8, 1.3, b)
        cyl(12, 3, 0.8, 8, 9.4, F(0x2a2a3a))
        line3([12, 3, 9.2], [13.6, 1.6, 13.4], 0xf2eee4, 1, 1)
        line3([12.7, 2.4, 10.6], [13.9, 1.4, 13], 0xdcd6c8, 1)
        // The stool.
        for (const [x, y] of [
            [6, 10.6],
            [9.4, 10.6],
            [6, 14],
            [9.4, 14],
        ]) {
            box(x, y, x + 0.8, y + 0.8, 0, 4.5, F(K.woodD))
        }
        cyl(8, 12.6, 2.8, 4.5, 5.5, wd(37, K.wood), hw(38, K.woodL))
    },
    tdesk(v) {
        shadow(1, 6, 31, 15)
        box(1.5, 6.5, 30.5, 14.5, 0, 8, panel(K.woodD))
        box(1, 6, 31, 15, 8, 9, hw(41, K.woodD), hw(42, K.wood))
        flatBook(3, 8, 9.5, 13, 9, 1.4, BOOK[0])
        flatBook(3.5, 8.4, 9, 12.6, 10.4, 1.2, BOOK[1])
        flatBook(3.2, 8.2, 9.2, 12.8, 11.6, 1.1, BOOK[4])
        surf([12, 9.5, 9.06], [1, 0, 0], [0, 1, 0], 6, 4.5, (u?, v2?, nu?, nv?, U?, V?) =>
            V % 2 === 1 && U > 1 && U < 10 ? 0x7a6a58 : 0xeadcb4, 1
        )
        cyl(19.5, 8.5, 0.9, 9, 10.6, F(0x2a2a3a))
        line3([19.5, 8.5, 10.4], [21, 7, 14.6], 0xf2eee4, 1, 1)
        if (v % 2 === 0) {
            cyl(26, 10.5, 1.8, 9, 9.6, F(K.brass))
            line3([26, 10.5, 9.6], [26, 10.5, 11.2], K.brass, 1, 1)
            blob(26, 10.5, 13.8, 2.8, 2.8, (u?, v2?, nu?, nv?, U?, V?) =>
                vnoise(U / 4, V / 3, 44) > 0.55 ? (hsh(U, V, 45) < 0.3 ? 0x8a7a4a : 0x5a8a4a) : 0x3a6aa0
            )
            ring(26, 10.5, 13.8, 3.4, K.brass, 'x', 0.5)
        } else {
            skull(25, 10.5, 9)
            candle(29, 12.5, 9, 3)
        }
    },
    chair() {
        shadow(3, 3.6, 13, 13)
        legs(3.4, 3.8, 12.6, 12.4, 5, 1.1, wd(51, K.woodD))
        box(3, 3.6, 13, 12.6, 5, 6, hw(52, K.woodD), hw(53, K.wood))
        box(3.2, 3.6, 4.6, 5, 6, 16, wd(54, K.woodD))
        box(11.4, 3.6, 12.8, 5, 6, 16, wd(54, K.woodD))
        box(3, 3.6, 13, 5.2, 13.2, 16.2, hw(55, K.wood))
        box(6.8, 4, 9.2, 4.8, 6, 13.2, wd(56, K.wood))
    },
    armchair(v, o) {
        const c = hcol(o),
            f = cloth(c, 60)
        shadow(1.5, 2, 14.5, 14.5)
        legs(2.2, 2.7, 13.8, 13.8, 1.2, 1.2, F(K.woodD))
        box(2, 2.5, 14, 14, 1.2, 5.2, f)
        box(4, 5, 12, 13.6, 5.2, 7, f, F(tw(c, 1.06)))
        box(2, 2.5, 4.2, 14, 5.2, 9.5, f)
        box(11.8, 2.5, 14, 14, 5.2, 9.5, f)
        tube([2, 14, 9.4], [2, 3, 9.4], 1.1, 1.1, f)
        tube([14, 14, 9.4], [14, 3, 9.4], 1.1, 1.1, f)
        box(2, 2, 14, 5, 5.2, 12.5, cloth(c, 61, 6))
        tube([2, 3.5, 12.5], [14, 3.5, 12.5], 1.5, 1.5, f)
    },
    sofa(v, o) {
        const c = hcol(o),
            f = cloth(c, 62)
        shadow(1.5, 2, 30.5, 14.5)
        legs(2.2, 2.7, 29.8, 13.8, 1.2, 1.2, F(K.woodD))
        box(1.5, 2.5, 30.5, 14, 1.2, 5.2, f)
        box(4, 5, 15.8, 13.6, 5.2, 7, f, F(tw(c, 1.06)))
        box(16.2, 5, 28, 13.6, 5.2, 7, f, F(tw(c, 1.06)))
        box(1.5, 2.5, 4, 14, 5.2, 9.5, f)
        box(28, 2.5, 30.5, 14, 5.2, 9.5, f)
        tube([1.6, 14, 9.4], [1.6, 3, 9.4], 1.2, 1.2, f)
        tube([30.4, 14, 9.4], [30.4, 3, 9.4], 1.2, 1.2, f)
        box(1.5, 2, 30.5, 5, 5.2, 12.5, cloth(c, 63, 6))
        tube([1.5, 3.5, 12.5], [30.5, 3.5, 12.5], 1.5, 1.5, f)
        // A cushion.
        box(5, 5.6, 9, 8, 7, 10.5, cloth(hcol2(o), 64))
    },
    rug(v, o) {
        const c = hcol(o),
            t = hcol2(o),
            dk = tw(c, 0.7)
        surf([2, 2, 0.1], [1, 0, 0], [0, 1, 0], 44, 28, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const e = Math.min(U, V, NU - 1 - U, NV - 1 - V),
                n = hsh(U, V, 70) < 0.1 ? 0.92 : 1
            if (e < 1) {
                return tw(dk, 0.8)
            }
            if (e < 2 || e === 6) {
                return tw(t, n)
            }
            if (e < 6) {
                return (U + V) % 4 === 0 || (U - V + 400) % 4 === 0 ? tw(t, 0.9) : tw(dk, n)
            }
            const d = Math.abs(U - (NU - 1) / 2) / (NU * 0.3) + Math.abs(V - (NV - 1) / 2) / (NV * 0.3)
            if (d < 1) {
                return d > 0.86 ? t : d < 0.3 ? tw(t, 0.95) : tw(dk, n)
            }
            return tw(c, n * ((U >> 2) % 2 ? 1 : 0.97))
        }, 1)
        for (let y = 3; y < 30; y += 1) {
            line3([2, y, 0.1], [0.9, y, 0.1], 0xe0d4b0, 1)
            line3([46, y, 0.1], [47.1, y, 0.1], 0xe0d4b0, 1)
        }
    },
    shelf(v) {
        carcass(30.5, [8, 15, 22], K.shelf, 71)
        bookRow(2.2, 29.8, 1, 4.8, 1.6, 6, 72 + v)
        bookRow(2.2, 29.8, 1, 4.8, 8.8, 5.8, 73 + v)
        bookRow(2.2, 29.8, 1, 4.8, 15.8, 5.8, 74 + v)
        bookRow(2.2, 29.8, 1, 4.8, 22.8, 7.2, 75 + v)
    },
    jars(v) {
        carcass(30.5, [8, 15, 22], 0x5a3e28, 81)
        const rows = [1.6, 8.8, 15.8, 22.8],
            hs = [6, 5.8, 5.8, 7.2]
        rows.forEach((z, ri) => {
            let x = 3.2,
                k = 0
            while (x < 28.5) {
                const s = 82 + ri * 40 + k + v * 7,
                    r = 1.1 + hsh(s, 2, 83) * 0.7,
                    h = 2.6 + hsh(s, 3, 83) * (hs[ri] - 3.6),
                    kind = hsh(s, 4, 83)
                if (x + 2 * r > 29.4) {
                    break
                }
                if (kind < 0.1) {
                    box(x - 0.6, 1.4, x + 2.6, 4.4, z, z + 2.4, wd(s, 0x8a6a42), F(0x9a7a50))
                    x += 3.8
                } else if (kind < 0.16 && ri > 0) {
                    skull(x + 1, 2.8, z)
                    x += 4.4
                } else {
                    jar(x + r, 2.9, z, r, h, POTION[(hsh(s, 5, 83) * POTION.length) | 0], s)
                    x += 2 * r + 0.5
                }
                k++
            }
        })
        // Dried herbs hanging from the top.
        for (const x of [6, 13, 24]) {
            line3([x, 3.5, 30.5], [x, 3.5, 28.6], 0x6a5a40, 1)
            foliage(x, 3.6, 27.4, 0.9, 1.4, TX.leaf(0x6a7a3a, 84), x)
        }
    },
    board(v) {
        box(1, 0, 31, 1.4, 10, 29.5, wd(91, K.woodD))
        const s = 92 + v
        surf([2.2, 1.45, 11.2], [1, 0, 0], [0, 0, 1], 27.6, 17, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const base = 0x2e3b34,
                ch = 0xd8dcd4,
                Vt = NV - 1 - V
            if (U < NU * 0.62) {
                const row = ((Vt - 3) / 5) | 0,
                    rv = (Vt - 3) % 5,
                    len = 0.45 + hsh(row, 1, s) * 0.55
                if (Vt >= 3 && row < 6 && rv < 2 && U >= 3 && U < 3 + (NU * 0.62 - 6) * len && (U + row * 3) % 7 !== 6 && hsh(U, V, s) < 0.72) {
                    return row === 0 ? 0xe8d890 : ch
                }
            } else {
                const cx = NU * 0.8,
                    cy = NV * 0.55,
                    d = Math.hypot(U - cx, V - cy)
                if (Math.abs(d - 7) < 0.6 || (Math.abs(U - cx - (V - cy)) < 0.6 && d < 10 && hsh(s, 2, 3) < 0.6) || (Math.abs(V - cy) < 0.5 && d < 7)) {
                    return ch
                }
                if (Vt > NV - 5 && Vt < NV - 3 && U > NU * 0.66 && U < NU - 4 && hsh(U, V, s + 1) < 0.7) {
                    return ch
                }
            }
            return hsh(U >> 2, V >> 2, s + 3) < 0.12 ? tw(base, 1.18) : tw(base, hsh(U, V, 9) < 0.1 ? 1.08 : 1)
        }, LL, 0.5)
        box(1.5, 0, 30.5, 3.2, 9.4, 10.2, F(K.woodD))
        box(6, 1.6, 7.6, 2.2, 10.2, 10.7, F(0xf0f0ea))
        box(9, 1.8, 9.9, 2.4, 10.2, 10.7, F(0xe8d890))
        box(22, 1.2, 25, 2.8, 10.2, 11.2, F(0x6a5a4a), F(0x8a7a6a))
    },
    fireplace(v, o) {
        const on = o.lit !== false
        shadow(0, 0, 32, 11)
        box(0, 0, 32, 11.5, 0, 0.8, ctop(101), (u?, v2?, nu?, nv?, U?, V?) => {
            const d = Math.hypot((U - 32) / 2, (V - 12) / 1.2)
            const c = cst(101, 0x7e8794)(u, v2, nu, nv, U, V)
            return on && d < 10 ? mix(c, 0xe0904a, 0.35 * (1 - d / 10)) : c
        })
        const back = (u?, v2?, nu?, nv?, U?, V?) => {
            const d = Math.hypot((U - 14) / 1.4, V - 4)
            const c = TX.brick(0x4a3a34, 102)(u, v2, nu, nv, U, V)
            return on ? mix(c, 0xe07a3a, Math.max(0, 0.6 - d / 22)) : tw(c, 0.8)
        }
        box(9, 0, 23, 1.6, 0.8, 15, back)
        box(2, 0, 9, 7.5, 0.8, 22, cst(103))
        box(23, 0, 30, 7.5, 0.8, 22, cst(104))
        box(9, 0, 23, 7.5, 15, 22, cst(105))
        box(4, 0, 28, 5, 24, 52, cst(106))
        box(0.5, 0, 31.5, 9, 22, 24, wd(107, K.woodD), hw(108, K.wood))
        fire(16, 4.5, 0.8, 1, on)
        // Fire irons and a few things on the mantel.
        line3([25, 9.2, 0.8], [26, 8.6, 11], K.iron, 1, 1)
        candle(4, 4.5, 24, 3.4, on)
        candle(28, 4.5, 24, 3.4, on)
        jar(11, 4, 24, 1.3, 3.2, POTION[v % POTION.length], 109)
        box(17, 2, 22, 5, 24, 28, wd(110, K.woodD), F(K.wood))
        cyl(19.5, 5.05, 1.3, 25, 25.1, F(K.cream))
    },
    window(v, o) {
        const night = !!o.night
        surf([1.5, 1.2, 8], [1, 0, 0], [0, 0, 1], 13, 40, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) =>
            archAt(U, V, NU, NV) ? cst(111)(u, v2, nu, nv, U, V) : -1, LL)
        surf([3, 1.25, 10], [1, 0, 0], [0, 0, 1], 10, 35, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const a = archAt(U, V, NU, NV)
            if (!a) {
                return -1
            }
            if (a === 1 || U === NU >> 1 || U === (NU >> 1) - 1 || V === ((NV * 0.42) | 0)) {
                return K.frame
            }
            if ((U + V) % 6 === 0 || (U - V + 600) % 6 === 0) {
                return night ? 0x8a5a2a : 0x5a6470
            }
            if (night) {
                return V > NV * 0.8 ? 0xe39a3e : Math.abs(U - NU / 2) < 4 && V < NV * 0.5 ? 0xffe2a0 : 0xf0b54c
            }
            const t = V / NV
            return (U + V) % 11 === 0 ? 0xe4f2fa : mix(0x9cc6de, 0xd4e8f2, t * 0.7)
        }, LL, 0.5)
        box(1.5, 0, 14.5, 3.4, 8.4, 10, sp(K.sill, 112), sp(K.sill, 113))
    },
    door(v) {
        surf([0.6, 1.2, 0], [1, 0, 0], [0, 0, 1], 14.8, 34, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) =>
            archAt(U, V, NU, NV) ? cst(121)(u, v2, nu, nv, U, V) : -1, LL)
        const c = v % 2 ? 0x6a4a2a : C.woodD
        surf([2.4, 1.3, 0], [1, 0, 0], [0, 0, 1], 11.2, 30, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const a = archAt(U, V, NU, NV)
            if (!a) {
                return -1
            }
            if (a === 1) {
                return V === 0 ? K.sill : K.frame
            }
            if (V === 8 || V === 9 || V === NV - 18 || V === NV - 19) {
                return U % 4 === 1 ? 0x77777c : K.iron
            }
            if (U === NU >> 1) {
                return tw(c, 0.55)
            }
            if (U % 5 === 2 && V % 7 === 4 && V > 10) {
                return 0x8a8a90
            }
            if (Math.abs(U - (NU >> 1) - 2.5) < 1.6 && Math.abs(V - NV * 0.42) < 1.6 && Math.abs(Math.hypot(U - (NU >> 1) - 2.5, V - NV * 0.42) - 1.2) < 0.7) {
                return 0x9a9aa0
            }
            return tw(c, (U % 3 ? 1 : 0.8) * (hsh(U, V >> 1, 63) < 0.15 ? 0.9 : 1))
        }, LL, 0.5)
        box(1.4, 0, 14.6, 3.2, 0, 0.6, sp(K.sill, 122))
    },
    banner(v, o) {
        const c = hcol(o),
            t = hcol2(o)
        line3([2, 1.4, 47], [14, 1.4, 47], K.iron, 1, 1)
        plot(2, 1.4, 47.3, C.gold, 1.1, 1)
        plot(14, 1.4, 47.3, C.gold, 1.1, 1)
        surf([3, 1.1, 16], [1, 0, 0], [0, 0, 1], 10, 31, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const cx = (NU - 1) / 2,
                dx = Math.abs(U - cx)
            if (V < dx * 0.9) {
                return -1
            }
            if (V >= NV - 2) {
                return tw(t, 0.8)
            }
            if (U === 0 || U === NU - 1 || V < dx * 0.9 + 1.2) {
                return t
            }
            // The emblem: a shield with a chevron.
            const sy = NV * 0.56,
                top = sy + 7,
                bot = sy - 6
            if (V <= top && V >= bot) {
                const half = V > sy ? 6 : 6 * Math.sqrt(Math.max(0, 1 - ((sy - V) / (sy - bot)) ** 2))
                if (dx < half) {
                    if (dx > half - 1.2 || V > top - 1) {
                        return tw(t, 0.62)
                    }
                    return dx / 3.2 + Math.abs(V - sy + 0.5) / 4.2 < 1 ? c : t
                }
            }
            return tw(c, U === 1 ? 1.12 : (U + (V >> 2)) % 7 === 0 ? 0.9 : 1)
        }, LL, 0.5)
        plot(8, 1.2, 15.4, t, 1.1, 1)
        plot(8, 1.2, 14.9, tw(t, 0.8), 1.1, 1)
    },
    portrait(v) {
        const k = v % 4,
            hue = [0x5a2a6a, 0x2a4a7a, 0x7a2a2a, 0x3a5a3a][(v >> 2) % 4],
            skin = [0xe0b894, 0xf1d3bc, 0xc4946a][v % 3]
        box(2.5, 0, 13.5, 1.2, 15, 34, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const e = Math.min(U, V, NU - 1 - U, NV - 1 - V)
            if (e < 2 || NU < 6 || NV < 6) {
                return e === 0 ? tw(C.gold, 0.7) : (U + V) % 3 === 0 ? tw(C.gold, 1.12) : C.gold
            }
            const x = U - 2,
                y = V - 2,
                W = NU - 4,
                H = NV - 4,
                cx = W / 2
            if (k === 1) {
                // A landscape: sky, hills, a castle and a lake.
                const hill = H * 0.35 + Math.sin(x * 0.35 + v) * 2.5
                if (y < H * 0.2) {
                    return mix(0x2a5a7a, 0x4a7a9a, y / (H * 0.2))
                }
                if (y < hill) {
                    return hsh(x, y, 131) < 0.2 ? 0x4a7a3a : 0x3a6a34
                }
                if (Math.abs(x - W * 0.65) < 3 && y < hill + 7 && y > hill - 1) {
                    return y > hill + 5 && x % 2 ? -1 : 0x6a7280
                }
                if (Math.abs(x - W * 0.65 - 3) < 0.8 && y < hill + 11) {
                    return 0x5a6270
                }
                return mix(0x9ab8d0, 0xe8d8b0, (y - hill) / H)
            }
            if (k === 3) {
                // A still life: a bowl of fruit on a dark ground.
                if (y < H * 0.25) {
                    return 0x4a3424
                }
                const by = H * 0.32
                if (Math.abs(x - cx) < 6 - (by - y) * 0.6 && y < by && y > H * 0.25) {
                    return 0xa0a4a8
                }
                for (const [fx, fy, fc] of [
                    [cx - 3, by + 2, 0xc8302a],
                    [cx + 2, by + 2.5, 0xe8b83a],
                    [cx, by + 5, 0x6aa83a],
                ]) {
                    if (Math.hypot(x - fx, y - fy) < 2.6) {
                        return fc
                    }
                }
                return tw(0x2a2420, 1 + (y / H) * 0.3)
            }
            // A seated figure: robe, face, hair or a pointed hat.
            const bg = tw(k === 2 ? 0x5a2228 : 0x2e3a2c, 0.8 + (y / H) * 0.4),
                hy = H * 0.58
            if (y < H * 0.45 && Math.abs(x - cx) < 7 - Math.max(0, y - H * 0.3) * 0.5) {
                return Math.abs(x - cx) < 0.8 && y > H * 0.2 ? tw(hue, 1.4) : hue
            }
            const fd = ((x - cx) / 3) ** 2 + ((y - hy) / 4) ** 2
            if (fd < 1) {
                return Math.abs(y - hy - 0.5) < 0.6 && Math.abs(Math.abs(x - cx) - 1.3) < 0.6 ? 0x2a2020 : skin
            }
            if (k === 0) {
                if (y > hy + 2.5 && Math.abs(x - cx) < (H - y) * 0.45 + 0.4) {
                    return tw(hue, 0.9)
                }
                if (y < hy && y > H * 0.4 && Math.abs(x - cx) < 2.6) {
                    return 0xd8d4cc
                }
            } else if (fd < 1.7 && y > hy - 3) {
                return 0x6a3a22
            }
            return bg
        })
    },
    cauldron(v, o) {
        const col = o.col ?? 0x4aa040
        shadow(2, 2, 14, 14)
        fire(8, 8, 0, 0.85, o.lit !== false)
        for (const a of [0.6, 2.7, 4.8]) {
            line3([8 + Math.cos(a) * 2.6, 8 + Math.sin(a) * 2.6, 3.4], [8 + Math.cos(a) * 4, 8 + Math.sin(a) * 4, 0], 0x2a2c30, 1, 1)
        }
        const iron = (u?, v2?, nu?, nv?, U?, V?) => tw(0x3a3c42, hsh(U, V, 141) < 0.15 ? 0.85 : hsh(U, V, 142) > 0.94 ? 1.25 : 1)
        lathe(8, 8, 2.2, 7.4, (z) => 4.7 * Math.sqrt(Math.max(0.1, 1 - ((z - 5.8) / 4) ** 2)), iron)
        cyl(8, 8, 4.7, 7.2, 7.8, F(0x4a4c54), (u?, v2?, nu?, nv?, U?, V?) =>
            Math.hypot(U / R - 4.7, V / R - 4.7) < 3.9 ? -1 : 0x5a5c64)
        disc(8, 8, 7.5, 4, (d?, a?, r?, q?, U?, V?) =>
            hsh(U >> 1, V >> 1, 143 + v) < 0.12 ? tw(col, 1.35) : tw(col, d > 3.2 ? 0.78 : 1), 1, 1.2)
        blob(7, 8.6, 7.8, 0.6, 0.5, F(tw(col, 1.3)))
        blob(9, 7, 7.7, 0.5, 0.4, F(tw(col, 1.3)))
        const steam = mix(col, 0xf0f2f0, 0.7)
        blob(7.5, 8.5, 10.6, 1.2, 1, F(steam))
        blob(8.6, 7.6, 13.2, 0.9, 0.8, F(tw(steam, 1.06)))
    },
    bed(v, o) {
        const c = hcol(o),
            t = hcol2(o),
            dr = (u?, v2?, nu?, nv?, U?, V?) => tw(c, [0.78, 0.95, 1.08, 0.95][U % 4] * (hsh(U, V >> 2, 151) < 0.1 ? 0.94 : 1))
        shadow(1, 1, 15, 31)
        box(1.5, 1.5, 14.5, 30.5, 1.5, 5.5, wd(152, K.woodD))
        box(2, 2, 14, 30, 5.5, 8, F(0xece6da))
        box(2.6, 2.6, 13.4, 7.5, 8, 9.8, sp(0xf4f0e8, 153))
        box(1.8, 9.5, 14.2, 30.3, 5, 8.7, cloth(c, 154), cloth(tw(c, 1.08), 155))
        box(1.8, 9.5, 14.2, 11, 8.7, 9, F(0xece6da))
        box(1.6, 29, 14.4, 30.4, 5, 8.8, F(t))
        box(1.5, 1, 14.5, 2.4, 1.5, 14, panel(K.woodD, 10))
        box(1.5, 29.5, 14.5, 31, 1.5, 10, panel(K.woodD, 10))
        for (const [x, y] of [
            [0.6, 0.6],
            [13.6, 0.6],
            [0.6, 29.6],
            [13.6, 29.6],
        ]) {
            box(x, y, x + 1.8, y + 1.8, 0, 27, wd(156, K.woodD))
        }
        // The canopy: valances round the top and curtains tied at the posts.
        box(0.6, 0.6, 15.4, 31.4, 23, 26.5, dr, cloth(tw(c, 0.8), 157))
        box(0.6, 31, 15.4, 31.4, 23, 23.6, F(t))
        box(15, 0.6, 15.4, 31.4, 23, 23.6, F(t))
        box(2.4, 0.8, 13.6, 1.3, 10, 23, dr)
        for (const [x, y] of [
            [13, 27],
            [-0.4, 27],
            [13, 1.2],
        ]) {
            box(x + 0.8, y, x + 3, y + 4, 7, 23, dr)
            box(x + 0.6, y - 0.2, x + 3.2, y + 4.2, 13, 14, F(t))
        }
    },
    trunk(v) {
        const c = [0x5a3a26, 0x6a2a22, 0x2a3a5a][v % 3]
        shadow(2, 4, 14, 12.5)
        const lth = (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 1 || V === 1 || U === NU - 2 || V === NV - 2 ? tw(c, 1.2) : tw(c, hsh(U, V, 161) < 0.15 ? 0.9 : 1)
        box(2, 4, 14, 12, 0, 6, lth)
        box(1.8, 3.8, 14.2, 12.2, 6, 8, lth, lth)
        for (const x of [4, 11]) {
            box(x, 3.7, x + 1, 12.3, 0, 8.2, F(K.brass))
        }
        box(7.2, 12.2, 8.8, 12.6, 4.6, 6.8, F(tw(K.brass, 1.1)))
        plot(8, 12.6, 5.4, 0x2a2420, 1, 1)
        for (const [x, y] of [
            [1.7, 3.7],
            [13.5, 3.7],
            [1.7, 11.5],
            [13.5, 11.5],
        ]) {
            box(x, y, x + 0.8, y + 0.8, 0, 8.2, F(tw(K.brass, 0.9)))
        }
    },
    plant(v) {
        const k = v % 3
        shadow(3, 3, 13, 13)
        pot(8, 8, 0, 4, 5.4, [0xa85a3a, 0x6a7a8a, 0x8a6a9a][(v >> 2) % 3])
        if (k === 0) {
            const lf = TX.leaf(0x3f8a3a, 171)
            foliage(8, 8, 8, 4.4, 3, lf, 3)
            foliage(6, 9.5, 11, 3.4, 3, lf, 4)
            foliage(10, 6.5, 12, 3.4, 3.2, TX.leaf(0x4f9a40, 172), 5)
            foliage(8, 8, 15, 3, 2.6, TX.leaf(0x5aa848, 173), 6)
        } else if (k === 1) {
            for (let j = 0; j < 9; j++) {
                const a = j * 0.7 + hsh(j, v, 174),
                    r = 3 + hsh(j, 1, 175) * 3,
                    h = 10 + hsh(j, 2, 175) * 10
                const end = [8 + Math.cos(a) * r, 8 + Math.sin(a) * r, h]
                tube([8 + Math.cos(a), 8 + Math.sin(a), 5.6], end, 0.9, 0.3, sp(0x3a6a3a, 176))
                plot(end[0], end[1], end[2] + 0.3, 0x9a4ab0, 1.1, 1)
            }
        } else {
            const lf = TX.leaf(0x3f7a34, 177)
            foliage(8, 8, 8, 4.2, 2.8, lf, 7)
            const pal = [0xe85a9a, 0x9a5ad0, 0xf0d050]
            for (let j = 0; j < 6; j++) {
                const a = j * 1.05,
                    r = 1.5 + (j % 2) * 1.6,
                    x = 8 + Math.cos(a) * r,
                    y = 8 + Math.sin(a) * r,
                    h = 12 + hsh(j, 3, 178) * 5
                line3([8, 8, 8], [x, y, h], 0x4a7a34, 1)
                blob(x, y, h + 0.6, 1.2, 0.9, F(pal[(j + v) % 3]))
                plot(x + 0.3, y + 0.3, h + 1.4, 0xfff0a0, 1.1, 1)
            }
        }
    },
    gbench(v) {
        shadow(1, 1, 31, 9)
        legs(1.4, 1.4, 30.6, 8.6, 7, 1.2, wd(181, K.woodD))
        box(2, 2, 30, 8, 2, 3, hw(182, K.wood))
        box(1, 1, 31, 9, 7, 9, wd(183, K.wood), (u?, v2?, nu?, nv?, U?, V?) => (hsh(U, V, 184) < 0.2 ? 0x4a3a2a : 0x3a2c22))
        box(1, 1, 31, 1.6, 9, 9.6, F(K.wood))
        box(1, 8.4, 31, 9, 9, 9.6, F(K.wood))
        // Sacks and a watering can underneath.
        blob(6, 5, 5, 2.6, 2.2, sp(0xb89a6a, 185))
        cyl(22, 5, 1.8, 3, 6, F(0x7a8a8a), F(0x5a6a6a))
        line3([23.6, 5, 4.4], [26, 5.6, 6.6], 0x7a8a8a, 1, 1)
        for (let j = 0; j < 4; j++) {
            const x = 5 + j * 7.2,
                y = 4.6 + (j % 2) * 0.8,
                k = (hsh(j, v, 186) * 3) | 0
            pot(x, y, 9.6, 1.8, 2.8)
            if (k === 0) {
                foliage(x, y, 13.6, 1.8, 1.5, TX.leaf(0x4f8a3a, 187), j)
                foliage(x, y, 15.2, 1.1, 1.2, TX.leaf(0x5aa848, 188), j + 9)
            } else if (k === 1) {
                for (let q = 0; q < 4; q++) {
                    line3([x, y, 12.4], [x + Math.cos(q * 1.6) * 1.6, y + Math.sin(q * 1.6) * 1.6, 16 + q * 0.5], 0x3a7a3a, 1, 1)
                }
            } else {
                foliage(x, y, 13.2, 1.6, 1.1, TX.leaf(0x3f7a34, 189), j)
                blob(x + 0.4, y + 0.4, 14.4, 0.8, 0.7, F([0xe85a9a, 0xf0d050, 0x9a5ad0][j % 3]))
            }
        }
    },
    telescope() {
        shadow(3, 3, 13, 13)
        const apex = [8, 8, 14]
        for (const a of [0.8, 2.9, 5]) {
            tube([8 + Math.cos(a) * 5.5, 8 + Math.sin(a) * 5.5, 0], apex, 0.45, 0.45, wd(191, K.woodD))
        }
        cyl(8, 8, 1, 13.5, 15.5, F(K.brass))
        const br = (u?, v2?, nu?, nv?, U?, V?) => (V % 9 === 0 ? 0x6a4a1a : tw(K.brass, hsh(U, V, 192) < 0.1 ? 0.9 : 1))
        tube([4, 12, 12.5], [8, 8, 16], 0.8, 1.1, br)
        tube([8, 8, 16], [13.5, 2.5, 22], 1.1, 1.7, br)
        cyl(3.8, 12.2, 0.55, 11.4, 12.4, F(0x2a2420))
    },
    armour(v) {
        shadow(2, 2, 14, 14)
        box(2.5, 2.5, 13.5, 13.5, 0, 3, cst(201), sp(tw(K.st, 1.05), 202))
        const s = sp(K.steel, 203),
            sd = sp(tw(K.steel, 0.82), 204)
        box(5.2, 6.5, 7.6, 10.5, 3, 4.2, sd)
        box(8.4, 6.5, 10.8, 10.5, 3, 4.2, sd)
        tube([6.4, 8.4, 4], [6.4, 8.4, 12.5], 1.1, 1.3, s)
        tube([9.6, 8.4, 4], [9.6, 8.4, 12.5], 1.1, 1.3, s)
        lathe(8, 8.2, 12, 20.5, (z) => 2.8 + Math.sin(((z - 12) / 8.5) * 2.4) * 0.9, s)
        box(5, 6, 11, 10.4, 11.4, 13, sd)
        blob(4.4, 8.2, 19.6, 1.9, 1.6, s)
        blob(11.6, 8.2, 19.6, 1.9, 1.6, s)
        tube([4.2, 8.4, 19], [4, 10, 12.6], 0.9, 0.9, s)
        tube([11.8, 8.4, 19], [12.2, 9.6, 13], 0.9, 0.9, s)
        blob(4, 10.2, 12.2, 1, 1, sd)
        lathe(8, 8.2, 20.5, 21.5, () => 1.2, sd)
        blob(8, 8.2, 23.6, 2.3, 2.7, s)
        line3([9.4, 10.4, 24], [10.4, 9.4, 24], 0x1a1c22, 1)
        line3([9.6, 10.6, 23.4], [10.6, 9.6, 23.4], 0x1a1c22, 1)
        blob(7.6, 7.8, 27, 0.9, 1.2, F([0xa8261e, 0x2a4c96, 0xe0b440][v % 3]))
        // A halberd.
        line3([12.4, 10, 3], [12.4, 10, 32], 0x4a3426, 1, 1)
        box(12.6, 9.6, 14.6, 10.4, 27, 30, sp(K.steel, 205))
        line3([12.4, 10, 32], [12.4, 10, 34.5], K.steel, 1, 1)
    },
    statue(v) {
        const g = 0xa9aca6,
            s = sp(g, 211)
        shadow(1.5, 1.5, 14.5, 14.5)
        box(2, 2, 14, 14, 0, 7, cst(212, 0x9aa0a6), sp(tw(g, 1.02), 213))
        box(1.5, 1.5, 14.5, 14.5, 7, 8.2, sp(tw(g, 0.95), 214))
        if (v % 2 === 0) {
            lathe(8, 8, 8.2, 23, (z) => 4.6 - (z - 8.2) * 0.17, s)
            tube([5, 9, 20], [6.6, 11.6, 15.5], 1.1, 0.9, s)
            tube([11, 7, 20], [12, 9.6, 17.5], 1.1, 0.9, s)
            blob(8, 8, 24.6, 2.1, 2.3, s)
            cone(8.9, 8.9, 1.7, 23.6, -5.5, s)
            lathe(8, 8, 26, 26.7, () => 3.6, s)
            cone(8, 8, 2.6, 26.7, 8.5, s)
            line3([12.4, 10.2, 8.2], [12.4, 10.2, 29], tw(g, 0.85), 1, 1)
            blob(12.4, 10.2, 29.6, 0.9, 0.9, s)
        } else {
            // A crouching creature with folded wings.
            blob(8, 7.4, 12.5, 4.2, 4, s)
            blob(9, 9.6, 15, 3, 4.2, s)
            blob(10.2, 10.6, 20.6, 2.4, 2.2, s)
            box(11.2, 11.6, 12.8, 13.2, 19.4, 20.8, sd(g))
            cone(9.2, 10.4, 0.8, 21.8, 2.4, s)
            cone(11, 9.6, 0.8, 21.8, 2.4, s)
            tube([10.4, 12, 8.2], [11, 12.6, 13], 0.9, 0.7, s)
            tube([6.4, 11.4, 8.2], [7, 12, 12], 0.9, 0.7, s)
            tube([4.6, 6.4, 10.5], [4, 4.6, 21], 1.8, 0.5, s)
            tube([11.4, 5, 10.5], [12.4, 3.6, 21], 1.8, 0.5, s)
        }
    },
    hourglass(v) {
        shadow(0.5, 4, 15.5, 12)
        box(0.5, 4, 15.5, 12, 0, 4, panel(K.woodD, 9), hw(221, K.wood))
        box(0.5, 4, 15.5, 12, 34, 35.5, wd(222, K.woodD), F(K.wood))
        const gem = [0xb4202a, 0xe8b828, 0x2848b0, 0x1e8a4a]
        for (let k = 0; k < 4; k++) {
            const x = 2.4 + k * 3.73,
                lvl = 6 + hsh(k, v, 223) * 11,
                up = 2 + hsh(k, v + 1, 224) * 6
            const rf = (z: number) =>
                z < 19.5 ? 1.5 : z < 21.5 ? 1.5 - (z - 19.5) * 0.5 : z < 22.5 ? 0.5 : z < 24.5 ? 0.5 + (z - 22.5) * 0.5 : 1.5
            lathe(x, 8, 4, 34, rf, (u?, v2?, nu?, nv?, U?, V?) => {
                const z = 4 + V / R
                if (z < 4 + lvl || (z > 34 - up && z > 24.5)) {
                    return tw(gem[k], hsh(U, V, 225) < 0.15 ? 1.5 : hsh(U, V, 226) < 0.3 ? 0.8 : 1)
                }
                return U % 6 === 1 ? 0xf0f8fa : 0xb8d0d8
            })
            line3([x, 8, 22], [x, 8, 4 + lvl], gem[k], 1)
            box(x - 1.7, 6.3, x + 1.7, 9.7, 4, 4.6, F(C.gold))
            box(x - 1.7, 6.3, x + 1.7, 9.7, 33.4, 34, F(C.gold))
            box(x - 0.8, 11.9, x + 0.8, 12.1, 1.4, 2.8, F(gem[k]))
        }
    },
    perch(v) {
        shadow(1, 3, 31, 13)
        box(1, 3, 31, 13, 0, 1, hw(231, K.woodD), (u?, v2?, nu?, nv?, U?, V?) =>
            hsh(U, V, 232) < 0.015 ? 0xf0f0ea : hsh(U, V, 233) < 0.25 ? 0xb89850 : 0x7a5a3a)
        const post = wd(234, K.woodD)
        box(7, 7, 9, 9, 1, 19, post)
        box(2.5, 7.4, 13.5, 8.6, 19, 20.2, hw(235, K.wood))
        box(23, 7, 25, 9, 1, 12, post)
        box(18.5, 7.4, 29.5, 8.6, 12, 13.2, hw(236, K.wood))
        const owls: [number, number, number, number, number][] = [
            [4.6, 8, 20.2, 0x8a6040, 0xc8a070],
            [11, 8, 20.2, 0xeeeeea, 0xfafaf6],
            [26.5, 8, 13.2, 0x8a8a8c, 0xb4b4b0],
        ]
        owls.forEach(([x, y, z, c, b], i) => {
            if (i === 1 && v % 3 === 2) {
                return
            }
            owl(x, y, z, c, b, 237 + i)
        })
        cyl(20, 10.5, 1.6, 1, 2.4, F(0x8a8a8c), F(0x6a6a6c))
    },
    lectern(v) {
        shadow(3, 3, 13, 13)
        box(4, 4, 12, 12, 0, 1.4, wd(241, K.woodD), hw(242, K.wood))
        box(6.8, 6.8, 9.2, 9.2, 1.4, 14, panel(K.woodD, 4))
        const a = 0.45,
            dv = [0, -Math.cos(a), Math.sin(a)],
            n = [0, Math.sin(a), Math.cos(a)]
        surf([2.5, 12.5, 13.6], [1, 0, 0], dv, 11, 10, hw(243, K.wood), 1.02)
        box(2.5, 11.8, 13.5, 13, 12.8, 14.6, F(K.woodD))
        const c = BOOK[v % BOOK.length]
        surf([3, 12 + n[1] * 0.4, 14.4 + n[2] * 0.4], [1, 0, 0], dv, 10, 8.4, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const m = NU >> 1
            if (U === 0 || U === NU - 1 || V === 0 || V === NV - 1) {
                return c
            }
            if (U === m || U === m - 1) {
                return 0xb0a080
            }
            return V % 2 === 0 && V > 2 && V < NV - 3 && U > 2 && U < NU - 3 && U !== m + 1 && U !== m - 2 && hsh(U >> 1, V, 244) < 0.8
                ? 0x8a7a68
                : 0xf0e6cc
        }, 1.08, 1)
        line3([8, 12.6, 14.2], [8.3, 13.1, 11.5], 0xa8261e, 1)
    },
    counter(v) {
        shadow(1, 1, 31, 10.5)
        box(1, 1, 31, 10, 0, 10, panel(K.woodD, 12))
        box(0.5, 0.5, 31.5, 10.8, 10, 11.2, wd(251, K.wood), hw(252, K.woodL))
        // A till, a bell, a ledger and a jar.
        box(20, 3, 27, 8, 11.2, 14.5, sp(K.brass, 253), F(tw(K.brass, 1.1)))
        surf([20, 8, 14.5], [1, 0, 0], [0, -0.6, 0.8], 7, 3, (u?, v2?, nu?, nv?, U?, V?) =>
            U % 3 === 1 && V % 2 === 1 ? 0xf0e8d0 : 0x3a3020, 1.05)
        box(21, 2.6, 26, 3, 14.5, 17, F(K.brass))
        lathe(8, 6, 11.2, 13, (z) => 1.6 * Math.sqrt(Math.max(0.05, 1 - ((z - 11.2) / 1.8) ** 2)), F(C.gold))
        plot(8, 6, 13.3, C.gold, 1.2, 1)
        flatBook(11.5, 3.5, 17, 8.5, 11.2, 1, BOOK[v % BOOK.length])
        jar(3.6, 5.5, 11.2, 1.6, 3.6, 0xe86a9a, 254)
    },
    sweets(v) {
        shadow(1, 3, 31, 14)
        const paint = [0x6a9a8a, 0xc06a7a, 0x8a6aa0][v % 3]
        box(1, 3, 31, 14, 0, 7, panel(paint, 10), hw(261, tw(paint, 1.1)))
        box(1, 3, 31, 9, 7, 11, panel(paint, 10), hw(262, tw(paint, 1.1)))
        box(1, 3, 31, 5.4, 11, 15, panel(paint, 10), hw(263, tw(paint, 1.1)))
        const CANDY = [0xe86a9a, 0x6ad0b0, 0xf0d050, 0x9a5ad0, 0xf08a3a, 0xd03a3a, 0x6a3a22, 0x5aa0e0]
        const candyJar = (x, y, z, r, h, s) => {
            lathe(x, y, z, z + h, () => r, (u?, v2?, nu?, nv?, U?, V?) =>
                V > h * R - 2 ? 0xc4d6da : CANDY[(hsh(U >> 1, V >> 1, s) * CANDY.length) | 0])
            cyl(x, y, r * 0.8, z + h, z + h + 0.8, F(CANDY[s % CANDY.length]))
            plot(x + r * Math.cos(2.2), y + r * Math.sin(2.2), z + h * 0.6, 0xf4fbff, 1.1, 0.5)
        }
        for (let k = 0; k < 5; k++) {
            candyJar(4 + k * 6, 11.5, 7, 1.8, 3.2, 264 + k + v)
        }
        for (let k = 0; k < 4; k++) {
            const x = 3 + k * 7.2,
                c = CANDY[(k * 3 + v) % CANDY.length],
                c2 = CANDY[(k * 5 + 2 + v) % CANDY.length]
            box(x, 6, x + 5, 8.6, 11, 13, TX.stripe(c, c2), F(tw(c, 1.1)))
        }
        for (let k = 0; k < 4; k++) {
            candyJar(4.5 + k * 7.5, 3.6, 15, 1.4, 4, 270 + k + v)
        }
        for (const [x, c] of [
            [8, 0xe86a9a],
            [16.5, 0x6ad0b0],
            [24, 0xf0d050],
        ] as [number, number][]) {
            line3([x, 4.4, 15], [x, 4.4, 22], 0xf0f0ea, 1)
            for (let a = 0; a < 6.28; a += 0.2) {
                for (let r = 0; r < 1.7; r += 0.25) {
                    plot(x + Math.cos(a) * r, 4.4, 22.4 + Math.sin(a) * r, ((a * 2 + r * 3) | 0) % 2 ? c : 0xfaf6f0, LL, 0.5)
                }
            }
        }
    },
    barrel(v) {
        shadow(3, 3, 13, 13)
        const c = v % 2 ? 0x7a5634 : C.wood
        lathe(8, 8, 0, 12, (z) => 4.2 + Math.sin((z / 12) * Math.PI) * 0.8, (u?, v2?, nu?, nv?, U?, V?) =>
            V === 3 || V === 4 || V === 19 || V === 20 ? 0x3a3f47 : tw(c, (U % 4 === 0 ? 0.78 : 1) * (hsh(U >> 2, V >> 3, 281) < 0.3 ? 0.9 : 1)))
        disc(8, 8, 12, 4.2, (d?) => (d > 3.6 ? tw(c, 0.8) : tw(c, 1.05)))
    },
    crate(v) {
        shadow(2.5, 2.5, 13.5, 13.5)
        const c = 0x9a7448
        const ct = (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            if (U < 2 || V < 2 || U >= NU - 2 || V >= NV - 2) {
                return tw(c, U < 1 || V < 1 ? 0.75 : 0.88)
            }
            const dg = Math.abs(U - 2 - ((V - 2) * (NU - 4)) / (NV - 4))
            if (dg < 1.6) {
                return tw(c, dg < 1 ? 0.95 : 0.7)
            }
            return TX.hplank(tw(c, 1.08), 291 + v)(u, v2, nu, nv, U, V)
        }
        box(2.5, 2.5, 13.5, 13.5, 0, 10, ct, ct)
    },
    books(v) {
        const n = 3 + (v % 3)
        for (let k = 0; k < n; k++) {
            const dx = (hsh(k, v, 301) - 0.5) * 2,
                dy = (hsh(k, v, 302) - 0.5) * 2,
                w = 7 + hsh(k, 3, 303) * 2.5,
                d = 5 + hsh(k, 4, 303) * 1.5,
                swap2 = k % 2
            const x0 = 7 + dx - (swap2 ? d : w) / 2,
                y0 = 6.5 + dy - (swap2 ? w : d) / 2
            flatBook(x0, y0, x0 + (swap2 ? d : w), y0 + (swap2 ? w : d), k * 1.2, 1.2, BOOK[(k * 3 + v) % BOOK.length])
        }
        // An open book beside the pile.
        surf([5, 11, 0.1], [1, 0, 0], [0, 1, 0], 8, 4.5, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === NU >> 1 ? 0xb0a080 : V % 2 === 1 && U % 6 > 0 && V < NV - 1 && V > 0 ? 0x9a8a78 : 0xf0e6cc, 1.05)
    },
    candles(v, o) {
        shadow(4, 4, 12, 12)
        const ir = 0x46484e
        for (const a of [0.8, 2.9, 5]) {
            line3([8, 8, 3], [8 + Math.cos(a) * 4, 8 + Math.sin(a) * 4, 0], ir, 1, 1)
        }
        cyl(8, 8, 0.6, 2, 24, F(ir))
        lathe(8, 8, 23, 24.6, (z) => 1 + (z - 23) * 2.3, F(ir), F(tw(ir, 1.2)))
        line3([4, 8, 24.6], [12, 8, 24.6], ir, 1, 1)
        line3([8, 4, 24.6], [8, 12, 24.6], ir, 1, 1)
        const on = o.lit !== false
        for (const [x, y, h] of [
            [8, 8, 5],
            [4.5, 8, 3.4],
            [11.5, 8, 3.8],
            [8, 4.5, 3],
            [8, 11.5, 3.6],
        ]) {
            cyl(x, y, 0.7, 24.6, 25.1, F(ir))
            candle(x, y, 25.1, h, on)
        }
    },
    tree(v) {
        const k = v % 3
        shadow(2, 2, 14, 14)
        lathe(8, 8, 0, 22, (z) => 1.9 + Math.max(0, 1.5 - z * 0.45), wd(311, C.bark))
        tube([8, 8, 13], [3.6, 10.4, 21], 0.9, 0.5, wd(312, C.bark))
        tube([8, 8, 15], [12.6, 5.6, 22], 0.9, 0.5, wd(312, C.bark))
        const pal = k === 2 ? [0xc9772a, 0xd9a02a, 0xb5482a] : k === 1 ? [0x3f7a3a, 0x58923e, 0x2f6a34] : [C.leaf, 0x4c9a40, 0x2f6a34]
        foliage(8, 8, 30, 7.3, 8.6, TX.leaf(pal[0], 313 + v), 11 + v)
        foliage(4.4, 10.6, 22, 4.2, 3.8, TX.leaf(pal[2], 314 + v), 12 + v)
        foliage(11.6, 5.4, 23.5, 4.2, 4, TX.leaf(pal[1], 315 + v), 13 + v)
        foliage(9.6, 10, 24.5, 4, 3.6, TX.leaf(pal[0], 318 + v), 16 + v)
        foliage(8.6, 8.6, 38, 4.8, 4.2, TX.leaf(pal[1], 316 + v), 14 + v)
        if (k === 1) {
            foliage(5, 5.6, 34, 3.6, 3.4, TX.leaf(pal[1], 317), 15)
        }
    },
    pine(v) {
        const s = 1 + (v % 3) * 0.08,
            c = v % 2 ? 0x2b5a3c : C.pine,
            tx = TX.leaf(c, 321 + v)
        shadow(1.5, 1.5, 14.5, 14.5)
        box(7, 7, 9, 9, 0, 8, wd(322, C.bark))
        pineTier(8, 8, 7.5, 5, 16 * s, tx, 1 + v)
        pineTier(8, 8, 6.1, 14 * s, 15 * s, tx, 3 + v)
        pineTier(8, 8, 4.6, 23 * s, 13 * s, tx, 5 + v)
        pineTier(8, 8, 3, 31 * s, 12 * s, tx, 7 + v)
    },
    bush(v) {
        const k = v % 3
        shadow(2, 2, 14, 14)
        const lf = TX.leaf(k === 1 ? 0x3a6a34 : C.leaf, 331 + v)
        foliage(8, 8, 5, 5.6, 4.6, lf, 21 + v)
        foliage(5, 10, 4, 3.4, 3.2, TX.leaf(0x4c9a40, 332), 22 + v)
        foliage(11, 6, 6.5, 3.4, 3.2, TX.leaf(0x4c9a40, 333), 23 + v)
        if (k > 0) {
            blob(8, 8, 5.2, 5.8, 4.8, (u?, v2?, nu?, nv?, U?, V?) =>
                hsh(U >> 1, V >> 1, 334 + v) < 0.1 ? (k === 1 ? 0xc82a2a : 0xf4e6f0) : -1)
        }
    },
    rock(v) {
        const g = [0x8c8b83, 0x8a8478, 0x828690][v % 3]
        shadow(2, 2, 14, 14)
        if (v % 3 === 0) {
            chunk(7, 7.5, 0, 5.4, 5.6, g, 340)
            chunk(11.8, 11.6, 0, 2.8, 2.6, tw(g, 1.05), 341, 0.2)
        } else if (v % 3 === 1) {
            chunk(7, 7, 0, 4.2, 9, g, 342, 0.25)
            chunk(11, 11.4, 0, 3, 3.2, tw(g, 1.04), 343)
        } else {
            chunk(8, 8, 0, 6, 4.6, g, 344, 0.45)
            chunk(3.6, 12.2, 0, 2.2, 2, tw(g, 1.05), 345, 0.2)
        }
    },
    flowers(v) {
        const pal = [
            [0xe85a9a, 0xf4f0f0, 0xf0d050],
            [0x9a5ad0, 0x5a8ae0, 0xf4f0f0],
            [0xf08a3a, 0xd03a3a, 0xf0d050],
        ][v % 3]
        for (let k = 0; k < 9; k++) {
            const x = 3 + (k % 3) * 5 + (hsh(k, v, 351) - 0.5) * 2.4,
                y = 3 + ((k / 3) | 0) * 5 + (hsh(k, v, 352) - 0.5) * 2.4
            foliage(x, y, 1, 2, 1.3, TX.leaf(k % 2 ? 0x4c9a40 : C.leaf, 353), k)
            for (let j = 0; j < 2; j++) {
                const c = pal[(k + j) % 3],
                    fx = x + (j ? 0.9 : -0.6),
                    fy = y + (j ? -0.6 : 0.9),
                    h = 2.6 + hsh(k, j, 354) * 1.8
                line3([fx, fy, 1.5], [fx, fy, h], 0x3a7a34, 1)
                blob(fx, fy, h + 0.4, 0.75, 0.5, F(c))
                plot(fx + 0.2, fy + 0.2, h + 0.9, 0xfff0a0, 1.1, 1)
            }
        }
    },
    pumpkin(v) {
        shadow(1.5, 1.5, 14.5, 14.5)
        const lf = TX.leaf(0x3f7a34, 361)
        foliage(2.6, 12.6, 0.8, 2.4, 0.9, lf, 31)
        foliage(13, 3.6, 0.8, 2.2, 0.8, lf, 32)
        foliage(13.4, 12, 0.8, 2, 0.8, lf, 33)
        const c = v % 2 ? 0xd8701a : 0xe07a1e
        blob(8, 8, 5.6, 6.6, 5.6, (u?, v2?, nu?, nv?, U?, V?) =>
            tw(c, U % 7 === 0 ? 0.74 : U % 7 === 1 || U % 7 === 6 ? 0.9 : hsh(U, V, 362) < 0.1 ? 0.94 : 1))
        tube([8, 8, 10.6], [8.6, 7.6, 13], 0.8, 0.6, sp(0x5a6a2a, 363))
        line3([8.6, 7.6, 12.6], [11, 9, 12], 0x4a7a34, 1, 1)
        foliage(11.4, 9.2, 12, 1.4, 0.7, lf, 34)
    },
    xmas(v, o) {
        shadow(1.5, 1.5, 14.5, 14.5)
        lathe(8, 8, 0, 4.5, (z) => 3.4 + z * 0.15, (u?, v2?, nu?, nv?, U?, V?) => (V === 5 || V === 6 ? C.gold : 0xa8261e))
        const LIGHTS = [0xff6a5a, 0xffd860, 0x6ab0ff, 0xfff4e0, 0x8aff8a],
            on = o.lit !== false
        const tx = (u?, v2?, nu?, nv?, U?, V?) => {
            if (on && hsh(U, V, 371 + v) < 0.035) {
                return LIGHTS[(hsh(U, V, 372) * 5) | 0]
            }
            return TX.leaf(C.pine, 373)(u, v2, nu, nv, U, V)
        }
        const tiers = [
            [7.4, 4.5, 15],
            [6, 13, 14],
            [4.5, 21.5, 13],
            [3, 30, 12],
        ]
        tiers.forEach(([r, z, h], i) => pineTier(8, 8, r, z, h, tx, 11 + i))
        const BALL = [0xc8302a, C.gold, 0x3a6ac0, 0xd8d8e0]
        tiers.forEach(([r, z], i) => {
            for (let j = 0; j < 4; j++) {
                const a = 0.1 + j * 0.55 + i * 0.3
                blob(8 + Math.cos(a) * r * 0.82, 8 + Math.sin(a) * r * 0.82, z + 1.2, 0.85, 0.85, F(BALL[(i + j) % 4]))
            }
        })
        for (let k = 0; k < 5; k++) {
            const a = (k / 5) * 6.283
            line3([8, 8, 42.5], [8 + Math.cos(a) * 1.6, 8 + Math.sin(a) * 0.8, 42.5 + Math.sin(a) * 1.6], C.gold, 1.15, 1)
        }
        blob(8, 8, 42.5, 0.8, 0.8, F(0xffe080))
    },
    fence(v) {
        shadow(0, 7, 16, 9)
        const p = wd(381, K.woodD)
        for (const x of [0.6, 14]) {
            box(x, 7.2, x + 1.5, 8.8, 0, 11, p)
            pyramid(x, 7.2, x + 1.5, 8.8, 11, 1.4, F(K.woodD))
        }
        box(0, 7.6, 16, 8.4, 3.5, 5, hw(382, K.wood))
        box(0, 7.6, 16, 8.4, 7.5, 9, hw(383, K.wood))
    },
    lamp(v, o) {
        const ir = 0x3a3c44,
            on = o.lit !== false
        shadow(5.5, 5.5, 10.5, 10.5)
        box(5.5, 5.5, 10.5, 10.5, 0, 1.4, sp(ir, 391))
        lathe(8, 8, 1.4, 4, (z) => 1.6 - (z - 1.4) * 0.3, F(ir))
        cyl(8, 8, 0.7, 4, 34, F(ir))
        box(5.4, 5.4, 10.6, 10.6, 33.4, 34.4, F(ir))
        const glass = (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            if (U < 1 || U >= NU - 1 || V < 1 || V >= NV - 1) {
                return ir
            }
            if (!on) {
                return 0x2a323e
            }
            return Math.abs(U - NU / 2) < 2 && V < NV * 0.6 ? 0xffe6a0 : 0xf0b54c
        }
        box(5.8, 5.8, 10.2, 10.2, 34.4, 40, glass)
        pyramid(5, 5, 11, 11, 40, 3, F(ir))
        line3([8, 8, 42.6], [8, 8, 44], ir, 1, 1)
    },
    hoop() {
        shadow(5, 5, 11, 11)
        const g = 0xd4a83a
        lathe(8, 8, 0, 3, (z) => 3 - z * 0.6, sp(0x6a6a70, 401), F(0x7a7a80))
        cyl(8, 8, 0.8, 3, 55, (u?, v2?, nu?, nv?, U?, V?) => (V % 20 < 2 ? tw(g, 0.8) : g))
        ring(8, 8, 62, 7, g, 'x', 1.2)
    },
    stand(v, o) {
        const c = hcol(o),
            t = hcol2(o)
        shadow(0, 0, 48, 16)
        const tier = hw(411, K.wood),
            side = wd(412, K.woodD)
        box(0, 11, 48, 16, 0, 4, side, tier)
        box(0, 6, 48, 11, 0, 8, side, tier)
        box(0, 1.5, 48, 6, 0, 12, side, tier)
        // Back wall with house cloth, side walls and a canopy.
        box(0, 0, 48, 1.5, 0, 32, wd(413, K.woodD))
        surf([1.5, 1.55, 12], [1, 0, 0], [0, 0, 1], 45, 19, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const k = (U / 15) | 0
            if (V >= NV - 3) {
                return t
            }
            if (U % 15 === 0) {
                return tw(c, 0.7)
            }
            return V < 3 + Math.abs(((U % 15) - 7.5) * 0.4) ? -1 : k % 2 ? c : tw(c, 0.92)
        }, LL, 0.5)
        for (const x of [0, 46.5]) {
            box(x, 0, x + 1.5, 16, 0, 4.6, side)
            box(x, 0, x + 1.5, 11, 4.6, 8.6, side)
            box(x, 0, x + 1.5, 6, 8.6, 12.6, side)
            box(x, 0, x + 1.5, 1.5, 12.6, 32, side)
        }
        box(-0.5, 0, 48.5, 7, 32, 33.2, wd(414, K.woodD), (u?, v2?, nu?, nv?, U?) => (((U / 10) | 0) % 2 ? c : t))
        for (let x = 0; x < 48; x += 4) {
            surf([x, 7, 30.5], [1, 0, 0], [0, 0, 1], 4, 1.6, (u?, v2?, nu?, nv?, U?, V?, NU?) =>
                V < Math.abs(U - (NU - 1) / 2) * 0.8 ? -1 : ((x / 4) | 0) % 2 ? c : t, LL, 0.5)
        }
        for (const x of [4, 24, 44]) {
            line3([x, 3, 33.2], [x, 3, 38], 0x3a3030, 1)
            for (let u = 0; u < 4.5; u += SS) {
                for (let w = 0; w < 2.2 * (1 - u / 4.5); w += SS) {
                    plot(x + 0.3 + u, 3, 37.8 - w, c, w < 0.3 ? 1.05 : LL, 0.3)
                }
            }
        }
    },
    hut(v, o) {
        const night = !!o.night
        shadow(3, 3, 45, 45)
        const st = cst(421, 0x8a8276)
        cyl(24, 24, 16, 0, 24, st)
        const cylPatch = (a, z0, w, h, tex) => {
            const r = 16,
                NU = Math.ceil(w * R - 0.01),
                NV = Math.ceil(h * R - 0.01)
            for (let u = SS / 2; u < w; u += SS) {
                const b = a + (w / 2 - u) / r,
                    x = 24 + (r + 0.06) * Math.cos(b),
                    y = 24 + (r + 0.06) * Math.sin(b),
                    l = cylLight(b)
                for (let q = SS / 2; q < h; q += SS) {
                    plot(x, y, z0 + q, tex(u | 0, q | 0, 0, 0, (u * R) | 0, (q * R) | 0, NU, NV), l, 0.5)
                }
            }
        }
        cylPatch(0.785, 0, 10, 19, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) => {
            const a = archAt(U, V, NU, NV)
            if (!a) {
                return -1
            }
            if (a === 1) {
                return K.frame
            }
            if (V === 6 || V === NV - 10) {
                return K.iron
            }
            return tw(0x6a4a2a, (U % 3 ? 1 : 0.8) * (hsh(U, V >> 1, 63) < 0.15 ? 0.9 : 1))
        })
        const win = TX.win(night)
        cylPatch(0.0, 10, 5, 6, win)
        cylPatch(1.6, 10, 5, 6, win)
        disc(37.5, 37.5, 0.3, 4, sp(K.sill, 422), 1)
        cone(24, 24, 19.6, 22.5, 20, TX.shingle(0x4a3a30, 423))
        box(7, 18, 14, 25, 0, 46, cst(424, 0x7a7268))
        box(6.6, 17.6, 14.4, 25.4, 46, 47.5, cst(425, 0x6a645c), F(0x2a2420))
        smoke(10.5, 21.5, 47.5)
        // A woodpile and pumpkins.
        box(4, 30, 10, 38, 0, 4, TX.logs(C.wood), F(0xc49a62))
        blob(41, 37, 2.6, 3.2, 2.6, F(0xe07a1e))
        blob(37.5, 42, 1.8, 2.2, 1.8, F(0xe07a1e))
    },
    boat(v) {
        const c = v % 2 ? 0x7a5634 : C.wood,
            hw2 = (y: number) => 6 * Math.sqrt(Math.max(0, 1 - ((y - 14) / 17) ** 2)),
            top = (y: number) => 5 + 1.6 * ((y - 14) / 17) ** 2
        const pl = (z: number, y: number, s: number) => tw(c, ((z * 2) | 0) % 3 === 0 ? 0.8 : hsh(y | 0, (z * 2) | 0, s) < 0.2 ? 0.92 : 1)
        for (let y = 1; y < 31; y += SS) {
            const H = top(y),
                d = (hw2(y + 0.25) - hw2(y - 0.25)) * 2
            for (let z = 0; z < H; z += SS) {
                const k = 0.55 + (0.45 * z) / H,
                    w = hw2(y) * k
                // The near side shows its outside, the far side its inside.
                const nl = Math.hypot(1, d)
                plot(8 + w, y, z, pl(z, y, 431), lit(1 / nl, -d / nl, 0))
                plot(8 - w, y, z, tw(pl(z, y, 432), 0.82), d > 1 ? lit(-1 / nl, d / nl, 0) : lit(1, 0, 0))
            }
            const w = hw2(y)
            plot(8 + w, y, H, tw(c, 1.2), 1.1, 0.2)
            plot(8 - w, y, H, tw(c, 1.2), 1.1, 0.2)
            for (let x = -w * 0.6; x < w * 0.6; x += SS) {
                plot(8 + x, y, 0.8, tw(c, ((x + 8) | 0) % 2 ? 0.66 : 0.6), 1)
            }
        }
        // The flat stern.
        for (let x = -hw2(1); x < hw2(1); x += SS) {
            for (let z = 0; z < top(1); z += SS) {
                if (Math.abs(x) < hw2(1) * (0.55 + (0.45 * z) / top(1))) {
                    plot(8 + x, 1, z, tw(pl(z, x + 8, 433), 0.9), LL)
                }
            }
        }
        for (const y of [8, 19]) {
            const w = hw2(y + 1) * 0.95
            box(8 - w, y, 8 + w, y + 2, 3.6, 4.2, hw(434, K.woodL))
        }
        // A lantern on a hook at the bow.
        line3([8, 28, 5.6], [8, 29.6, 11], K.iron, 1, 1)
        box(7.2, 29.2, 8.8, 30.8, 8, 10.4, (u?, v2?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || U === NU - 1 || V === 0 || V === NV - 1 ? K.iron : 0xffd070)
    },
    broom(v) {
        shadow(1, 5, 15, 12)
        box(1.5, 5.6, 3, 7.1, 0, 26, wd(441, K.woodD))
        box(13, 5.6, 14.5, 7.1, 0, 26, wd(441, K.woodD))
        box(1, 5.8, 15, 6.9, 22, 23.4, hw(442, K.wood))
        box(1, 5.8, 15, 6.9, 2, 3, hw(443, K.wood))
        const n = 2 + (v % 2),
            hcs = [0x6a4a2e, 0x8a5a32, 0x4a3426]
        for (let k = 0; k < n; k++) {
            const x = 4.6 + k * (n === 2 ? 6.4 : 3.4)
            const straw = (u?, v2?, nu?, nv?, U?, V?) => tw(0xc8a050, U % 3 === 0 ? 0.78 : hsh(U, V, 444 + k) < 0.2 ? 0.9 : 1)
            tube([x + 0.4, 11.4, 0.3], [x, 10.4, 7], 2.1, 0.7, straw)
            tube([x - 0.05, 10.3, 6.6], [x - 0.15, 10.1, 7.8], 0.8, 0.8, F(0x6a6a70))
            tube([x, 10.2, 7.4], [x - 0.6, 6, 27], 0.45, 0.45, wd(445, hcs[k % 3]))
        }
    },
    stairs(v) {
        shadow(0, 0, 32, 32)
        const n = 8,
            rise = 26 / n,
            run = 32 / n
        for (let k = n - 1; k >= 0; k--) {
            const x0 = 32 - (k + 1) * run,
                x1 = 32 - k * run,
                z = (k + 1) * rise
            box(x0, 3, x1, 29, 0, z, cst(451 + k), (u?, v2?, nu?, nv?, U?, V?) =>
                U >= NUs(run) - 1 ? tw(K.sill, 1.05) : sp(tw(K.st, 1.06), 452)(u, v2, nu, nv, U, V))
            box(x0, 0, x1, 3, 0, z + 1.5, cst(453, K.st2), sp(K.st2, 454))
            box(x0, 29, x1, 32, 0, z + 1, cst(455, K.st2), sp(K.st2, 456))
            const bx = (x0 + x1) / 2
            box(bx - 0.5, 30, bx + 0.5, 31, z + 1, z + 9, F(tw(K.st, 1.05)))
        }
        line3([32, 30.5, rise + 9.6], [0, 30.5, 26 + 9.6], 0x4a3426, 1, 1)
        line3([32, 31, rise + 9.6], [0, 31, 26 + 9.6], 0x5a4030, 1, 1)
        box(28.5, 28.5, 32, 32, 0, 14, cst(457, K.st2), sp(K.st2, 458))
        blob(30.25, 30.25, 15.4, 1.6, 1.6, sp(K.st, 459))
    },
    pillar(v) {
        shadow(1.5, 1.5, 14.5, 14.5)
        box(1.5, 1.5, 14.5, 14.5, 0, 2.5, cst(461), sp(tw(K.st, 0.95), 462))
        box(2.5, 2.5, 13.5, 13.5, 2.5, 4.5, cst(463), sp(tw(K.st, 0.95), 464))
        cyl(8, 8, 3.8, 4.5, 53, (u?, v2?, nu?, nv?, U?, V?) =>
            U % 5 === 0 ? tw(K.st, 0.82) : tw(K.st, hsh(U, V >> 2, 465) < 0.12 ? 0.9 : 1))
        box(2.5, 2.5, 13.5, 13.5, 53, 55.5, cst(466), sp(tw(K.st, 0.95), 467))
        box(1.2, 1.2, 14.8, 14.8, 55.5, 59, cst(468, K.st2), sp(K.st2, 469))
    },
}
const NUs = (w: number) => Math.ceil(w * R - 0.01)
function ctop(s: number) {
    return sp(tw(K.st, 0.9), s)
}
function sd(c: number) {
    return F(tw(c, 0.85))
}

/* ---------- sprites ---------- */
const cache = new Map<string, PropSpr>()
/** kind: a key of PROPS. v: a variant number (use it for small random changes). o: options. */
export function propSprite(kind: string, v = 0, o: PropOpt = {}): PropSpr {
    const key = kind + '|' + v + '|' + JSON.stringify(o)
    const got = cache.get(key)
    if (got) {
        return got
    }
    const d = PROPS[kind] || PROPS.crate,
        rec = RECIPES[kind] || RECIPES.crate,
        sw = o.side === 'w',
        W = d.w * 16,
        D = d.h * 16,
        fx = sw ? D : W,
        fy = sw ? W : D,
        M = 8,
        HM = 100
    Canvas((fx + fy) * R + 2 * M, ((fx + fy) / 2 + HM) * R + 2 * M, fy * R + M, HM * R + M)
    const cur = curCanvas()
    cur.swap = sw
    rec(v | 0, o)
    // Crop to what was drawn.
    const w = cur.w,
        h = cur.h,
        px = cur.px
    let x0 = w,
        y0 = h,
        x1 = -1,
        y1 = -1
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (px[(x + y * w) * 4 + 3]) {
                if (x < x0) x0 = x
                if (x > x1) x1 = x
                if (y < y0) y0 = y
                if (y > y1) y1 = y
            }
        }
    }
    const ox = cur.ox,
        oy = cur.oy,
        full = finish().parts[0].cv
    if (x1 < 0) {
        x0 = y0 = 0
        x1 = y1 = 0
    }
    const cv = document.createElement('canvas')
    cv.width = x1 - x0 + 1
    cv.height = y1 - y0 + 1
    cv.getContext('2d')!.drawImage(full, -x0, -y0)
    const s = { cv, ox: ox - x0, oy: oy - y0 }
    cache.set(key, s)
    return s
}
