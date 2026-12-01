/*
 * A small builder for clean, low-poly things (buildings, furniture, decks):
 * coloured flat faces, tubes and balls, all merged into one geometry, so a
 * whole town is one draw call. Colours are per vertex; flat faces get a
 * face normal, round shapes a smooth one.
 */
import * as THREE from 'three'

export type V3 = readonly [number, number, number]

const colours = new Map<number, THREE.Color>()
/** The linear colour of a hex value (cached). */
export function tone(hex: number): THREE.Color {
    let c = colours.get(hex)
    if (!c) {
        c = new THREE.Color(hex)
        colours.set(hex, c)
    }
    return c
}

/** A colour between two hex values. */
export function mixTone(a: number, b: number, t: number): THREE.Color {
    return tone(a).clone().lerp(tone(b), t)
}

type Paint = number | THREE.Color
const paint = (c: Paint): THREE.Color => (typeof c === 'number' ? tone(c) : c)

/** What a face is made of, for the detail material: it draws the pattern
 *  of the material (roof tiles, boards, stones) on the plain colour. */
export const MARK = {
    plain: 0,
    /** Clay roof tiles in courses. */
    tiles: 1,
    /** A painted wall: faint stains and streaks. */
    plaster: 2,
    /** Boards that lie level (a wooden wall). */
    boards: 3,
    /** Blocks of cut stone. */
    stone: 4,
    /** Thatch: straw that runs down the slope. */
    thatch: 5,
    /** Clipped leaves (a hedge). */
    leaves: 6,
} as const

export class Shapes {
    readonly pos: number[] = []
    readonly nor: number[] = []
    readonly col: number[] = []
    /** The mark of the next faces (see MARK). */
    mark = 0
    private readonly marks: number[] = []
    private marked = false
    private readonly mat = new THREE.Matrix4()
    private readonly a = new THREE.Vector3()
    private readonly b = new THREE.Vector3()
    private readonly c = new THREE.Vector3()
    private readonly n = new THREE.Vector3()
    private readonly e1 = new THREE.Vector3()
    private readonly e2 = new THREE.Vector3()
    private readonly nm = new THREE.Matrix3()
    private dark = new THREE.Color()

    /** Where the next shapes go: a place, a turn about y and a size. */
    place(x: number, y: number, z: number, rotY = 0, scale = 1): this {
        this.mat
            .makeRotationY(rotY)
            .scale(this.a.set(scale, scale, scale))
            .setPosition(x, y, z)
        this.nm.getNormalMatrix(this.mat)
        return this
    }

    get triangles(): number {
        return this.pos.length / 9
    }

    get empty(): boolean {
        return this.pos.length === 0
    }

