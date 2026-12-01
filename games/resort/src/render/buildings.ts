/*
 * The buildings of the island, from their footprints: pastel or white
 * walls, terracotta or teal roofs, windows with shutters, doors, awnings,
 * a veranda for the clubhouse and a striped lighthouse. All procedural and
 * merged into one mesh.
 */
import * as THREE from 'three'

import type { Building } from '../shared/island'
import {
    MARK,
    Shapes,
    type V3,
    createShapesDetailMaterial,
    mixTone,
} from './shapes'

export interface Buildings {
    group: THREE.Group
    dispose(): void
}

const WALLS = [
    0xfbf6ea, 0xf7ecd2, 0xf6dfc0, 0xf3cfc0, 0xe9d4dc, 0xd6e6dc, 0xd3e3ee,
    0xfdf9f1, 0xf2e2b4, 0xf0c9a8,
]
const ROOFS = [0xc7694a, 0xb95a42, 0xd07a52, 0x3f8f8c, 0x4a9aa0, 0xbf6048]
const SHUTTERS = [0x3f7f86, 0x4d7fa6, 0x6a8f5a, 0xb5584a, 0x5b6f9a, 0x2f6f6a]
const TRIM = 0xfdfbf5
const STONE = 0xbdb5a4
const GLASS_LOW = 0x35515e
const GLASS_HIGH = 0x7fa3b4
const WOOD = 0x9a744e
const WOOD_DARK = 0x6f5338
const DOOR = 0x7a5a3c
const THATCH = 0xc9b27a
const AWNINGS = [0xc8574a, 0x3f7f86, 0xd9a03c, 0x4d7fa6, 0x6a8f5a, 0xb5584a]
const BLOOMS = [0xe2577a, 0xf2c23c, 0xfbf8f0, 0xe2572f, 0xb07fd0, 0xf08aa8]
const LEAF = 0x4f7a34

/** The small things (sills, flower boxes, door panels, wall lamps) are
 *  left out on the low tier. Set by createBuildings. */
let fine = true

const pick = <T>(list: readonly T[], v: number, salt: number): T =>
    list[Math.floor(frac(v * 7.13 + salt * 0.37) * list.length) % list.length]

function frac(v: number): number {
    return v - Math.floor(v)
}

type Face = 'front' | 'back' | 'left' | 'right'

/** A flat panel on a wall of a box of w by d (centred on the origin): u is
 *  the place along the wall, v the height of its lower edge. */
function panel(
    s: Shapes,
    w: number,
    d: number,
    face: Face,
    u: number,
    v: number,
    pw: number,
    ph: number,
    out: number,
    low: number | THREE.Color,
    high: number | THREE.Color = low
) {
    const at = (uu: number, vv: number): V3 => {
        switch (face) {
            case 'front':
                return [uu, vv, d / 2 + out]
            case 'back':
                return [-uu, vv, -d / 2 - out]
            case 'right':
                return [w / 2 + out, vv, -uu]
            default:
                return [-w / 2 - out, vv, uu]
        }
    }
    s.quad(
        at(u - pw / 2, v),
        at(u + pw / 2, v),
        at(u + pw / 2, v + ph),
        at(u - pw / 2, v + ph),
        low,
        high
    )
}

function windowAt(
    s: Shapes,
    w: number,
    d: number,
    face: Face,
    u: number,
    v: number,
    ww: number,
    wh: number,
    shutter: number | null
) {
    const mark = s.mark
    s.mark = MARK.plain
    panel(s, w, d, face, u, v - 0.06, ww + 0.16, wh + 0.14, 0.03, TRIM)
    panel(s, w, d, face, u, v, ww, wh, 0.05, GLASS_LOW, GLASS_HIGH)
    // Glazing bars: one upright, one across.
    panel(s, w, d, face, u, v, 0.05, wh, 0.06, TRIM)
    if (fine) {
        panel(s, w, d, face, u, v + wh * 0.56, ww, 0.045, 0.06, TRIM)
        // The sill.
        ledge(s, w, d, face, u, v - 0.1, ww + 0.3, 0.07, 0.14, TRIM)
    }
    // On some windows a box of flowers.
    const pickBox = frac(u * 3.71 + v * 1.93 + w * 0.37 + d * 0.61)
    if (fine && shutter !== null && pickBox < 0.38) {
        ledge(s, w, d, face, u, v - 0.03, ww * 0.92, 0.18, 0.2, 0x8a5a3c)
        ledge(s, w, d, face, u, v + 0.13, ww * 0.86, 0.12, 0.17, LEAF)
        const bloom = BLOOMS[Math.floor(pickBox * 97) % BLOOMS.length]
        for (let i = 0; i < 4; i++) {
            ledge(
                s,
                w,
                d,
                face,
                u + ((i + 0.5) / 4 - 0.5) * ww * 0.8,
                v + 0.2 + 0.04 * (i % 2),
                0.16,
                0.1,
                0.19,
                bloom
            )
        }
    }
    if (shutter !== null) {
        for (const side of [-1, 1]) {
            panel(
                s,
                w,
                d,
                face,
                u + side * (ww / 2 + 0.3),
                v - 0.03,
                0.42,
                wh + 0.06,
                0.06,
                shutter
            )
        }
    }
    s.mark = mark
}

/** A small box that stands out from a wall (a sill, a flower box): u is
 *  the place along the wall, v the height of its lower edge. */
function ledge(
    s: Shapes,
    w: number,
    d: number,
    face: Face,
    u: number,
    v: number,
    lw: number,
    lh: number,
    out: number,
    colour: number
) {
    const y = v + lh / 2
    switch (face) {
        case 'front':
            s.box([u, y, d / 2 + out / 2], [lw, lh, out], colour)
            break
        case 'back':
            s.box([-u, y, -d / 2 - out / 2], [lw, lh, out], colour)
            break
        case 'right':
            s.box([w / 2 + out / 2, y, -u], [out, lh, lw], colour)
            break
        default:
            s.box([-w / 2 - out / 2, y, u], [out, lh, lw], colour)
    }
}

