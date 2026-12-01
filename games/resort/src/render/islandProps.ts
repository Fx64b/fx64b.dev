/*
 * The small things of the island: benches, lamps, umbrellas, boats, signs
 * and so on, and the wooden decks (piers, bridges, boardwalks, terraces).
 *
 * Everything is built from simple coloured shapes and merged by area, so a
 * whole quarter of the town is one draw call. An area far from the camera
 * is not drawn at all; large things (rocks, boats) show from further away
 * than small ones.
 */
import * as THREE from 'three'

import type { Deck, Prop, PropKind } from '../shared/island'
import type { HeightSampler } from './height'
import { hash2 } from './noise'
import {
    MARK,
    Shapes,
    type V3,
    createShapesDetailMaterial,
    mixTone,
    tone,
} from './shapes'
import type { Quality } from './terrain'

export interface IslandProps {
    group: THREE.Group
    /** Hides the areas that are too far away to matter. */
    update(camera: THREE.Camera): void
    dispose(): void
}

const WOOD = 0x9a7a54
const WOOD_LIGHT = 0xb39468
const WOOD_DARK = 0x6f5a44
const IRON = 0x34393a
const STONE = 0xbdb5a4
const WHITE = 0xfbf8f0
const BRIGHT = [0xd9574a, 0x3f8fb0, 0xe9b63c, 0x3f9a8c, 0xe8845a, 0x7a6fb0]

const frac = (v: number) => v - Math.floor(v)
const pick = <T>(list: readonly T[], v: number, salt = 0): T =>
    list[Math.floor(frac(v * 7.13 + salt * 0.37) * list.length) % list.length]

/** A straight beam between two points (it can slope). */
function beam(s: Shapes, a: V3, b: V3, w: number, h: number, colour: number) {
    const dx = b[0] - a[0]
    const dz = b[2] - a[2]
    const l = Math.hypot(dx, dz) || 1
    const sx = (-dz / l) * (w / 2)
    const sz = (dx / l) * (w / 2)
    const p = (q: V3, side: number, up: number): V3 => [
        q[0] + sx * side,
        q[1] + (up * h) / 2,
        q[2] + sz * side,
    ]
    s.quad(p(a, -1, 1), p(a, 1, 1), p(b, 1, 1), p(b, -1, 1), colour)
    s.quad(p(a, 1, -1), p(a, 1, 1), p(b, 1, 1), p(b, 1, -1), colour)
    s.quad(p(a, -1, -1), p(a, -1, 1), p(b, -1, 1), p(b, -1, -1), colour)
    s.quad(p(a, -1, -1), p(a, 1, -1), p(b, 1, -1), p(b, -1, -1), colour)
}

/** A rounded boulder: a ball with lumps. */
function boulder(
    s: Shapes,
    centre: V3,
    r: V3,
    seed: number,
    fine: boolean,
    low: number,
    high: number
) {
    const segs = fine ? 9 : 6
    const rings = fine ? 6 : 4
    const lo = tone(low)
    const hi = tone(high)
    const at = (i: number, j: number) => {
        const lat = -0.5 + (j / rings) * (Math.PI / 2 + 0.5)
        const lon = ((i % segs) / segs) * Math.PI * 2
        const cl = Math.cos(lat)
        const nx = Math.cos(lon) * cl
        const ny = Math.sin(lat)
        const nz = Math.sin(lon) * cl
        const d =
            j === rings
                ? 0.96
                : 1 +
                  0.16 *
                      Math.sin(2.3 * nx * 2 + seed) *
                      Math.sin(2.9 * nz * 2 + seed * 1.7) +
                  0.12 * Math.sin(3.7 * ny * 2 + 2.2 * nx + seed * 0.6) +
                  0.07 * Math.sin(6.1 * nz + 4.3 * ny + seed)
        const p: V3 = [
            centre[0] + nx * r[0] * d,
            centre[1] + ny * r[1] * d,
            centre[2] + nz * r[2] * d,
        ]
        const n: V3 = [nx / r[0], (ny + 0.15) / r[1], nz / r[2]]
        const k = 0.5 + 0.5 * ny + 0.12 * Math.sin(5 * nx + 3 * nz + seed)
        return { p, n, c: lo.clone().lerp(hi, Math.min(1, Math.max(0, k))) }
    }
    for (let j = 0; j < rings; j++) {
        for (let i = 0; i < segs; i++) {
            const a = at(i, j)
            const b = at(i + 1, j)
            const c = at(i, j + 1)
            const d = at(i + 1, j + 1)
            s.tri(a.p, c.p, b.p, a.c, c.c, b.c, a.n, c.n, b.n)
            s.tri(b.p, c.p, d.p, b.c, c.c, d.c, b.n, c.n, d.n)
        }
    }
}

type Maker = (s: Shapes, p: Prop, fine: boolean) => void

