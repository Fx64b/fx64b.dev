/*
 * Trees: instanced, with a shape for each kind. Canopies are groups of
 * soft, lumpy ellipsoids with smoothed normals, so they shade like rounded
 * foliage and not like facets. A palm is a slim, curved trunk with a crown
 * of arching fronds.
 *
 * There are three detail levels. The near and the middle level of a tree
 * have the same lumps, branch layers and fronds, only with fewer triangles.
 * The far level is one simple form for each tree, merged into a few static
 * meshes (one for each sector of the map), so thousands of trees cost few
 * draw calls. Neighbouring levels blend over a band of distance with a
 * screen-door dither, so a tree never changes its shape or pops while the
 * camera moves. The bands move in when many trees are near, so the number
 * of triangles stays inside a budget.
 *
 * Shadows always come from one simple level of every tree, so they do not
 * change with the detail level either.
 */
import * as THREE from 'three'

import type { HoleData, Tree, TreeKind } from '../shared/hole'
import type { HeightSampler } from './height'
import { clamp, fbm, hash2, lerp, mulberry32 } from './noise'
import type { Quality } from './terrain'

const KINDS: readonly TreeKind[] = ['broadleaf', 'pine', 'birch', 'palm']

interface Acc {
    pos: number[]
    nor: number[]
    col: number[]
    /** The true surface normal of a canopy lump (zero for other parts). */
    edge: number[]
    /** 0 to 1 toward the loose outer rim of a conifer branch layer, 0 for
     *  leafy lumps, -1 for bark, -2 for birch bark and -3 for palm bark.
     *  For a palm frond, `edge` holds (place along the frond, place across
     *  it from -1 to 1, 1). */
    rim: number[]
}

const lin = (hex: number) => new THREE.Color(hex)

const FOLIAGE: Record<TreeKind, { top: THREE.Color; low: THREE.Color }> = {
    broadleaf: { top: lin(0x86aa4a), low: lin(0x3c602c) },
    pine: { top: lin(0x5d8550), low: lin(0x2c4c33) },
    birch: { top: lin(0xa0bc58), low: lin(0x55783a) },
    palm: { top: lin(0x93b548), low: lin(0x3f6a2e) },
}
const BARK: Record<TreeKind, THREE.Color> = {
    broadleaf: lin(0x5f5446),
    pine: lin(0x64503f),
    birch: lin(0xe6e2d6),
    palm: lin(0x9a876c),
}

/** The colours of one species. */
interface Palette {
    top: THREE.Color
    low: THREE.Color
    bark: THREE.Color
    /** Blossoms on the outside of the canopy. */
    bloom?: THREE.Color
    /** How much of the canopy is in bloom, 0 to 1. */
    bloomPart?: number
}

/**
 * A species: one look of a tree kind. The physics shape of a tree depends
 * only on its kind, so every look of a kind stays inside the same trunk and
 * canopy (see shared/hole.ts and physics/obstacles.ts).
 *
 * Tree.variant picks the species:
 * - palm: 0 to 0.5 coconut palm, 0.5 to 0.8 royal palm, 0.8 to 1 fan palm
 * - broadleaf: 0 to 0.45 mango, 0.45 to 0.7 spreading tree, 0.7 to 0.85
 *   pink blossom tree, 0.85 to 1 flame tree
 * - pine, birch: one species each
 * A tree without a variant is a coconut palm or a mango.
 */
type Style =
    | 'mango'
    | 'spreading'
    | 'pink'
    | 'flame'
    | 'pine'
    | 'birch'
    | 'coconut'
    | 'royal'
    | 'fan'

interface Look {
    kind: TreeKind
    style: Style
    /** A second shape of the same species. */
    variant: number
    /** How much the trunk of a palm bows, 0 to 1. */
    bend: number
    palette: Palette
}

const paletteOf = (kind: TreeKind, extra: Partial<Palette> = {}): Palette => ({
    top: FOLIAGE[kind].top,
    low: FOLIAGE[kind].low,
    bark: BARK[kind],
    ...extra,
})

const PALETTES: Record<Style, Palette> = {
    mango: paletteOf('broadleaf', { top: lin(0x7fa646), low: lin(0x34592a) }),
    spreading: paletteOf('broadleaf', {
        top: lin(0x8fb24e),
        low: lin(0x41662e),
        bark: lin(0x6a5a48),
    }),
    pink: paletteOf('broadleaf', {
        top: lin(0x8cae52),
        low: lin(0x46682f),
        bark: lin(0x8a7a68),
        bloom: lin(0xf0a4be),
        bloomPart: 0.46,
    }),
    flame: paletteOf('broadleaf', {
        top: lin(0x86aa46),
        low: lin(0x3e622c),
        bark: lin(0x6f5f4c),
        bloom: lin(0xe4552c),
        bloomPart: 0.48,
    }),
    pine: paletteOf('pine'),
    birch: paletteOf('birch'),
    coconut: paletteOf('palm'),
    royal: paletteOf('palm', {
        top: lin(0x7fae44),
        low: lin(0x33602c),
        bark: lin(0xb4ad9c),
    }),
    fan: paletteOf('palm', {
        top: lin(0x8fb056),
        low: lin(0x3c6636),
        bark: lin(0x7a6348),
    }),
}

const look = (
    kind: TreeKind,
    style: Style,
    variant: number,
    bend = 0
): Look => ({ kind, style, variant, bend, palette: PALETTES[style] })

/** Every look, in the order of the draw calls. */
const LOOKS: readonly Look[] = [
    look('broadleaf', 'mango', 0),
    look('broadleaf', 'mango', 1),
    look('broadleaf', 'spreading', 0),
    look('broadleaf', 'pink', 0),
    look('broadleaf', 'flame', 0),
    look('pine', 'pine', 0),
    look('pine', 'pine', 1),
    look('birch', 'birch', 0),
    look('birch', 'birch', 1),
    look('palm', 'coconut', 0, 1),
    look('palm', 'coconut', 1, 1),
    look('palm', 'royal', 0, 0.12),
    look('palm', 'fan', 0, 0.3),
]

/** The index into LOOKS of a tree. */
function lookOf(t: Tree): number {
    const second = variantOf(t)
    const v = t.variant
    switch (t.kind) {
        case 'palm':
            if (v === undefined || v < 0.5) {
                return 9 + second
            }
            return v < 0.8 ? 11 : 12
        case 'pine':
            return 5 + second
        case 'birch':
            return 7 + second
        default:
            if (v === undefined || v < 0.45) {
                return second
            }
            return v < 0.7 ? 2 : v < 0.85 ? 3 : 4
    }
}

const tmpC = new THREE.Color()

interface BlobShape {
    c: [number, number, number]
    r: [number, number, number]
}

/** A lumpy ellipsoid. Units: canopy radius 1 in x/z, tree height 1 in y. */
function addBlob(
    acc: Acc,
    pal: Palette,
    c: [number, number, number],
    r: [number, number, number],
    detail: number,
    seed: number,
    canopy: { y: number; ry: number },
    lump: number,
    others: readonly BlobShape[] = []
) {
    const g = new THREE.IcosahedronGeometry(1, detail)
    const p = g.attributes.position
    const { top, low, bloom } = pal
    const bloomPart = pal.bloomPart ?? 0
    const s = seed * 1.7
    const first = acc.pos.length / 3
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i)
        const y = p.getY(i)
        const z = p.getZ(i)
        // Lumps at two scales, so no two sides look the same.
        const d =
            1 +
            lump *
                0.5 *
                (Math.sin(3.1 * x + s) +
                    Math.sin(3.4 * y + 1.7 * s) +
                    Math.sin(2.9 * z + 2.3 * s)) +
            lump *
                0.45 *
                Math.sin(6.3 * x + 5.1 * z + s) *
                Math.sin(5.7 * y + 0.6 * s) +
            lump * 0.3 * Math.sin(11 * x + 2 * s) * Math.sin(9 * z + 13 * y)
        const px = c[0] + r[0] * x * d
        const py = c[1] + r[1] * y * d
        const pz = c[2] + r[2] * z * d
        acc.pos.push(px, py, pz)
        // Shading normal: mostly the direction from the middle of the whole
        // canopy, a little of the lump's own normal. The tree then shades
        // as one soft round mass, not as separate balls.
        let nx = x / r[0]
        let ny = y / r[1]
        let nz = z / r[2]
        let l = Math.hypot(nx, ny, nz)
        nx /= l
        ny /= l
        nz /= l
        acc.edge.push(0, 0, 0)
        acc.rim.push(0)
        let cx = px
        let cy = (py - canopy.y) / (canopy.ry * canopy.ry)
        let cz = pz
        l = Math.hypot(cx, cy, cz) || 1
        cx /= l
        cy /= l
        cz /= l
        nx = nx * 0.16 + cx * 0.84
        ny = ny * 0.16 + cy * 0.84
        nz = nz * 0.16 + cz * 0.84
        l = Math.hypot(nx, ny, nz) || 1
        acc.nor.push(nx / l, ny / l, nz / l)
        // Colour: darker low and inside, lighter on top and outside.
        const t = Math.min(
            1,
            Math.max(0, (py - (canopy.y - canopy.ry)) / (2 * canopy.ry))
        )
        const out = Math.min(1, Math.hypot(px, pz))
        const k = Math.min(1, t * 0.6 + out * out * 0.45)
        tmpC.copy(low).lerp(top, k * k * (3 - 2 * k))
        // Soft shade in the folds, where this lump meets its neighbours.
        let open = 1
        for (const o of others) {
            const rho = Math.hypot(
                (px - o.c[0]) / o.r[0],
                (py - o.c[1]) / o.r[1],
                (pz - o.c[2]) / o.r[2]
            )
            const f = Math.min(1, Math.max(0, (rho - 0.8) / 0.55))
            open = Math.min(open, f * f * (3 - 2 * f))
        }
        const tint =
            (0.96 +
                0.06 * Math.sin(px * 7 + seed) * Math.sin(pz * 6 + py * 9)) *
            (0.86 + 0.14 * open)
        if (bloom) {
            // Blossoms: in loose masses on the top and the outside of the
            // crown, with green between them.
            const patch =
                0.5 +
                0.26 * Math.sin(9.3 * px + seed * 2.1) * Math.sin(8.1 * pz) +
                0.2 * Math.sin(12.7 * py + 6.1 * x + seed) +
                0.12 * Math.sin(17 * z + 5 * y)
            const part = Math.min(
                1,
                Math.max(
                    0,
                    (patch + (k - 0.5) * 0.7 - (1 - bloomPart)) / 0.1 + 0.5
                )
            )
            tmpC.lerp(bloom, part * 0.92)
        }
        acc.col.push(tmpC.r * tint, tmpC.g * tint, tmpC.b * tint)
    }
    // The true, smooth normal of the lumpy surface, for the leafy outline:
    // the foliage dissolves where the real surface turns away from the eye.
    const sums = new Map<string, [number, number, number]>()
    const keyOf = (i: number) =>
        `${Math.round(p.getX(i) * 4096)},${Math.round(p.getY(i) * 4096)},${Math.round(p.getZ(i) * 4096)}`
    const at = (i: number, k: number) => acc.pos[(first + i) * 3 + k]
    for (let i = 0; i < p.count; i += 3) {
        const ux = at(i + 1, 0) - at(i, 0)
        const uy = at(i + 1, 1) - at(i, 1)
        const uz = at(i + 1, 2) - at(i, 2)
        const vx = at(i + 2, 0) - at(i, 0)
        const vy = at(i + 2, 1) - at(i, 1)
        const vz = at(i + 2, 2) - at(i, 2)
        // Area weighted.
        const fx = uy * vz - uz * vy
        const fy = uz * vx - ux * vz
        const fz = ux * vy - uy * vx
        for (let k = 0; k < 3; k++) {
            const key = keyOf(i + k)
            const sum = sums.get(key)
            if (sum) {
                sum[0] += fx
                sum[1] += fy
                sum[2] += fz
            } else {
                sums.set(key, [fx, fy, fz])
            }
        }
    }
    for (let i = 0; i < p.count; i++) {
        const sum = sums.get(keyOf(i))!
        const l = Math.hypot(sum[0], sum[1], sum[2]) || 1
        const o = (first + i) * 3
        acc.edge[o] = sum[0] / l
        acc.edge[o + 1] = sum[1] / l
        acc.edge[o + 2] = sum[2] / l
    }
    g.dispose()
}