/** Rows of windows on one wall. `skip` leaves a gap for the door. */
function windowRows(
    s: Shapes,
    w: number,
    d: number,
    face: Face,
    height: number,
    shutter: number | null,
    skipGroundMiddle: boolean
) {
    const length = face === 'front' || face === 'back' ? w : d
    const floors = Math.max(1, Math.round(height / 3.1))
    const cols = Math.max(1, Math.floor((length - 0.8) / 2.7))
    const floorH = height / floors
    for (let f = 0; f < floors; f++) {
        for (let c = 0; c < cols; c++) {
            const u = (c - (cols - 1) / 2) * (length / cols)
            if (f === 0 && skipGroundMiddle && Math.abs(u) < 1.2) {
                continue
            }
            const wh = Math.min(1.5, floorH * 0.48)
            windowAt(
                s,
                w,
                d,
                face,
                u,
                f * floorH + floorH * 0.34,
                1.0,
                wh,
                shutter
            )
        }
    }
}

function door(s: Shapes, w: number, d: number, colour: number, wide = 1.1) {
    const mark = s.mark
    s.mark = MARK.plain
    panel(s, w, d, 'front', 0, 0, wide + 0.24, 2.25, 0.03, TRIM)
    panel(s, w, d, 'front', 0, 0, wide, 2.1, 0.05, colour)
    // Panels in the door, a small window on top, a brass knob.
    const dark = mixTone(colour, 0x000000, 0.22)
    const leaves = wide > 1.5 ? 2 : 1
    for (let i = 0; fine && i < leaves; i++) {
        const lw = wide / leaves
        const u = (i - (leaves - 1) / 2) * lw
        panel(s, w, d, 'front', u, 0.18, lw - 0.3, 0.72, 0.06, dark)
        panel(s, w, d, 'front', u, 1.02, lw - 0.3, 0.5, 0.06, dark)
        panel(s, w, d, 'front', u, 1.64, lw - 0.3, 0.32, 0.06, GLASS_LOW)
        s.box(
            [
                u + (leaves === 2 ? (i === 0 ? 1 : -1) : 1) * (lw / 2 - 0.1),
                1.0,
                d / 2 + 0.08,
            ],
            [0.05, 0.05, 0.06],
            0xd9b25a
        )
    }
    // A step.
    s.mark = MARK.stone
    s.box([0, 0.08, d / 2 + 0.35], [wide + 0.7, 0.16, 0.7], STONE)
    s.mark = mark
}

/** A striped awning over the front of a shop. */
function awning(
    s: Shapes,
    w: number,
    d: number,
    y: number,
    colour: number,
    depth = 1.5
) {
    s.mark = MARK.plain
    const stripes = Math.max(4, Math.round((w - 0.6) / 0.6))
    const span = w - 0.6
    // Two thin arms hold the front edge.
    for (const sx of [-1, 1]) {
        s.box(
            [sx * (span / 2 - 0.05), y - 0.62, d / 2 + depth / 2],
            [0.04, 0.04, depth],
            0x4a4f52
        )
    }
    for (let i = 0; i < stripes; i++) {
        const x0 = -span / 2 + (i / stripes) * span
        const x1 = x0 + span / stripes
        const c = i % 2 === 0 ? colour : TRIM
        s.quad(
            [x0, y, d / 2 + 0.02],
            [x1, y, d / 2 + 0.02],
            [x1, y - 0.55, d / 2 + depth],
            [x0, y - 0.55, d / 2 + depth],
            c
        )
        // The hanging edge.
        s.quad(
            [x0, y - 0.55, d / 2 + depth],
            [x1, y - 0.55, d / 2 + depth],
            [x1, y - 0.8, d / 2 + depth],
            [x0, y - 0.8, d / 2 + depth],
            c
        )
    }
}

function roofOf(
    s: Shapes,
    b: Building,
    colour: number,
    wall: number | THREE.Color,
    alongZ = b.depth > b.width
) {
    const w = b.width
    const d = b.depth
    const h = b.height
    const span = Math.min(w, d)
    const wallMark = s.mark
    s.mark = colour === THATCH ? MARK.thatch : MARK.tiles
    switch (b.roof) {
        case 'gable': {
            s.gable(
                [0, h, 0],
                w,
                d,
                span * 0.34,
                0.45,
                colour,
                wall,
                alongZ,
                MARK.plaster
            )
            // The cap of the ridge, and white boards at the gable ends.
            const cap = mixTone(colour, 0x000000, 0.2)
            const len = (alongZ ? d : w) + 0.94
            s.mark = MARK.plain
            s.box(
                [0, h + span * 0.34 + 0.02, 0],
                alongZ ? [0.3, 0.14, len] : [len, 0.14, 0.3],
                cap
            )
            break
        }
        case 'hip': {
            s.hip([0, h, 0], w, d, span * 0.3, 0.5, colour)
            const ridge = Math.max(0, Math.abs(w - d) / 2)
            if (ridge > 0.3) {
                s.mark = MARK.plain
                s.box(
                    [0, h + span * 0.3 + 0.02, 0],
                    d > w
                        ? [0.3, 0.14, ridge * 2 + 0.3]
                        : [ridge * 2 + 0.3, 0.14, 0.3],
                    mixTone(colour, 0x000000, 0.2)
                )
            }
            break
        }
        case 'dome':
            s.box([0, h + 0.12, 0], [w + 0.2, 0.24, d + 0.2], TRIM)
            s.ball([0, h + 0.2, 0], [w * 0.46, span * 0.42, d * 0.46], colour, {
                half: true,
                segs: 12,
                rings: 5,
            })
            break
        case 'cone':
            s.tube(
                [0, h, 0],
                Math.hypot(w, d) * 0.52,
                0,
                span * 0.6,
                12,
                colour
            )
            break
        default: {
            // Flat: a low wall around the edge.
            s.box([0, h + 0.04, 0], [w + 0.1, 0.08, d + 0.1], 0xd9d2c2)
            const t = 0.22
            const ph = 0.5
            s.box([0, h + ph / 2, d / 2 - t / 2], [w, ph, t], wall)
            s.box([0, h + ph / 2, -d / 2 + t / 2], [w, ph, t], wall)
            s.box([w / 2 - t / 2, h + ph / 2, 0], [t, ph, d], wall)
            s.box([-w / 2 + t / 2, h + ph / 2, 0], [t, ph, d], wall)
            s.box([0, h + ph + 0.03, 0], [w + 0.14, 0.06, d + 0.14], TRIM)
        }
    }
    s.mark = wallMark
    if (b.roof === 'gable' || b.roof === 'hip') {
        // Gutters under the eaves, and a pipe down one corner.
        const over = b.roof === 'gable' ? 0.45 : 0.5
        // The height of the eaves (see Shapes.gable and Shapes.hip).
        const drop =
            b.roof === 'gable'
                ? (span * 0.34 * over) / (span / 2)
                : (span * 0.3 * over) / (span / 2 + over)
        const gy = h - drop - 0.04
        const pipe = 0x8d9396
        s.mark = MARK.plain
        if (b.roof === 'hip' || !alongZ) {
            for (const sz of [-1, 1]) {
                s.box(
                    [0, gy, sz * (d / 2 + over)],
                    [w + over * 2, 0.09, 0.11],
                    pipe
                )
            }
        }
        if (b.roof === 'hip' || alongZ) {
            for (const sx of [-1, 1]) {
                s.box(
                    [sx * (w / 2 + over), gy, 0],
                    [0.11, 0.09, d + over * 2],
                    pipe
                )
            }
        }
        s.box([w / 2 + 0.06, gy / 2, -d / 2 + 0.25], [0.08, gy, 0.08], pipe)
        s.mark = wallMark
    }
}

