import { C, grade, hsh, tw, vnoise } from './noise'

/* The voxel sprite kit, cut down from Thornwick. Shapes are plotted point by point into a small canvas with a depth buffer, then finish() adds the outlines. */
let cur: any = null

export const R = 2,
    SS = 0.5 / R
export const LL = 0.95,
    LR = 0.72,
    LT = 1.12

/* Sprite canvases. size is the footprint in tiles (1, 2 or 4). tall adds
   headroom above for towers whose spires rise past the usual canvas; the
   origin moves down with it, so the sprite still lines up with its tile. */
export const TALL = 40
export function Sp(size?, tall?) {
    const T = tall ? TALL : 0,
        w = (size === 4 ? 140 : size === 2 ? 76 : 40) * R,
        h = (size === 4 ? 124 : size === 2 ? 112 : 72) * R + T * R
    return (cur = {
        w,
        h,
        ox: w / 2,
        oy: (size === 4 ? 54 : size === 2 ? 74 : 58) * R + T * R,
        size,
        swap: false,
        snow: false,
        // Lean: each point moves by its height times (lx, ly), for crooked
        // Hogsmeade houses. Set by a recipe and cleared when it is done.
        lx: 0,
        ly: 0,
        px: new Uint8ClampedArray(w * h * 4),
        zb: new Float32Array(w * h).fill(-1e9),
        fl: new Uint8Array(w * h),
        tid: new Uint8Array(w * h),
    })
}
/* Which tile of a big footprint a point belongs to: column + row * size. */
export function tileOf(X?, Y?) {
    const n = cur.size,
        tx = Math.min(n - 1, Math.max(0, Math.floor((X + 8) / 16))),
        ty = Math.min(n - 1, Math.max(0, Math.floor((Y + 8) / 16)))
    return tx + ty * n
}
export function plot(X?, Y?, Z?, c?, l?, bias?) {
    if (c < 0 || Z < -0.05) {
        return
    }
    if (cur.lx || cur.ly) {
        X += Z * cur.lx
        Y += Z * cur.ly
    }
    if (cur.swap) {
        const t = X
        X = Y
        Y = t
        if (l === LL) {
            l = LR
        } else if (l === LR) {
            l = LL
        }
    }
    if (
        cur.snow &&
        Z > 0.5 &&
        (l > 1.05 || (l === 0.98 && hsh((X * 4) | 0, (Y * 4) | 0, 97) < 0.5))
    ) {
        c = hsh((X * 5) | 0, (Y * 5) | 0, 98) < 0.15 ? 0xd3dde6 : 0xeef3f7
        l = l > 1.05 ? 1 : 0.92
    }
    const sx = Math.floor(cur.ox + (X - Y) * R),
        sy = Math.floor(cur.oy + ((X + Y) / 2 - Z) * R)
    if (sx < 0 || sy < 0 || sx >= cur.w || sy >= cur.h) {
        return
    }
    const i = sx + sy * cur.w,
        d = X + Y + Z + (bias || 0)
    if (d < cur.zb[i]) {
        return
    }
    cur.zb[i] = d
    if (l < 1 && Z < 2.4) {
        l *= 0.8 + 0.083 * Z
    }
    let r = ((c >> 16) & 255) * l,
        g = ((c >> 8) & 255) * l,
        b = (c & 255) * l
    if (l < 0.86) {
        r *= 0.92
        g *= 0.97
        b *= 1.08
    } else if (l > 1.05) {
        r *= 1.04
        b *= 0.94
    }
    const q = grade(r, g, b),
        j = i * 4
    cur.px[j] = q[0]
    cur.px[j + 1] = q[1]
    cur.px[j + 2] = q[2]
    cur.px[j + 3] = 255
    cur.fl[i] =
        cur.size === 1 && (Math.abs(X) > 7.4 || Math.abs(Y) > 7.4) ? 1 : 0
    if (cur.size > 1) {
        cur.tid[i] = tileOf(X, Y)
    }
}
export function surf(p?, du?, dv?, nu?, nv?, tex?, light?, bias?) {
    const cu = Math.ceil(nu),
        cvv = Math.ceil(nv),
        NU = Math.ceil(nu * R - 0.01),
        NV = Math.ceil(nv * R - 0.01)
    for (let u = SS / 2; u < nu; u += SS) {
        for (let v = SS / 2; v < nv; v += SS) {
            plot(
                p[0] + du[0] * u + dv[0] * v,
                p[1] + du[1] * u + dv[1] * v,
                p[2] + du[2] * u + dv[2] * v,
                tex(u | 0, v | 0, cu, cvv, (u * R) | 0, (v * R) | 0, NU, NV),
                light,
                bias
            )
        }
    }
}
export function box(x0?, y0?, x1?, y1?, z0?, z1?, side?, top?) {
    surf([x0, y1, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, side, LL)
    surf([x1, y1, z0], [0, -1, 0], [0, 0, 1], y1 - y0, z1 - z0, side, LR)
    surf([x0, y0, z1], [1, 0, 0], [0, 1, 0], x1 - x0, y1 - y0, top || side, LT)
    return {
        L: (u?, v?, w?, h?, t?) =>
            surf(
                [x0 + u, y1 + 0.05, z0 + v],
                [1, 0, 0],
                [0, 0, 1],
                w,
                h,
                t,
                LL,
                0.5
            ),
        R: (u?, v?, w?, h?, t?) =>
            surf(
                [x1 + 0.05, y1 - u, z0 + v],
                [0, -1, 0],
                [0, 0, 1],
                w,
                h,
                t,
                LR,
                0.5
            ),
    }
}
export function gable(x0?, y0?, x1?, y1?, z0?, h?, tex?, gtex?, axis?, inset?) {
    inset = inset || 0
    if (axis === 'x') {
        const half = (y1 - y0) / 2,
            L = Math.hypot(half, h),
            ym = (y0 + y1) / 2
        surf(
            [x0, y1, z0],
            [1, 0, 0],
            [0, -half / L, h / L],
            x1 - x0,
            L,
            tex,
            0.98
        )
        surf(
            [x0, y0, z0],
            [1, 0, 0],
            [0, half / L, h / L],
            x1 - x0,
            L,
            tex,
            1.16
        )
        if (gtex) {
            for (let y = y0 + inset + SS / 2; y < y1 - inset; y += SS) {
                const top = h * (1 - Math.abs(y - ym) / half)
                for (let z = SS / 2; z < top; z += SS) {
                    plot(
                        x1 - inset,
                        y,
                        z0 + z,
                        gtex(
                            (y1 - y) | 0,
                            z | 0,
                            16,
                            16,
                            ((y1 - y) * R) | 0,
                            (z * R) | 0,
                            32,
                            32
                        ),
                        LR
                    )
                }
            }
        }
    } else {
        const half = (x1 - x0) / 2,
            L = Math.hypot(half, h),
            xm = (x0 + x1) / 2
        surf(
            [x1, y0, z0],
            [0, 1, 0],
            [-half / L, 0, h / L],
            y1 - y0,
            L,
            tex,
            0.76
        )
        surf(
            [x0, y0, z0],
            [0, 1, 0],
            [half / L, 0, h / L],
            y1 - y0,
            L,
            tex,
            1.12
        )
        if (gtex) {
            for (let x = x0 + inset + SS / 2; x < x1 - inset; x += SS) {
                const top = h * (1 - Math.abs(x - xm) / half)
                for (let z = SS / 2; z < top; z += SS) {
                    plot(
                        x,
                        y1 - inset,
                        z0 + z,
                        gtex(
                            (x - x0) | 0,
                            z | 0,
                            16,
                            16,
                            ((x - x0) * R) | 0,
                            (z * R) | 0,
                            32,
                            32
                        ),
                        LL
                    )
                }
            }
        }
    }
}
export function pyramid(x0?, y0?, x1?, y1?, z0?, h?, tex?) {
    const ax = (x0 + x1) / 2,
        ay = (y0 + y1) / 2
    const f = (px?, py?, qx?, qy?, light?) => {
        const len = Math.hypot(qx - px, qy - py),
            sl = Math.hypot(h, len / 2)
        for (let t = SS / 2; t < len; t += SS) {
            for (let s = SS / 2; s < sl; s += SS) {
                const k = s / sl,
                    ex = px + ((qx - px) * t) / len,
                    ey = py + ((qy - py) * t) / len
                plot(
                    ex + (ax - ex) * k,
                    ey + (ay - ey) * k,
                    z0 + h * k,
                    tex(t | 0, s | 0, 0, 0, (t * R) | 0, (s * R) | 0),
                    light
                )
            }
        }
    }
    f(x0, y0, x1, y0, 1.16)
    f(x0, y1, x0, y0, 1.1)
    f(x0, y1, x1, y1, 0.98)
    f(x1, y1, x1, y0, 0.76)
}
export const quant = (l?) => Math.round(l * 14) / 14
export const cylLight = (a?) =>
    quant(
        0.56 + 0.38 * Math.max(0, Math.sin(a)) + 0.14 * Math.max(0, Math.cos(a))
    )
export function cyl(cx?, cy?, r?, z0?, z1?, tex?, top?) {
    const st = 0.45 / r / R
    for (let a = 0; a < 6.2832; a += st) {
        const l = cylLight(a),
            x = cx + r * Math.cos(a),
            y = cy + r * Math.sin(a),
            u = (a * r) | 0,
            U = (a * r * R) | 0
        for (let z = SS / 2; z < z1 - z0; z += SS) {
            plot(x, y, z0 + z, tex(u, z | 0, 0, 0, U, (z * R) | 0), l)
        }
    }
    const tt = top || tex
    for (let x = -r; x <= r; x += SS) {
        for (let y = -r; y <= r; y += SS) {
            if (x * x + y * y <= r * r) {
                plot(
                    cx + x,
                    cy + y,
                    z1,
                    tt(
                        (x + r) | 0,
                        (y + r) | 0,
                        0,
                        0,
                        ((x + r) * R) | 0,
                        ((y + r) * R) | 0
                    ),
                    LT
                )
            }
        }
    }
}
export function cone(cx?, cy?, r?, z0?, h?, tex?) {
    const st = 0.45 / r / R,
        sl = Math.hypot(r, h)
    for (let a = 0; a < 6.2832; a += st) {
        const l = quant(cylLight(a) + 0.06),
            ca = Math.cos(a),
            sa = Math.sin(a),
            u = (a * r) | 0,
            U = (a * r * R) | 0
        for (let s = SS / 2; s < sl; s += SS) {
            const k = s / sl,
                rr = r * (1 - k)
            plot(
                cx + rr * ca,
                cy + rr * sa,
                z0 + h * k,
                tex(u, s | 0, 0, 0, U, (s * R) | 0),
                l
            )
        }
    }
}
export function blob(cx?, cy?, cz?, r?, rz?, tex?) {
    const st = 0.5 / r / R
    for (let b = -1.57; b <= 1.57; b += st) {
        const cb = Math.cos(b),
            sb = Math.sin(b)
        for (let a = 0; a < 6.2832; a += st / Math.max(0.2, cb)) {
            const nx = cb * Math.cos(a),
                ny = cb * Math.sin(a)
            plot(
                cx + r * nx,
                cy + r * ny,
                cz + rz * sb,
                tex(
                    (a * r) | 0,
                    ((b + 1.6) * r) | 0,
                    0,
                    0,
                    (a * r * R) | 0,
                    ((b + 1.6) * r * R) | 0
                ),
                quant(0.64 + 0.32 * sb + 0.2 * ny - 0.14 * nx)
            )
        }
    }
}
/* Rock: tone patches, specks, thin cracks and spots of lichen. U, V in texels. */
export function rockTex(base?, U?, V?, s?) {
    const n = hsh(U >> 2, V >> 2, s),
        h = hsh(U, V, s + 1)
    let f = n < 0.25 ? 0.9 : n > 0.8 ? 1.07 : 1
    if (h < 0.06) {
        f *= 0.86
    } else if (h > 0.95) {
        f *= 1.1
    }
    if (
        (U + (V >> 1) * 3 + ((hsh(V >> 3, 0, s + 4) * 9) | 0)) % 23 === 0 &&
        hsh(U >> 3, V >> 3, s + 2) < 0.55
    ) {
        f *= 0.62
    }
    if (hsh(U >> 1, V >> 1, s + 3) < 0.012) {
        return 0xb3ad72
    }
    return tw(base, f)
}
/* A rough rock: a convex shape cut by a few random planes, so each face is
   flat and lit on its own, with a light rim on edges that face up and a dark
   crease on those that face down. Moss grows on faces that look at the sky. */
export function chunk(cx?, cy?, cz?, r?, rz?, base?, seed?, moss?) {
    moss = moss === undefined ? 0.35 : moss
    const P = []
    const n = 8
    for (let k = 0; k < n; k++) {
        const az = (k / n) * 6.2832 + hsh(k, 1, seed) * 0.7,
            el = hsh(k, 2, seed) * 0.95 - 0.1,
            d = 0.8 + hsh(k, 3, seed) * 0.24
        P.push([
            Math.cos(el) * Math.cos(az),
            Math.cos(el) * Math.sin(az),
            Math.sin(el),
            d,
        ])
    }
    // Two faces on top, tilted a little, and a floor.
    for (let k = 0; k < 2; k++) {
        const az = hsh(k, 4, seed) * 6.2832,
            el = 1.05 + hsh(k, 5, seed) * 0.4
        P.push([
            Math.cos(el) * Math.cos(az),
            Math.cos(el) * Math.sin(az),
            Math.sin(el),
            0.78 + hsh(k, 6, seed) * 0.12,
        ])
    }
    P.push([0, 0, -1, 0.35])
    const st = 0.42 / Math.max(r, rz) / R
    for (let b = -0.5; b <= 1.57; b += st) {
        const cb = Math.cos(b),
            sb = Math.sin(b)
        for (let a = 0; a < 6.2832; a += st / Math.max(0.2, cb)) {
            const dx = cb * Math.cos(a),
                dy = cb * Math.sin(a)
            let t = 9,
                t2 = 9,
                j = -1
            for (let k = 0; k < P.length; k++) {
                const q = P[k],
                    dot = q[0] * dx + q[1] * dy + q[2] * sb
                if (dot <= 0.001) {
                    continue
                }
                const tk = q[3] / dot
                if (tk < t) {
                    t2 = t
                    t = tk
                    j = k
                } else if (tk < t2) {
                    t2 = tk
                }
            }
            if (j < 0 || t > 1.6) {
                continue
            }
            // The face's normal, bent by the rock's own proportions.
            const q = P[j],
                mx = q[0] / r,
                my = q[1] / r,
                mz = q[2] / rz,
                ml = Math.hypot(mx, my, mz),
                nx = mx / ml,
                ny = my / ml,
                nz = mz / ml
            // The same light as the buildings: top 1.12, left 0.95, right 0.72.
            let l =
                0.8 +
                0.32 * nz +
                0.15 * ny -
                0.08 * nx +
                (hsh(j, 7, seed) - 0.5) * 0.2
            if (t2 - t < 0.025) {
                l *= nz > 0.3 ? 1.18 : 0.74
            }
            const U = (a * r * R) | 0,
                V = ((b + 1.6) * r * R) | 0
            let c = rockTex(base, U, V, seed)
            if (
                nz > 0.55 &&
                vnoise(U / 5, V / 4, seed + 5) < moss * (nz + 0.1)
            ) {
                c = hsh(U, V, seed + 6) < 0.3 ? 0x6f8a44 : 0x58763a
            }
            plot(
                cx + r * t * dx,
                cy + r * t * dy,
                cz + rz * t * sb,
                c,
                quant(l)
            )
        }
    }
}
/* A crown of leaves: bumpy at the edge, with clumps that catch the light and
   dark gaps between them. */
export function foliage(cx?, cy?, cz?, r?, rz?, tex?, seed?) {
    const st = 0.5 / r / R
    for (let b = -1.57; b <= 1.57; b += st) {
        const cb = Math.cos(b),
            sb = Math.sin(b)
        for (let a = 0; a < 6.2832; a += st / Math.max(0.2, cb)) {
            const nx = cb * Math.cos(a),
                ny = cb * Math.sin(a),
                k = 2.6 / Math.max(2.5, r),
                cl = vnoise(
                    (nx * r) / 1.6 + seed,
                    (ny * r) / 1.6 + (sb * rz) / 1.6,
                    seed
                ),
                lump = 1 + 0.16 * (cl - 0.45) * k * 2.2
            const c = tex(
                (a * r) | 0,
                ((b + 1.6) * r) | 0,
                0,
                0,
                (a * r * R) | 0,
                ((b + 1.6) * r * R) | 0
            )
            if (c < 0) {
                continue
            }
            plot(
                cx + r * lump * nx,
                cy + r * lump * ny,
                cz + rz * lump * sb,
                c,
                quant(
                    0.6 + 0.32 * sb + 0.2 * ny - 0.14 * nx + (cl - 0.5) * 0.42
                )
            )
        }
    }
}
/* One tier of a pine: a cone whose lower edge breaks into branch tips. */
export function pineTier(cx?, cy?, r?, z0?, h?, tex?, seed?) {
    const st = 0.45 / r / R,
        sl = Math.hypot(r, h),
        tips = 9 + ((hsh(seed, 1, 2) * 3) | 0)
    for (let a = 0; a < 6.2832; a += st) {
        const ca = Math.cos(a),
            sa = Math.sin(a),
            ph = (a / 6.2832) * tips + hsh(seed, 3, 4),
            tip = 1 - Math.abs((ph % 1) - 0.5) * 2,
            u = (a * r) | 0,
            U = (a * r * R) | 0,
            base = cylLight(a) + 0.06
        for (let s2 = SS / 2; s2 < sl; s2 += SS) {
            const k = s2 / sl,
                edge = k < 0.3 ? (0.3 - k) / 0.3 : 0,
                rr = r * (1 - k) * (1 + 0.16 * tip * edge),
                zz = z0 + h * k - 0.9 * tip * edge
            plot(
                cx + rr * ca,
                cy + rr * sa,
                zz,
                tex(u, s2 | 0, 0, 0, U, (s2 * R) | 0),
                quant(base + (tip - 0.5) * 0.14 * (k < 0.5 ? 1 : 0.4))
            )
        }
    }
}
export function line3(a?, b?, c?, l?, thick?) {
    const n = Math.ceil(
        Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2 * R
    )
    for (let i = 0; i <= n; i++) {
        const k = i / n,
            x = a[0] + (b[0] - a[0]) * k,
            y = a[1] + (b[1] - a[1]) * k,
            z = a[2] + (b[2] - a[2]) * k
        plot(x, y, z, c, l || 1, 0.3)
        if (thick) {
            plot(x, y, z + 0.3, tw(c, 1.12), l || 1, 0.3)
            plot(x, y, z + 0.55, c, l || 1, 0.3)
        }
    }
}
export function shadow(x0?, y0?, x1?, y1?) {
    for (let x = x0; x < x1; x += SS) {
        for (let y = y0; y < y1; y += SS) {
            let X = x + 1.5,
                Y = y - 1.5
            if (cur.swap) {
                const t = X
                X = Y
                Y = t
            }
            const sx = Math.floor(cur.ox + (X - Y) * R),
                sy = Math.floor(cur.oy + ((X + Y) / 2) * R)
            if (sx < 0 || sy < 0 || sx >= cur.w || sy >= cur.h) {
                continue
            }
            const i = sx + sy * cur.w
            if (cur.zb[i] > -1e8) {
                continue
            }
            const edge =
                x < x0 + 0.6 || y > y1 - 0.6 || x > x1 - 0.6 || y < y0 + 0.6
            cur.zb[i] = -1e6
            cur.px[i * 4] = 12
            cur.px[i * 4 + 1] = 18
            cur.px[i * 4 + 2] = 26
            cur.px[i * 4 + 3] = edge ? 50 : 88
            if (cur.size > 1) {
                cur.tid[i] = tileOf(X, Y)
            }
        }
    }
}
export function flag(x?, y?, z0?, h?, col?, frame?, trim?) {
    for (let z = 0; z < h; z += SS) {
        plot(x, y, z0 + z, 0x4a3828, 1, 0.2)
        plot(x + 0.25, y, z0 + z, 0x6b5238, 1, 0.2)
    }
    plot(x, y, z0 + h, C.gold, 1, 0.2)
    plot(x, y, z0 + h + 0.25, tw(C.gold, 1.2), 1, 0.2)
    for (let u = 0; u < 7; u += SS) {
        for (let v = 0; v < 4.5; v += SS) {
            const ph = (u + frame * 2.4) * 0.9,
                wv = Math.round(Math.sin(ph) * 0.9 * (u / 7) * R) / R
            if (u > 5 && Math.abs(v - 2.25) < (u - 5) * 1.1) {
                continue
            }
            const l =
                v < 0.5 ? 0.72 : quant(0.9 + 0.16 * Math.cos(ph) * (u / 7))
            plot(
                x + 0.6 + u,
                y,
                z0 + h - 5 + v + wv,
                trim && v >= 2 && v < 2.75 ? trim : col,
                l,
                0.2
            )
        }
    }
}
export function toCanvas(w?, h?, px?) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d'),
        im = g.createImageData(w, h)
    im.data.set(px)
    g.putImageData(im, 0, 0)
    return c
}
/* A free-size canvas for room props and scenery. (ox, oy) is where the
   world origin falls, in canvas pixels. */