function addTrunk(
    acc: Acc,
    kind: TreeKind,
    height: number,
    rBottom: number,
    rTop: number,
    segments: number,
    rings: number,
    bark: THREE.Color = BARK[kind]
) {
    const g = new THREE.CylinderGeometry(
        rTop,
        rBottom,
        height,
        segments,
        rings,
        true
    ).toNonIndexed()
    const p = g.attributes.position
    const n = g.attributes.normal
    for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) + height / 2
        // A little flare at the foot.
        const flare = 1 + 0.5 * Math.max(0, 1 - y / (height * 0.25)) ** 2
        acc.pos.push(p.getX(i) * flare, y, p.getZ(i) * flare)
        acc.nor.push(n.getX(i), n.getY(i), n.getZ(i))
        acc.edge.push(0, 0, 0)
        // The bark detail (streaks, birch marks) is drawn in the shader.
        acc.rim.push(kind === 'birch' ? -2 : -1)
        // Darker at the foot and under the canopy.
        const k =
            kind === 'birch'
                ? 0.9 + 0.1 * Math.min(1, y / (height * 0.2))
                : 0.78 + 0.27 * Math.sin(Math.PI * Math.min(1, y / height))
        acc.col.push(bark.r * k, bark.g * k, bark.b * k)
    }
    g.dispose()
}

/**
 * A leafy tree: a core and a shell of lumps placed on a spiral, each one
 * a little different.
 */
function addCanopy(
    acc: Acc,
    pal: Palette,
    level: Level,
    seed: number,
    shape: {
        y: number
        ry: number
        ring: number
        size: number
        lobes: number
        lump: number
    }
) {
    const rnd = mulberry32(seed * 7919 + 13)
    const canopy = { y: shape.y, ry: shape.ry }
    const detail = level === 'near' ? 2 : level === 'shadow' ? 0 : 1
    // Near and far have the same lumps (the far ones with fewer triangles),
    // so a tree keeps its outline when the detail level changes.
    const full = level === 'near' || level === 'far' || level === 'shadow'
    const core = shape.ring * 1.25
    const blobs: BlobShape[] = [
        { c: [0, shape.y + 0.02, 0], r: [core, shape.ry * 0.8, core] },
    ]
    const n = full
        ? shape.lobes
        : level === 'backdrop'
          ? 1
          : Math.ceil(shape.lobes * 0.34)
    const start = rnd() * 6.28
    for (let i = 0; i < n; i++) {
        const v = lerp(-0.72, 0.86, (i + 0.5) / n) + (rnd() - 0.5) * 0.2
        const a = start + i * 2.4 + (rnd() - 0.5) * 0.7
        const ring = Math.sqrt(Math.max(0, 1 - v * v)) * shape.ring
        const size =
            shape.size *
            lerp(1.12, 0.8, Math.abs(v)) *
            (0.82 + 0.36 * rnd()) *
            (full ? 1 : 1.4)
        blobs.push({
            c: [
                Math.cos(a) * ring,
                shape.y + v * shape.ry * 0.68,
                Math.sin(a) * ring,
            ],
            r: [size, size * shape.ry * (0.95 + 0.3 * rnd()), size],
        })
    }
    blobs.forEach((b, i) => {
        addBlob(
            acc,
            pal,
            b.c,
            b.r,
            // The core is mostly hidden behind the lumps.
            full && i === 0 ? Math.max(0, detail - 1) : detail,
            i === 0 ? seed : seed * 3 + i,
            canopy,
            shape.lump,
            // The folds only matter up close; on few triangles they
            // would be dark blotches.
            level === 'near' ? blobs.filter((o) => o !== b) : []
        )
    })
}

/**
 * A conifer: many thin, drooping branch layers of uneven size with a loose,
 * irregular rim. Not a stack of equal cones. Each layer is a few rings from
 * the trunk to the tips, so it curves down and shades smoothly.
 */
function addConifer(acc: Acc, level: Level, seed: number) {
    const rnd = mulberry32(seed * 104729 + 7)
    // Near and far have the same layers; far has fewer triangles in each.
    const layers = level === 'low' ? 5 : level === 'backdrop' ? 6 : 11
    const seg =
        level === 'near' ? 14 : level === 'far' ? 8 : level === 'low' ? 6 : 7
    const fracs =
        level === 'near'
            ? [0.03, 0.4, 0.74, 1]
            : level === 'shadow'
              ? [0.03, 1]
              : [0.03, 0.58, 1]
    const { top, low } = FOLIAGE.pine
    const y0 = level === 'backdrop' ? 0.1 : 0.17
    const span = 0.95 - y0
    const dy = (span / layers) * 2.3
    // In unit space y is squeezed by about height / radius, so a real
    // normal that leans 45 degrees up has a large y here.
    const ny = 3.6
    const push = (
        a: number,
        r: number,
        y: number,
        fr: number,
        shade: number
    ) => {
        const c = Math.cos(a)
        const s = Math.sin(a)
        acc.pos.push(c * r, y, s * r)
        // Near the trunk the branch faces up; toward the tip it turns out.
        const out = 0.55 + 0.9 * fr
        const upN = ny * (1.15 - 0.45 * fr)
        const l = Math.hypot(out, upN)
        acc.nor.push((c * out) / l, upN / l, (s * out) / l)
        acc.edge.push(0, 0, 0)
        acc.rim.push(Math.max(0, (fr - 0.35) / 0.65))
        // Dark at the trunk, lighter at the tips.
        const k = Math.min(1, (0.1 + 0.85 * fr * fr) * shade)
        tmpC.copy(low).lerp(top, k)
        acc.col.push(tmpC.r, tmpC.g, tmpC.b)
    }
    for (let i = 0; i < layers; i++) {
        const f = i / (layers - 1)
        const yTop = y0 + span * (0.12 + 0.88 * f) + (rnd() - 0.5) * 0.02
        const taper = lerp(1, 0.24, Math.pow(f, 1.2))
        const R = taper * (0.8 + 0.4 * rnd())
        const ph1 = rnd() * 6.28
        const ph2 = rnd() * 6.28
        const ph3 = rnd() * 6.28
        const turn = rnd() * 6.28
        const shade = 0.85 + 0.3 * rnd()
        const rimR: number[] = []
        const rimY: number[] = []
        for (let j = 0; j <= seg; j++) {
            const a = (j / seg) * Math.PI * 2
            const w =
                1 +
                0.18 * Math.sin(a * 3 + ph1) +
                0.13 * Math.sin(a * 5 + ph2) +
                0.08 * Math.sin(a * 7 + ph3)
            rimR.push(R * w)
            rimY.push(dy * (0.82 + 0.22 * Math.sin(a * 2 + ph2)))
        }
        rimR[seg] = rimR[0]
        rimY[seg] = rimY[0]
        const vert = (j: number, q: number) => {
            const fr = fracs[q]
            const a = turn + (j / seg) * Math.PI * 2
            // The wobble grows toward the tips; the droop is a curve.
            const r = (R + (rimR[j] - R) * fr) * fr
            const y = yTop - rimY[j] * Math.pow(fr, 1.5)
            push(a, r, y, fr, shade)
        }
        for (let j = 0; j < seg; j++) {
            for (let q = 0; q < fracs.length - 1; q++) {
                if (q > 0) {
                    vert(j, q)
                    vert(j + 1, q)
                    vert(j, q + 1)
                }
                vert(j, q + 1)
                vert(j + 1, q)
                vert(j + 1, q + 1)
            }
        }
    }
    // The leader at the top.
    for (let j = 0; j < 5; j++) {
        const a0 = (j / 5) * Math.PI * 2
        const a1 = ((j + 1) / 5) * Math.PI * 2
        push(a0, 0.1, 0.9, 0.3, 0.8)
        push(0, 0.001, 0.995, 0.3, 1)
        push(a1, 0.1, 0.9, 0.3, 0.8)
    }
}