const MAKERS: Partial<Record<PropKind, Maker>> = {
    bench(s) {
        const len = 1.6
        for (const lx of [-len / 2 + 0.14, len / 2 - 0.14]) {
            s.box([lx, 0.21, 0.16], [0.05, 0.42, 0.05], IRON)
            s.box([lx, 0.21, -0.16], [0.05, 0.42, 0.05], IRON)
            s.box([lx, 0.4, 0], [0.05, 0.04, 0.38], IRON)
            s.box([lx, 0.62, -0.18], [0.05, 0.44, 0.05], IRON)
        }
        for (let i = 0; i < 3; i++) {
            s.box(
                [0, 0.44, -0.1 + i * 0.13],
                [len, 0.04, 0.11],
                i === 1 ? WOOD : WOOD_LIGHT
            )
        }
        for (let i = 0; i < 2; i++) {
            s.box(
                [0, 0.63 + i * 0.15, -0.2],
                [len, 0.11, 0.03],
                i === 0 ? WOOD_LIGHT : WOOD
            )
        }
    },
    lamp(s) {
        s.tube([0, 0, 0], 0.11, 0.07, 0.5, 8, IRON)
        s.tube([0, 0.5, 0], 0.055, 0.045, 2.75, 8, IRON)
        s.box([0, 3.27, 0], [0.34, 0.05, 0.34], IRON)
        // The lantern: pale glass in a dark frame, with a small roof.
        s.box([0, 3.5, 0], [0.26, 0.4, 0.26], 0xfff3c8)
        for (const [x, z] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ]) {
            s.box([x * 0.135, 3.5, z * 0.135], [0.03, 0.42, 0.03], IRON)
        }
        s.tube([0, 3.7, 0], 0.27, 0, 0.2, 4, IRON, {
            flat: true,
            turn: Math.PI / 4,
        })
    },
    fountain(s, _p, fine) {
        const segs = fine ? 20 : 12
        s.mark = MARK.stone
        s.tube([0, -0.3, 0], 2.25, 2.15, 0.85, segs, STONE, { capTop: true })
        s.mark = MARK.plain
        s.tube([0, 0.55, 0], 1.9, 1.9, 0.02, segs, 0x7fcfd6, {
            capTop: true,
            top: 0x9fe0e2,
        })
        s.tube([0, 0.4, 0], 0.32, 0.22, 1.3, 10, STONE)
        s.tube([0, 1.7, 0], 0.25, 0.9, 0.28, segs, STONE)
        s.tube([0, 1.96, 0], 0.82, 0.82, 0.02, segs, 0x7fcfd6, {
            capTop: true,
            top: 0x9fe0e2,
        })
        s.tube([0, 1.9, 0], 0.12, 0.08, 0.6, 8, STONE)
        s.ball([0, 2.6, 0], 0.16, STONE, { segs: 6, rings: 4 })
    },
    stall(s, p) {
        const w = 2.6
        const d = 1.7
        const colour = pick(BRIGHT, p.variant)
        for (const [x, z] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ]) {
            s.box(
                [(x * w) / 2, 1.1, (z * d) / 2],
                [0.09, 2.2, 0.09],
                WOOD_LIGHT
            )
        }
        // A striped canopy that slopes to the back.
        const stripes = 6
        for (let i = 0; i < stripes; i++) {
            const x0 = -w / 2 - 0.2 + (i / stripes) * (w + 0.4)
            const x1 = x0 + (w + 0.4) / stripes
            const c = i % 2 === 0 ? colour : WHITE
            s.quad(
                [x0, 2.2, -d / 2 - 0.2],
                [x1, 2.2, -d / 2 - 0.2],
                [x1, 2.55, d / 2 + 0.45],
                [x0, 2.55, d / 2 + 0.45],
                c
            )
            s.quad(
                [x0, 2.55, d / 2 + 0.45],
                [x1, 2.55, d / 2 + 0.45],
                [x1, 2.3, d / 2 + 0.45],
                [x0, 2.3, d / 2 + 0.45],
                c
            )
        }
        // The counter, with crates of fruit.
        s.box([0, 0.45, d / 2 - 0.3], [w - 0.1, 0.9, 0.6], WOOD, 0, 0.15)
        const fruit = [0xe2572f, 0xf0b62c, 0x8dbb3c, 0xd9463e, 0xf08a2c]
        for (let i = 0; i < 4; i++) {
            const x = -w / 2 + 0.45 + i * ((w - 0.9) / 3)
            s.box([x, 0.96, d / 2 - 0.3], [0.5, 0.12, 0.42], WOOD_DARK)
            s.box(
                [x, 1.05, d / 2 - 0.3],
                [0.42, 0.1, 0.34],
                fruit[(i + Math.floor(p.variant * 5)) % fruit.length]
            )
        }
    },
    umbrella(s, p) {
        const colour = pick(BRIGHT, p.variant)
        s.tube([0, 0, 0], 0.03, 0.03, 2.3, 6, WHITE)
        const segs = 8
        const r = 1.45
        for (let i = 0; i < segs; i++) {
            const a0 = (i / segs) * Math.PI * 2
            const a1 = ((i + 1) / segs) * Math.PI * 2
            const c = i % 2 === 0 ? colour : WHITE
            const e0: V3 = [Math.cos(a0) * r, 1.95, Math.sin(a0) * r]
            const e1: V3 = [Math.cos(a1) * r, 1.95, Math.sin(a1) * r]
            s.tri(e0, e1, [0, 2.38, 0], c)
            s.quad(e0, e1, [e1[0], 1.83, e1[2]], [e0[0], 1.83, e0[2]], c)
        }
    },
    lounger(s, p) {
        const colour = pick([0xfbf8f0, 0x7fc4c0, 0xf0a58a, 0xf3d98a], p.variant)
        for (const z of [-0.75, 0.55]) {
            for (const x of [-0.28, 0.28]) {
                s.box([x, 0.14, z], [0.05, 0.28, 0.05], WOOD_LIGHT)
            }
        }
        s.box([0, 0.3, -0.25], [0.66, 0.06, 1.35], WOOD_LIGHT)
        s.box([0, 0.36, -0.25], [0.6, 0.07, 1.3], colour)
        // The back rest, raised.
        s.quad(
            [-0.33, 0.33, 0.4],
            [0.33, 0.33, 0.4],
            [0.33, 0.78, 1.0],
            [-0.33, 0.78, 1.0],
            WOOD_LIGHT
        )
        s.quad(
            [-0.3, 0.4, 0.42],
            [0.3, 0.4, 0.42],
            [0.3, 0.84, 1.0],
            [-0.3, 0.84, 1.0],
            colour
        )
    },
    boat(s, p) {
        // A small open boat; the bow points along +z. y is the waterline.
        const colour = pick(BRIGHT, p.variant)
        const st = [
            { z: -1.9, w: 0.52 },
            { z: -0.6, w: 0.74 },
            { z: 0.8, w: 0.62 },
            { z: 1.75, w: 0.3 },
            { z: 2.2, w: 0.0 },
        ]
        const gun = 0.46
        const mid = 0.22
        const keel = -0.22
        for (let i = 0; i < st.length - 1; i++) {
            const a = st[i]
            const b = st[i + 1]
            for (const side of [-1, 1]) {
                // The hull below, a coloured band on top.
                s.quad(
                    [side * a.w * 0.5, keel, a.z],
                    [side * b.w * 0.5, keel, b.z],
                    [side * b.w, mid, b.z],
                    [side * a.w, mid, a.z],
                    0xe9e4d6,
                    WHITE
                )
                s.quad(
                    [side * a.w, mid, a.z],
                    [side * b.w, mid, b.z],
                    [side * b.w * 1.04, gun, b.z],
                    [side * a.w * 1.04, gun, a.z],
                    colour
                )
            }
            // The floor inside.
            s.quad(
                [-a.w * 0.8, 0.02, a.z],
                [a.w * 0.8, 0.02, a.z],
                [b.w * 0.8, 0.02, b.z],
                [-b.w * 0.8, 0.02, b.z],
                WOOD_LIGHT
            )
        }
        // The stern board and two seats.
        s.quad(
            [-st[0].w * 0.5, keel, st[0].z],
            [st[0].w * 0.5, keel, st[0].z],
            [st[0].w * 1.04, gun, st[0].z],
            [-st[0].w * 1.04, gun, st[0].z],
            colour
        )
        s.box([0, 0.3, -0.7], [1.4, 0.05, 0.28], WOOD)
        s.box([0, 0.3, 0.7], [1.2, 0.05, 0.28], WOOD)
        if (frac(p.variant * 3.7) > 0.5) {
            // A short mast with a furled sail.
            s.tube([0, 0.02, 0.3], 0.04, 0.03, 3.2, 6, WOOD_LIGHT)
            beam(s, [0, 0.9, 0.3], [0, 1.0, -1.5], 0.09, 0.09, WHITE)
        }
    },
    buoy(s) {
        s.tube([0, -0.25, 0], 0.5, 0.5, 0.45, 10, 0xd9463e, { capTop: true })
        s.tube([0, 0.2, 0], 0.34, 0.12, 1.1, 8, WHITE, { top: 0xd9463e })
        s.ball([0, 1.4, 0], 0.13, 0xf2c23c, { segs: 6, rings: 4 })
    },
    flagpole(s, p) {
        const colour = pick(BRIGHT, p.variant)
        s.tube([0, 0, 0], 0.09, 0.09, 0.3, 8, STONE)
        s.tube([0, 0.3, 0], 0.05, 0.035, 7.2, 8, WHITE)
        s.ball([0, 7.56, 0], 0.07, 0xe9c25a, { segs: 6, rings: 4 })
        // A flag with three bands, in a light breeze.
        const bands = [colour, WHITE, colour]
        for (let i = 0; i < 3; i++) {
            for (let k = 0; k < 4; k++) {
                const x0 = 0.05 + k * 0.4
                const x1 = x0 + 0.4
                const wave = (x: number) => Math.sin(x * 3.2) * 0.1 * (x / 1.6)
                const y0 = 7.3 - i * 0.32
                s.quad(
                    [x0, y0 - 0.32 - x0 * 0.06, wave(x0)],
                    [x1, y0 - 0.32 - x1 * 0.06, wave(x1)],
                    [x1, y0 - x1 * 0.06, wave(x1)],
                    [x0, y0 - x0 * 0.06, wave(x0)],
                    bands[i]
                )
            }
        }
    },
    sign(s) {
        // The board itself has a label: see createSigns.
        s.box([0, 0.85, 0], [0.09, 1.7, 0.09], WOOD_DARK)
        s.box([0, 1.72, 0], [0.14, 0.06, 0.14], WOOD_DARK)
        s.box([0, 1.42, 0], [1.18, 0.4, 0.05], WOOD)
    },
    ballWasher(s) {
        s.tube([0, -0.05, 0], 0.03, 0.03, 0.98, 8, 0x2c4a36)
        s.box([0, 0.98, 0], [0.14, 0.24, 0.12], 0x2c5a3c)
        s.tube([0, 1.1, 0], 0.05, 0.05, 0.04, 8, 0xe9e4d4, { capTop: true })
    },
    cart() {
        // The golf carts move: see render/carts.ts.
    },
    planter(s, p) {
        const pot = pick([0xc7744e, 0xd9cfbc, 0xb9603f], p.variant)
        s.tube([0, 0, 0], 0.36, 0.48, 0.55, 10, pot)
        s.tube([0, 0.5, 0], 0.44, 0.44, 0.02, 10, 0x4a3a28, { capTop: true })
        s.ball([0, 0.82, 0], [0.5, 0.42, 0.5], 0x3f6a2e, {
            segs: 8,
            rings: 5,
            top: 0x7fa848,
        })
        const flower = pick(
            [0xe2577a, 0xf2c23c, 0xfbf8f0, 0xe2572f, 0xb07fd0],
            p.variant,
            3
        )
        for (let i = 0; i < 7; i++) {
            const a = i * 2.4 + p.variant * 6
            const r = 0.2 + 0.24 * frac(i * 0.37 + p.variant)
            s.ball(
                [
                    Math.cos(a) * r,
                    1.02 + 0.14 * frac(i * 0.61) - r * 0.4,
                    Math.sin(a) * r,
                ],
                0.065,
                flower,
                { segs: 5, rings: 3 }
            )
        }
    },
    rock(s, p, fine) {
        const k = 0.8 + 0.4 * frac(p.variant * 9.1)
        boulder(
            s,
            [0, 0.25, 0],
            [1.2 * k, 0.85, 1.0 / k],
            p.variant * 40,
            fine,
            mixTone(0x5d594f, 0x6f6658, p.variant).getHex(),
            mixTone(0xa39c8c, 0xb5aa94, p.variant).getHex()
        )
    },
    statue(s) {
        // An abstract bronze figure on a stone block.
        s.box([0, 0.45, 0], [1.1, 0.9, 1.1], STONE, 0, 0.1)
        s.box([0, 0.95, 0], [1.25, 0.1, 1.25], 0xd2cab8)
        const bronze = 0x5f8a7a
        s.tube([0, 1.0, 0], 0.26, 0.12, 1.3, 8, 0x4a7466, { top: bronze })
        s.ball([0, 2.55, 0], 0.24, bronze, { segs: 8, rings: 5, top: 0x8fb8a6 })
        beam(s, [0.05, 2.0, 0], [0.75, 2.75, 0.1], 0.08, 0.08, bronze)
        beam(s, [-0.05, 2.0, 0], [-0.6, 1.5, 0.15], 0.08, 0.08, bronze)
    },
}