function body(s: Shapes, b: Building, wall: number | THREE.Color) {
    // The foundation goes down into sloping ground.
    const mark = s.mark
    s.mark = MARK.stone
    s.box([0, -0.75, 0], [b.width + 0.24, 2.3, b.depth + 0.24], STONE)
    s.mark = mark === MARK.plain ? MARK.plaster : mark
    s.box(
        [0, b.height / 2 + 0.2, 0],
        [b.width, b.height - 0.4, b.depth],
        wall,
        0,
        0.1
    )
    // A band between the floors.
    const floors = Math.max(1, Math.round(b.height / 3.1))
    if (mark === MARK.plain) {
        s.mark = MARK.plain
        for (let f = 1; f < floors; f++) {
            s.box(
                [0, (b.height * f) / floors + 0.04, 0],
                [b.width + 0.1, 0.1, b.depth + 0.1],
                TRIM
            )
        }
    }
    s.mark = mark
}

/** A small balcony on the front wall, with a rail. */
function balcony(
    s: Shapes,
    d: number,
    u: number,
    y: number,
    width: number,
    colour: number
) {
    s.box([u, y + 0.07, d / 2 + 0.5], [width, 0.14, 1.0], TRIM)
    for (const sx of [-1, 1]) {
        s.box(
            [u + sx * (width / 2 - 0.2), y - 0.14, d / 2 + 0.3],
            [0.1, 0.3, 0.6],
            TRIM
        )
    }
    const e = width / 2 - 0.05
    rail(
        s,
        [u - e, y + 0.14, d / 2 + 0.95],
        [u + e, y + 0.14, d / 2 + 0.95],
        colour
    )
    rail(
        s,
        [u - e, y + 0.14, d / 2 + 0.05],
        [u - e, y + 0.14, d / 2 + 0.95],
        colour,
        false
    )
    rail(
        s,
        [u + e, y + 0.14, d / 2 + 0.05],
        [u + e, y + 0.14, d / 2 + 0.95],
        colour,
        false
    )
}

/** A lantern on the wall beside a door. */
function wallLamp(s: Shapes, d: number, u: number) {
    if (!fine) {
        return
    }
    s.box([u, 2.15, d / 2 + 0.1], [0.05, 0.05, 0.2], 0x34393a)
    s.box([u, 2.02, d / 2 + 0.2], [0.16, 0.24, 0.16], 0xfff0c0)
    s.box([u, 2.16, d / 2 + 0.2], [0.2, 0.04, 0.2], 0x34393a)
}

/** A small roof over a door, on two brackets. */
function porchRoof(s: Shapes, d: number, width: number, colour: number) {
    const mark = s.mark
    s.mark = MARK.tiles
    s.quad(
        [-width / 2, 2.75, d / 2],
        [width / 2, 2.75, d / 2],
        [width / 2, 2.4, d / 2 + 1.0],
        [-width / 2, 2.4, d / 2 + 1.0],
        colour,
        mixTone(colour, 0x000000, 0.14)
    )
    s.mark = MARK.plain
    for (const sx of [-1, 1]) {
        s.box(
            [sx * (width / 2 - 0.08), 2.3, d / 2 + 0.45],
            [0.07, 0.07, 0.9],
            TRIM
        )
        s.box(
            [sx * (width / 2 - 0.08), 2.05, d / 2 + 0.06],
            [0.07, 0.5, 0.07],
            TRIM
        )
    }
    s.mark = mark
}

function rail(s: Shapes, a: V3, b: V3, colour: number, posts = true) {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2])
    const rot = -Math.atan2(b[2] - a[2], b[0] - a[0])
    const mid: V3 = [(a[0] + b[0]) / 2, a[1] + 0.95, (a[2] + b[2]) / 2]
    s.box(mid, [len, 0.07, 0.09], colour, rot)
    s.box([mid[0], a[1] + 0.5, mid[2]], [len, 0.05, 0.05], colour, rot)
    if (posts) {
        const n = Math.max(1, Math.round(len / 1.6))
        for (let i = 0; i <= n; i++) {
            const t = i / n
            s.box(
                [
                    a[0] + (b[0] - a[0]) * t,
                    a[1] + 0.48,
                    a[2] + (b[2] - a[2]) * t,
                ],
                [0.08, 0.96, 0.08],
                colour
            )
        }
    }
}

