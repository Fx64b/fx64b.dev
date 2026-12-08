/* Sprites for Hogwarts: the castle kit (cool grey-blue stone, dark slate,
   tall thin spires, lit arched windows), the Hogsmeade kit (crooked cottages
   under steep dark roofs, warm windows) and the grounds. Composed from the
   same primitives as the buildings in sprites.ts.
   sprites.ts imports hpRecipe and hpUnit, and this file imports its helpers:
   the cycle is fine as long as nothing here uses them at module top level. */
import { FCOL } from './config'
import { C, hsh, tw } from './noise'
import {
    LL,
    LR,
    R,
    SS,
    TX,
    blob,
    box,
    cone,
    cyl,
    cylLight,
    flag,
    foliage,
    gable,
    line3,
    plot,
    pyramid,
    quant,
    shadow,
    surf,
} from './sprites'
import { GV } from './vars'

/* House colours: Gryffindor, Hufflepuff, Ravenclaw, Slytherin. */
export const HOUSE = [0xa8261e, 0xe2b02a, 0x2a4c96, 0x24704a]
export const HOUSE2 = [0xe0b440, 0x24201c, 0xb4793a, 0xc4ccd4]

const K = {
    st: 0x8c96a3,
    st2: 0x6c7583,
    sl: 0x39414f,
    frame: 0x40454f,
    sill: 0xa4aab2,
    iron: 0x3a3c44,
    // Hogsmeade
    rub: 0x80796c,
    plas: 0xcdbf9e,
    beam: 0x2f2319,
    roof: 0x3a3742,
    roof2: 0x463a33,
}

/* ---------- textures ---------- */
const cst = (s?) => TX.stone(K.st, s)
const cst2 = (s?) => TX.stone(K.st2, s)
const ctop = (s?) => TX.speck(tw(K.st, 0.9), s)
const slate = (s?) => TX.shingle(K.sl, s)

/* Where a texel falls in a window with a round top: 0 outside (the wall
   shows), 1 on the frame, 2 inside. */
function archAt(U?, V?, NU?, NV?) {
    const hw = NU / 2,
        cx = (NU - 1) / 2,
        sp = NV - hw
    const out = (x?, y?) =>
        y >= sp &&
        (x - cx) * (x - cx) + (y - sp + 0.5) * (y - sp + 0.5) > hw * hw + 0.01
    if (out(U, V)) {
        return 0
    }
    return U === 0 || U === NU - 1 || V === 0 || out(U, V + 1) ? 1 : 2
}
/* A tall window with a round top. lit: warm light; glass: its colour when
   dark. */
export const arch = (lit?, glass?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
    const a = archAt(U, V, NU, NV)
    if (!a) {
        return -1
    }
    if (a === 1) {
        return V === 0 ? K.sill : K.frame
    }
    if ((NU >= 6 && U === NU >> 1) || (NV >= 12 && V === ((NV * 0.42) | 0))) {
        return lit ? 0x6a4a2a : K.frame
    }
    if (lit) {
        const cx = (NU - 1) / 2
        return V >= NV - NU / 2
            ? 0xe39a3e
            : Math.abs(U - cx) < 1 && V < NV * 0.5
              ? 0xffe2a0
              : 0xf0b54c
    }
    if (glass) {
        return U === 1 && V === NV - 3 ? tw(glass, 1.15) : glass
    }
    return U === 1 && V === NV - 3 ? 0x6a8296 : 0x28313e
}
/* A door with a round top, planks and iron bands. */
export const adoor = (c?, glow?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
    const a = archAt(U, V, NU, NV)
    if (!a) {
        return -1
    }
    if (a === 1) {
        return V === 0 ? K.sill : K.frame
    }
    if (glow) {
        return V < NV * 0.4 ? glow : tw(glow, 0.7)
    }
    if (V === 2 || V === NV - 5) {
        return U % 3 === 1 ? 0x77777c : K.iron
    }
    if (U === NU - 3 && V === ((NV * 0.42) | 0)) {
        return C.gold
    }
    return tw(
        c || C.woodD,
        (U % 2 ? 1 : 0.82) * (hsh(U, V, 63) < 0.15 ? 0.9 : 1)
    )
}
/* A round window of coloured glass. */
const rose = (lit?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
    const cx = (NU - 1) / 2,
        cy = (NV - 1) / 2,
        r = Math.min(NU, NV) / 2,
        d = Math.hypot(U - cx, V - cy)
    if (d > r) {
        return -1
    }
    if (d > r - 1) {
        return K.frame
    }
    if (!lit) {
        return 0x2a3442
    }
    if (d < 1) {
        return 0xffe6a0
    }
    const s = ((Math.atan2(V - cy, U - cx) * 4) / Math.PI + 8) | 0
    return [0xe9b949, 0xc8503a, 0x4f8fd0, 0xf0b54c][s % 4]
}
/* A hanging banner, pointed at the foot. */
const banner = (col?, trim?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
    const cx = (NU - 1) / 2
    if (V < Math.abs(U - cx) * 0.9) {
        return -1
    }
    if (V === NV - 1) {
        return 0x3a2a1c
    }
    if (U === 0 || U === NU - 1) {
        return trim
    }
    if (
        V >= ((NV * 0.45) | 0) &&
        V <= ((NV * 0.62) | 0) &&
        Math.abs(U - cx) < NU / 2 - 1.5
    ) {
        return trim
    }
    return tw(col, U === 1 ? 1.1 : V % 5 === 0 ? 0.92 : 1)
}
/* Small panes in a wooden frame, for Hogsmeade shops. fill gives the colour
   behind the glass. */
const shopWin = (fill?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
    if (U === 0 || U === NU - 1 || V === NV - 1) {
        return K.beam
    }
    if (V === 0) {
        return 0x6a5a48
    }
    if (U % 4 === 0 || V % 4 === 0) {
        return 0x4a3828
    }
    return fill(U, V, NU, NV)
}
const warm = (U?, V?) => (hsh(U, V, 300) < 0.2 ? 0xffe6a0 : 0xf0b54c)
const rubble = (c?, s?) => TX.stone(c || K.rub, s)
const roofT = (c?, s?) => TX.shingle(c || K.roof, s)

/* ---------- shapes ---------- */
/* Paint a texture on a round wall: centred at angle a, w wide, h high. */
export function cylPatch(cx?, cy?, r?, a?, z0?, w?, h?, tex?) {
    const NU = Math.ceil(w * R - 0.01),
        NV = Math.ceil(h * R - 0.01)
    for (let u = SS / 2; u < w; u += SS) {
        const b = a + (w / 2 - u) / r,
            x = cx + (r + 0.06) * Math.cos(b),
            y = cy + (r + 0.06) * Math.sin(b),
            l = cylLight(b)
        for (let v = SS / 2; v < h; v += SS) {
            plot(
                x,
                y,
                z0 + v,
                tex(
                    u | 0,
                    v | 0,
                    Math.ceil(w),
                    Math.ceil(h),
                    (u * R) | 0,
                    (v * R) | 0,
                    NU,
                    NV
                ),
                l,
                0.5
            )
        }
    }
}
/* A thin spire with an iron or gold point. */
function spire(cx?, cy?, r?, z0?, h?, tex?, fin?) {
    cone(cx, cy, r, z0, h, tex)
    line3([cx, cy, z0 + h - 0.6], [cx, cy, z0 + h + 2.4], fin || 0x8a909a, 1)
    plot(cx, cy, z0 + h + 2.6, tw(fin || 0x8a909a, 1.3), 1, 0.3)
}
/* A round castle tower: shaft, a ring of corbels and a conical slate spire. */
function rtower(cx?, cy?, r?, H?, sh?, s?, roof?, ring?) {
    cyl(cx, cy, r, 0, H, cst(s), ctop(s + 1))
    cyl(cx, cy, r + 0.6, H, H + 1.4, ring || cst2(s + 2), ctop(s + 1))
    spire(cx, cy, r + 1.1, H + 1.4, sh, roof || slate(s + 3))
}
/* A small pennant on a short pole. */
function pennant(x?, y?, z?, col?, f?) {
    line3([x, y, z], [x, y, z + 3.4], 0x3a3030, 1)
    for (let u = 0; u < 3.6; u += SS) {
        const w = Math.round(Math.sin(u * 1.4 + (f || 0) * 2.4) * 0.35 * R) / R
        for (let v = 0; v < 1.6 * (1 - u / 3.6); v += SS) {
            plot(x + 0.3 + u, y, z + 3.2 - v + w, col, v < 0.3 ? 1.05 : LL, 0.3)
        }
    }
}
/* A ring in a vertical plane: along x (ax 'x') or along y. */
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
/* Smoke: three small puffs drifting up and away. */
function smoke(x?, y?, z?, c?) {
    const col = c || 0xd4d6d8
    blob(x + 0.3, y, z + 1, 0.9, 0.8, TX.flat(col))
    blob(x + 1.3, y - 0.3, z + 3.3, 0.75, 0.65, TX.flat(tw(col, 1.06)))
    blob(x + 2.4, y - 0.6, z + 5.4, 0.55, 0.5, TX.flat(tw(col, 1.1)))
}
/* A disc facing +y (seen on the left), centre x, z. */
function discY(x?, y?, z?, r?, tex?, l?) {
    for (let u = -r; u <= r; u += SS) {
        for (let v = -r; v <= r; v += SS) {
            const d = Math.hypot(u, v)
            if (d <= r) {
                plot(x + u, y, z + v, tex(u, v, d), l || LL, 0.6)
            }
        }
    }
}
/* A disc facing +x (seen on the right), centre y, z. */
function discX(x?, y?, z?, r?, tex?, l?) {
    for (let u = -r; u <= r; u += SS) {
        for (let v = -r; v <= r; v += SS) {
            const d = Math.hypot(u, v)
            if (d <= r) {
                plot(x, y - u, z + v, tex(u, v, d), l || LR, 0.6)
            }
        }
    }
}
/* A cart wheel standing in the x-z plane. */
function wheel(x?, y?, r?) {
    discY(x, y, r, r, (u?, v?, d?) =>
        d > r - 0.5
            ? 0x3a2a1c
            : d < 0.5
              ? 0x2a2420
              : Math.abs(u) < 0.25 ||
                  Math.abs(v) < 0.25 ||
                  Math.abs(Math.abs(u) - Math.abs(v)) < 0.3
                ? 0x6a4a2e
                : -1
    )
}
/* A barrel standing up. */
function barrel(x?, y?, z0?, r?, h?) {
    cyl(
        x,
        y,
        r,
        z0,
        z0 + h,
        (u?, v?, nu?, nv?, U?, V?) =>
            V === 1 || V === ((h * 2 - 2) | 0)
                ? 0x3a3f47
                : tw(C.wood, U % 3 ? 1 : 0.84),
        TX.flat(tw(C.wood, 1.12))
    )
}
/* A crate. */
function crate(x?, y?, z?, s?) {
    box(
        x,
        y,
        x + s,
        y + s,
        z,
        z + s,
        TX.plank(0x9a7448, 310),
        TX.plank(0xb08a58, 311)
    )
}
/* Fence round a field, as on the farm: x0..x1, y0..y1. */
function fence(x0?, y0?, x1?, y1?, gap?) {
    const post = TX.flat(C.woodD)
    for (let k = x0; k <= x1 + 0.01; k += (x1 - x0) / 6) {
        box(k - 0.4, y1 - 0.4, k + 0.4, y1 + 0.4, 0, 3.5, post)
        box(k - 0.4, y0 - 0.4, k + 0.4, y0 + 0.4, 0, 3.5, post)
    }
    for (let k = y0; k <= y1 + 0.01; k += (y1 - y0) / 6) {
        box(x1 - 0.4, k - 0.4, x1 + 0.4, k + 0.4, 0, 3.5, post)
        box(x0 - 0.4, k - 0.4, x0 + 0.4, k + 0.4, 0, 3.5, post)
    }
    const g = gap || 0
    line3([x0, y1, 2.6], [(x0 + x1) / 2 - g, y1, 2.6], C.wood, LL)
    line3([(x0 + x1) / 2 + g, y1, 2.6], [x1, y1, 2.6], C.wood, LL)
    line3([x1, y0, 2.6], [x1, y1, 2.6], C.wood, LR)
    line3([x0, y0, 2.6], [x1, y0, 2.6], C.woodD, LL)
    line3([x0, y0, 2.6], [x0, y1, 2.6], C.woodD, LR)
    line3([x0, y1, 1.4], [(x0 + x1) / 2 - g, y1, 1.4], C.wood, LL)
    line3([(x0 + x1) / 2 + g, y1, 1.4], [x1, y1, 1.4], C.wood, LL)
    line3([x1, y0, 1.4], [x1, y1, 1.4], C.wood, LR)
}
/* Sparkles: a few bright dots. */
function sparks(x?, y?, z?, r?, n?, c?, s?) {
    for (let k = 0; k < n; k++) {
        const a = hsh(k, 1, s) * 6.283,
            d = hsh(k, 2, s) * r,
            zz = z + hsh(k, 3, s) * r * 1.4,
            px = x + Math.cos(a) * d,
            py = y + Math.sin(a) * d,
            cc = k % 3 ? c : 0xffffff
        plot(px, py, zz, cc, 1.15, 3)
        if (k % 2 === 0) {
            plot(px + 0.5, py - 0.5, zz, tw(cc, 0.85), 1.1, 3)
            plot(px, py, zz + 0.5, tw(cc, 0.85), 1.1, 3)
        }
    }
}

/* ---------- castle wings ---------- */
/* A stone wing along x (or y) from a to b, T thick each side of the
   middle, H high, under a slate gable. Windows sit at fixed spots so that
   wings line up from tile to tile. */
function wingRun(ax?, a?, b?, T?, H?, s?) {
    const st = cst(s),
        top = ctop(s + 1),
        sl = slate(s + 2),
        wins = [-4.5, 4.5].filter(
            (c) => c - 0.9 >= a + 0.2 && c + 0.9 <= b - 0.2
        )
    if (ax === 'x') {
        const bx = box(a, -T, b, T, 0, H, st, top)
        for (const c of wins) {
            bx.L(
                c - 0.9 - a,
                3.5,
                1.8,
                6,
                arch(hsh(c * 3, s, 320) < 0.6 ? 1 : 0)
            )
        }
        box(a, T, b, T + 0.4, H - 1.2, H - 0.6, cst2(s + 3))
        gable(a, -T - 0.9, b, T + 0.9, H - 0.3, 5.5, sl, null, 'x')
    } else {
        const bx = box(-T, a, T, b, 0, H, st, top)
        for (const c of wins) {
            bx.R(
                b - (c + 0.9),
                3.5,
                1.8,
                6,
                arch(hsh(c * 5, s, 321) < 0.6 ? 1 : 0)
            )
        }
        box(T, a, T + 0.4, b, H - 1.2, H - 0.6, cst2(s + 3))
        gable(-T - 0.9, a, T + 0.9, b, H - 0.3, 5.5, sl, null, 'y')
    }
}
/* The arms of a wing towards each joined neighbour (o.m: 1 +x, 2 -x, 4 +y,
   8 -y), from r out to the tile's edge. */