    /**
     * One triangle. Without normals it is flat. With normals (in local
     * space) the winding is fixed so the front face shows them.
     */
    tri(
        pa: V3,
        pb: V3,
        pc: V3,
        ca: Paint,
        cb: Paint = ca,
        cc: Paint = ca,
        na?: V3,
        nb?: V3,
        nc?: V3
    ) {
        const { a, b, c, n, e1, e2 } = this
        a.set(pa[0], pa[1], pa[2]).applyMatrix4(this.mat)
        b.set(pb[0], pb[1], pb[2]).applyMatrix4(this.mat)
        c.set(pc[0], pc[1], pc[2]).applyMatrix4(this.mat)
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a))
        if (n.lengthSq() < 1e-14) {
            return
        }
        n.normalize()
        const A = paint(ca)
        const B = paint(cb)
        const C = paint(cc)
        if (na && nb && nc) {
            e1.set(na[0], na[1], na[2]).applyMatrix3(this.nm).normalize()
            const swap = e1.dot(n) < 0
            const second = swap ? c : b
            const third = swap ? b : c
            const n2 = swap ? nc : nb
            const n3 = swap ? nb : nc
            const c2 = swap ? C : B
            const c3 = swap ? B : C
            this.pos.push(a.x, a.y, a.z)
            this.pos.push(second.x, second.y, second.z)
            this.pos.push(third.x, third.y, third.z)
            this.nor.push(e1.x, e1.y, e1.z)
            e2.set(n2[0], n2[1], n2[2]).applyMatrix3(this.nm).normalize()
            this.nor.push(e2.x, e2.y, e2.z)
            e2.set(n3[0], n3[1], n3[2]).applyMatrix3(this.nm).normalize()
            this.nor.push(e2.x, e2.y, e2.z)
            this.col.push(A.r, A.g, A.b, c2.r, c2.g, c2.b, c3.r, c3.g, c3.b)
            this.marks.push(this.mark, this.mark, this.mark)
            this.marked ||= this.mark !== 0
            return
        }
        this.marks.push(this.mark, this.mark, this.mark)
        this.marked ||= this.mark !== 0
        this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
        this.nor.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z)
        this.col.push(A.r, A.g, A.b, B.r, B.g, B.b, C.r, C.g, C.b)
    }

    /** A flat quad a-b-c-d (around its edge). `top` colours c and d. */
    quad(pa: V3, pb: V3, pc: V3, pd: V3, colour: Paint, top: Paint = colour) {
        this.tri(pa, pb, pc, colour, colour, top)
        this.tri(pa, pc, pd, colour, top, top)
    }

    /**
     * A box by its centre and size, with an optional turn about y. `shade`
     * darkens the bottom edge of the sides a little (0 to 1).
     */
    box(centre: V3, size: V3, colour: Paint, rotY = 0, shade = 0) {
        const hx = size[0] / 2
        const hy = size[1] / 2
        const hz = size[2] / 2
        const cs = Math.cos(rotY)
        const sn = Math.sin(rotY)
        const p = (x: number, y: number, z: number): V3 => [
            centre[0] + x * cs + z * sn,
            centre[1] + y,
            centre[2] - x * sn + z * cs,
        ]
        const top = paint(colour)
        let low: Paint = top
        if (shade > 0) {
            low = this.dark
                .copy(top)
                .multiplyScalar(1 - shade)
                .clone()
        }
        const v = [
            p(-hx, -hy, -hz),
            p(hx, -hy, -hz),
            p(hx, -hy, hz),
            p(-hx, -hy, hz),
            p(-hx, hy, -hz),
            p(hx, hy, -hz),
            p(hx, hy, hz),
            p(-hx, hy, hz),
        ]
        this.quad(v[3], v[2], v[6], v[7], low, top) // +z
        this.quad(v[1], v[0], v[4], v[5], low, top) // -z
        this.quad(v[2], v[1], v[5], v[6], low, top) // +x
        this.quad(v[0], v[3], v[7], v[4], low, top) // -x
        this.quad(v[7], v[6], v[5], v[4], top) // top
        this.quad(v[0], v[1], v[2], v[3], low) // bottom
    }

    /**
     * An upright tube (or a cone, with a zero radius) from a base centre.
     * Smooth sides; `capTop` and `capBottom` close it.
     */
    tube(
        base: V3,
        r0: number,
        r1: number,
        height: number,
        segs: number,
        colour: Paint,
        opts: {
            capTop?: boolean
            capBottom?: boolean
            top?: Paint
            flat?: boolean
            /** A turn of the first corner, in rad. */
            turn?: number
        } = {}
    ) {
        const top = opts.top ?? colour
        const slope = (r0 - r1) / (height || 1)
        const t0 = opts.turn ?? 0
        for (let i = 0; i < segs; i++) {
            const a0 = t0 + (i / segs) * Math.PI * 2
            const a1 = t0 + ((i + 1) / segs) * Math.PI * 2
            const c0 = Math.cos(a0)
            const s0 = Math.sin(a0)
            const c1 = Math.cos(a1)
            const s1 = Math.sin(a1)
            const b0: V3 = [base[0] + c0 * r0, base[1], base[2] + s0 * r0]
            const b1: V3 = [base[0] + c1 * r0, base[1], base[2] + s1 * r0]
            const u0: V3 = [
                base[0] + c0 * r1,
                base[1] + height,
                base[2] + s0 * r1,
            ]
            const u1: V3 = [
                base[0] + c1 * r1,
                base[1] + height,
                base[2] + s1 * r1,
            ]
            if (opts.flat) {
                this.tri(b0, u0, b1, colour, top, colour)
                this.tri(b1, u0, u1, colour, top, top)
            } else {
                const n0: V3 = [c0, slope, s0]
                const n1: V3 = [c1, slope, s1]
                this.tri(b0, u0, b1, colour, top, colour, n0, n0, n1)
                this.tri(b1, u0, u1, colour, top, top, n1, n0, n1)
            }
            if (opts.capTop && r1 > 0) {
                this.tri([base[0], base[1] + height, base[2]], u1, u0, top)
            }
            if (opts.capBottom && r0 > 0) {
                this.tri([base[0], base[1], base[2]], b0, b1, colour)
            }
        }
    }

    /** A ball (or half of one, the upper half) with smooth normals. */
    ball(
        centre: V3,
        radius: V3 | number,
        colour: Paint,
        opts: {
            segs?: number
            rings?: number
            half?: boolean
            top?: Paint
        } = {}
    ) {
        const r: V3 =
            typeof radius === 'number' ? [radius, radius, radius] : radius
        const segs = opts.segs ?? 8
        const rings = opts.rings ?? 5
        const from = opts.half ? 0 : -Math.PI / 2
        const low = paint(colour)
        const high = paint(opts.top ?? colour)
        const at = (i: number, j: number): { p: V3; n: V3; c: THREE.Color } => {
            const lat = from + (j / rings) * (Math.PI / 2 - from)
            const lon = (i / segs) * Math.PI * 2
            const cl = Math.cos(lat)
            const nx = Math.cos(lon) * cl
            const ny = Math.sin(lat)
            const nz = Math.sin(lon) * cl
            return {
                p: [
                    centre[0] + nx * r[0],
                    centre[1] + ny * r[1],
                    centre[2] + nz * r[2],
                ],
                n: [nx / r[0], ny / r[1], nz / r[2]],
                c: low.clone().lerp(high, j / rings),
            }
        }
        for (let j = 0; j < rings; j++) {
            for (let i = 0; i < segs; i++) {
                const a = at(i, j)
                const b = at(i + 1, j)
                const c = at(i, j + 1)
                const d = at(i + 1, j + 1)
                this.tri(a.p, c.p, b.p, a.c, c.c, b.c, a.n, c.n, b.n)
                this.tri(b.p, c.p, d.p, b.c, c.c, d.c, b.n, c.n, d.n)
            }
        }
    }

    /**
     * A gable roof on a box of sx by sz at height y: two slopes with an
     * overhang and the two triangles of wall under the ridge. The ridge
     * runs along x, or along z.
     */
    gable(
        centre: V3,
        sx: number,
        sz: number,
        rise: number,
        over: number,
        roof: Paint,
        wall: Paint,
        alongZ = false,
        /** The mark of the two triangles of wall (see MARK). */
        wallMark = this.mark
    ) {
        const [cx, y, cz] = centre
        // Work with the ridge along x, then swap for the other case.
        const L = (alongZ ? sz : sx) / 2
        const W = (alongZ ? sx : sz) / 2
        const p = (u: number, h: number, w: number): V3 =>
            alongZ ? [cx + w, y + h, cz + u] : [cx + u, y + h, cz + w]
        const drop = (rise * over) / W
        const dark = paint(roof).clone().multiplyScalar(0.86)
        for (const s of [-1, 1]) {
            this.quad(
                p(-L - over, -drop, s * (W + over)),
                p(L + over, -drop, s * (W + over)),
                p(L + over, rise, 0),
                p(-L - over, rise, 0),
                dark,
                roof
            )
            // The wall under the ridge.
            const roofMark = this.mark
            this.mark = wallMark
            this.tri(p(s * L, 0, -W), p(s * L, 0, W), p(s * L, rise, 0), wall)
            this.mark = roofMark
        }
    }

    /** A hip roof: four slopes up to a short ridge (or a point). */
    hip(
        centre: V3,
        sx: number,
        sz: number,
        rise: number,
        over: number,
        roof: Paint
    ) {
        const [cx, y, cz] = centre
        const alongZ = sz > sx
        const L = (alongZ ? sz : sx) / 2 + over
        const W = (alongZ ? sx : sz) / 2 + over
        const ridge = Math.max(0, L - W)
        const p = (u: number, h: number, w: number): V3 =>
            alongZ ? [cx + w, y + h, cz + u] : [cx + u, y + h, cz + w]
        const drop = (rise * over) / W
        const dark = paint(roof).clone().multiplyScalar(0.86)
        for (const s of [-1, 1]) {
            this.quad(
                p(-L, -drop, s * W),
                p(L, -drop, s * W),
                p(ridge, rise, 0),
                p(-ridge, rise, 0),
                dark,
                roof
            )
            this.tri(
                p(s * L, -drop, -W),
                p(s * L, -drop, W),
                p(s * ridge, rise, 0),
                dark,
                dark,
                roof
            )
        }
    }

    build(): THREE.BufferGeometry {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(this.pos, 3)
        )
        geo.setAttribute(
            'normal',
            new THREE.Float32BufferAttribute(this.nor, 3)
        )
        geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
        if (this.marked) {
            geo.setAttribute(
                'aMark',
                new THREE.BufferAttribute(new Uint8Array(this.marks), 1)
            )
        }
        geo.computeBoundingSphere()
        return geo
    }
}

