/*
 * The archery range in 3D: the target faces (classic coloured rings) on
 * straw bosses and wooden stands, the shooting line, the arrows in flight
 * and stuck in the targets or the ground (one instanced mesh), a ring
 * highlight on a hit, and the first-person bow (recurve: a wooden riser,
 * dark limbs, the string, an arrow on the string and the left arm).
 *
 * The game gives the view (eye, yaw, pitch) each frame, the same as for
 * setWalkView, so the bow stays in front of the camera.
 */
import * as THREE from 'three'

import type { TargetGeom } from '../game/archery/flight'
import { ARROW_LENGTH } from '../game/archery/flight'
import { ringOuterRadius } from '../game/archery/scoring'
import type { Vec3 } from '../shared/hole'
import type { ArcheryRange } from '../shared/island'
import { Shapes, type V3, createShapesMaterial } from './shapes'

/** An arrow at rest: the place of its point and its direction (unit). */
export interface StuckArrow {
    tip: Vec3
    dir: Vec3
}

export interface BowPose {
    visible: boolean
    /** Draw 0..1: the string and the arrow move back. */
    draw: number
    /** 0 = bow down at rest, 1 = raised to shoot. */
    raise: number
    /** An arrow is on the string. */
    loaded: boolean
    /** 1 just after a release, falls to 0 (the follow-through). */
    follow: number
}

export interface ArcheryRenderOptions {
    /** Shadows (the high render tier). */
    shadows?: boolean
    /** Draw the straw bosses and the stands. False when the island
     *  already has props there. Default true. */
    bosses?: boolean
}

export interface ArcheryRender {
    /** Add this to the scene. */
    readonly group: THREE.Group
    /** Build the range: faces, bosses, stands and the shooting line. */
    setRange(
        range: ArcheryRange,
        targets: readonly TargetGeom[],
        groundHeight: (x: number, z: number) => number
    ): void
    /** The view of the camera this frame (as setWalkView). */
    setView(eye: Vec3, yaw: number, pitch: number): void
    setBow(pose: BowPose): void
    /** The arrows at rest (in targets and on the ground). */
    setArrows(list: readonly StuckArrow[]): void
    /** The arrow in flight, or null. */
    setFlying(tip: Vec3 | null, dir?: Vec3): void
    /** Light up the ring of a hit for a moment. */
    highlight(target: number, score: number): void
    update(dt: number): void
    dispose(): void
}

const MAX_ARROWS = 48

// Colours.
const WOOD = 0x7a4526
const WOOD_DARK = 0x5a341d
const WOOD_LIGHT = 0xc08a55
const LIMB = 0x2e3238
const LIMB_EDGE = 0x3a3f46
const POCKET = 0x2a2b2e
const STEEL = 0xb8bcc0
const CARBON = 0x2b2d31
const CREST = 0x2f6f9f
const VANE_COCK = 0xf08a3c
const VANE_HEN = 0xf4f1ea
const NOCK = 0xf2a23a
const SKIN = 0xc99a74
const SKIN_DARK = 0xb6845f
const GUARD = 0x3b2a22
const SLEEVE = 0xf2efe8
const STRAW = 0xd9c07a
const STAND = 0x9a7048
const LINE = 0xf7f5ee

/** Ring colours from the centre out (gold, red, blue, black, white). */
export const FACE_COLOURS = [
    '#f2d44a',
    '#d94a3c',
    '#3a9fd6',
    '#2a2a2a',
    '#f3f1ea',
]

