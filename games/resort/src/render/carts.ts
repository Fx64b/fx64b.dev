/*
 * The golf carts: a few moving things, so each cart is its own small group
 * (a body, four wheels and a steering wheel) and not a part of the merged
 * prop meshes. All carts share the geometries and one material.
 *
 * The model is built with its front along +z and its left side along +x;
 * the origin is on the ground under the centre of the cart. The game gives
 * a heading atan2(dz, dx), a pitch (nose up) and a roll (left side up).
 */
import * as THREE from 'three'

import { Shapes, type V3, createShapesMaterial } from './shapes'

/** The pose of one cart, as the game gives it (game/cart.ts CartPose). */
export interface CartPose {
    x: number
    y: number
    z: number
    heading: number
    pitch: number
    roll: number
    steer: number
    spin: number
    variant: number
}

export interface Carts {
    group: THREE.Group
    /** Set the poses. Carts are made on the first call; the number of carts
     *  must not change after that. Does not allocate after the first call. */
    set(poses: readonly CartPose[]): void
    /** Hides the carts that are too far away to matter. */
    update(camera: THREE.Camera): void
    dispose(): void
}

const BODY = [0xfbf8f0, 0xf1e8cf]
const TRIM = 0x3a4043
const SEAT = 0xd9c7a3
const SEAT_DARK = 0xc4b08a
const IRON = 0x34393a
const TYRE = 0x2a2d2e
const ROOF = 0xfdfbf5
const LAMP = 0xfff1c4
const BAG = 0x3f6f8f
const BAG_TRIM = 0x2c4e66
const STEEL = 0xcfd3d4

/** Places of the parts, in m (the game uses the same wheel places). */
const AXLE = 0.83
const HALF_TRACK = 0.5
const WHEEL_R = 0.23
const WHEEL_W = 0.19
/** Centre of the steering wheel, and the tilt of its axis from level (the
 *  angle of the steering column), in rad. */
const STEERING: V3 = [0.28, 1, 0.42]
const STEERING_TILT = 0.66
const STEERING_R = 0.15
/** The steering wheel turns this much for each rad of the front wheels. */
const STEERING_RATIO = 4.5

/** A straight bar between two points, with a square section. */
export function strut(s: Shapes, a: V3, b: V3, t: number, colour: number) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const side = new THREE.Vector3(1, 0, 0)
    if (Math.abs(d.clone().normalize().x) > 0.9) {
        side.set(0, 0, 1)
    }
    const u = new THREE.Vector3().crossVectors(d, side).normalize()
    const w = new THREE.Vector3().crossVectors(d, u).normalize()
    const h = t / 2
    const at = (p: V3, i: number, j: number): V3 => [
        p[0] + (u.x * i + w.x * j) * h,
        p[1] + (u.y * i + w.y * j) * h,
        p[2] + (u.z * i + w.z * j) * h,
    ]
    const ring: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ]
    for (let k = 0; k < 4; k++) {
        const [i0, j0] = ring[k]
        const [i1, j1] = ring[(k + 1) % 4]
        s.quad(
            at(a, i0, j0),
            at(a, i1, j1),
            at(b, i1, j1),
            at(b, i0, j0),
            colour
        )
    }
}

