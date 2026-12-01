/*
 * Terrain: one smooth mesh from the heightfield (extended past the bounds
 * into soft wooded hills), a fine patch for the green, and a splat shader
 * that blends the surfaces with soft, organic edges.
 */
import * as THREE from 'three'

import { type HoleData, SURFACE_IDS, type Tree } from '../shared/hole'
import { ISLAND_SURFACE_IDS } from '../shared/island'
import { type HeightSampler, fieldRect } from './height'
import { type IslandMaps, SHORE_STEPS } from './islandMaps'
import { clamp, fbm, smoothstep } from './noise'

export type Quality = 'high' | 'low'

/** The waves at the shore, for the sea and for the sand they run up:
 *  phase for each metre toward the sea (a wave every 11 m), and phase for
 *  each second. */
export const SHORE_WAVE_K = 0.571
export const SHORE_WAVE_W = 0.75

export interface TerrainUniforms {
    uSplatA: { value: THREE.Texture }
    uSplatB: { value: THREE.Texture }
    uNoise: { value: THREE.Texture }
    /** Blades, clumps and grain for the ground near the camera. */
    uDetail: { value: THREE.Texture }
    uSplatRect: { value: THREE.Vector4 }
    uBounds: { value: THREE.Vector4 }
    uGreenRect: { value: THREE.Vector4 }
    /** x, z of the real shadow area and its radius. */
    uShadowArea: { value: THREE.Vector3 }
    /** Horizontal direction toward the sun, for the green slope shade. */
    uSunXZ: { value: THREE.Vector2 }
}

/** The island maps as uniforms, for the island mesh and for a hole that
 *  lies in the island. */
export interface WorldUniforms {
    uIsleC: { value: THREE.Texture }
    uIsleD: { value: THREE.Texture }
    uIsleRect: { value: THREE.Vector4 }
    uIsleN: { value: THREE.Texture }
    uIsleNRect: { value: THREE.Vector4 }
    /** The area the fine hole mesh covers; the island mesh leaves it out. */
    uHoleRect: { value: THREE.Vector4 }
    uHeight: { value: THREE.Texture }
    uHRect: { value: THREE.Vector4 }
    uHSize: { value: THREE.Vector2 }
    /** Focus x, z and the smallest cell of the island mesh. */
    uClip: { value: THREE.Vector3 }
    /** The clock, for the waves that run up the beach. */
    uTime: { value: number }
}

/** hole: one hole alone in wooded hills (as in Fairway). patch: a hole in
 *  the island. island: the island mesh. */
export type TerrainMode = 'hole' | 'patch' | 'island'

export interface Terrain {
    group: THREE.Group
    uniforms: TerrainUniforms
    /** Ground height anywhere, also outside the bounds. */
    ground: HeightSampler
    dispose(): void
}

// ---------------------------------------------------------------------
// Splat textures

function blur(
    src: Float32Array,
    w: number,
    h: number,
    sigma: number
): Float32Array {
    const radius = Math.max(1, Math.ceil(sigma * 2.5))
    const kernel: number[] = []
    let sum = 0
    for (let i = -radius; i <= radius; i++) {
        const k = Math.exp(-(i * i) / (2 * sigma * sigma))
        kernel.push(k)
        sum += k
    }
    for (let i = 0; i < kernel.length; i++) {
        kernel[i] /= sum
    }
    const tmp = new Float32Array(w * h)
    for (let y = 0; y < h; y++) {
        const row = y * w
        for (let x = 0; x < w; x++) {
            let acc = 0
            for (let k = -radius; k <= radius; k++) {
                const xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k
                acc += src[row + xx] * kernel[k + radius]
            }
            tmp[row + x] = acc
        }
    }
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let acc = 0
            for (let k = -radius; k <= radius; k++) {
                const yy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k
                acc += tmp[yy * w + x] * kernel[k + radius]
            }
            out[y * w + x] = acc
        }
    }
    return out
}

/** A box that casts a baked shadow (a building). */
export interface ShadowBox {
    x: number
    z: number
    rotation: number
    width: number
    depth: number
    height: number
}

/**
 * Draws soft tree shadows (and the shadows of boxes) in white on black into
 * a canvas that covers a rectangle of the ground. One texel is `texel`
 * metres.
 */