/** The face texture: ten rings, the X ring and the lines. */
function createFaceTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') {
        return null
    }
    const size = 512
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const g = c.getContext('2d')
    if (!g) {
        return null
    }
    const r = size / 2
    g.fillStyle = '#efe9dc'
    g.fillRect(0, 0, size, size)
    // From the outside in: white (1-2), black (3-4), blue, red, gold.
    for (let ring = 1; ring <= 10; ring++) {
        const outer = (r * (11 - ring)) / 10
        const zone = 4 - Math.floor((ring - 1) / 2)
        g.beginPath()
        g.arc(r, r, outer - 0.5, 0, Math.PI * 2)
        g.fillStyle = FACE_COLOURS[zone]
        g.fill()
        // The line around the ring: dark on light zones, light on black.
        g.lineWidth = ring === 1 ? 2.5 : 1.2
        g.strokeStyle =
            zone === 3 ? 'rgba(240,236,226,0.85)' : 'rgba(30,30,30,0.6)'
        g.stroke()
    }
    // The X ring.
    g.beginPath()
    g.arc(r, r, r * 0.05, 0, Math.PI * 2)
    g.lineWidth = 1
    g.strokeStyle = 'rgba(30,30,30,0.6)'
    g.stroke()
    // A small cross at the centre.
    g.beginPath()
    g.moveTo(r - 4, r)
    g.lineTo(r + 4, r)
    g.moveTo(r, r - 4)
    g.lineTo(r, r + 4)
    g.lineWidth = 1
    g.stroke()
    // Paper: a light grain.
    const img = g.getImageData(0, 0, size, size)
    const d = img.data
    let seed = 7
    for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 16807) % 2147483647
        const n = (seed / 2147483647 - 0.5) * 10
        d[i] += n
        d[i + 1] += n
        d[i + 2] += n
    }
    g.putImageData(img, 0, 0)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
}

/** One arrow along +y from the point (y = 0) to the nock, then turned so
 *  the point is at the origin and the arrow lies along -z (forward +z). */
export function createArrowGeometry(): THREE.BufferGeometry {
    const s = new Shapes()
    const L = ARROW_LENGTH
    const r = 0.0034
    s.tube([0, 0, 0], 0, r, 0.028, 6, STEEL, {})
    s.tube([0, 0.028, 0], r, r, L - 0.05, 6, CARBON, {})
    // Cresting band in front of the vanes.
    s.tube([0, L - 0.16, 0], r * 1.04, r * 1.04, 0.035, 6, CREST, {})
    s.tube([0, L - 0.022, 0], r * 1.1, r * 1.05, 0.022, 6, NOCK, {
        capTop: true,
    })
    // Three vanes, 120 degrees apart, the cock vane in colour.
    const y0 = L - 0.105
    const y1 = L - 0.03
    for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + Math.PI / 2
        const cx = Math.cos(a)
        const cz = Math.sin(a)
        const h = 0.013
        const col = k === 0 ? VANE_COCK : VANE_HEN
        s.quad(
            [cx * r, y0, cz * r],
            [cx * r, y1, cz * r],
            [cx * (r + h), y1 - 0.008, cz * (r + h)],
            [cx * (r + h * 0.35), y0 + 0.006, cz * (r + h * 0.35)],
            col
        )
    }
    const geo = s.build()
    // +y (toward the nock) becomes -z.
    geo.rotateX(-Math.PI / 2)
    return geo
}

/** A box mesh with a lambert material, for the bow parts. */
function partMaterial(): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ vertexColors: true })
}

// --- The bow (bow space: the grip at the origin, y up the riser, -z toward
// the target, x to the right) --------------------------------------------

/** Lengths of the three segments of a limb, in m. */
const LIMB_SEGS = [0.24, 0.2, 0.12]
/** Where the limbs start on the riser (upper, lower), y in m. */
const LIMB_TOP = 0.35
const LIMB_BOTTOM = -0.3
/** Angles of the limb segments (rad, toward the archer > 0) at brace and
 *  at full draw. The last segment is the recurve. */
const LIMB_BRACE = [0.1, 0.22, -0.7]
const LIMB_DRAWN = [0.2, 0.42, -0.42]
/** The arrow rest, and the nock at brace height, in bow space. */
const REST: Vec3 = { x: 0.013, y: 0.068, z: 0 }
const BRACE_NOCK: Vec3 = { x: 0.013, y: 0.071, z: 0.22 }
/** The grip in camera space at the aim pose, and the anchor (the nock at
 *  full draw, under the chin). */
const GRIP_AIM: Vec3 = { x: -0.155, y: -0.12, z: -0.7 }
const ANCHOR: Vec3 = { x: 0.0, y: -0.085, z: -0.02 }
/** The bow at rest: lower, top forward and canted. */
const GRIP_REST: Vec3 = { x: -0.1, y: -0.38, z: -0.62 }
const REST_TILT = -0.55
const REST_CANT = 0.35

