/*
 * The people of the island: citizens and golfers, drawn with instancing.
 *
 * A person has no skeleton mesh. The body is a small set of parts (torso,
 * hips, head, hair or hat, limb pieces, hands and feet), and each kind of
 * part is one InstancedMesh for all people. The pose is procedural: a few
 * joint angles per pose (walk, sit, lie, swing a club, ...), smoothed in
 * time, then one matrix per part. So 40 to 80 people cost about ten draw
 * calls and no skinning.
 *
 * Three levels of detail by distance: all parts; no hands, feet or
 * forearms; a torso, hips, a head and two legs. Nobody is drawn beyond
 * MAX_DISTANCE. Shadows are soft dark discs under the nearer people.
 *
 * The model has its front along +z and its left side along +x.
 */
import * as THREE from 'three'

import {
    BOTTOM,
    FURNITURE,
    GESTURE,
    HAIR,
    HAT,
    type LifeBall,
    PICKUP_TIME,
    POSE,
    PROP,
    PUTT_TIME,
    type Person,
    SWING_TIME,
    TOP,
    WAVE_TIME,
} from '../game/life/types'
import { Shapes, type V3, createShapesMaterial } from './shapes'
import type { Quality } from './terrain'

export interface PeopleStats {
    /** People drawn in each level of detail. */
    near: number
    mid: number
    far: number
    triangles: number
    drawCalls: number
}

export interface PeopleView {
    group: THREE.Group
    /** Pose and place all people for this frame. Does not allocate. */
    update(
        dt: number,
        camera: THREE.PerspectiveCamera,
        people: readonly Person[],
        balls: readonly LifeBall[]
    ): void
    setQuality(quality: Quality): void
    /** Head position of a person (for the speech bubble), into `out`. */
    headOf(person: Person, out: THREE.Vector3): THREE.Vector3
    stats(): PeopleStats
    dispose(): void
}

/** Nobody is drawn beyond this distance, in m. */
export const MAX_DISTANCE = 250

interface Tier {
    /** Full detail within this distance, and for at most this many. */
    nearDistance: number
    nearCount: number
    midDistance: number
    midCount: number
    shadowDistance: number
}

const TIERS: Record<Quality, Tier> = {
    high: {
        nearDistance: 42,
        nearCount: 16,
        midDistance: 110,
        midCount: 26,
        shadowDistance: 80,
    },
    low: {
        nearDistance: 26,
        nearCount: 7,
        midDistance: 70,
        midCount: 12,
        shadowDistance: 45,
    },
}

// --- Body sizes, in m for a person of 1.72 m ----------------------------------

const HIP_Y = 0.92
const WAIST = 0.06
const SHOULDER_Y = 0.43
const SHOULDER_X = 0.185
const NECK_Y = 0.5
const HEAD_Y = 0.14
const HIP_X = 0.085
const THIGH = 0.42
const SHIN = 0.42
const UPPER_ARM = 0.26
const FOREARM = 0.24
const ARM_R = 0.05
const LEG_R = 0.068
const BALL_RADIUS = 0.0214
const SEA = 0

// --- Joint values of a pose -------------------------------------------------------

const PY = 0 // hip height
const PZ = 1 // hips forward
const PP = 2 // pitch of the whole body at the hips (+ forward)
const PR = 3 // roll of the hips
const PT = 4 // turn of the hips
const TP = 5 // torso pitch
const TT = 6 // torso turn
const HY = 7 // head turn (+ to the left)
const HP = 8 // head pitch (+ down)
const LSP = 9 // left shoulder: pitch (+ forward and up)
const LSR = 10 // left shoulder: roll (+ toward +x)
const LE = 11 // left elbow
const RSP = 12
const RSR = 13
const RE = 14
const LHP = 15 // left hip: pitch (+ forward)
const LHR = 16 // left hip: roll (+ toward +x)
const LK = 17 // left knee
const RHP = 18
const RHR = 19
const RK = 20
const CG = 21 // two hands: swing angle about the forward axis
const CP = 22 // two hands: pitch of the arms from the torso
const CC = 23 // two hands: cock of the wrists
const TH = 24 // 0..1: both hands hold one thing (club, rod)
const RIG = 25

/** One InstancedMesh with its write position. */
class Part {
    readonly mesh: THREE.InstancedMesh
    readonly matrices: Float32Array
    readonly colours: Float32Array
    readonly triangles: number
    n = 0

    constructor(
        geo: THREE.BufferGeometry,
        material: THREE.Material,
        readonly capacity: number
    ) {
        this.mesh = new THREE.InstancedMesh(geo, material, capacity)
        this.mesh.frustumCulled = false
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.mesh.setColorAt(0, new THREE.Color(1, 1, 1))
        const colour = this.mesh.instanceColor as THREE.InstancedBufferAttribute
        colour.setUsage(THREE.DynamicDrawUsage)
        this.matrices = this.mesh.instanceMatrix.array as Float32Array
        this.colours = colour.array as Float32Array
        this.triangles = geo.getAttribute('position').count / 3
        this.mesh.count = 0
    }

    put(m: THREE.Matrix4, colour: Float32Array, at: number): void {
        const i = this.n
        if (i >= this.capacity) {
            return
        }
        m.toArray(this.matrices, i * 16)
        const c = i * 3
        this.colours[c] = colour[at]
        this.colours[c + 1] = colour[at + 1]
        this.colours[c + 2] = colour[at + 2]
        this.n = i + 1
    }

    flush(): void {
        this.mesh.count = this.n
        if (this.n > 0) {
            this.mesh.instanceMatrix.needsUpdate = true
            const c = this.mesh.instanceColor
            if (c) {
                c.needsUpdate = true
            }
        }
        this.mesh.visible = this.n > 0
    }
}

// --- Geometry -----------------------------------------------------------------------

const WHITE = 0xffffff