export function bakeShadows(
    trees: readonly Tree[],
    boxes: readonly ShadowBox[],
    sunDir: THREE.Vector3,
    originX: number,
    originZ: number,
    texel: number,
    w: number,
    h: number
): Uint8ClampedArray {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    const hyp = Math.hypot(sunDir.x, sunDir.z) || 1
    const reach = hyp / Math.max(sunDir.y, 0.1) // shadow length per metre
    const dx = -sunDir.x / hyp
    const dz = -sunDir.z / hyp
    const angle = Math.atan2(dz, dx)
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, 'rgba(255,255,255,0.9)')
    grad.addColorStop(0.55, 'rgba(255,255,255,0.8)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    // The fronds of a palm let more light through.
    const gradPalm = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradPalm.addColorStop(0, 'rgba(255,255,255,0.62)')
    gradPalm.addColorStop(0.6, 'rgba(255,255,255,0.5)')
    gradPalm.addColorStop(1, 'rgba(255,255,255,0)')
    for (const t of trees) {
        const pine = t.kind === 'pine'
        const palm = t.kind === 'palm'
        const centre = (palm ? 0.92 : pine ? 0.55 : 0.66) * t.height
        const vr = (palm ? 0.12 : pine ? 0.42 : 0.3) * t.height
        const bx = (t.x - originX) / texel
        const bz = (t.z - originZ) / texel
        const cx = bx + (dx * reach * centre) / texel
        const cz = bz + (dz * reach * centre) / texel
        const margin = (t.radius + vr * reach) / texel
        if (
            Math.max(bx, cx) < -margin ||
            Math.min(bx, cx) > w + margin ||
            Math.max(bz, cz) < -margin ||
            Math.min(bz, cz) > h + margin
        ) {
            continue
        }
        // Trunk.
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'
        ctx.lineWidth = Math.max(
            1.5,
            (palm ? t.height * 0.05 : t.radius * 0.16) / texel
        )
        ctx.beginPath()
        ctx.moveTo(bx, bz)
        ctx.lineTo(cx, cz)
        ctx.stroke()
        // Canopy.
        const along = Math.hypot(t.radius, vr * reach) * 1.12
        const across = t.radius * (pine ? 0.9 : palm ? 1.0 : 1.12)
        ctx.save()
        ctx.translate(cx, cz)
        ctx.rotate(angle)
        ctx.scale(along / texel, across / texel)
        ctx.fillStyle = palm ? gradPalm : grad
        ctx.beginPath()
        ctx.arc(0, 0, 1, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
    }
    if (boxes.length > 0) {
        // A box: its footprint swept along the shadow direction.
        ctx.fillStyle = 'rgba(255,255,255,0.86)'
        ctx.strokeStyle = 'rgba(255,255,255,0.4)'
        ctx.lineWidth = Math.max(1, 0.8 / texel)
        ctx.lineJoin = 'round'
        for (const b of boxes) {
            const c = Math.cos(b.rotation)
            const s = Math.sin(b.rotation)
            const len = b.height * reach
            const steps = Math.max(1, Math.ceil(len / (texel * 2)))
            for (let k = 0; k <= steps; k++) {
                const ox = (b.x - originX + (dx * len * k) / steps) / texel
                const oz = (b.z - originZ + (dz * len * k) / steps) / texel
                ctx.beginPath()
                for (let i = 0; i < 4; i++) {
                    const lx = ((i === 0 || i === 3 ? -1 : 1) * b.width) / 2
                    const lz = ((i < 2 ? -1 : 1) * b.depth) / 2
                    // Rotation about y: local +z turns toward +x.
                    const px = ox + (lx * c + lz * s) / texel
                    const pz = oz + (-lx * s + lz * c) / texel
                    if (i === 0) {
                        ctx.moveTo(px, pz)
                    } else {
                        ctx.lineTo(px, pz)
                    }
                }
                ctx.closePath()
                ctx.fill()
                if (k === steps) {
                    ctx.stroke()
                }
            }
        }
    }
    return ctx.getImageData(0, 0, w, h).data
}

interface Splat {
    texA: THREE.DataTexture
    texB: THREE.DataTexture
    rect: THREE.Vector4
}

/** Which masks a golf surface of the island belongs to (see buildSplat). */
const ISLAND_MEMBER: number[][] = ISLAND_SURFACE_IDS.map((id) => {
    switch (id) {
        case 'firstCut':
            return [0]
        case 'fairway':
            return [0, 1]
        case 'green':
            return [0, 1, 2]
        case 'tee':
            return [0, 1, 3]
        case 'bunker':
            return [4]
        case 'water':
            return [5]
        default:
            return []
    }
})

function buildSplat(
    hole: HoleData,
    ground: HeightSampler,
    shadowTrees: readonly Tree[],
    shadowBoxes: readonly ShadowBox[],
    sunDir: THREE.Vector3,
    world: IslandMaps | null
): Splat {
    const g = hole.surfaces
    const scale = g.cols * 2 <= 2048 && g.rows * 2 <= 2048 ? 2 : 1
    const w = g.cols * scale
    const h = g.rows * scale
    const count = w * h
    // 0 first cut or shorter, 1 fairway or shorter, 2 green, 3 tee,
    // 4 bunker, 5 water
    const masks: Float32Array[] = []
    for (let i = 0; i < 6; i++) {
        masks.push(new Float32Array(count))
    }
    const member: number[][] = SURFACE_IDS.map((id) => {
        switch (id) {
            case 'firstCut':
                return [0]
            case 'fairway':
                return [0, 1]
            case 'green':
                return [0, 1, 2]
            case 'tee':
                return [0, 1, 3]
            case 'bunker':
                return [4]
            case 'water':
                return [5]
            default:
                return []
        }
    })
    const texel = g.cellSize / scale
    const waterId = SURFACE_IDS.indexOf('water')
    const islandWater = ISLAND_SURFACE_IDS.indexOf('water')
    const NONE: number[] = []
    // On the island, the golf surfaces of other holes can lie inside this
    // rectangle. They come from the coarse island map, but only away from
    // the surfaces of this hole, so its own fine edges stay clean.
    const coarse = 4
    const cw = Math.ceil((g.cols * g.cellSize) / coarse) + 1
    const ch = Math.ceil((g.rows * g.cellSize) / coarse) + 1
    const own = world ? new Uint8Array(cw * ch) : null
    if (own) {
        for (let r = 0; r < g.rows; r++) {
            const cr = Math.floor((r * g.cellSize) / coarse)
            for (let c = 0; c < g.cols; c++) {
                const id = g.data[r * g.cols + c]
                if (id !== waterId && member[id].length > 0) {
                    own[cr * cw + Math.floor((c * g.cellSize) / coarse)] = 1
                }
            }
        }
    }
    const nearOwn = (cx: number, cz: number) => {
        for (let b = -1; b <= 1; b++) {
            for (let a = -1; a <= 1; a++) {
                const xx = cx + a
                const zz = cz + b
                if (
                    xx >= 0 &&
                    zz >= 0 &&
                    xx < cw &&
                    zz < ch &&
                    own![zz * cw + xx]
                ) {
                    return true
                }
            }
        }
        return false
    }
    for (let y = 0; y < h; y++) {
        const row = Math.floor(y / scale) * g.cols
        const cz = Math.floor(((y + 0.5) * texel) / coarse)
        for (let x = 0; x < w; x++) {
            const id = g.data[row + Math.floor(x / scale)]
            let m = member[id]
            if (world && (m.length === 0 || id === waterId)) {
                const other =
                    ISLAND_MEMBER[
                        world.surfaceAt(
                            g.originX + (x + 0.5) * texel,
                            g.originZ + (y + 0.5) * texel
                        )
                    ]
                if (id === waterId) {
                    // The water of a hole is a pond or the sea. Only a
                    // pond has a bed of its own; the island draws the sea.
                    m = other === ISLAND_MEMBER[islandWater] ? m : NONE
                } else if (
                    other.length > 0 &&
                    !nearOwn(Math.floor(((x + 0.5) * texel) / coarse), cz)
                ) {
                    m = other
                }
            }
            for (let k = 0; k < m.length; k++) {
                masks[m[k]][y * w + x] = 1
            }
        }
    }
    const sigma = 0.85 * scale
    const b = masks.map((m, i) => blur(m, w, h, i === 5 ? sigma * 1.6 : sigma))

    // Water depth (0 at the shore, 255 at 1.6 m or deeper), for the colour
    // of the water and of the bed under it.
    let depth: Uint8Array | null = null
    const bodies = world
        ? world.island.water.filter((body) =>
              body.outline.some(
                  (p) =>
                      p.x > g.originX - 20 &&
                      p.z > g.originZ - 20 &&
                      p.x < g.originX + g.cols * g.cellSize + 20 &&
                      p.z < g.originZ + g.rows * g.cellSize + 20
              )
          )
        : hole.water
    if (bodies.length > 0) {
        depth = new Uint8Array(count)
        const centres = bodies.map((body) => {
            let cx = 0
            let cz = 0
            for (const p of body.outline) {
                cx += p.x
                cz += p.z
            }
            const n = Math.max(1, body.outline.length)
            return { x: cx / n, z: cz / n, level: body.level }
        })
        const wet = b[5]
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * w + x
                if (wet[i] < 0.02) {
                    continue
                }
                const px = g.originX + (x + 0.5) * texel
                const pz = g.originZ + (y + 0.5) * texel
                let level = centres[0].level
                let best = Infinity
                for (const c of centres) {
                    const d = (c.x - px) ** 2 + (c.z - pz) ** 2
                    if (d < best) {
                        best = d
                        level = c.level
                    }
                }
                const d = (level - ground(px, pz)) / 1.6
                depth[i] = Math.round(clamp(d, 0, 1) * 255)
            }
        }
    }
    const shadow = bakeShadows(
        shadowTrees,
        shadowBoxes,
        sunDir,
        g.originX,
        g.originZ,
        texel,
        w,
        h
    )

    const a = new Uint8Array(count * 4)
    const bb = new Uint8Array(count * 4)
    for (let i = 0; i < count; i++) {
        a[i * 4] = b[0][i] * 255
        a[i * 4 + 1] = b[1][i] * 255
        a[i * 4 + 2] = b[2][i] * 255
        a[i * 4 + 3] = b[3][i] * 255
        bb[i * 4] = b[4][i] * 255
        bb[i * 4 + 1] = b[5][i] * 255
        bb[i * 4 + 2] = depth ? depth[i] : 0
        bb[i * 4 + 3] = shadow[i * 4]
    }
    const make = (data: Uint8Array) => {
        const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
        t.magFilter = THREE.LinearFilter
        t.minFilter = THREE.LinearMipmapLinearFilter
        t.generateMipmaps = true
        t.needsUpdate = true
        return t
    }
    return {
        texA: make(a),
        texB: make(bb),
        rect: new THREE.Vector4(
            g.originX,
            g.originZ,
            1 / (g.cols * g.cellSize),
            1 / (g.rows * g.cellSize)
        ),
    }
}

// ---------------------------------------------------------------------
// Shader

const sRGB = (hex: number) => new THREE.Color(hex)

const PALETTE = {
    uRough: sRGB(0x4e7133),
    uCut: sRGB(0x67933e),
    uFair: sRGB(0x86b24e),
    uGreen: sRGB(0xa3d064),
    uSand: sRGB(0xe9d8ab),
    uEarth: sRGB(0x5a4a2c),
    uBed: sRGB(0x2c3f36),
    uForest: sRGB(0x3a5228),
    uCanopy: sRGB(0x5d8a3c),
    uShallow: sRGB(0x7d8a5c),
    // Island.
    uLawn: sRGB(0x628546),
    uBeach: sRGB(0xf3e6c6),
    uRock: sRGB(0x91897a),
    uPath: sRGB(0xdcc79c),
    uPaved: sRGB(0xd2c9b8),
    uSeaTint: sRGB(0x1f7f8c),
}