function limbTip(angles: number[], draw: number, upper: boolean): Vec3 {
    let y = upper ? LIMB_TOP : LIMB_BOTTOM
    let z = 0
    let phi = 0
    for (let i = 0; i < 3; i++) {
        phi += angles[i] + (LIMB_DRAWN[i] - LIMB_BRACE[i]) * draw
        y += (upper ? 1 : -1) * LIMB_SEGS[i] * Math.cos(phi)
        z += LIMB_SEGS[i] * Math.sin(phi)
    }
    return { x: 0, y, z }
}

interface Bow {
    root: THREE.Group
    inner: THREE.Group
    upper: THREE.Object3D[]
    lower: THREE.Object3D[]
    string: THREE.Line
    stringPos: THREE.BufferAttribute
    arrow: THREE.Mesh
    dispose(): void
}

function createBow(arrowGeo: THREE.BufferGeometry): Bow {
    const root = new THREE.Group()
    root.name = 'archery-bow'
    const inner = new THREE.Group()
    root.add(inner)
    const mat = partMaterial()
    const disposables: { dispose(): void }[] = [mat]

    // Riser, grip, laminations, limb pockets and the arrow rest.
    const s = new Shapes()
    s.box([0, 0, 0.004], [0.034, 0.115, 0.052], WOOD_DARK, 0, 0.1)
    s.box([0, -0.17, 0], [0.03, 0.23, 0.042], WOOD, 0, 0.08)
    s.box([-0.007, 0.2, 0], [0.02, 0.27, 0.042], WOOD, 0, 0.08)
    s.box([0, -0.17, -0.021], [0.031, 0.23, 0.006], WOOD_LIGHT)
    s.box([-0.007, 0.2, -0.021], [0.021, 0.27, 0.006], WOOD_LIGHT)
    s.box([0.008, 0.066, 0], [0.012, 0.004, 0.024], POCKET)
    s.box([0, LIMB_TOP - 0.01, 0], [0.034, 0.036, 0.046], POCKET)
    s.box([0, LIMB_BOTTOM + 0.01, 0], [0.034, 0.036, 0.046], POCKET)
    // A short stabiliser rod to the front, under the grip.
    s.place(0, -0.09, 0)
    const riserGeo = s.build()
    // The rod: a thin tube along -z.
    const rod = new Shapes()
    rod.tube([0, 0, 0], 0.007, 0.006, 0.26, 8, LIMB, { capTop: true })
    const rodGeo = rod.build()
    rodGeo.rotateX(-Math.PI / 2)
    rodGeo.translate(0, -0.1, -0.02)
    const riser = new THREE.Mesh(riserGeo, mat)
    const rodMesh = new THREE.Mesh(rodGeo, mat)
    inner.add(riser, rodMesh)
    disposables.push(riserGeo, rodGeo)

    // Limbs: three segments each, in a chain of pivots.
    const chain = (upper: boolean): THREE.Object3D[] => {
        const pivots: THREE.Object3D[] = []
        let parent: THREE.Object3D = inner
        let y = upper ? LIMB_TOP : LIMB_BOTTOM
        for (let i = 0; i < 3; i++) {
            const pivot = new THREE.Object3D()
            pivot.position.set(0, y, 0)
            const L = LIMB_SEGS[i]
            const w0 = 0.032 - i * 0.007
            const ls = new Shapes()
            const sign = upper ? 1 : -1
            ls.box([0, (sign * L) / 2, 0], [w0, L, 0.009], LIMB)
            ls.box(
                [0, (sign * L) / 2, -0.0048],
                [w0 * 0.7, L, 0.001],
                LIMB_EDGE
            )
            const g = ls.build()
            disposables.push(g)
            pivot.add(new THREE.Mesh(g, mat))
            parent.add(pivot)
            pivots.push(pivot)
            parent = pivot
            y = sign * L
        }
        return pivots
    }
    const upper = chain(true)
    const lower = chain(false)

    // The string: tip, nock, tip.
    const stringPos = new THREE.BufferAttribute(new Float32Array(9), 3)
    const stringGeo = new THREE.BufferGeometry()
    stringGeo.setAttribute('position', stringPos)
    const stringMat = new THREE.LineBasicMaterial({ color: 0x2c2a28 })
    const string = new THREE.Line(stringGeo, stringMat)
    string.frustumCulled = false
    inner.add(string)
    disposables.push(stringGeo, stringMat)

    // The arrow on the string (the shared arrow geometry).
    const arrowMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
    const arrow = new THREE.Mesh(arrowGeo, arrowMat)
    inner.add(arrow)
    disposables.push(arrowMat)

    // The left arm: hand on the grip, forearm with an arm guard, and the
    // sleeve (mostly behind the near plane).
    const arm = new Shapes()
    const limb = (
        a: Vec3,
        b: Vec3,
        r0: number,
        r1: number,
        colour: number
    ): void => {
        const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z)
        const len = dir.length()
        const part = new Shapes()
        part.tube([0, 0, 0], r0, r1, len, 10, colour, {
            capTop: true,
            capBottom: true,
        })
        const g = part.build()
        g.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                dir.normalize()
            )
        )
        g.translate(a.x, a.y, a.z)
        const p = g.getAttribute('position')
        const n = g.getAttribute('normal')
        const c = g.getAttribute('color')
        for (let i = 0; i < p.count; i++) {
            arm.pos.push(p.getX(i), p.getY(i), p.getZ(i))
            arm.nor.push(n.getX(i), n.getY(i), n.getZ(i))
            arm.col.push(c.getX(i), c.getY(i), c.getZ(i))
        }
        g.dispose()
    }
    const wrist: Vec3 = { x: -0.016, y: -0.03, z: 0.05 }
    const elbow: Vec3 = { x: -0.075, y: -0.13, z: 0.42 }
    const shoulder: Vec3 = { x: -0.12, y: -0.18, z: 0.78 }
    limb(wrist, elbow, 0.026, 0.036, SKIN)
    limb(
        { x: -0.03, y: -0.05, z: 0.13 },
        { x: -0.06, y: -0.1, z: 0.33 },
        0.034,
        0.041,
        GUARD
    )
    limb(elbow, shoulder, 0.042, 0.05, SKIN_DARK)
    limb({ x: -0.1, y: -0.16, z: 0.62 }, shoulder, 0.058, 0.064, SLEEVE)
    // The hand around the grip: palm, fingers in front, thumb on the side.
    arm.ball([-0.006, -0.008, 0.02], [0.029, 0.05, 0.032], SKIN_DARK, {
        segs: 10,
        rings: 6,
        top: SKIN,
    })
    // The fingers round the front of the grip, and the thumb.
    arm.ball([0.0, -0.014, -0.026], [0.024, 0.042, 0.014], SKIN_DARK, {
        segs: 8,
        rings: 5,
        top: SKIN,
    })
    arm.ball([0.02, 0.026, -0.01], [0.011, 0.011, 0.026], SKIN, {
        segs: 8,
        rings: 4,
    })
    const armGeo = arm.build()
    const armMesh = new THREE.Mesh(armGeo, mat)
    inner.add(armMesh)
    disposables.push(armGeo)

    root.traverse((o) => {
        o.frustumCulled = false
        o.castShadow = false
        o.receiveShadow = false
        o.renderOrder = 2
    })

    return {
        root,
        inner,
        upper,
        lower,
        string,
        stringPos,
        arrow,
        dispose() {
            for (const d of disposables) {
                d.dispose()
            }
        },
    }
}