/** A shape lofted through rings of ellipses: [y, rx, rz, z offset]. */
function loft(
    s: Shapes,
    rings: readonly (readonly [number, number, number, number])[],
    segs: number,
    capTop: boolean,
    capBottom: boolean
) {
    const at = (j: number, i: number): { p: V3; n: V3 } => {
        const [y, rx, rz, oz] = rings[j]
        const a = (i / segs) * Math.PI * 2
        const c = Math.cos(a)
        const sn = Math.sin(a)
        return { p: [c * rx, y, sn * rz + oz], n: [c / rx, 0, sn / rz] }
    }
    for (let j = 0; j + 1 < rings.length; j++) {
        for (let i = 0; i < segs; i++) {
            const a = at(j, i)
            const b = at(j, i + 1)
            const c = at(j + 1, i)
            const d = at(j + 1, i + 1)
            s.tri(a.p, c.p, b.p, WHITE, WHITE, WHITE, a.n, c.n, b.n)
            s.tri(b.p, c.p, d.p, WHITE, WHITE, WHITE, b.n, c.n, d.n)
        }
    }
    const cap = (j: number) => {
        const [y, , , oz] = rings[j]
        for (let i = 0; i < segs; i++) {
            s.tri([0, y, oz], at(j, i).p, at(j, i + 1).p, WHITE)
        }
    }
    if (capTop) {
        cap(rings.length - 1)
    }
    if (capBottom) {
        cap(0)
    }
}

function torsoGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    loft(
        s,
        [
            [-0.05, 0.15, 0.1, 0],
            [0.16, 0.162, 0.108, 0.006],
            [0.33, 0.186, 0.108, 0.004],
            [0.44, 0.176, 0.092, 0],
            [0.5, 0.07, 0.062, 0],
        ],
        8,
        true,
        true
    )
    return s.build()
}

function hipsGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    loft(
        s,
        [
            [-0.15, 0.172, 0.118, 0],
            [-0.04, 0.166, 0.114, 0],
            [0.08, 0.132, 0.086, 0],
        ],
        8,
        true,
        true
    )
    return s.build()
}

/** A limb piece from y = 0 down to y = -1, radius 1, with soft ends. */
function limbGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    loft(
        s,
        [
            [-1.04, 0.42, 0.42, 0],
            [-0.98, 0.8, 0.8, 0],
            [-0.5, 0.93, 0.93, 0],
            [0, 0.98, 0.98, 0],
            [0.05, 0.5, 0.5, 0],
        ],
        6,
        true,
        true
    )
    return s.build()
}

const HEAD_R: V3 = [0.094, 0.116, 0.104]

function headGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    s.ball([0, HEAD_Y, 0], HEAD_R, WHITE, { segs: 8, rings: 6 })
    // The neck.
    s.tube([0, -0.03, -0.008], 0.05, 0.046, 0.1, 6, WHITE)
    // Two dark eyes and a small nose: a face that reads from a few metres.
    const eye = 0x1c1614
    for (const sx of [-1, 1]) {
        const x = sx * 0.036
        s.quad(
            [x - 0.011, HEAD_Y + 0.004, 0.099],
            [x + 0.011, HEAD_Y + 0.004, 0.099],
            [x + 0.011, HEAD_Y + 0.032, 0.097],
            [x - 0.011, HEAD_Y + 0.032, 0.097],
            eye
        )
    }
    const shade = 0xd8c8c0
    s.tri(
        [-0.013, HEAD_Y - 0.03, 0.1],
        [0.013, HEAD_Y - 0.03, 0.1],
        [0, HEAD_Y - 0.012, 0.118],
        shade,
        shade,
        WHITE
    )
    return s.build()
}

/**
 * A cap of hair or cloth on the head: from the top down to a line that is
 * `front` rad above the middle at the face and `back` rad at the neck.
 */
function crown(
    s: Shapes,
    grow: number,
    front: number,
    back: number,
    segs: number,
    rings: number,
    lift = 0
) {
    const rx = HEAD_R[0] * grow
    const ry = HEAD_R[1] * grow
    const rz = HEAD_R[2] * grow
    const at = (i: number, j: number): { p: V3; n: V3 } => {
        const a = (i / segs) * Math.PI * 2
        // The line stays high around the face and drops behind the ears.
        const low =
            front + (back - front) * ease(0.42, 0.85, 0.5 - 0.5 * Math.cos(a))
        const lat = Math.PI / 2 - (Math.PI / 2 - low) * (j / rings)
        const cl = Math.cos(lat)
        const nx = Math.sin(a) * cl
        const ny = Math.sin(lat)
        const nz = Math.cos(a) * cl
        return {
            p: [nx * rx, HEAD_Y + lift + ny * ry, nz * rz - 0.004],
            n: [nx, ny, nz],
        }
    }
    for (let j = 0; j < rings; j++) {
        for (let i = 0; i < segs; i++) {
            const a = at(i, j)
            const b = at(i + 1, j)
            const c = at(i, j + 1)
            const d = at(i + 1, j + 1)
            s.tri(a.p, c.p, b.p, WHITE, WHITE, WHITE, a.n, c.n, b.n)
            s.tri(b.p, c.p, d.p, WHITE, WHITE, WHITE, b.n, c.n, d.n)
        }
    }
}

function hairGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    crown(s, 1.07, 0.62, -0.55, 8, 3)
    return s.build()
}

function capGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    crown(s, 1.12, 0.3, 0.12, 8, 3, 0.004)
    // The peak.
    const y = HEAD_Y + 0.045
    const shade = 0xd9d9d9
    s.quad(
        [-0.078, y, 0.09],
        [0.078, y, 0.09],
        [0.06, y - 0.022, 0.2],
        [-0.06, y - 0.022, 0.2],
        shade,
        WHITE
    )
    return s.build()
}

function sunHatGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    crown(s, 1.1, 0.42, 0.42, 8, 2, 0.006)
    // The brim: a wide ring that droops a little.
    const y = HEAD_Y + 0.055
    const segs = 10
    const shade = 0xe2e2e2
    for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2
        const a1 = ((i + 1) / segs) * Math.PI * 2
        const p = (a: number, r: number, h: number): V3 => [
            Math.sin(a) * r,
            h,
            Math.cos(a) * r * 1.06 - 0.004,
        ]
        s.quad(
            p(a0, 0.095, y),
            p(a1, 0.095, y),
            p(a1, 0.235, y - 0.03),
            p(a0, 0.235, y - 0.03),
            WHITE,
            shade
        )
    }
    return s.build()
}

function blobGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    s.ball([0, 0, 0], 1, WHITE, { segs: 6, rings: 4 })
    return s.build()
}

function boxGeometry(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    s.box([0, 0, 0], [1, 1, 1], WHITE, 0, 0.12)
    return s.build()
}

