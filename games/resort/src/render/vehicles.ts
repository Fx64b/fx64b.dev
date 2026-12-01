/*
 * The bikes, the jetskis and the seaplane (the golf carts are in
 * carts.ts), with the rider, the spray and the wake. The meshes go into
 * the scene of the renderer; main.ts calls `update` each frame after the
 * renderer update. The game gives the list of the vehicles once and the
 * scene reads their poses each frame.
 *
 * Every model is built with its front along +z and its left side along +x;
 * the origin is on the ground (or on the water line) under the centre. The
 * game gives a heading atan2(dz, dx), a pitch (nose up) and a roll (left
 * side up).
 *
 * The rider is a simple figure of this file: a body, a head, arms to the
 * handlebar and two legs. On the bike the legs follow the pedals. (The
 * people of the island have their own module; this rider does not use it.)
 *
 * update() does not allocate.
 */
import * as THREE from 'three'

import type { BikePose } from '../game/vehicles/bike'
import type { JetskiPose } from '../game/vehicles/jetski'
import type { PlanePose } from '../game/vehicles/plane'
import type { Vehicle, VehiclePose, VehicleScene } from '../game/vehicles/types'
import { strut } from './carts'
import { Shapes, type V3, createShapesMaterial } from './shapes'

export interface VehicleMeshes extends VehicleScene {
    group: THREE.Group
    /** Call each frame after the renderer update: poses, the rider, the
     *  spray, the wake and the roll of the camera. */
    update(dt: number, camera: THREE.Camera): void
    dispose(): void
}

const FRAME = [0x2f8f8a, 0xe2725b, 0xf0c64a, 0x4d7fb8]
const DECK = [0xe2725b, 0x2f8f8a, 0xf0c64a, 0x3d6fb0]
const PLANE_TRIM = [0xd9483b, 0x2f7fb0, 0xe8a531]
const WHITE = 0xfbf8f0
const CREAM = 0xf1e8cf
const IRON = 0x34393a
const TYRE = 0x26292a
const STEEL = 0xcfd3d4
const SADDLE = 0x5a4332
const WICKER = 0xc9a56b
const GLASS = 0x27485e
const DARK = 0x23282b
const SKIN = 0xe0b08a
const SHIRT = 0xf3f0e6
const SHORTS = 0x3c5a78
const HAT = 0xe9dcb8
const NEEDLE = 0xf4f1e8

function pick(list: readonly number[], variant: number): number {
    return list[Math.min(list.length - 1, Math.floor(variant * list.length))]
}

/** Quads between rings of points (a hull or a body). Each ring has the
 *  same number of points, around the section. `colour(j)` gives the colour
 *  of the strip that starts at point j. */
function loft(
    s: Shapes,
    rings: readonly (readonly V3[])[],
    colour: (j: number) => number,
    closed = true
) {
    for (let i = 0; i + 1 < rings.length; i++) {
        const a = rings[i]
        const b = rings[i + 1]
        const n = a.length
        for (let j = 0; j < (closed ? n : n - 1); j++) {
            const k = (j + 1) % n
            s.quad(a[j], a[k], b[k], b[j], colour(j))
        }
    }
}

/** Close a ring with a fan (the end of a body). */
function cap(s: Shapes, ring: readonly V3[], colour: number) {
    let cx = 0
    let cy = 0
    let cz = 0
    for (const p of ring) {
        cx += p[0]
        cy += p[1]
        cz += p[2]
    }
    const c: V3 = [cx / ring.length, cy / ring.length, cz / ring.length]
    for (let j = 0; j < ring.length; j++) {
        s.tri(c, ring[j], ring[(j + 1) % ring.length], colour)
    }
}

// --- The bike -------------------------------------------------------------------

const WHEEL_R = 0.34
const AXLE = 0.525
const BB: V3 = [0, 0.3, -0.08]
const CRANK = 0.17
const PEDAL_X = 0.13
const SADDLE_AT: V3 = [0, 0.97, -0.27]
const GRIP: V3 = [0.27, 1.05, 0.3]
/** The pivot of the fork and the handlebar. */
const HEAD_Z = 0.38

function buildBikeFrame(colour: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const seat: V3 = [0, 0.84, -0.24]
    const head: V3 = [0, 0.9, 0.34]
    const headLow: V3 = [0, 0.68, 0.4]
    const rear: V3 = [0, WHEEL_R, -AXLE]
    strut(s, BB, seat, 0.04, colour)
    strut(s, seat, head, 0.038, colour)
    strut(s, BB, headLow, 0.045, colour)
    strut(s, head, headLow, 0.045, colour)
    for (const sx of [-1, 1]) {
        strut(
            s,
            [sx * 0.03, seat[1], seat[2]],
            [sx * 0.05, rear[1], rear[2]],
            0.022,
            colour
        )
        strut(
            s,
            [sx * 0.03, BB[1], BB[2]],
            [sx * 0.05, rear[1], rear[2]],
            0.024,
            colour
        )
    }
    // The seat post and the saddle.
    strut(s, seat, [0, 0.95, -0.27], 0.028, STEEL)
    s.box(SADDLE_AT, [0.17, 0.05, 0.27], SADDLE, 0, 0.15)
    // The rear mudguard and a rack.
    strut(s, [0, 0.72, -0.36], [0, 0.71, -0.78], 0.03, STEEL)
    s.box([0, 0.72, -0.56], [0.14, 0.02, 0.4], IRON)
    strut(s, [0.05, 0.71, -0.74], [0.05, WHEEL_R, -AXLE], 0.016, IRON)
    strut(s, [-0.05, 0.71, -0.74], [-0.05, WHEEL_R, -AXLE], 0.016, IRON)
    // The chain ring and the stand.
    s.tube([-0.05, BB[1] - 0.004, BB[2]], 0.09, 0.09, 0.008, 12, IRON, {
        capTop: true,
        capBottom: true,
    })
    strut(s, [0.06, 0.3, -0.3], [0.2, 0.02, -0.4], 0.018, IRON)
    return s.build()
}