/** A straight beam of square section from a to b (in the placed frame). */
function beam(s: Shapes, a: V3, b: V3, w: number, colour: number): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const u = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0))
    if (u.lengthSq() < 1e-8) {
        u.set(1, 0, 0)
    }
    u.normalize().multiplyScalar(w / 2)
    const v = new THREE.Vector3().crossVectors(u, d).normalize()
    v.multiplyScalar(w / 2)
    const corner = (p: V3, su: number, sv: number): V3 => [
        p[0] + u.x * su + v.x * sv,
        p[1] + u.y * su + v.y * sv,
        p[2] + u.z * su + v.z * sv,
    ]
    const ring: [number, number][] = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
    ]
    for (let i = 0; i < 4; i++) {
        const [u0, v0] = ring[i]
        const [u1, v1] = ring[(i + 1) % 4]
        s.quad(
            corner(a, u0, v0),
            corner(a, u1, v1),
            corner(b, u1, v1),
            corner(b, u0, v0),
            colour
        )
    }
}

// --- The range ------------------------------------------------------------

function buildRange(
    range: ArcheryRange,
    targets: readonly TargetGeom[],
    height: (x: number, z: number) => number,
    bosses: boolean
): { stands: THREE.BufferGeometry; faces: THREE.BufferGeometry } {
    const s = new Shapes()
    if (bosses) {
        for (const t of targets) {
            const c = t.centre
            // Local frame: +z toward the line (the face normal), +x right
            // as seen from the line is -x here... use a turn about y that
            // maps local +z to the normal.
            const rot = Math.atan2(t.nx, t.nz)
            const half = t.bossHalf
            const depth = t.bossDepth
            const g = height(c.x, c.z)
            const bottom = c.y - half
            s.place(c.x, 0, c.z, rot)
            // The boss: one block of pressed straw in a wooden frame (the
            // loose straw bales of the backstop are props of the island).
            s.box(
                [0, c.y, -depth / 2],
                [2 * half, 2 * half, depth],
                STRAW,
                0,
                0.14
            )
            // The frame: a rail on each side and on top.
            for (const fx of [-half - 0.02, half + 0.02]) {
                s.box(
                    [fx, c.y, -depth / 2],
                    [0.04, 2 * half + 0.06, 0.06],
                    STAND
                )
            }
            s.box(
                [0, c.y + half + 0.02, -depth / 2],
                [2 * half + 0.08, 0.04, 0.06],
                STAND
            )
            // A board under the boss, the stand legs and a back leg.
            s.box(
                [0, bottom - 0.05, -depth / 2],
                [2 * half + 0.08, 0.1, depth + 0.08],
                STAND,
                0,
                0.2
            )
            const legH = bottom - 0.1 - g
            if (legH > 0.02) {
                for (const lx of [-half + 0.06, half - 0.06]) {
                    s.box(
                        [lx, g + legH / 2, -0.05],
                        [0.07, legH, 0.07],
                        STAND,
                        0,
                        0.15
                    )
                    s.box(
                        [lx, g + legH / 2, -depth + 0.05],
                        [0.07, legH, 0.07],
                        STAND,
                        0,
                        0.15
                    )
                }
            }
            // A back leg from the top of the boss to the ground.
            const topY = c.y + half
            const backZ = -depth - 0.3
            const gb = height(
                c.x + Math.sin(rot) * backZ,
                c.z + Math.cos(rot) * backZ
            )
            beam(s, [0, topY - 0.05, -depth], [0, gb, backZ], 0.06, STAND)
            // A number plate on top: a small white board.
            s.box([0, topY + 0.13, -0.06], [0.34, 0.22, 0.03], LINE)
            s.box([0, topY + 0.13, -0.08], [0.36, 0.24, 0.01], STAND)
        }
    }
    // The shooting line: a white strip on the grass, following the ground.
    const line = range.shootingLine
    const hx = -Math.sin(range.heading)
    const hz = Math.cos(range.heading)
    const fx = Math.cos(range.heading)
    const fz = Math.sin(range.heading)
    s.place(0, 0, 0)
    const steps = Math.max(2, Math.ceil(range.width / 1.5))
    for (let i = 0; i < steps; i++) {
        const a = -range.width / 2 + (range.width * i) / steps
        const b = -range.width / 2 + (range.width * (i + 1)) / steps
        const p = (u: number, v: number): [number, number, number] => {
            const x = line.x + hx * u + fx * v
            const z = line.z + hz * u + fz * v
            return [x, height(x, z) + 0.03, z]
        }
        s.quad(p(a, -0.05), p(b, -0.05), p(b, 0.05), p(a, 0.05), LINE)
    }
    const stands = s.build()

    // The faces: discs with UVs for the ring texture.
    const pos: number[] = []
    const nor: number[] = []
    const uv: number[] = []
    const segs = 64
    for (const t of targets) {
        const c = t.centre
        const ox = c.x + t.nx * 0.012
        const oz = c.z + t.nz * 0.012
        const at = (a: number, rr: number) => {
            const u = Math.cos(a) * rr
            const v = Math.sin(a) * rr
            pos.push(ox + t.rx * u, c.y + v, oz + t.rz * u)
            nor.push(t.nx, 0, t.nz)
            uv.push(0.5 + (0.5 * u) / t.radius, 0.5 + (0.5 * v) / t.radius)
        }
        for (let i = 0; i < segs; i++) {
            const a0 = (i / segs) * Math.PI * 2
            const a1 = ((i + 1) / segs) * Math.PI * 2
            at(0, 0)
            at(a1, t.radius)
            at(a0, t.radius)
        }
    }
    const faces = new THREE.BufferGeometry()
    faces.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    faces.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    faces.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    faces.computeBoundingSphere()
    return { stands, faces }
}

