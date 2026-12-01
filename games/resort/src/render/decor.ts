/*
 * Decoration: a few shrubs and rocks along the tree lines, wildflowers in
 * the deep rough, reeds at the ponds, a bench and a ball washer by the tee
 * and small yardage posts beside the fairway.
 *
 * It is only for the eye: the physics does not know about any of it. So
 * everything is small, stands off the fairway, green and tee and away from
 * the line of play, and is sparse. The places come from a hash of the hole
 * seed, so a hole always looks the same.
 */
import * as THREE from 'three'

import { type HoleData, SURFACE_IDS, type Vec2 } from '../shared/hole'
import type { HeightSampler } from './height'
import { mulberry32 } from './noise'
import type { Quality } from './terrain'
import {
    type FoliageSpot,
    buildShrubGeometry,
    createFoliageMaterial,
    writeInstance,
} from './trees'

export interface Decor {
    group: THREE.Group
    dispose(): void
}

/** Where things were put in the last hole, for the dev page. */
export const decorPlaces: Record<string, Vec2[]> = {}

const ROUGH = SURFACE_IDS.indexOf('rough')
const FIRST_CUT = SURFACE_IDS.indexOf('firstCut')
const FAIRWAY = SURFACE_IDS.indexOf('fairway')
const GREEN = SURFACE_IDS.indexOf('green')
const OUTSIDE = -1

const YARD = 0.9144

function hashString(text: string): number {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return h >>> 0
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t =
        len2 > 0
            ? Math.min(
                  1,
                  Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)
              )
            : 0
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** Vertex-coloured boxes and posts merged into one geometry. */
export class Builder {
    private pos: number[] = []
    private col: number[] = []
    private readonly m = new THREE.Matrix4()
    private readonly v = new THREE.Vector3()
    private readonly c = new THREE.Color()

    add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, colour: number) {
        const g = geo.index ? geo.toNonIndexed() : geo
        const p = g.attributes.position
        this.c.set(colour)
        for (let i = 0; i < p.count; i++) {
            this.v.fromBufferAttribute(p, i).applyMatrix4(matrix)
            this.pos.push(this.v.x, this.v.y, this.v.z)
            this.col.push(this.c.r, this.c.g, this.c.b)
        }
        if (g !== geo) {
            g.dispose()
        }
        geo.dispose()
    }

    /** A box at a place relative to an origin that is turned about y. */
    box(
        origin: THREE.Vector3,
        turn: number,
        at: [number, number, number],
        size: [number, number, number],
        colour: number
    ) {
        this.m
            .makeRotationY(turn)
            .setPosition(origin)
            .multiply(new THREE.Matrix4().makeTranslation(at[0], at[1], at[2]))
        this.add(
            new THREE.BoxGeometry(size[0], size[1], size[2]),
            this.m,
            colour
        )
    }

    post(
        origin: THREE.Vector3,
        at: [number, number, number],
        radius: number,
        height: number,
        colour: number
    ) {
        this.m.makeTranslation(
            origin.x + at[0],
            origin.y + at[1] + height / 2,
            origin.z + at[2]
        )
        this.add(
            new THREE.CylinderGeometry(radius, radius, height, 10),
            this.m,
            colour
        )
    }

    get empty(): boolean {
        return this.pos.length === 0
    }

    build(): THREE.BufferGeometry {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(this.pos, 3)
        )
        geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
        geo.computeVertexNormals()
        return geo
    }
}

/** A rounded boulder with smooth normals and a little colour variation. */
export function rockGeometry(detail: number): THREE.BufferGeometry {
    const base = new THREE.IcosahedronGeometry(1, detail)
    const p = base.attributes.position
    const col: number[] = []
    const nor: number[] = []
    const n = new THREE.Vector3()
    const shape = (x: number, y: number, z: number) =>
        1 +
        0.13 * Math.sin(2.3 * x + 1.1) * Math.sin(2.9 * z + 0.4) +
        0.1 * Math.sin(3.7 * y + 2.2 * x) +
        0.06 * Math.sin(6.1 * z + 4.3 * y)
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i)
        const y = p.getY(i)
        const z = p.getZ(i)
        const d = shape(x, y, z)
        // Flat underneath, a little flat on top.
        const py = Math.max(-0.25, y * d * 0.72)
        p.setXYZ(i, x * d, py, z * d)
        n.set(x, y * 1.5 + 0.15, z).normalize()
        nor.push(n.x, n.y, n.z)
        const k = 0.86 + 0.14 * Math.sin(5 * x + 3 * z) + 0.12 * y
        col.push(k, k, k)
    }
    base.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    base.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return base
}