const FRAG_PARS = /* glsl */ `
uniform sampler2D uSplatA;
uniform sampler2D uSplatB;
uniform sampler2D uNoise;
uniform sampler2D uDetail;
uniform vec4 uSplatRect;
uniform vec4 uBounds;
uniform vec4 uGreenRect;
uniform vec3 uShadowArea;
uniform vec2 uSunXZ;
uniform vec3 uRough;
uniform vec3 uCut;
uniform vec3 uFair;
uniform vec3 uGreen;
uniform vec3 uSand;
uniform vec3 uEarth;
uniform vec3 uBed;
uniform vec3 uForest;
uniform vec3 uCanopy;
uniform vec3 uShallow;
#ifdef FW_WORLD
uniform sampler2D uIsleC;
uniform sampler2D uIsleD;
uniform vec4 uIsleRect;
uniform vec3 uLawn;
uniform vec3 uBeach;
uniform vec3 uRock;
uniform vec3 uPath;
uniform vec3 uPaved;
uniform vec3 uSeaTint;
uniform float uTime;
#endif
#ifdef FW_WORLD
uniform sampler2D uIsleN;
uniform vec4 uIsleNRect;
#endif
#ifdef FW_ISLAND
uniform vec4 uHoleRect;
#endif
varying vec3 vFwPos;
varying vec3 vFwNormal;
float fwBakedLit = 1.0;
float fwBakedK = 1.0;
vec3 fwWorldN = vec3(0.0, 1.0, 0.0);

// Soft mowing stripes that fade out before they alias.
float fwStripes(vec2 p, vec2 dir, float width) {
    float ph = dot(p, dir) * (3.14159265 / width);
    float fw = fwidth(ph);
    float st = smoothstep(-0.4, 0.4, sin(ph));
    return mix(0.5, st, 1.0 - smoothstep(0.5, 1.7, fw));
}
`