function finish(acc: Acc): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3))
    geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(acc.edge, 3))
    geo.setAttribute('aRim', new THREE.Float32BufferAttribute(acc.rim, 1))
    return geo
}

// ---------------------------------------------------------------------
// Palm

/**
 * How far the trunk of a palm bows out to one side, as a part of its
 * height, at the height t (0 to 1). The crown sits at the end of the curve,
 * 0.034 of the height off the point above the foot. The shader has the same
 * curve (PALM_BEND_GLSL).
 */
function palmBend(t: number): number {
    const u = Math.min(t, 0.9)
    return 0.18 * u * (1 - u) + 0.02 * u
}
/** A palm of more than this height bows less, so the crown stays within
 *  half a metre of the point above the foot (see shared/hole.ts). */
const PALM_BEND_HEIGHT = 13
/** Palms bow by different amounts: this part of the bow is fixed, the rest
 *  depends on the turn of the tree. */
const PALM_BEND_FIXED = 0.7

const PALM_BEND_GLSL = /* glsl */ `
float fwPalmBend(float t) {
    float u = min(t, 0.9);
    return 0.18 * u * (1.0 - u) + 0.02 * u;
}`

/**
 * A palm in tree units (y: height 1). The fronds are in canopy units in x
 * and z (radius 1). The trunk is in units of the HEIGHT in x and z too: the
 * shader turns these into canopy units, because the trunk radius of a palm
 * belongs to its height (0.03 H at the foot, 0.02 H at the top) and not to
 * the size of its crown. The trunk is straight here; the shader bows it.
 */
function addPalm(acc: Acc, level: Level, seed: number, lk: Look) {
    const rnd = mulberry32(seed * 7717 + 3)
    const style = lk.style
    const bark = lk.palette.bark
    const { top, low } = lk.palette
    const segs =
        level === 'near' ? 9 : level === 'far' ? 6 : level === 'low' ? 5 : 4
    const rings =
        level === 'near' ? 8 : level === 'far' ? 4 : level === 'low' ? 3 : 2
    const trunkTop = 0.9
    // A royal palm has a smooth green shaft under its crown.
    const shaftFrom = style === 'royal' ? 0.8 : 2
    const ring = (j: number) => {
        const t = j / rings
        const y = t * trunkTop
        let r = lerp(0.03, 0.02, t) * (1 + 0.4 * Math.max(0, 1 - t / 0.07) ** 2)
        if (style === 'royal') {
            // A slight belly in the lower half.
            r *= 1 + 0.16 * Math.sin(Math.PI * clamp((t - 0.05) / 0.6, 0, 1))
        }
        return { y, r, t }
    }
    const barkVert = (a: number, q: { y: number; r: number; t: number }) => {
        const c = Math.cos(a)
        const s = Math.sin(a)
        acc.pos.push(c * q.r, q.y, s * q.r)
        acc.nor.push(c, 0, s)
        acc.edge.push(0, 0, 0)
        acc.rim.push(-3)
        if (q.t >= shaftFrom) {
            acc.col.push(low.r * 1.5, low.g * 1.45, low.b * 1.2)
            return
        }
        // Paler toward the top, darker at the foot.
        const k = 0.8 + 0.25 * q.t
        acc.col.push(bark.r * k, bark.g * k, bark.b * k)
    }
    for (let j = 0; j < rings; j++) {
        const q0 = ring(j)
        const q1 = ring(j + 1)
        for (let i = 0; i < segs; i++) {
            const a0 = (i / segs) * Math.PI * 2
            const a1 = ((i + 1) / segs) * Math.PI * 2
            barkVert(a0, q0)
            barkVert(a0, q1)
            barkVert(a1, q0)
            barkVert(a1, q0)
            barkVert(a0, q1)
            barkVert(a1, q1)
        }
    }
    if (level === 'near' && style === 'coconut') {
        // A few coconuts under the crown.
        const nut = new THREE.IcosahedronGeometry(1, 0)
        const p = nut.attributes.position
        for (let k = 0; k < 4; k++) {
            const a = rnd() * 6.28
            const cx = Math.cos(a) * 0.026
            const cz = Math.sin(a) * 0.026
            const cy = 0.872 + 0.012 * rnd()
            for (let i = 0; i < p.count; i++) {
                acc.pos.push(
                    cx + p.getX(i) * 0.014,
                    cy + p.getY(i) * 0.014,
                    cz + p.getZ(i) * 0.014
                )
                acc.nor.push(p.getX(i), p.getY(i), p.getZ(i))
                acc.edge.push(0, 0, 0)
                acc.rim.push(-3)
                acc.col.push(0.3, 0.26, 0.14)
            }
        }
        nut.dispose()
    }
    // In tree units a real normal that points up has a large y.
    const ny = 3.4
    const start = rnd() * 6.28

    if (style === 'fan') {
        // Fan leaves: a round, pleated blade on a stalk. The young ones
        // stand up, the old ones hang. The shader cuts the fingers at the
        // rim (the place around the fan is in edge.x, the place from the
        // hub to the rim in edge.y).
        const count =
            level === 'near'
                ? 13
                : level === 'far'
                  ? 10
                  : level === 'low'
                    ? 7
                    : 6
        const arc = level === 'near' ? 10 : level === 'far' ? 6 : 4
        const mid = level === 'near' || level === 'far'
        // Height units for each canopy unit, for a usual fan palm.
        const q = 0.4
        for (let f = 0; f < count; f++) {
            const e = (f + 0.5) / count
            const az = start + f * 2.39996 + (rnd() - 0.5) * 0.4
            const ca = Math.cos(az)
            const sa = Math.sin(az)
            const el = lerp(1.1, -0.55, e) + (rnd() - 0.5) * 0.2
            const stalk = lerp(0.34, 0.5, smooth01(e * 1.5))
            const fan = 0.6 * (0.85 + 0.25 * rnd())
            const tone = 0.86 + 0.24 * rnd()
            const age = smooth01((e - 0.65) / 0.35)
            const ce = Math.cos(el)
            const se = Math.sin(el)
            const hx = ca * ce * stalk
            const hy = 0.9 + se * stalk * q
            const hz = sa * ce * stalk
            const colour = (k: number) => {
                tmpC.copy(low).lerp(top, k)
                acc.col.push(
                    tmpC.r * tone * (1 + 0.25 * age),
                    tmpC.g * tone * (1 + 0.03 * age),
                    tmpC.b * tone * (1 - 0.35 * age)
                )
            }
            const normal = (ox: number, oz: number) => {
                const l = Math.hypot(ox, ny * Math.max(0.25, ce), oz)
                acc.nor.push(ox / l, (ny * Math.max(0.25, ce)) / l, oz / l)
            }
            // The stalk: a thin strip from the crown to the hub.
            const sw = 0.018
            const stalkVert = (t: number, side: number) => {
                acc.pos.push(
                    hx * t - sa * sw * side,
                    0.9 + (hy - 0.9) * t,
                    hz * t + ca * sw * side
                )
                normal(ca * 0.2, sa * 0.2)
                acc.edge.push(0, 0, 1)
                acc.rim.push(0)
                colour(0.35)
            }
            stalkVert(0, -1)
            stalkVert(1, -1)
            stalkVert(0, 1)
            stalkVert(0, 1)
            stalkVert(1, -1)
            stalkVert(1, 1)
            // The blade: an arc around the hub in the plane of the stalk.
            const rim = (i: number, rad: number) => {
                const u = i / arc
                const phi = (u - 0.5) * 3.7
                const along = Math.cos(phi) * fan * rad
                const across = Math.sin(phi) * fan * rad
                // The sides of the fan fold up a little, the tips droop.
                const fold =
                    (1 - Math.cos(phi)) * 0.05 * rad - rad * rad * 0.035
                acc.pos.push(
                    hx + ca * ce * along - sa * across,
                    hy + (se * along * q + fold),
                    hz + sa * ce * along + ca * across
                )
                normal(
                    ca * (0.3 * rad - 0.15) - sa * Math.sin(phi) * 0.3,
                    sa * (0.3 * rad - 0.15) + ca * Math.sin(phi) * 0.3
                )
                acc.edge.push(u * 0.45, rad, 1)
                acc.rim.push(0)
                colour(0.25 + 0.75 * Math.pow(rad, 0.7))
            }
            const radii = mid ? [0, 0.55, 1] : [0, 1]
            for (let i = 0; i < arc; i++) {
                for (let r = 0; r < radii.length - 1; r++) {
                    const r0 = radii[r]
                    const r1 = radii[r + 1]
                    if (r0 > 0) {
                        rim(i, r0)
                        rim(i, r1)
                        rim(i + 1, r0)
                    }
                    rim(i + 1, r0)
                    rim(i, r1)
                    rim(i + 1, r1)
                }
            }
        }
        return
    }

    // The fronds: the young ones stand up in the middle, the old ones
    // hang down around them.
    const royal = style === 'royal'
    const full = royal ? 17 : 14
    const count =
        level === 'near' ? full : level === 'far' ? 10 : level === 'low' ? 7 : 6
    const steps =
        level === 'near' ? 7 : level === 'far' ? 4 : level === 'low' ? 3 : 2
    const split = level === 'near' || level === 'far'
    for (let f = 0; f < count; f++) {
        const e = (f + 0.5) / count
        const az = start + f * 2.39996 + (rnd() - 0.5) * 0.5
        const ca = Math.cos(az)
        const sa = Math.sin(az)
        const reach =
            lerp(royal ? 0.72 : 0.6, 1, smooth01(e * 1.7)) * (0.9 + 0.1 * rnd())
        const rise =
            lerp(royal ? 0.22 : 0.27, royal ? 0.07 : 0.05, e) *
            (0.9 + 0.2 * rnd())
        const fall = rise + lerp(royal ? -0.04 : -0.075, royal ? 0.13 : 0.1, e)
        const tone = 0.88 + 0.22 * rnd()
        const wide = royal ? 0.25 : 0.3
        // Old fronds are a little yellow.
        const age = smooth01((e - 0.6) / 0.4)
        const at = (j: number, side: number) => {
            const s = j / steps
            const r = reach * Math.pow(Math.sin((s * Math.PI) / 2), 0.9)
            const w = wide * Math.pow(s, 0.35) * Math.pow(1 - s, 0.6) + 0.012
            const y = 0.9 + rise * s - fall * s * s - Math.abs(side) * w * 0.07
            acc.pos.push(ca * r - sa * w * side, y, sa * r + ca * w * side)
            const out = 0.5 * s - 0.15
            const nx = ca * out - sa * 0.35 * side
            const nz = sa * out + ca * 0.35 * side
            const l = Math.hypot(nx, ny, nz)
            acc.nor.push(nx / l, ny / l, nz / l)
            acc.edge.push(s, side, 1)
            acc.rim.push(0)
            const k = 0.2 + 0.8 * Math.pow(s, 0.7)
            tmpC.copy(low).lerp(top, k)
            acc.col.push(
                tmpC.r * tone * (1 + 0.22 * age),
                tmpC.g * tone * (1 + 0.04 * age),
                tmpC.b * tone * (1 - 0.3 * age)
            )
        }
        const sides = split ? [-1, 0, 1] : [-1, 1]
        for (let j = 0; j < steps; j++) {
            for (let k = 0; k < sides.length - 1; k++) {
                const a = sides[k]
                const b = sides[k + 1]
                at(j, a)
                at(j + 1, a)
                at(j, b)
                at(j, b)
                at(j + 1, a)
                at(j + 1, b)
            }
        }
    }
}