/** A soft heap of leaves: a few lumps, darker below. */
function bush(
    s: Shapes,
    w: number,
    h: number,
    seed: number,
    low: number,
    high: number,
    fine: boolean
) {
    const n = fine ? 5 : 3
    for (let i = 0; i < n; i++) {
        const a = i * 2.4 + seed * 6.28
        const r = i === 0 ? 0 : w * 0.24
        const k = 0.8 + 0.3 * frac(seed * 7.7 + i * 0.37)
        s.ball(
            [
                Math.cos(a) * r,
                h * (0.36 + 0.14 * frac(i * 0.61 + seed)),
                Math.sin(a) * r,
            ],
            [w * 0.33 * k, h * 0.5 * k, w * 0.33 * k],
            low,
            { segs: fine ? 7 : 5, rings: fine ? 4 : 3, top: high }
        )
    }
}

const MORE: Partial<Record<PropKind, Maker>> = {
    bikeRack(s) {
        // A steel rail on two feet, with six hoops for the wheels.
        const steel = 0x8d9396
        for (const x of [-1.8, 1.8]) {
            s.box([x, 0.03, 0], [0.08, 0.06, 0.8], steel)
        }
        s.box([0, 0.06, -0.3], [3.7, 0.05, 0.05], steel)
        s.box([0, 0.06, 0.3], [3.7, 0.05, 0.05], steel)
        for (let i = 0; i < 6; i++) {
            const x = -1.6 + i * 0.64
            s.box([x, 0.45, -0.3], [0.04, 0.8, 0.04], steel)
            s.box([x, 0.45, 0.3], [0.04, 0.8, 0.04], steel)
            s.box([x, 0.86, 0], [0.04, 0.04, 0.64], steel)
        }
    },
    table(s, p) {
        // A round cafe table with two chairs.
        const top = pick([0xfbf8f0, 0x9a7a54, 0x3f7f86, 0xd9cfbc], p.variant)
        const seat = pick(BRIGHT, p.variant, 2)
        s.tube([0, 0, 0], 0.26, 0.05, 0.05, 8, IRON)
        s.tube([0, 0.05, 0], 0.035, 0.035, 0.66, 6, IRON)
        s.tube([0, 0.71, 0], 0.42, 0.42, 0.04, 12, top, { capTop: true })
        for (const side of [-1, 1]) {
            const x = side * 0.78
            for (const [dx, dz] of [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ]) {
                s.box(
                    [x + dx * 0.17, 0.22, dz * 0.17],
                    [0.035, 0.44, 0.035],
                    IRON
                )
            }
            s.box([x, 0.45, 0], [0.4, 0.04, 0.4], seat)
            s.box([x + side * 0.19, 0.68, 0], [0.035, 0.44, 0.4], seat)
        }
    },
    crate(s, p) {
        // A stack of wooden boxes; some are fish boxes in blue.
        const fish = frac(p.variant * 5.3) < 0.35
        const c0 = fish ? 0x4d7fa6 : WOOD
        const c1 = fish ? 0x6a9ac0 : WOOD_LIGHT
        s.mark = MARK.boards
        s.box([-0.3, 0.3, 0], [0.6, 0.6, 0.6], c0, 0.1, 0.2)
        s.box([0.32, 0.3, 0.05], [0.6, 0.6, 0.6], c1, -0.15, 0.2)
        s.box([0.02, 0.88, 0.02], [0.58, 0.56, 0.58], c0, 0.4, 0.15)
        s.mark = MARK.plain
        if (frac(p.variant * 9.7) < 0.5) {
            // A coil of rope beside them.
            s.tube([-0.2, 0, 0.62], 0.26, 0.24, 0.12, 8, 0xcdb98a, {
                capTop: true,
            })
        }
    },
    bale(s) {
        s.mark = MARK.thatch
        s.box([0, 0.45, 0], [1.2, 0.9, 0.5], 0xd8bf6e, 0, 0.18)
        s.mark = MARK.plain
        for (const x of [-0.3, 0.3]) {
            s.box([x, 0.45, 0], [0.03, 0.92, 0.52], 0x9a7a54)
        }
    },
    hedge(s, p) {
        // A cut hedge: a box with a soft top, a little wider at the foot.
        const low = mixTone(0x2f5226, 0x35592c, p.variant)
        const high = mixTone(0x5f8a3c, 0x6c9444, frac(p.variant * 3.3))
        s.mark = MARK.leaves
        s.box([0, 0.5, 0], [2.06, 1.0, 0.8], low, 0, 0)
        s.box([0, 1.08, 0], [2.06, 0.2, 0.66], high)
        s.mark = MARK.plain
    },
    wall(s, p) {
        // A low wall of field stones with flat cap stones.
        const stone = mixTone(0xa9a08e, 0xbdb5a4, p.variant)
        s.mark = MARK.stone
        s.box([0, 0.36, 0], [2.04, 0.92, 0.4], stone, 0, 0.16)
        s.mark = MARK.plain
        s.box(
            [0, 0.86, 0],
            [2.08, 0.1, 0.5],
            mixTone(0xc9c1b0, 0xd6cfbf, p.variant)
        )
    },
    shrub(s, p, fine) {
        bush(
            s,
            1.5,
            1.2,
            p.variant,
            mixTone(0x2f5a2a, 0x47663a, p.variant).getHex(),
            mixTone(0x7fa848, 0x9aae6a, frac(p.variant * 4.1)).getHex(),
            fine
        )
    },
    flowers(s, p, fine) {
        bush(s, 1.2, 0.5, p.variant, 0x35602c, 0x6c9a44, fine)
        const bloom = pick(
            [0xe2577a, 0xf2c23c, 0xfbf8f0, 0xe2572f, 0xb07fd0, 0xf08aa8],
            p.variant,
            3
        )
        const n = fine ? 14 : 8
        for (let i = 0; i < n; i++) {
            const a = i * 2.4 + p.variant * 6
            const r = 0.12 + 0.42 * frac(i * 0.37 + p.variant)
            s.ball(
                [
                    Math.cos(a) * r,
                    0.5 + 0.1 * frac(i * 0.61) - r * 0.35,
                    Math.sin(a) * r,
                ],
                0.07,
                bloom,
                { segs: 5, rings: 3 }
            )
        }
    },
    reeds(s, p, fine) {
        // Thin leaves that lean out from a clump, and a few seed heads.
        const n = fine ? 16 : 9
        for (let i = 0; i < n; i++) {
            const a = i * 2.4 + p.variant * 6
            const r = 0.1 + 0.4 * frac(i * 0.37 + p.variant)
            const h = 1.0 + 0.7 * frac(i * 0.73 + p.variant * 3)
            const x = Math.cos(a) * r
            const z = Math.sin(a) * r
            const lx = Math.cos(a) * 0.25 * h
            const lz = Math.sin(a) * 0.25 * h
            const wx = -Math.sin(a) * 0.035
            const wz = Math.cos(a) * 0.035
            s.tri(
                [x - wx, 0, z - wz],
                [x + wx, 0, z + wz],
                [x + lx, h, z + lz],
                0x4f7230,
                0x4f7230,
                0xb9b66c
            )
            if (i % 4 === 0) {
                s.box(
                    [x + lx * 0.9, h * 0.95, z + lz * 0.9],
                    [0.05, 0.22, 0.05],
                    0x6a4a2c
                )
            }
        }
    },
    fuelPump(s) {
        s.box([0, 0.06, 0], [0.8, 0.12, 0.6], STONE)
        s.box([0, 0.82, 0], [0.6, 1.4, 0.4], 0xd9463e, 0, 0.12)
        s.box([0, 1.56, 0], [0.66, 0.1, 0.46], WHITE)
        s.box([0, 1.15, 0.21], [0.4, 0.3, 0.02], 0x2b3236)
        s.box([0, 0.7, 0.21], [0.4, 0.34, 0.02], WHITE)
        // The hose and its nozzle.
        s.box([0.33, 0.95, 0.05], [0.05, 0.7, 0.05], IRON)
        s.box([0.36, 1.3, 0.12], [0.07, 0.12, 0.2], IRON)
    },
    busStop(s, p) {
        // A shelter: a back wall of glass, a roof and a bench.
        const colour = pick([0x3f7f86, 0x4d7fa6, 0x6a8f5a], p.variant)
        for (const x of [-1.4, 1.4]) {
            s.box([x, 1.15, -0.65], [0.08, 2.3, 0.08], WHITE)
            s.box([x, 1.1, 0.6], [0.08, 2.2, 0.08], WHITE)
        }
        s.box([0, 1.3, -0.66], [2.8, 1.5, 0.03], 0x9fc4d0)
        s.box([0, 0.5, -0.66], [2.8, 0.06, 0.05], WHITE)
        s.quad(
            [-1.65, 2.42, -0.85],
            [1.65, 2.42, -0.85],
            [1.65, 2.22, 0.85],
            [-1.65, 2.22, 0.85],
            colour
        )
        s.box([0, 0.45, -0.35], [2.4, 0.06, 0.4], WOOD_LIGHT)
        for (const x of [-1.0, 1.0]) {
            s.box([x, 0.22, -0.35], [0.06, 0.44, 0.36], IRON)
        }
        // The sign of the stop on its own post.
        s.box([1.75, 1.2, 0.6], [0.05, 2.4, 0.05], IRON)
        s.box([1.75, 2.2, 0.6], [0.42, 0.42, 0.04], 0xe9b63c)
    },
    windsock(s) {
        // A mast with a striped sock that fills in the breeze.
        s.tube([0, 0, 0], 0.09, 0.09, 0.3, 8, STONE)
        s.tube([0, 0.3, 0], 0.045, 0.03, 5.7, 6, WHITE)
        const y = 5.8
        const rings = 5
        for (let i = 0; i < rings; i++) {
            const x0 = 0.1 + i * 0.36
            const r0 = 0.24 - i * 0.03
            const r1 = 0.24 - (i + 1) * 0.03
            const c = i % 2 === 0 ? 0xe8742a : WHITE
            const sag = (x: number) => -0.05 * x * x
            for (let k = 0; k < 6; k++) {
                const a0 = (k / 6) * Math.PI * 2
                const a1 = ((k + 1) / 6) * Math.PI * 2
                s.quad(
                    [x0, y + sag(x0) + Math.cos(a0) * r0, Math.sin(a0) * r0],
                    [x0, y + sag(x0) + Math.cos(a1) * r0, Math.sin(a1) * r0],
                    [
                        x0 + 0.36,
                        y + sag(x0 + 0.36) + Math.cos(a1) * r1,
                        Math.sin(a1) * r1,
                    ],
                    [
                        x0 + 0.36,
                        y + sag(x0 + 0.36) + Math.cos(a0) * r1,
                        Math.sin(a0) * r1,
                    ],
                    c
                )
            }
        }
    },
}
Object.assign(MAKERS, MORE)