const FRAG_COLOR = /* glsl */ `
{
    vec2 p = vFwPos.xz;
    #ifdef FW_MAIN
    // Inset a little: the fine patch overlaps the edge, so no pixel is lost.
    if (p.x > uGreenRect.x + 0.06 && p.x < uGreenRect.z - 0.06 && p.y > uGreenRect.y + 0.06 && p.y < uGreenRect.w - 0.06) discard;
    #endif
    #ifdef FW_ISLAND
    // The fine mesh of the current hole covers this area.
    if (p.x > uHoleRect.x && p.x < uHoleRect.z && p.y > uHoleRect.y && p.y < uHoleRect.w) discard;
    vec4 sn = texture2D(uIsleN, (p - uIsleNRect.xy) * uIsleNRect.zw);
    vec2 nxz = (sn.rg * 255.0 - 127.5) / 127.5;
    fwWorldN = vec3(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.0)), nxz.y);
    #else
    fwWorldN = normalize(vFwNormal);
    #endif
    vec2 suv = (p - uSplatRect.xy) * uSplatRect.zw;
    vec4 sa = texture2D(uSplatA, suv);
    vec4 sb = texture2D(uSplatB, suv);
    float nFine = texture2D(uNoise, p * 0.23).r;
    float nMed = texture2D(uNoise, p * 0.041).g;
    float nLarge = texture2D(uNoise, p * 0.0077).b;
    // Broad patches, 15 to 40 m across, so big areas are not one flat tone.
    float nPatch = texture2D(uNoise, p * 0.0131 + 0.37).r;
    // Very wide fields, 100 to 300 m across, at an angle to the other
    // scales, so no repeat of the noise shows from the air.
    float nMacro = texture2D(uNoise, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) * 0.00173 + 0.61).r;
    float camDist = length(vFwPos - cameraPosition);
    float nearK = 1.0 - smoothstep(6.0, 60.0, camDist);
    // Blades of grass and grains of sand, only near the camera. The detail
    // texture has a flat mean, so its mipmaps let it fade out by itself.
    float bladeK = 1.0 - smoothstep(6.0, 42.0, camDist);
    vec4 dFine = texture2D(uDetail, p * 0.57);
    float blade = dFine.r - 0.5;
    #ifdef FW_FINE
    float nGrain = texture2D(uNoise, p * 0.9).a;
    vec4 dWide = texture2D(uDetail, vec2(p.y, -p.x) * 0.21 + 0.31);
    float bladeWide = dWide.r - 0.5;
    float clump = dWide.g - 0.5;
    float bladeGreen = texture2D(uDetail, vec2(p.x + p.y, p.y - p.x) * 0.93).r - 0.5;
    float sandGrain = texture2D(uDetail, p * 1.7).b - 0.5;
    #else
    // The low tier reads the detail texture once and nothing more.
    float nGrain = dFine.g;
    float bladeWide = blade;
    float clump = nGrain - 0.5;
    float bladeGreen = blade;
    float sandGrain = dFine.b - 0.5;
    #endif

    float jit = (nMed - 0.5) * 0.1;
    float wCut = smoothstep(0.44, 0.56, sa.r + jit);
    float wFair = smoothstep(0.46, 0.54, sa.g + jit * 0.5);
    float wGreen = smoothstep(0.47, 0.53, sa.b);
    float wTee = smoothstep(0.46, 0.54, sa.a);
    float wSand = smoothstep(0.475, 0.525, sb.r + (nMed - 0.5) * 0.03);
    float wWater = smoothstep(0.42, 0.62, sb.g);

    #ifndef FW_WORLD
    vec2 dOut = max(max(uBounds.xy - p, p - uBounds.zw), 0.0);
    float outD = length(dOut);
    // Baked shadows fade out just past the bounds instead of on a line.
    float inRect = 1.0 - smoothstep(0.0, 14.0, outD + (nMed - 0.5) * 8.0);
    // The forest floor starts at an uneven line near the bounds, not on
    // the straight edge of the hole. It may reach a little into the rough.
    vec2 dIn = min(p - uBounds.xy, uBounds.zw - p);
    float edgeD = outD > 0.0 ? outD : -min(dIn.x, dIn.y);
    float wForest = smoothstep(-4.0, 20.0, edgeD + (nLarge - 0.5) * 30.0 + (nMed - 0.5) * 12.0);
    #else
    float inRect = 1.0;
    #endif

    // Rough: darker, mottled at several scales. Up close it is longer
    // grass: coarse blades, and tufts that stand a little darker.
    vec3 col = uRough * (0.8 + 0.4 * nMed) * (0.9 + 0.2 * nLarge);
    col *= 1.0 + (nFine - 0.5) * 0.22 + (nGrain - 0.5) * 0.14 * nearK;
    col *= 1.0 + (bladeWide * 0.5 + blade * 0.22) * bladeK + clump * 0.3 * nearK;
    col = mix(col, col * vec3(1.12, 1.04, 0.8), smoothstep(0.55, 0.8, nLarge) * 0.35);
    // Drier, lighter patches and lusher, darker ones.
    col *= mix(vec3(0.9, 0.95, 0.96), vec3(1.1, 1.06, 0.92), smoothstep(0.3, 0.72, nPatch));

    #ifdef FW_WORLD
    {
        vec2 iuv = (p - uIsleRect.xy) * uIsleRect.zw;
        vec4 sc = texture2D(uIsleC, iuv);
        vec4 sd = texture2D(uIsleD, iuv);
        float hh0 = vFwPos.y;
        float steep = 1.0 - fwWorldN.y;
        // Resort lawn and meadow: an even, fresh green.
        vec3 cLawn = uLawn * (0.86 + 0.28 * nMed) * (0.9 + 0.2 * nLarge);
        cLawn *= 1.0 + (nFine - 0.5) * 0.18 + (blade * 0.4 + bladeWide * 0.34) * bladeK + clump * 0.2 * nearK;
        // Meadow: wide, drier and lighter patches, and lusher ones.
        cLawn *= mix(vec3(0.9, 0.96, 0.95), vec3(1.12, 1.07, 0.86), smoothstep(0.3, 0.72, nPatch));
        cLawn = mix(cLawn, cLawn * vec3(1.14, 1.05, 0.8), smoothstep(0.5, 0.8, nLarge) * 0.4);
        // Whole fields differ: some are dry and straw yellow, some lush.
        // Near the shore the salt wind dries the grass, and high on the
        // hill it is cooler and darker.
        float dry = smoothstep(0.42, 0.78, nMacro + (nPatch - 0.5) * 0.35) * 0.7
            + (1.0 - smoothstep(1.0, 5.0, hh0)) * 0.3;
        cLawn = mix(cLawn, cLawn * vec3(1.2, 1.08, 0.72), dry * 0.55);
        cLawn *= mix(vec3(1.0), vec3(0.84, 0.94, 0.9), (1.0 - smoothstep(0.2, 0.5, nMacro)) * 0.6);
        cLawn *= mix(vec3(1.0), vec3(0.86, 0.93, 0.92), smoothstep(40.0, 150.0, hh0));
        // Clover and weeds: small, darker spots up close.
        cLawn *= 1.0 - smoothstep(0.62, 0.8, nFine) * smoothstep(0.5, 0.7, nPatch) * 0.16;
        // The rough of the island is this lawn left to grow: a soft, uneven
        // edge, and not as dark as the rough of a hole alone.
        col = mix(cLawn, mix(col, cLawn, 0.35), smoothstep(0.3, 0.7, sd.g + (nMed - 0.5) * 0.3 + (nPatch - 0.5) * 0.2));
        // On a slope the turf is thin and the earth shows through.
        col = mix(col, uEarth * vec3(1.5, 1.32, 1.05) * (0.8 + 0.4 * nFine), smoothstep(0.1, 0.2, steep + (nMed - 0.5) * 0.07) * 0.45);
        // Forest floor: shade, leaf litter, moss and bare earth.
        float wFloor = smoothstep(0.3, 0.7, sd.r + (nMed - 0.5) * 0.35);
        vec3 cFloor = mix(uForest * (0.8 + 0.36 * nMed), uEarth * (1.0 + 0.4 * nFine), smoothstep(0.5, 0.8, nFine) * 0.35);
        cFloor = mix(cFloor, uEarth * vec3(1.25, 1.02, 0.7), smoothstep(0.45, 0.8, nPatch) * 0.4);
        cFloor = mix(cFloor, uForest * vec3(0.95, 1.3, 0.75), smoothstep(0.55, 0.85, nLarge) * (1.0 - smoothstep(0.5, 0.7, nFine)) * 0.45);
        cFloor *= 1.0 + (bladeWide * 0.4 + blade * 0.2) * bladeK + clump * 0.4 * nearK + (nGrain - 0.5) * 0.2 * nearK;
        #ifdef FW_FINE
        {
            // Fallen leaves: small ochre, rust and pale flecks near the eye.
            vec4 lf = texture2D(uDetail, vec2(p.x - p.y, p.x + p.y) * 1.9 + 0.13);
            float leaf = smoothstep(0.66, 0.74, lf.g + (lf.b - 0.5) * 0.5) * (1.0 - smoothstep(4.0, 26.0, camDist));
            vec3 cLeaf = mix(vec3(0.34, 0.2, 0.08), vec3(0.5, 0.36, 0.12), nGrain) * (0.8 + 0.5 * nFine);
            cFloor = mix(cFloor, cLeaf, leaf * 0.55);
        }
        #endif
        col = mix(col, cFloor, wFloor);
        // Sand path: packed in the middle, loose and worn at the edges,
        // where the grass grows in as tufts.
        float tuftEdge = (dFine.r - 0.5) * 0.2 * bladeK;
        float wPath = smoothstep(0.36, 0.5, sc.b + (nFine - 0.5) * 0.08 + tuftEdge);
        col = mix(col, col * vec3(0.92, 0.86, 0.72), smoothstep(0.1, 0.34, sc.b) * 0.5);
        vec3 cPath = uPath * (0.92 + 0.13 * nMed) * (1.0 + sandGrain * 0.2 * bladeK + (nFine - 0.5) * 0.07);
        // The middle of the path is trodden pale; damp, darker places stay
        // in the hollows, and small stones lie in the sand.
        cPath *= mix(0.9, 1.04, smoothstep(0.55, 0.95, sc.b));
        cPath *= mix(vec3(1.0), vec3(0.86, 0.84, 0.8), smoothstep(0.6, 0.85, nPatch) * 0.5);
        cPath *= 1.0 - smoothstep(0.66, 0.74, nGrain) * 0.12 * nearK;
        col = mix(col, cPath, wPath);
        // Paving: pale stones with thin joints, each stone its own tone.
        float wPave = smoothstep(0.46, 0.54, sc.a + (nFine - 0.5) * 0.03);
        vec2 pv = vec2(p.x + p.y, p.y - p.x) * 1.3;
        vec2 pf = abs(fract(pv) - 0.5);
        float pfw = max(fwidth(pv.x), fwidth(pv.y));
        float stoneK = 1.0 - smoothstep(0.12, 0.45, pfw);
        float joint = smoothstep(0.455, 0.475 + pfw, max(pf.x, pf.y));
        vec4 stone = textureLod(uNoise, (floor(pv) + 0.5) / 256.0, 0.0);
        float tone = stone.a - 0.5;
        vec3 cPave = uPaved * (0.95 + 0.07 * nMed) * (1.0 + (tone * 0.2 - joint * 0.3) * stoneK + sandGrain * 0.1 * bladeK);
        // Some stones are warmer, some greyer; wide stains of weather; and
        // moss in the joints where the paving meets the grass.
        cPave *= mix(vec3(1.0), mix(vec3(1.05, 0.99, 0.9), vec3(0.93, 0.96, 1.0), stone.r), stoneK * 0.7);
        cPave *= mix(vec3(0.9, 0.89, 0.87), vec3(1.04, 1.03, 1.01), smoothstep(0.25, 0.75, nPatch * 0.6 + nLarge * 0.4));
        float mossy = joint * stoneK * (1.0 - smoothstep(0.5, 0.92, sc.a) * 0.75) * smoothstep(0.35, 0.6, nMed);
        cPave = mix(cPave, vec3(0.3, 0.4, 0.2), mossy * 0.5);
        col = mix(col, col * 0.86, smoothstep(0.28, 0.46, sc.a) * (1.0 - wPave));
        col = mix(col, cPave, wPave);
        // Beach: bright, fine sand with soft wind ripples.
        float wBeach = smoothstep(0.34, 0.66, sc.r + (nMed - 0.5) * 0.3 + tuftEdge * 0.6);
        float ripPh = (dot(p, vec2(0.42, 0.91)) + (nMed - 0.5) * 3.0) * (6.2832 / 0.55);
        float rip = sin(ripPh) * (1.0 - smoothstep(0.25, 0.95, fwidth(ripPh)));
        vec3 cBeach = uBeach * (0.95 + 0.07 * nMed) * (1.0 + sandGrain * 0.18 * bladeK + rip * 0.03);
        cBeach *= mix(vec3(0.96, 0.955, 0.94), vec3(1.03, 1.02, 0.99), nPatch);
        // Wide drifts of paler and of greyer sand.
        cBeach *= mix(vec3(0.95, 0.93, 0.9), vec3(1.03, 1.02, 1.0), smoothstep(0.25, 0.7, nMacro * 0.5 + nLarge * 0.5));
        // The tide line: a broken band of dark weed and small drift where
        // the last high water stopped, and shells and pebbles below it.
        float tideH = 0.62 + (nMed - 0.5) * 0.3 + (nLarge - 0.5) * 0.2;
        float wrack = (1.0 - smoothstep(0.0, 0.07, abs(hh0 - tideH))) * smoothstep(0.42, 0.62, nFine);
        cBeach = mix(cBeach, vec3(0.3, 0.25, 0.16), wrack * 0.55 * (1.0 - smoothstep(60.0, 220.0, camDist)));
        float shells = smoothstep(0.7, 0.78, nGrain) * (1.0 - smoothstep(0.1, 1.3, hh0)) * nearK;
        cBeach = mix(cBeach, mix(vec3(0.5, 0.45, 0.4), vec3(1.0, 0.97, 0.92), dFine.b), shells * 0.5);
        // Grass thins out in tufts where the lawn meets the sand.
        col = mix(col, cBeach, wBeach);
        // Rock: from the map, and wherever the land is steep.
        float wRock = max(smoothstep(0.38, 0.62, sc.g + (nMed - 0.5) * 0.24), smoothstep(0.2, 0.31, steep + (nFine - 0.5) * 0.05));
        // Layers of stone: bands that lie almost level, a little bent, each
        // with its own tone, and thin dark ledges between them.
        float bent = hh0 + (nLarge - 0.5) * 5.0 + dot(p, vec2(0.012, -0.008));
        vec2 sUv = vec2(dot(p, vec2(0.6, 0.8)) * 0.021, bent * 0.085);
        float strata = texture2D(uNoise, sUv).g;
        #ifdef FW_FINE
        float strataUp = texture2D(uNoise, sUv + vec2(0.0, 0.035)).g;
        float band = texture2D(uNoise, vec2(0.37, bent * 0.0113)).r;
        float streak = texture2D(uNoise, vec2(dot(p, vec2(0.8, -0.6)) * 0.19, hh0 * 0.012)).a;
        #else
        // The low tier reads the noise once for the rock.
        float strataUp = nMed;
        float band = fract(strata * 3.0 + nLarge);
        float streak = nFine;
        #endif
        vec3 cRock = uRock * (0.74 + 0.38 * strata + (nFine - 0.5) * 0.22 + (nGrain - 0.5) * 0.12 * nearK);
        // Warm sandstone, grey limestone and dark basalt.
        cRock *= mix(vec3(1.12, 1.0, 0.82), vec3(0.9, 0.95, 1.02), smoothstep(0.3, 0.7, band));
        cRock *= mix(1.0, 0.72, smoothstep(0.68, 0.8, band));
        // A ledge that sticks out is lit from above; under it is shade.
        cRock *= 1.0 + clamp((strata - strataUp) * 2.2, -0.3, 0.3) * smoothstep(0.12, 0.3, steep);
        cRock *= mix(vec3(1.05, 1.0, 0.92), vec3(0.94, 0.97, 1.02), nPatch);
        // Streaks of rain and rust run down the steep faces.
        cRock *= 1.0 - smoothstep(0.55, 0.8, streak) * 0.22 * smoothstep(0.25, 0.45, steep);
        // Ledges catch a little grass and lichen.
        cRock = mix(cRock, cRock * vec3(0.86, 0.98, 0.72), smoothstep(0.55, 0.8, nMed) * (1.0 - smoothstep(0.1, 0.35, steep)) * 0.6);
        cRock = mix(cRock, uLawn * (0.8 + 0.3 * nFine), smoothstep(0.6, 0.78, nPatch + (strataUp - 0.5) * 0.5) * (1.0 - smoothstep(0.16, 0.3, steep)) * 0.5);
        // The foot of a cliff is wet and dark from the spray, with a band
        // of green weed just above the water.
        float splash = 1.0 - smoothstep(0.5, 3.2, hh0 + (nMed - 0.5) * 1.2);
        cRock *= mix(vec3(1.0), vec3(0.52, 0.53, 0.5), splash);
        cRock = mix(cRock, vec3(0.16, 0.24, 0.12), (1.0 - smoothstep(0.1, 0.9, hh0 + (nFine - 0.5) * 0.4)) * 0.6);
        col = mix(col, cRock, wRock);
    }
    #endif

    // First cut: a shorter, even cut with faint narrow stripes.
    float stC = fwStripes(p, vec2(0.7071, 0.7071), 1.9);
    vec3 cCut = uCut * (0.93 + 0.14 * nMed) * (0.98 + 0.04 * stC);
    cCut *= 1.0 + (blade * 0.26 + bladeWide * 0.14) * bladeK + (nGrain - 0.5) * 0.06 * nearK;
    col = mix(col, cCut, wCut);

    // Fairway: diagonal stripes, and a fainter second pass across them.
    float stF = fwStripes(p, vec2(0.7071, 0.7071), 3.8);
    float stX = fwStripes(p, vec2(-0.7071, 0.7071), 3.8);
    vec3 cFair = uFair * (0.925 + 0.11 * stF + 0.04 * stX) * (0.96 + 0.08 * nLarge);
    cFair *= mix(vec3(0.955, 0.975, 0.97), vec3(1.045, 1.03, 0.96), smoothstep(0.3, 0.72, nPatch));
    cFair *= 1.0 + blade * 0.2 * bladeK + (nGrain - 0.5) * 0.04 * nearK;
    col = mix(col, cFair, wFair);

    // Tee box: fairway turf, cut finer, in narrow straight stripes.
    float stT = fwStripes(p, vec2(1.0, 0.0), 1.0);
    vec3 cTee = uFair * 1.04 * (0.96 + 0.08 * stT) * (1.0 + blade * 0.13 * bladeK);
    col = mix(col, cTee, wTee);

    // Green: smooth and bright with fine stripes and a very fine grain.
    float stG = fwStripes(p, vec2(0.7071, -0.7071), 1.15);
    vec3 cGreen = uGreen * (0.965 + 0.07 * stG) * (0.98 + 0.04 * nLarge);
    cGreen *= 1.0 + bladeGreen * 0.085 * bladeK;
    // The fringe: a ring of short, even turf about a metre wide around the
    // putting surface, with a thin seam where the two cuts meet.
    float fringe = smoothstep(0.1, 0.26, sa.b) * (1.0 - wGreen);
    vec3 cFringe = mix(uFair, uGreen, 0.38) * 0.95 * (0.98 + 0.04 * nMed);
    cFringe *= 1.0 + blade * 0.14 * bladeK;
    col = mix(col, cFringe, fringe * (1.0 - wSand) * 0.9);
    float seam = smoothstep(0.38, 0.47, sa.b) * (1.0 - wGreen);
    col = mix(col, col * 0.86, seam * 0.6);
    // Putting slopes are only a few percent, so plain lighting hardly shows
    // them. Shade the green a little by how it tilts toward the sun.
    float tilt = dot(fwWorldN.xz, uSunXZ);
    cGreen *= 1.0 + clamp(tilt * 5.0, -0.16, 0.16);
    col = mix(col, cGreen, wGreen);

    // Bunker: the turf darkens a little toward the edge, then a thin, clean
    // lip of earth, then warm sand.
    float lipTurf = smoothstep(0.2, 0.47, sb.r) * (1.0 - wSand);
    col *= 1.0 - 0.2 * lipTurf;
    float lip = smoothstep(0.405, 0.475, sb.r) * (1.0 - wSand);
    col = mix(col, uEarth * 0.9, lip * 0.85);
    vec3 cSand = uSand * (0.95 + 0.08 * nMed);
    // Fine grains up close.
    cSand *= 1.0 + sandGrain * 0.22 * bladeK + (nGrain - 0.5) * 0.05 * nearK;
    // The sand lies in shade just under the lip.
    cSand *= mix(0.8, 1.0, smoothstep(0.5, 0.82, sb.r));
    // Soft rake lines, gone before they could shimmer: gently wavy across
    // the floor, and a few that follow the edge of the bunker.
    float rakePh = (dot(p, vec2(0.83, 0.56)) + (nMed - 0.5) * 1.6) * (6.2832 / 0.32);
    float rake = sin(rakePh) * (1.0 - smoothstep(0.25, 0.95, fwidth(rakePh)));
    float ringPh = sb.r * 58.0;
    float ring = sin(ringPh) * (1.0 - smoothstep(0.25, 0.95, fwidth(ringPh)));
    float atEdge = 1.0 - smoothstep(0.62, 0.8, sb.r);
    cSand *= 1.0 + mix(0.04 * rake, 0.028 * ring, atEdge);
    cSand *= mix(vec3(0.97, 0.965, 0.95), vec3(1.03, 1.02, 0.99), nPatch);
    col = mix(col, cSand, wSand);

    // Water: the turf is wet and dark toward the shore, with a thin band
    // of damp earth at the waterline.
    float wetTurf = smoothstep(0.16, 0.42, sb.g);
    col *= mix(vec3(1.0), vec3(0.74, 0.78, 0.7), wetTurf);
    col = mix(col, uEarth * 0.72, smoothstep(0.34, 0.5, sb.g) * 0.72);
    // Under water: a pale shelf at the shore, a dark bed further in.
    col = mix(col, mix(uShallow, uBed, smoothstep(0.0, 0.5, sb.b)), wWater);

    #ifdef FW_WORLD
    {
        // The sea. Wet, darker sand in a band at the waterline; under the
        // water the bed loses its red first and goes turquoise, then blue.
        float hh = vFwPos.y;
        float wet = 1.0 - smoothstep(0.1, 0.5, hh + (nMed - 0.5) * 0.16);
        col *= mix(vec3(1.0), vec3(0.72, 0.71, 0.68), wet);
        float dsea = max(-hh, 0.0);
        // The waves run up the sand: the same wave as in the sea shader
        // (render/sea.ts), continued above the waterline. A thin sheet of
        // water with a line of foam at its front; it sinks into the sand
        // as it goes up.
        if (hh > -0.12 && hh < 0.5 && camDist < 500.0) {
            float fn = texture2D(uNoise, p * 0.11 + uTime * vec2(0.012, -0.009)).b;
            float off = (texture2D(uIsleN, (p - uIsleNRect.xy) * uIsleNRect.zw).a * 255.0 - 128.0) / FW_SHORE_STEPS;
            float ph = off * FW_WAVE_K + uTime * FW_WAVE_W + fn * 2.2;
            float crest = sin(ph);
            float reach = (1.0 - smoothstep(0.1, 0.34, hh)) * smoothstep(-0.12, 0.0, hh);
            // Behind the front the sand is under a film of water: it is
            // dark and mirrors the sky a little.
            float film = smoothstep(-0.2, 0.75, crest) * reach;
            col = mix(col, col * vec3(0.8, 0.86, 0.9) + vec3(0.03, 0.045, 0.055), film * 0.6);
            float fn2 = texture2D(uNoise, p * 0.53).r;
            float front = smoothstep(0.78, 0.97, crest) * reach;
            float lace = smoothstep(0.2, 0.75, crest) * smoothstep(0.52, 0.7, fn2) * reach * 0.5;
            float fade = 1.0 - smoothstep(350.0, 500.0, camDist);
            col = mix(col, vec3(0.97, 0.985, 0.98), clamp(front * (0.55 + 0.45 * fn2) + lace, 0.0, 1.0) * 0.85 * fade);
        }
        // The bed: bars of pale sand, and dark fields of sea grass and
        // reef where the water is a few metres deep.
        float reef = smoothstep(0.52, 0.7, nPatch * 0.55 + nMacro * 0.45 + (nMed - 0.5) * 0.2) * smoothstep(0.8, 2.2, dsea) * (1.0 - smoothstep(5.0, 9.0, dsea));
        col = mix(col, col * vec3(0.4, 0.52, 0.42), reef * 0.75);
        col *= mix(1.0, 1.08, smoothstep(0.5, 0.8, nLarge) * step(0.01, dsea));
        #ifdef FW_FINE
        if (dsea > 0.0 && dsea < 3.5 && camDist < 160.0) {
            // The light of the sun, bent by the ripples: a net of bright
            // lines that drifts over the bed of the shallows.
            vec2 cuv = p * 0.33;
            float c1 = texture2D(uNoise, cuv + uTime * vec2(0.017, 0.011)).g;
            float c2 = texture2D(uNoise, cuv * 1.37 - uTime * vec2(0.013, 0.019) + 0.4).r;
            float net = 1.0 - abs(c1 - c2) * 5.5;
            float caust = smoothstep(0.55, 1.0, net) * smoothstep(0.02, 0.4, dsea) * (1.0 - smoothstep(1.6, 3.5, dsea));
            col *= 1.0 + caust * 0.3 * (1.0 - smoothstep(90.0, 160.0, camDist));
        }
        #endif
        col *= exp(-dsea * vec3(0.42, 0.1, 0.08));
        col = mix(col, uSeaTint, 1.0 - exp(-dsea * 0.2));
    }
    #else
    // Beyond the bounds: forest floor.
    // Far outside, past the last trees, the land reads as tree tops.
    // Two scales at different angles, soft and low in contrast, so no
    // repeat shows from high up.
    vec2 q = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6);
    float crown = texture2D(uNoise, p * 0.043 + 0.11).g * 0.55
        + texture2D(uNoise, q * 0.0173 + 0.53).r * 0.45;
    vec3 cFar = mix(uForest * 1.12, uCanopy * 0.93, smoothstep(0.1, 0.9, crown)) * (0.9 + 0.2 * nLarge);
    // Under the backdrop trees the floor is in shade.
    vec3 cNear = uForest * (0.5 + 0.3 * nMed);
    vec3 cForest = mix(cNear, cFar, smoothstep(50.0, 140.0, outD + (nLarge - 0.5) * 50.0));
    col = mix(col, cForest, wForest * (outD > 0.0 ? 1.0 : 1.0 - wCut));
    #endif

    diffuseColor.rgb = col;

    fwBakedLit = 1.0 - sb.a * inRect * 0.88;
    #ifdef FW_REAL_SHADOWS
    fwBakedK = smoothstep(uShadowArea.z * 0.72, uShadowArea.z * 0.96, distance(p, uShadowArea.xy));
    #endif
}
`