/** The fork, the stem, the handlebar and a basket. The origin is on the
 *  ground under the pivot. */
function buildBikeFront(colour: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const dz = AXLE - HEAD_Z
    for (const sx of [-1, 1]) {
        strut(
            s,
            [sx * 0.05, 0.7, 0.01],
            [sx * 0.05, WHEEL_R, dz],
            0.026,
            colour
        )
    }
    strut(s, [0, 0.66, 0.02], [0, 1.03, -0.07], 0.03, STEEL)
    strut(
        s,
        [-GRIP[0], GRIP[1], GRIP[2] - HEAD_Z],
        [GRIP[0], GRIP[1], GRIP[2] - HEAD_Z],
        0.026,
        STEEL
    )
    for (const sx of [-1, 1]) {
        s.box([sx * 0.25, GRIP[1], GRIP[2] - HEAD_Z], [0.1, 0.04, 0.04], IRON)
    }
    // The basket.
    s.box([0, 0.9, 0.24], [0.32, 0.2, 0.24], WICKER, 0, 0.2)
    s.box([0, 1.001, 0.24], [0.27, 0.004, 0.19], 0x8a6c3e)
    // The front mudguard.
    strut(s, [0, 0.71, dz - 0.14], [0, 0.69, dz + 0.2], 0.03, STEEL)
    return s.build()
}

/** A wheel in the y/z plane (its axle along x), centred on the origin: a
 *  tyre ring and spokes. */
function buildBikeWheel(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const n = 18
    const r = WHEEL_R - 0.02
    for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2
        const a1 = ((i + 1) / n) * Math.PI * 2
        strut(
            s,
            [0, Math.cos(a0) * r, Math.sin(a0) * r],
            [0, Math.cos(a1) * r, Math.sin(a1) * r],
            0.042,
            TYRE
        )
    }
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        strut(
            s,
            [0, 0, 0],
            [0, Math.cos(a) * (r - 0.02), Math.sin(a) * (r - 0.02)],
            0.008,
            STEEL
        )
    }
    s.box([0, 0, 0], [0.09, 0.05, 0.05], STEEL)
    return s.build()
}

/** The two cranks and the pedals, about the x axis through the origin. */
function buildCrank(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    for (const side of [-1, 1]) {
        const x = side * 0.085
        strut(s, [x, 0, 0], [x, 0, side * CRANK], 0.022, STEEL)
        s.box([side * PEDAL_X, 0, side * CRANK], [0.09, 0.02, 0.07], IRON)
    }
    strut(s, [-0.085, 0, 0], [0.085, 0, 0], 0.03, STEEL)
    return s.build()
}

// --- The rider --------------------------------------------------------------------

const THIGH = 0.45
const SHIN = 0.46

/** A leg part: a bar along +y from the origin. */
function buildLimb(length: number, t: number, colour: number, foot = false) {
    const s = new Shapes().place(0, 0, 0)
    s.box([0, length / 2, 0], [t, length, t], colour)
    if (foot) {
        s.box([0, length, 0.06], [t * 0.9, 0.07, 0.22], WHITE)
    }
    return s.build()
}

/** The body, the head, a hat and the arms: hips at `hip`, hands at the two
 *  grips (x = +/- grip[0]). */
function buildRiderTop(hip: V3, grip: V3, legs: V3[] | null) {
    const s = new Shapes().place(0, 0, 0)
    const lean = 0.34
    const len = 0.52
    const chest: V3 = [
        0,
        hip[1] + len * Math.cos(lean),
        hip[2] + len * Math.sin(lean),
    ]
    // The trunk: a bar from the hips to the shoulders.
    strut(s, [0, hip[1] - 0.04, hip[2]], chest, 0.3, SHIRT)
    s.box([0, hip[1], hip[2]], [0.32, 0.16, 0.24], SHORTS)
    const neck: V3 = [0, chest[1] + 0.12, chest[2] + 0.03]
    s.ball([neck[0], neck[1] + 0.1, neck[2]], 0.115, SKIN, {
        segs: 8,
        rings: 5,
    })
    // A sun hat.
    s.tube([neck[0], neck[1] + 0.15, neck[2]], 0.21, 0.2, 0.012, 10, HAT, {
        capTop: true,
        capBottom: true,
    })
    s.tube([neck[0], neck[1] + 0.16, neck[2]], 0.12, 0.1, 0.09, 10, HAT, {
        capTop: true,
    })
    for (const sx of [-1, 1]) {
        const shoulder: V3 = [sx * 0.19, chest[1] - 0.03, chest[2]]
        const hand: V3 = [sx * grip[0], grip[1] + 0.02, grip[2]]
        const elbow: V3 = [
            sx * (0.19 + grip[0]) * 0.56,
            (shoulder[1] + hand[1]) / 2 - 0.08,
            (shoulder[2] + hand[2]) / 2,
        ]
        strut(s, shoulder, elbow, 0.075, SHIRT)
        strut(s, elbow, hand, 0.065, SKIN)
    }
    if (legs) {
        // Legs at rest (the jetski): hip, knee, foot for the left leg.
        for (const sx of [-1, 1]) {
            const p = legs.map((q): V3 => [sx * q[0], q[1], q[2]])
            strut(s, p[0], p[1], 0.13, SHORTS)
            strut(s, p[1], p[2], 0.1, SKIN)
            s.box([p[2][0], p[2][1], p[2][2] + 0.06], [0.1, 0.07, 0.24], WHITE)
        }
    }
    return s.build()
}