/** A stand-in for a prop kind that the renderer does not know yet. */
const placeholder: Maker = (s) => {
    s.box([0, 0.4, 0], [0.8, 0.8, 0.8], WOOD, 0, 0.15)
}

const LARGE: ReadonlySet<PropKind> = new Set<PropKind>([
    'rock',
    'boat',
    'buoy',
    'flagpole',
    'fountain',
    'statue',
    'stall',
    'windsock',
    'busStop',
    'hedge',
    'wall',
])

function addDeck(s: Shapes, deck: Deck, ground: HeightSampler, seed: number) {
    const pts = deck.points
    if (pts.length < 2) {
        return
    }
    const half = deck.width / 2
    const thick = 0.16
    const terrace = deck.kind === 'terrace'
    const bridge = deck.kind === 'bridge'
    const railTone = bridge || terrace ? WHITE : WOOD_LIGHT
    // The edge direction at each point (the mean of its two segments).
    const side: { x: number; z: number }[] = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)]
        const b = pts[Math.min(pts.length - 1, i + 1)]
        const dx = b.x - a.x
        const dz = b.z - a.z
        const l = Math.hypot(dx, dz) || 1
        return { x: -dz / l, z: dx / l }
    })
    let run = 0
    let nextPost = 0
    let nextRail = 0
    const lastRail: [V3 | null, V3 | null] = [null, null]
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]
        const b = pts[i + 1]
        const len = Math.hypot(b.x - a.x, b.z - a.z)
        const n = Math.max(1, Math.round(len / 1.1))
        const at = (t: number, sgn: number, dy = 0): V3 => [
            a.x +
                (b.x - a.x) * t +
                (side[i].x + (side[i + 1].x - side[i].x) * t) * half * sgn,
            a.y + (b.y - a.y) * t + dy,
            a.z +
                (b.z - a.z) * t +
                (side[i].z + (side[i + 1].z - side[i].z) * t) * half * sgn,
        ]
        for (let k = 0; k < n; k++) {
            const t0 = k / n
            const t1 = (k + 1) / n
            // Planks in two tones.
            const c = hash2(i * 131 + k, seed, 7) < 0.5 ? WOOD : WOOD_LIGHT
            s.quad(at(t0, -1), at(t0, 1), at(t1, 1), at(t1, -1), c)
        }
        for (const sgn of [-1, 1]) {
            const drop = terrace ? -1.6 : -thick
            s.quad(
                at(0, sgn, drop),
                at(1, sgn, drop),
                at(1, sgn),
                at(0, sgn),
                WOOD_DARK,
                terrace ? STONE : WOOD_DARK
            )
        }
        // Posts down to the ground or the sea floor.
        while (nextPost <= run + len + 1e-6) {
            const t = Math.min(1, Math.max(0, (nextPost - run) / (len || 1)))
            for (const sgn of [-1, 1]) {
                const p = at(t, sgn * 0.92)
                const g = ground(p[0], p[2])
                const depth = Math.min(14, p[1] - g + 0.6)
                if (!terrace && depth > 0.5) {
                    s.tube(
                        [p[0], p[1] - depth, p[2]],
                        0.11,
                        0.1,
                        depth + (deck.kind === 'pier' ? 0.25 : -thick),
                        6,
                        WOOD_DARK,
                        { capTop: deck.kind === 'pier' }
                    )
                }
            }
            nextPost += 3.6
        }
        if (deck.rails) {
            while (nextRail <= run + len + 1e-6) {
                const t = Math.min(
                    1,
                    Math.max(0, (nextRail - run) / (len || 1))
                )
                for (const [j, sgn] of [-1, 1].entries()) {
                    const p = at(t, sgn * 0.97)
                    s.box([p[0], p[1] + 0.5, p[2]], [0.08, 1.0, 0.08], railTone)
                    const prev = lastRail[j]
                    if (prev) {
                        beam(
                            s,
                            [prev[0], prev[1] + 0.98, prev[2]],
                            [p[0], p[1] + 0.98, p[2]],
                            0.09,
                            0.06,
                            railTone
                        )
                        beam(
                            s,
                            [prev[0], prev[1] + 0.52, prev[2]],
                            [p[0], p[1] + 0.52, p[2]],
                            0.05,
                            0.05,
                            railTone
                        )
                    }
                    lastRail[j] = p
                }
                nextRail += 1.9
            }
        }
        run += len
    }
    // The two ends.
    for (const [i, t] of [
        [0, 0],
        [pts.length - 2, 1],
    ]) {
        const a = pts[i]
        const b = pts[i + 1]
        const q = t === 0 ? a : b
        const sd = side[t === 0 ? i : i + 1]
        const drop = terrace ? 1.6 : thick
        s.quad(
            [q.x - sd.x * half, q.y - drop, q.z - sd.z * half],
            [q.x + sd.x * half, q.y - drop, q.z + sd.z * half],
            [q.x + sd.x * half, q.y, q.z + sd.z * half],
            [q.x - sd.x * half, q.y, q.z - sd.z * half],
            WOOD_DARK
        )
    }
}