function smooth01(t: number): number {
    const c = clamp(t, 0, 1)
    return c * c * (3 - 2 * c)
}

/** 'shadow' is the far level again with very few triangles: it is only
 *  drawn into the shadow map. */
type Level = 'near' | 'far' | 'shadow' | 'low' | 'backdrop'
const VARIANTS = 2

function buildGeometry(lk: Look, level: Level): THREE.BufferGeometry {
    const acc: Acc = { pos: [], nor: [], col: [], edge: [], rim: [] }
    const seg = level === 'near' ? 14 : level === 'far' ? 7 : 6
    // Rings along the trunk, for the curve of its foot up close.
    const rings = level === 'near' ? 4 : 1
    const { kind, style, variant, palette } = lk
    const seed = variant + 1
    const trunk = level !== 'backdrop'
    if (kind === 'palm') {
        addPalm(acc, level === 'backdrop' ? 'low' : level, seed, lk)
    } else if (kind === 'pine') {
        if (trunk) {
            addTrunk(acc, kind, 0.9, 0.075, 0.012, seg, rings)
        }
        addConifer(acc, level, seed)
    } else if (style === 'spreading') {
        // A wide, flat crown on a short, thick trunk.
        if (trunk) {
            addTrunk(acc, kind, 0.5, 0.06, 0.042, seg, rings, palette.bark)
        }
        addCanopy(acc, palette, level, seed + 40, {
            y: 0.69,
            ry: 0.3,
            ring: 0.6,
            size: 0.38,
            lobes: 12,
            lump: 0.18,
        })
    } else if (style === 'pink' || style === 'flame') {
        // A flowering tree: an open, layered crown full of blossoms.
        if (trunk) {
            addTrunk(acc, kind, 0.46, 0.055, 0.036, seg, rings, palette.bark)
        }
        addCanopy(acc, palette, level, seed + (style === 'pink' ? 60 : 80), {
            y: style === 'pink' ? 0.64 : 0.67,
            ry: style === 'pink' ? 0.34 : 0.29,
            ring: style === 'pink' ? 0.5 : 0.58,
            size: 0.36,
            lobes: 10,
            lump: 0.2,
        })
    } else if (kind === 'broadleaf') {
        if (trunk) {
            addTrunk(acc, kind, 0.42, 0.065, 0.04, seg, rings)
        }
        addCanopy(acc, palette, level, seed, {
            y: 0.62,
            ry: 0.38,
            ring: 0.5,
            size: 0.4,
            lobes: variant === 0 ? 9 : 10,
            lump: 0.16,
        })
    } else {
        // Birch: a slim white trunk and a lighter, upright, open canopy.
        if (trunk) {
            addTrunk(acc, kind, 0.6, 0.05, 0.022, seg, rings)
        }
        addCanopy(acc, palette, level, seed + 20, {
            y: 0.66,
            ry: 0.36,
            ring: 0.44,
            size: 0.34,
            lobes: 8,
            lump: 0.2,
        })
    }
    return finish(acc)
}

// ---------------------------------------------------------------------
// The far level: one simple, indexed form for each tree

interface FarForm {
    pos: number[]
    nor: number[]
    col: number[]
    /** 1 for a vertex of the trunk. */
    bark: number[]
    idx: number[]
}

const ICO_T = (1 + Math.sqrt(5)) / 2
const ICO_VERTS = [
    [-1, ICO_T, 0],
    [1, ICO_T, 0],
    [-1, -ICO_T, 0],
    [1, -ICO_T, 0],
    [0, -1, ICO_T],
    [0, 1, ICO_T],
    [0, -1, -ICO_T],
    [0, 1, -ICO_T],
    [ICO_T, 0, -1],
    [ICO_T, 0, 1],
    [-ICO_T, 0, -1],
    [-ICO_T, 0, 1],
].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2])
    return [v[0] / l, v[1] / l, v[2] / l]
})
const ICO_FACES = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10,
    2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5,
    2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
]

/** A unit sphere of 20 faces, or of 80 (with shared vertices). */
function sphereMesh(fine: boolean): { verts: number[][]; faces: number[] } {
    if (!fine) {
        return { verts: ICO_VERTS, faces: ICO_FACES }
    }
    const verts = ICO_VERTS.map((v) => [...v])
    const faces: number[] = []
    const cache = new Map<number, number>()
    const mid = (a: number, b: number) => {
        const key = a < b ? a * 1000 + b : b * 1000 + a
        let i = cache.get(key)
        if (i === undefined) {
            const va = verts[a]
            const vb = verts[b]
            const m = [va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]
            const l = Math.hypot(m[0], m[1], m[2])
            i = verts.length
            verts.push([m[0] / l, m[1] / l, m[2] / l])
            cache.set(key, i)
        }
        return i
    }
    for (let f = 0; f < ICO_FACES.length; f += 3) {
        const a = ICO_FACES[f]
        const b = ICO_FACES[f + 1]
        const c = ICO_FACES[f + 2]
        const ab = mid(a, b)
        const bc = mid(b, c)
        const ca = mid(c, a)
        faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca)
    }
    return { verts, faces }
}