/** The island mesh takes its normal from a map, so its light does not
 *  change with the detail level of the mesh. */
const FRAG_NORMAL = /* glsl */ `#include <normal_fragment_begin>
#ifdef FW_ISLAND
normal = normalize(mat3(viewMatrix) * fwWorldN);
#endif`

const VERT_PARS = /* glsl */ `
varying vec3 vFwPos;
varying vec3 vFwNormal;
#ifdef FW_ISLAND
uniform highp sampler2D uHeight;
uniform vec4 uHRect;
uniform vec2 uHSize;
uniform vec3 uClip;
attribute float aLevel;
// The same bilinear height as on the CPU, so things stand on the ground.
float fwHeightAt(vec2 w) {
    vec2 g = clamp((w - uHRect.xy) * uHRect.z, vec2(0.0), uHSize - 1.001);
    ivec2 i = ivec2(floor(g));
    vec2 f = g - vec2(i);
    float a = texelFetch(uHeight, i, 0).r;
    float b = texelFetch(uHeight, i + ivec2(1, 0), 0).r;
    float c = texelFetch(uHeight, i + ivec2(0, 1), 0).r;
    float d = texelFetch(uHeight, i + ivec2(1, 1), 0).r;
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
#endif
`

/**
 * The island mesh: rings of cells around a focus point, each ring with
 * cells twice as large as the one inside it. A ring snaps to its own cells,
 * so a vertex always samples the same place, and toward its outer edge it
 * moves its odd vertices onto the grid of the next ring. So the rings join
 * without cracks and nothing pops when the focus moves.
 */