/** A flower on a short stem: a small head of six petals, a yellow eye. */
export function flowerGeometry(): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    const nor: number[] = []
    const stem = [0.2, 0.36, 0.14]
    const w = 0.09
    // Two crossed slivers for the stem.
    for (const [dx, dz] of [
        [1, 0],
        [0, 1],
    ]) {
        pos.push(-dx * w, 0, -dz * w, dx * w, 0, dz * w, 0, 1, 0)
        for (let k = 0; k < 3; k++) {
            col.push(stem[0], stem[1], stem[2])
            nor.push(0, 1, 0)
        }
    }
    const r = 0.5
    for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2
        const a1 = ((i + 1) / 6) * Math.PI * 2
        pos.push(
            0,
            1.03,
            0,
            Math.cos(a1) * r,
            0.98,
            Math.sin(a1) * r,
            Math.cos(a0) * r,
            0.98,
            Math.sin(a0) * r
        )
        // The eye is yellow whatever the petal colour: more than 1 marks it
        // for the shader.
        col.push(2, 2, 2, 1, 1, 1, 1, 1, 1)
        for (let k = 0; k < 3; k++) {
            nor.push(0, 1, 0)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    return geo
}

/** A tuft of longer grass: a few blades that lean out from one foot. */
function tuftGeometry(): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    const nor: number[] = []
    const low = new THREE.Color(0x446a2c)
    const high = new THREE.Color(0x6b9040)
    const blades = 5
    for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.4
        const out = 0.25 + (0.5 * ((i * 37) % 10)) / 10
        const h = 0.6 + (0.4 * ((i * 53) % 10)) / 10
        const cx = Math.cos(a)
        const cz = Math.sin(a)
        // Across the blade.
        const wx = -cz * 0.09
        const wz = cx * 0.09
        const fx = cx * 0.12
        const fz = cz * 0.12
        pos.push(
            fx - wx,
            0,
            fz - wz,
            fx + wx,
            0,
            fz + wz,
            cx * (0.12 + out),
            h,
            cz * (0.12 + out)
        )
        col.push(low.r, low.g, low.b, low.r, low.g, low.b)
        col.push(high.r, high.g, high.b)
        for (let k = 0; k < 3; k++) {
            nor.push(0, 1, 0)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    return geo
}

/** A reed: a thin, tapering leaf that bends over a little. */
export function reedGeometry(): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    const nor: number[] = []
    const low = new THREE.Color(0x5a7a34)
    const high = new THREE.Color(0xb9b66c)
    const c = new THREE.Color()
    const steps = 4
    const at = (i: number) => {
        const t = i / steps
        return {
            y: t,
            bend: 0.22 * t * t,
            w: 0.5 * (1 - t * t * 0.92),
            t,
        }
    }
    const push = (x: number, s: ReturnType<typeof at>) => {
        pos.push(x * s.w, s.y, s.bend)
        c.copy(low).lerp(high, s.t * s.t)
        col.push(c.r, c.g, c.b)
        // Lit like the ground, whichever way the leaf turns.
        nor.push(0, 1, 0)
    }
    for (let i = 0; i < steps; i++) {
        const a = at(i)
        const b = at(i + 1)
        push(-1, a)
        push(1, a)
        push(1, b)
        push(-1, a)
        push(1, b)
        push(-1, b)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    return geo
}

/**
 * Small plants: they sway a little, and shrink to nothing over a band of
 * distance, so they never turn into flickering specks far away.
 */