// --- The jetski ---------------------------------------------------------------------

function buildJetski(deck: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    // Stations from the stern to the bow: z, half width, keel, deck.
    const st: [number, number, number, number][] = [
        [-1.5, 0.5, -0.1, 0.4],
        [-0.9, 0.58, -0.18, 0.44],
        [0, 0.6, -0.2, 0.5],
        [0.8, 0.5, -0.14, 0.56],
        [1.3, 0.3, 0.02, 0.56],
        [1.62, 0.04, 0.3, 0.5],
    ]
    const rings = st.map(([z, w, keel, top]): V3[] => [
        [0, keel, z],
        [w * 0.75, keel + 0.1, z],
        [w, keel + 0.3, z],
        [w * 0.92, top, z],
        [0, top + 0.05, z],
        [-w * 0.92, top, z],
        [-w, keel + 0.3, z],
        [-w * 0.75, keel + 0.1, z],
    ])
    // The hull is white below the rub rail and coloured above it.
    loft(s, rings, (j) =>
        j === 2 || j === 5 ? IRON : j === 3 || j === 4 ? deck : WHITE
    )
    cap(s, rings[0], WHITE)
    // The seat, the hood with the handlebar and a small screen.
    s.box([0, 0.66, -0.45], [0.36, 0.2, 1.0], DARK, 0, 0.1)
    s.box([0, 0.62, 0.42], [0.5, 0.2, 0.7], deck, 0, 0.12)
    s.quad(
        [-0.22, 0.72, 0.5],
        [0.22, 0.72, 0.5],
        [0.16, 0.9, 0.34],
        [-0.16, 0.9, 0.34],
        GLASS
    )
    return s.build()
}

/** The handlebar of the jetski, about the y axis through the origin. */
function buildJetskiBar(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    strut(s, [0, 0, 0], [0, 0.2, -0.06], 0.05, IRON)
    strut(s, [-0.3, 0.2, -0.06], [0.3, 0.2, -0.06], 0.04, IRON)
    return s.build()
}

// --- The seaplane -------------------------------------------------------------------

/** Places of the parts, in m (the view of the cockpit uses the same). */
const WING_Y = 2.62
const SPAN = 5.4
const FLOAT_X = 1.28
const PROP: V3 = [0, 1.82, 3.08]
/** The dash panel in front of the pilot. */
const DASH: V3 = [0, 1.68, 1.32]

/** A section of the body: a box with cut corners, at z. */
function section(z: number, w: number, low: number, high: number): V3[] {
    const c = Math.min(w, (high - low) / 2) * 0.35
    return [
        [-w + c, low, z],
        [w - c, low, z],
        [w, low + c, z],
        [w, high - c, z],
        [w - c, high, z],
        [-w + c, high, z],
        [-w, high - c, z],
        [-w, low + c, z],
    ]
}

/** The floats, the struts, the wing and the tail: the parts that show in
 *  every view. */
function buildAirframe(trim: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    for (const sx of [-1, 1]) {
        const x = sx * FLOAT_X
        // A float: from the stern to the bow.
        const st: [number, number, number, number][] = [
            [-2.7, 0.1, 0.08, 0.3],
            [-1.6, 0.3, -0.16, 0.36],
            [0.2, 0.36, -0.26, 0.4],
            [1.6, 0.34, -0.22, 0.42],
            [2.5, 0.2, 0.02, 0.42],
            [2.9, 0.03, 0.26, 0.4],
        ]
        const rings = st.map(([z, w, keel, top]): V3[] => [
            [x, keel, z],
            [x + w, keel + 0.2, z],
            [x + w * 0.85, top, z],
            [x - w * 0.85, top, z],
            [x - w, keel + 0.2, z],
        ])
        loft(s, rings, (j) => (j === 2 ? CREAM : WHITE))
        cap(s, rings[0], WHITE)
        // Struts from the float to the body.
        strut(s, [x, 0.4, 1.2], [sx * 0.5, 1.32, 1.3], 0.07, STEEL)
        strut(s, [x, 0.4, -0.9], [sx * 0.5, 1.32, -0.6], 0.07, STEEL)
        strut(s, [x, 0.4, 1.2], [sx * 0.5, 1.32, -0.6], 0.045, STEEL)
        // The wing strut.
        strut(
            s,
            [sx * 0.56, 1.36, 0.5],
            [sx * 2.9, WING_Y - 0.06, 0.95],
            0.07,
            STEEL
        )
        // A half of the wing, a little thinner at the tip.
        const root: V3[] = [
            [sx * 0.0, WING_Y, 1.72],
            [sx * 0.0, WING_Y + 0.17, 1.3],
            [sx * 0.0, WING_Y + 0.1, 0.12],
            [sx * 0.0, WING_Y, 0.12],
        ]
        const tip: V3[] = [
            [sx * SPAN, WING_Y + 0.2, 1.52],
            [sx * SPAN, WING_Y + 0.31, 1.22],
            [sx * SPAN, WING_Y + 0.27, 0.34],
            [sx * SPAN, WING_Y + 0.2, 0.34],
        ]
        loft(s, [root, tip], (j) => (j === 3 ? CREAM : WHITE))
        cap(s, tip, trim)
        s.box([sx * (SPAN - 0.25), WING_Y + 0.27, 0.9], [0.5, 0.02, 1.16], trim)
        // The tail plane.
        s.box([sx * 0.85, 2.02, -3.72], [1.7, 0.07, 0.86], WHITE)
        s.box([sx * 1.56, 2.02, -3.72], [0.3, 0.075, 0.87], trim)
    }
    // The fin and the rudder.
    s.quad(
        [0, 2.0, -3.1],
        [0, 2.0, -4.25],
        [0, 3.42, -4.3],
        [0, 3.3, -3.82],
        WHITE
    )
    s.quad(
        [0.03, 2.9, -3.62],
        [0.03, 2.9, -4.27],
        [0.03, 3.42, -4.3],
        [0.03, 3.3, -3.82],
        trim
    )
    s.quad(
        [-0.03, 2.9, -3.62],
        [-0.03, 2.9, -4.27],
        [-0.03, 3.42, -4.3],
        [-0.03, 3.3, -3.82],
        trim
    )
    return s.build()
}

