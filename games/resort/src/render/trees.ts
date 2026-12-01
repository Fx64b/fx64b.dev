/*
 * Trees: instanced, with a shape for each kind. Canopies are groups of
 * soft, lumpy ellipsoids with smoothed normals, so they shade like rounded
 * foliage and not like facets. There are two detail levels (near and far)
 * and a cheap backdrop forest outside the bounds.
 *
 * The two levels of a tree have the same lumps and branch layers, only with
 * fewer triangles, and they blend over a band of distance with a screen-door
 * dither. So a tree never changes its shape or pops while the camera moves.
 * Shadows always come from the far level of every tree, so they do not
 * change with the detail level either.
 */
import * as THREE from 'three'

import type { HoleData, Tree, TreeKind } from '../shared/hole'
import type { HeightSampler } from './height'
import { clamp, fbm, hash2, lerp, mulberry32 } from './noise'
import type { Quality } from './terrain'

const KINDS: readonly TreeKind[] = ['broadleaf', 'pine', 'birch']

interface Acc {
    pos: number[]
    nor: number[]
    col: number[]
    /** The true surface normal of a canopy lump (zero for other parts). */
    edge: number[]
    /** 0 to 1 toward the loose outer rim of a conifer branch layer, 0 for
     *  leafy lumps, -1 for bark and -2 for birch bark. */
    rim: number[]
}

const lin = (hex: number) => new THREE.Color(hex)

const FOLIAGE: Record<TreeKind, { top: THREE.Color; low: THREE.Color }> = {
    broadleaf: { top: lin(0x86aa4a), low: lin(0x3c602c) },
    pine: { top: lin(0x5d8550), low: lin(0x2c4c33) },
    birch: { top: lin(0xa0bc58), low: lin(0x55783a) },
    palm: { top: lin(0x8fb04a), low: lin(0x4a6a2c) },
}
const BARK: Record<TreeKind, THREE.Color> = {
    broadleaf: lin(0x5f5446),
    pine: lin(0x64503f),
    birch: lin(0xe6e2d6),
    palm: lin(0x8a7458),
}

const tmpC = new THREE.Color()

interface BlobShape {
    c: [number, number, number]
    r: [number, number, number]
}