const VERT_BEGIN_ISLAND = /* glsl */ `
vec3 transformed;
{
    float fwS = uClip.z * exp2(aLevel);
    vec2 fwO = floor(uClip.xy / (2.0 * fwS) + 0.5) * 2.0 * fwS;
    vec2 fwW = fwO + position.xz * fwS;
    float fwD = max(abs(fwW.x - uClip.x), abs(fwW.y - uClip.y)) / fwS;
    float fwK = smoothstep(FW_MORPH0, FW_MORPH1, fwD);
    fwW -= mod(position.xz, 2.0) * fwS * fwK;
    float fwH = fwHeightAt(fwW);
    vFwPos = vec3(fwW.x, fwH, fwW.y);
    // Far away the depth buffer cannot tell the sea from a flat bed just
    // under it. Make the bed steeper there; its colour uses the true depth.
    if (fwH < 0.0) {
        fwH *= 1.0 + max(distance(vFwPos, cameraPosition) - 250.0, 0.0) / 140.0;
    }
    transformed = vec3(fwW.x, fwH, fwW.y);
    vFwNormal = vec3(0.0, 1.0, 0.0);
}
`

/** Patches the stock lights chunk so the sun uses baked shadows far away. */
function lightsChunk(): string {
    let chunk = THREE.ShaderChunk.lights_fragment_begin
    const re =
        /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*);/
    if (re.test(chunk)) {
        chunk = chunk.replace(
            re,
            'directLight.color *= mix( $1, fwBakedLit, fwBakedK );'
        )
    }
    chunk = chunk.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        /* glsl */ `getDirectionalLightInfo( directionalLight, directLight );
        #if !defined( USE_SHADOWMAP ) || ( NUM_DIR_LIGHT_SHADOWS == 0 )
        directLight.color *= fwBakedLit;
        #endif`
    )
    return chunk
}

export interface TerrainMaterialOptions {
    mode: TerrainMode
    /** Leaves out the area of the fine green patch. */
    main: boolean
    realShadows: boolean
    fine: boolean
    /** Half the number of cells across a ring (island mode). */
    ringHalf?: number
}