/** The body with the cabin: hidden in the cockpit view. */
function buildFuselage(trim: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const rings = [
        section(-4.3, 0.07, 1.86, 2.12),
        section(-2.7, 0.3, 1.6, 2.3),
        section(-1.1, 0.56, 1.3, 2.56),
        section(1.0, 0.58, 1.26, 2.6),
        section(1.45, 0.56, 1.26, 2.12),
        section(2.5, 0.48, 1.36, 2.1),
        section(2.92, 0.34, 1.5, 2.04),
    ]
    loft(s, rings, (j) => (j === 2 || j === 6 ? trim : WHITE))
    cap(s, rings[6], DARK)
    cap(s, rings[0], WHITE)
    // The windscreen and the side windows.
    s.quad(
        [-0.5, 2.14, 1.47],
        [0.5, 2.14, 1.47],
        [0.46, 2.58, 1.02],
        [-0.46, 2.58, 1.02],
        GLASS
    )
    for (const sx of [-1, 1]) {
        s.quad(
            [sx * 0.585, 1.86, 0.95],
            [sx * 0.585, 1.86, -0.95],
            [sx * 0.585, 2.42, -0.95],
            [sx * 0.585, 2.42, 0.95],
            GLASS
        )
        s.box([sx * 0.59, 2.14, 0.02], [0.012, 0.58, 0.07], WHITE)
    }
    // The spinner.
    s.tube([PROP[0], PROP[1], PROP[2] - 0.16], 0.16, 0.0, 0.01, 8, trim)
    return s.build()
}

/** What the pilot sees of the plane: the cowl, the dash with three round
 *  instruments, the frame of the windscreen and the yoke. */
function buildCockpit(trim: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    // The cowl in front of the windscreen.
    s.quad(
        [-0.56, 1.9, 1.4],
        [0.56, 1.9, 1.4],
        [0.36, 1.86, 2.9],
        [-0.36, 1.86, 2.9],
        WHITE
    )
    s.quad(
        [-0.2, 1.905, 1.4],
        [0.2, 1.905, 1.4],
        [0.14, 1.865, 2.9],
        [-0.14, 1.865, 2.9],
        trim
    )
    // The dash: a dark panel with a top.
    s.box([DASH[0], DASH[1] - 0.06, DASH[2] + 0.04], [1.12, 0.5, 0.06], DARK)
    s.box([DASH[0], DASH[1] + 0.2, DASH[2] + 0.02], [1.16, 0.04, 0.2], IRON)
    // The frame of the windscreen and the cabin roof.
    for (const sx of [-1, 1]) {
        strut(
            s,
            [sx * 0.56, 1.9, 1.4],
            [sx * 0.5, WING_Y - 0.04, 1.0],
            0.06,
            WHITE
        )
        strut(s, [sx * 0.58, 1.72, 1.3], [sx * 0.58, 1.72, -0.6], 0.07, WHITE)
    }
    s.box([0, WING_Y - 0.03, 0.2], [1.16, 0.03, 1.7], CREAM)
    // The yoke of the pilot (the left seat).
    strut(s, [0.24, 1.6, 1.28], [0.24, 1.66, 1.02], 0.035, IRON)
    strut(s, [0.1, 1.68, 1.0], [0.38, 1.68, 1.0], 0.035, IRON)
    for (const sx of [-1, 1]) {
        strut(
            s,
            [0.24 + sx * 0.14, 1.68, 1.0],
            [0.24 + sx * 0.14, 1.78, 0.98],
            0.035,
            IRON
        )
    }
    return s.build()
}

/** A round instrument, facing -z, centred on the origin. */
function buildGauge(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const n = 16
    const r = 0.085
    for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2
        const a1 = ((i + 1) / n) * Math.PI * 2
        s.tri(
            [0, 0, 0],
            [Math.cos(a0) * r, Math.sin(a0) * r, 0],
            [Math.cos(a1) * r, Math.sin(a1) * r, 0],
            0x0f1214
        )
        strut(
            s,
            [Math.cos(a0) * r, Math.sin(a0) * r, 0],
            [Math.cos(a1) * r, Math.sin(a1) * r, 0],
            0.012,
            STEEL
        )
    }
    // Marks around the face.
    for (let i = 0; i < 10; i++) {
        const a = Math.PI * 0.75 + (i / 9) * Math.PI * 1.5
        s.box(
            [Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, -0.002],
            [0.008, 0.008, 0.002],
            NEEDLE
        )
    }
    return s.build()
}

function buildNeedle(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    s.box([0, 0.03, -0.004], [0.009, 0.075, 0.003], NEEDLE)
    s.box([0, 0, -0.004], [0.02, 0.02, 0.004], STEEL)
    return s.build()
}

/** Two blades about the z axis through the origin. */
function buildProp(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    s.box([0, 0, 0], [0.12, 1.86, 0.03], DARK)
    s.box([0, 0.86, 0], [0.13, 0.14, 0.032], 0xe8c23a)
    s.box([0, -0.86, 0], [0.13, 0.14, 0.032], 0xe8c23a)
    return s.build()
}