function buildBody(colour: number): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    // The floor pan and the sills.
    s.box([0, 0.3, 0], [1.14, 0.12, 2.28], TRIM)
    s.box([0, 0.41, 0], [1.2, 0.12, 2.3], colour, 0, 0.1)
    // The front: a cowl with a sloped hood, lamps and a bumper.
    s.box([0, 0.6, 0.92], [1.16, 0.28, 0.46], colour, 0, 0.06)
    const hood = (x: number, y: number, z: number): V3 => [x, y, z]
    s.quad(
        hood(-0.58, 0.74, 1.15),
        hood(0.58, 0.74, 1.15),
        hood(0.56, 0.9, 0.66),
        hood(-0.56, 0.9, 0.66),
        colour
    )
    for (const sx of [-1, 1]) {
        s.tri(
            hood(sx * 0.58, 0.74, 1.15),
            hood(sx * 0.58, 0.74, 0.66),
            hood(sx * 0.56, 0.9, 0.66),
            colour
        )
        s.box([sx * 0.36, 0.62, 1.155], [0.2, 0.1, 0.02], LAMP)
    }
    s.quad(
        hood(-0.56, 0.74, 0.66),
        hood(0.56, 0.74, 0.66),
        hood(0.56, 0.9, 0.66),
        hood(-0.56, 0.9, 0.66),
        colour
    )
    s.box([0, 0.36, 1.19], [1.04, 0.1, 0.07], TRIM)
    // The dash, with a dark top.
    s.box([0, 0.88, 0.57], [1.1, 0.06, 0.2], TRIM)
    // The seat base, two seats and two backs.
    s.box([0, 0.58, -0.3], [1.14, 0.3, 0.62], colour, 0, 0.08)
    for (const sx of [-1, 1]) {
        s.box([sx * 0.27, 0.78, -0.26], [0.5, 0.1, 0.5], SEAT, 0, 0.1)
        s.box([sx * 0.27, 1.07, -0.56], [0.5, 0.42, 0.1], SEAT, 0, 0.1)
        s.box([sx * 0.27, 1.07, -0.615], [0.46, 0.38, 0.02], SEAT_DARK)
        strut(s, [sx * 0.5, 0.72, -0.56], [sx * 0.5, 0.9, -0.56], 0.04, IRON)
    }
    // The rear body with the fenders.
    s.box([0, 0.6, -0.84], [1.16, 0.3, 0.5], colour, 0, 0.08)
    s.box([0, 0.36, -1.19], [1.04, 0.1, 0.07], TRIM)
    // The bag rack at the back: a well, a bar and a golf bag with clubs.
    s.box([0, 0.5, -1.06], [0.98, 0.06, 0.24], TRIM)
    for (const sx of [-1, 1]) {
        strut(s, [sx * 0.46, 0.5, -1.16], [sx * 0.46, 1.06, -1.08], 0.04, IRON)
    }
    strut(s, [-0.46, 1.04, -1.08], [0.46, 1.04, -1.08], 0.04, IRON)
    s.tube([0.2, 0.53, -1.04], 0.12, 0.14, 0.86, 9, BAG, { capTop: true })
    s.tube([0.2, 0.58, -1.04], 0.145, 0.145, 0.07, 9, BAG_TRIM)
    s.tube([0.2, 1.3, -1.04], 0.148, 0.148, 0.09, 9, BAG_TRIM)
    s.box([0.2, 0.95, -1.19], [0.16, 0.3, 0.05], BAG_TRIM)
    const clubs: [number, number, number][] = [
        [0.14, -1.0, 0.3],
        [0.25, -1.01, 0.24],
        [0.2, -1.09, 0.2],
        [0.16, -1.07, 0.14],
    ]
    for (const [cx, cz, up] of clubs) {
        s.tube([cx, 1.39, cz], 0.009, 0.009, up, 5, STEEL)
        s.box([cx + 0.02, 1.39 + up, cz], [0.07, 0.035, 0.03], STEEL)
    }
    // The canopy: four posts and a white roof with a dark underside.
    for (const sx of [-1, 1]) {
        strut(s, [sx * 0.56, 0.86, 0.64], [sx * 0.56, 1.9, 0.5], 0.035, IRON)
        strut(s, [sx * 0.56, 0.72, -0.7], [sx * 0.56, 1.9, -0.88], 0.04, IRON)
    }
    s.box([0, 1.94, -0.1], [1.3, 0.07, 2], ROOF, 0, 0.14)
    s.box([0, 1.985, -0.1], [1.16, 0.03, 1.84], ROOF)
    // The steering column.
    strut(
        s,
        [STEERING[0], 0.86, 0.6],
        [STEERING[0], STEERING[1], STEERING[2]],
        0.045,
        IRON
    )
    return s.build()
}

/** A wheel with its axle along x, centred on the origin. */
function buildWheel(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const half = WHEEL_W / 2
    s.tube([0, -half, 0], WHEEL_R, WHEEL_R, WHEEL_W, 14, TYRE, {
        capTop: true,
        capBottom: true,
    })
    // Hub caps on both faces, with a bar that shows the turn.
    for (const side of [-1, 1]) {
        const y = side * (half + 0.004)
        s.tube(
            [0, side > 0 ? half : -half - 0.008, 0],
            0.13,
            0.13,
            0.008,
            12,
            BODY[0],
            {
                capTop: true,
                capBottom: true,
            }
        )
        s.box([0, y, 0], [0.2, 0.012, 0.045], STEEL)
        s.box([0, y, 0], [0.045, 0.012, 0.2], STEEL)
    }
    const geo = s.build()
    geo.rotateZ(Math.PI / 2)
    geo.computeBoundingSphere()
    return geo
}