function buildFarForm(lk: Look, fine: boolean): FarForm {
    const out: FarForm = { pos: [], nor: [], col: [], bark: [], idx: [] }
    const { kind, style, variant } = lk
    const { top, low, bark, bloom } = lk.palette
    const trunk = (
        height: number,
        r0: number,
        r1: number,
        rings: number,
        tone: number
    ) => {
        const base = out.pos.length / 3
        for (let j = 0; j <= rings; j++) {
            const t = j / rings
            for (let i = 0; i < 3; i++) {
                const a = (i / 3) * Math.PI * 2 + variant
                const r = lerp(r0, r1, t)
                out.pos.push(Math.cos(a) * r, t * height, Math.sin(a) * r)
                out.nor.push(Math.cos(a), 0, Math.sin(a))
                out.col.push(bark.r * tone, bark.g * tone, bark.b * tone)
                out.bark.push(1)
            }
        }
        for (let j = 0; j < rings; j++) {
            for (let i = 0; i < 3; i++) {
                const a = base + j * 3 + i
                const b = base + j * 3 + ((i + 1) % 3)
                out.idx.push(a, a + 3, b, b, a + 3, b + 3)
            }
        }
    }
    if (kind === 'palm') {
        trunk(0.9, 0.03, 0.02, fine ? 4 : 2, 0.92)
        const count = fine ? 8 : 5
        const rnd = mulberry32(variant * 31 + 5)
        const start = rnd() * 6.28
        if (style === 'fan') {
            // Each fan leaf is one flat kite.
            for (let f = 0; f < count; f++) {
                const e = (f + 0.5) / count
                const az = start + f * 2.39996
                const ca = Math.cos(az)
                const sa = Math.sin(az)
                const el = lerp(1.0, -0.5, e)
                const ce = Math.cos(el)
                const se = Math.sin(el) * 0.4
                const base = out.pos.length / 3
                const pts = [
                    [0.1, 0],
                    [0.62, -0.36],
                    [1.0, 0],
                    [0.62, 0.36],
                ]
                for (const [u, w] of pts) {
                    out.pos.push(
                        ca * ce * u - sa * w,
                        0.9 + se * u,
                        sa * ce * u + ca * w
                    )
                    const l = Math.hypot(0.3, 3.4)
                    out.nor.push((ca * 0.3) / l, 3.4 / l, (sa * 0.3) / l)
                    tmpC.copy(low).lerp(top, 0.3 + 0.6 * u)
                    out.col.push(tmpC.r, tmpC.g, tmpC.b)
                    out.bark.push(0)
                }
                out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
            }
            return out
        }
        for (let f = 0; f < count; f++) {
            const e = (f + 0.5) / count
            const az = start + f * 2.39996
            const ca = Math.cos(az)
            const sa = Math.sin(az)
            const reach = lerp(0.62, 1, smooth01(e * 1.7))
            const rise = lerp(0.26, 0.05, e)
            const fall = rise + lerp(-0.075, 0.1, e)
            const steps = fine ? 2 : 1
            const base = out.pos.length / 3
            for (let j = 0; j <= steps; j++) {
                const s = j / steps
                const r = reach * Math.pow(Math.sin((s * Math.PI) / 2), 0.9)
                // A solid blade, a little narrower than the real frond.
                const w =
                    steps === 1
                        ? j === 0
                            ? 0.17
                            : 0.11
                        : j === 0
                          ? 0.05
                          : j === steps
                            ? 0.03
                            : 0.13
                const y = 0.9 + rise * s - fall * s * s
                for (const side of [-1, 1]) {
                    out.pos.push(
                        ca * r - sa * w * side,
                        y,
                        sa * r + ca * w * side
                    )
                    const o = 0.5 * s - 0.15
                    const l = Math.hypot(o, 3.4)
                    out.nor.push((ca * o) / l, 3.4 / l, (sa * o) / l)
                    tmpC.copy(low).lerp(top, 0.3 + 0.6 * s)
                    out.col.push(tmpC.r, tmpC.g, tmpC.b)
                    out.bark.push(0)
                }
            }
            for (let j = 0; j < steps; j++) {
                const a = base + j * 2
                out.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
            }
        }
        return out
    }
    if (kind === 'pine') {
        trunk(0.3, 0.075, 0.05, 1, 0.9)
        const sides = fine ? 8 : 6
        const levels = [
            { y: 0.14, r: 0.92 },
            { y: 0.5, r: 0.56 },
            { y: 1, r: 0.03 },
        ]
        const base = out.pos.length / 3
        levels.forEach((lv, j) => {
            for (let i = 0; i < sides; i++) {
                const a = (i / sides) * Math.PI * 2 + j * 0.4
                const r = lv.r * (1 + 0.12 * Math.sin(i * 2.1 + variant))
                out.pos.push(Math.cos(a) * r, lv.y, Math.sin(a) * r)
                const l = Math.hypot(1, 3.2)
                out.nor.push(Math.cos(a) / l, 3.2 / l, Math.sin(a) / l)
                tmpC.copy(low).lerp(top, 0.25 + 0.5 * (j / 2))
                out.col.push(tmpC.r, tmpC.g, tmpC.b)
                out.bark.push(0)
            }
        })
        for (let j = 0; j < 2; j++) {
            for (let i = 0; i < sides; i++) {
                const a = base + j * sides + i
                const b = base + j * sides + ((i + 1) % sides)
                out.idx.push(a, a + sides, b, b, a + sides, b + sides)
            }
        }
        return out
    }
    const birch = kind === 'birch'
    const wide = style === 'spreading'
    const flame = style === 'flame'
    trunk(birch ? 0.45 : wide ? 0.5 : 0.32, birch ? 0.05 : 0.065, 0.04, 1, 0.95)
    const cy = birch ? 0.66 : wide ? 0.69 : flame ? 0.67 : 0.62
    const ry = birch ? 0.37 : wide ? 0.32 : flame ? 0.31 : 0.4
    const rr = birch ? 0.8 : wide ? 1.0 : 0.93
    const s = (variant + 1) * 1.7
    const mesh = sphereMesh(fine)
    const base = out.pos.length / 3
    for (const v of mesh.verts) {
        const d =
            1 +
            0.1 *
                (Math.sin(3.1 * v[0] + s) +
                    Math.sin(3.4 * v[1] + 1.7 * s) +
                    Math.sin(2.9 * v[2] + 2.3 * s))
        const px = v[0] * rr * d
        const py = cy + v[1] * ry * d
        const pz = v[2] * rr * d
        out.pos.push(px, py, pz)
        let nx = px
        let nyy = (py - cy) / (ry * ry)
        let nz = pz
        const l = Math.hypot(nx, nyy, nz) || 1
        nx /= l
        nyy /= l
        nz /= l
        out.nor.push(nx, nyy, nz)
        const t = clamp((py - (cy - ry)) / (2 * ry), 0, 1)
        const k = Math.min(1, t * 0.6 + Math.min(1, px * px + pz * pz) * 0.45)
        tmpC.copy(low).lerp(top, k * k * (3 - 2 * k))
        if (bloom) {
            // The top and the outside are in bloom.
            tmpC.lerp(
                bloom,
                clamp((k - 0.4) * 2.2, 0, 1) *
                    (lk.palette.bloomPart ?? 0.5) *
                    1.2
            )
        }
        // The middle level is mottled and a little open; match its tone.
        out.col.push(tmpC.r * 0.94, tmpC.g * 0.94, tmpC.b * 0.94)
        out.bark.push(0)
    }
    for (const i of mesh.faces) {
        out.idx.push(base + i)
    }
    return out
}

// ---------------------------------------------------------------------
// Materials

export interface TreeLodUniforms {
    /** Distances: the near level blends into the middle level from x to y,
     *  the middle level into the far level from z to w. */
    uLod: { value: THREE.Vector4 }
}

type LodRole = 'none' | 'near' | 'mid'

interface MaterialOptions {
    role: LodRole
    /** The canvas is multisampled, so leafy edges can use alpha to
     *  coverage (soft, stable edges) instead of a hard cut-out. */
    coverage: boolean
    /** Fewer texture reads, for the low tier. */
    simple: boolean
    palm: boolean
    /** There is no near level under this middle level. */
    noNear: boolean
    /** How much the trunk of a palm bows, 0 to 1. */
    bend?: number
}

const DITHER_GLSL = /* glsl */ `fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))`