export function Canvas(w?, h?, ox?, oy?) {
    w = Math.ceil(w)
    h = Math.ceil(h)
    return (cur = {
        w,
        h,
        ox,
        oy,
        size: 0,
        swap: false,
        snow: false,
        lx: 0,
        ly: 0,
        px: new Uint8ClampedArray(w * h * 4),
        zb: new Float32Array(w * h).fill(-1e9),
        fl: new Uint8Array(w * h),
        tid: new Uint8Array(w * h),
    })
}
export const curCanvas = () => cur
export function finish() {
    const s = cur,
        w = s.w,
        h = s.h,
        px = s.px,
        edge = new Uint8Array(w * h)
    const op = (i?) => px[i * 4 + 3] === 255
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = x + y * w
            if (!op(i) || s.fl[i]) {
                continue
            }
            if (
                x === 0 ||
                y === 0 ||
                x === w - 1 ||
                y === h - 1 ||
                !op(i - 1) ||
                !op(i + 1) ||
                !op(i - w) ||
                !op(i + w)
            ) {
                edge[i] = 1
            }
        }
    }
    for (let y = 2; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = x + y * w
            if (op(i) && !edge[i] && edge[i - w] && !op(i - 2 * w)) {
                px[i * 4] = Math.min(255, px[i * 4] * 1.16 + 6)
                px[i * 4 + 1] = Math.min(255, px[i * 4 + 1] * 1.14 + 6)
                px[i * 4 + 2] = Math.min(255, px[i * 4 + 2] * 1.1 + 4)
            }
        }
    }
    // Inner outlines: where a nearer part stands in front of a farther one
    // (a roof over its wall, leaves over a trunk), the farther side of the
    // step gets a darker edge.
    const zb = s.zb,
        STEP = 2.6
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = x + y * w
            if (!op(i) || edge[i]) {
                continue
            }
            const z = zb[i]
            if (
                (op(i - w) && zb[i - w] - z > STEP) ||
                (op(i - 1) && zb[i - 1] - z > STEP) ||
                (op(i + 1) && zb[i + 1] - z > STEP)
            ) {
                edge[i] = 2
            }
        }
    }
    for (let i = 0; i < w * h; i++) {
        if (edge[i] === 1) {
            px[i * 4] *= 0.38
            px[i * 4 + 1] *= 0.38
            px[i * 4 + 2] *= 0.46
        } else if (edge[i] === 2) {
            px[i * 4] *= 0.72
            px[i * 4 + 1] *= 0.72
            px[i * 4 + 2] *= 0.78
        }
    }
    if (s.size <= 1) {
        return {
            ox: s.ox,
            oy: s.oy,
            parts: [{ cv: toCanvas(w, h, px), dx: 0, dy: 0 }],
        }
    }
    const parts = [],
        n = s.size
    for (let k = 0; k < n * n; k++) {
        const p = new Uint8ClampedArray(w * h * 4)
        let any = false
        for (let i = 0; i < w * h; i++) {
            if (px[i * 4 + 3] && s.tid[i] === k) {
                p[i * 4] = px[i * 4]
                p[i * 4 + 1] = px[i * 4 + 1]
                p[i * 4 + 2] = px[i * 4 + 2]
                p[i * 4 + 3] = px[i * 4 + 3]
                any = true
            }
        }
        if (any) {
            parts.push({ cv: toCanvas(w, h, p), dx: k % n, dy: (k / n) | 0 })
        }
    }
    return { ox: s.ox, oy: s.oy, parts, full: toCanvas(w, h, px) }
}
/* ---------- textures (u, v in world units; U, V in texels) ---------- */
export const TX = {
    flat: (c?) => () => c,
    speck: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const h = hsh(U, V, s),
            h2 = hsh(U >> 1, V >> 1, s + 1)
        return tw(
            c,
            (h < 0.12 ? 0.86 : h > 0.91 ? 1.1 : 1) * (h2 < 0.2 ? 0.94 : 1)
        )
    },
    stone:
        (c?, s?) =>
        (u?, v?, nu?, nv?, U?, V?, ..._rest) => {
            const row = (V / 5) | 0,
                rv = V % 5,
                uu = U + (row & 1) * 5,
                cu = uu % 10
            if (rv === 0 || cu === 0) {
                return tw(c, hsh(U, V, s + 7) < 0.3 ? 0.55 : 0.62)
            }
            const hb = hsh((uu / 10) | 0, row, s),
                n = hsh(U, V, s + 3)
            if (n > 0.987) {
                return tw(0x5c6e44, 0.95)
            }
            let f = hb < 0.22 ? 0.86 : hb > 0.78 ? 1.08 : hb > 0.6 ? 1.02 : 0.96
            if (rv === 4 || cu === 1) {
                f *= 1.12
            } else if (rv === 1 || cu === 9) {
                f *= 0.86
            }
            if (n < 0.07) {
                f *= 0.88
            }
            return tw(c, f)
        },
    brick: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const row = (V / 3) | 0,
            rv = V % 3,
            uu = U + (row & 1) * 3
        if (rv === 0 || uu % 6 === 0) {
            return tw(c, 0.58)
        }
        const hb = hsh((uu / 6) | 0, row, s)
        return tw(
            c,
            (rv === 2 ? 1.08 : 0.94) * (hb < 0.3 ? 0.86 : hb > 0.8 ? 1.06 : 1)
        )
    },
    plank: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const bd = (U / 4) | 0,
            x = U % 4
        if (x === 0) {
            return tw(c, 0.58)
        }
        const tone =
                hsh(bd, 3, s) < 0.35 ? 0.88 : hsh(bd, 4, s) > 0.8 ? 1.07 : 1,
            g = hsh(U, (V / 3) | 0, s + 1)
        if (hsh(U, V, s + 2) < 0.008) {
            return tw(c, 0.62)
        }
        return tw(
            c,
            tone * (x === 1 ? 1.08 : x === 3 ? 0.9 : 1) * (g < 0.2 ? 0.9 : 1)
        )
    },
    hplank: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const bd = (V / 4) | 0,
            y = V % 4
        if (y === 0) {
            return tw(c, 0.58)
        }
        const tone =
                hsh(bd, 3, s) < 0.35 ? 0.88 : hsh(bd, 4, s) > 0.8 ? 1.07 : 1,
            g = hsh((U / 3) | 0, V, s + 1)
        return tw(
            c,
            tone * (y === 3 ? 1.08 : y === 1 ? 0.9 : 1) * (g < 0.2 ? 0.9 : 1)
        )
    },
    logs: (c?) => (u?, v?, nu?, nv?, U?, V?) => {
        const y = V % 5
        if (hsh(U, V, 61) < 0.05) {
            return tw(c, 0.72)
        }
        return tw(c, [0.58, 0.84, 1.02, 1.13, 0.96][y])
    },
    timber: (c?, b?, s?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        const m = NV >> 1,
            mu = NU >> 1
        if (
            V >= NV - 2 ||
            U <= 1 ||
            U >= NU - 2 ||
            V === m ||
            V === m - 1 ||
            U === mu ||
            U === mu - 1
        ) {
            return V === NV - 1 || U === 0 || U === NU - 1 ? tw(b, 0.8) : b
        }
        if (V < m - 1) {
            const pw = mu - 2,
                t = (U < mu ? U - 2 : U - mu - 1) / Math.max(1, pw),
                k = V / Math.max(1, m - 1)
            if (
                Math.abs(t - (U < mu ? k : 1 - k)) <
                0.5 / Math.max(1, pw) + 0.06
            ) {
                return b
            }
        }
        const n = hsh(U, V, s)
        return tw(
            c,
            (n < 0.08 ? 0.9 : n > 0.96 ? 1.05 : 1) * (V < 3 ? 0.88 : 1)
        )
    },
    thatch: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        if (V < 2) {
            return tw(c, V === 0 ? 0.48 : 0.66)
        }
        const rv = V % 4,
            st = hsh(U, (V / 4) | 0, s),
            fine = hsh(U, V, s + 5)
        let f = st < 0.25 ? 0.82 : st > 0.8 ? 1.1 : 1
        if (rv === 0) {
            f *= 0.78
        } else if (rv === 3) {
            f *= 1.06
        }
        if (fine < 0.12) {
            f *= 0.88
        }
        return tw(c, f)
    },
    shingle: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const row = (V / 3) | 0,
            rv = V % 3,
            uu = U + (row & 1) * 2
        if (rv === 0) {
            return tw(c, 0.64)
        }
        if (uu % 4 === 0) {
            return tw(c, 0.8)
        }
        const hb = hsh((uu / 4) | 0, row, s)
        return tw(
            c,
            (rv === 2 ? 1.09 : 0.97) * (hb < 0.25 ? 0.88 : hb > 0.82 ? 1.1 : 1)
        )
    },
    leaf: (c?, s?) => (u?, v?, nu?, nv?, U?, V?) => {
        const cl = hsh(U >> 1, V >> 1, s),
            f = hsh(U, V, s + 3)
        return tw(
            c,
            (cl < 0.3 ? 0.78 : cl > 0.82 ? 1.16 : 1) *
                (f < 0.14 ? 0.88 : f > 0.94 ? 1.12 : 1)
        )
    },
    door: (w?, h?, c?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        const base = c || C.woodD
        if (U === 0 || U === NU - 1 || V === NV - 1) {
            return C.dark
        }
        if (V === NV - 2 && (U === 1 || U === NU - 2)) {
            return C.dark
        }
        if (V === 2 || V === NV - 4) {
            return U % 3 === 1 ? 0x77777c : 0x3b3a3e
        }
        if (U === NU - 3 && V === ((NV * 0.45) | 0)) {
            return C.gold
        }
        return tw(base, (U % 2 ? 1 : 0.82) * (hsh(U, V, 63) < 0.15 ? 0.9 : 1))
    },
    win: (lit?) => (u?, v?, nu?, nv?, U?, V?, NU?, NV?) => {
        if (U === 0 || U === NU - 1 || V === NV - 1) {
            return C.beam
        }
        if (V === 0) {
            return 0x8c8a82
        }
        if (U === NU >> 1 || V === NV >> 1) {
            return tw(C.beam, 1.15)
        }
        if (lit) {
            const cx = (NU - 1) / 2,
                cy = (NV - 1) / 2
            return Math.hypot(U - cx, V - cy) < 1.3 ? 0xffe6a0 : 0xf0b54c
        }
        return U === 1 && V === NV - 2 ? 0x5e7a8e : 0x26323f
    },
    stripe: (a?, b?) => (u?, v?, nu?, nv?, U?, V?) => {
        const s = ((U / 3) | 0) & 1
        return tw(s ? a : b, V % 6 === 0 ? 0.82 : 1)
    },
}
/* ---------- building recipes ---------- */
export function crenRect(x0?, y0?, x1?, y1?, z?, tex?) {
    for (let x = x0; x < x1 - 1; x += 4) {
        box(x, y0, x + 2, y0 + 1.4, z, z + 2.5, tex)
        box(x, y1 - 1.4, x + 2, y1, z, z + 2.5, tex)
    }
    for (let y = y0 + 4; y < y1 - 3; y += 4) {
        box(x0, y, x0 + 1.4, y + 2, z, z + 2.5, tex)
        box(x1 - 1.4, y, x1, y + 2, z, z + 2.5, tex)
    }
}
export function wallArms(m?, H?, st?, top?, r?) {
    const seg = (a?, b?, c?, d?) => box(a, b, c, d, 0, H, st, top)
    const mx = (a?, b?, y?) => {
        for (let x = -8; x < 8; x += 4) {
            if (x + 1 >= a && x + 3 <= b) {
                box(x + 1, y, x + 3, y + 1.2, H, H + 2.5, st)
            }
        }
    }
    const my = (a?, b?, x?) => {
        for (let y = -8; y < 8; y += 4) {
            if (y + 1 >= a && y + 3 <= b) {
                box(x, y + 1, x + 1.2, y + 3, H, H + 2.5, st)
            }
        }
    }
    if (m & 8) {
        seg(-3, -8, 3, -r)
        my(-8, -r, -3)
        my(-8, -r, 1.8)
    }
    if (m & 2) {
        seg(-8, -3, -r, 3)
        mx(-8, -r, -3)
        mx(-8, -r, 1.8)
    }
    if (m & 1) {
        seg(r, -3, 8, 3)
        mx(r, 8, -3)
        mx(r, 8, 1.8)
    }
    if (m & 4) {
        seg(-3, r, 3, 8)
        my(r, 8, -3)
        my(r, 8, 1.8)
    }
    return { mx, my }
}
