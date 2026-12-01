/*
 * The island as textures: the height of the whole map, its normals and sea
 * depth, and the ground types as soft masks. The island mesh, the sea, the
 * ponds and the fine mesh of a hole all read these.
 *
 * Mask channels:
 *   A: first cut or shorter, fairway or shorter, green, tee
 *   B: bunker, pond water, pond depth, baked shadow
 *   C: beach (and the sea bed), rock, sand path, paving
 *   D: forest floor, rough
 *   N: normal x, normal z, sea depth (square root of depth / 12 m),
 *      distance to the shore of the sea (128 is the waterline, one step
 *      is 0.5 m, more is out at sea)
 */
import * as THREE from 'three'

import type { Tree } from '../shared/hole'
import {
    ISLAND_SURFACE_IDS,
    type IslandData,
    type IslandSurfaceId,
    SEA_LEVEL,
} from '../shared/island'
import { type HeightSampler, sampleField } from './height'
import { clamp } from './noise'
import { type Quality, type ShadowBox, bakeShadows } from './terrain'

export interface IslandMaps {
    island: IslandData
    /** Terrain height of the island (the sea floor under the sea). */
    height: HeightSampler
    /** Index into ISLAND_SURFACE_IDS at a point ('sea' off the map). */
    surfaceAt(x: number, z: number): number
    texA: THREE.DataTexture
    texB: THREE.DataTexture
    texC: THREE.DataTexture
    texD: THREE.DataTexture
    texN: THREE.DataTexture
    texHeight: THREE.DataTexture
    /** Origin x, z and 1 / size of the mask textures. */
    splatRect: THREE.Vector4
    /** The same for the normal texture (its texels sit on grid points). */
    nRect: THREE.Vector4
    /** Origin x, z and 1 / cell of the height texture. */
    hRect: THREE.Vector4
    hSize: THREE.Vector2
    dispose(): void
}

export const SEA_DEPTH_RANGE = 12
/** Steps of the shore distance in the N map for each metre. */
export const SHORE_STEPS = 2

const ID = (id: IslandSurfaceId) => ISLAND_SURFACE_IDS.indexOf(id)

/** A light blur (1 2 1) of some channels of an interleaved byte image. */
function blur121(
    data: Uint8Array,
    w: number,
    h: number,
    stride: number,
    channels: readonly number[]
) {
    const line = new Uint8Array(Math.max(w, h))
    for (const ch of channels) {
        for (let y = 0; y < h; y++) {
            let o = y * w * stride + ch
            let any = 0
            for (let x = 0; x < w; x++) {
                const v = data[o + x * stride]
                line[x] = v
                any |= v
            }
            if (any === 0) {
                continue
            }
            let prev = line[0]
            for (let x = 0; x < w; x++) {
                const cur = line[x]
                const next = x + 1 < w ? line[x + 1] : cur
                data[o] = (prev + 2 * cur + next + 2) >> 2
                prev = cur
                o += stride
            }
        }
        for (let x = 0; x < w; x++) {
            let o = x * stride + ch
            let any = 0
            for (let y = 0; y < h; y++) {
                const v = data[o + y * w * stride]
                line[y] = v
                any |= v
            }
            if (any === 0) {
                continue
            }
            let prev = line[0]
            const rowStep = w * stride
            for (let y = 0; y < h; y++) {
                const cur = line[y]
                const next = y + 1 < h ? line[y + 1] : cur
                data[o] = (prev + 2 * cur + next + 2) >> 2
                prev = cur
                o += rowStep
            }
        }
    }
}

function pointInOutline(
    outline: readonly { x: number; z: number }[],
    x: number,
    z: number
): boolean {
    let inside = false
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const a = outline[i]
        const b = outline[j]
        if (
            a.z > z !== b.z > z &&
            x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x
        ) {
            inside = !inside
        }
    }
    return inside
}