function wingArms(m?, r?, T?, H?, s?) {
    if (m & 8) {
        wingRun('y', -8, -r, T, H, s)
    }
    if (m & 2) {
        wingRun('x', -8, -r, T, H, s)
    }
    if (m & 1) {
        wingRun('x', r, 8, T, H, s)
    }
    if (m & 4) {
        wingRun('y', r, 8, T, H, s)
    }
}
function wing(m?) {
    const H = 12,
        T = 3.2
    if (!m) {
        shadow(-4.5, -4.5, 4.5, 4.5)
        const b = box(-4, -4, 4, 4, 0, H, cst(330), ctop(331))
        b.L(3.1, 3.5, 1.8, 6, arch(1))
        b.R(3.1, 3.5, 1.8, 6, arch(0))
        pyramid(-4.9, -4.9, 4.9, 4.9, H - 0.3, 7, slate(332))
        line3([0, 0, H + 6.4], [0, 0, H + 8.6], 0x8a909a, 1)
        return
    }
    if (m === 3) {
        wingRun('x', -8, 8, T, H, 333)
        return
    }
    if (m === 12) {
        wingRun('y', -8, 8, T, H, 333)
        return
    }
    wingArms(m, T, T, H, 333)
    box(-T, -T, T, T, 0, H, cst(333), ctop(334))
    pyramid(-T - 0.9, -T - 0.9, T + 0.9, T + 0.9, H - 0.3, 5.5, slate(335))
}

/* ---------- the Great Hall ---------- */
function greatHall(tier?, o?) {
    const f = o.f || 0,
        FC = FCOL[o.c || 0]
    shadow(-7, -7, 23, 23)
    if (tier === 1) {
        // Founders' Hall: a plain stone hall under slate, a bell turret.
        rtower(-3.5, 1.5, 3, 20, 10, 340)
        flag(-3.5, 1.5, 33, 7, FC, f, C.gold)
        const b = box(-4, 1, 20, 15, 0, 13, cst(343), ctop(344))
        for (let k = 0; k < 5; k++) {
            b.L(1.5 + k * 4.4, 3.5, 2, 7, arch(k !== 2 ? 1 : 0))
        }
        for (let k = 0; k < 4; k++) {
            const bx = -4 + 4.1 + k * 4.4
            box(bx, 15, bx + 1.2, 16.2, 0, 9, cst2(345), ctop(344))
        }
        b.R(5, 0, 4, 7.5, adoor())
        b.R(5.4, 8.6, 3.2, 3.2, rose(1))
        gable(-5, -0.2, 21, 16.2, 12.7, 9, slate(346), cst(343), 'x', 1)
        box(7, 7, 9, 9, 21, 24.5, cst(347), ctop(344))
        spire(8, 8, 1.7, 24.5, 6, slate(348))
        return
    }
    if (tier === 2) {
        // The castle: a taller hall, its front between two spired towers.
        const b = box(-6, -2, 17, 14, 0, 17, cst(350), ctop(351))
        for (let k = 0; k < 5; k++) {
            b.L(1.2 + k * 4.4, 4, 2.2, 9.5, arch(1))
        }
        for (let k = 0; k < 4; k++) {
            const bx = -6 + 4 + k * 4.4
            box(bx, 14, bx + 1.2, 15.4, 0, 13, cst2(352), ctop(351))
        }
        b.R(6, 0, 4, 8.5, adoor())
        b.R(6.1, 10, 3.8, 3.8, rose(1))
        gable(-7, -3.2, 18, 15.2, 16.7, 11, slate(353), cst(350), 'x', 1)
        for (const [x, y] of [
            [-6, 14],
            [-6, -2],
        ]) {
            cyl(x, y, 1.2, 0, 21, cst2(354))
            spire(x, y, 1.5, 21, 5, slate(355))
        }
        rtower(19.5, -1.5, 3.6, 27, 15, 356)
        rtower(19.5, 13.5, 3.6, 27, 15, 360)
        for (const [y, a] of [
            [-1.5, 0.2],
            [13.5, 0.9],
            [13.5, 1.6],
        ]) {
            cylPatch(19.5, y, 3.6, a, 8, 1.6, 3.6, arch(1))
            cylPatch(19.5, y, 3.6, a + 0.4, 17, 1.6, 3.6, arch(1))
        }
        flag(19.5, 13.5, 46, 8, FC, f, C.gold)
        return
    }
    // The Great Castle: a high hall with a lantern tower, a front wing and
    // a cluster of tall spires. The heart of the castle.
    rtower(-4.5, -4.5, 3, 30, 13, 370)
    const b = box(-6, -4, 16, 12, 0, 21, cst(373), ctop(374))
    for (let k = 0; k < 5; k++) {
        b.L(1 + k * 4.2, 5, 2.2, 12, arch(1))
    }
    b.R(6, 0, 4, 9, adoor())
    b.R(5.9, 11, 4.2, 4.2, rose(1))
    gable(-7, -5.2, 17, 13.2, 20.7, 12, slate(375), cst(373), 'x', 1)
    // The lantern tower over the hall.
    const lt = box(2, 0.5, 8, 6.5, 21, 40, cst(376), ctop(374))
    lt.L(1.9, 26, 2.2, 7, arch(1))
    lt.R(1.9, 26, 2.2, 7, arch(1))
    box(1.4, -0.1, 8.6, 7.1, 40, 41.5, cst2(377), ctop(374))
    for (const [x, y] of [
        [2, 0.5],
        [8, 0.5],
        [2, 6.5],
        [8, 6.5],
    ]) {
        spire(x, y, 1, 41.5, 4, slate(378))
    }
    pyramid(2.2, 0.7, 7.8, 6.3, 41.5, 17, slate(379))
    line3([5, 3.5, 58], [5, 3.5, 61], 0x8a909a, 1)
    flag(5, 3.5, 61, 6, FC, f, C.gold)
    // Front towers on either side of the doors.
    rtower(18.5, -4, 3.8, 33, 18, 380)
    rtower(18.5, 12, 3.8, 33, 18, 384)
    for (const [y, a] of [
        [-4, 0.3],
        [12, 0.8],
        [12, 1.7],
    ]) {
        cylPatch(18.5, y, 3.8, a, 9, 1.6, 4, arch(1))
        cylPatch(18.5, y, 3.8, a + 0.3, 20, 1.6, 4, arch(1))
    }
    // The front wing with the house banners.
    const w = box(-6, 14, 13, 22, 0, 13, cst(388), ctop(374))
    for (let k = 0; k < 4; k++) {
        w.L(1.2 + k * 4.6, 2.5, 2, 3.5, banner(HOUSE[k], HOUSE2[k]))
        w.L(3.4 + k * 4.6, 6, 1.8, 5.5, arch(1))
    }
    w.R(2.5, 0, 3, 6, adoor())
    gable(-7, 13.2, 14, 22.8, 12.7, 7, slate(389), cst(388), 'x', 1)
    rtower(14.5, 21.5, 2.4, 21, 11, 390)
    cylPatch(14.5, 21.5, 2.4, 0.8, 12, 1.4, 3.2, arch(1))
}

/* ---------- castle buildings ---------- */
function houseTower(h?, f?) {
    const col = HOUSE[h],
        trim = HOUSE2[h]
    shadow(-7, -7, 23, 23)
    if (h === 0) {
        // Gryffindor: a broad, tall round tower, a scarlet and gold trim.
        const r = 6.4,
            cx = 9,
            cy = 4,
            H = 44
        cyl(cx, cy, r, 0, H, cst(400), ctop(401))
        for (let z = 12; z < H; z += 14) {
            cyl(cx, cy, r + 0.3, z, z + 0.7, cst2(402))
        }
        cyl(cx, cy, r + 0.8, H, H + 2, (u?, v?) =>
            v === 0 ? trim : (u >> 1) % 2 ? col : tw(col, 0.8)
        )
        const roof = TX.shingle(K.sl, 403)
        cone(cx, cy, r + 1.4, H + 2, 21, (u?, v?, nu?, nv?, U?, V?) =>
            V < 2
                ? trim
                : V % 9 === 0
                  ? tw(trim, 0.8)
                  : roof(u, v, nu, nv, U, V)
        )
        line3([cx, cy, H + 22], [cx, cy, H + 25], C.gold, 1)
        flag(cx, cy, H + 25, 7, col, f, trim)
        for (const a of [0.15, 0.85, 1.55]) {
            cylPatch(cx, cy, r, a, 8, 2, 5, arch(1))
            cylPatch(cx, cy, r, a + 0.35, 30, 2, 5, arch(1))
        }
        cylPatch(cx, cy, r, 0.5, 15, 3, 11, banner(col, trim))
        cylPatch(cx, cy, r, 1.2, 15, 3, 11, banner(col, trim))
        // A lower common-room wing at its foot, and a stair turret.
        const w = box(-6, 11, 18, 21, 0, 12, cst(404), ctop(401))
        for (let k = 0; k < 5; k++) {
            w.L(1.3 + k * 4.6, 3.5, 2, 6, arch(1))
        }
        w.R(3.5, 0, 3, 6, adoor())
        gable(-7, 10, 19, 22, 11.7, 7, slate(405), cst(404), 'x', 1)
        rtower(-4, 9, 2.6, 26, 11, 406)
        cylPatch(-4, 9, 2.6, 0.9, 16, 1.4, 3, arch(1))
        pennant(-4, 9, 39.4, col, f)
        return
    }
    if (h === 2) {
        // Ravenclaw: tall and slender, a blue spire with bronze bands.
        const r = 5,
            cx = 8,
            cy = 3,
            H = 52
        cyl(cx, cy, r, 0, H, cst(410), ctop(411))
        for (let z = 14; z < H; z += 13) {
            cyl(cx, cy, r + 0.3, z, z + 0.7, cst2(412))
        }
        cyl(cx, cy, r + 0.8, H, H + 1.6, TX.speck(trim, 413))
        const roof = TX.shingle(tw(col, 0.9), 414)
        cone(cx, cy, r + 1.3, H + 1.6, 19, (u?, v?, nu?, nv?, U?, V?) =>
            V % 10 === 0 ? trim : roof(u, v, nu, nv, U, V)
        )
        line3([cx, cy, H + 20], [cx, cy, H + 23], trim, 1)
        flag(cx, cy, H + 23, 7, col, f, trim)
        for (const a of [0.2, 0.9, 1.6]) {
            cylPatch(cx, cy, r, a, 9, 1.8, 4.6, arch(1))
            cylPatch(cx, cy, r, a + 0.4, 40, 1.8, 5, arch(1))
        }
        cylPatch(cx, cy, r, 0.55, 20, 2.8, 12, banner(col, trim))
        cylPatch(cx, cy, r, 1.3, 20, 2.8, 12, banner(col, trim))
        // A lower tower with a bronze dome and a library-like wing.
        const w = box(-6, 10, 13, 20, 0, 13, cst(415), ctop(411))
        for (let k = 0; k < 4; k++) {
            w.L(1.3 + k * 4.6, 3.5, 2, 7, arch(1))
        }
        gable(-7, 9, 14, 21, 12.7, 8, slate(416), cst(415), 'x', 1)
        cyl(17.5, 15, 3.4, 0, 30, cst(417), ctop(411))
        cylPatch(17.5, 15, 3.4, 0.8, 4, 2.6, 5, adoor())
        cylPatch(17.5, 15, 3.4, 0.6, 14, 1.6, 4, arch(1))
        cylPatch(17.5, 15, 3.4, 1.2, 22, 1.6, 4, arch(1))
        cyl(17.5, 15, 3.8, 30, 31.2, TX.speck(trim, 418))
        const bronze = TX.speck(0xc8904a, 419)
        blob(17.5, 15, 31.2, 3.8, 4.2, (u?, v?, nu?, nv?, U?, V?) =>
            v < 6
                ? -1
                : (U >> 1) % 4 === 0
                  ? 0x8a5a2a
                  : bronze(u, v, nu, nv, U, V)
        )
        line3([17.5, 15, 35], [17.5, 15, 38.5], 0xd8a050, 1)
        plot(17.5, 15, 38.8, 0xf0c070, 1.2, 0.3)
        return
    }
    if (h === 1) {
        // Hufflepuff: low and half sunk under a grassy mound, round doors,
        // barrels and plants.
        const turf = (u?, v?, nu?, nv?, U?, V?) => {
            const n = hsh(U >> 1, V >> 1, 420)
            return n < 0.06
                ? 0xf2d24a
                : n < 0.3
                  ? 0x4f8a3a
                  : n > 0.85
                    ? 0x76a84a
                    : 0x5f9a40
        }
        blob(7, 4, 0, 13.5, 8.5, turf)
        const wl = TX.stone(0xa89a80, 421),
            fr = box(-5, 13, 19, 20, 0, 5.5, wl, turf)
        const round =
            (fill?, ringC?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
                const cx = (NU - 1) / 2,
                    cy = (NV - 1) / 2,
                    d = Math.hypot(U - cx, V - cy),
                    r = Math.min(NU, NV) / 2
                if (d > r) {
                    return -1
                }
                if (d > r - 1) {
                    return ringC
                }
                return fill(U, V, d)
            }
        fr.L(
            9.5,
            0.2,
            5,
            5,
            round(
                (U?, V?, d?) =>
                    d < 0.8 ? C.dark : U % 2 ? col : tw(col, 0.86),
                trim
            )
        )
        for (const u of [2.5, 18]) {
            fr.L(
                u,
                1.5,
                3,
                3,
                round(
                    (U?, V?) => (U === 2 || V === 2 ? 0x6a4a2a : warm(U, V)),
                    trim
                )
            )
        }
        // Round windows in the mound itself.
        for (const [x, y] of [
            [0, 9],
            [14, 9],
        ]) {
            box(x, y, x + 3.5, y + 2, 0, 6, wl, turf)
            surf(
                [x + 0.3, y + 2.06, 1.5],
                [1, 0, 0],
                [0, 0, 1],
                3,
                3,
                round(warm, trim),
                LL,
                0.5
            )
        }
        // Barrels by the door, a striped banner, plants and a chimney.
        barrel(5.5, 21.5, 0, 1.2, 2.6)
        barrel(7.6, 21.8, 0, 1.2, 2.6)
        barrel(6.5, 21.6, 2.6, 1.2, 2.4)
        cyl(3, 0, 1.2, 0, 13, TX.stone(0xa89a80, 422))
        smoke(3, 0, 13)
        for (let z = 0; z < 12; z += SS) {
            plot(19.5, 21, z, 0x3a2a1c, 1, 0.3)
        }
        for (let u = 0; u < 2.6; u += SS) {
            for (let v = 0; v < 5; v += SS) {
                plot(
                    19.8 + u,
                    21,
                    11.5 - v,
                    ((v / 1.25) | 0) % 2 ? col : trim,
                    LL,
                    0.3
                )
            }
        }
        const lf = TX.leaf(0x4f8a3a, 423)
        foliage(-4, 19, 1.4, 1.8, 1.6, lf, 21)
        foliage(14, 21.5, 1.2, 1.6, 1.4, lf, 22)
        foliage(17, 21.5, 1, 1.4, 1.2, lf, 23)
        for (let k = 0; k < 14; k++) {
            const x = -5 + hsh(k, 1, 424) * 24,
                y = 21 + hsh(k, 2, 424) * 2
            plot(x, y, 0.6, [0xf2d24a, 0xffffff, 0xe07a3a][k % 3], 1.1, 0.3)
            plot(x, y, 0.3, 0x3f7d36, 1, 0.2)
        }
        cyl(-2, 21.5, 1, 0, 1.4, TX.flat(0xa05a3a), lf)
        cyl(16, 22.5, 0.9, 0, 1.3, TX.flat(0xa05a3a), lf)
        return
    }
    // Slytherin: low, heavy dark stone, green-lit dungeon windows, steps
    // down to the door.
    const ds = TX.stone(0x5f6874, 430),
        dt = TX.speck(0x58606a, 431),
        glow = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || U === NU - 1 || V === 0 || V === NV - 1
                ? K.frame
                : U % 2 === 0
                  ? 0x3a3c44
                  : V < NV / 2
                    ? 0x8ef0b0
                    : 0x4fc884
    const b = box(-6, -6, 21, 19, 0, 9, ds, dt)
    for (const u of [2, 7, 17.5, 22.5]) {
        b.L(u, 0.6, 2.4, 2.2, glow)
    }
    for (const u of [2, 7, 16, 21]) {
        b.R(u, 0.6, 2.4, 2.2, glow)
    }
    b.L(12, 0, 3.2, 5.2, adoor(0x2a3a30))
    for (const u of [4, 21]) {
        b.L(u, 4, 2.4, 4.6, banner(col, trim))
    }
    b.R(11, 3.6, 2.4, 4.6, banner(col, trim))
    // A heavy parapet, and a squat slate roof with a green-lit lantern.
    box(-6.4, -6.4, 21.4, -5, 9, 11, ds, dt)
    box(-6.4, 17.6, 21.4, 19.4, 9, 11, ds, dt)
    box(-6.4, -6.4, -5, 19.4, 9, 11, ds, dt)
    box(19.6, -6.4, 21.4, 19.4, 9, 11, ds, dt)
    pyramid(-4.8, -4.8, 19.8, 17.6, 9, 6, slate(432))
    for (const [x, y] of [
        [-5.5, 18.5],
        [20.5, 18.5],
        [20.5, -5.5],
    ]) {
        cyl(x, y, 2.6, 0, 13, ds, dt)
        cylPatch(x, y, 2.6, 0.8, 6, 1.2, 1.8, glow)
        cyl(x, y, 3, 13, 14, TX.flat(trim))
        cone(x, y, 3.2, 14, 6, TX.shingle(0x2f4a3e, 434))
        line3([x, y, 19.5], [x, y, 21.5], trim, 1)
    }
    const lt = box(5, 3, 10, 8, 13, 17, ds, dt)
    lt.L(1.4, 0.8, 2.2, 2.4, glow)
    lt.R(1.4, 0.8, 2.2, 2.4, glow)
    pyramid(4.4, 2.4, 10.6, 8.6, 17, 4, slate(433))
    // Steps going down in front of the door.
    surf(
        [11.2, 19, 0.04],
        [1, 0, 0],
        [0, 1, 0],
        4,
        4.5,
        (u?, v?, nu?, nv?, U?, V?) =>
            U === 0 || U === 7
                ? 0x4a525c
                : V % 3 === 0
                  ? tw(0x22262c, 0.7 + V * 0.03)
                  : tw(0x5a626c, 0.5 + V * 0.06),
        1
    )
    box(10.6, 19, 11.2, 23.5, 0, 1, ds, dt)
    box(15.2, 19, 15.8, 23.5, 0, 1, ds, dt)
    // Two silver serpent posts.
    for (const x of [9, 17.5]) {
        box(x - 0.7, 21.3, x + 0.7, 22.7, 0, 3, ds, dt)
        blob(x, 22, 3.6, 0.7, 0.7, TX.flat(trim))
        plot(x + 0.5, 22.4, 3.8, 0x1a3a22, 1, 0.5)
    }
}