/** A lumpy ellipsoid. Units: canopy radius 1 in x/z, tree height 1 in y. */
function addBlob(
    acc: Acc,
    kind: TreeKind,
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
    const { top, low } = FOLIAGE[kind]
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
    rings: number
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
    const bark = BARK[kind]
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
    kind: TreeKind,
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
            kind,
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

/** 'shadow' is the far level again with very few triangles: it is only
 *  drawn into the shadow map. */
type Level = 'near' | 'far' | 'shadow' | 'low' | 'backdrop'
const VARIANTS = 2

function buildGeometry(
    kind: TreeKind,
    level: Level,
    variant: number
): THREE.BufferGeometry {
    const acc: Acc = { pos: [], nor: [], col: [], edge: [], rim: [] }
    const seg = level === 'near' ? 14 : level === 'far' ? 7 : 6
    // Rings along the trunk, for the curve of its foot up close.
    const rings = level === 'near' ? 4 : 1
    const seed = variant + 1
    if (kind === 'pine') {
        if (level !== 'backdrop') {
            addTrunk(acc, kind, 0.9, 0.075, 0.012, seg, rings)
        }
        addConifer(acc, level, seed)
    } else if (kind === 'broadleaf') {
        if (level !== 'backdrop') {
            addTrunk(acc, kind, 0.42, 0.065, 0.04, seg, rings)
        }
        addCanopy(acc, kind, level, seed, {
            y: 0.62,
            ry: 0.38,
            ring: 0.5,
            size: 0.4,
            lobes: variant === 0 ? 9 : 10,
            lump: 0.16,
        })
    } else {
        // Birch: a slim white trunk and a lighter, upright, open canopy.
        if (level !== 'backdrop') {
            addTrunk(acc, kind, 0.6, 0.05, 0.022, seg, rings)
        }
        addCanopy(acc, kind, level, seed + 20, {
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

/** Distance band over which the near level blends into the far level. */
const LOD_START = 42
const LOD_END = 62
/** Trees this much past the band are already in the near mesh. */
const LOD_MARGIN = 8

type LodRole = 'none' | 'near' | 'far'

/**
 * role: which side of the detail blend a mesh draws. coverage: the canvas
 * is multisampled, so leafy edges can use alpha to coverage (soft, stable
 * edges) instead of a hard cut-out.
 */
function createMaterial(
    time: { value: number },
    noise: THREE.Texture,
    role: LodRole,
    coverage: boolean,
    /** Fewer texture reads, for the low tier. */
    simple = false
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        alphaToCoverage: coverage,
    })
    mat.defines = { FW_LOD: role === 'near' ? 1 : role === 'far' ? 2 : 0 }
    if (coverage) {
        mat.defines.FW_COVERAGE = ''
    }
    if (simple) {
        mat.defines.FW_SIMPLE = ''
    }
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time
        shader.uniforms.uNoise = { value: noise }
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform sampler2D uNoise;
                varying vec3 vTreePos;
                varying vec3 vEdgeN;
                varying float vRim;
                varying float vLod;`
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
                {
                    #if FW_LOD != 0
                    // The two detail levels of a tree blend with a fixed
                    // screen pattern: each pixel shows one of them.
                    float fwDither = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
                    #if FW_LOD == 1
                    if (fwDither < vLod) discard;
                    #else
                    if (fwDither >= vLod) discard;
                    #endif
                    #endif
                    float isLeaf = step(1e-9, dot(vEdgeN, vEdgeN));
                    // Only the outside of a leafy lump is drawn. Through the
                    // ragged edge you then see the lumps behind, not the
                    // dark inside of this one.
                    if (isLeaf > 0.5 && !gl_FrontFacing) discard;
                    float a = texture2D(uNoise, vTreePos.xz * 0.31 + vTreePos.y * 0.17).g;
                    float b = texture2D(uNoise, vTreePos.xy * 0.09 + vTreePos.z * 0.06).r;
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
                    #ifdef FW_COVERAGE
                    float fwCov = clamp(fwKeep / max(fwidth(fwKeep), 1e-4) + 0.5, 0.0, 1.0);
                    if (fwCov < 0.03) discard;
                    diffuseColor.a = fwCov;
                    #else
                    if (fwKeep < 0.0) discard;
                    #endif
                    if (vRim < -0.5) {
                        // Bark: soft streaks along the trunk; a birch has
                        // short dark marks across it.
                        float streak = texture2D(uNoise, vec2((vTreePos.x + vTreePos.z) * 1.7, vTreePos.y * 0.11)).r;
                        float marks = texture2D(uNoise, vec2((vTreePos.x - vTreePos.z) * 0.9, vTreePos.y * 2.3)).a;
                        float birch = step(vRim, -1.5);
                        diffuseColor.rgb *= mix(0.82 + 0.36 * streak, 1.0 - 0.62 * smoothstep(0.6, 0.72, marks), birch);
                    } else {
                        // Soft mottling, and a slow drift between a warmer
                        // and a cooler green inside one tree.
                        diffuseColor.rgb *= 0.84 + 0.3 * mix(b, a, 0.55);
                        diffuseColor.rgb *= mix(vec3(1.07, 1.03, 0.84), vec3(0.93, 1.0, 1.0), b);
                    }
                }`
            )
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform float uTime;
                attribute vec3 aEdge;
                attribute float aRim;
                varying vec3 vTreePos;
                varying vec3 vEdgeN;
                varying float vRim;
                varying float vLod;`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `#include <begin_vertex>
                vRim = aRim;
                vLod = 0.0;
                vec3 fwEdge = aEdge;
                #ifdef USE_INSTANCING
                {
                    // The leaf and bark patterns are fixed to the tree (its
                    // place before the sway), so they do not swim.
                    vTreePos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
                    // A slow, small sway of the upper canopy.
                    float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
                    float sw = sin(uTime * 1.1 + ph) + 0.5 * sin(uTime * 2.3 + ph * 1.7);
                    float k = transformed.y * transformed.y * 0.012;
                    transformed.x += sw * k;
                    transformed.z += sw * k * 0.6;
                    mat3 fwIm = mat3(instanceMatrix);
                    fwEdge /= vec3(dot(fwIm[0], fwIm[0]), dot(fwIm[1], fwIm[1]), dot(fwIm[2], fwIm[2]));
                    fwEdge = fwIm * fwEdge;
                    #if FW_LOD != 0
                    vec3 fwRoot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
                    vLod = smoothstep(${LOD_START.toFixed(1)}, ${LOD_END.toFixed(1)}, distance(fwRoot.xz, cameraPosition.xz));
                    #endif
                }
                #endif
                vEdgeN = normalMatrix * fwEdge;`
            )
            .replace(
                '#include <project_vertex>',
                /* glsl */ `#include <project_vertex>
                // A tree that is fully the other level costs no pixels.
                #if FW_LOD == 1
                if (vLod >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                #elif FW_LOD == 2
                if (vLod <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                #endif`
            )
    }
    mat.customProgramCacheKey = () =>
        `fw-tree-${role}-${coverage ? 1 : 0}-${simple ? 1 : 0}`
    return mat
}

const m4 = new THREE.Matrix4()
const quat = new THREE.Quaternion()
const scl = new THREE.Vector3()
const posv = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const lean = new THREE.Vector3()
const quat2 = new THREE.Quaternion()

function variantOf(t: Tree): number {
    return Math.floor(
        hash2(Math.round(t.x * 13), Math.round(t.z * 13), 37) * VARIANTS
    )
}
const tint = new THREE.Color()

/** A tree-like thing for writeInstance: only the place and the size. */
export type FoliageSpot = Pick<Tree, 'x' | 'y' | 'z' | 'height' | 'radius'>

export function writeInstance(
    mesh: THREE.InstancedMesh,
    i: number,
    t: FoliageSpot,
    /** Darker (below 1) or lighter foliage. */
    shade = 1
) {
    const ix = Math.round(t.x * 13)
    const iz = Math.round(t.z * 13)
    // A random turn and a slight lean.
    quat.setFromAxisAngle(up, hash2(ix, iz, 31) * Math.PI * 2)
    lean.set(hash2(ix, iz, 34) - 0.5, 0, hash2(ix, iz, 35) - 0.5).normalize()
    quat.premultiply(
        quat2.setFromAxisAngle(lean, (hash2(ix, iz, 36) - 0.5) * 0.12)
    )
    posv.set(t.x, t.y - 0.1, t.z)
    scl.set(t.radius, t.height, t.radius)
    m4.compose(posv, quat, scl)
    mesh.setMatrixAt(i, m4)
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
    mesh.setColorAt(i, tint)
}

/**
 * A low, round shrub in the units of a tree (radius 1, height 1), for the
 * decoration. It uses the tree material (see createFoliageMaterial).
 */
export function buildShrubGeometry(
    variant: number,
    fine: boolean
): THREE.BufferGeometry {
    const acc: Acc = { pos: [], nor: [], col: [], edge: [], rim: [] }
    const rnd = mulberry32(variant * 613 + 29)
    const canopy = { y: 0.4, ry: 0.62 }
    const blobs: BlobShape[] = [{ c: [0, 0.3, 0], r: [0.7, 0.46, 0.7] }]
    // Many small lumps, so it reads as a bush and not as a few balls.
    const n = fine ? 8 + variant : 4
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
            variant === 0 ? 'pine' : 'broadleaf',
            b.c,
            b.r,
            1,
            variant * 5 + i + 40,
            canopy,
            0.3,
            blobs.filter((o) => o !== b)
        )
    })
    return finish(acc)
}