// --- Spray and wake -------------------------------------------------------------------

const SPRAY_COUNT = 300
const WAKE_COUNT = 44
const WAKE_STEP = 0.07
const WAKE_LIFE = WAKE_COUNT * WAKE_STEP

interface WaterFx {
    points: THREE.Points
    wake: THREE.Mesh
    /** A new place for the next ride: no old wake. */
    clear(): void
    /** Emit from a hull at (x, z) with this heading. `amount` 0..1,
     *  `speed` in m/s, `turn` in rad/s, `half`: half the distance between
     *  two hulls (0 for one hull). */
    feed(
        dt: number,
        x: number,
        z: number,
        heading: number,
        amount: number,
        speed: number,
        turn: number,
        half: number,
        stern: number
    ): void
    update(dt: number): void
    dispose(): void
}

function createWaterFx(): WaterFx {
    // Spray: a pool of points that fly and fall.
    const pos = new Float32Array(SPRAY_COUNT * 3)
    const col = new Float32Array(SPRAY_COUNT * 4)
    const vel = new Float32Array(SPRAY_COUNT * 3)
    const life = new Float32Array(SPRAY_COUNT)
    const span = new Float32Array(SPRAY_COUNT)
    for (let i = 0; i < SPRAY_COUNT; i++) {
        pos[i * 3 + 1] = -50
        col[i * 4] = 1
        col[i * 4 + 1] = 1
        col[i * 4 + 2] = 1
    }
    const sprayGeo = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(pos, 3)
    const colAttr = new THREE.BufferAttribute(col, 4)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    colAttr.setUsage(THREE.DynamicDrawUsage)
    sprayGeo.setAttribute('position', posAttr)
    sprayGeo.setAttribute('color', colAttr)
    sprayGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
    // A soft round dot.
    const N = 32
    const dot = new Uint8Array(N * N * 4)
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const d = Math.hypot(x - (N - 1) / 2, y - (N - 1) / 2) / (N / 2)
            const a = Math.max(0, 1 - d)
            const o = (y * N + x) * 4
            dot[o] = 255
            dot[o + 1] = 255
            dot[o + 2] = 255
            dot[o + 3] = Math.round(255 * a * a)
        }
    }
    const dotTex = new THREE.DataTexture(dot, N, N, THREE.RGBAFormat)
    dotTex.magFilter = THREE.LinearFilter
    dotTex.minFilter = THREE.LinearFilter
    dotTex.needsUpdate = true
    const sprayMat = new THREE.PointsMaterial({
        map: dotTex,
        size: 0.85,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        color: 0xffffff,
    })
    const points = new THREE.Points(sprayGeo, sprayMat)
    points.frustumCulled = false
    points.renderOrder = 3
    let next = 0
    let debt = 0
    let seed = 1
    // A small, fixed random series: no Math.random in the frame.
    const rnd = (): number => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return seed / 4294967296
    }

    // Wake: a ribbon of the last places of the hull, wider with its age.
    // Three points for each sample: the two edges (clear) and the middle.
    const wPos = new Float32Array(WAKE_COUNT * 3 * 3)
    const wCol = new Float32Array(WAKE_COUNT * 3 * 4).fill(1)
    const index: number[] = []
    for (let i = 0; i + 1 < WAKE_COUNT; i++) {
        const a = i * 3
        index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3)
        index.push(a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    }
    const wakeGeo = new THREE.BufferGeometry()
    const wPosAttr = new THREE.BufferAttribute(wPos, 3)
    const wColAttr = new THREE.BufferAttribute(wCol, 4)
    wPosAttr.setUsage(THREE.DynamicDrawUsage)
    wColAttr.setUsage(THREE.DynamicDrawUsage)
    wakeGeo.setAttribute('position', wPosAttr)
    wakeGeo.setAttribute('color', wColAttr)
    wakeGeo.setIndex(index)
    wakeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
    const wakeMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
    const wake = new THREE.Mesh(wakeGeo, wakeMat)
    wake.frustumCulled = false
    wake.renderOrder = 2
    // The samples of the wake, newest first: x, z, right x, right z, age,
    // strength, half width at the start.
    const wk = new Float32Array(WAKE_COUNT * 7)
    let wakeTimer = 0
    let wakeUsed = 0

    function emit(
        x: number,
        y: number,
        z: number,
        vx: number,
        vy: number,
        vz: number,
        t: number
    ): void {
        const i = next
        next = (next + 1) % SPRAY_COUNT
        pos[i * 3] = x
        pos[i * 3 + 1] = y
        pos[i * 3 + 2] = z
        vel[i * 3] = vx
        vel[i * 3 + 1] = vy
        vel[i * 3 + 2] = vz
        life[i] = t
        span[i] = t
    }

    return {
        points,
        wake,
        clear() {
            wakeUsed = 0
            wakeTimer = 0
        },
        feed(dt, x, z, heading, amount, speed, turn, half, stern) {
            const fx = Math.cos(heading)
            const fz = Math.sin(heading)
            // The right of the heading.
            const rx = -fz
            const rz = fx
            wakeTimer -= dt
            if (wakeTimer <= 0 && speed > 0.8) {
                wakeTimer = WAKE_STEP
                wk.copyWithin(7, 0, (WAKE_COUNT - 1) * 7)
                wk[0] = x - fx * stern
                wk[1] = z - fz * stern
                wk[2] = rx
                wk[3] = rz
                wk[4] = 0
                wk[5] = Math.min(1, 0.25 + amount * 0.9)
                wk[6] = 0.35 + half
                wakeUsed = Math.min(WAKE_COUNT, wakeUsed + 1)
            }
            if (amount <= 0.02) {
                return
            }
            debt += amount * (60 + speed * 11) * dt
            while (debt >= 1) {
                debt -= 1
                const side = rnd() < 0.5 ? -1 : 1
                const hull = half > 0 ? side * half : 0
                if (rnd() < 0.45) {
                    // The tail: up and back from the stern.
                    const back = stern + rnd() * 0.3
                    emit(
                        x - fx * back + rx * (hull + (rnd() - 0.5) * 0.3),
                        0.15,
                        z - fz * back + rz * (hull + (rnd() - 0.5) * 0.3),
                        fx * speed * 0.35 + rx * (rnd() - 0.5) * 1.2,
                        1.2 + amount * (2.2 + rnd() * 2.6),
                        fz * speed * 0.35 + rz * (rnd() - 0.5) * 1.2,
                        0.5 + rnd() * 0.5
                    )
                } else {
                    // The bow wave: out to the sides, more on the outside
                    // of a turn.
                    const out = side * (1.6 + rnd() * 2.4 + side * -turn * 1.5)
                    const at = 0.2 + rnd() * 0.9
                    emit(
                        x + fx * at + rx * (hull + side * 0.4),
                        0.1,
                        z + fz * at + rz * (hull + side * 0.4),
                        fx * speed * 0.6 + rx * out,
                        0.8 + amount * rnd() * 2.2,
                        fz * speed * 0.6 + rz * out,
                        0.35 + rnd() * 0.45
                    )
                }
            }
        },
        update(dt) {
            for (let i = 0; i < SPRAY_COUNT; i++) {
                if (life[i] <= 0) {
                    continue
                }
                life[i] -= dt
                const o = i * 3
                if (life[i] <= 0 || pos[o + 1] < -0.1) {
                    life[i] = 0
                    pos[o + 1] = -50
                    col[i * 4 + 3] = 0
                    continue
                }
                vel[o + 1] -= 9.81 * dt
                const drag = 1 - Math.min(1, 1.6 * dt)
                vel[o] *= drag
                vel[o + 2] *= drag
                pos[o] += vel[o] * dt
                pos[o + 1] += vel[o + 1] * dt
                pos[o + 2] += vel[o + 2] * dt
                col[i * 4 + 3] = 0.9 * Math.min(1, (life[i] / span[i]) * 1.6)
            }
            posAttr.needsUpdate = true
            colAttr.needsUpdate = true

            let live = false
            for (let i = 0; i < WAKE_COUNT; i++) {
                const o = i * 7
                const used = i < wakeUsed
                if (used) {
                    wk[o + 4] += dt
                }
                const age = wk[o + 4]
                const k = used ? Math.max(0, 1 - age / WAKE_LIFE) : 0
                const w = wk[o + 6] + age * 1.5
                const a = i * 9
                wPos[a] = wk[o] - wk[o + 2] * w
                wPos[a + 1] = 0.04
                wPos[a + 2] = wk[o + 1] - wk[o + 3] * w
                wPos[a + 3] = wk[o]
                wPos[a + 4] = 0.04
                wPos[a + 5] = wk[o + 1]
                wPos[a + 6] = wk[o] + wk[o + 2] * w
                wPos[a + 7] = 0.04
                wPos[a + 8] = wk[o + 1] + wk[o + 3] * w
                // The newest sample starts faint, so the ribbon has no hard
                // front edge. The edges are clear.
                const alpha = 0.62 * wk[o + 5] * k * k * Math.min(1, age * 4)
                wCol[i * 12 + 3] = 0
                wCol[i * 12 + 7] = alpha
                wCol[i * 12 + 11] = 0
                if (alpha > 0.004) {
                    live = true
                }
            }
            wake.visible = live
            if (live) {
                wPosAttr.needsUpdate = true
                wColAttr.needsUpdate = true
            }
        },
        dispose() {
            sprayGeo.dispose()
            sprayMat.dispose()
            dotTex.dispose()
            wakeGeo.dispose()
            wakeMat.dispose()
        },
    }
}