/** The label boards of the signs: one textured mesh for all of them. */
function createSigns(
    props: readonly Prop[]
): { mesh: THREE.Mesh; dispose(): void } | null {
    const signs = props.filter((p) => p.kind === 'sign' && p.label)
    if (signs.length === 0) {
        return null
    }
    const labels = [...new Set(signs.map((p) => p.label!))]
    const cw = 256
    const ch = 80
    const cols = 4
    const rows = Math.ceil(labels.length / cols)
    const canvas = document.createElement('canvas')
    canvas.width = cw * cols
    canvas.height = Math.max(ch, 2 ** Math.ceil(Math.log2(rows * ch)))
    const ctx = canvas.getContext('2d')!
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    labels.forEach((text, i) => {
        const x = (i % cols) * cw
        const y = Math.floor(i / cols) * ch
        ctx.fillStyle = '#f4ead0'
        ctx.fillRect(x, y, cw, ch)
        ctx.strokeStyle = '#7a5f40'
        ctx.lineWidth = 5
        ctx.strokeRect(x + 5, y + 5, cw - 10, ch - 10)
        ctx.fillStyle = '#4a3a26'
        let size = 40
        do {
            ctx.font = `600 ${size}px Georgia, 'Times New Roman', serif`
            size -= 2
        } while (ctx.measureText(text).width > cw - 34 && size > 14)
        ctx.fillText(text, x + cw / 2, y + ch / 2 + 2)
    })
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    const pos: number[] = []
    const uv: number[] = []
    const nor: number[] = []
    const v = new THREE.Vector3()
    const m = new THREE.Matrix4()
    for (const p of signs) {
        const i = labels.indexOf(p.label!)
        const u0 = (i % cols) / cols
        const u1 = u0 + 1 / cols
        const v1 = 1 - (Math.floor(i / cols) * ch) / canvas.height
        const v0 = v1 - ch / canvas.height
        m.makeRotationY(p.rotation)
            .scale(v.set(p.scale, p.scale, p.scale))
            .setPosition(p.x, p.y, p.z)
        // A board on each face of the post.
        for (const face of [1, -1]) {
            const corners: [number, number, number, number][] = [
                [-0.55 * face, 1.25, u0, v0],
                [0.55 * face, 1.25, u1, v0],
                [0.55 * face, 1.59, u1, v1],
                [-0.55 * face, 1.59, u0, v1],
            ]
            for (const k of [0, 1, 2, 0, 2, 3]) {
                const c = corners[k]
                v.set(c[0], c[1], 0.032 * face).applyMatrix4(m)
                pos.push(v.x, v.y, v.z)
                uv.push(c[2], c[3])
                v.set(0, 0, face).transformDirection(m)
                nor.push(v.x, v.y, v.z)
            }
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    const mat = new THREE.MeshLambertMaterial({ map: tex })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    return {
        mesh,
        dispose() {
            geo.dispose()
            mat.dispose()
            tex.dispose()
        },
    }
}

const AREA = 260
/** Large things show from far away, so their areas are wider: fewer
 *  draw calls from the air. */
const AREA_LARGE = 780

export function createIslandProps(
    props: readonly Prop[],
    decks: readonly Deck[],
    ground: HeightSampler,
    quality: Quality,
    castShadows: boolean,
    noise: THREE.Texture
): IslandProps {
    const group = new THREE.Group()
    const high = quality === 'high'
    const disposables: { dispose(): void }[] = []
    const mat = createShapesDetailMaterial(noise)
    disposables.push(mat)

    interface Area {
        mesh: THREE.Mesh
        centre: THREE.Vector3
        radius: number
        range: number
    }
    const areas: Area[] = []
    const builders = new Map<string, Shapes>()
    for (const p of props) {
        if (p.kind === 'cart') {
            // A cart can move, so it is not in the merged meshes.
            continue
        }
        const large = LARGE.has(p.kind)
        const size = large ? AREA_LARGE : AREA
        const key = `${large ? 'L' : 'S'}:${Math.floor(p.x / size)}:${Math.floor(p.z / size)}`
        let s = builders.get(key)
        if (!s) {
            s = new Shapes()
            builders.set(key, s)
        }
        s.place(p.x, p.y, p.z, p.rotation, p.scale)
        s.mark = MARK.plain
        // A kind without a maker (new in the data) is a plain crate.
        ;(MAKERS[p.kind] ?? placeholder)(s, p, high)
    }
    for (const [key, s] of builders) {
        if (s.empty) {
            continue
        }
        const geo = s.build()
        disposables.push(geo)
        const mesh = new THREE.Mesh(geo, mat)
        mesh.castShadow = castShadows
        mesh.receiveShadow = castShadows
        mesh.name = 'props'
        group.add(mesh)
        const large = key.startsWith('L')
        areas.push({
            mesh,
            centre: geo.boundingSphere!.center.clone(),
            radius: geo.boundingSphere!.radius,
            range: large ? (high ? 1500 : 800) : high ? 420 : 240,
        })
    }

    if (decks.length > 0) {
        const s = new Shapes().place(0, 0, 0)
        decks.forEach((d, i) => addDeck(s, d, ground, i))
        if (!s.empty) {
            const geo = s.build()
            disposables.push(geo)
            const mesh = new THREE.Mesh(geo, mat)
            mesh.castShadow = castShadows
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            mesh.name = 'decks'
            group.add(mesh)
        }
    }

    const signs = createSigns(props)
    if (signs) {
        group.add(signs.mesh)
        disposables.push(signs)
    }

    return {
        group,
        update(camera) {
            for (const a of areas) {
                a.mesh.visible =
                    a.centre.distanceTo(camera.position) - a.radius < a.range
            }
        },
        dispose() {
            for (const d of disposables) {
                d.dispose()
            }
        },
    }
}