function classroom(t?) {
    shadow(-7, -6, 7, 6)
    const s = t === 'charms' ? 440 : t === 'transfig' ? 450 : 460
    const b = box(-6.5, -5.5, 6.5, 5.5, 0, 12, cst(s), ctop(s + 1))
    for (let k = 0; k < 3; k++) {
        b.L(1.6 + k * 3.8, 3, 2.2, 7.5, arch(1))
    }
    b.R(1.5, 0, 3, 6, adoor())
    b.R(6.6, 3, 2.2, 7.5, arch(t !== 'history' ? 1 : 0))
    gable(-7.3, -6.3, 7.3, 6.3, 11.7, 7.5, slate(s + 2), cst(s), 'x', 0.8)
    if (t === 'charms') {
        // A round window in the gable, a floating feather and sparks.
        surf([6.56, 1.5, 12.6], [0, -1, 0], [0, 0, 1], 3, 3, rose(1), LR, 0.5)
        sparks(0, 0, 20, 5, 18, 0xffe080, 441)
        // A feather floats over the roof.
        const fx = 0,
            fy = 4,
            fz = 24
        for (let k = 0; k <= 8; k++) {
            const t = k / 8,
                x = fx + t * 4,
                y = fy - t * 1.4,
                z = fz + t * 1.6,
                w = Math.sin(t * 3.1) * 0.7
            plot(x, y, z, 0xf4f2ec, 1.1, 2)
            plot(x, y, z + w, 0xe4e2dc, 1.05, 2)
            plot(x, y, z - w * 0.6, 0xe4e2dc, 1, 2)
        }
        plot(fx - 0.5, fy + 0.2, fz - 0.3, 0x9a8a6a, 1, 2)
    } else if (t === 'transfig') {
        // A grey tabby cat sits on the ridge.
        const ct = (u?, v?, nu?, nv?, U?, V?) =>
            (U + V) % 3 === 0 ? 0x5a564e : 0x8a8478
        box(-1, -0.6, 1.6, 0.6, 19.2, 20.6, ct)
        box(1.2, -0.55, 2.4, 0.55, 20.2, 21.5, ct)
        plot(1.4, -0.3, 21.9, 0x6a665e, 1, 0.4)
        plot(1.4, 0.4, 21.9, 0x6a665e, 1, 0.4)
        plot(2.45, 0.3, 21, 0x3a8a3a, 1, 0.6)
        line3([-1, 0, 19.6], [-2.2, 0.4, 21.6], 0x6a665e, 1)
        // And spectacles on the gable: a square window pair.
        surf(
            [6.56, 2.4, 13],
            [0, -1, 0],
            [0, 0, 1],
            1.6,
            1.6,
            TX.win(1),
            LR,
            0.5
        )
        surf(
            [6.56, -0.8, 13],
            [0, -1, 0],
            [0, 0, 1],
            1.6,
            1.6,
            TX.win(1),
            LR,
            0.5
        )
    } else {
        // History: ivy on the walls, and an old clock in the gable.
        const ivy = (u?, v?, nu?, nv?, U?, V?) => {
            const n = hsh(U >> 1, V >> 1, 462),
                reach = 6 + Math.sin(U * 0.7) * 3
            return V < reach * R && n < 0.7
                ? n < 0.25
                    ? 0x2f5a2a
                    : 0x3f7a36
                : -1
        }
        surf([-6.5, 5.58, 0], [1, 0, 0], [0, 0, 1], 4, 10, ivy, LL, 0.4)
        surf([6.58, 5.5, 0], [0, -1, 0], [0, 0, 1], 3, 9, ivy, LR, 0.4)
        discX(6.56, 0, 14.2, 2, (u?, v?, d?) =>
            d > 1.6
                ? K.frame
                : (Math.abs(u) < 0.2 && v > -0.1 && v < 1.3) ||
                    (Math.abs(v) < 0.2 && u > -0.1 && u < 0.9)
                  ? 0x2a2420
                  : 0xe8e0c8
        )
    }
}

function potions() {
    shadow(-7, -7, 5, 7)
    const ds = TX.stone(0x5f6874, 470),
        dt = TX.speck(0x5a626c, 471),
        green = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || U === NU - 1 || V === 0 || V === NV - 1
                ? K.frame
                : U % 2 === 0
                  ? 0x30343a
                  : 0x7ae89a
    const b = box(-7, -6, 3, 6, 0, 6.5, ds, dt)
    b.L(1, 0.4, 2, 2, green)
    b.L(5, 0.4, 2, 2, green)
    b.R(4, 0, 3.4, 5.4, adoor(0, 0x58c878))
    box(-7.4, -6.4, 3.4, 6.4, 6.5, 7.4, ds, dt)
    pyramid(-7, -6, 3, 6, 7.4, 4, slate(472))
    // A stair well going down to the door, glowing green from below.
    box(3, -2.6, 8, -1.8, 0, 1.2, ds, dt)
    box(3, 1.8, 8, 2.6, 0, 1.2, ds, dt)
    surf(
        [3, -1.8, 0.04],
        [1, 0, 0],
        [0, 1, 0],
        5,
        3.6,
        (u?, v?, nu?, nv?, U?, V?) => {
            const k = U / 10
            return U % 3 === 0
                ? tw(0x3a8a5a, 0.5 + k * 0.4)
                : tw(0x707884, 0.4 + k * 0.6)
        },
        1
    )
    // A cauldron chimney with green smoke, and a cauldron by the steps.
    cyl(-4.5, -3.5, 1.1, 7, 12.5, ds)
    smoke(-4.5, -3.5, 12.5, 0x8ad8a0)
    cyl(5.5, 5, 1.6, 0, 2.2, TX.flat(0x2a2a30), TX.flat(0x5fd080))
    cyl(5.5, 5, 1.8, 2, 2.4, TX.flat(0x3a3a40), TX.flat(0x5fd080))
    plot(5.2, 5.3, 2.8, 0xa8ffc0, 1.15, 0.4)
    plot(5.9, 4.8, 3.2, 0xa8ffc0, 1.15, 0.4)
}

function divination() {
    shadow(-5, -5, 5, 5)
    cyl(0, 0, 4, 0, 16, cst(480), ctop(481))
    cylPatch(0, 0, 4, 0.8, 0, 2.6, 5, adoor())
    cylPatch(0, 0, 4, 0.3, 8, 1.4, 3.4, arch(1))
    cyl(0, 0, 4.6, 16, 17, cst2(482))
    const lil = TX.speck(0xb49cc8, 483)
    cyl(0, 0, 5, 17, 23, lil)
    for (const a of [-0.2, 0.5, 1.2, 1.9]) {
        cylPatch(0, 0, 5, a, 18.5, 1.6, 2.8, arch(1, 0xd86a5a))
    }
    cyl(0, 0, 5.5, 23, 24, TX.flat(0x5a3478))
    spire(0, 0, 6, 24, 9, TX.shingle(0x6a3c8c, 484), 0xc8a0e0)
    blob(0, 0, 36.6, 0.9, 0.9, TX.flat(0xd8e8ff))
}

function dada(f?) {
    shadow(-7, -6, 21, 19)
    const b = box(-6, -4, 18, 16, 0, 16, cst(490), ctop(491))
    for (let k = 0; k < 5; k++) {
        b.L(1.3 + k * 4.6, 4, 2.2, 9, arch(1))
    }
    for (let k = 0; k < 4; k++) {
        const bx = -6 + 4.1 + k * 4.6
        box(bx, 16, bx + 1.2, 17.4, 0, 12, cst2(492), ctop(491))
    }
    b.R(8, 0, 4, 8, adoor())
    b.R(3.6, 3.8, 2, 6, arch(1))
    b.R(14.4, 3.8, 2, 6, arch(1))
    gable(-7, -5.2, 19, 17.2, 15.7, 11, slate(493), cst(490), 'x', 1)
    // The school crest in the gable: four quarters in the house colours.
    for (let u = -3; u <= 3; u += SS / 2) {
        for (let v = -4.5; v <= 3; v += SS / 2) {
            const w =
                v < -1
                    ? 3 * Math.sqrt(Math.max(0, 1 - ((v + 1) / 3.5) ** 2))
                    : 3
            if (Math.abs(u) > w) {
                continue
            }
            const edge = Math.abs(u) > w - 0.45 || v > 2.55
            const q = (u < 0 ? 0 : 1) + (v > -0.6 ? 0 : 2)
            const c = edge
                ? C.gold
                : Math.abs(u) < 0.3 || Math.abs(v + 0.6) < 0.3
                  ? C.gold
                  : HOUSE[[0, 1, 2, 3][q]]
            plot(18.08, 6 - u, 20 + v, c, LR, 0.6)
        }
    }
    rtower(-4.5, 15, 2.5, 24, 10, 494)
    cylPatch(-4.5, 15, 2.5, 0.9, 14, 1.4, 3.4, arch(1))
    flag(-4.5, 15, 37, 7, 0x6a2a2a, f, C.gold)
}