export function createTerrainMaterial(
    uniforms: TerrainUniforms,
    world: WorldUniforms | null,
    opts: TerrainMaterialOptions
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff })
    const colors: Record<string, { value: THREE.Color }> = {}
    for (const [k, v] of Object.entries(PALETTE)) {
        colors[k] = { value: v }
    }
    const island = opts.mode === 'island'
    mat.defines = {}
    if (opts.main) {
        mat.defines.FW_MAIN = ''
    }
    if (opts.realShadows) {
        mat.defines.FW_REAL_SHADOWS = ''
    }
    if (opts.fine) {
        mat.defines.FW_FINE = ''
    }
    if (opts.mode !== 'hole') {
        mat.defines.FW_WORLD = ''
        mat.defines.FW_WAVE_K = SHORE_WAVE_K.toFixed(3)
        mat.defines.FW_SHORE_STEPS = SHORE_STEPS.toFixed(1)
        mat.defines.FW_WAVE_W = SHORE_WAVE_W.toFixed(2)
    }
    if (island) {
        const half = opts.ringHalf ?? 32
        mat.defines.FW_ISLAND = ''
        mat.defines.FW_MORPH0 = (half * 0.5).toFixed(1)
        mat.defines.FW_MORPH1 = (half * 0.78).toFixed(1)
    }
    if (opts.mode === 'patch') {
        // The fine hole mesh lies a little into the island mesh at its
        // edge. There it must win.
        mat.polygonOffset = true
        mat.polygonOffsetFactor = -1
        mat.polygonOffsetUnits = -2
    }
    mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, colors, world ?? {})
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\n' + VERT_PARS)
            .replace(
                '#include <begin_vertex>',
                island
                    ? VERT_BEGIN_ISLAND
                    : '#include <begin_vertex>\nvFwPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvFwNormal = normal;'
            )
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
            .replace('#include <map_fragment>', FRAG_COLOR)
            .replace('#include <normal_fragment_begin>', FRAG_NORMAL)
            .replace('#include <lights_fragment_begin>', lightsChunk())
    }
    mat.customProgramCacheKey = () =>
        `fw-terrain-${opts.mode}-${opts.main ? 1 : 0}-${opts.realShadows ? 1 : 0}-${opts.fine ? 1 : 0}-${opts.ringHalf ?? 0}`
    return mat
}

// ---------------------------------------------------------------------
// Geometry

function gridGeometry(
    xs: number[],
    zs: number[],
    height: (x: number, z: number, ix: number, iz: number) => number,
    normalAt: (x: number, z: number, out: THREE.Vector3) => void
): THREE.BufferGeometry {
    const nx = xs.length
    const nz = zs.length
    const pos = new Float32Array(nx * nz * 3)
    const nor = new Float32Array(nx * nz * 3)
    const n = new THREE.Vector3()
    let k = 0
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            const x = xs[i]
            const z = zs[j]
            pos[k] = x
            pos[k + 1] = height(x, z, i, j)
            pos[k + 2] = z
            normalAt(x, z, n)
            nor[k] = n.x
            nor[k + 1] = n.y
            nor[k + 2] = n.z
            k += 3
        }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6)
    k = 0
    for (let j = 0; j < nz - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
            const a = j * nx + i
            const b = a + 1
            const c = a + nx
            const d = c + 1
            idx[k++] = a
            idx[k++] = c
            idx[k++] = b
            idx[k++] = b
            idx[k++] = c
            idx[k++] = d
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    geo.setIndex(new THREE.BufferAttribute(idx, 1))
    geo.computeBoundingSphere()
    geo.computeBoundingBox()
    return geo
}

/** Inner coordinates at a step, with rings of growing cells around them. */
function axis(
    min: number,
    max: number,
    step: number,
    rings: number,
    growth: number
): number[] {
    const out: number[] = []
    for (let v = min; v < max - 1e-6; v += step) {
        out.push(v)
    }
    out.push(max)
    let s = step * 2
    let lo = min
    let hi = max
    for (let i = 0; i < rings; i++) {
        lo -= s
        hi += s
        out.unshift(lo)
        out.push(hi)
        s *= growth
    }
    return out
}

/**
 * Ground height anywhere. Past the terrain edge the land rolls up into low
 * hills, so the horizon is a soft wooded ridge instead of an edge.
 */
export function createGround(
    hole: HoleData,
    sampler: HeightSampler
): HeightSampler {
    const tr = fieldRect(hole.terrain)
    return (x, z) => {
        const ox = Math.max(tr.minX - x, 0, x - tr.maxX)
        const oz = Math.max(tr.minZ - z, 0, z - tr.maxZ)
        if (ox === 0 && oz === 0) {
            return sampler(x, z)
        }
        const d = Math.hypot(ox, oz)
        const edge = sampler(
            clamp(x, tr.minX, tr.maxX),
            clamp(z, tr.minZ, tr.maxZ)
        )
        const roll =
            (fbm(x / 70, z / 70, 2, 3) - 0.5) * 5 * smoothstep(0, 40, d)
        const hills =
            smoothstep(25, 380, d) *
            (6 + 46 * fbm(x / 330 + 5.3, z / 330 + 9.1, 3, 7))
        return edge + roll + hills
    }
}

/** Width of the band at the edge of a hole in the island where its ground
 *  blends into the island ground, in m. */
export const HOLE_EDGE_BLEND = 4
/** How far the island mesh reaches into the area of the hole mesh, in m. */
export const HOLE_OVERLAP = 1.5

/**
 * Ground height for a hole that lies in the island: the hole inside its
 * terrain, the island outside, and a short blend at the edge so the two
 * meshes meet without a step.
 */
export function createWorldGround(
    hole: HoleData,
    sampler: HeightSampler,
    island: HeightSampler
): HeightSampler {
    const tr = fieldRect(hole.terrain)
    return (x, z) => {
        const d = Math.min(x - tr.minX, tr.maxX - x, z - tr.minZ, tr.maxZ - z)
        if (d <= 0) {
            return island(x, z)
        }
        if (d >= HOLE_EDGE_BLEND) {
            return sampler(x, z)
        }
        const k = smoothstep(0, HOLE_EDGE_BLEND, d)
        const a = island(x, z)
        return a + (sampler(x, z) - a) * k
    }
}

export interface TerrainWorld {
    maps: IslandMaps
    uniforms: WorldUniforms
}

/**
 * The terrain of one hole. Without `world` it is the hole alone, with hills
 * around it. With `world` it is the fine mesh of a hole in the island:
 * `ground` must then be the blended ground (createWorldGround), and the
 * island mesh draws everything outside the terrain of the hole.
 */