function house(s: Shapes, b: Building) {
    const wall = pick(WALLS, b.variant, 1)
    const roof = pick(ROOFS, b.variant, 2)
    const shutter = pick(SHUTTERS, b.variant, 3)
    body(s, b, wall)
    roofOf(s, b, roof, wall)
    for (const f of ['front', 'back', 'left', 'right'] as const) {
        windowRows(s, b.width, b.depth, f, b.height, shutter, f === 'front')
    }
    door(s, b.width, b.depth, shutter)
    wallLamp(s, b.depth, 0.95)
    const floors = Math.max(1, Math.round(b.height / 3.1))
    const style = frac(b.variant * 23.3)
    if (floors > 1 && style < 0.55) {
        // A balcony over the door.
        balcony(s, b.depth, 0, b.height / floors, 2.4, shutter)
    } else if (style > 0.4) {
        porchRoof(s, b.depth, 2.0, roof)
    }
    if (b.roof !== 'flat' && frac(b.variant * 13.7) < 0.6) {
        // A chimney with a pot.
        s.mark = MARK.plaster
        s.box(
            [b.width * 0.26, b.height + 0.9, -b.depth * 0.12],
            [0.6, 1.8, 0.6],
            wall
        )
        s.mark = MARK.plain
        s.box(
            [b.width * 0.26, b.height + 1.84, -b.depth * 0.12],
            [0.74, 0.12, 0.74],
            roof
        )
        s.tube(
            [b.width * 0.26, b.height + 1.9, -b.depth * 0.12],
            0.13,
            0.11,
            0.32,
            6,
            0xb5653f
        )
    }
}

function shop(s: Shapes, b: Building, cafe: boolean) {
    const wall = pick(WALLS, b.variant, 4)
    const roof = pick(ROOFS, b.variant, 5)
    const accent = pick(SHUTTERS, b.variant, 6)
    const w = b.width
    const d = b.depth
    body(s, b, wall)
    roofOf(s, b, roof, wall)
    const floors = Math.max(1, Math.round(b.height / 3.1))
    const floorH = b.height / floors
    // A wide shop window on each side of the door.
    const side = (w - 1.6) / 2
    if (side > 1.2) {
        for (const sx of [-1, 1]) {
            const u = sx * (0.8 + side / 2)
            panel(s, w, d, 'front', u, 0.5, side - 0.3, 1.75, 0.03, TRIM)
            panel(
                s,
                w,
                d,
                'front',
                u,
                0.58,
                side - 0.46,
                1.6,
                0.05,
                GLASS_LOW,
                GLASS_HIGH
            )
        }
    }
    door(s, w, d, accent)
    awning(
        s,
        w,
        d,
        Math.min(floorH - 0.1, 2.95),
        cafe ? pick(AWNINGS, b.variant, 11) : accent
    )
    wallLamp(s, d, w * 0.5 - 0.3)
    wallLamp(s, d, -w * 0.5 + 0.3)
    // Upper floors and the other walls.
    for (let f = 1; f < floors; f++) {
        const cols = Math.max(1, Math.floor((w - 0.8) / 2.7))
        for (let c = 0; c < cols; c++) {
            windowAt(
                s,
                w,
                d,
                'front',
                (c - (cols - 1) / 2) * (w / cols),
                f * floorH + floorH * 0.34,
                1.0,
                Math.min(1.5, floorH * 0.48),
                accent
            )
        }
    }
    for (const f of ['back', 'left', 'right'] as const) {
        windowRows(s, w, d, f, b.height, null, false)
    }
    // A name board over the awning.
    panel(
        s,
        w,
        d,
        'front',
        0,
        Math.min(floorH, 3.05),
        w * 0.5,
        0.42,
        0.06,
        cafe ? 0x3f6f6a : 0x6a4f3a
    )
}

function hotel(s: Shapes, b: Building) {
    const wall = pick(WALLS, b.variant, 7)
    const roof = pick(ROOFS, b.variant, 8)
    const accent = pick(SHUTTERS, b.variant, 9)
    const w = b.width
    const d = b.depth
    body(s, b, wall)
    roofOf(s, b, roof, wall)
    const floors = Math.max(1, Math.round(b.height / 3.1))
    const floorH = b.height / floors
    const cols = Math.max(1, Math.floor((w - 0.8) / 3))
    for (let f = 0; f < floors; f++) {
        for (let c = 0; c < cols; c++) {
            const u = (c - (cols - 1) / 2) * (w / cols)
            if (f === 0 && Math.abs(u) < 1.5) {
                continue
            }
            const y = f * floorH
            // A tall glass door, and a balcony above the ground floor.
            panel(s, w, d, 'front', u, y + 0.22, 1.5, 2.2, 0.03, TRIM)
            panel(
                s,
                w,
                d,
                'front',
                u,
                y + 0.3,
                1.34,
                2.04,
                0.05,
                GLASS_LOW,
                GLASS_HIGH
            )
            if (f > 0) {
                s.box([u, y + 0.12, d / 2 + 0.55], [2.1, 0.14, 1.1], TRIM)
                rail(
                    s,
                    [u - 1.0, y + 0.18, d / 2 + 1.05],
                    [u + 1.0, y + 0.18, d / 2 + 1.05],
                    accent,
                    false
                )
                for (const sx of [-1, 1]) {
                    s.box(
                        [u + sx * 1.0, y + 0.66, d / 2 + 1.05],
                        [0.07, 0.96, 0.07],
                        accent
                    )
                }
            }
        }
    }
    for (const f of ['back', 'left', 'right'] as const) {
        windowRows(s, w, d, f, b.height, null, false)
    }
    door(s, w, d, DOOR, 1.8)
    // A canopy over the entrance, on two posts.
    s.box([0, 2.75, d / 2 + 1.3], [4.2, 0.16, 2.6], TRIM)
    for (const sx of [-1, 1]) {
        s.tube([sx * 1.9, 0, d / 2 + 2.4], 0.09, 0.09, 2.7, 8, TRIM)
    }
    if (b.roof === 'flat') {
        // A stair house on the roof.
        s.box([-w * 0.22, b.height + 1.2, -d * 0.1], [3.2, 2.4, 2.6], wall)
        s.box([-w * 0.22, b.height + 2.46, -d * 0.1], [3.5, 0.14, 2.9], TRIM)
    }
}