function astronomy() {
    shadow(-5, -5, 5, 5)
    const H = 66
    cyl(0, 0, 4.2, 0, H, cst(500), ctop(501))
    for (let z = 14; z < H; z += 13) {
        cyl(0, 0, 4.5, z, z + 0.7, cst2(502))
    }
    cylPatch(0, 0, 4.2, 0.8, 0, 2.4, 4.8, adoor())
    for (let k = 0; k < 5; k++) {
        cylPatch(
            0,
            0,
            4.2,
            0.2 + (k % 3) * 0.6,
            8 + k * 11,
            1.2,
            3.6,
            arch(k % 2)
        )
    }
    // Corbels, an open platform and a low rail.
    for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 6.283,
            x = 4.5 * Math.cos(a),
            y = 4.5 * Math.sin(a)
        box(x - 0.45, y - 0.45, x + 0.45, y + 0.45, H - 2, H, cst2(503))
    }
    cyl(0, 0, 5.4, H, H + 1, cst2(504), TX.speck(0x9aa0a8, 505))
    for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 6.283
        line3(
            [5 * Math.cos(a), 5 * Math.sin(a), H + 1],
            [5 * Math.cos(a), 5 * Math.sin(a), H + 3],
            0x7a828c,
            1
        )
    }
    for (let a = 0; a < 6.283; a += 0.05) {
        plot(
            5 * Math.cos(a),
            5 * Math.sin(a),
            H + 3,
            0x9aa2ac,
            cylLight(a),
            0.2
        )
    }
    // A brass telescope on a tripod, pointed at the sky.
    line3([0.5, 0.5, H + 1], [0.8, 0.2, H + 4.5], 0x4a3a2a, 1)
    line3([-0.6, 0.8, H + 1], [0.8, 0.2, H + 4.5], 0x4a3a2a, 1)
    line3([0.9, -0.8, H + 1], [0.8, 0.2, H + 4.5], 0x4a3a2a, 1)
    line3([-1.2, 1.4, H + 3.6], [3.4, -1.6, H + 9.5], 0xc8963a, 1, 1)
    line3([2.4, -1, H + 8.4], [3.6, -1.8, H + 10], 0xe0b050, 1, 1)
    plot(3.7, -1.9, H + 10.6, 0x2a2420, 1, 0.4)
    // A small armillary on the rail.
    ring(-2.6, -2.6, H + 4.6, 1.2, 0xc8963a, 'x')
    ring(-2.6, -2.6, H + 4.6, 1.2, 0xb08030, 'y')
}

function library() {
    shadow(-7, -4, 23, 19)
    const b = box(-6, -2, 20, 15, 0, 22, cst(510), ctop(511))
    for (let k = 0; k < 6; k++) {
        b.L(1 + k * 4.2, 3.5, 2, 13, arch(1))
        if (k < 5) {
            const bx = -6 + 3.6 + k * 4.2
            box(bx, 15, bx + 1, 16.2, 0, 17, cst2(512), ctop(511))
        }
    }
    b.R(6.5, 0, 4, 7.5, adoor())
    b.R(2, 3.5, 2, 13, arch(1))
    b.R(13, 3.5, 2, 13, arch(1))
    b.R(6.4, 10, 4.2, 4.2, rose(1))
    gable(-7, -3.2, 21, 16.2, 21.7, 13, slate(513), cst(510), 'x', 1)
    // Dormers on the roof.
    for (const x of [-1, 6, 13]) {
        const d = box(x, 11.5, x + 3, 13.5, 22, 26, cst(514), ctop(511))
        d.L(0.6, 0.5, 1.8, 3, arch(1))
        gable(x - 0.4, 11, x + 3.4, 14, 25.7, 2.5, slate(515), null, 'y')
    }
    rtower(20.5, 15.5, 2.8, 31, 13, 516)
    cylPatch(20.5, 15.5, 2.8, 0.8, 10, 1.4, 3.4, arch(1))
    cylPatch(20.5, 15.5, 2.8, 0.4, 21, 1.4, 3.4, arch(1))
}

function hospital(f?) {
    shadow(-7, -2, 22, 23)
    const pale = TX.stone(0xd8d6ce, 520),
        ptop = TX.speck(0xc8c6be, 521),
        pw = arch(0, 0xd4e2ea)
    const b = box(-6, 0, 21, 11, 0, 16, pale, ptop)
    for (let k = 0; k < 6; k++) {
        b.L(1 + k * 4.4, 2.5, 2, 4.5, pw)
        b.L(1 + k * 4.4, 9, 2, 5, pw)
    }
    gable(-7, -1.2, 22, 12.2, 15.7, 9, slate(522), pale, 'x', 1)
    // A cross wing in front with the doors.
    const c = box(9, 11, 19, 22, 0, 14, pale, ptop)
    c.L(3, 0, 4, 7.5, adoor(0x8a6a4a))
    c.L(1, 9, 2, 4, pw)
    c.L(7, 9, 2, 4, pw)
    c.R(2.5, 3, 2, 4.5, pw)
    c.R(6.5, 3, 2, 4.5, pw)
    gable(8, 10, 20, 23, 13.7, 8, slate(523), pale, 'y', 0.8)
    // A white flag on the ridge of the cross wing.
    flag(14, 21.6, 21.4, 7, 0xf4f4f0, f)
}

function kitchens() {
    shadow(-7, -7, 23, 23)
    const b = box(-6, -6, 22, 13, 0, 8, cst(530), ctop(531)),
        fire = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || U === NU - 1 || V === NV - 1
                ? K.frame
                : U === NU >> 1
                  ? 0x4a3020
                  : V < NV / 2
                    ? 0xff9a3a
                    : 0xf0c060
    for (let k = 0; k < 6; k++) {
        b.L(1 + k * 4.6, 2.5, 2.2, 3, fire)
    }
    b.L(12.5, 0, 3, 6, adoor())
    b.R(3, 2.5, 2.2, 3, fire)
    b.R(13, 2.5, 2.2, 3, fire)
    gable(-7, -7.2, 23, 14.2, 7.7, 7, slate(532), cst(530), 'x', 1)
    for (const x of [-2, 7, 16]) {
        box(x, 1, x + 2.6, 3.6, 8, 19, cst2(533), TX.flat(0x2a2a2e))
        box(x - 0.3, 0.7, x + 2.9, 3.9, 19, 20, cst(534), TX.flat(0x2a2a2e))
        smoke(x + 1.3, 2.3, 20)
    }
    // Barrels, crates and sacks in the yard.
    barrel(-3, 17, 0, 1.4, 3)
    barrel(-0.4, 17.5, 0, 1.4, 3)
    barrel(-1.7, 19.8, 0, 1.4, 3)
    crate(4, 16, 0, 2.6)
    crate(4.4, 16.4, 2.6, 2)
    crate(7.2, 17, 0, 2.2)
    for (const [x, y, c] of [
        [12, 17, 0xd8c9a0],
        [14.2, 17.4, 0xc8b890],
        [16.4, 16.8, 0xd8c9a0],
    ]) {
        blob(x, y, 1, 1.1, 1.2, TX.speck(c, 535))
    }
    cyl(19.5, 18, 1.6, 0, 1.6, TX.plank(0x9a7448, 536), (u?, v?) =>
        hsh(u, v, 537) < 0.5 ? 0xe07a2a : 0x6faa44
    )
}

function owlery() {
    shadow(-5, -5, 5, 5)
    const H = 32,
        st = (u?, v?, nu?, nv?, U?, V?) =>
            V > 30 && hsh(U, V, 541) < 0.06
                ? 0xe8e6e0
                : cst(540)(u, v, nu, nv, U, V)
    cyl(0, 0, 4.6, 0, H, st, ctop(542))
    cylPatch(0, 0, 4.6, 0.8, 0, 2.4, 4.8, adoor())
    const hole = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        const a = archAt(U, V, NU, NV)
        return a === 0 ? -1 : a === 1 ? K.frame : 0x14161c
    }
    for (let row = 0; row < 3; row++) {
        for (let k = 0; k < 6; k++) {
            cylPatch(
                0,
                0,
                4.6,
                -0.5 + k * 0.48 + (row % 2) * 0.24,
                17 + row * 4.6,
                1,
                2.2,
                hole
            )
        }
    }
    cyl(0, 0, 5.2, H, H + 1.4, cst2(543), ctop(542))
    spire(0, 0, 5.8, H + 1.4, 13, slate(544))
    // Owls on the ledge and on the spire.
    const owl = (x?, y?, z?, c?) => {
        blob(x, y, z + 0.8, 0.7, 0.9, TX.speck(c, 545))
        plot(x + 0.5, y + 0.4, z + 1.2, 0xf0c040, 1.1, 0.6)
        plot(x + 0.2, y + 0.6, z + 1.2, 0xf0c040, 1.1, 0.6)
    }
    for (const [a, c] of [
        [0.1, 0x8a6a4a],
        [0.9, 0xf0ece4],
        [1.6, 0x6a5a4a],
        [-0.6, 0xa08060],
    ]) {
        owl(5 * Math.cos(a), 5 * Math.sin(a), H + 1.4, c)
    }
    owl(0.3, 0.3, H + 14.4, 0xf0ece4)
    // Two owls coming in.
    for (const [x, y, z] of [
        [-3, 6, 40],
        [5, -2, 44],
    ]) {
        plot(x, y, z, 0x5a4a3a, 1, 2)
        plot(x - 0.5, y, z + 0.4, 0x7a6a5a, 1, 2)
        plot(x + 0.5, y, z + 0.4, 0x7a6a5a, 1, 2)
        plot(x - 1, y, z + 0.6, 0x5a4a3a, 1, 2)
        plot(x + 1, y, z + 0.6, 0x5a4a3a, 1, 2)
    }
}

function staff() {
    shadow(-6, -6, 6, 6)
    const b = box(-5.5, -5, 5.5, 5, 0, 13, cst(550), ctop(551))
    b.L(2, 0, 3, 5.5, adoor())
    b.L(7, 1.6, 2, 3.6, arch(1))
    b.L(2.2, 7.5, 2, 3.6, arch(0))
    b.L(7, 7.5, 2, 3.6, arch(1))
    b.R(1.5, 1.6, 2, 3.6, arch(1))
    b.R(6.5, 7.5, 2, 3.6, arch(1))
    gable(-6.3, -5.8, 6.3, 5.8, 12.7, 8, slate(552), cst(550), 'y', 0.8)
    const d = box(-1.2, 2.5, 1.4, 6.2, 13, 16.2, cst(553), ctop(551))
    d.L(0.5, 0.4, 1.6, 2.6, arch(1))
    gable(-1.6, 2.2, 1.8, 6.6, 16, 2.4, slate(554), null, 'y')
    box(-4, -4, -2, -2.2, 13, 22, cst2(555), TX.flat(0x2a2a2e))
    smoke(-3, -3.1, 22)
}