export function plantMaterial(
    time: { value: number },
    fadeStart: number,
    fadeEnd: number,
    sway: number
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nuniform float uTime;\nvarying float vEye;'
            )
            .replace(
                '#include <color_vertex>',
                /* glsl */ `#include <color_vertex>
                vEye = step(1.5, color.r);`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `#include <begin_vertex>
                #ifdef USE_INSTANCING
                {
                    vec3 fwRoot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
                    float fwFade = 1.0 - smoothstep(${fadeStart.toFixed(1)}, ${fadeEnd.toFixed(1)}, distance(fwRoot, cameraPosition));
                    float ph = fwRoot.x * 1.7 + fwRoot.z * 1.3;
                    float sw = sin(uTime * 1.3 + ph) + 0.5 * sin(uTime * 2.9 + ph * 1.9);
                    transformed.x += sw * transformed.y * transformed.y * ${sway.toFixed(3)};
                    transformed *= fwFade;
                }
                #endif`
            )
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying float vEye;'
            )
            .replace(
                '#include <normal_fragment_begin>',
                /* glsl */ `#include <normal_fragment_begin>
                // A thin leaf is lit the same from both sides, like the
                // ground it stands on.
                normal = normalize(vNormal);`
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
                // The eye of a flower.
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.6, 0.08), smoothstep(0.35, 0.6, vEye));`
            )
    }
    mat.customProgramCacheKey = () => `fw-plant-${fadeStart}-${fadeEnd}-${sway}`
    return mat
}

/** What to leave out for a hole that lies in the island: the island has
 *  its own shrubs, flowers, reeds and tee furniture. */
export interface DecorOptions {
    /** Only the yardage posts and the tufts of long grass. */
    golfOnly?: boolean
    /** False where nothing may stand (sand, rock, paths, buildings). */
    allow?: (x: number, z: number) => boolean
}

export function createDecor(
    hole: HoleData,
    ground: HeightSampler,
    quality: Quality,
    time: { value: number },
    noise: THREE.Texture,
    castShadows: boolean,
    coverage: boolean,
    opts: DecorOptions = {}
): Decor {
    const golfOnly = opts.golfOnly === true
    const allow = opts.allow ?? (() => true)
    const group = new THREE.Group()
    for (const k of Object.keys(decorPlaces)) {
        delete decorPlaces[k]
    }
    const note = (kind: string, x: number, z: number) => {
        ;(decorPlaces[kind] ??= []).push({ x, z })
    }
    const disposables: { dispose(): void }[] = []
    const keep = <T extends { dispose(): void }>(x: T): T => {
        disposables.push(x)
        return x
    }
    const high = quality === 'high'
    const seed = hashString(`${hole.seed}#${hole.version}`)
    const stream = (id: number) => mulberry32(seed ^ Math.imul(id, 2654435761))

    const sf = hole.surfaces
    const b = hole.bounds
    const surf = (x: number, z: number): number => {
        const c = Math.floor((x - sf.originX) / sf.cellSize)
        const r = Math.floor((z - sf.originZ) / sf.cellSize)
        if (c < 0 || r < 0 || c >= sf.cols || r >= sf.rows) {
            return OUTSIDE
        }
        return sf.data[r * sf.cols + c]
    }
    const inBounds = (x: number, z: number, margin: number) =>
        x > b.minX + margin &&
        x < b.maxX - margin &&
        z > b.minZ + margin &&
        z < b.maxZ - margin
    /** Rough at the point and all around it. */
    const deepRough = (x: number, z: number, r: number) => {
        if (surf(x, z) !== ROUGH || !allow(x, z)) {
            return false
        }
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2
            if (surf(x + Math.cos(a) * r, z + Math.sin(a) * r) !== ROUGH) {
                return false
            }
        }
        return true
    }
    // The line of play: tee, centre line, pin.
    const line: Vec2[] = [hole.tee, ...hole.centerline, hole.pin]
    const offLine = (x: number, z: number) => {
        let d = Infinity
        const p = { x, z }
        for (let i = 1; i < line.length; i++) {
            d = Math.min(d, distToSegment(p, line[i - 1], line[i]))
        }
        return d
    }
    const nearTrunk = (x: number, z: number, r: number) =>
        hole.trees.some((t) => Math.hypot(t.x - x, t.z - z) < r)

    const m4 = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    const posv = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const lean = new THREE.Vector3()
    const quat2 = new THREE.Quaternion()
    const tint = new THREE.Color()

    // --- Shrubs and rocks beside the trees, where the rough is deep.
    if (!golfOnly) {
        const rnd = stream(1)
        const shrubs: FoliageSpot[][] = [[], []]
        const rocks: { x: number; z: number; s: number }[] = []
        const maxShrubs = high ? 30 : 7
        const maxRocks = high ? 22 : 6
        let nShrubs = 0
        for (const t of hole.trees) {
            const pick = rnd()
            const a = rnd() * Math.PI * 2
            const d = t.radius * 0.5 + 1.2 + rnd() * 2.6
            const size = rnd()
            // One kind on the low tier: one draw call less.
            const variant = rnd() < 0.5 || !high ? 0 : 1
            const x = t.x + Math.cos(a) * d
            const z = t.z + Math.sin(a) * d
            if (pick > 0.2) {
                continue
            }
            if (
                !inBounds(x, z, 2) ||
                !deepRough(x, z, 5) ||
                offLine(x, z) < 22 ||
                nearTrunk(x, z, 0.9)
            ) {
                continue
            }
            if (pick < 0.14) {
                if (nShrubs < maxShrubs) {
                    const radius = 0.6 + 0.6 * size
                    note('shrub', x, z)
                    shrubs[variant].push({
                        x,
                        z,
                        y: ground(x, z),
                        radius,
                        height: radius * (0.95 + 0.4 * rnd()),
                    })
                    nShrubs++
                }
            } else if (rocks.length < maxRocks) {
                note('rock', x, z)
                rocks.push({ x, z, s: 0.22 + 0.34 * size })
                // Often a smaller one beside it.
                if (rnd() < 0.5 && rocks.length < maxRocks) {
                    const a2 = rnd() * Math.PI * 2
                    const x2 = x + Math.cos(a2) * (0.5 + size * 0.5)
                    const z2 = z + Math.sin(a2) * (0.5 + size * 0.5)
                    if (surf(x2, z2) === ROUGH) {
                        rocks.push({ x: x2, z: z2, s: 0.13 + 0.12 * rnd() })
                    }
                }
            }
        }
        if (nShrubs > 0) {
            const mat = keep(
                createFoliageMaterial(time, noise, coverage, !high)
            )
            shrubs.forEach((list, variant) => {
                if (list.length === 0) {
                    return
                }
                const geo = keep(buildShrubGeometry(variant, high))
                const mesh = new THREE.InstancedMesh(geo, mat, list.length)
                // A bush is a little darker than the crowns above it.
                list.forEach((s, i) => writeInstance(mesh, i, s, 0.8))
                mesh.castShadow = castShadows
                mesh.receiveShadow = castShadows
                mesh.frustumCulled = false
                group.add(keep(mesh))
            })
        }
        if (rocks.length > 0) {
            const geo = keep(rockGeometry(high ? 2 : 1))
            const mat = keep(
                new THREE.MeshLambertMaterial({ vertexColors: true })
            )
            const mesh = new THREE.InstancedMesh(geo, mat, rocks.length)
            rocks.forEach((r, i) => {
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                scl.set(
                    r.s * (0.85 + 0.5 * rnd()),
                    r.s * (0.7 + 0.35 * rnd()),
                    r.s * (0.85 + 0.5 * rnd())
                )
                posv.set(r.x, ground(r.x, r.z) + scl.y * 0.08, r.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                const k = 0.85 + 0.25 * rnd()
                tint.setRGB(0.5 * k, 0.47 * k, 0.41 * k)
                mesh.setColorAt(i, tint)
            })
            mesh.castShadow = castShadows
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    // --- Wildflowers: a few loose patches in the deep rough.
    if (!golfOnly) {
        const rnd = stream(2)
        const patches = high ? 14 : 6
        const perPatch = high ? 90 : 36
        const colours = [
            [1.0, 0.98, 0.92], // daisy
            [1.0, 0.86, 0.28], // buttercup
            [0.74, 0.62, 0.95], // violet
            [1.0, 0.98, 0.92],
        ]
        const spots: { x: number; z: number; c: number[]; s: number }[] = []
        let made = 0
        for (let tries = 0; tries < 400 && made < patches; tries++) {
            const cx = b.minX + rnd() * (b.maxX - b.minX)
            const cz = b.minZ + rnd() * (b.maxZ - b.minZ)
            const colour = colours[Math.floor(rnd() * colours.length)]
            const spread = 2.2 + rnd() * 2.6
            if (
                !inBounds(cx, cz, 4) ||
                !deepRough(cx, cz, 7) ||
                offLine(cx, cz) < 24
            ) {
                continue
            }
            made++
            note('flowers', cx, cz)
            for (let i = 0; i < perPatch; i++) {
                // Denser in the middle of the patch.
                const a = rnd() * Math.PI * 2
                const d = spread * Math.pow(rnd(), 0.7)
                const x = cx + Math.cos(a) * d
                const z = cz + Math.sin(a) * d
                const s = 0.5 + 0.5 * rnd()
                // Now and then a flower of another colour.
                const c = rnd() < 0.12 ? colours[(i + 1) % 3] : colour
                if (surf(x, z) === ROUGH && !nearTrunk(x, z, 0.5)) {
                    spots.push({ x, z, c, s })
                }
            }
        }
        if (spots.length > 0) {
            const geo = keep(flowerGeometry())
            const mat = keep(plantMaterial(time, 34, 68, 0.06))
            const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
            spots.forEach((s, i) => {
                // Each head tilts its own way a little.
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                lean.set(rnd() - 0.5, 0, rnd() - 0.5).normalize()
                quat.premultiply(quat2.setFromAxisAngle(lean, rnd() * 0.5))
                // Heads of 4 to 7 cm on stems of 7 to 20 cm.
                const head = 0.04 + 0.03 * s.s
                scl.set(head, 0.07 + 0.13 * rnd(), head)
                posv.set(s.x, ground(s.x, s.z) - 0.01, s.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                tint.setRGB(s.c[0], s.c[1], s.c[2])
                mesh.setColorAt(i, tint)
            })
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    // --- Tufts of longer grass in the deep rough, near the camera only
    // (high quality). Their colour is the colour of the rough, so they read
    // as longer grass and not as objects.
    if (high) {
        const rnd = stream(4)
        const cell = 2.4
        const spots: { x: number; z: number; s: number }[] = []
        for (let z = b.minZ + 1; z < b.maxZ - 1; z += cell) {
            for (let x = b.minX + 1; x < b.maxX - 1; x += cell) {
                const pick = rnd()
                const px = x + rnd() * cell
                const pz = z + rnd() * cell
                const count = 1 + Math.floor(rnd() * 3)
                if (pick > 0.4 || !deepRough(px, pz, 1.6)) {
                    continue
                }
                for (let i = 0; i < count; i++) {
                    const a = rnd() * Math.PI * 2
                    const d = i === 0 ? 0 : 0.25 + 0.5 * rnd()
                    spots.push({
                        x: px + Math.cos(a) * d,
                        z: pz + Math.sin(a) * d,
                        s: 0.6 + 0.6 * rnd(),
                    })
                }
            }
        }
        if (spots.length > 0) {
            const geo = keep(tuftGeometry())
            const mat = keep(plantMaterial(time, 20, 46, 0.05))
            const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
            spots.forEach((s, i) => {
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                scl.set(
                    0.17 * s.s,
                    0.13 * s.s * (0.8 + 0.5 * rnd()),
                    0.17 * s.s
                )
                posv.set(s.x, ground(s.x, s.z) - 0.01, s.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                const k = 0.86 + 0.24 * rnd()
                tint.setRGB(k, k, k * 0.95)
                mesh.setColorAt(i, tint)
            })
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    // --- Reeds: loose clumps at the edge of the water, away from the play.
    if (hole.water.length > 0 && !golfOnly) {
        const rnd = stream(3)
        const reeds: { x: number; y: number; z: number; h: number }[] = []
        const max = high ? 700 : 260
        for (const body of hole.water) {
            const o = body.outline
            if (o.length < 3) {
                continue
            }
            let cx = 0
            let cz = 0
            for (const p of o) {
                cx += p.x
                cz += p.z
            }
            cx /= o.length
            cz /= o.length
            for (let i = 0; i < o.length; i++) {
                const p0 = o[i]
                const p1 = o[(i + 1) % o.length]
                const seg = Math.hypot(p1.x - p0.x, p1.z - p0.z)
                const steps = Math.max(1, Math.round(seg / 2.5))
                for (let k = 0; k < steps; k++) {
                    const pick = rnd()
                    const t = (k + rnd()) / steps
                    const count = 12 + Math.floor(rnd() * 14)
                    const tall = 0.75 + 0.6 * rnd()
                    if (pick > 0.3) {
                        continue
                    }
                    const px = p0.x + (p1.x - p0.x) * t
                    const pz = p0.z + (p1.z - p0.z) * t
                    // The land beside this piece of shore must be rough.
                    const ox = px - cx
                    const oz = pz - cz
                    const ol = Math.hypot(ox, oz) || 1
                    const lx = px + (ox / ol) * 4
                    const lz = pz + (oz / ol) * 4
                    if (
                        surf(lx, lz) !== ROUGH ||
                        !deepRough(lx, lz, 2.5) ||
                        offLine(px, pz) < 14 ||
                        !inBounds(px, pz, 1)
                    ) {
                        continue
                    }
                    note('reeds', px, pz)
                    for (let j = 0; j < count && reeds.length < max; j++) {
                        const a = rnd() * Math.PI * 2
                        const d = 0.8 * Math.sqrt(rnd())
                        const x = px + Math.cos(a) * d
                        const z = pz + Math.sin(a) * d
                        const g = ground(x, z)
                        const h = tall * (0.6 + 0.5 * rnd())
                        // Only in shallow water or right at its edge.
                        if (g < body.level - 0.45 || g > body.level + 0.25) {
                            continue
                        }
                        reeds.push({
                            x,
                            y: Math.min(g, body.level) - 0.05,
                            z,
                            h,
                        })
                    }
                }
            }
        }
        if (reeds.length > 0) {
            const geo = keep(reedGeometry())
            const mat = keep(plantMaterial(time, 90, 150, 0.1))
            const mesh = new THREE.InstancedMesh(geo, mat, reeds.length)
            reeds.forEach((r, i) => {
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                scl.set(0.035 + 0.025 * rnd(), r.h, 0.6 + 0.8 * rnd())
                posv.set(r.x, r.y, r.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                const k = 0.8 + 0.35 * rnd()
                tint.setRGB(k, k, k * 0.9)
                mesh.setColorAt(i, tint)
            })
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    // --- Furniture: a bench and a ball washer by the tee, yardage posts.
    {
        const build = new Builder()
        const origin = new THREE.Vector3()
        const next = hole.centerline[1] ?? hole.pin
        let dx = next.x - hole.tee.x
        let dz = next.z - hole.tee.z
        const dl = Math.hypot(dx, dz) || 1
        dx /= dl
        dz /= dl
        const clear = (x: number, z: number) => {
            const s = surf(x, z)
            return (
                (s === ROUGH || s === FIRST_CUT) &&
                inBounds(x, z, 1.5) &&
                !nearTrunk(x, z, 1.6)
            )
        }
        // Beside the tee and a little behind it, out of the way.
        const WOOD = 0x8a6a48
        const WOOD_DARK = 0x6f5338
        const IRON = 0x2f3331
        const benchSpots = golfOnly
            ? []
            : [
                  [1, 1.5],
                  [-1, 1.5],
                  [1, 4],
                  [-1, 4],
                  [1, 7],
                  [-1, 7],
              ]
        for (const [side, back] of benchSpots) {
            const off = 5.6
            const x = hole.tee.x - dz * side * off - dx * back
            const z = hole.tee.z + dx * side * off - dz * back
            // The washer stands two steps toward the front.
            const wx = x + dx * 2.1 + dz * side * 0.3
            const wz = z + dz * 2.1 - dx * side * 0.3
            let ok = clear(x, z) && clear(wx, wz)
            for (const e of [-0.8, 0.8]) {
                ok = ok && clear(x + dx * e, z + dz * e)
            }
            if (!ok) {
                continue
            }
            // The bench looks across at the tee.
            const turn = Math.atan2(dz, dx) * -1 + (side > 0 ? Math.PI : 0)
            note('bench', x, z)
            origin.set(x, ground(x, z), z)
            // In the turned frame x is along the bench and z is its depth,
            // with the seat facing +z.
            const len = 1.5
            for (const lx of [-len / 2 + 0.14, len / 2 - 0.14]) {
                build.box(
                    origin,
                    turn,
                    [lx, 0.21, 0.02],
                    [0.06, 0.42, 0.36],
                    IRON
                )
                build.box(
                    origin,
                    turn,
                    [lx, 0.6, -0.17],
                    [0.05, 0.42, 0.05],
                    IRON
                )
            }
            for (let i = 0; i < 3; i++) {
                build.box(
                    origin,
                    turn,
                    [0, 0.44, -0.1 + i * 0.125],
                    [len, 0.035, 0.105],
                    i === 1 ? WOOD_DARK : WOOD
                )
            }
            for (let i = 0; i < 2; i++) {
                build.box(
                    origin,
                    turn,
                    [0, 0.62 + i * 0.14, -0.2],
                    [len, 0.105, 0.03],
                    i === 0 ? WOOD : WOOD_DARK
                )
            }
            // Ball washer: a post with a small box and a round cap.
            origin.set(wx, ground(wx, wz), wz)
            build.post(origin, [0, -0.05, 0], 0.028, 0.95, 0x2c4a36)
            build.box(origin, 0, [0, 0.98, 0], [0.13, 0.22, 0.11], 0x2c5a3c)
            build.post(origin, [0, 1.09, 0], 0.05, 0.035, 0xe9e4d4)
            break
        }

        // Yardage posts: 100, 150 and 200 yards to the middle of the green,
        // just off the fairway. Short and thin, with a coloured head.
        let gx = 0
        let gz = 0
        let gn = 0
        for (let r = 0; r < sf.rows; r++) {
            for (let c = 0; c < sf.cols; c++) {
                if (sf.data[r * sf.cols + c] === GREEN) {
                    gx += sf.originX + (c + 0.5) * sf.cellSize
                    gz += sf.originZ + (r + 0.5) * sf.cellSize
                    gn++
                }
            }
        }
        if (gn > 0) {
            gx /= gn
            gz /= gn
            const marks: [number, number][] = [
                [100, 0xb5372c],
                [150, 0xf2efe4],
                [200, 0x2f5f9e],
            ]
            for (const [yards, colour] of marks) {
                const want = yards * YARD
                // Walk back from the green along the line of play to the
                // first point at this distance from the green.
                let found: {
                    x: number
                    z: number
                    tx: number
                    tz: number
                } | null = null
                for (let i = line.length - 1; i > 0 && !found; i--) {
                    const p1 = line[i]
                    const p0 = line[i - 1]
                    const seg = Math.hypot(p1.x - p0.x, p1.z - p0.z)
                    const n = Math.max(1, Math.ceil(seg))
                    for (let k = 0; k <= n; k++) {
                        const t = k / n
                        const x = p1.x + (p0.x - p1.x) * t
                        const z = p1.z + (p0.z - p1.z) * t
                        if (Math.hypot(x - gx, z - gz) >= want) {
                            found = {
                                x,
                                z,
                                tx: (p1.x - p0.x) / (seg || 1),
                                tz: (p1.z - p0.z) / (seg || 1),
                            }
                            break
                        }
                    }
                }
                // Not near the tee, and only where there is a fairway.
                if (
                    !found ||
                    Math.hypot(found.x - hole.tee.x, found.z - hole.tee.z) <
                        35 ||
                    surf(found.x, found.z) !== FAIRWAY
                ) {
                    continue
                }
                for (const side of [1, -1]) {
                    // Step sideways off the fairway.
                    let placed = false
                    for (let d = 2; d < 45; d += 0.5) {
                        const x = found.x - found.tz * side * d
                        const z = found.z + found.tx * side * d
                        const s = surf(x, z)
                        if (s === FAIRWAY) {
                            continue
                        }
                        const px = x - found.tz * side * 1.4
                        const pz = z + found.tx * side * 1.4
                        const ps = surf(px, pz)
                        if (
                            (ps === ROUGH || ps === FIRST_CUT) &&
                            allow(px, pz) &&
                            inBounds(px, pz, 1) &&
                            !nearTrunk(px, pz, 1.2)
                        ) {
                            note('post', px, pz)
                            origin.set(px, ground(px, pz), pz)
                            build.post(
                                origin,
                                [0, -0.05, 0],
                                0.03,
                                0.5,
                                0xe9e4d4
                            )
                            build.post(origin, [0, 0.45, 0], 0.04, 0.13, colour)
                            placed = true
                        }
                        break
                    }
                    if (placed) {
                        break
                    }
                }
            }
        }
        if (!build.empty) {
            const geo = keep(build.build())
            const mat = keep(
                new THREE.MeshLambertMaterial({ vertexColors: true })
            )
            const mesh = new THREE.Mesh(geo, mat)
            mesh.castShadow = castShadows
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            group.add(mesh)
        }
    }

    return {
        group,
        dispose() {
            for (const d of disposables) {
                d.dispose()
            }
        },
    }
}