function clubhouse(s: Shapes, b: Building) {
    const wall = 0xfbf6ea
    const roof = pick([0xc7694a, 0x3f8f8c, 0xbf6048], b.variant, 1)
    const accent = pick(SHUTTERS, b.variant, 2)
    const w = b.width
    const d = b.depth
    const h = b.height
    body(s, b, wall)
    const roofKind = b.roof
    roofOf(s, b, roof, wall, false)
    // A small lantern tower on the ridge.
    if (roofKind === 'gable' || roofKind === 'hip') {
        const ry = h + Math.min(w, d) * (roofKind === 'gable' ? 0.34 : 0.3)
        s.box([0, ry + 0.5, 0], [1.6, 1.4, 1.6], wall)
        for (const f of [0, 1, 2, 3]) {
            const a = (f * Math.PI) / 2
            s.box(
                [Math.sin(a) * 0.81, ry + 0.6, Math.cos(a) * 0.81],
                [0.7, 0.8, 0.04],
                GLASS_LOW,
                a
            )
        }
        s.tube([0, ry + 1.2, 0], 1.45, 0, 1.1, 4, roof, {
            flat: true,
            turn: Math.PI / 4,
        })
        s.tube([0, ry + 2.3, 0], 0.03, 0.03, 0.9, 5, 0x555a55)
    }
    for (const f of ['back', 'left', 'right'] as const) {
        windowRows(s, w, d, f, h, accent, false)
    }
    // The front: tall windows, a wide door.
    const cols = Math.max(2, Math.floor((w - 1) / 2.8))
    for (let c = 0; c < cols; c++) {
        const u = (c - (cols - 1) / 2) * (w / cols)
        if (Math.abs(u) < 1.4) {
            continue
        }
        panel(s, w, d, 'front', u, 0.5, 1.5, 2.0, 0.03, TRIM)
        panel(
            s,
            w,
            d,
            'front',
            u,
            0.58,
            1.34,
            1.84,
            0.05,
            GLASS_LOW,
            GLASS_HIGH
        )
        panel(s, w, d, 'front', u, 0.58, 0.05, 1.84, 0.06, TRIM)
    }
    door(s, w, d, DOOR, 1.9)
    if (h > 5) {
        const cols2 = Math.max(1, Math.floor((w - 0.8) / 2.7))
        for (let c = 0; c < cols2; c++) {
            windowAt(
                s,
                w,
                d,
                'front',
                (c - (cols2 - 1) / 2) * (w / cols2),
                h * 0.62,
                1.0,
                1.3,
                accent
            )
        }
    }
    // The veranda: a wooden deck along the front with a lean-to roof on
    // white posts, a rail and steps in the middle.
    const vd = 3.4
    const vy = 0.3
    const top = Math.min(h - 0.4, 3.5)
    s.box(
        [0, vy / 2 - 0.5, d / 2 + vd / 2],
        [w + 1.6, vy + 1.0, vd],
        WOOD,
        0,
        0.2
    )
    const posts = Math.max(3, Math.round((w + 1.2) / 3.2))
    const span = w + 1.2
    for (let i = 0; i <= posts; i++) {
        const x = -span / 2 + (i / posts) * span
        s.box(
            [x, vy + (top - 0.5) / 2, d / 2 + vd - 0.25],
            [0.16, top - 0.5, 0.16],
            TRIM
        )
        if (i < posts) {
            const x1 = -span / 2 + ((i + 1) / posts) * span
            // No rail where the steps are.
            if (Math.abs((x + x1) / 2) > 1.7) {
                rail(
                    s,
                    [x, vy, d / 2 + vd - 0.25],
                    [x1, vy, d / 2 + vd - 0.25],
                    TRIM,
                    false
                )
            }
        }
    }
    s.box(
        [0, vy + top - 0.56, d / 2 + vd - 0.25],
        [span + 0.2, 0.16, 0.2],
        TRIM
    )
    s.quad(
        [-span / 2 - 0.4, top + 0.55, d / 2],
        [span / 2 + 0.4, top + 0.55, d / 2],
        [span / 2 + 0.4, top - 0.28, d / 2 + vd + 0.35],
        [-span / 2 - 0.4, top - 0.28, d / 2 + vd + 0.35],
        roof,
        mixTone(roof, 0x000000, 0.14)
    )
    for (let i = 0; i < 2; i++) {
        s.box(
            [0, vy - 0.1 - i * 0.15, d / 2 + vd + 0.2 + i * 0.36],
            [3.0, 0.15, 0.4],
            STONE
        )
    }
}

function hut(s: Shapes, b: Building) {
    const wall = pick(
        [0xf3e4c0, 0xd6e6dc, 0xf3cfc0, 0xd3e3ee, 0xfbf6ea],
        b.variant,
        1
    )
    const accent = pick(SHUTTERS, b.variant, 2)
    const w = b.width
    const d = b.depth
    s.mark = MARK.boards
    body(s, b, wall)
    s.mark = MARK.plain
    // Thatch, or bright paint.
    const roof =
        frac(b.variant * 5.3) < 0.55 ? THATCH : pick(ROOFS, b.variant, 3)
    roofOf(s, b, roof, wall)
    door(s, w, d, accent, 0.9)
    if (w > 3) {
        windowAt(s, w, d, 'front', w * 0.3, b.height * 0.36, 0.8, 0.9, accent)
    }
    windowAt(s, w, d, 'left', 0, b.height * 0.36, 0.8, 0.9, null)
    windowAt(s, w, d, 'right', 0, b.height * 0.36, 0.8, 0.9, null)
    // Stripes in the wall, like a beach cabin.
    for (let i = 1; i < 4; i++) {
        panel(s, w, d, 'back', 0, (b.height * i) / 4.4, w, 0.06, 0.02, accent)
    }
}