export function createTerrain(
    hole: HoleData,
    sampler: HeightSampler,
    ground: HeightSampler,
    quality: Quality,
    noise: THREE.Texture,
    detail: THREE.Texture,
    sunDir: THREE.Vector3,
    shadowTrees: readonly Tree[],
    realShadows: boolean,
    world: TerrainWorld | null = null,
    shadowBoxes: readonly ShadowBox[] = []
): Terrain {
    const tr = fieldRect(hole.terrain)
    const gr = fieldRect(hole.greenField)
    const hasGreen = hole.greenField.cols > 1 && hole.greenField.rows > 1

    const normalAt =
        (e: number) => (x: number, z: number, out: THREE.Vector3) => {
            const hx = ground(x + e, z) - ground(x - e, z)
            const hz = ground(x, z + e) - ground(x, z - e)
            out.set(-hx, 2 * e, -hz).normalize()
        }

    const splat = buildSplat(
        hole,
        world ? ground : sampler,
        shadowTrees,
        shadowBoxes,
        sunDir,
        world ? world.maps : null
    )
    const b = hole.bounds
    const uniforms: TerrainUniforms = {
        uSplatA: { value: splat.texA },
        uSplatB: { value: splat.texB },
        uNoise: { value: noise },
        uDetail: { value: detail },
        uSplatRect: { value: splat.rect },
        uBounds: { value: new THREE.Vector4(b.minX, b.minZ, b.maxX, b.maxZ) },
        uGreenRect: {
            value: hasGreen
                ? new THREE.Vector4(gr.minX, gr.minZ, gr.maxX, gr.maxZ)
                : new THREE.Vector4(1, 1, 0, 0),
        },
        uShadowArea: { value: new THREE.Vector3(0, 0, 1) },
        uSunXZ: {
            value: new THREE.Vector2(sunDir.x, sunDir.z).normalize(),
        },
    }
    const mode: TerrainMode = world ? 'patch' : 'hole'

    const group = new THREE.Group()
    const high = quality === 'high'
    const cell = hole.terrain.cellSize
    const step = cell * (high ? 1 : 2)
    const rings = world ? 0 : high ? 24 : 15
    let xs = axis(tr.minX, tr.maxX, step, rings, high ? 1.22 : 1.38)
    let zs = axis(tr.minZ, tr.maxZ, step, rings, high ? 1.22 : 1.38)
    if (world) {
        // A skirt at the edge hides any gap to the island mesh.
        xs = [xs[0], ...xs, xs[xs.length - 1]]
        zs = [zs[0], ...zs, zs[zs.length - 1]]
    }
    const inner = normalAt(Math.max(cell, 0.5))
    const outer = normalAt(6)
    const mainGeo = gridGeometry(
        xs,
        zs,
        (x, z, i, j) => {
            const skirt =
                world !== null &&
                (i === 0 ||
                    j === 0 ||
                    i === xs.length - 1 ||
                    j === zs.length - 1)
            return ground(x, z) - (skirt ? 2.5 : 0)
        },
        (x, z, out) => {
            const inside =
                x >= tr.minX && x <= tr.maxX && z >= tr.minZ && z <= tr.maxZ
            if (inside) {
                inner(x, z, out)
            } else {
                outer(x, z, out)
            }
        }
    )
    const mainMat = createTerrainMaterial(
        uniforms,
        world ? world.uniforms : null,
        { mode, main: true, realShadows, fine: high }
    )
    const main = new THREE.Mesh(mainGeo, mainMat)
    main.receiveShadow = true
    main.frustumCulled = false
    main.name = 'hole'
    group.add(main)

    let patchGeo: THREE.BufferGeometry | null = null
    let patchMat: THREE.Material | null = null
    if (hasGreen) {
        // The green at fine resolution, with a short skirt that hides any
        // hairline gap to the coarse mesh.
        const g = hole.greenField
        const gs = high ? 2 : 4
        const line = (count: number, origin: number) => {
            const v: number[] = []
            for (let i = 0; i < count - 1; i += gs) {
                v.push(origin + i * g.cellSize)
            }
            v.push(origin + (count - 1) * g.cellSize)
            return [v[0], ...v, v[v.length - 1]]
        }
        const pxs = line(g.cols, g.originX)
        const pzs = line(g.rows, g.originZ)
        const fine = normalAt(Math.max(g.cellSize * 2, 0.4))
        patchGeo = gridGeometry(
            pxs,
            pzs,
            (x, z, i, j) => {
                const skirt =
                    i === 0 ||
                    j === 0 ||
                    i === pxs.length - 1 ||
                    j === pzs.length - 1
                return ground(x, z) - (skirt ? 0.4 : 0)
            },
            (x, z, out) => {
                // Stay inside the field so the normals use the fine data.
                const e = g.cellSize * 2
                fine(
                    clamp(x, gr.minX + e, gr.maxX - e),
                    clamp(z, gr.minZ + e, gr.maxZ - e),
                    out
                )
            }
        )
        patchMat = createTerrainMaterial(
            uniforms,
            world ? world.uniforms : null,
            { mode, main: false, realShadows, fine: high }
        )
        const patch = new THREE.Mesh(patchGeo, patchMat)
        patch.receiveShadow = true
        group.add(patch)
    }

    return {
        group,
        uniforms,
        ground,
        dispose() {
            mainGeo.dispose()
            mainMat.dispose()
            patchGeo?.dispose()
            patchMat?.dispose()
            splat.texA.dispose()
            splat.texB.dispose()
        },
    }
}

// ---------------------------------------------------------------------
// The island mesh

export interface IslandTerrain {
    group: THREE.Group
    /** The island maps with the splat names of a hole, for the water and
     *  other users of TerrainUniforms. */
    uniforms: TerrainUniforms
    world: WorldUniforms
    /** Moves the rings. `reach` is the distance from the camera to the
     *  ground it looks at; from high up the cells get larger. */
    setFocus(x: number, z: number, reach: number): void
    /** The terrain rectangle of the current hole, or null. */
    setHoleRect(
        rect: { minX: number; minZ: number; maxX: number; maxZ: number } | null
    ): void
    dispose(): void
}

export function createIslandTerrain(
    maps: IslandMaps,
    quality: Quality,
    noise: THREE.Texture,
    detail: THREE.Texture,
    sunDir: THREE.Vector3,
    realShadows: boolean,
    time: { value: number }
): IslandTerrain {
    const high = quality === 'high'
    const half = high ? 48 : 32
    const levels = 6
    const cell = maps.island.terrain.cellSize
    const hole = half / 2 - 2

    // One geometry for all rings. A vertex is (column, 0, row) in cells of
    // its ring, plus the ring number.
    const pos: number[] = []
    const lvl: number[] = []
    const idx: number[] = []
    const side = 2 * half + 1
    for (let l = 0; l < levels; l++) {
        const base = pos.length / 3
        for (let j = -half; j <= half; j++) {
            for (let i = -half; i <= half; i++) {
                pos.push(i, 0, j)
                lvl.push(l)
            }
        }
        for (let j = -half; j < half; j++) {
            for (let i = -half; i < half; i++) {
                // The finer ring covers the middle.
                if (l > 0 && i >= -hole && i < hole && j >= -hole && j < hole) {
                    continue
                }
                const a = base + (j + half) * side + (i + half)
                const b = a + 1
                const c = a + side
                const d = c + 1
                idx.push(a, c, b, b, c, d)
            }
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const nor = new Float32Array(pos.length)
    for (let i = 1; i < nor.length; i += 3) {
        nor[i] = 1
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    geo.setAttribute('aLevel', new THREE.Float32BufferAttribute(lvl, 1))
    geo.setIndex(idx)

    const uniforms: TerrainUniforms = {
        uSplatA: { value: maps.texA },
        uSplatB: { value: maps.texB },
        uNoise: { value: noise },
        uDetail: { value: detail },
        uSplatRect: { value: maps.splatRect },
        uBounds: { value: new THREE.Vector4(0, 0, 0, 0) },
        uGreenRect: { value: new THREE.Vector4(1, 1, 0, 0) },
        uShadowArea: { value: new THREE.Vector3(0, 0, 1) },
        uSunXZ: {
            value: new THREE.Vector2(sunDir.x, sunDir.z).normalize(),
        },
    }
    const world: WorldUniforms = {
        uIsleC: { value: maps.texC },
        uIsleD: { value: maps.texD },
        uIsleRect: { value: maps.splatRect },
        uIsleN: { value: maps.texN },
        uIsleNRect: { value: maps.nRect },
        uHoleRect: { value: new THREE.Vector4(1, 1, 0, 0) },
        uHeight: { value: maps.texHeight },
        uHRect: { value: maps.hRect },
        uHSize: { value: maps.hSize },
        uClip: { value: new THREE.Vector3(0, 0, cell) },
        uTime: time,
    }
    const mat = createTerrainMaterial(uniforms, world, {
        mode: 'island',
        main: false,
        realShadows,
        fine: high,
        ringHalf: half,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.name = 'island'
    const group = new THREE.Group()
    group.add(mesh)

    let step = 0
    return {
        group,
        uniforms,
        world,
        setFocus(x, z, reach) {
            // A cell should stay a few pixels wide where the camera looks.
            const want = Math.log2(Math.max(reach, 1) / 640)
            // Change the size only when it is clearly needed.
            if (want > step + 0.7) {
                step = Math.min(4, Math.floor(want + 0.3))
            } else if (want < step - 0.7) {
                step = Math.max(0, Math.ceil(want - 0.3))
            }
            world.uClip.value.set(x, z, cell * 2 ** Math.max(0, step))
        },
        setHoleRect(rect) {
            if (rect) {
                world.uHoleRect.value.set(
                    rect.minX + HOLE_OVERLAP,
                    rect.minZ + HOLE_OVERLAP,
                    rect.maxX - HOLE_OVERLAP,
                    rect.maxZ - HOLE_OVERLAP
                )
            } else {
                world.uHoleRect.value.set(1, 1, 0, 0)
            }
        },
        dispose() {
            geo.dispose()
            mat.dispose()
        },
    }
}