/** The tree material, for other foliage (no detail levels). */
export function createFoliageMaterial(
    time: { value: number },
    noise: THREE.Texture,
    coverage: boolean,
    simple: boolean
): THREE.MeshLambertMaterial {
    return createMaterial(time, noise, 'none', coverage, simple)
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

export interface Trees {
    group: THREE.Group
    /** Fills the near detail level with the trees around a point. */
    regroup(x: number, z: number): void
    /** The real shadow area (centre and half size): only the trees whose
     *  shadow can reach it are drawn into the shadow map. */
    setShadowArea(x: number, z: number, half: number): void
    dispose(): void
}

export function createTrees(
    trees: readonly Tree[],
    backdrop: readonly Tree[],
    quality: Quality,
    time: { value: number },
    noise: THREE.Texture,
    castShadows: boolean,
    /** The canvas is multisampled (see createMaterial). */
    coverage: boolean,
    /** Length of a shadow on flat ground, per metre of height. */
    shadowLength: number
): Trees {
    const group = new THREE.Group()
    const high = quality === 'high'
    const plain = createMaterial(time, noise, 'none', coverage, !high)
    const materials = [plain]
    let nearMat = plain
    let farMat = plain
    if (high) {
        nearMat = createMaterial(time, noise, 'near', coverage)
        farMat = createMaterial(time, noise, 'far', coverage)
        materials.push(nearMat, farMat)
    }
    const geometries: THREE.BufferGeometry[] = []
    // The near mesh holds every tree that is at least partly near.
    const nearRadius = LOD_END + LOD_MARGIN

    interface Set {
        list: Tree[]
        near: THREE.InstancedMesh | null
        /** Which tree is in each slot of the near mesh. */
        slots: Int32Array
    }
    const sets: Set[] = []
    /** The shadow meshes: only the trees whose shadow can reach the
     *  shadow area are in them. */
    interface CasterSet {
        list: Tree[]
        mesh: THREE.InstancedMesh
        slots: Int32Array
        count: number
    }
    const casters: CasterSet[] = []
    for (const kind of KINDS) {
        for (let variant = 0; variant < VARIANTS; variant++) {
            const list = trees.filter(
                (t) => t.kind === kind && variantOf(t) === variant
            )
            if (list.length === 0) {
                continue
            }
            // The far level always holds all trees and never changes.
            const farGeo = buildGeometry(kind, high ? 'far' : 'low', variant)
            geometries.push(farGeo)
            const far = new THREE.InstancedMesh(farGeo, farMat, list.length)
            far.castShadow = false
            far.frustumCulled = false
            group.add(far)
            if (castShadows) {
                // Shadows of all trees, near or far, come from one simple
                // mesh that is only drawn into the shadow map. So shadows
                // do not depend on the detail level, and stay cheap.
                const geo = buildGeometry(kind, 'shadow', variant)
                geometries.push(geo)
                const caster = new THREE.InstancedMesh(geo, plain, list.length)
                caster.castShadow = true
                caster.frustumCulled = false
                writeInstance(caster, 0, list[0])
                caster.count = 0
                const set: CasterSet = {
                    list,
                    mesh: caster,
                    slots: new Int32Array(list.length).fill(-1),
                    count: 0,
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
            let near: THREE.InstancedMesh | null = null
            if (high) {
                const nearGeo = buildGeometry(kind, 'near', variant)
                geometries.push(nearGeo)
                near = new THREE.InstancedMesh(nearGeo, nearMat, list.length)
                near.castShadow = false
                near.frustumCulled = false
                near.count = 0
                // setColorAt makes the colour buffer.
                writeInstance(near, 0, list[0])
                group.add(near)
            }
            list.forEach((t, i) => writeInstance(far, i, t))
            sets.push({
                list,
                near,
                slots: new Int32Array(list.length).fill(-1),
            })
        }
        const back = backdrop.filter((t) => t.kind === kind)
        if (back.length > 0) {
            const geo = buildGeometry(kind, 'backdrop', 0)
            geometries.push(geo)
            const mesh = new THREE.InstancedMesh(geo, plain, back.length)
            mesh.frustumCulled = false
            back.forEach((t, i) => writeInstance(mesh, i, t))
            group.add(mesh)
        }
    }

    let lastX = Infinity
    let lastZ = Infinity
    let shadowX = Infinity
    let shadowZ = Infinity
    let shadowHalf = 0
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
                        writeInstance(s.mesh, n, t)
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
        regroup(x, z) {
            if (!high) {
                return
            }
            // The margin is much larger than this step, so a tree is in
            // the near mesh well before any of it shows.
            if (Math.hypot(x - lastX, z - lastZ) < 3) {
                return
            }
            lastX = x
            lastZ = z
            for (const s of sets) {
                if (!s.near) {
                    continue
                }
                let n = 0
                let changed = false
                for (let i = 0; i < s.list.length; i++) {
                    const t = s.list[i]
                    if (Math.hypot(t.x - x, t.z - z) >= nearRadius) {
                        continue
                    }
                    if (s.slots[n] !== i) {
                        writeInstance(s.near, n, t)
                        s.slots[n] = i
                        changed = true
                    }
                    n++
                }
                s.near.count = n
                if (changed) {
                    s.near.instanceMatrix.needsUpdate = true
                    if (s.near.instanceColor) {
                        s.near.instanceColor.needsUpdate = true
                    }
                }
            }
        },
        dispose() {
            for (const g of geometries) {
                g.dispose()
            }
            for (const m of materials) {
                m.dispose()
            }
            group.traverse((o) => {
                if (o instanceof THREE.InstancedMesh) {
                    o.dispose()
                }
            })
        },
    }
}