function boathouse(s: Shapes, b: Building) {
    const wall = pick([0x9a744e, 0xb08a5e, 0x8a9aa0, 0xb55a4a], b.variant, 1)
    const roof = pick([0x3f8f8c, 0x6a7478, 0xbf6048], b.variant, 2)
    const w = b.width
    const d = b.depth
    s.mark = MARK.boards
    body(s, b, wall)
    s.mark = MARK.plain
    // The ridge runs toward the water, so the front is a gable.
    if (b.roof === 'gable') {
        s.mark = MARK.tiles
        s.gable(
            [0, b.height, 0],
            w,
            d,
            w * 0.36,
            0.5,
            roof,
            wall,
            true,
            MARK.boards
        )
        s.mark = MARK.plain
    } else {
        roofOf(s, b, roof, wall)
    }
    // A big, dark boat door with white frame, and planks.
    panel(
        s,
        w,
        d,
        'front',
        0,
        0,
        w * 0.72 + 0.3,
        b.height * 0.86 + 0.15,
        0.03,
        TRIM
    )
    panel(
        s,
        w,
        d,
        'front',
        0,
        0,
        w * 0.72,
        b.height * 0.86,
        0.05,
        0x2b3236,
        0x3c4a50
    )
    for (let i = 1; i < 6; i++) {
        const y = (b.height * i) / 6
        for (const f of ['left', 'right', 'back'] as const) {
            panel(s, w, d, f, 0, y, f === 'back' ? w : d, 0.04, 0.02, WOOD_DARK)
        }
    }
    windowAt(s, w, d, 'left', 0, b.height * 0.42, 0.9, 0.8, null)
    windowAt(s, w, d, 'right', 0, b.height * 0.42, 0.9, 0.8, null)
    // A slipway.
    s.quad(
        [-w * 0.36, 0.1, d / 2],
        [w * 0.36, 0.1, d / 2],
        [w * 0.36, -1.4, d / 2 + 6],
        [-w * 0.36, -1.4, d / 2 + 6],
        WOOD
    )
}

function pavilion(s: Shapes, b: Building) {
    const roof = pick(ROOFS, b.variant, 1)
    const w = b.width
    const d = b.depth
    const h = b.height
    // A stone floor, posts and an open roof.
    s.mark = MARK.stone
    s.box([0, -0.6, 0], [w + 0.5, 1.5, d + 0.5], STONE)
    s.mark = MARK.plain
    const nx = Math.max(1, Math.round(w / 3.5))
    const nz = Math.max(1, Math.round(d / 3.5))
    for (let i = 0; i <= nx; i++) {
        for (let j = 0; j <= nz; j++) {
            if (i > 0 && i < nx && j > 0 && j < nz) {
                continue
            }
            const x = -w / 2 + 0.15 + (i / nx) * (w - 0.3)
            const z = -d / 2 + 0.15 + (j / nz) * (d - 0.3)
            s.box([x, h / 2 + 0.15, z], [0.2, h, 0.2], TRIM)
        }
    }
    s.box([0, h + 0.1, 0], [w + 0.1, 0.22, d + 0.1], TRIM)
    const kind = b.roof === 'flat' ? 'hip' : b.roof
    roofOf(s, { ...b, height: h + 0.2, roof: kind }, roof, TRIM)
}

function lighthouse(s: Shapes, b: Building) {
    const r0 = Math.min(b.width, b.depth) / 2
    const r1 = r0 * 0.62
    const h = b.height
    const red = 0xc8463a
    // A stone base on the rock.
    s.mark = MARK.stone
    s.tube([0, -2.2, 0], r0 * 1.35, r0 * 1.25, 3.0, 16, STONE, { capTop: true })
    s.mark = MARK.plain
    // The tower in red and white bands.
    const bands = 5
    for (let i = 0; i < bands; i++) {
        const t0 = i / bands
        const t1 = (i + 1) / bands
        s.tube(
            [0, 0.8 + t0 * (h - 0.8), 0],
            r0 + (r1 - r0) * t0,
            r0 + (r1 - r0) * t1,
            (h - 0.8) / bands,
            18,
            i % 2 === 0 ? TRIM : red
        )
    }
    // Door and small windows up the front.
    panel(s, 0, r0 * 2, 'front', 0, 0.8, 1.1, 2.1, 0.02, 0x3f6f6a)
    for (let i = 1; i < 4; i++) {
        const t = i / 4.2
        const r = r0 + (r1 - r0) * t
        panel(
            s,
            0,
            r * 2,
            'front',
            0,
            0.8 + t * (h - 0.8),
            0.5,
            0.9,
            0.03,
            GLASS_LOW
        )
    }
    // The gallery with its rail.
    s.tube([0, h, 0], r1 * 1.2, r1 * 1.55, 0.3, 18, 0x3a3f42, { capTop: true })
    const gr = r1 * 1.5
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        s.box(
            [Math.cos(a) * gr, h + 0.8, Math.sin(a) * gr],
            [0.06, 1.0, 0.06],
            0x3a3f42
        )
    }
    s.tube([0, h + 1.25, 0], gr, gr, 0.07, 18, 0x3a3f42)
    // The lantern room: glass with bars, under a dark cap.
    const lr = r1 * 0.78
    s.tube([0, h + 0.3, 0], lr, lr, 0.5, 14, TRIM)
    s.tube([0, h + 0.8, 0], lr * 0.96, lr * 0.96, 1.9, 14, 0xfff3c0, {
        top: 0xdff0f4,
    })
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        s.box(
            [Math.cos(a) * lr, h + 1.75, Math.sin(a) * lr],
            [0.07, 1.9, 0.07],
            0x3a3f42,
            -a
        )
    }
    s.tube([0, h + 2.7, 0], lr * 1.25, 0, 1.3, 14, red)
    s.ball([0, h + 4.05, 0], 0.22, 0x3a3f42, { segs: 6, rings: 4 })
    s.tube([0, h + 4.2, 0], 0.03, 0.03, 0.9, 4, 0x3a3f42)
}

/** A small church: a nave under a steep roof and a bell tower at the
 *  front with a pointed cap. */