function createMaterial(
    time: { value: number },
    noise: THREE.Texture,
    lod: TreeLodUniforms,
    opts: MaterialOptions
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaToCoverage: opts.coverage,
    })
    mat.defines = {
        FW_LOD: opts.role === 'near' ? 1 : opts.role === 'mid' ? 2 : 0,
    }
    if (opts.coverage) {
        mat.defines.FW_COVERAGE = ''
    }
    if (opts.simple) {
        mat.defines.FW_SIMPLE = ''
    }
    if (opts.palm) {
        mat.defines.FW_PALM = ''
    }
    if (opts.noNear) {
        mat.defines.FW_NO_NEAR = ''
    }
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time
        shader.uniforms.uNoise = { value: noise }
        shader.uniforms.uLod = lod.uLod
        shader.uniforms.uBend = { value: opts.bend ?? 1 }
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform sampler2D uNoise;
                varying vec3 vTreePos;
                varying vec3 vEdgeN;
                varying float vRim;
                varying vec2 vLod;
                #ifdef FW_PALM
                varying vec2 vFrond;
                #endif`
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
                {
                    #if FW_LOD != 0
                    // Two detail levels of a tree blend with a fixed
                    // screen pattern: each pixel shows one of them.
                    float fwDither = ${DITHER_GLSL};
                    #if FW_LOD == 1
                    if (fwDither < vLod.x) discard;
                    #else
                    if (fwDither >= vLod.x || fwDither < vLod.y) discard;
                    #endif
                    #endif
                    float isLeaf = step(1e-9, dot(vEdgeN, vEdgeN));
                    // Only the outside of a leafy lump is drawn. Through the
                    // ragged edge you then see the lumps behind, not the
                    // dark inside of this one.
                    if (isLeaf > 0.5 && !gl_FrontFacing) discard;
                    float a = texture2D(uNoise, vTreePos.xz * 0.31 + vTreePos.y * 0.17).g;
                    float b = texture2D(uNoise, vTreePos.xy * 0.09 + vTreePos.z * 0.06).r;
                    #ifdef FW_PALM
                    // A frond: leaflets on both sides of the rib, longer
                    // gaps between them toward the edge. From far away it
                    // is one narrower blade, so nothing shimmers.
                    float fwKeep = 1.0;
                    if (vRim > -0.5) {
                        float fv = abs(vFrond.y);
                        float ph = vFrond.x * 30.0 + fv * 2.5;
                        float comb = abs(fract(ph) - 0.5) * 2.0;
                        float keepFine = 1.0 - fv - comb * smoothstep(0.1, 0.5, fv) * 0.95;
                        float keepFar = 0.68 - fv;
                        fwKeep = mix(keepFine, keepFar, smoothstep(0.35, 1.1, fwidth(ph)));
                    }
                    #else
                    #ifdef FW_SIMPLE
                    float fine = a;
                    float tuft = texture2D(uNoise, vTreePos.xy * 0.19 + vTreePos.z * 0.11).a;
                    #else
                    float fine = texture2D(uNoise, vTreePos.xz * 0.23 + vTreePos.y * 0.37).a;
                    // Two planes, so leaf clumps are round and not streaks.
                    float tuft = 0.5 * (texture2D(uNoise, vTreePos.xy * 0.19).a + texture2D(uNoise, vTreePos.zy * 0.19 + 0.43).a);
                    #endif
                    // A soft, leafy outline: foliage dissolves in clumps
                    // where a lump turns away from the eye, and toward the
                    // tips of conifer branches. The very rim always goes,
                    // so no thin dark sliver of a lump is left against the
                    // sky.
                    float facing = abs(dot(normalize(vEdgeN + 1e-5), normalize(vViewPosition)));
                    float leafCut = mix(0.6, 0.94, tuft);
                    float tipCut = mix(0.5, 1.1, fine * 0.45 + tuft * 0.55);
                    float fwKeep = min(leafCut - isLeaf * (1.0 - facing), tipCut - vRim);
                    #endif
                    #ifdef FW_COVERAGE
                    float fwCov = clamp(fwKeep / max(fwidth(fwKeep), 1e-4) + 0.5, 0.0, 1.0);
                    if (fwCov < 0.03) discard;
                    diffuseColor.a = fwCov;
                    #else
                    if (fwKeep < 0.0) discard;
                    #endif
                    if (vRim < -0.5) {
                        #ifdef FW_PALM
                        // Palm bark: rings where old fronds fell off.
                        float ringPh = vTreePos.y * 15.0;
                        float rings = sin(ringPh) * (1.0 - smoothstep(0.4, 1.6, fwidth(ringPh)));
                        diffuseColor.rgb *= (0.92 + 0.12 * rings) * (0.9 + 0.2 * a);
                        #else
                        // Bark: soft streaks along the trunk; a birch has
                        // short dark marks across it.
                        float streak = texture2D(uNoise, vec2((vTreePos.x + vTreePos.z) * 1.7, vTreePos.y * 0.11)).r;
                        float marks = texture2D(uNoise, vec2((vTreePos.x - vTreePos.z) * 0.9, vTreePos.y * 2.3)).a;
                        float birch = step(vRim, -1.5);
                        diffuseColor.rgb *= mix(0.82 + 0.36 * streak, 1.0 - 0.62 * smoothstep(0.6, 0.72, marks), birch);
                        #endif
                    } else {
                        // Soft mottling, and a slow drift between a warmer
                        // and a cooler green inside one tree.
                        diffuseColor.rgb *= 0.84 + 0.3 * mix(b, a, 0.55);
                        diffuseColor.rgb *= mix(vec3(1.07, 1.03, 0.84), vec3(0.93, 1.0, 1.0), b);
                        #ifdef FW_PALM
                        // The pale rib of a frond.
                        diffuseColor.rgb *= 1.0 + 0.22 * (1.0 - smoothstep(0.03, 0.12, abs(vFrond.y)));
                        #endif
                    }
                }`
            )
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform float uTime;
                uniform vec4 uLod;
                uniform float uBend;
                attribute vec3 aEdge;
                attribute float aRim;
                varying vec3 vTreePos;
                varying vec3 vEdgeN;
                varying float vRim;
                varying vec2 vLod;
                #ifdef FW_PALM
                varying vec2 vFrond;
                ${PALM_BEND_GLSL}
                #endif`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `#include <begin_vertex>
                vRim = aRim;
                vLod = vec2(0.0);
                vec3 fwEdge = aEdge;
                #ifdef FW_PALM
                vFrond = aEdge.xy;
                fwEdge = vec3(0.0);
                #endif
                #ifdef USE_INSTANCING
                {
                    mat3 fwIm = mat3(instanceMatrix);
                    vec3 fwScale2 = vec3(dot(fwIm[0], fwIm[0]), dot(fwIm[1], fwIm[1]), dot(fwIm[2], fwIm[2]));
                    #ifdef FW_PALM
                    {
                        // The trunk is in units of the height: bring it to
                        // canopy units, then bow the trunk. The crown rides
                        // on the end of the curve.
                        float fwSx = sqrt(fwScale2.x);
                        float fwSy = sqrt(fwScale2.y);
                        float fwRatio = fwSy / fwSx;
                        if (aRim < -0.5) transformed.xz *= fwRatio;
                        float fwAmt = uBend * (${PALM_BEND_FIXED.toFixed(2)} + ${(1 - PALM_BEND_FIXED).toFixed(2)} * fwIm[0].x / fwSx) * min(1.0, ${PALM_BEND_HEIGHT.toFixed(1)} / fwSy);
                        transformed.x += fwPalmBend(aRim < -0.5 ? transformed.y : 0.9) * fwAmt * fwRatio;
                    }
                    #endif
                    // The leaf and bark patterns are fixed to the tree (its
                    // place before the sway), so they do not swim.
                    vTreePos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
                    // The sea breeze: gusts cross the island as slow waves,
                    // and each tree sways in them in its own time. The
                    // upper canopy moves most.
                    float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
                    float gust = 0.65 + 0.35 * sin(dot(instanceMatrix[3].xz, vec2(0.021, 0.013)) - uTime * 0.6);
                    float sw = (sin(uTime * 1.1 + ph) + 0.5 * sin(uTime * 2.3 + ph * 1.7)) * gust;
                    float k = transformed.y * transformed.y * 0.016;
                    #ifdef FW_PALM
                    if (aRim > -0.5) {
                        // A frond bobs at its tip and swings a little.
                        float tip = aEdge.x * aEdge.x * aEdge.z;
                        float fl = sin(uTime * 1.9 + ph * 2.3 + position.x * 5.0 + position.z * 4.0) * gust;
                        transformed.y += fl * tip * 0.012;
                        transformed.x += fl * tip * 0.03 * position.z;
                        transformed.z -= fl * tip * 0.03 * position.x;
                    }
                    #else
                    // The leafy lumps stir, each a little differently.
                    float fl = sin(uTime * 1.7 + ph * 1.9 + position.x * 4.0 + position.y * 9.0 + position.z * 3.0) * gust;
                    transformed.xz += fl * 0.007 * step(1e-9, dot(aEdge, aEdge));
                    #endif
                    transformed.x += sw * k;
                    transformed.z += sw * k * 0.6;
                    fwEdge /= fwScale2;
                    fwEdge = fwIm * fwEdge;
                    #if FW_LOD != 0
                    vec3 fwRoot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
                    float fwDist = distance(fwRoot, cameraPosition);
                    #ifdef FW_NO_NEAR
                    vLod.x = 1.0;
                    #else
                    vLod.x = smoothstep(uLod.x, uLod.y, fwDist);
                    #endif
                    vLod.y = smoothstep(uLod.z, uLod.w, fwDist);
                    #endif
                }
                #endif
                vEdgeN = normalMatrix * fwEdge;`
            )
            .replace(
                '#include <project_vertex>',
                /* glsl */ `#include <project_vertex>
                // A tree that is fully another level costs no pixels.
                #if FW_LOD == 1
                if (vLod.x >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                #elif FW_LOD == 2
                if (vLod.x <= 0.0 || vLod.y >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                #endif`
            )
    }
    mat.customProgramCacheKey = () =>
        `fw-tree-${opts.role}-${opts.coverage ? 1 : 0}-${opts.simple ? 1 : 0}-${opts.palm ? 1 : 0}-${opts.noNear ? 1 : 0}`
    return mat
}

/** The material of the far level (merged meshes, see createTrees). */
function createFarMaterial(lod: TreeLodUniforms): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLod = lod.uLod
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform vec4 uLod;
                attribute vec3 aRoot;
                varying float vLodFar;`
            )
            .replace(
                '#include <project_vertex>',
                /* glsl */ `#include <project_vertex>
                vLodFar = smoothstep(uLod.z, uLod.w, distance(aRoot, cameraPosition));
                if (vLodFar <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`
            )
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying float vLodFar;'
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
                if (${DITHER_GLSL} >= vLodFar) discard;`
            )
    }
    mat.customProgramCacheKey = () => 'fw-tree-far'
    return mat
}

const m4 = new THREE.Matrix4()
const quat = new THREE.Quaternion()
const scl = new THREE.Vector3()
const posv = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const lean = new THREE.Vector3()
const quat2 = new THREE.Quaternion()

function variantOf(t: { x: number; z: number }): number {
    return Math.floor(
        hash2(Math.round(t.x * 13), Math.round(t.z * 13), 37) * VARIANTS
    )
}
const tint = new THREE.Color()

/** A tree-like thing for writeInstance: only the place and the size. */
export type FoliageSpot = Pick<Tree, 'x' | 'y' | 'z' | 'height' | 'radius'>

/** A shrub for createTrees. */
export interface ShrubSpot extends FoliageSpot {
    variant: number
}

/** The matrix (in m4) and the colour (in tint) of one tree. */
function instanceOf(
    t: FoliageSpot,
    shade: number,
    /** A palm stands upright: its trunk has its own curve. */
    upright: boolean
) {
    const ix = Math.round(t.x * 13)
    const iz = Math.round(t.z * 13)
    // A random turn and a slight lean.
    quat.setFromAxisAngle(up, hash2(ix, iz, 31) * Math.PI * 2)
    if (!upright) {
        lean.set(
            hash2(ix, iz, 34) - 0.5,
            0,
            hash2(ix, iz, 35) - 0.5
        ).normalize()
        quat.premultiply(
            quat2.setFromAxisAngle(lean, (hash2(ix, iz, 36) - 0.5) * 0.12)
        )
    }
    posv.set(t.x, t.y - 0.1, t.z)
    scl.set(t.radius, t.height, t.radius)
    m4.compose(posv, quat, scl)
    const a = hash2(ix, iz, 32)
    const b = hash2(ix, iz, 33)
    // Each tree has its own green: a little warmer or cooler, lighter
    // or darker.
    const c = hash2(ix, iz, 38)
    const light = (0.88 + 0.22 * c) * shade
    tint.setRGB(
        light * (0.9 + 0.22 * a),
        light * (0.95 + 0.1 * b),
        light * (0.78 + 0.32 * (1 - a))
    )
}

export function writeInstance(
    mesh: THREE.InstancedMesh,
    i: number,
    t: FoliageSpot,
    /** Darker (below 1) or lighter foliage. */
    shade = 1,
    upright = false
) {
    instanceOf(t, shade, upright)
    mesh.setMatrixAt(i, m4)
    mesh.setColorAt(i, tint)
}

/**
 * A low, round shrub in the units of a tree (radius 1, height 1), for the
 * decoration. It uses the tree material (see createFoliageMaterial).
 */
export function buildShrubGeometry(
    variant: number,
    fine: boolean,
    /** One lump only, for the shadow map. */
    shadow = false
): THREE.BufferGeometry {
    const acc: Acc = { pos: [], nor: [], col: [], edge: [], rim: [] }
    const rnd = mulberry32(variant * 613 + 29)
    const canopy = { y: 0.4, ry: 0.62 }
    const blobs: BlobShape[] = [{ c: [0, 0.3, 0], r: [0.7, 0.46, 0.7] }]
    // Many small lumps, so it reads as a bush and not as a few balls.
    const n = shadow ? 0 : fine ? 8 + variant : 4
    const start = rnd() * 6.28
    for (let i = 0; i < n; i++) {
        const a = start + i * 2.4 + (rnd() - 0.5) * 0.6
        const v = (i + 0.5) / n
        const ring = Math.sqrt(1 - v * v * 0.8) * (0.5 + 0.16 * rnd())
        const size = (0.27 + 0.14 * rnd()) * (fine ? 1 : 1.3)
        blobs.push({
            c: [Math.cos(a) * ring, 0.16 + 0.62 * v, Math.sin(a) * ring],
            r: [size, size * (0.9 + 0.3 * rnd()), size],
        })
    }
    blobs.forEach((b, i) => {
        addBlob(
            acc,
            // One kind is a darker evergreen.
            variant === 0 ? PALETTES.pine : PALETTES.mango,
            shadow ? [0, 0.42, 0] : b.c,
            shadow ? [0.9, 0.5, 0.9] : b.r,
            shadow ? 0 : 1,
            variant * 5 + i + 40,
            canopy,
            0.3,
            fine && !shadow ? blobs.filter((o) => o !== b) : []
        )
    })
    return finish(acc)
}