/** The material for everything made with Shapes. */
export function createShapesMaterial(): THREE.MeshLambertMaterial {
    // Both sides: roofs, awnings and umbrellas are open sheets.
    return new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
}

/**
 * The material for the static things of the island (buildings, props,
 * decks): as createShapesMaterial, and it draws the pattern of each marked
 * face (see MARK) in world space. The patterns fade out before they are
 * too small for the screen, so nothing shimmers far away. A geometry
 * without marks (no 'aMark' attribute) reads as plain.
 */
export function createShapesDetailMaterial(
    noise: THREE.Texture
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uNoise = { value: noise }
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                attribute float aMark;
                varying float vMark;
                varying vec3 vShapePos;
                varying vec3 vShapeN;`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `#include <begin_vertex>
                vMark = aMark;
                vShapeN = mat3(modelMatrix) * normal;
                vShapePos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            )
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform sampler2D uNoise;
                varying float vMark;
                varying vec3 vShapePos;
                varying vec3 vShapeN;`
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
                if (vMark > 0.5) {
                    vec3 fwP = vShapePos;
                    vec3 fwN = normalize(vShapeN);
                    // Along the face, level.
                    vec3 fwT = normalize(cross(vec3(0.0, 1.0, 0.0), fwN) + vec3(1e-4, 0.0, 0.0));
                    float fwU = dot(fwP, fwT);
                    // Up the face (up the slope of a roof).
                    float fwV = fwP.y / max(length(fwN.xz), 0.3);
                    float fwTone = 0.0;
                    if (vMark < 1.5) {
                        // Roof tiles: courses that overlap, each tile with
                        // its own tone, and a gap between the tiles.
                        vec2 q = vec2(fwU / 0.32, fwV / 0.36);
                        float row = floor(q.y);
                        q.x += mod(row, 2.0) * 0.5;
                        float k = 1.0 - smoothstep(0.12, 0.55, max(fwidth(q.x), fwidth(q.y)));
                        float tile = textureLod(uNoise, (vec2(floor(q.x), row) + 0.5) / 256.0, 0.0).a - 0.5;
                        float under = 1.0 - smoothstep(0.0, 0.3, fract(q.y));
                        float gap = smoothstep(0.4, 0.5, abs(fract(q.x) - 0.5));
                        fwTone = (tile * 0.3 - under * 0.24 - gap * 0.14) * k;
                        // Old roofs weather in wide, soft patches.
                        fwTone += (texture2D(uNoise, vec2(fwU, fwV) * 0.07).g - 0.5) * 0.16;
                    } else if (vMark < 2.5) {
                        // Paint on plaster: soft stains, and faint streaks
                        // that the rain leaves.
                        float stain = texture2D(uNoise, vec2(fwU * 0.13, fwP.y * 0.11)).g - 0.5;
                        float run = texture2D(uNoise, vec2(fwU * 0.3, fwP.y * 0.03)).r;
                        fwTone = stain * 0.08 - smoothstep(0.62, 0.85, run) * 0.05;
                    } else if (vMark < 3.5) {
                        // Boards: a dark joint under each one.
                        float v = fwP.y / 0.19;
                        float k = 1.0 - smoothstep(0.15, 0.6, fwidth(v));
                        float board = textureLod(uNoise, vec2(floor(v) + 0.5, 7.5) / 256.0, 0.0).a - 0.5;
                        float grain = texture2D(uNoise, vec2(fwU * 0.35, fwP.y * 2.1)).r - 0.5;
                        fwTone = (board * 0.2 - smoothstep(0.84, 0.97, fract(v)) * 0.26 + grain * 0.1) * k;
                    } else if (vMark < 4.5) {
                        // Stone blocks with joints of mortar.
                        vec2 q = vec2(fwU / 0.52, fwP.y / 0.27);
                        if (abs(fwN.y) > 0.7) q = fwP.xz / vec2(0.52, 0.4);
                        float row = floor(q.y);
                        q.x += mod(row, 2.0) * 0.5 + row * 0.13;
                        float k = 1.0 - smoothstep(0.12, 0.55, max(fwidth(q.x), fwidth(q.y)));
                        float block = textureLod(uNoise, (vec2(floor(q.x), row) + 0.5) / 256.0, 0.0).a - 0.5;
                        vec2 e = abs(fract(q) - 0.5);
                        float joint = max(smoothstep(0.44, 0.49, e.x), smoothstep(0.4, 0.48, e.y));
                        fwTone = (block * 0.26 - joint * 0.24) * k;
                    } else if (vMark < 5.5) {
                        // Thatch: fine straw down the slope, in layers.
                        float straw = texture2D(uNoise, vec2(fwU * 1.9, fwV * 0.12)).a - 0.5;
                        float layer = fract(fwV / 0.7);
                        float k = 1.0 - smoothstep(0.2, 0.8, fwidth(fwV / 0.7));
                        fwTone = straw * 0.22 - (1.0 - smoothstep(0.0, 0.2, layer)) * 0.2 * k;
                    } else {
                        // Clipped leaves: a fine, soft mottle.
                        float leaf = texture2D(uNoise, vec2(fwU, fwP.y) * 0.9 + fwP.xz * 0.31).a - 0.5;
                        float wide = texture2D(uNoise, vec2(fwU, fwP.y) * 0.17).g - 0.5;
                        fwTone = leaf * 0.3 + wide * 0.2;
                    }
                    diffuseColor.rgb *= 1.0 + fwTone;
                }`
            )
    }
    mat.customProgramCacheKey = () => 'fw-shapes-detail'
    return mat
}