function chapel(s: Shapes, b: Building) {
    const wall = 0xfbf6ea
    const roof = pick([0xb95a42, 0x3f8f8c, 0xbf6048], b.variant, 1)
    const accent = pick(SHUTTERS, b.variant, 2)
    const w = b.width
    const d = b.depth
    const h = b.height
    body(s, b, wall)
    s.mark = MARK.tiles
    s.gable([0, h, 0], w, d, w * 0.5, 0.4, roof, wall, true, MARK.plaster)
    s.mark = MARK.plain
    // Tall, narrow windows with a round top along the nave.
    const n = Math.max(2, Math.floor(d / 3.2))
    for (const f of ['left', 'right'] as const) {
        for (let i = 0; i < n; i++) {
            const u = (i - (n - 1) / 2) * (d / n)
            panel(s, w, d, f, u, h * 0.25, 0.86, h * 0.52, 0.03, TRIM)
            panel(
                s,
                w,
                d,
                f,
                u,
                h * 0.27,
                0.7,
                h * 0.48,
                0.05,
                0x3f6a8a,
                0xe9c25a
            )
        }
    }
    // The tower stands in the front wall.
    const tw = Math.min(w * 0.46, 3.4)
    const th = h + w * 0.5 + 3.2
    const tz = d / 2 - tw / 2 + 0.6
    s.mark = MARK.plaster
    s.box([0, th / 2, tz], [tw, th, tw], wall, 0, 0.08)
    s.mark = MARK.plain
    s.box([0, th + 0.06, tz], [tw + 0.3, 0.14, tw + 0.3], TRIM)
    // The bell room: an opening on each side, and the bell.
    for (const f of [0, 1, 2, 3]) {
        const a = (f * Math.PI) / 2
        s.box(
            [
                Math.sin(a) * (tw / 2 + 0.01),
                th - 1.3,
                tz + Math.cos(a) * (tw / 2 + 0.01),
            ],
            [tw * 0.42, 1.5, 0.04],
            0x2b3236,
            a
        )
    }
    s.ball([0, th - 1.1, tz + tw / 2 + 0.04], [0.26, 0.3, 0.05], 0xd9b25a, {
        segs: 6,
        rings: 3,
    })
    s.mark = MARK.tiles
    s.tube([0, th + 0.13, tz], tw * 0.74, 0, tw * 1.25, 4, roof, {
        flat: true,
        turn: Math.PI / 4,
    })
    s.mark = MARK.plain
    // A cross on the top.
    const top = th + 0.13 + tw * 1.25
    s.box([0, top + 0.45, tz], [0.08, 0.9, 0.08], 0x3a3f42)
    s.box([0, top + 0.6, tz], [0.5, 0.08, 0.08], 0x3a3f42)
    // The door, with a round window over it.
    const fz = tz + tw / 2
    panel(s, tw, fz * 2, 'front', 0, 0, 1.64, 2.55, 0.03, TRIM)
    panel(s, tw, fz * 2, 'front', 0, 0, 1.4, 2.4, 0.05, accent)
    panel(
        s,
        tw,
        fz * 2,
        'front',
        0,
        0.2,
        0.04,
        2.2,
        0.06,
        mixTone(accent, 0x000000, 0.3)
    )
    s.tube([0, 3.6, fz + 0.03], 0.55, 0.55, 0.02, 10, 0x3f6a8a, {
        capTop: true,
        top: 0xe9c25a,
    })
    s.mark = MARK.stone
    s.box([0, 0.08, fz + 0.5], [2.6, 0.16, 1.0], STONE)
    s.mark = MARK.plain
}

/** The town hall: two floors, a middle part that stands out under a gable
 *  with a clock, and a flag. */
function townhall(s: Shapes, b: Building) {
    const wall = pick([0xf7ecd2, 0xfbf6ea, 0xf2e2b4], b.variant, 1)
    const roof = pick([0xb95a42, 0xc7694a, 0x3f8f8c], b.variant, 2)
    const accent = pick(SHUTTERS, b.variant, 3)
    const w = b.width
    const d = b.depth
    const h = b.height
    body(s, b, wall)
    roofOf(s, b, roof, wall)
    const floors = Math.max(1, Math.round(h / 3.1))
    const floorH = h / floors
    // The middle part.
    const mw = Math.min(w * 0.36, 6)
    const md = 0.9
    s.mark = MARK.plaster
    s.box([0, h / 2 + 0.2, d / 2 + md / 2], [mw, h - 0.4, md], wall, 0, 0.1)
    s.mark = MARK.tiles
    s.gable(
        [0, h, d / 2 + md / 2 - 0.4],
        mw,
        md + 0.8,
        mw * 0.3,
        0.3,
        roof,
        wall,
        true,
        MARK.plaster
    )
    s.mark = MARK.plain
    // The clock in the gable.
    const fz = d / 2 + md
    s.tube([0, h + mw * 0.1, fz + 0.04], 0.62, 0.62, 0.02, 14, TRIM, {
        capTop: true,
    })
    panel(
        s,
        0,
        fz * 2,
        'front',
        0,
        h + mw * 0.1 - 0.02,
        0.05,
        0.42,
        0.08,
        0x2b3236
    )
    panel(
        s,
        0,
        fz * 2,
        'front',
        0.14,
        h + mw * 0.1 - 0.02,
        0.3,
        0.05,
        0.08,
        0x2b3236
    )
    // Windows on both floors, a wide door in the middle part.
    const cols = Math.max(2, Math.floor((w - mw) / 2 / 2.6))
    for (let f = 0; f < floors; f++) {
        for (const side of [-1, 1]) {
            for (let c = 0; c < cols; c++) {
                const u = side * (mw / 2 + ((c + 0.5) / cols) * ((w - mw) / 2))
                windowAt(
                    s,
                    w,
                    d,
                    'front',
                    u,
                    f * floorH + floorH * 0.3,
                    1.0,
                    Math.min(1.6, floorH * 0.52),
                    accent
                )
            }
        }
        if (f > 0) {
            windowAt(
                s,
                mw,
                fz * 2,
                'front',
                0,
                f * floorH + floorH * 0.3,
                1.3,
                Math.min(1.7, floorH * 0.55),
                null
            )
        }
    }
    for (const f of ['back', 'left', 'right'] as const) {
        windowRows(s, w, d, f, h, accent, false)
    }
    door(s, mw, fz * 2, DOOR, 1.9)
    wallLamp(s, fz * 2, 1.5)
    wallLamp(s, fz * 2, -1.5)
    if (floors > 1) {
        balcony(s, fz * 2, 0, floorH, Math.min(mw - 0.4, 3.6), 0x34393a)
    }
    // Wide steps.
    s.mark = MARK.stone
    for (let i = 0; i < 2; i++) {
        s.box(
            [0, 0.02 - i * 0.14, fz + 0.9 + i * 0.4],
            [mw + 0.8, 0.16, 0.8],
            STONE
        )
    }
    s.mark = MARK.plain
    // A flag over the gable.
    const fy = h + mw * 0.3
    s.tube([0, fy, d / 2 + md / 2 - 0.4], 0.035, 0.03, 2.6, 5, TRIM)
    s.quad(
        [0.04, fy + 1.8, d / 2 + md / 2 - 0.4],
        [1.1, fy + 1.75, d / 2 + md / 2 - 0.3],
        [1.1, fy + 2.45, d / 2 + md / 2 - 0.3],
        [0.04, fy + 2.5, d / 2 + md / 2 - 0.4],
        accent
    )
}