function discGeometry(): THREE.BufferGeometry {
    const segs = 10
    const pos: number[] = []
    for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2
        const a1 = ((i + 1) / segs) * Math.PI * 2
        pos.push(0, 0, 0)
        pos.push(Math.sin(a0), 0, Math.cos(a0))
        pos.push(Math.sin(a1), 0, Math.cos(a1))
    }
    // Dark in the middle and clear at the edge: a soft shadow.
    const col: number[] = []
    for (let i = 0; i < segs; i++) {
        col.push(1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    return geo
}

// --- Poses ----------------------------------------------------------------------------

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

/** A smooth step from 0 at a to 1 at b. */
function ease(a: number, b: number, v: number): number {
    const t = clamp01((v - a) / (b - a))
    return t * t * (3 - 2 * t)
}

/** A value along key points [time, value], with smooth steps between. */
function keys(points: readonly (readonly [number, number])[], t: number) {
    if (t <= points[0][0]) {
        return points[0][1]
    }
    for (let i = 1; i < points.length; i++) {
        if (t <= points[i][0]) {
            const a = points[i - 1]
            const b = points[i]
            return a[1] + (b[1] - a[1]) * ease(a[0], b[0], t)
        }
    }
    return points[points.length - 1][1]
}

const SWING_GAMMA = [
    [0, 0],
    [0.12, 0],
    [0.45, -2.25],
    [0.5, -2.25],
    [0.56, 0],
    [0.74, 2.4],
    [1, 2.5],
] as const
const SWING_COCK = [
    [0, 0],
    [0.15, 0],
    [0.45, -1.35],
    [0.5, -1.35],
    [0.56, 0],
    [0.74, 1.3],
    [1, 1.4],
] as const
const SWING_TURN = [
    [0, 0],
    [0.12, 0],
    [0.45, -0.75],
    [0.5, -0.7],
    [0.56, 0.1],
    [0.76, 1.25],
    [1, 1.3],
] as const
const PUTT_GAMMA = [
    [0, 0],
    [0.2, 0],
    [0.46, -0.2],
    [0.52, -0.2],
    [0.72, 0.3],
    [1, 0.26],
] as const

/** The joint values that the pose of a person asks for, into T. */
function poseTarget(p: Person, T: Float32Array): void {
    T.fill(0)
    const h = p.look.height
    const q = p.quirk * 6.283
    const t = p.poseTime
    T[PY] = HIP_Y
    T[LSR] = 0.07
    T[RSR] = -0.07
    T[LE] = 0.18
    T[RE] = 0.18
    // Breathing and a slow shift of the weight, in each standing pose.
    const breath = 0.012 * Math.sin(t * 1.5 + q)
    const sway = Math.sin(t * 0.31 + q)
    let pose = p.pose
    if (pose === POSE.walk && p.speed < 0.12) {
        pose = POSE.stand
    }
    switch (pose) {
        case POSE.walk: {
            const jog = p.speed > 2.1
            const a = Math.min(1.45, Math.max(0.5, p.speed / 1.35))
            const amp = jog ? 0.62 : 0.46 * Math.sqrt(a)
            const sn = Math.sin(p.stride)
            const cs = Math.cos(p.stride)
            T[LHP] = amp * sn + 0.04
            T[RHP] = -amp * sn + 0.04
            T[LK] = 0.1 + (jog ? 1.3 : 0.85) * amp * Math.max(0, cs) * 1.6
            T[RK] = 0.1 + (jog ? 1.3 : 0.85) * amp * Math.max(0, -cs) * 1.6
            T[LSP] = -amp * 0.8 * sn
            T[RSP] = amp * 0.8 * sn
            T[LE] = jog ? 1.45 : 0.28 + 0.2 * Math.max(0, -sn)
            T[RE] = jog ? 1.45 : 0.28 + 0.2 * Math.max(0, sn)
            T[PY] = HIP_Y - 0.03 + 0.018 * Math.cos(p.stride * 2)
            T[PR] = 0.035 * sn
            T[TT] = -0.11 * sn * a
            T[PT] = 0.06 * sn
            T[TP] = jog ? 0.16 : 0.035
            T[HY] = 0.12 * Math.sin(t * 0.4 + q)
            break
        }
        case POSE.sit:
        case POSE.eat: {
            const low = p.seat < 0.2
            T[PY] = p.seat / h + 0.1
            if (low) {
                // On the ground: legs out, lean back on the hands.
                T[LHP] = 1.38
                T[RHP] = 1.3
                T[LK] = 0.3
                T[RK] = 0.5
                T[TP] = -0.32 + breath
                T[LSP] = -0.6
                T[RSP] = -0.6
                T[LSR] = 0.28
                T[RSR] = -0.28
                T[LE] = 0.05
                T[RE] = 0.05
                T[HP] = 0.1
            } else {
                T[PZ] = -0.06
                T[LHP] = 1.5
                T[RHP] = 1.5
                T[LHR] = 0.06
                T[RHR] = -0.06
                T[LK] = 1.5 + 0.06 * Math.sin(t * 0.7 + q)
                T[RK] = 1.5
                T[TP] = -0.05 + breath
                T[LSP] = 0.5
                T[RSP] = 0.5
                T[LE] = 0.95
                T[RE] = 0.95
            }
            T[HY] = 0.45 * Math.sin(t * 0.21 + q)
            if (pose === POSE.eat) {
                // Forearms on the table; the right hand goes to the mouth.
                const sip = ease(0.55, 0.8, Math.sin(t * 0.8 + q))
                T[TP] = 0.08 + breath
                T[LSP] = 0.75
                T[LE] = 1.25
                T[RSP] = 0.75 + 0.35 * sip
                T[RE] = 1.25 + 1.0 * sip
                T[HP] = 0.12 - 0.1 * sip
                T[HY] = 0.3 * Math.sin(t * 0.33 + q)
            }
            break
        }
        case POSE.lie: {
            T[PP] = -Math.PI / 2
            T[PY] = p.seat / h + 0.105
            T[HP] = -0.12
            T[LHR] = 0.1
            T[RHR] = -0.1
            if (p.quirk > 0.45) {
                // One knee up.
                T[LHP] = 0.95
                T[LK] = 1.75
            }
            if (p.quirk < 0.5) {
                // Hands behind the head.
                T[LSP] = 2.85
                T[RSP] = 2.85
                T[LSR] = 0.75
                T[RSR] = -0.75
                T[LE] = 2.3
                T[RE] = 2.3
            } else {
                T[LSR] = 0.3
                T[RSR] = -0.3
                T[LE] = 0.1
                T[RE] = 0.1
            }
            // On a lounger the back lies on the raised back rest.
            T[TP] = breath * 0.6 + (p.seat > 0.2 ? 0.62 : 0)
            if (p.seat > 0.2) {
                T[HP] = 0.1
            }
            break
        }
        case POSE.swim: {
            const m = Math.sin(t * 1.25 + q)
            T[PY] = HIP_Y + 0.01 * m
            T[LSR] = 0.75 + 0.22 * m
            T[RSR] = -0.75 - 0.22 * Math.sin(t * 1.25 + q + 1.3)
            T[LSP] = 0.3 + 0.2 * Math.sin(t * 1.05 + q)
            T[RSP] = 0.3 + 0.2 * Math.sin(t * 0.95 + q + 2)
            T[LE] = 0.55
            T[RE] = 0.55
            T[TT] = 0.28 * Math.sin(t * 0.55 + q)
            T[HY] = 0.5 * Math.sin(t * 0.27 + q)
            T[PR] = 0.03 * sway
            break
        }
        case POSE.fish: {
            T[TH] = 1
            T[CP] = 1.22 + 0.035 * Math.sin(t * 0.8 + q)
            T[CG] = -0.12
            T[TP] = 0.04 + breath
            T[PR] = 0.03 * sway
            T[LHR] = 0.09
            T[RHR] = -0.09
            T[HP] = 0.12
            T[HY] = 0.1 * Math.sin(t * 0.2 + q)
            break
        }
        case POSE.browse: {
            const reach = ease(0.5, 0.9, Math.sin(t * 0.6 + q))
            T[TP] = 0.2 + 0.05 * Math.sin(t * 0.5 + q)
            T[HP] = 0.32
            T[HY] = 0.5 * Math.sin(t * 0.42 + q)
            T[RSP] = 0.15 + 0.95 * reach
            T[RE] = 0.4 + 0.3 * reach
            T[LSR] = 0.42
            T[LE] = 1.5
            T[PR] = 0.04 * sway
            break
        }
        case POSE.view: {
            T[HY] = 0.55 * Math.sin(t * 0.2 + q)
            T[HP] = -0.07
            T[TP] = -0.03 + breath
            T[PR] = 0.04 * sway
            if (p.quirk < 0.5) {
                // A hand over the eyes, against the sun.
                T[RSP] = 2.0
                T[RSR] = -0.35
                T[RE] = 2.15
                T[LSR] = 0.45
                T[LE] = 1.5
            } else {
                T[LSR] = 0.5
                T[RSR] = -0.5
                T[LE] = 1.55
                T[RE] = 1.55
            }
            break
        }
        case POSE.chat: {
            // Speak and listen in turns.
            const speak = ease(-0.2, 0.3, Math.sin(t * 0.42 + q))
            T[LSP] = 0.1 + speak * (0.3 + 0.3 * Math.sin(t * 2.1 + q))
            T[LE] = 0.4 + speak * (0.95 + 0.35 * Math.sin(t * 2.9 + q))
            T[RSP] = 0.1 + speak * (0.25 + 0.25 * Math.sin(t * 1.7 + q + 2))
            T[RE] = 0.4 + speak * (0.85 + 0.4 * Math.sin(t * 2.3 + q))
            T[HP] = 0.05 * Math.sin(t * 2.6 + q) * (1 - speak)
            T[HY] = 0.2 * Math.sin(t * 0.5 + q)
            T[TP] = breath
            T[PR] = 0.05 * sway
            break
        }
        case POSE.address:
        case POSE.swing: {
            const s = pose === POSE.swing ? clamp01(t / SWING_TIME) : 0
            const turn = keys(SWING_TURN, s)
            T[PY] = HIP_Y - 0.05
            T[LHP] = 0.3
            T[RHP] = 0.3
            T[LK] = 0.42
            T[RK] = 0.42
            T[LHR] = 0.15
            T[RHR] = -0.15
            T[TP] = 0.55 - 0.3 * ease(0.56, 0.8, s)
            T[TT] = turn
            T[PT] = turn * 0.35
            // The eyes stay on the ball, then follow it.
            T[HY] = -turn * 0.8 + ease(0.6, 0.85, s) * (turn * 0.8 + 0.5)
            T[HP] = 0.35 - 0.4 * ease(0.6, 0.85, s)
            T[TH] = 1
            T[CG] =
                keys(SWING_GAMMA, s) +
                (pose === POSE.address ? 0.04 * Math.sin(t * 2.4) : 0)
            T[CP] = 0.8 + 0.25 * Math.abs(keys(SWING_GAMMA, s)) * 0.3
            T[CC] = keys(SWING_COCK, s)
            // The weight moves to the front foot.
            T[PR] = -0.04 * ease(0.52, 0.8, s)
            T[RK] = 0.42 + 0.5 * ease(0.56, 0.8, s)
            break
        }
        case POSE.putt: {
            const s = clamp01(t / PUTT_TIME)
            T[PY] = HIP_Y - 0.03
            T[LHP] = 0.18
            T[RHP] = 0.18
            T[LK] = 0.25
            T[RK] = 0.25
            T[LHR] = 0.1
            T[RHR] = -0.1
            T[TP] = 0.52
            T[HP] = 0.4
            T[HY] = ease(0.8, 1, s) * 0.5
            T[TH] = 1
            T[CG] = keys(PUTT_GAMMA, s)
            T[CP] = 0.66
            break
        }
        case POSE.pickup: {
            const e = Math.sin(Math.PI * clamp01(t / PICKUP_TIME))
            T[PY] = HIP_Y - 0.36 * e
            T[PZ] = -0.1 * e
            T[TP] = 1.2 * e
            T[LHP] = 1.0 * e
            T[RHP] = 0.75 * e
            T[LK] = 1.5 * e
            T[RK] = 1.35 * e
            T[RSP] = 1.4 * e
            T[RE] = 0.15
            T[HP] = 0.2 * e
            break
        }
        default: {
            // Stand: breathe, shift the weight, look around.
            T[TP] = breath
            T[PR] = 0.045 * sway
            T[LHR] = 0.05 + 0.03 * sway
            T[RHR] = -0.05 + 0.03 * sway
            T[HY] =
                0.5 *
                Math.sin(t * 0.23 + q) *
                ease(0.2, 0.9, Math.sin(t * 0.11 + q) + 0.6)
            T[LSP] = 0.03 * Math.sin(t * 0.5 + q)
            T[RSP] = -0.03 * Math.sin(t * 0.5 + q)
        }
    }
    // A gesture on top: a wave, or the hands of a talk.
    if (p.gesture === GESTURE.wave) {
        const g = p.gestureTime
        const e = ease(0, 0.3, g) * (1 - ease(WAVE_TIME - 0.35, WAVE_TIME, g))
        T[RSP] += (2.75 - T[RSP]) * e
        T[RSR] += (-0.45 - T[RSR]) * e
        T[RE] += (0.55 + 0.45 * Math.sin(g * 9) - T[RE]) * e
        T[TH] *= 1 - e
    } else if (p.gesture === GESTURE.talk && pose !== POSE.lie) {
        const g = p.gestureTime
        const e = ease(0, 0.4, g)
        if (T[TH] < 0.5) {
            T[RSP] += (0.5 + 0.2 * Math.sin(g * 3) - T[RSP]) * e
            T[RE] += (1.3 + 0.3 * Math.sin(g * 4.1) - T[RE]) * e
            if (pose !== POSE.sit && pose !== POSE.eat) {
                T[LSP] += (0.25 - T[LSP]) * e
                T[LE] += (1.0 + 0.2 * Math.sin(g * 2.7) - T[LE]) * e
            }
        }
        T[HP] += 0.04 * Math.sin(g * 3.1)
    }
    if (p.looking && pose !== POSE.lie) {
        // The head turns to the point, as far as a neck can.
        let d = Math.atan2(p.lookZ - p.z, p.lookX - p.x) - p.heading
        d -= Math.PI * 2 * Math.floor((d + Math.PI) / (Math.PI * 2))
        // A larger heading is a turn to the right; the head turn counts
        // to the left, on top of the turn of the torso.
        T[HY] = Math.max(-1.25, Math.min(1.25, -d - T[TT]))
        T[HP] = Math.min(T[HP], 0.05)
    }
}

// --- The view -------------------------------------------------------------------------

const TOWELS = [0xf2e6c8, 0x7fc4c0, 0xf0a58a, 0xf3d98a, 0x9fb8e0, 0xe58f8f]
const TRAILS = 3
const TRAIL_POINTS = 28

export function createPeopleView(opts: {
    quality: Quality
    /** The most people that the view draws. */
    capacity: number
    /** The most balls. Default 12. */
    balls?: number
}): PeopleView {
    let tier = TIERS[opts.quality]
    const cap = opts.capacity
    const group = new THREE.Group()
    group.name = 'people'
    const material = createShapesMaterial()
    const shadowMaterial = new THREE.MeshBasicMaterial({
        color: 0x1a2418,
        transparent: true,
        opacity: 0.5,
        vertexColors: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    })
    const ballCount = opts.balls ?? 12
    const torso = new Part(torsoGeometry(), material, cap)
    const hips = new Part(hipsGeometry(), material, cap)
    const limb = new Part(limbGeometry(), material, cap * 8 + 24)
    const head = new Part(headGeometry(), material, cap)
    const hair = new Part(hairGeometry(), material, cap)
    const capPart = new Part(capGeometry(), material, cap)
    const sunHat = new Part(sunHatGeometry(), material, cap)
    const blob = new Part(blobGeometry(), material, cap * 6 + ballCount)
    const box = new Part(boxGeometry(), material, cap)
    const shadow = new Part(discGeometry(), shadowMaterial, cap)
    const parts = [torso, hips, limb, head, hair, capPart, sunHat, blob, box]
    shadow.mesh.renderOrder = 1
    for (const part of parts) {
        group.add(part.mesh)
    }
    group.add(shadow.mesh)

    // Trails of the flying balls: short lines that fade to their end.
    const trailMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
    })
    const trails = Array.from({ length: TRAILS }, () => {
        const geo = new THREE.BufferGeometry()
        const pos = new Float32Array(TRAIL_POINTS * 3)
        const col = new Float32Array(TRAIL_POINTS * 4)
        const posAttr = new THREE.BufferAttribute(pos, 3)
        posAttr.setUsage(THREE.DynamicDrawUsage)
        const colAttr = new THREE.BufferAttribute(col, 4)
        colAttr.setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute('position', posAttr)
        geo.setAttribute('color', colAttr)
        const line = new THREE.Line(geo, trailMaterial)
        line.frustumCulled = false
        line.visible = false
        group.add(line)
        return { line, pos, col, posAttr, colAttr, ball: -1, shot: -1, n: 0 }
    })

    // Per person: the smoothed joint values, and the colours.
    let rigs = new Float32Array(0)
    let rigSet = new Uint8Array(0)
    let colours = new Float32Array(0)
    let coloured = 0
    const C_SKIN = 0
    const C_HAIR = 3
    const C_HAT = 6
    const C_TOP = 9
    const C_BOTTOM = 12
    const C_SHOES = 15
    const C_SLEEVE = 18
    const C_FOREARM = 21
    const C_THIGH = 24
    const C_SHIN = 27
    const C_SIZE = 30
    const fixed = new Float32Array(15)
    const F_WOOD = 0
    const F_STEEL = 3
    const F_WHITE = 6
    const F_TOWEL = 9
    const F_DARK = 12
    const colour = new THREE.Color()
    const setFixed = (at: number, hex: number) => {
        colour.set(hex)
        fixed[at] = colour.r
        fixed[at + 1] = colour.g
        fixed[at + 2] = colour.b
    }
    setFixed(F_WOOD, 0xb08a5a)
    setFixed(F_STEEL, 0xc9cdd0)
    setFixed(F_WHITE, 0xffffff)
    setFixed(F_DARK, 0x2c2f33)

    function ensure(people: readonly Person[]): void {
        const n = people.length
        if (rigs.length < n * RIG) {
            const next = new Float32Array(n * RIG)
            next.set(rigs)
            rigs = next
            const set = new Uint8Array(n)
            set.set(rigSet)
            rigSet = set
            const c = new Float32Array(n * C_SIZE)
            c.set(colours)
            colours = c
        }
        for (; coloured < n; coloured++) {
            const l = people[coloured].look
            const o = coloured * C_SIZE
            const put = (at: number, hex: number) => {
                colour.set(hex)
                colours[o + at] = colour.r
                colours[o + at + 1] = colour.g
                colours[o + at + 2] = colour.b
            }
            put(C_SKIN, l.skin)
            put(C_HAIR, l.hair)
            put(C_HAT, l.hatColour)
            put(C_TOP, l.topStyle === TOP.bare ? l.skin : l.top)
            put(C_BOTTOM, l.bottom)
            put(C_SHOES, l.shoes)
            put(
                C_SLEEVE,
                l.topStyle === TOP.tee || l.topStyle === TOP.long
                    ? l.top
                    : l.skin
            )
            put(C_FOREARM, l.topStyle === TOP.long ? l.top : l.skin)
            put(
                C_THIGH,
                l.bottomStyle === BOTTOM.shorts ||
                    l.bottomStyle === BOTTOM.trousers
                    ? l.bottom
                    : l.skin
            )
            put(C_SHIN, l.bottomStyle === BOTTOM.trousers ? l.bottom : l.skin)
        }
    }

    // Work objects.
    const T = new Float32Array(RIG)
    const root = new THREE.Matrix4()
    const pelvis = new THREE.Matrix4()
    const chest = new THREE.Matrix4()
    const headM = new THREE.Matrix4()
    const joint = new THREE.Matrix4()
    const joint2 = new THREE.Matrix4()
    const local = new THREE.Matrix4()
    const out = new THREE.Matrix4()
    const euler = new THREE.Euler()
    const quat = new THREE.Quaternion()
    const quat2 = new THREE.Quaternion()
    const v = new THREE.Vector3()
    const v2 = new THREE.Vector3()
    const hand = new THREE.Vector3()
    const scale = new THREE.Vector3()
    const ONE = new THREE.Vector3(1, 1, 1)
    const DOWN = new THREE.Vector3(0, -1, 0)
    const forward = new THREE.Vector3()
    const distances = new Float32Array(cap)
    const sorted = new Float32Array(cap)
    const st: PeopleStats = {
        near: 0,
        mid: 0,
        far: 0,
        triangles: 0,
        drawCalls: 0,
    }

    /** local = T(x, y, z) R(euler), then into = parent * local. */
    function frame(
        into: THREE.Matrix4,
        parent: THREE.Matrix4,
        x: number,
        y: number,
        z: number,
        rx: number,
        ry: number,
        rz: number,
        order: THREE.EulerOrder
    ): void {
        euler.set(rx, ry, rz, order)
        quat.setFromEuler(euler)
        local.compose(v.set(x, y, z), quat, ONE)
        into.multiplyMatrices(parent, local)
    }

    /** Draw a part: parent * T(offset) * S(size). */
    function emit(
        part: Part,
        parent: THREE.Matrix4,
        ox: number,
        oy: number,
        oz: number,
        sx: number,
        sy: number,
        sz: number,
        colourSet: Float32Array,
        at: number
    ): void {
        local.makeScale(sx, sy, sz).setPosition(ox, oy, oz)
        out.multiplyMatrices(parent, local)
        part.put(out, colourSet, at)
    }

    /** A thin stick (a limb piece) from a point along a direction, both
     *  in the frame `parent`. */
    function stick(
        parent: THREE.Matrix4,
        from: THREE.Vector3,
        dir: THREE.Vector3,
        length: number,
        radius: number,
        colourSet: Float32Array,
        at: number
    ): void {
        quat.setFromUnitVectors(DOWN, dir)
        local.compose(from, quat, scale.set(radius, length, radius))
        out.multiplyMatrices(parent, local)
        limb.put(out, colourSet, at)
    }

    function drawPerson(
        p: Person,
        i: number,
        lod: number,
        dt: number,
        withShadow: boolean
    ): void {
        const look = p.look
        const h = look.height
        const b = look.build
        const R = rigs
        const o = i * RIG
        const co = i * C_SIZE
        poseTarget(p, T)
        // Smooth the joints; a swing follows its keys closely.
        const fast = p.pose === POSE.swing || p.pose === POSE.putt
        const k = rigSet[i] && dt > 0 ? 1 - Math.exp(-dt * (fast ? 45 : 9)) : 1
        rigSet[i] = 1
        for (let j = 0; j < RIG; j++) {
            R[o + j] += (T[j] - R[o + j]) * k
        }
        // The stride is a phase: do not smooth across its wrap.
        if (p.pose === POSE.walk && p.speed > 0.12) {
            const w = 1 - Math.exp(-dt * 30)
            for (const j of WALK_DIRECT) {
                R[o + j] += (T[j] - R[o + j]) * w
            }
        }

        root.makeRotationY(Math.PI / 2 - p.heading)
        root.scale(scale.set(h, h, h))
        root.setPosition(p.x, p.y, p.z)
        frame(
            pelvis,
            root,
            0,
            R[o + PY],
            R[o + PZ],
            R[o + PP],
            R[o + PT],
            R[o + PR],
            'YXZ'
        )
        frame(chest, pelvis, 0, WAIST, 0, R[o + TP], R[o + TT], 0, 'YXZ')

        if (withShadow) {
            const lying = R[o + PP] < -0.8
            local.makeRotationY(Math.PI / 2 - p.heading)
            local.scale(
                scale.set(
                    (lying ? 0.42 : 0.4) * h * b,
                    1,
                    (lying ? 0.95 : 0.34) * h
                )
            )
            local.setPosition(p.x, p.y + p.seat * (lying ? 1 : 0) + 0.035, p.z)
            shadow.put(local, fixed, F_DARK)
        }
        if (p.furniture === FURNITURE.towel) {
            fixed.set(
                TOWEL_RGB[Math.floor(p.quirk * TOWELS.length) % TOWELS.length],
                F_TOWEL
            )
            local.makeRotationY(Math.PI / 2 - p.heading)
            local.scale(scale.set(0.8, 0.025, 1.95))
            local.setPosition(p.x, p.y + 0.02, p.z - 0)
            box.put(local, fixed, F_TOWEL)
        } else if (p.furniture === FURNITURE.stool) {
            local.makeRotationY(Math.PI / 2 - p.heading)
            local.scale(scale.set(0.36, p.seat, 0.36))
            local.setPosition(p.x, p.y + p.seat / 2, p.z)
            box.put(local, fixed, F_WOOD)
        }

        // Torso and hips.
        const bare = look.topStyle === TOP.bare
        emit(
            torso,
            chest,
            0,
            0,
            0,
            b,
            1,
            b,
            colours,
            co + (bare ? C_SKIN : C_TOP)
        )
        if (look.bottomStyle === BOTTOM.skirt) {
            // Shorter when the person sits: the skirt lies on the legs.
            const long = 2.3 - 1.1 * ease(0.4, 1.2, R[o + LHP])
            emit(
                hips,
                pelvis,
                0,
                0.08 - 0.08 * long,
                0.01,
                b * 1.12,
                long,
                b * 1.25,
                colours,
                co + C_BOTTOM
            )
        } else {
            emit(hips, pelvis, 0, 0, 0, b, 1, b, colours, co + C_BOTTOM)
        }

        // Head, hair and hat.
        frame(headM, chest, 0, NECK_Y, 0, R[o + HP], R[o + HY], 0, 'YXZ')
        if (lod === 2) {
            emit(
                blob,
                headM,
                0,
                HEAD_Y,
                0,
                HEAD_R[0],
                HEAD_R[1],
                HEAD_R[2],
                colours,
                co +
                    (look.hat !== HAT.none
                        ? C_HAT
                        : look.hairStyle === HAIR.bald
                          ? C_SKIN
                          : C_HAIR)
            )
        } else {
            emit(head, headM, 0, 0, 0, 1, 1, 1, colours, co + C_SKIN)
            if (look.hairStyle !== HAIR.bald) {
                emit(hair, headM, 0, 0, 0, 1, 1, 1, colours, co + C_HAIR)
                if (look.hairStyle === HAIR.long) {
                    emit(
                        blob,
                        headM,
                        0,
                        0.055,
                        -0.068,
                        0.088,
                        0.14,
                        0.05,
                        colours,
                        co + C_HAIR
                    )
                } else if (look.hairStyle === HAIR.bun) {
                    emit(
                        blob,
                        headM,
                        0,
                        0.2,
                        -0.095,
                        0.045,
                        0.045,
                        0.045,
                        colours,
                        co + C_HAIR
                    )
                }
            }
            if (look.hat === HAT.cap) {
                emit(capPart, headM, 0, 0, 0, 1, 1, 1, colours, co + C_HAT)
            } else if (look.hat === HAT.sun) {
                emit(sunHat, headM, 0, 0, 0, 1, 1, 1, colours, co + C_HAT)
            }
        }

        // Legs.
        const legR = LEG_R * b
        for (let side = 0; side < 2; side++) {
            const sx = side === 0 ? 1 : -1
            const hp = R[o + (side === 0 ? LHP : RHP)]
            const hr = R[o + (side === 0 ? LHR : RHR)]
            const kn = R[o + (side === 0 ? LK : RK)]
            frame(joint, pelvis, sx * HIP_X * b, -0.02, 0, -hp, 0, hr, 'ZXY')
            if (lod === 2) {
                // One straight piece from the hip to the foot.
                emit(
                    limb,
                    joint,
                    0,
                    0,
                    0,
                    legR,
                    THIGH + SHIN,
                    legR,
                    colours,
                    co + C_THIGH
                )
                continue
            }
            emit(limb, joint, 0, 0, 0, legR, THIGH, legR, colours, co + C_THIGH)
            frame(joint2, joint, 0, -THIGH, 0, kn, 0, 0, 'XYZ')
            emit(
                limb,
                joint2,
                0,
                0,
                0,
                legR * 0.82,
                SHIN,
                legR * 0.82,
                colours,
                co + C_SHIN
            )
            if (lod === 0) {
                emit(
                    blob,
                    joint2,
                    0,
                    -SHIN - 0.035,
                    0.05,
                    0.048,
                    0.04,
                    0.115,
                    colours,
                    co + C_SHOES
                )
            }
        }

        // Arms: by their own angles, or both hands on one thing.
        const two = R[o + TH]
        const armR = ARM_R * b
        const gamma = R[o + CG]
        const pitch = R[o + CP]
        if (two > 0.02) {
            // Where the hands meet, in the frame of the torso.
            euler.set(-pitch, 0, gamma, 'ZXY')
            quat2.setFromEuler(euler)
            hand.set(0, -(UPPER_ARM + FOREARM) * 0.93, 0).applyQuaternion(quat2)
            hand.y += SHOULDER_Y
            hand.z += 0.04
        }
        if (lod < 2) {
            for (let side = 0; side < 2; side++) {
                const sx = side === 0 ? 1 : -1
                const sp = R[o + (side === 0 ? LSP : RSP)]
                const sr = R[o + (side === 0 ? LSR : RSR)]
                let el = R[o + (side === 0 ? LE : RE)]
                euler.set(-sp, 0, sr, 'ZXY')
                quat.setFromEuler(euler)
                if (two > 0.02) {
                    v2.set(
                        hand.x - sx * SHOULDER_X * b,
                        hand.y - SHOULDER_Y,
                        hand.z
                    )
                    v2.normalize()
                    quat2.setFromUnitVectors(DOWN, v2)
                    quat.slerp(quat2, two)
                    el *= 1 - two * 0.9
                }
                local.compose(
                    v.set(sx * SHOULDER_X * b, SHOULDER_Y, 0),
                    quat,
                    ONE
                )
                joint.multiplyMatrices(chest, local)
                if (lod === 1) {
                    emit(
                        limb,
                        joint,
                        0,
                        0,
                        0,
                        armR,
                        UPPER_ARM + FOREARM,
                        armR,
                        colours,
                        co + C_SLEEVE
                    )
                    continue
                }
                emit(
                    limb,
                    joint,
                    0,
                    0,
                    0,
                    armR,
                    UPPER_ARM,
                    armR,
                    colours,
                    co + C_SLEEVE
                )
                frame(joint2, joint, 0, -UPPER_ARM, 0, -el, 0, 0, 'XYZ')
                emit(
                    limb,
                    joint2,
                    0,
                    0,
                    0,
                    armR * 0.84,
                    FOREARM,
                    armR * 0.84,
                    colours,
                    co + C_FOREARM
                )
                emit(
                    blob,
                    joint2,
                    0,
                    -FOREARM - 0.03,
                    0,
                    0.036,
                    0.048,
                    0.04,
                    colours,
                    co + C_SKIN
                )
            }
        }

        // The thing in the hands.
        if (p.prop !== PROP.none && two > 0.5 && lod < 2) {
            if (p.prop === PROP.rod) {
                // Up and out over the water, with a line down to it.
                v2.set(-0.1, 0.52, 0.85).normalize()
                v.copy(hand).addScaledVector(v2, -0.25)
                stick(chest, v, v2, 2.7, 0.011, fixed, F_WOOD)
                v.copy(hand).addScaledVector(v2, 2.45).applyMatrix4(chest)
                const drop = Math.max(0.3, v.y - SEA)
                local.makeScale(0.004, drop, 0.004).setPosition(v.x, v.y, v.z)
                limb.put(local, fixed, F_WHITE)
            } else {
                // A club: along the arms, with the cock of the wrists.
                const putter = p.prop === PROP.putter
                euler.set(
                    -(pitch + (putter ? 0.1 : 0.16)),
                    0,
                    gamma + R[o + CC],
                    'ZXY'
                )
                quat2.setFromEuler(euler)
                v2.set(0, -1, 0).applyQuaternion(quat2)
                const length = putter ? 0.84 : 1.0
                v.copy(hand).addScaledVector(v2, -0.12)
                stick(chest, v, v2, length + 0.12, 0.011, fixed, F_STEEL)
                v.copy(hand).addScaledVector(v2, length)
                local
                    .makeScale(0.03, 0.022, putter ? 0.03 : 0.05)
                    .setPosition(v.x, v.y, v.z)
                out.multiplyMatrices(chest, local)
                blob.put(out, fixed, putter ? F_STEEL : F_DARK)
            }
        }
    }

    const TOWEL_RGB = TOWELS.map((hex) => {
        colour.set(hex)
        return new Float32Array([colour.r, colour.g, colour.b])
    })
    const WALK_DIRECT = [LHP, RHP, LK, RK, LSP, RSP]

    function drawBalls(
        balls: readonly LifeBall[],
        camera: THREE.PerspectiveCamera
    ): void {
        for (const t of trails) {
            if (t.ball >= 0) {
                const b = balls[t.ball]
                if (!b || !b.flying || b.shot !== t.shot) {
                    t.ball = -1
                    t.line.visible = false
                }
            }
        }
        for (let i = 0; i < balls.length; i++) {
            const b = balls[i]
            if (!b.shown) {
                continue
            }
            const d = Math.hypot(
                b.x - camera.position.x,
                b.y - camera.position.y,
                b.z - camera.position.z
            )
            if (d > MAX_DISTANCE * 1.4) {
                continue
            }
            // A ball far away is drawn a little larger, so it stays a dot.
            const r = Math.max(BALL_RADIUS, d * 0.0011)
            local.makeScale(r, r, r).setPosition(b.x, b.y + r, b.z)
            blob.put(local, fixed, F_WHITE)
            if (!b.flying) {
                continue
            }
            let t = trails.find((q) => q.ball === i)
            if (!t) {
                t = trails.find((q) => q.ball < 0)
                if (!t) {
                    continue
                }
                t.ball = i
                t.shot = b.shot
                t.n = 0
            }
            // Shift the old points back and put the new one in front.
            const n = Math.min(t.n + 1, TRAIL_POINTS)
            t.pos.copyWithin(3, 0, (n - 1) * 3)
            t.pos[0] = b.x
            t.pos[1] = b.y + BALL_RADIUS
            t.pos[2] = b.z
            t.n = n
            for (let k = 0; k < TRAIL_POINTS; k++) {
                const j = Math.min(k, n - 1)
                if (k >= n) {
                    t.pos[k * 3] = t.pos[j * 3]
                    t.pos[k * 3 + 1] = t.pos[j * 3 + 1]
                    t.pos[k * 3 + 2] = t.pos[j * 3 + 2]
                }
                t.col[k * 4] = 1
                t.col[k * 4 + 1] = 1
                t.col[k * 4 + 2] = 1
                t.col[k * 4 + 3] = 0.75 * (1 - k / (TRAIL_POINTS - 1))
            }
            t.posAttr.needsUpdate = true
            t.colAttr.needsUpdate = true
            t.line.visible = true
        }
    }

    return {
        group,
        update(dt, camera, people, balls) {
            ensure(people)
            for (const part of parts) {
                part.n = 0
            }
            shadow.n = 0
            st.near = 0
            st.mid = 0
            st.far = 0
            const n = Math.min(people.length, cap)
            const cx = camera.position.x
            const cy = camera.position.y
            const cz = camera.position.z
            camera.getWorldDirection(forward)
            // The widest half angle of the view, with a margin.
            const half = THREE.MathUtils.degToRad(camera.fov / 2)
            const wide = Math.atan(Math.tan(half) * Math.max(1, camera.aspect))
            const cosView = Math.cos(Math.min(1.5, wide + 0.3))
            let seen = 0
            for (let i = 0; i < n; i++) {
                const p = people[i]
                const dx = p.x - cx
                const dy = p.y + 1 - cy
                const dz = p.z - cz
                const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
                let show = p.shown && d < MAX_DISTANCE
                if (show && d > 5) {
                    const along =
                        (dx * forward.x + dy * forward.y + dz * forward.z) / d
                    show = along > cosView
                }
                distances[i] = show ? d : -1
                if (show) {
                    sorted[seen++] = d
                }
            }
            // The nearest people get the most detail.
            sorted.fill(Infinity, seen)
            sorted.sort()
            const nearLimit = Math.min(
                tier.nearDistance,
                seen > tier.nearCount ? sorted[tier.nearCount] : Infinity
            )
            const midLimit = Math.min(
                tier.midDistance,
                seen > tier.nearCount + tier.midCount
                    ? sorted[tier.nearCount + tier.midCount]
                    : Infinity
            )
            const step = dt > 0.1 ? 0.1 : dt
            for (let i = 0; i < n; i++) {
                const d = distances[i]
                if (d < 0) {
                    // Not in view: the next time the pose starts fresh.
                    rigSet[i] = 0
                    continue
                }
                const lod = d < nearLimit ? 0 : d < midLimit ? 1 : 2
                if (lod === 0) {
                    st.near++
                } else if (lod === 1) {
                    st.mid++
                } else {
                    st.far++
                }
                drawPerson(people[i], i, lod, step, d < tier.shadowDistance)
            }
            drawBalls(balls, camera)
            let triangles = 0
            let calls = 0
            for (const part of parts) {
                part.flush()
                triangles += part.n * part.triangles
                calls += part.n > 0 ? 1 : 0
            }
            shadow.flush()
            triangles += shadow.n * shadow.triangles
            calls += shadow.n > 0 ? 1 : 0
            for (const t of trails) {
                calls += t.line.visible ? 1 : 0
            }
            st.triangles = triangles
            st.drawCalls = calls
        },
        setQuality(quality) {
            tier = TIERS[quality]
        },
        headOf(person, target) {
            const h = person.look.height
            const lying = person.pose === POSE.lie
            const sitting = person.pose === POSE.sit || person.pose === POSE.eat
            if (lying) {
                return target.set(
                    person.x - Math.cos(person.heading) * 0.6 * h,
                    person.y + person.seat + 0.45,
                    person.z - Math.sin(person.heading) * 0.6 * h
                )
            }
            const top = sitting ? person.seat + 0.92 * h : 1.78 * h
            return target.set(person.x, person.y + top, person.z)
        },
        stats() {
            return st
        },
        dispose() {
            for (const part of parts) {
                part.mesh.geometry.dispose()
                part.mesh.dispose()
            }
            shadow.mesh.geometry.dispose()
            shadow.mesh.dispose()
            for (const t of trails) {
                t.line.geometry.dispose()
            }
            material.dispose()
            shadowMaterial.dispose()
            trailMaterial.dispose()
            group.removeFromParent()
        },
    }
}