export function createArcheryRender(
    opts: ArcheryRenderOptions = {}
): ArcheryRender {
    const shadows = opts.shadows ?? false
    const bosses = opts.bosses ?? true
    const group = new THREE.Group()
    group.name = 'archery'

    const arrowGeo = createArrowGeometry()
    const arrowMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
    const arrows = new THREE.InstancedMesh(arrowGeo, arrowMat, MAX_ARROWS)
    arrows.count = 0
    arrows.frustumCulled = false
    arrows.castShadow = shadows
    group.add(arrows)

    const standMat = createShapesMaterial()
    const faceTex = createFaceTexture()
    const faceMat = new THREE.MeshLambertMaterial({
        map: faceTex,
        color: faceTex ? 0xffffff : 0xf2d44a,
        // A little own light: the paper face reads clearly in the shade.
        emissive: faceTex ? 0xffffff : 0x000000,
        emissiveMap: faceTex,
        emissiveIntensity: 0.32,
        side: THREE.DoubleSide,
    })
    let standMesh: THREE.Mesh | null = null
    let faceMesh: THREE.Mesh | null = null
    let geoms: readonly TargetGeom[] = []

    // The ring highlight.
    const glowMat = new THREE.MeshBasicMaterial({
        color: 0xfff6d8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
    })
    let glowGeo: THREE.BufferGeometry | null = null
    const glow = new THREE.Mesh(new THREE.BufferGeometry(), glowMat)
    glow.visible = false
    glow.renderOrder = 1
    group.add(glow)
    let glowT = 0

    const bow = createBow(arrowGeo)
    group.add(bow.root)
    bow.root.visible = false

    const stuck: StuckArrow[] = []
    let flying: { tip: Vec3; dir: Vec3 } | null = null
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const v = new THREE.Vector3()
    const fwd = new THREE.Vector3(0, 0, 1)
    const one = new THREE.Vector3(1, 1, 1)
    const thick = new THREE.Vector3(1.6, 1.6, 1)

    function writeArrows(): void {
        let n = 0
        for (const a of stuck) {
            if (n >= MAX_ARROWS) {
                break
            }
            q.setFromUnitVectors(fwd, v.set(a.dir.x, a.dir.y, a.dir.z))
            m4.compose(v.set(a.tip.x, a.tip.y, a.tip.z), q, one)
            arrows.setMatrixAt(n++, m4)
        }
        if (flying && n < MAX_ARROWS) {
            q.setFromUnitVectors(
                fwd,
                v.set(flying.dir.x, flying.dir.y, flying.dir.z).normalize()
            )
            m4.compose(
                v.set(flying.tip.x, flying.tip.y, flying.tip.z),
                q,
                thick
            )
            arrows.setMatrixAt(n++, m4)
        }
        arrows.count = n
        arrows.instanceMatrix.needsUpdate = true
    }

    const pose: BowPose = {
        visible: false,
        draw: 0,
        raise: 0,
        loaded: true,
        follow: 0,
    }
    const euler = new THREE.Euler(0, 0, 0, 'YXZ')

    function applyBow(): void {
        bow.root.visible = pose.visible
        if (!pose.visible) {
            return
        }
        const r = Math.min(1, Math.max(0, pose.raise))
        const e = r * r * (3 - 2 * r)
        const d = Math.min(1, Math.max(0, pose.draw))
        const f = Math.max(0, pose.follow)
        const inner = bow.inner
        inner.position.set(
            GRIP_REST.x + (GRIP_AIM.x - GRIP_REST.x) * e,
            GRIP_REST.y + (GRIP_AIM.y - GRIP_REST.y) * e - 0.02 * f,
            GRIP_REST.z + (GRIP_AIM.z - GRIP_REST.z) * e - 0.03 * f
        )
        // The follow-through: the bow tips forward after the shot.
        inner.rotation.set(
            REST_TILT * (1 - e) - 0.22 * f,
            0,
            REST_CANT * (1 - e),
            'XYZ'
        )
        // Limbs.
        for (let i = 0; i < 3; i++) {
            const a = LIMB_BRACE[i] + (LIMB_DRAWN[i] - LIMB_BRACE[i]) * d
            bow.upper[i].rotation.x = a
            bow.lower[i].rotation.x = -a
        }
        // The nock: from brace height to the anchor (in bow space at the
        // aim pose).
        const full = {
            x: ANCHOR.x - GRIP_AIM.x,
            y: ANCHOR.y - GRIP_AIM.y,
            z: ANCHOR.z - GRIP_AIM.z,
        }
        const nx = BRACE_NOCK.x + (full.x - BRACE_NOCK.x) * d
        const ny = BRACE_NOCK.y + (full.y - BRACE_NOCK.y) * d
        const nz = BRACE_NOCK.z + (full.z - BRACE_NOCK.z) * d
        const top = limbTip(LIMB_BRACE, d, true)
        const bottom = limbTip(LIMB_BRACE, d, false)
        const sp = bow.stringPos
        sp.setXYZ(0, top.x, top.y, top.z)
        sp.setXYZ(1, nx, ny, nz)
        sp.setXYZ(2, bottom.x, bottom.y, bottom.z)
        sp.needsUpdate = true
        // The arrow: the nock on the string, the shaft over the rest.
        bow.arrow.visible = pose.loaded
        if (pose.loaded) {
            v.set(REST.x - nx, REST.y - ny, REST.z - nz).normalize()
            bow.arrow.quaternion.setFromUnitVectors(fwd, v)
            bow.arrow.position.set(
                nx + v.x * ARROW_LENGTH,
                ny + v.y * ARROW_LENGTH,
                nz + v.z * ARROW_LENGTH
            )
        }
    }

    const api: ArcheryRender = {
        group,
        setRange(range, targets, groundHeight) {
            geoms = targets
            if (standMesh) {
                group.remove(standMesh)
                standMesh.geometry.dispose()
            }
            if (faceMesh) {
                group.remove(faceMesh)
                faceMesh.geometry.dispose()
            }
            const built = buildRange(range, targets, groundHeight, bosses)
            standMesh = new THREE.Mesh(built.stands, standMat)
            standMesh.castShadow = shadows
            standMesh.receiveShadow = shadows
            faceMesh = new THREE.Mesh(built.faces, faceMat)
            faceMesh.receiveShadow = shadows
            group.add(standMesh, faceMesh)
        },
        setView(eye, yaw, pitch) {
            bow.root.position.set(eye.x, eye.y, eye.z)
            euler.set(pitch, -yaw - Math.PI / 2, 0, 'YXZ')
            bow.root.quaternion.setFromEuler(euler)
        },
        setBow(p) {
            pose.visible = p.visible
            pose.draw = p.draw
            pose.raise = p.raise
            pose.loaded = p.loaded
            pose.follow = p.follow
            applyBow()
        },
        setArrows(list) {
            stuck.length = 0
            for (const a of list) {
                stuck.push(a)
            }
            writeArrows()
        },
        setFlying(tip, dir) {
            flying = tip && dir ? { tip, dir } : null
            writeArrows()
        },
        highlight(target, score) {
            const t = geoms[target]
            if (!t || score < 1) {
                return
            }
            const outer = ringOuterRadius(score, t.radius)
            const inner = score >= 10 ? 0 : ringOuterRadius(score + 1, t.radius)
            glowGeo?.dispose()
            glowGeo = new THREE.RingGeometry(inner, outer, 64, 1)
            glow.geometry = glowGeo
            const c = t.centre
            glow.position.set(c.x + t.nx * 0.02, c.y, c.z + t.nz * 0.02)
            glow.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 0, 1),
                new THREE.Vector3(t.nx, 0, t.nz)
            )
            glow.visible = true
            glowT = 0
            glowMat.opacity = 0
        },
        update(dt) {
            if (glow.visible) {
                glowT += dt
                // Two soft pulses, then gone.
                const life = 2.2
                if (glowT >= life) {
                    glow.visible = false
                } else {
                    const k = glowT / life
                    glowMat.opacity =
                        0.42 * (1 - k) * (0.6 + 0.4 * Math.cos(glowT * 7))
                }
            }
        },
        dispose() {
            bow.dispose()
            arrowGeo.dispose()
            arrowMat.dispose()
            arrows.dispose()
            standMat.dispose()
            faceMat.dispose()
            faceTex?.dispose()
            standMesh?.geometry.dispose()
            faceMesh?.geometry.dispose()
            glowGeo?.dispose()
            glow.geometry.dispose()
            glowMat.dispose()
            group.removeFromParent()
        },
    }
    return api
}