/** The school: long and low, with a porch on posts along the front and a
 *  small bell on the roof. */
function school(s: Shapes, b: Building) {
    const wall = pick([0xf6dfc0, 0xf2e2b4, 0xd6e6dc, 0xfbf6ea], b.variant, 1)
    const roof = pick(ROOFS, b.variant, 2)
    const accent = pick(SHUTTERS, b.variant, 3)
    const w = b.width
    const d = b.depth
    const h = b.height
    body(s, b, wall)
    roofOf(s, b, roof, wall)
    // A row of large windows, and two doors.
    const cols = Math.max(3, Math.floor((w - 1) / 2.4))
    for (let c = 0; c < cols; c++) {
        const u = (c - (cols - 1) / 2) * (w / cols)
        if (c === 1 || c === cols - 2) {
            panel(s, w, d, 'front', u, 0, 1.24, 2.25, 0.03, TRIM)
            panel(s, w, d, 'front', u, 0, 1.0, 2.1, 0.05, accent)
            continue
        }
        windowAt(
            s,
            w,
            d,
            'front',
            u,
            h * 0.3,
            1.5,
            Math.min(1.5, h * 0.44),
            null
        )
    }
    for (const f of ['back', 'left', 'right'] as const) {
        windowRows(s, w, d, f, h, null, false)
    }
    // The porch.
    const pd = 2.2
    const top = Math.min(h - 0.2, 2.9)
    s.mark = MARK.stone
    s.box([0, -0.4, d / 2 + pd / 2], [w + 0.4, 1.0, pd], STONE)
    s.mark = MARK.plain
    const posts = Math.max(3, Math.round(w / 3))
    for (let i = 0; i <= posts; i++) {
        const x = -w / 2 + 0.1 + (i / posts) * (w - 0.2)
        s.box([x, 0.1 + top / 2, d / 2 + pd - 0.15], [0.14, top, 0.14], TRIM)
    }
    s.box([0, top + 0.1, d / 2 + pd - 0.15], [w + 0.1, 0.14, 0.18], TRIM)
    s.mark = MARK.tiles
    s.quad(
        [-w / 2 - 0.3, top + 0.75, d / 2],
        [w / 2 + 0.3, top + 0.75, d / 2],
        [w / 2 + 0.3, top + 0.1, d / 2 + pd + 0.3],
        [-w / 2 - 0.3, top + 0.1, d / 2 + pd + 0.3],
        roof,
        mixTone(roof, 0x000000, 0.14)
    )
    s.mark = MARK.plain
    // The bell.
    const ry =
        h +
        Math.min(w, d) *
            (b.roof === 'gable' ? 0.34 : b.roof === 'hip' ? 0.3 : 0.1)
    for (const sx of [-1, 1]) {
        s.box([sx * 0.35, ry + 0.45, 0], [0.09, 0.9, 0.09], TRIM)
    }
    s.box([0, ry + 0.93, 0], [1.0, 0.1, 0.4], roof)
    s.ball([0, ry + 0.5, 0], [0.2, 0.24, 0.2], 0xd9b25a, { segs: 6, rings: 3 })
}

export function createBuildings(
    buildings: readonly Building[],
    /** The high tier: real shadows and all the small detail. */
    castShadows: boolean,
    noise: THREE.Texture
): Buildings {
    const group = new THREE.Group()
    fine = castShadows
    if (buildings.length === 0) {
        return { group, dispose() {} }
    }
    const s = new Shapes()
    for (const b of buildings) {
        s.place(b.x, b.y, b.z, b.rotation)
        s.mark = MARK.plain
        switch (b.kind) {
            case 'chapel':
                chapel(s, b)
                break
            case 'townhall':
                townhall(s, b)
                break
            case 'school':
                school(s, b)
                break
            case 'lighthouse':
                lighthouse(s, b)
                break
            case 'clubhouse':
                clubhouse(s, b)
                break
            case 'hotel':
                hotel(s, b)
                break
            case 'shop':
                shop(s, b, false)
                break
            case 'cafe':
                shop(s, b, true)
                break
            case 'hut':
                hut(s, b)
                break
            case 'boathouse':
                boathouse(s, b)
                break
            case 'pavilion':
                pavilion(s, b)
                break
            default:
                house(s, b)
        }
    }
    const geo = s.build()
    const mat = createShapesDetailMaterial(noise)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = castShadows
    mesh.receiveShadow = castShadows
    mesh.frustumCulled = false
    mesh.name = 'buildings'
    group.add(mesh)
    return {
        group,
        dispose() {
            geo.dispose()
            mat.dispose()
        },
    }
}