export function buildIslandMaps(
    island: IslandData,
    quality: Quality,
    sunDir: THREE.Vector3,
    shadowTrees: readonly Tree[],
    shadowBoxes: readonly ShadowBox[]
): IslandMaps {
    const t = island.terrain
    const s = island.surfaces
    const height: HeightSampler = (x, z) => sampleField(t, x, z)
    const sea = ID('sea')
    const surfaceAt = (x: number, z: number) => {
        const c = Math.floor((x - s.originX) / s.cellSize)
        const r = Math.floor((z - s.originZ) / s.cellSize)
        if (c < 0 || r < 0 || c >= s.cols || r >= s.rows) {
            return sea
        }
        return s.data[r * s.cols + c]
    }

    // --- Masks. The low tier keeps them at half the size.
    const step = quality === 'low' && Math.max(s.cols, s.rows) > 1024 ? 2 : 1
    const w = Math.ceil(s.cols / step)
    const h = Math.ceil(s.rows / step)
    const texel = s.cellSize * step
    const a = new Uint8Array(w * h * 4)
    const b = new Uint8Array(w * h * 4)
    const c = new Uint8Array(w * h * 4)
    const d = new Uint8Array(w * h * 2)
    // For each ground type: [texture, channel] pairs.
    const A = 0
    const B = 1
    const C = 2
    const D = 3
    const targets = [a, b, c, d]
    const strides = [4, 4, 4, 2]
    const member: number[][] = ISLAND_SURFACE_IDS.map((id) => {
        switch (id) {
            case 'firstCut':
                return [A, 0]
            case 'fairway':
                return [A, 0, A, 1]
            case 'green':
                return [A, 0, A, 1, A, 2]
            case 'tee':
                return [A, 0, A, 1, A, 3]
            case 'bunker':
                return [B, 0]
            case 'water':
                return [B, 1]
            case 'beach':
            case 'sea':
                return [C, 0]
            case 'rock':
                return [C, 1]
            case 'path':
                return [C, 2]
            case 'paved':
                return [C, 3]
            case 'forest':
                return [D, 0]
            case 'rough':
                return [D, 1]
            default:
                return []
        }
    })
    const add = step === 1 ? 255 : 64
    for (let r = 0; r < s.rows; r++) {
        const row = r * s.cols
        const ty = Math.floor(r / step) * w
        for (let col = 0; col < s.cols; col++) {
            const m = member[s.data[row + col]]
            if (!m || m.length === 0) {
                continue
            }
            const i = ty + Math.floor(col / step)
            for (let k = 0; k < m.length; k += 2) {
                const tex = m[k]
                const o = i * strides[tex] + m[k + 1]
                targets[tex][o] = Math.min(255, targets[tex][o] + add)
            }
        }
    }
    blur121(a, w, h, 4, [0, 1, 2, 3])
    blur121(b, w, h, 4, [0, 1])
    blur121(c, w, h, 4, [0, 1, 2, 3])
    blur121(d, w, h, 2, [0, 1])

    // --- Pond depth (0 at the shore, 255 at 1.6 m or deeper).
    for (const body of island.water) {
        if (body.outline.length < 3) {
            continue
        }
        let minX = Infinity
        let minZ = Infinity
        let maxX = -Infinity
        let maxZ = -Infinity
        for (const p of body.outline) {
            minX = Math.min(minX, p.x)
            minZ = Math.min(minZ, p.z)
            maxX = Math.max(maxX, p.x)
            maxZ = Math.max(maxZ, p.z)
        }
        const pad = 6
        const x0 = clamp(Math.floor((minX - pad - s.originX) / texel), 0, w - 1)
        const x1 = clamp(Math.ceil((maxX + pad - s.originX) / texel), 0, w - 1)
        const z0 = clamp(Math.floor((minZ - pad - s.originZ) / texel), 0, h - 1)
        const z1 = clamp(Math.ceil((maxZ + pad - s.originZ) / texel), 0, h - 1)
        for (let y = z0; y <= z1; y++) {
            for (let x = x0; x <= x1; x++) {
                const i = (y * w + x) * 4
                if (b[i + 1] < 5) {
                    continue
                }
                const px = s.originX + (x + 0.5) * texel
                const pz = s.originZ + (y + 0.5) * texel
                // Texels just outside the outline take the depth too, but
                // a body that really holds the point wins.
                const inside = pointInOutline(body.outline, px, pz)
                if (!inside && b[i + 2] > 0) {
                    continue
                }
                const depth = (body.level - height(px, pz)) / 1.6
                b[i + 2] = Math.max(1, Math.round(clamp(depth, 0, 1) * 255))
            }
        }
    }

    // --- Baked shadows of the trees and the buildings.
    const shadow = bakeShadows(
        shadowTrees,
        shadowBoxes,
        sunDir,
        s.originX,
        s.originZ,
        texel,
        w,
        h
    )
    for (let i = 0; i < w * h; i++) {
        b[i * 4 + 3] = shadow[i * 4]
    }

    // --- Distance to the shore of the sea, for the waves: positive out at
    // sea, negative on land. The cells at the waterline start from their
    // height and slope, then the distance spreads over the grid.
    const shore = new Float32Array(t.cols * t.rows).fill(1e6)
    {
        const hs = t.heights
        const cols = t.cols
        const rows = t.rows
        const wetAt = (i: number) => hs[i] < SEA_LEVEL
        for (let r = 1; r < rows - 1; r++) {
            for (let col = 1; col < cols - 1; col++) {
                const i = r * cols + col
                const w0 = wetAt(i)
                if (
                    wetAt(i - 1) !== w0 ||
                    wetAt(i + 1) !== w0 ||
                    wetAt(i - cols) !== w0 ||
                    wetAt(i + cols) !== w0
                ) {
                    const gx = (hs[i + 1] - hs[i - 1]) / (2 * t.cellSize)
                    const gz = (hs[i + cols] - hs[i - cols]) / (2 * t.cellSize)
                    const g = Math.max(Math.hypot(gx, gz), 0.02)
                    shore[i] = Math.min(
                        Math.abs(hs[i] - SEA_LEVEL) / g,
                        t.cellSize
                    )
                }
            }
        }
        const d1 = t.cellSize
        const d2 = t.cellSize * Math.SQRT2
        const relax = (i: number, j: number, d: number) => {
            if (shore[j] + d < shore[i]) {
                shore[i] = shore[j] + d
            }
        }
        for (let r = 0; r < rows; r++) {
            for (let col = 0; col < cols; col++) {
                const i = r * cols + col
                if (col > 0) {
                    relax(i, i - 1, d1)
                }
                if (r > 0) {
                    relax(i, i - cols, d1)
                    if (col > 0) {
                        relax(i, i - cols - 1, d2)
                    }
                    if (col < cols - 1) {
                        relax(i, i - cols + 1, d2)
                    }
                }
            }
        }
        for (let r = rows - 1; r >= 0; r--) {
            for (let col = cols - 1; col >= 0; col--) {
                const i = r * cols + col
                if (col < cols - 1) {
                    relax(i, i + 1, d1)
                }
                if (r < rows - 1) {
                    relax(i, i + cols, d1)
                    if (col < cols - 1) {
                        relax(i, i + cols + 1, d2)
                    }
                    if (col > 0) {
                        relax(i, i + cols - 1, d2)
                    }
                }
            }
        }
        for (let i = 0; i < shore.length; i++) {
            if (!wetAt(i)) {
                shore[i] = -shore[i]
            }
        }
    }

    // --- Normals and sea depth, one texel for each grid point.
    const n = new Uint8Array(t.cols * t.rows * 4)
    const hs = t.heights
    for (let r = 0; r < t.rows; r++) {
        const r0 = Math.max(r - 1, 0)
        const r1 = Math.min(r + 1, t.rows - 1)
        for (let col = 0; col < t.cols; col++) {
            const c0 = Math.max(col - 1, 0)
            const c1 = Math.min(col + 1, t.cols - 1)
            const hx =
                (hs[r * t.cols + c1] - hs[r * t.cols + c0]) /
                ((c1 - c0) * t.cellSize)
            const hz =
                (hs[r1 * t.cols + col] - hs[r0 * t.cols + col]) /
                ((r1 - r0) * t.cellSize)
            const l = 1 / Math.hypot(hx, 1, hz)
            const i = (r * t.cols + col) * 4
            n[i] = Math.round(127.5 - hx * l * 127.5)
            n[i + 1] = Math.round(127.5 - hz * l * 127.5)
            const depth = Math.max(0, SEA_LEVEL - hs[r * t.cols + col])
            n[i + 2] = Math.round(
                Math.sqrt(Math.min(1, depth / SEA_DEPTH_RANGE)) * 255
            )
            n[i + 3] = Math.round(
                clamp(128 + shore[r * t.cols + col] * SHORE_STEPS, 0, 255)
            )
        }
    }

    const make = (
        data: Uint8Array,
        tw: number,
        th: number,
        format: THREE.PixelFormat
    ) => {
        const tex = new THREE.DataTexture(data, tw, th, format)
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
        tex.magFilter = THREE.LinearFilter
        tex.minFilter = THREE.LinearMipmapLinearFilter
        tex.generateMipmaps = true
        tex.unpackAlignment = 1
        tex.needsUpdate = true
        return tex
    }
    const texA = make(a, w, h, THREE.RGBAFormat)
    const texB = make(b, w, h, THREE.RGBAFormat)
    const texC = make(c, w, h, THREE.RGBAFormat)
    const texD = make(d, w, h, THREE.RGFormat)
    const texN = make(n, t.cols, t.rows, THREE.RGBAFormat)
    const texHeight = new THREE.DataTexture(
        t.heights,
        t.cols,
        t.rows,
        THREE.RedFormat,
        THREE.FloatType
    )
    texHeight.magFilter = THREE.NearestFilter
    texHeight.minFilter = THREE.NearestFilter
    texHeight.generateMipmaps = false
    texHeight.needsUpdate = true

    return {
        island,
        height,
        surfaceAt,
        texA,
        texB,
        texC,
        texD,
        texN,
        texHeight,
        splatRect: new THREE.Vector4(
            s.originX,
            s.originZ,
            1 / (w * texel),
            1 / (h * texel)
        ),
        nRect: new THREE.Vector4(
            t.originX - t.cellSize / 2,
            t.originZ - t.cellSize / 2,
            1 / (t.cols * t.cellSize),
            1 / (t.rows * t.cellSize)
        ),
        hRect: new THREE.Vector4(t.originX, t.originZ, 1 / t.cellSize, 0),
        hSize: new THREE.Vector2(t.cols, t.rows),
        dispose() {
            texA.dispose()
            texB.dispose()
            texC.dispose()
            texD.dispose()
            texN.dispose()
            texHeight.dispose()
        },
    }
}