const NO_LOD: TreeLodUniforms = {
    uLod: { value: new THREE.Vector4(0, 1, 1e6, 1e6 + 1) },
}

/** The tree material, for other foliage (no detail levels). */
export function createFoliageMaterial(
    time: { value: number },
    noise: THREE.Texture,
    coverage: boolean,
    simple: boolean
): THREE.MeshLambertMaterial {
    return createMaterial(time, noise, NO_LOD, {
        role: 'none',
        coverage,
        simple,
        palm: false,
        noNear: false,
    })
}

/** Extra trees outside the bounds, so the hole sits in a forest. */
export function createBackdropTrees(
    hole: HoleData,
    ground: HeightSampler,
    quality: Quality
): Tree[] {
    const out: Tree[] = []
    const b = hole.bounds
    const band = quality === 'high' ? 120 : 90
    const spacing = quality === 'high' ? 11 : 13
    for (let z = b.minZ - band; z < b.maxZ + band; z += spacing) {
        for (let x = b.minX - band; x < b.maxX + band; x += spacing) {
            const ix = Math.round(x * 2)
            const iz = Math.round(z * 2)
            const px = x + (hash2(ix, iz, 41) - 0.5) * spacing * 0.9
            const pz = z + (hash2(ix, iz, 42) - 0.5) * spacing * 0.9
            const ox = Math.max(b.minX - px, 0, px - b.maxX)
            const oz = Math.max(b.minZ - pz, 0, pz - b.maxZ)
            const d = Math.hypot(ox, oz)
            if (d < 1.5 || d > band) {
                continue
            }
            // The forest thins out toward the end of the band, with an
            // uneven edge, so it does not stop on a line.
            const far = d / band + (fbm(px / 45, pz / 45, 2, 21) - 0.5) * 0.5
            if (
                hash2(ix, iz, 43) >
                lerp(0.95, 0.05, Math.pow(clamp(far, 0, 1), 1.6))
            ) {
                continue
            }
            const k = fbm(px / 80, pz / 80, 2, 9)
            const m = hash2(ix, iz, 44)
            let kind: TreeKind = 'broadleaf'
            if (k < 0.42) {
                kind = m < 0.8 ? 'pine' : 'broadleaf'
            } else if (k > 0.62 && m < 0.35) {
                kind = 'birch'
            }
            const u = hash2(ix, iz, 45)
            const grow = 1 + 0.5 * (d / band)
            const height =
                (kind === 'pine' ? lerp(15, 23, u) : lerp(12, 18, u)) * grow
            const radius =
                height *
                (kind === 'pine' ? 0.2 : kind === 'birch' ? 0.26 : 0.36)
            out.push({ x: px, z: pz, y: ground(px, pz), height, radius, kind })
        }
    }
    return out
}

// ---------------------------------------------------------------------
// The tree system

export interface Trees {
    group: THREE.Group
    /** Fills the near and the middle level with the trees around the
     *  camera. Cheap when the camera did not move much. */
    regroup(x: number, y: number, z: number): void
    /** Eases the blend distances. Call each frame. */
    update(dt: number): void
    /** The real shadow area (centre and half size): only the trees whose
     *  shadow can reach it are drawn into the shadow map. */
    setShadowArea(x: number, z: number, half: number): void
    dispose(): void
}

export interface TreesOptions {
    trees: readonly Tree[]
    /** A cheap forest around a hole that stands alone. */
    backdrop?: readonly Tree[]
    shrubs?: readonly ShrubSpot[]
    quality: Quality
    time: { value: number }
    noise: THREE.Texture
    castShadows: boolean
    /** The canvas is multisampled (see createMaterial). */
    coverage: boolean
    /** Length of a shadow on flat ground, per metre of height. */
    shadowLength: number
}

/** The widest blend distances, and how many trees each level may hold. */
const LIMITS = {
    high: { nearEnd: 62, midEnd: 300, nearCount: 56, midCount: 215 },
    low: { nearEnd: 0, midEnd: 135, nearCount: 0, midCount: 110 },
}
/** Trees this much past a band are already in the mesh of that band. */
const LOD_MARGIN = 6
/** Width of a bin of the distance count, in m. */
const BIN = 4
/** Sectors of the far level along each axis of the map. */
const SECTORS = 4

interface Species {
    palm: boolean
    shrub: boolean
    list: readonly FoliageSpot[]
    shade: number
    near: THREE.InstancedMesh | null
    mid: THREE.InstancedMesh
    nearSlots: Int32Array
    midSlots: Int32Array
}