function grandStair() {
    const flags = (u?, v?, nu?, nv?, U?, V?) => {
        const b = hsh(U >> 2, V >> 2, 560)
        return U % 4 === 0 || V % 4 === 0
            ? 0x5a6270
            : tw(0x8a92a0, b < 0.3 ? 0.9 : b > 0.8 ? 1.06 : 1)
    }
    surf([-8, -8, 0.04], [1, 0, 0], [0, 1, 0], 32, 32, flags, 1)
    // Tall walls on the two far sides of the courtyard, hung with portraits.
    const bw = box(-8, -8, 24, -4, 0, 26, cst(561), ctop(562))
    const lw = box(-8, -4, -4, 24, 0, 26, cst(563), ctop(562))
    const portrait = (s?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
        U === 0 || U === NU - 1 || V === 0 || V === NV - 1
            ? C.gold
            : hsh(U >> 1, V >> 1, s) < 0.5
              ? [0x6a4a3a, 0x3a5a4a, 0x4a3a5a][s % 3]
              : V > NV / 2 && Math.abs(U - NU / 2) < 1.5
                ? 0xd6aa82
                : 0x2a2a30
    for (let k = 0; k < 6; k++) {
        bw.L(2 + k * 5, 7 + (k % 2) * 6, 2.4, 3, portrait(565 + k))
        lw.R(2 + k * 4.6, 9 + ((k + 1) % 2) * 6, 2.4, 3, portrait(571 + k))
    }
    for (let k = 0; k < 5; k++) {
        bw.L(4.2 + k * 6, 16, 2, 7, arch(1))
    }
    gable(-8.8, -8.8, 24.8, -3.2, 25.7, 5, slate(566), null, 'x')
    gable(-8.8, -3.2, -3.2, 24.8, 25.7, 5, slate(567), null, 'y')
    // The great flight: broad steps up to a landing against the far wall.
    const sst = cst(568),
        stop = TX.speck(0xa8b0ba, 569)
    for (let k = 0; k < 10; k++) {
        box(-4, 3, 18 - k * 2, 11, k * 1.2, (k + 1) * 1.2, sst, stop)
    }
    box(-4, 11, 0, 16, 0, 12, sst, stop)
    // A second flight swings out from the landing, held by nothing.
    for (let k = 0; k < 7; k++) {
        box(
            -4,
            16 + k * 1.2,
            1.5,
            17.2 + k * 1.2,
            12 + k * 1.3,
            13.3 + k * 1.3,
            sst,
            stop
        )
    }
    // Rails.
    line3([18, 11, 2], [-4, 11, 14], 0x6a4a2e, LL)
    line3([18, 3, 2], [-4, 3, 14], 0x5a3a24, LL)
    line3([1.5, 16, 14], [1.5, 24.4, 23], 0x6a4a2e, LR)
    for (let k = 0; k <= 10; k += 2) {
        line3(
            [18 - k * 2, 11, k * 1.2],
            [18 - k * 2, 11, k * 1.2 + 2],
            0x6a4a2e,
            1
        )
    }
    sparks(-1, 18, 4, 3, 5, 0xffe080, 570)
}

function roomOfRequirement() {
    shadow(-7.5, -2.5, 7.5, 2.5)
    const b = box(-7, -2, 7, 2, 0, 14, cst(580), ctop(581))
    const shim = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        const a = archAt(U, V, NU, NV)
        if (!a) {
            return -1
        }
        if (a === 1) {
            return V === 0 ? K.sill : 0xd8c070
        }
        const b2 = (U + V + ((hsh(U, V, 582) * 3) | 0)) % 6
        return [0xf4e6b4, 0xe8d0f0, 0xfaf4e0, 0xd0c4f0, 0xf8e8c0, 0xffffff][b2]
    }
    surf([-0.5, 2.06, 0], [1, 0, 0], [0, 0, 1], 4, 8, shim, 1.12, 0.5)
    sparks(1.5, 3, 1, 3, 12, 0xfff0c0, 583)
    // A tapestry of dancing trolls.
    b.L(1.3, 4, 4, 6, (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
        U === 0 || U === NU - 1 || V === 0 || V === NV - 1
            ? 0xb08a3a
            : (U === 2 || U === 5) && V > 2 && V < 8
              ? 0x7a8a6a
              : (U === 2 || U === 5) && V >= 2 && V <= 3
                ? 0xf2c0d0
                : V < 3
                  ? 0x5a7a3a
                  : 0x7a2a3a
    )
    gable(-7.6, -2.6, 7.6, 2.6, 13.7, 2.6, slate(584), null, 'x')
}

/* ---------- Hogsmeade ---------- */
function lean(x?, y?) {
    GV.cur.lx = x || 0
    GV.cur.ly = y || 0
}
function scriv(f?) {
    shadow(-5, -6, 5, 6)
    const b = box(-4, -5, 4, 5, 0, 7.5, rubble(0, 600))
    b.L(0.6, 0, 2.6, 5.6, TX.door(3, 6, 0x2f4a5a))
    b.L(
        3.8,
        1,
        3.6,
        4,
        shopWin((U?, V?) => (hsh(U, V >> 1, 601) < 0.3 ? 0xf2e6c0 : warm(U, V)))
    )
    b.R(
        3,
        1.4,
        4,
        3.6,
        shopWin((U?, V?) => ((U + V) % 5 === 0 ? 0xe8e4dc : warm(U, V)))
    )
    lean(0.05, -0.02)
    const u = box(-4.6, -5.6, 4.6, 5.6, 7.5, 16, TX.timber(K.plas, K.beam, 602))
    u.L(1.8, 2, 2, 3, TX.win(1))
    u.L(5.8, 2, 2, 3, TX.win(0))
    u.R(4.6, 2, 2, 3, TX.win(1))
    lean(0.07, -0.03)
    gable(
        -5.4,
        -6.4,
        5.4,
        6.4,
        15.6,
        11,
        roofT(0, 603),
        TX.timber(K.plas, K.beam, 604),
        'y',
        0.9
    )
    box(-3.2, -4, -1.4, -2.2, 16, 27, TX.brick(C.brick, 605))
    lean()
    // A hanging sign with a white quill.
    line3([4.1, 5.6, 9.6], [7.2, 5.6, 9.6], 0x2a2420, 1)
    surf(
        [5, 5.62, 6.4],
        [1, 0, 0],
        [0, 0, 1],
        2.6,
        2.8,
        (u2?, v2?, nu?, nv?, U?, V?) =>
            U === 0 || V === 0 || U === 4 || V === 5
                ? 0x3a2a1c
                : U - 1 === 4 - V || U - 2 === 4 - V
                  ? 0xf4f2ec
                  : 0x3a5a6a,
        LL,
        0.6
    )
}
function wandmaker() {
    shadow(-5, -5, 5, 5)
    const wall = TX.stone(0x6e6672, 610)
    const b = box(-4.5, -4.5, 4.5, 4.5, 0, 8, wall)
    b.L(0.5, 0, 2.6, 5.6, TX.door(3, 6, 0x3a2a3a))
    b.L(
        3.8,
        0.8,
        4.4,
        4.4,
        shopWin((U?, V?) =>
            V % 2 === 0
                ? 0x5a4a30
                : [0x6a4a2a, 0x3a3028, 0x4a5a4a, 0x7a6a4a, 0x2a2a32, 0x8a7a5a][
                      (hsh(U >> 1, V, 611) * 6) | 0
                  ]
        )
    )
    // A dark sign board with faded gold letters.
    b.L(0.4, 5.8, 8.2, 1.4, (u?, v?, nu?, nv?, U?, V?) =>
        V === 1 && U > 1 && U < 15 && U % 2 === 0 ? 0xb89a4a : 0x2a2028
    )
    b.R(3, 2, 2.4, 3, TX.win(0))
    lean(-0.03, 0.05)
    const u = box(-4.9, -4.9, 4.9, 4.9, 8, 15, TX.timber(0xa89c8c, K.beam, 612))
    u.L(3.7, 2, 2.4, 3, TX.win(1))
    u.R(3.7, 2, 2.4, 3, TX.win(0))
    gable(
        -5.6,
        -5.6,
        5.6,
        5.6,
        14.6,
        10,
        roofT(0x34303a, 613),
        TX.timber(0xa89c8c, K.beam, 614),
        'x',
        0.8
    )
    box(2, -3.8, 3.6, -2.2, 15, 24, TX.brick(0x6a4a3e, 615))
    lean()
    // Dust on the step and a cobweb.
    plot(4.6, -4.4, 14.4, 0xc8c8c8, 1, 0.5)
    plot(4.6, -4, 14, 0xb8b8b8, 1, 0.5)
}
function honeydukes() {
    shadow(-6.5, -5.5, 6.5, 5.5)
    const b = box(-6, -5, 6, 5, 0, 8, TX.stone(0xb8a88e, 620))
    const candy = (U?, V?) => {
        const h = hsh(U, V, 621)
        return h < 0.4
            ? [0xffe04a, 0x7ad8c0, 0xffffff, 0xe03a4a, 0x9a5ad8, 0xff9a3a][
                  (h * 15) | 0
              ]
            : 0xf48ac0
    }
    b.L(1, 0.9, 5, 4.4, shopWin(candy))
    b.L(7.2, 0, 2.6, 5.6, TX.door(3, 6, 0xc8407a))
    b.R(2.5, 0.9, 5, 4.4, shopWin(candy))
    // Pink and white striped awnings.
    surf(
        [-5.2, 5, 6.6],
        [1, 0, 0],
        [0, 0.85, -0.55],
        6,
        2,
        TX.stripe(0xe85a9a, 0xfaf0f4),
        1.05,
        0.6
    )
    surf(
        [6, 4.4, 6.6],
        [0, -1, 0],
        [0.85, 0, -0.55],
        6,
        2,
        TX.stripe(0xe85a9a, 0xfaf0f4),
        0.85,
        0.6
    )
    lean(0.03, 0.03)
    const u = box(
        -6.4,
        -5.4,
        6.4,
        5.4,
        8,
        14.5,
        TX.timber(0xe6cfd8, K.beam, 622)
    )
    u.L(2, 1.8, 2.4, 3, TX.win(1))
    u.L(8, 1.8, 2.4, 3, TX.win(1))
    u.R(3.5, 1.8, 2.4, 3, TX.win(1))
    gable(
        -7.2,
        -6.2,
        7.2,
        6.2,
        14.2,
        9,
        roofT(0, 623),
        TX.timber(0xe6cfd8, K.beam, 624),
        'x',
        0.8
    )
    box(-4.5, -4.2, -2.6, -2.3, 14, 23, TX.brick(C.brick, 625))
    lean()
    // A big lollipop by the door.
    line3([7.6, 6.2, 0], [7.6, 6.2, 5], 0xf4f0e8, 1)
    discY(
        7.6,
        6.3,
        6.4,
        1.5,
        (u2?, v2?, d?) =>
            (((Math.atan2(v2, u2) * 3) / 3.1416 + d * 2.2 + 12) | 0) % 2
                ? 0xf04a8a
                : 0xfaf4f8,
        1.05
    )
}
function hogshead() {
    shadow(-6, -6, 6, 6)
    const grim = TX.stone(0x5e5a52, 630),
        dim = (U?, V?) => (hsh(U >> 1, V, 631) < 0.3 ? 0x5a4a30 : 0x9a7a3a)
    const b = box(-5.5, -5.5, 5.5, 5.5, 0, 8, grim)
    b.L(1, 0, 3, 6, TX.door(3, 6, 0x3a2e24))
    b.L(5.6, 2, 3.6, 3, shopWin(dim))
    b.R(3.5, 2, 3.6, 3, shopWin(dim))
    lean(-0.04, -0.03)
    const u = box(-5.8, -5.8, 5.8, 5.8, 8, 14, TX.stone(0x56524c, 632))
    u.L(2, 1.6, 2.4, 2.8, shopWin(dim))
    u.R(6.5, 1.6, 2.4, 2.8, shopWin(dim))
    const moss = TX.shingle(0x3a3e36, 633)
    gable(
        -6.8,
        -6.8,
        6.8,
        6.8,
        13.6,
        10,
        (u2?, v2?, nu?, nv?, U?, V?) =>
            hsh(U >> 1, V >> 1, 634) < 0.12
                ? 0x4a5a32
                : moss(u2, v2, nu, nv, U, V),
        TX.stone(0x56524c, 635),
        'y',
        0.8
    )
    box(-4.5, -1, -2.6, 0.9, 14, 23.5, TX.stone(0x4a4640, 636))
    lean()
    smoke(-3.5, 0, 23.5, 0x9a9a9a)
    // The sign: a hog's head hung from an iron bracket.
    line3([5.6, 4, 10.5], [8.6, 4, 10.5], 0x2a2420, 1)
    line3([8.2, 4, 10.5], [8.2, 4, 9.4], 0x2a2420, 1)
    blob(8.2, 4, 8, 1.4, 1.3, TX.speck(0x8a5e50, 637))
    blob(9.2, 4.2, 7.6, 0.7, 0.6, TX.flat(0xb08070))
    plot(9.8, 4.4, 7.7, 0x3a2420, 1, 0.6)
    plot(8.6, 5, 8.7, 0x1a1414, 1, 0.6)
    plot(8.4, 4.6, 9.4, 0x6a4038, 1, 0.6)
    plot(7.6, 4.8, 9.4, 0x6a4038, 1, 0.6)
    plot(9.4, 4.8, 7.1, 0xf0e8d8, 1, 0.6)
}
function carter() {
    shadow(-7, -7, 7, 5)
    const plank = TX.plank(0x7a5a3a, 640)
    const b = box(-6.5, -6.5, 6, -3.5, 0, 7, plank)
    box(-6.5, -6.5, -5.5, 3.5, 0, 7, plank)
    surf(
        [-5.5, -3.44, 0],
        [1, 0, 0],
        [0, 0, 1],
        11.5,
        7,
        TX.flat(0x2a2420),
        LL,
        0.4
    )
    b.R(0.5, 1, 2, 2, TX.win(1))
    for (const x of [-6, 5.5]) {
        box(x - 0.4, 3, x + 0.4, 3.8, 0, 7, TX.flat(C.woodD))
    }
    gable(
        -7.4,
        -7.4,
        6.8,
        4.6,
        6.8,
        5.5,
        roofT(K.roof2, 641),
        TX.plank(0x5f4128, 642),
        'x',
        0.8
    )
    // The cart.
    const bed = TX.plank(0xa07848, 643)
    box(-3.5, -1, 3.5, 2.6, 2, 2.8, bed)
    box(-3.5, 2.4, 3.5, 2.8, 2.8, 4, bed)
    box(-3.5, -1.2, 3.5, -0.8, 2.8, 4, bed)
    box(3.1, -1.2, 3.5, 2.8, 2.8, 4, bed)
    wheel(0, 2.9, 1.9)
    line3([3.5, 0, 2.4], [8, 0, 1], 0x5a3e24, 1)
    line3([3.5, 2, 2.4], [8, 2, 1], 0x5a3e24, 1)
    blob(-1.5, 0.8, 3.6, 1.1, 0.9, TX.speck(0xd8c9a0, 644))
    blob(0.8, 1, 3.5, 1, 0.8, TX.speck(0xc8b890, 645))
    crate(-6, 4.5, 0, 2)
    box(4.4, -6, 6.8, -3.6, 0, 2.4, TX.thatch(C.straw, 646))
}
function station() {
    shadow(-8, -7, 24, 23)
    // Rails on sleepers along x.
    for (let x = -7.5; x < 24; x += 1.6) {
        box(x, -6.5, x + 0.8, 0.5, 0, 0.3, TX.flat(0x5a4632))
    }
    line3([-8, -5, 0.5], [24, -5, 0.5], 0x8a8e96, 1)
    line3([-8, -1, 0.5], [24, -1, 0.5], 0x9aa0a8, 1)
    // The platform.
    box(-8, 1, 24, 9, 0, 1.8, TX.stone(0x8a8478, 650), TX.speck(0x9c968a, 651))
    box(-8, 1, 24, 1.6, 1.8, 1.9, TX.flat(0xe0d070))
    // The engine: scarlet boiler, black smokebox, chimney, cab.
    const red = 0xa8221e,
        blk = 0x1e1c20
    const boiler = (x0?, x1?, cy?, cz?, r?) => {
        for (let a = 0; a < 6.283; a += 0.3 / r / R) {
            const y = cy + Math.cos(a) * r,
                z = cz + Math.sin(a) * r,
                l = quant(0.72 + 0.36 * Math.sin(a) + 0.18 * Math.cos(a))
            for (let x = x0; x < x1; x += SS) {
                const band = (((x - x0) * 2) | 0) % 7 === 0
                plot(x, y, z, x < x0 + 1.6 ? blk : band ? C.gold : red, l)
            }
        }
        discX(x0, cy, cz, r, () => 0x2a282c)
    }
    box(-1, -6, 15, 0, 0.6, 2.6, TX.flat(blk))
    boiler(-0.5, 10, -3, 4.8, 2.3)
    cyl(1, -3, 0.8, 7, 11, TX.flat(blk))
    cyl(1, -3, 1.1, 11, 11.8, TX.flat(0x2a282c))
    cyl(5.5, -3, 0.7, 7, 8.5, TX.flat(C.gold))
    const cab = box(10, -6, 15, 0, 2.6, 10, TX.flat(red))
    cab.L(1, 3.6, 3, 2.8, TX.win(1))
    box(9.6, -6.4, 15.4, 0.4, 10, 10.8, TX.flat(blk))
    for (const x of [1.5, 5, 8.5, 12.5]) {
        discY(x, 0.15, 1.6, 1.5, (u?, v?, d?) =>
            d > 1.1 ? 0x2a2a2e : d < 0.4 ? C.gold : red
        )
    }
    blob(1.5, -3, 14, 1.6, 1.3, TX.flat(0xe8eaec))
    blob(3, -3.6, 16.4, 2.1, 1.6, TX.flat(0xdcdee2))
    blob(5.4, -4, 18.6, 2.4, 1.8, TX.flat(0xd0d4d8))
    // A carriage behind.
    const car = box(16, -6, 24, 0, 1.4, 8.5, TX.flat(red))
    for (let k = 0; k < 3; k++) {
        car.L(0.8 + k * 2.5, 4, 1.8, 2.4, TX.win(1))
    }
    gable(15.8, -6.4, 24, 0.4, 8.5, 1.6, TX.flat(blk), null, 'x')
    // The station house, under a steep dark roof.
    const h = box(-6, 11, 9, 21, 0, 9, rubble(0x7a7468, 652))
    h.L(3, 0, 3, 6, TX.door(3, 6, 0x5a2a24))
    h.L(8, 3, 3, 3, TX.win(1))
    h.L(12, 3, 2, 3, TX.win(1))
    h.R(3, 3, 3, 3, TX.win(1))
    gable(
        -6.8,
        10.2,
        9.8,
        21.8,
        8.7,
        9,
        roofT(0, 653),
        rubble(0x7a7468, 654),
        'x',
        0.8
    )
    box(-3, 13, -1, 15, 14, 21, TX.brick(C.brick, 655))
    // A canopy over the platform.
    for (const x of [-5, 3, 9]) {
        box(x - 0.3, 7.5, x + 0.3, 8.1, 1.8, 8, TX.flat(0x2a3a2e))
    }
    gable(-6.5, 3, 10.5, 11, 8, 2, TX.shingle(0x3a4a3e, 656), null, 'x')
    // The sign.
    for (const x of [15, 20]) {
        box(x - 0.25, 7.5, x + 0.25, 8, 1.8, 6.5, TX.flat(0x2a2a2e))
    }
    surf(
        [14.4, 8.06, 5],
        [1, 0, 0],
        [0, 0, 1],
        6.2,
        1.6,
        (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || V === 0 || U === NU - 1 || V === NV - 1
                ? 0x2a2a2e
                : V === 1 && U % 2 === 1 && U > 1 && U < NU - 2
                  ? 0x2a2a2e
                  : 0xa8221e,
        LL,
        0.5
    )
    // A lamp post.
    line3([21.5, 4, 1.8], [21.5, 4, 8], 0x2a2a2e, 1)
    plot(21.5, 4, 8.4, 0xffe6a0, 1.2, 0.5)
    plot(21.9, 4, 8.4, 0xf0b54c, 1.1, 0.5)
    plot(21.5, 4, 8.8, 0xf0b54c, 1.1, 0.5)
}

/* ---------- grounds ---------- */
function boathouse() {
    shadow(-7, -6, 3, 6)
    surf(
        [-1, -8, 0.04],
        [1, 0, 0],
        [0, 1, 0],
        9,
        16,
        (u?, v?, nu?, nv?, U?, V?) =>
            hsh(U >> 1, V, 660) < 0.08
                ? 0x9ad0e6
                : hsh(U, V >> 1, 661) < 0.2
                  ? 0x3a86aa
                  : C.water,
        1
    )
    box(-7, -6, 3, 6, 0, 1.2, cst2(662))
    const b = box(-6.5, -5.5, 2.5, 5.5, 1.2, 8, TX.plank(0x7a5a3a, 663))
    b.L(2, 2, 2.4, 2.4, TX.win(1))
    b.L(5.5, 0, 2.4, 4.4, TX.door(3, 5))
    surf(
        [2.56, 3, 1.2],
        [0, -1, 0],
        [0, 0, 1],
        6,
        5.2,
        (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            U === 0 || U === NU - 1 || V === NV - 1 ? 0x4a3828 : 0x16181e,
        LR,
        0.5
    )
    gable(
        -7.3,
        -6.3,
        3.3,
        6.3,
        7.8,
        6,
        roofT(K.roof2, 664),
        TX.plank(0x5f4128, 665),
        'x',
        0.8
    )
    // A jetty and a little boat with a lantern.
    box(2.5, -5.5, 8, -3.5, 0, 1, TX.plank(0x9a7448, 666))
    for (const x of [4, 7.5]) {
        box(x - 0.3, -5.7, x + 0.3, -5.1, 0, 1.6, TX.flat(C.woodD))
    }
    const bx = 5.2,
        by = 2.5
    for (let x = -2.6; x <= 2.6; x += SS / 2) {
        for (let y = -1.3; y <= 1.3; y += SS / 2) {
            const e = (x / 2.6) ** 2 + (y / 1.3) ** 2
            if (e > 1) {
                continue
            }
            if (e > 0.62) {
                for (let z = 0.1; z < 1.1; z += SS) {
                    plot(
                        bx + x,
                        by + y,
                        z,
                        tw(0x6a4a2e, z > 0.8 ? 1.15 : 1),
                        y > 0 ? LL : LR
                    )
                }
            } else {
                plot(
                    bx + x,
                    by + y,
                    0.5,
                    Math.abs(x) < 0.4 ? 0x8a6a42 : 0x3a2a1c,
                    1
                )
            }
        }
    }
    line3([bx + 2.4, by, 1.1], [bx + 2.4, by, 2.4], 0x2a2420, 1)
    plot(bx + 2.4, by, 2.7, 0xffe6a0, 1.2, 0.5)
}
function greenhouse() {
    shadow(-7, -5, 23, 21)
    const glass = (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        if (U % 5 === 0 || V % 6 === 0 || U === NU - 1 || V === NV - 1) {
            return 0xe4ece6
        }
        if (V < NV * 0.6 && hsh(U >> 1, V >> 1, 670) < 0.55) {
            return [0x3f7a34, 0x5a9a40, 0x2f6a30, 0x7ab04a][
                (hsh(U, V, 671) * 4) | 0
            ]
        }
        return (U + V) % 9 === 0 ? 0xe4f4f0 : 0xa8d2c8
    }
    const roofG = (u?, v?, nu?, nv?, U?, V?) =>
        U % 5 === 0 || V % 6 === 0
            ? 0xe4ece6
            : (U + V) % 11 === 0
              ? 0xe8f6f2
              : 0x9cc8c0
    box(-6, -4, 22, 8, 0, 1.4, TX.brick(C.brick, 672))
    const g = box(-6, -4, 22, 8, 1.4, 8, glass)
    g.R(4, 0, 3, 5.4, TX.door(3, 6, 0x5a7a5a))
    gable(-6.3, -4.3, 22.3, 8.3, 8, 5, roofG, glass, 'x', 0.3)
    box(4, 11, 19, 20, 0, 1.2, TX.brick(C.brick, 673))
    box(4, 11, 19, 20, 1.2, 6.5, glass)
    gable(3.7, 10.7, 19.3, 20.3, 6.5, 4, roofG, glass, 'y', 0.3)
    // Pots of mandrakes and a bench of seedlings.
    for (let k = 0; k < 5; k++) {
        const x = -4 + k * 1.8,
            y = 12 + (k % 2) * 1.6
        cyl(x, y, 0.7, 0, 1.2, TX.flat(0xa05a3a), TX.flat(0x4a3a2a))
        foliage(x, y, 1.7, 0.7, 0.6, TX.leaf(0x4f8a3a, 674), 30 + k)
    }
    box(-5, 16, 2, 18, 0, 2.2, TX.plank(0x8a6a42, 675), (u?, v?) =>
        hsh(u, v, 676) < 0.5 ? 0x5a9a40 : 0x6a4a2e
    )
}
function pumpkins() {
    surf(
        [-7.5, -7.5, 0],
        [1, 0, 0],
        [0, 1, 0],
        31,
        31,
        (u?, v?, nu?, nv?, U?, V?) => {
            const f = V % 8
            return tw(
                0x6a5030,
                (f === 0 ? 0.75 : f === 1 ? 1.08 : 1) *
                    (hsh(U, V, 680) < 0.12 ? 0.86 : 1)
            )
        },
        1
    )
    const leaf = TX.leaf(0x3f7a34, 681)
    for (let k = 0; k < 40; k++) {
        const x = -5.5 + hsh(k, 1, 682) * 27,
            y = -5.5 + hsh(k, 2, 682) * 27
        foliage(x, y, 0.5, 1.2, 0.5, leaf, 40 + k)
    }
    const pump = (x?, y?, r?, s?) => {
        blob(x, y, r * 0.75, r, r * 0.75, (u?, v?, nu?, nv?, U?, V?) =>
            tw(0xe07a1e, U % 4 === 0 ? 0.78 : hsh(U, V, s) < 0.1 ? 0.92 : 1)
        )
        line3([x, y, r * 1.45], [x + 0.3, y, r * 1.45 + 0.8], 0x3a5a2a, 1)
    }
    for (let k = 0; k < 16; k++) {
        const x = -4 + (k % 4) * 7 + hsh(k, 3, 683) * 2,
            y = -4 + ((k / 4) | 0) * 7 + hsh(k, 4, 683) * 2
        if (x > 12 && y > 12) {
            continue
        }
        pump(x, y, 1.1 + hsh(k, 5, 683) * 0.9, 684 + k)
    }
    pump(17.5, 17.5, 3.6, 700)
    // A scarecrow.
    line3([10, 10, 0], [10, 10, 7], C.woodD, 1)
    line3([10, 8.2, 5.2], [10, 11.8, 5.2], C.woodD, 1)
    box(9.5, 9.2, 10.5, 10.8, 3, 5.6, TX.flat(0x6a5a8a))
    blob(10, 10, 7.3, 0.7, 0.7, TX.flat(0xd8c08a))
    cone(10, 10, 1.4, 7.6, 2, TX.flat(0x3a2a24))
    fence(-7.5, -7.5, 23.5, 23.5, 2)
}
function hut() {
    shadow(-6.5, -6.5, 6.5, 6.5)
    const st = TX.stone(0x8a8276, 710)
    cyl(0, 0, 5.4, 0, 7.5, st)
    cylPatch(0, 0, 5.4, 0.95, 0, 3.4, 6, adoor(0x6a4a2a))
    cylPatch(0, 0, 5.4, 0.1, 2.6, 1.8, 2.4, TX.win(1))
    cylPatch(0, 0, 5.4, 1.9, 2.6, 1.8, 2.4, TX.win(1))
    cone(0, 0, 6.6, 7.2, 8, TX.shingle(0x4a3a30, 711))
    box(-5.4, -2, -2.4, 1, 0, 17, TX.stone(0x7a7268, 712))
    box(
        -5.6,
        -2.2,
        -2.2,
        1.2,
        17,
        17.8,
        TX.stone(0x6a645c, 713),
        TX.flat(0x2a2420)
    )
    smoke(-3.9, -0.5, 18)
    // A woodpile, a crossbow and pumpkins.
    box(-6.5, 4, -3, 6.5, 0, 1.8, TX.hplank(C.wood, 714), TX.flat(0xc49a62))
    blob(5.5, 4.5, 1, 1.4, 1, TX.flat(0xe07a1e))
    blob(4, 6.5, 0.7, 0.9, 0.7, TX.flat(0xe07a1e))
}
function paddock() {
    surf(
        [-7.5, -7.5, 0.02],
        [1, 0, 0],
        [0, 1, 0],
        31,
        31,
        (u?, v?, nu?, nv?, U?, V?) => {
            const n = hsh(U >> 2, V >> 2, 720)
            return n < 0.12
                ? 0x7a6040
                : tw(0x5a8a3a, hsh(U, V, 721) < 0.2 ? 0.88 : n > 0.8 ? 1.06 : 1)
        },
        1
    )
    // A lean-to shelter in the far corner.
    box(-7, -7, 3, -5.5, 0, 6, TX.plank(0x7a5a3a, 722))
    box(-7, -5.5, -5.5, 3, 0, 6, TX.plank(0x7a5a3a, 723))
    surf(
        [-7.5, -7.5, 6],
        [1, 0, 0],
        [0, 0.8, -0.35],
        11,
        11,
        TX.thatch(0x9a8050, 724),
        1.1
    )
    box(-4, -4, -1, -1, 0, 1.6, TX.thatch(C.straw, 725))
    // A trough.
    box(14, -4, 20, -2, 0, 1.6, TX.plank(0x7a5a3a, 726), TX.flat(C.water))
    // The hippogriff: grey horse body, feathered white head, folded wings.
    const hx = 9,
        hy = 10
    const grey = TX.speck(0x8a8a8c, 727)
    for (const [dx, dy, c] of [
        [-2.2, -0.9, 0x6a6a6c],
        [-2.2, 0.9, 0x7a7a7c],
        [2, -0.9, 0xd0a040],
        [2, 0.9, 0xd8b050],
    ]) {
        line3([hx + dx, hy + dy, 0], [hx + dx, hy + dy, 3.6], c, 1, 1)
    }
    blob(hx - 1.4, hy, 4.4, 2.3, 1.7, grey)
    blob(hx + 1.2, hy, 4.7, 2.2, 1.8, TX.speck(0x9a9a9c, 728))
    blob(hx + 3.4, hy, 6.4, 1.1, 1.5, TX.speck(0xe8e6e0, 729))
    blob(hx + 4.2, hy, 7.8, 1.1, 1, TX.speck(0xf0eee8, 730))
    line3([hx + 5.1, hy, 7.8], [hx + 5.9, hy, 7.3], 0xd8a030, 1, 1)
    plot(hx + 4.8, hy + 0.7, 8.2, 0xe08a20, 1, 0.6)
    plot(hx + 4.3, hy + 0.6, 8.8, 0xd0d0d0, 1, 0.6)
    for (let k = 0; k < 6; k++) {
        line3(
            [hx - 2.4 + k * 0.6, hy + 1.6, 6 + k * 0.15],
            [hx + 1.6 + k * 0.25, hy + 1.9, 5.2 - k * 0.35],
            k % 2 ? 0xb8b8bc : 0xd8d8dc,
            LL
        )
    }
    line3([hx - 3.6, hy, 5], [hx - 5, hy + 0.3, 2.4], 0x5a5a5c, 1, 1)
    fence(-7.5, -7.5, 23.5, 23.5, 2)
}
function pitch() {
    const cx = 24,
        cy = 24,
        a = 30,
        b = 21
    surf(
        [-8, -8, 0.03],
        [1, 0, 0],
        [0, 1, 0],
        64,
        64,
        (u?, v?, nu?, nv?, U?, V?) => {
            const x = -8 + U / R - cx,
                y = -8 + V / R - cy,
                e = (x / a) ** 2 + (y / b) ** 2
            if (e > 1) {
                return -1
            }
            if (e > 0.955) {
                return 0x4a7a34
            }
            const line =
                (e > 0.9 && e < 0.92) ||
                Math.abs(Math.hypot(x, y) - 5) < 0.3 ||
                (Math.abs(x) < 0.25 && Math.abs(y) < 4.5) ||
                Math.abs(Math.hypot(Math.abs(x) - a, y) - 9) < 0.3
            if (line) {
                return 0xeef0e8
            }
            return tw(0x5c9a42, (((x + 64) / 4) | 0) % 2 ? 1.06 : 0.94)
        },
        1
    )
    // Three golden hoops at each end.
    for (const hx of [cx - a + 4, cx + a - 4]) {
        for (const [dy, hh] of [
            [-5, 17],
            [0, 23],
            [5, 17],
        ]) {
            line3([hx, cy + dy, 0], [hx, cy + dy, hh], 0xc8962e, 1, 1)
            ring(hx, cy + dy, hh + 2.7, 2.6, 0xe0b040, 'y', 0.6)
        }
    }
    // Small stands in house colours along the far sides.
    const stand = (x?, y?, c?, s?) => {
        for (const [dx, dy] of [
            [0, 0],
            [4, 0],
            [0, 4],
            [4, 4],
        ]) {
            box(
                x + dx - 0.3,
                y + dy - 0.3,
                x + dx + 0.3,
                y + dy + 0.3,
                0,
                9,
                TX.flat(0x6a4a2e)
            )
        }
        line3([x, y + 4, 1], [x + 4, y + 4, 8], 0x5a3e24, LL)
        line3([x + 4, y, 1], [x + 4, y + 4, 8], 0x5a3e24, LR)
        box(
            x - 0.4,
            y - 0.4,
            x + 4.4,
            y + 4.4,
            9,
            12.5,
            (u?, v?, nu?, nv?, U?, V?) =>
                V === 0 ? tw(c, 0.7) : (U >> 1) % 2 ? c : tw(c, 0.82),
            TX.plank(0x9a7448, s)
        )
        pyramid(
            x - 0.8,
            y - 0.8,
            x + 4.8,
            y + 4.8,
            15,
            5,
            TX.shingle(tw(c, 0.8), s + 1)
        )
        for (const [dx, dy] of [
            [-0.4, -0.4],
            [4.4, -0.4],
            [-0.4, 4.4],
            [4.4, 4.4],
        ]) {
            line3([x + dx, y + dy, 12.5], [x + dx, y + dy, 15], 0x5a3e24, 1)
        }
    }
    const H4 = [...HOUSE, ...HOUSE]
    for (let k = 0; k < 4; k++) {
        stand(6 + k * 9.5, -6.5, H4[k], 740 + k * 2)
    }
    for (let k = 0; k < 3; k++) {
        stand(-6.5, 12 + k * 9.5, H4[k + 1], 750 + k * 2)
    }
}
function stairs() {
    shadow(-7, -5, 7, 5)
    const sst = cst(760),
        stop = TX.speck(0xa8b0ba, 761)
    for (let k = 0; k < 8; k++) {
        box(-7, -4, 7 - k * 1.75, 4, 0, (k + 1) * 1.1, sst, stop)
    }
    for (let k = 0; k < 8; k++) {
        const x1 = 7 - k * 1.75
        box(-7, 4, x1, 5.2, 0, (k + 1) * 1.1 + 1, cst2(762), stop)
        box(-7, -5.2, x1, -4, 0, (k + 1) * 1.1 + 1, cst2(762), stop)
    }
}
function viaduct(o?) {
    GV.cur.swap = !!o.sw
    const st = cst(770),
        stD = cst2(771),
        T = 3.2,
        top = 11,
        P = 2.4,
        A = 5.6,
        Z0 = 3
    // Spandrel walls: a pier in the middle and half an arch on each side,
    // so a run of tiles makes a row of arches.
    const hole = (x?, z?) =>
        Math.abs(x) > P &&
        (z < Z0 ||
            Math.min(Math.hypot(x - 8, z - Z0), Math.hypot(x + 8, z - Z0)) < A)
    surf(
        [-8, T, 0],
        [1, 0, 0],
        [0, 0, 1],
        16,
        top,
        (u?, v?, nu?, nv?, U?, V?) =>
            hole(-8 + U / R, V / R) ? -1 : st(u, v, nu, nv, U, V),
        LL
    )
    // The underside of the arches.
    for (let x = P; x <= 8; x += SS) {
        for (const sx of [-1, 1]) {
            const zz = Z0 + Math.sqrt(Math.max(0, A * A - (x - 8) * (x - 8)))
            for (let y = -T; y < T; y += SS) {
                plot(
                    sx * x,
                    y,
                    zz,
                    tw(
                        K.st2,
                        hsh((x * 4) | 0, (y * 2) | 0, 772) < 0.3 ? 0.9 : 1
                    ),
                    0.66
                )
            }
        }
    }
    // The inner face of the pier, the deck, parapets and the cut end.
    surf([P, T, 0], [0, -1, 0], [0, 0, 1], 2 * T, Z0, stD, LR)
    surf(
        [-8, -T, top],
        [1, 0, 0],
        [0, 1, 0],
        16,
        2 * T,
        TX.speck(0x9aa2ac, 773),
        1.12
    )
    surf([8, T, Z0 + A], [0, -1, 0], [0, 0, 1], 2 * T, top - Z0 - A, st, LR)
    box(-8, T - 0.8, 8, T, top, top + 1.8, st, ctop(774))
    box(-8, -T, 8, -T + 0.8, top, top + 1.8, stD, ctop(774))
    box(-P - 0.4, T, P + 0.4, T + 0.5, 0, Z0 + 1, cst2(775), ctop(774))
    GV.cur.swap = false
}
function knight() {
    shadow(-4, -4, 4, 4)
    box(-3.5, -3.5, 3.5, 3.5, 0, 2.4, cst2(780), ctop(781))
    box(-2.9, -2.9, 2.9, 2.9, 2.4, 3.2, cst(782), ctop(781))
    const s = TX.speck(0xa4acb6, 783),
        sD = TX.speck(0x8c949e, 784)
    // Legs apart, a skirt of plates, a broad breastplate.
    box(-0.8, -1.7, 0.8, -0.4, 3.2, 8.4, sD)
    box(-0.8, 0.4, 0.8, 1.7, 3.2, 8.4, sD)
    box(-1.1, -1.8, 1.1, 1.8, 8, 9.8, s)
    box(-1, -1.6, 1.1, 1.6, 9.8, 12.8, s)
    box(-1.3, -2.4, 1.3, 2.4, 12, 13.2, s)
    box(-0.9, -0.9, 0.9, 0.9, 13.2, 15.4, s)
    surf(
        [0.96, 0.7, 14.2],
        [0, -1, 0],
        [0, 0, 1],
        1.4,
        0.3,
        TX.flat(0x2a2e36),
        LR,
        0.5
    )
    line3([-0.4, 0, 15.4], [-1.6, 0, 17], 0x9aa2ac, 1, 1)
    // A kite shield on the left arm.
    surf(
        [-1.2, 2.5, 6.8],
        [1, 0, 0],
        [0, 0, 1],
        2.6,
        5,
        (u?, v?, nu?, nv?, U?, V?, NU?, NV?) =>
            V < 3 && (U < 3 - V || U > NU - 4 + V)
                ? -1
                : U === 0 || U === NU - 1 || V === NV - 1
                  ? 0x7a828c
                  : U === NU >> 1 || V === 6
                    ? 0xbac2ca
                    : 0x9aa2ac,
        LL,
        0.5
    )
    // The right arm raises a long sword.
    box(-0.2, -2.9, 0.9, -2.1, 11, 13, sD)
    line3([0.6, -2.6, 13.4], [1.6, -3.4, 22], 0xc4ccd4, 1, 1)
    line3([0.1, -2.2, 13.2], [1.2, -3.2, 13.6], 0x8a929c, 1)
}
function willow() {
    shadow(-7, -6, 7, 6)
    const bark = TX.plank(0x7a6248, 790)
    // A short, thick, twisted trunk and roots.
    cyl(0, 0, 2.1, 0, 4, bark)
    cyl(0.4, 0.3, 1.8, 4, 8, bark)
    cyl(-0.1, 0.7, 1.5, 8, 11, bark)
    for (const [x, y] of [
        [3.2, 1],
        [-2.6, 2.6],
        [1, -3.2],
        [-2.8, -1.8],
    ]) {
        line3([0, 0, 1.6], [x, y, 0], 0x6a5440, 1, 1)
    }
    // A crown of leaves.
    foliage(0.4, 0.6, 14.5, 3.6, 2.6, TX.leaf(0x5f8436, 792), 60)
    foliage(-2.4, 1.8, 13, 2.4, 1.8, TX.leaf(0x6f9440, 793), 61)
    foliage(2.4, -1, 13.4, 2.2, 1.8, TX.leaf(0x58803a, 794), 62)
    // Long branches arc out of it and whip down, hung with leaves.
    for (let k = 0; k < 9; k++) {
        const a = k * 0.7 + hsh(k, 1, 791) * 0.4,
            ca = Math.cos(a),
            sa = Math.sin(a),
            z0 = 12 + hsh(k, 2, 791) * 2,
            reach = 5.5 + hsh(k, 3, 791) * 2
        let px = ca * 2,
            py = sa * 2,
            pz = z0
        for (let t = 1; t <= 9; t++) {
            const s = t / 9,
                d = 2 + reach * s,
                z = z0 + 3 * s - 11 * s * s * s,
                nx = ca * d + Math.sin(s * 4 + k) * 0.6,
                ny = sa * d
            line3([px, py, pz], [nx, ny, z], t < 4 ? 0x6a5440 : 0x7a6448, 1)
            plot(nx, ny, z - 0.4, t % 2 ? 0x7a9e44 : 0x5f8a38, 1.05, 0.4)
            plot(nx + 0.3, ny - 0.3, z - 0.9, 0x5f8a38, 1, 0.4)
            px = nx
            py = ny
            pz = z
        }
    }
}
function beacon(f?) {
    shadow(-4, -4, 4, 4)
    box(-3.5, -3.5, 3.5, 3.5, 0, 1.4, cst2(800), ctop(801))
    box(-2.4, -2.4, 2.4, 2.4, 1.4, 6.5, cst(802), ctop(801))
    box(-3, -3, 3, 3, 6.5, 7.4, cst2(803), TX.speck(0x9aa2ac, 804))
    blob(0, 0, 11, 2.1, 2.1, TX.flat(0xeef4ff))
    for (let a = 0; a < 6.283; a += 0.12) {
        const r = 3.4 + Math.sin(a * 3 + (f || 0)) * 0.3
        if (((a * 10) | 0) % 3 !== 0) {
            plot(
                r * Math.cos(a),
                r * Math.sin(a),
                11 + Math.sin(a * 2) * 0.6,
                0xd8e8ff,
                1.15,
                2
            )
        }
    }
    sparks(0, 0, 13, 3, 10, 0xe8f2ff, 805)
}
function wardStone(m?) {
    // A faint line of light runs along the ground to each joined stone.
    for (const [bit, dx, dy] of [
        [1, 1, 0],
        [2, -1, 0],
        [4, 0, 1],
        [8, 0, -1],
    ]) {
        if (m & bit) {
            for (let t = 2.2; t <= 8; t += SS) {
                if (((t * R * 2) | 0) % 3 !== 0) {
                    plot(
                        dx * t,
                        dy * t,
                        0.05,
                        t % 2 < 1 ? 0x8fd8ff : 0x5fb0e8,
                        1.12,
                        -2
                    )
                }
            }
        }
    }
    shadow(-2.4, -2, 2.4, 2)
    const g = TX.stone(0x868c94, 810),
        gt = TX.speck(0x8c929a, 811)
    box(-1.8, -1.3, 1.8, 1.3, 0, 8.5, g, gt)
    pyramid(-1.8, -1.3, 1.8, 1.3, 8.5, 1.6, gt)
    // A column of glowing runes down each face.
    const rune = (s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const cy = V % 5,
            g2 = hsh(0, (V / 5) | 0, s)
        if (cy >= 3 || U > 2) {
            return -1
        }
        const on =
            (g2 < 0.35 && U === 1) ||
            (g2 >= 0.35 && g2 < 0.7 && U === cy) ||
            (g2 >= 0.7 && (cy === 1 || U === 1))
        return on ? (cy === 0 ? 0x7ac8f0 : 0xa8e8ff) : -1
    }
    surf([-0.75, 1.36, 1.6], [1, 0, 0], [0, 0, 1], 1.5, 6, rune(812), 1.12, 0.5)
    surf([1.86, 0.75, 2.2], [0, -1, 0], [0, 0, 1], 1.5, 5, rune(813), 1.05, 0.5)
    sparks(0, 0, 3, 2.6, 4, 0x9fe4ff, 814)
}

/* ---------- the hook ---------- */
export function hpRecipe(t?, o?) {
    const f = o.f || 0,
        m = o.m || 0,
        FC = FCOL[o.c || 0]
    switch (t) {
        case 'keep':
            greatHall(o.tier || 1, o)
            return true
        case 'wall':
            wing(m)
            return true
        case 'tower':
            shadow(-6, -6, 6, 6)
            wingArms(m, 4.2, 3.2, 12, 333)
            rtower(0, 0, 4.8, 26, 17, 820)
            cylPatch(0, 0, 4.8, 0.8, 8, 1.8, 4, arch(1))
            cylPatch(0, 0, 4.8, 1.7, 16, 1.6, 3.6, arch(0))
            cylPatch(0, 0, 4.8, 0.2, 19, 1.6, 3.6, arch(1))
            flag(0, 0, 46, 7, FC, f, C.gold)
            return true
        case 'gate': {
            GV.cur.swap = !!o.sw
            shadow(-8, -4, 8, 4)
            surf(
                [-3, -4.5, 0],
                [1, 0, 0],
                [0, 1, 0],
                6,
                9,
                TX.speck(0xa98f62, 50),
                0.8
            )
            const st = cst(830),
                top = ctop(831)
            box(-8, -4.5, -3, 4.5, 0, 15, st, top)
            box(3, -4.5, 8, 4.5, 0, 15, st, top)
            const ln = box(-3, -4.5, 3, 4.5, 8, 15, st, top)
            const inside = o.op
                ? (V?) => tw(0x16141c, 1 + V * 0.02)
                : (V?, U?) =>
                      V % 6 === 3 ? 0x3a3f45 : tw(C.woodD, U % 2 ? 1 : 0.78)
            surf(
                [-3, 3.2, 0],
                [1, 0, 0],
                [0, 0, 1],
                6,
                8,
                (u?, v?, nu?, nv?, U?, V?) => inside(V, U),
                LL,
                0.2
            )
            // A pointed arch cut into the face of the lintel.
            ln.L(0, 0, 6, 3.2, (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
                const x = Math.abs(U - (NU - 1) / 2) / (NU / 2),
                    k = (V + 0.5) / NV
                const inArch = x < 1 - k * k * 0.95 - k * 0.05
                if (!inArch) {
                    return x < 1.12 - k * k * 0.95 - k * 0.05 ? 0xa4acb6 : -1
                }
                return inside(V + 16, U)
            })
            ln.L(2.1, 4, 1.8, 2.2, (u?, v?, nu?, nv?, U?, V?) =>
                V === 4 || U === 0 || U === 3 ? C.gold : FC
            )
            for (const x of [-3.6, 3.6]) {
                plot(x, 4.6, 7, 0xffd060, 1.2, 0.6)
                plot(x, 4.6, 6.5, 0xff9a2a, 1.1, 0.6)
            }
            gable(-8.6, -5.2, 8.6, 5.2, 14.7, 6, slate(832), cst(830), 'x', 0.6)
            spire(0, 0, 1.3, 19.5, 6, slate(833))
            for (const x of [-5.5, 5.5]) {
                cyl(x, 4.5, 1, 0, 17, cst2(834))
                spire(x, 4.5, 1.3, 17, 4, slate(835))
            }
            GV.cur.swap = false
            return true
        }
        case 'ward':
            wardStone(m)
            return true
        case 'gryff':
            houseTower(0, f)
            return true
        case 'huff':
            houseTower(1, f)
            return true
        case 'raven':
            houseTower(2, f)
            return true
        case 'slyth':
            houseTower(3, f)
            return true
        case 'charms':
        case 'transfig':
        case 'history':
            classroom(t)
            return true
        case 'potions':
            potions()
            return true
        case 'divin':
            divination()
            return true
        case 'dada':
            dada(f)
            return true
        case 'astro':
            astronomy()
            return true
        case 'library':
            library()
            return true
        case 'hospital':
            hospital(f)
            return true
        case 'kitchens':
            kitchens()
            return true
        case 'owlery':
            owlery()
            return true
        case 'staff':
            staff()
            return true
        case 'grand':
            grandStair()
            return true
        case 'ror':
            roomOfRequirement()
            return true
        case 'station':
            station()
            return true
        case 'carter':
            carter()
            return true
        case 'scriv':
            scriv(f)
            return true
        case 'wandmaker':
            wandmaker()
            return true
        case 'honeydukes':
            honeydukes()
            return true
        case 'hogshead':
            hogshead()
            return true
        case 'boathouse':
            boathouse()
            return true
        case 'greenhouse':
            greenhouse()
            return true
        case 'pumpkin':
            pumpkins()
            return true
        case 'hut':
            hut()
            return true
        case 'paddock':
            paddock()
            return true
        case 'pitch':
            pitch()
            return true
        case 'stairs':
            stairs()
            return true
        case 'viaduct':
            viaduct(o)
            return true
        case 'knight':
            knight()
            return true
        case 'willow':
            willow()
            return true
        case 'beacon':
            beacon(f)
            return true
    }
    return false
}

/* ---------- creatures ---------- */
/* Creatures do not use the person drawing in unitSprite. Each is drawn here
   in a small pixel grid; frame 0 and 1 make a two-step walk (or a flap, or a
   sway). Returns null for roles that are not creatures. */
const CREATURE = {
    pixie: [16, 22],
    niffler: [20, 14],
    grindylow: [22, 22],
    boggart: [22, 28],
    spider: [36, 22],
    troll: [36, 48],
    dementor: [22, 42],
    giant: [44, 64],
}
export function hpUnit(role?, frame?, vr?) {
    const D = CREATURE[role]
    if (!D) {
        return null
    }
    const w = D[0],
        h = D[1],
        px = new Uint8ClampedArray(w * h * 4),
        fr = frame ? 1 : 0
    const set = (x?, y?, c?) => {
        x = Math.round(x)
        y = Math.round(y)
        if (x < 0 || y < 0 || x >= w || y >= h || c < 0) {
            return
        }
        const k = (x + y * w) * 4
        px[k] = (c >> 16) & 255
        px[k + 1] = (c >> 8) & 255
        px[k + 2] = c & 255
        px[k + 3] = 255
    }
    const Rr = (x?, y?, ww?, hh?, c?) => {
        for (let j = y; j < y + hh; j++) {
            for (let i = x; i < x + ww; i++) {
                set(i, j, c)
            }
        }
    }
    const line = (x0?, y0?, x1?, y1?, c?) => {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
        for (let k = 0; k <= n; k++) {
            set(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, c)
        }
    }
    /* A shaded ellipse: lit at the top left, dark at the bottom right. */
    const ell = (cx?, cy?, rx?, ry?, c?, s?, fur?) => {
        for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
            for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
                const dx = (x - cx) / rx,
                    dy = (y - cy) / ry,
                    d = dx * dx + dy * dy
                if (d > 1) {
                    continue
                }
                let l = 1 - 0.28 * (dx + dy) * 0.5 - (d > 0.7 ? 0.08 : 0)
                if (fur && hsh(x, y, s) < fur) {
                    l *= 0.82
                }
                set(x, y, tw(c, Math.max(0.5, l)))
            }
        }
    }
    switch (role) {
        case 'pixie': {
            const b = 0x3a78d8,
                wing = 0xcfe6ff,
                bob = fr
            // Wings: up in one frame, down in the other.
            if (fr) {
                line(7, 9 + bob, 1, 12 + bob, wing)
                line(7, 10 + bob, 2, 13 + bob, tw(wing, 0.9))
                line(9, 9 + bob, 15, 12 + bob, wing)
                line(9, 10 + bob, 14, 13 + bob, tw(wing, 0.9))
            } else {
                line(7, 9, 2, 3, wing)
                line(7, 10, 1, 5, tw(wing, 0.9))
                line(9, 9, 14, 3, wing)
                line(9, 10, 15, 5, tw(wing, 0.9))
            }
            ell(8, 6 + bob, 2.6, 2.6, b, 0)
            set(5, 4 + bob, b)
            set(4, 3 + bob, b)
            set(11, 4 + bob, tw(b, 0.8))
            set(12, 3 + bob, tw(b, 0.8))
            set(7, 6 + bob, 0x101018)
            set(9, 6 + bob, 0x101018)
            set(8, 8 + bob, 0x1a2a5a)
            ell(8, 11 + bob, 1.6, 2.4, tw(b, 0.9), 0)
            line(7, 13 + bob, 6, 15 + bob, tw(b, 0.8))
            line(9, 13 + bob, 10, 15 + bob, tw(b, 0.7))
            line(6, 10 + bob, 5, 12 + bob, b)
            line(10, 10 + bob, 11, 12 + bob, tw(b, 0.8))
            break
        }
        case 'niffler': {
            const b = 0x26232a
            for (const [x, o] of [
                [6, fr],
                [12, -fr],
            ]) {
                Rr(x + o, 10, 2, 3, 0x1a181c)
                set(x + o + 1, 12, 0x3a3640)
            }
            ell(9, 7, 6.5, 4.2, b, 920, 0.3)
            ell(15.5, 6, 2.6, 2.4, tw(b, 1.1), 921, 0.2)
            Rr(17, 6, 3, 2, 0xc8967a)
            set(19, 7, 0xa87a62)
            set(16, 5, 0xf0f0f0)
            set(3, 8, C.gold)
            set(4, 9, tw(C.gold, 0.8))
            break
        }
        case 'grindylow': {
            const g = 0x4f8a5a
            // Water round its middle.
            for (let x = 1; x < w - 1; x++) {
                set(
                    x,
                    15 + ((x + fr) % 4 === 0 ? 1 : 0),
                    x % 3 ? 0x8fc8e0 : 0xc8e8f4
                )
            }
            for (let k = 0; k < 4; k++) {
                line(7 + k * 2, 16, 5 + k * 3 + (fr ? 1 : -1), 21, tw(g, 0.8))
            }
            ell(11, 11, 4, 4.2, g, 0)
            ell(11, 5, 3.6, 3.4, tw(g, 1.06), 0)
            line(8, 2, 6, 0, tw(g, 0.7))
            line(14, 2, 16, 0, tw(g, 0.7))
            Rr(9, 4, 2, 2, 0xf0e070)
            Rr(13, 4, 2, 2, 0xf0e070)
            set(9, 5, 0x101010)
            set(14, 5, 0x101010)
            line(10, 7, 13, 7, 0x1a2a1a)
            // Long thin arms and fingers reaching out.
            line(7, 9, 2, 6 + fr, tw(g, 0.9))
            line(2, 6 + fr, 0, 4 + fr, tw(g, 0.9))
            line(2, 6 + fr, 0, 7 + fr, tw(g, 0.9))
            line(15, 9, 20, 7 - fr, tw(g, 0.75))
            line(20, 7 - fr, 21, 5 - fr, tw(g, 0.75))
            line(20, 7 - fr, 21, 8 - fr, tw(g, 0.75))
            break
        }
        case 'boggart': {
            // A dark shape that will not hold still.
            for (let y = 2; y < h - 1; y++) {
                for (let x = 1; x < w - 1; x++) {
                    const dx = (x - 11) / 9,
                        dy = (y - 15) / 12,
                        n = hsh(x >> 1, (y >> 1) + fr * 7, 930) * 0.35,
                        d = dx * dx + dy * dy + n
                    if (d < 0.95) {
                        set(
                            x,
                            y,
                            d > 0.75
                                ? 0x3a2e4a
                                : hsh(x, y, 931 + fr) < 0.15
                                  ? 0x2a2236
                                  : 0x16121e
                        )
                    }
                }
            }
            set(8, 11, 0xe8e0f0)
            set(13, 11, 0xe8e0f0)
            set(8, 12, 0x8a80a0)
            set(13, 12, 0x8a80a0)
            break
        }
        case 'spider': {
            const b = 0x1c1a1e
            // Eight legs, bent, half on the far side.
            const legs = [
                [12, 10, 4, 3, 1, 16],
                [14, 10, 9, 2, 6, 17],
                [17, 10, 21, 2, 24, 17],
                [19, 10, 27, 3, 33, 16],
            ]
            legs.forEach(([x0, y0, kx, ky, fx, fy], i) => {
                const o = (i + fr) % 2 ? 1 : -1
                line(x0, y0, kx, ky + (o > 0 ? 1 : 0), 0x2a282e)
                line(kx, ky + (o > 0 ? 1 : 0), fx + o, fy + 4, 0x2a282e)
                line(x0 + 1, y0 + 2, kx + 1, ky + 4, 0x3a363e)
                line(kx + 1, ky + 4, fx - o, fy + 5, 0x3a363e)
            })
            ell(11, 11, 8, 6, b, 940, 0.25)
            ell(23, 12, 4.4, 3.6, tw(b, 1.1), 941, 0.2)
            set(7, 7, 0x3a3640)
            set(8, 7, 0x3a3640)
            for (const [x, y] of [
                [25, 10],
                [26, 11],
                [24, 11],
            ]) {
                set(x, y, 0xa82a2a)
            }
            line(27, 13, 29, 15, 0x5a504a)
            line(26, 14, 27, 16, 0x5a504a)
            break
        }
        case 'troll':
        case 'giant': {
            const big = role === 'giant',
                sk = big ? 0xb08a62 : 0x7a8a68,
                cloth = big ? 0x5e4c3a : 0x5a4a30,
                s = big ? 1.3 : 1,
                cx = w / 2 - 2,
                foot = h - 1
            const legH = Math.round(9 * s),
                bodyH = Math.round(17 * s),
                bodyW = Math.round(16 * s),
                by1 = foot - legH,
                by0 = by1 - bodyH
            // Legs.
            for (const [x, o] of [
                [cx - Math.round(6 * s), fr],
                [cx + Math.round(1 * s), -fr],
            ]) {
                Rr(
                    x,
                    by1 - 2 + o,
                    Math.round(5 * s),
                    legH + 2 - o,
                    tw(sk, 0.85)
                )
                Rr(
                    x + Math.round(4 * s) - 1,
                    by1 - 2 + o,
                    1,
                    legH + 2 - o,
                    tw(sk, 0.68)
                )
                Rr(x - 1, foot - 1, Math.round(6 * s) + 1, 2, tw(sk, 0.6))
            }
            // A barrel of a body.
            ell(
                cx,
                by0 + bodyH / 2,
                bodyW / 2,
                bodyH / 2,
                sk,
                950,
                big ? 0.05 : 0.12
            )
            Rr(
                cx - bodyW / 2 + 2,
                by1 - Math.round(5 * s),
                bodyW - 3,
                Math.round(5 * s),
                cloth
            )
            Rr(
                cx - bodyW / 2 + 2,
                by1 - Math.round(5 * s),
                bodyW - 3,
                1,
                tw(cloth, 0.75)
            )
            if (big) {
                Rr(cx - bodyW / 2 + 2, by0 + 3, bodyW - 3, bodyH - 8, cloth)
                for (let y = by0 + 3; y < by1 - 5; y += 3) {
                    line(
                        cx - bodyW / 2 + 3,
                        y,
                        cx + bodyW / 2 - 3,
                        y + 1,
                        tw(cloth, 0.8)
                    )
                }
            }
            // A small head with a heavy brow.
            const hr = Math.round(4 * s),
                hy = by0 - hr + 2
            ell(cx + 1, hy, hr, hr, tw(sk, 1.04), 951, 0.05)
            Rr(cx - hr + 2, hy - 1, hr * 2 - 1, 1, tw(sk, 0.75))
            set(cx + 2, hy, 0x1a1414)
            set(cx + hr - 1, hy, 0x1a1414)
            Rr(cx + 1, hy + 2, hr, 1, tw(sk, 0.6))
            if (big) {
                Rr(cx - hr + 1, hy - hr, hr * 2, 2, 0x4a3020)
                Rr(cx - hr + 1, hy - hr + 2, 2, hr, 0x4a3020)
                Rr(cx, hy + 3, hr + 1, 3, 0x5a3a24)
            } else {
                set(cx + hr, hy + 1, tw(sk, 0.8))
                set(cx + hr + 1, hy + 1, tw(sk, 0.8))
            }
            // Long arms; the right hand holds a club.
            const ay = by0 + 3,
                aL = Math.round(15 * s)
            Rr(cx - bodyW / 2 - 2, ay + fr, Math.round(4 * s), aL, tw(sk, 0.95))
            Rr(
                cx - bodyW / 2 - 2,
                ay + aL + fr,
                Math.round(4 * s) + 1,
                3,
                tw(sk, 0.8)
            )
            const rx = cx + bodyW / 2 - 1
            Rr(rx, ay - fr, Math.round(4 * s), aL - 2, tw(sk, 0.75))
            const hx = rx + 1,
                hy2 = ay + aL - 2 - fr
            const clubC = big ? 0x5a4630 : 0x6a4a2a
            for (let k = 0; k < Math.round(16 * s); k++) {
                const t = k / (16 * s),
                    r = 1 + t * 2.6 * s
                for (let i = -r; i <= r; i++) {
                    set(
                        hx + 2 + i + t * 4,
                        hy2 - k,
                        i > r - 1.2
                            ? tw(clubC, 0.7)
                            : i < -r + 1
                              ? tw(clubC, 1.15)
                              : clubC
                    )
                }
            }
            Rr(hx, hy2 - 1, 4, 3, tw(sk, 0.85))
            break
        }
        case 'dementor': {
            const c = 0x1a181e,
                bob = fr
            for (let y = 4; y < h - 5; y++) {
                const t = (y - 4) / (h - 9),
                    hw = 3 + t * 6.5
                for (
                    let x = Math.round(11 - hw);
                    x <= Math.round(10 + hw);
                    x++
                ) {
                    const edge = x <= 11 - hw + 1
                    set(
                        x,
                        y + bob,
                        edge ? 0x2e2a34 : x > 8 + hw ? tw(c, 0.8) : c
                    )
                }
            }
            // A ragged hem.
            for (let x = 2; x < 20; x++) {
                const len = 1 + ((hsh(x, fr, 960) * 4) | 0)
                for (let k = 0; k < len; k++) {
                    if ((x + k) % 3 !== 0) {
                        set(x, h - 6 + k + bob, k > 1 ? 0x2a262e : c)
                    }
                }
            }
            // The hood, and nothing in it.
            ell(11, 6 + bob, 5, 5, 0x24202a, 0)
            ell(12, 7 + bob, 2.6, 3, 0x050408, 0)
            // Grey, scabbed hands reaching forward.
            line(15, 15 + bob, 19, 17 + bob - fr, 0x2a262e)
            line(19, 17 + bob - fr, 21, 17 + bob - fr, 0x8a8a90)
            line(19, 18 + bob - fr, 21, 19 + bob - fr, 0x7a7a80)
            set(20, 16 + bob - fr, 0x8a8a90)
            break
        }
    }
    return { w, h, px }
}