/** The steering wheel in the x/y plane, centred on the origin. */
function buildSteering(): THREE.BufferGeometry {
    const s = new Shapes().place(0, 0, 0)
    const n = 12
    const r = STEERING_R
    for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2
        const a1 = ((i + 1) / n) * Math.PI * 2
        strut(
            s,
            [Math.cos(a0) * r, Math.sin(a0) * r, 0],
            [Math.cos(a1) * r, Math.sin(a1) * r, 0],
            0.03,
            IRON
        )
    }
    strut(s, [-r, 0, 0], [r, 0, 0], 0.028, IRON)
    strut(s, [0, 0, 0], [0, -r, 0], 0.028, IRON)
    s.box([0, 0, 0], [0.07, 0.07, 0.03], TRIM)
    return s.build()
}

interface CartMesh {
    root: THREE.Group
    frontLeft: THREE.Group
    frontRight: THREE.Group
    wheels: THREE.Mesh[]
    steering: THREE.Mesh
}

export function createCarts(castShadows: boolean, range: number): Carts {
    const group = new THREE.Group()
    group.name = 'carts'
    const mat = createShapesMaterial()
    const bodies = BODY.map((c) => buildBody(c))
    const wheel = buildWheel()
    const steering = buildSteering()
    // Without real shadows a soft dark patch holds the cart on the ground.
    const blobGeo = new THREE.PlaneGeometry(1.7, 2.9)
    blobGeo.rotateX(-Math.PI / 2)
    const blobMat = new THREE.MeshBasicMaterial({
        color: 0x1c2418,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
    })
    const carts: CartMesh[] = []

    function shade(m: THREE.Mesh): THREE.Mesh {
        m.castShadow = castShadows
        m.receiveShadow = castShadows
        return m
    }

    function make(variant: number): CartMesh {
        const root = new THREE.Group()
        root.rotation.order = 'YXZ'
        const body = shade(new THREE.Mesh(bodies[variant < 0.5 ? 0 : 1], mat))
        root.add(body)
        if (!castShadows) {
            const blob = new THREE.Mesh(blobGeo, blobMat)
            blob.position.y = 0.04
            blob.renderOrder = 1
            root.add(blob)
        }
        const wheels: THREE.Mesh[] = []
        const pivots: THREE.Group[] = []
        for (const [sx, sz] of [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
        ]) {
            const pivot = new THREE.Group()
            pivot.position.set(sx * HALF_TRACK, WHEEL_R, sz * AXLE)
            const w = shade(new THREE.Mesh(wheel, mat))
            pivot.add(w)
            root.add(pivot)
            wheels.push(w)
            pivots.push(pivot)
        }
        const column = new THREE.Group()
        column.position.set(STEERING[0], STEERING[1], STEERING[2])
        // The wheel faces the driver: its axis is along the column.
        column.rotation.x = STEERING_TILT
        const sw = new THREE.Mesh(steering, mat)
        column.add(sw)
        root.add(column)
        group.add(root)
        return {
            root,
            frontLeft: pivots[0],
            frontRight: pivots[1],
            wheels,
            steering: sw,
        }
    }

    return {
        group,
        set(poses) {
            for (let i = 0; i < poses.length; i++) {
                const p = poses[i]
                let c = carts[i]
                if (!c) {
                    c = make(p.variant)
                    carts[i] = c
                }
                c.root.position.set(p.x, p.y, p.z)
                // The front of the model (+z) goes to (cos h, sin h).
                c.root.rotation.set(-p.pitch, Math.PI / 2 - p.heading, p.roll)
                c.frontLeft.rotation.y = -p.steer
                c.frontRight.rotation.y = -p.steer
                for (let k = 0; k < 4; k++) {
                    c.wheels[k].rotation.x = p.spin
                }
                c.steering.rotation.z = p.steer * STEERING_RATIO
            }
        },
        update(camera) {
            for (let i = 0; i < carts.length; i++) {
                const root = carts[i].root
                root.visible =
                    root.position.distanceToSquared(camera.position) <
                    range * range
            }
        },
        dispose() {
            for (const b of bodies) {
                b.dispose()
            }
            wheel.dispose()
            steering.dispose()
            blobGeo.dispose()
            blobMat.dispose()
            mat.dispose()
        },
    }
}