export function createTrees(opts: TreesOptions): Trees {
    const { quality, time, noise, coverage, castShadows, shadowLength } = opts
    const group = new THREE.Group()
    const high = quality === 'high'
    const limit = LIMITS[quality]
    const lod: TreeLodUniforms = {
        uLod: {
            value: new THREE.Vector4(
                Math.max(limit.nearEnd - 20, 0),
                Math.max(limit.nearEnd, 1),
                limit.midEnd * 0.8,
                limit.midEnd
            ),
        },
    }
    const materials = new Map<string, THREE.Material>()
    const material = (
        role: LodRole,
        palm: boolean,
        noNear: boolean,
        bend = 1
    ) => {
        const key = `${role}-${palm ? 1 : 0}-${noNear ? 1 : 0}-${bend}`
        let m = materials.get(key)
        if (!m) {
            m = createMaterial(time, noise, role === 'none' ? NO_LOD : lod, {
                role,
                coverage,
                simple: !high,
                palm,
                noNear,
                bend,
            })
            materials.set(key, m)
        }
        return m
    }
    const geometries: THREE.BufferGeometry[] = []
    const keepGeo = (g: THREE.BufferGeometry) => {
        geometries.push(g)
        return g
    }

    const species: Species[] = []
    /** The shadow meshes: only the trees whose shadow can reach the
     *  shadow area are in them. */
    interface CasterSet {
        list: readonly FoliageSpot[]
        mesh: THREE.InstancedMesh
        slots: Int32Array
        count: number
        palm: boolean
    }
    const casters: CasterSet[] = []
    const addCaster = (
        geo: THREE.BufferGeometry,
        list: readonly FoliageSpot[],
        palm: boolean,
        bend = 1
    ) => {
        // Shadows of all trees, near or far, come from one simple mesh
        // that is only drawn into the shadow map. So shadows do not depend
        // on the detail level, and stay cheap.
        const caster = new THREE.InstancedMesh(
            geo,
            material('none', palm, false, bend),
            list.length
        )
        caster.castShadow = true
        caster.frustumCulled = false
        caster.name = 'tree-shadow'
        writeInstance(caster, 0, list[0], 1, palm)
        caster.count = 0
        const set: CasterSet = {
            list,
            mesh: caster,
            slots: new Int32Array(list.length).fill(-1),
            count: 0,
            palm,
        }
        caster.onBeforeShadow = () => {
            caster.count = set.count
        }
        caster.onAfterShadow = () => {
            caster.count = 0
        }
        casters.push(set)
        group.add(caster)
    }
    const addSpecies = (
        list: readonly FoliageSpot[],
        palm: boolean,
        shrub: boolean,
        geoNear: THREE.BufferGeometry | null,
        geoMid: THREE.BufferGeometry,
        shade: number,
        bend = 1
    ) => {
        let near: THREE.InstancedMesh | null = null
        if (geoNear) {
            near = new THREE.InstancedMesh(
                geoNear,
                material('near', palm, false, bend),
                list.length
            )
            near.frustumCulled = false
            near.name = 'tree-near'
            // setColorAt makes the colour buffer.
            writeInstance(near, 0, list[0], shade, palm)
            near.count = 0
            group.add(near)
        }
        const mid = new THREE.InstancedMesh(
            geoMid,
            material('mid', palm, !geoNear, bend),
            list.length
        )
        mid.frustumCulled = false
        mid.name = 'tree-mid'
        writeInstance(mid, 0, list[0], shade, palm)
        mid.count = 0
        group.add(mid)
        species.push({
            palm,
            shrub,
            list,
            shade,
            near,
            mid,
            nearSlots: new Int32Array(list.length).fill(-1),
            midSlots: new Int32Array(list.length).fill(-1),
        })
    }

    // --- The far level: all trees, merged by sector.
    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    for (const t of opts.trees) {
        minX = Math.min(minX, t.x)
        minZ = Math.min(minZ, t.z)
        maxX = Math.max(maxX, t.x)
        maxZ = Math.max(maxZ, t.z)
    }
    const sectorSize = Math.max(250, (maxX - minX) / SECTORS + 1)
    const sectorSizeZ = Math.max(250, (maxZ - minZ) / SECTORS + 1)
    interface Sector {
        pos: number[]
        root: number[]
        nor: number[]
        col: number[]
        idx: number[]
    }
    const sectors = new Map<number, Sector>()
    const farMat = createFarMaterial(lod)
    const v3 = new THREE.Vector3()
    const n3 = new THREE.Vector3()
    const nm = new THREE.Matrix3()
    const addFar = (t: Tree, form: FarForm, bend: number) => {
        const key =
            Math.floor((t.x - minX) / sectorSize) * 64 +
            Math.floor((t.z - minZ) / sectorSizeZ)
        let s = sectors.get(key)
        if (!s) {
            s = { pos: [], root: [], nor: [], col: [], idx: [] }
            sectors.set(key, s)
        }
        const palm = t.kind === 'palm'
        instanceOf(t, 1, palm)
        nm.getNormalMatrix(m4)
        const ratio = t.height / t.radius
        // The same bow as in the shader (see createMaterial).
        const amt =
            bend *
            (PALM_BEND_FIXED +
                ((1 - PALM_BEND_FIXED) * m4.elements[0]) / t.radius) *
            Math.min(1, PALM_BEND_HEIGHT / t.height)
        const base = s.pos.length / 3
        const count = form.pos.length / 3
        for (let i = 0; i < count; i++) {
            v3.set(form.pos[i * 3], form.pos[i * 3 + 1], form.pos[i * 3 + 2])
            if (palm) {
                if (form.bark[i]) {
                    v3.x *= ratio
                    v3.z *= ratio
                    v3.x += palmBend(v3.y) * amt * ratio
                } else {
                    v3.x += palmBend(0.9) * amt * ratio
                }
            }
            v3.applyMatrix4(m4)
            s.pos.push(v3.x, v3.y, v3.z)
            s.root.push(t.x, t.y, t.z)
            n3.set(form.nor[i * 3], form.nor[i * 3 + 1], form.nor[i * 3 + 2])
                .applyMatrix3(nm)
                .normalize()
            s.nor.push(n3.x * 127, n3.y * 127, n3.z * 127)
            s.col.push(
                Math.min(255, form.col[i * 3] * tint.r * 255),
                Math.min(255, form.col[i * 3 + 1] * tint.g * 255),
                Math.min(255, form.col[i * 3 + 2] * tint.b * 255)
            )
        }
        for (const i of form.idx) {
            s.idx.push(base + i)
        }
    }

    const byLook: Tree[][] = LOOKS.map(() => [])
    for (const t of opts.trees) {
        byLook[lookOf(t)].push(t)
    }
    LOOKS.forEach((lk, i) => {
        const list = byLook[i]
        if (list.length === 0) {
            return
        }
        const palm = lk.kind === 'palm'
        const form = buildFarForm(lk, high)
        for (const t of list) {
            addFar(t, form, lk.bend)
        }
        addSpecies(
            list,
            palm,
            false,
            high ? keepGeo(buildGeometry(lk, 'near')) : null,
            keepGeo(buildGeometry(lk, high ? 'far' : 'low')),
            1,
            palm ? lk.bend : 1
        )
        if (castShadows) {
            addCaster(
                keepGeo(buildGeometry(lk, 'shadow')),
                list,
                palm,
                palm ? lk.bend : 1
            )
        }
    })
    for (const kind of KINDS) {
        const back = (opts.backdrop ?? []).filter((t) => t.kind === kind)
        if (back.length > 0) {
            const lk = LOOKS.find((l) => l.kind === kind)!
            const geo = keepGeo(buildGeometry(lk, 'backdrop'))
            const mesh = new THREE.InstancedMesh(
                geo,
                material('none', kind === 'palm', false),
                back.length
            )
            mesh.frustumCulled = false
            back.forEach((t, i) =>
                writeInstance(mesh, i, t, 1, kind === 'palm')
            )
            group.add(mesh)
        }
    }
    for (const s of sectors.values()) {
        const geo = keepGeo(new THREE.BufferGeometry())
        geo.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3))
        geo.setAttribute('aRoot', new THREE.Float32BufferAttribute(s.root, 3))
        geo.setAttribute(
            'normal',
            new THREE.BufferAttribute(new Int8Array(s.nor), 3, true)
        )
        geo.setAttribute(
            'color',
            new THREE.BufferAttribute(new Uint8Array(s.col), 3, true)
        )
        geo.setIndex(s.idx)
        geo.computeBoundingSphere()
        const far = new THREE.Mesh(geo, farMat)
        far.name = 'tree-far'
        group.add(far)
    }

    // --- Shrubs: a middle level only. Past it they are gone.
    for (let variant = 0; variant < 2; variant++) {
        const list = (opts.shrubs ?? []).filter((s) => s.variant === variant)
        if (list.length === 0) {
            continue
        }
        // A bush is a little darker than the crowns above it.
        addSpecies(
            list,
            false,
            true,
            null,
            keepGeo(buildShrubGeometry(variant, high)),
            0.8
        )
        if (castShadows) {
            addCaster(
                keepGeo(buildShrubGeometry(variant, false, true)),
                list,
                false
            )
        }
    }

    // --- Regrouping.
    const bins = Math.ceil((limit.midEnd + LOD_MARGIN) / BIN) + 1
    const nearBins = new Uint32Array(bins)
    const midBins = new Uint32Array(bins)
    // Where the blend distances want to be, and where they are.
    let nearEnd = limit.nearEnd
    let midEnd = limit.midEnd
    let nearEndNow = nearEnd
    let midEndNow = midEnd
    const applyLod = () => {
        lod.uLod.value.set(
            Math.max(nearEndNow - Math.min(20, nearEndNow * 0.4), 0),
            Math.max(nearEndNow, 1),
            midEndNow * 0.8,
            midEndNow
        )
    }
    let lastX = Infinity
    let lastY = Infinity
    let lastZ = Infinity
    let shadowX = Infinity
    let shadowZ = Infinity
    let shadowHalf = 0

    const fill = (
        s: Species,
        mesh: THREE.InstancedMesh,
        slots: Int32Array,
        x: number,
        y: number,
        z: number,
        from: number,
        to: number
    ) => {
        let n = 0
        let changed = false
        const list = s.list
        for (let i = 0; i < list.length; i++) {
            const t = list[i]
            const d = Math.hypot(t.x - x, t.y - y, t.z - z)
            if (d >= to || d < from) {
                continue
            }
            if (slots[n] !== i) {
                writeInstance(mesh, n, t, s.shade, s.palm)
                slots[n] = i
                changed = true
            }
            n++
        }
        mesh.count = n
        if (changed) {
            mesh.instanceMatrix.needsUpdate = true
            if (mesh.instanceColor) {
                mesh.instanceColor.needsUpdate = true
            }
        }
    }

    return {
        group,
        setShadowArea(x, z, half) {
            if (
                half === shadowHalf &&
                Math.hypot(x - shadowX, z - shadowZ) < 5
            ) {
                return
            }
            shadowX = x
            shadowZ = z
            shadowHalf = half
            // The ground takes real shadows inside a circle of this radius.
            // Add the step above, and for each tree the length of its
            // shadow.
            const base = half + 5 + 3
            for (const s of casters) {
                let n = 0
                let changed = false
                for (let i = 0; i < s.list.length; i++) {
                    const t = s.list[i]
                    const reach = base + t.height * shadowLength + t.radius
                    if (Math.hypot(t.x - x, t.z - z) >= reach) {
                        continue
                    }
                    if (s.slots[n] !== i) {
                        writeInstance(s.mesh, n, t, 1, s.palm)
                        s.slots[n] = i
                        changed = true
                    }
                    n++
                }
                s.count = n
                if (changed) {
                    s.mesh.instanceMatrix.needsUpdate = true
                }
            }
        },
        regroup(x, y, z) {
            // The margin is much larger than this step, so a tree is in
            // the mesh of a level well before any of it shows there.
            if (Math.hypot(x - lastX, y - lastY, z - lastZ) < 3) {
                return
            }
            lastX = x
            lastY = y
            lastZ = z
            // Count the trees by distance, then pull the blend distances
            // in until each level holds no more than its budget.
            nearBins.fill(0)
            midBins.fill(0)
            for (const s of species) {
                const list = s.list
                for (let i = 0; i < list.length; i++) {
                    const t = list[i]
                    const b = Math.floor(
                        Math.hypot(t.x - x, t.y - y, t.z - z) / BIN
                    )
                    if (b < bins) {
                        midBins[b]++
                        if (s.near) {
                            nearBins[b]++
                        }
                    }
                }
            }
            const reachOf = (
                counts: Uint32Array,
                budget: number,
                widest: number
            ) => {
                let sum = 0
                for (let b = 0; b < bins; b++) {
                    sum += counts[b]
                    if (sum > budget) {
                        return Math.min(widest, b * BIN - LOD_MARGIN)
                    }
                }
                return widest
            }
            nearEnd = Math.max(
                18,
                reachOf(nearBins, limit.nearCount, limit.nearEnd)
            )
            midEnd = Math.max(
                45,
                reachOf(midBins, limit.midCount, limit.midEnd)
            )
            if (!high) {
                nearEnd = 0
            }
            // A level holds the trees of its band at both the old and the
            // new distance, so the eased blend never runs out of trees.
            const nearTo = Math.max(nearEnd, nearEndNow) + LOD_MARGIN
            const midFrom = high
                ? Math.min(nearEnd, nearEndNow) -
                  Math.min(20, Math.min(nearEnd, nearEndNow) * 0.4) -
                  LOD_MARGIN
                : -1
            const midTo = Math.max(midEnd, midEndNow) + LOD_MARGIN
            for (const s of species) {
                if (s.near) {
                    fill(s, s.near, s.nearSlots, x, y, z, -1, nearTo)
                }
                fill(
                    s,
                    s.mid,
                    s.midSlots,
                    x,
                    y,
                    z,
                    s.near ? midFrom : -1,
                    midTo
                )
            }
        },
        update(dt) {
            if (nearEndNow === nearEnd && midEndNow === midEnd) {
                return
            }
            const k = 1 - Math.exp(-dt * 2.5)
            nearEndNow += (nearEnd - nearEndNow) * k
            midEndNow += (midEnd - midEndNow) * k
            if (Math.abs(nearEnd - nearEndNow) < 0.2) {
                nearEndNow = nearEnd
            }
            if (Math.abs(midEnd - midEndNow) < 0.5) {
                midEndNow = midEnd
            }
            if (nearEndNow === nearEnd && midEndNow === midEnd) {
                // Settled: the next regroup drops the trees that only
                // the old, wider bands needed.
                lastX = Infinity
            }
            applyLod()
        },
        dispose() {
            for (const g of geometries) {
                g.dispose()
            }
            for (const m of materials.values()) {
                m.dispose()
            }
            farMat.dispose()
            group.traverse((o) => {
                if (o instanceof THREE.InstancedMesh) {
                    o.dispose()
                }
            })
        },
    }
}