// --- The scene ------------------------------------------------------------------------

interface Item {
    kind: string
    pose: VehiclePose
    root: THREE.Group
    range: number
    /** Bike: the fork, the wheels and the crank. Jetski: the handlebar. */
    front?: THREE.Group
    wheels?: THREE.Mesh[]
    crank?: THREE.Mesh
    /** Seaplane. */
    fuselage?: THREE.Mesh
    cockpit?: THREE.Group
    prop?: THREE.Mesh
    disc?: THREE.Mesh
    needles?: THREE.Mesh[]
}

export function createVehicleMeshes(opts: {
    scene: THREE.Scene
    /** Real shadows (the high tier). */
    shadows: boolean
}): VehicleMeshes {
    const group = new THREE.Group()
    group.name = 'vehicles'
    opts.scene.add(group)
    const mat = createShapesMaterial()
    const geos = new Map<string, THREE.BufferGeometry>()
    const geo = (key: string, make: () => THREE.BufferGeometry) => {
        let g = geos.get(key)
        if (!g) {
            g = make()
            geos.set(key, g)
        }
        return g
    }
    const blobGeo = new THREE.PlaneGeometry(1, 1)
    blobGeo.rotateX(-Math.PI / 2)
    const blobMat = new THREE.MeshBasicMaterial({
        color: 0x1c2418,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
    })
    const discGeo = new THREE.CircleGeometry(0.95, 20)
    const discMat = new THREE.MeshBasicMaterial({
        color: 0xdfe6ea,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
    const fx = createWaterFx()
    group.add(fx.wake, fx.points)

    const items: (Item | null)[] = []
    let list: readonly Vehicle[] = []
    let rider = -1
    let seated = false
    let cameraRoll = 0
    let time = 0

    function mesh(g: THREE.BufferGeometry, cast = true): THREE.Mesh {
        const m = new THREE.Mesh(g, mat)
        m.castShadow = opts.shadows && cast
        m.receiveShadow = opts.shadows
        return m
    }

    function blob(root: THREE.Group, w: number, l: number): void {
        if (!opts.shadows) {
            const b = new THREE.Mesh(blobGeo, blobMat)
            b.scale.set(w, 1, l)
            b.position.y = 0.04
            b.renderOrder = 1
            root.add(b)
        }
    }

    // --- The rider: one figure, moved to the vehicle of the player ----------
    const riderRoot = new THREE.Group()
    riderRoot.visible = false
    const bikeTop = mesh(
        geo('rider:bike', () =>
            buildRiderTop([0, SADDLE_AT[1] + 0.06, SADDLE_AT[2]], GRIP, null)
        )
    )
    const skiTop = mesh(
        geo('rider:jetski', () =>
            buildRiderTop(
                [0, 0.84, -0.4],
                [0.3, 0.98, 0.36],
                [
                    [0.2, 0.82, -0.36],
                    [0.3, 0.74, 0.1],
                    [0.34, 0.36, -0.08],
                ]
            )
        )
    )
    const thighGeo = geo('thigh', () => buildLimb(THIGH, 0.13, SHORTS))
    const shinGeo = geo('shin', () => buildLimb(SHIN, 0.1, SKIN, true))
    const legs = [-1, 1].map((side) => {
        const thigh = mesh(thighGeo)
        const shin = mesh(shinGeo)
        riderRoot.add(thigh, shin)
        return { side, thigh, shin }
    })
    riderRoot.add(bikeTop, skiTop)

    function makeBike(pose: VehiclePose): Item {
        const root = new THREE.Group()
        root.rotation.order = 'YXZ'
        const colour = pick(FRAME, pose.variant)
        root.add(mesh(geo(`bike:${colour}`, () => buildBikeFrame(colour))))
        blob(root, 0.5, 1.8)
        const front = new THREE.Group()
        front.position.set(0, 0, HEAD_Z)
        front.add(mesh(geo(`fork:${colour}`, () => buildBikeFront(colour))))
        const wheelGeo = geo('bikeWheel', buildBikeWheel)
        const fw = mesh(wheelGeo)
        fw.position.set(0, WHEEL_R, AXLE - HEAD_Z)
        front.add(fw)
        const rw = mesh(wheelGeo)
        rw.position.set(0, WHEEL_R, -AXLE)
        const crank = mesh(geo('crank', buildCrank))
        crank.position.set(BB[0], BB[1], BB[2])
        root.add(front, rw, crank)
        return {
            kind: 'bike',
            pose,
            root,
            range: 260,
            front,
            wheels: [fw, rw],
            crank,
        }
    }

    function makeJetski(pose: VehiclePose): Item {
        const root = new THREE.Group()
        root.rotation.order = 'YXZ'
        const colour = pick(DECK, pose.variant)
        root.add(mesh(geo(`jetski:${colour}`, () => buildJetski(colour))))
        const front = new THREE.Group()
        front.position.set(0, 0.76, 0.36)
        front.add(mesh(geo('jetskiBar', buildJetskiBar)))
        root.add(front)
        return { kind: 'jetski', pose, root, range: 900, front }
    }

    function makePlane(pose: VehiclePose): Item {
        const root = new THREE.Group()
        root.rotation.order = 'YXZ'
        const trim = pick(PLANE_TRIM, pose.variant)
        root.add(mesh(geo(`airframe:${trim}`, () => buildAirframe(trim))))
        const fuselage = mesh(
            geo(`fuselage:${trim}`, () => buildFuselage(trim))
        )
        const cockpit = new THREE.Group()
        cockpit.add(
            mesh(
                geo(`cockpit:${trim}`, () => buildCockpit(trim)),
                false
            )
        )
        const gaugeGeo = geo('gauge', buildGauge)
        const needleGeo = geo('needle', buildNeedle)
        const needles: THREE.Mesh[] = []
        for (let i = 0; i < 3; i++) {
            const g = new THREE.Group()
            g.position.set(DASH[0] + 0.46 - i * 0.22, DASH[1] + 0.02, DASH[2])
            // The panel leans a little toward the pilot.
            g.rotation.x = 0.12
            const needle = mesh(needleGeo, false)
            g.add(mesh(gaugeGeo, false), needle)
            cockpit.add(g)
            needles.push(needle)
        }
        cockpit.visible = false
        const prop = mesh(geo('prop', buildProp))
        prop.position.set(PROP[0], PROP[1], PROP[2])
        const disc = new THREE.Mesh(discGeo, discMat)
        disc.position.set(PROP[0], PROP[1], PROP[2])
        disc.visible = false
        root.add(fuselage, cockpit, prop, disc)
        return {
            kind: 'plane',
            pose,
            root,
            range: 6000,
            fuselage,
            cockpit,
            prop,
            disc,
            needles,
        }
    }

    function build(v: Vehicle): Item | null {
        const item =
            v.kind === 'bike'
                ? makeBike(v.pose)
                : v.kind === 'jetski'
                  ? makeJetski(v.pose)
                  : v.kind === 'plane'
                    ? makePlane(v.pose)
                    : null
        if (item) {
            group.add(item.root)
        }
        return item
    }

    const up = new THREE.Vector3(0, 1, 0)
    const dir = new THREE.Vector3()

    /** Put a leg part at (y, z) in the plane x = side, along (dy, dz). */
    function limb(
        m: THREE.Mesh,
        x: number,
        y: number,
        z: number,
        dy: number,
        dz: number
    ) {
        m.position.set(x, y, z)
        m.quaternion.setFromUnitVectors(up, dir.set(0, dy, dz).normalize())
    }

    /** The legs of the bike rider follow the pedals. */
    function pedal(crank: number): void {
        const hy = SADDLE_AT[1] + 0.02
        const hz = SADDLE_AT[2] + 0.04
        for (const leg of legs) {
            // The left pedal (+x) is half a turn from the right one.
            const a = crank + (leg.side > 0 ? 0 : Math.PI)
            // The crank mesh turns about x by `crank`: a point (0, 0, r)
            // goes to (0, -r sin, r cos).
            const fy = BB[1] - CRANK * Math.sin(a) + 0.06
            const fz = BB[2] + CRANK * Math.cos(a)
            const ey = fy - hy
            const ez = fz - hz
            const d = Math.min(THIGH + SHIN - 0.01, Math.hypot(ey, ez))
            // The knee is in front of the line from the hip to the foot.
            const along = (d * d + THIGH * THIGH - SHIN * SHIN) / (2 * d)
            const off = Math.sqrt(Math.max(0, THIGH * THIGH - along * along))
            const ux = ey / d
            const uz = ez / d
            const ky = hy + ux * along + uz * off
            const kz = hz + uz * along - ux * off
            const x = leg.side * PEDAL_X
            limb(leg.thigh, x, hy, hz, ky - hy, kz - hz)
            limb(leg.shin, x, ky, kz, fy - ky, fz - kz)
        }
    }

    return {
        group,
        setVehicles(next) {
            list = next
            for (let i = items.length; i < next.length; i++) {
                // A cart has no item here: the renderer draws it.
                items[i] = build(next[i])
            }
        },
        setRider(index, isSeated) {
            if (index !== rider) {
                fx.clear()
            }
            rider = index
            seated = isSeated
        },
        setCameraRoll(roll) {
            cameraRoll = roll
        },
        update(dt, camera) {
            time += dt
            if (cameraRoll !== 0) {
                camera.rotateZ(-cameraRoll)
            }
            let showRider = false
            for (let i = 0; i < items.length; i++) {
                const it = items[i]
                if (!it) {
                    continue
                }
                const p = it.pose
                const root = it.root
                const mine = i === rider
                root.visible =
                    mine ||
                    root.position.distanceToSquared(camera.position) <
                        it.range * it.range
                if (!root.visible) {
                    root.position.set(p.x, p.y, p.z)
                    continue
                }
                // A parked boat moves a little on the water.
                const floats = it.kind !== 'bike'
                const idle = floats && !mine
                const bob = idle ? 0.035 * Math.sin(time * 1.1 + i * 1.7) : 0
                root.position.set(p.x, p.y + bob, p.z)
                root.rotation.set(
                    -p.pitch + (idle ? 0.012 * Math.sin(time * 0.8 + i) : 0),
                    Math.PI / 2 - p.heading,
                    p.roll + (idle ? 0.02 * Math.sin(time * 0.9 + i * 2.3) : 0)
                )
                if (it.kind === 'bike') {
                    const b = p as BikePose
                    it.front!.rotation.y = -b.steer
                    it.wheels![0].rotation.x = b.spin
                    it.wheels![1].rotation.x = b.spin
                    it.crank!.rotation.x = b.crank
                    if (mine && !seated) {
                        showRider = true
                        bikeTop.visible = true
                        skiTop.visible = false
                        for (const leg of legs) {
                            leg.thigh.visible = true
                            leg.shin.visible = true
                        }
                        pedal(b.crank)
                    }
                } else if (it.kind === 'jetski') {
                    const j = p as JetskiPose
                    it.front!.rotation.y = -j.steer
                    if (mine) {
                        fx.feed(
                            dt,
                            p.x,
                            p.z,
                            p.heading,
                            j.spray,
                            list[i].groundSpeed,
                            j.turn,
                            0,
                            1.3
                        )
                        if (!seated) {
                            showRider = true
                            bikeTop.visible = false
                            skiTop.visible = true
                            for (const leg of legs) {
                                leg.thigh.visible = false
                                leg.shin.visible = false
                            }
                        }
                    }
                } else {
                    const a = p as PlanePose
                    const inside = mine && seated
                    it.fuselage!.visible = !inside
                    it.cockpit!.visible = inside
                    const fast = a.engine > 0.12
                    it.prop!.visible = !fast
                    it.disc!.visible = fast
                    it.prop!.rotation.z = a.spin
                    if (inside) {
                        const v = list[i]
                        // Speed (0 to 250 km/h), height (one turn for
                        // 400 m) and power.
                        const span = Math.PI * 1.5
                        // The pilot sees the panel from behind: a positive
                        // turn about z is clockwise for the pilot.
                        it.needles![0].rotation.z =
                            Math.min(1, v.hud.speedKmh / 250) * span -
                            Math.PI * 0.75
                        it.needles![1].rotation.z =
                            (v.hud.altitude / 400) * Math.PI * 2
                        it.needles![2].rotation.z =
                            a.throttle * span - Math.PI * 0.75
                    }
                    if (mine && !a.airborne) {
                        fx.feed(
                            dt,
                            p.x,
                            p.z,
                            p.heading,
                            a.spray,
                            list[i].groundSpeed,
                            0,
                            FLOAT_X,
                            2.4
                        )
                    }
                }
                if (mine && showRider && riderRoot.parent !== root) {
                    root.add(riderRoot)
                }
            }
            riderRoot.visible = showRider
            fx.update(dt)
        },
        dispose() {
            opts.scene.remove(group)
            for (const g of geos.values()) {
                g.dispose()
            }
            blobGeo.dispose()
            blobMat.dispose()
            discGeo.dispose()
            discMat.dispose()
            mat.dispose()
            fx.dispose()
        },
    }
}
