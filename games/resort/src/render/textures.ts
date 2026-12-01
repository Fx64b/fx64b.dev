import * as THREE from 'three'

import { fbm, hash2, mulberry32 } from './noise'

/**
 * A tiling RGBA noise texture. Each channel is an independent fractal noise:
 * r and g are soft, b is softer, a is grainy. Shaders sample it at several
 * world scales for grass mottling, clouds and water ripples.
 */
export function createNoiseTexture(size = 256): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4)
    const freq = [8, 8, 4, 32]
    const oct = [4, 4, 3, 3]
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4
            for (let c = 0; c < 4; c++) {
                const f = freq[c]
                const v = fbm(
                    (x / size) * f,
                    (y / size) * f,
                    oct[c],
                    101 + c * 31,
                    f
                )
                // Stretch the contrast: fbm sits close to 0.5.
                const s = (v - 0.5) * 1.9 + 0.5
                data[i + c] = Math.max(0, Math.min(255, Math.round(s * 255)))
            }
        }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
}

/**
 * A tiling detail texture for the ground near the camera. Every channel has
 * a mean of one half, so its mipmaps fade to a flat tone and the detail goes
 * away with distance by itself, without shimmer.
 * r: blades of grass (short soft strokes, mostly along one axis),
 * g: soft clumps and tufts, b: fine grain (sand), a: unused (one half).
 */
export function createDetailTexture(size = 256): THREE.DataTexture {
    const count = size * size
    const blades = new Float32Array(count)
    const rnd = mulberry32(90210)
    const strokes = Math.round(count / 22)
    for (let i = 0; i < strokes; i++) {
        let x = rnd() * size
        let y = rnd() * size
        // Mostly along y, some blades lean.
        const a = Math.PI / 2 + (rnd() - 0.5) * 1.5
        const dx = Math.cos(a) * 0.5
        const dy = Math.sin(a) * 0.5
        const len = Math.round((5 + rnd() * 12) * 2)
        const tone = (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.65 * rnd())
        for (let k = 0; k < len; k++) {
            // Thin toward both ends.
            const w = tone * Math.sin((Math.PI * (k + 0.5)) / len)
            const x0 = Math.floor(x)
            const y0 = Math.floor(y)
            const fx = x - x0
            const fy = y - y0
            const xa = ((x0 % size) + size) % size
            const xb = (xa + 1) % size
            const ya = ((y0 % size) + size) % size
            const yb = (ya + 1) % size
            blades[ya * size + xa] += w * (1 - fx) * (1 - fy)
            blades[ya * size + xb] += w * fx * (1 - fy)
            blades[yb * size + xa] += w * (1 - fx) * fy
            blades[yb * size + xb] += w * fx * fy
            x += dx
            y += dy
        }
    }
    // To a mean of one half and an even contrast.
    const level = (v: Float32Array, gain: number) => {
        let mean = 0
        for (let i = 0; i < count; i++) {
            mean += v[i]
        }
        mean /= count
        let dev = 0
        for (let i = 0; i < count; i++) {
            dev += (v[i] - mean) ** 2
        }
        dev = Math.sqrt(dev / count) || 1
        for (let i = 0; i < count; i++) {
            v[i] = 0.5 + ((v[i] - mean) / dev) * gain
        }
    }
    const clumps = new Float32Array(count)
    const grain = new Float32Array(count)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = y * size + x
            // Tufts: round spots of several sizes.
            const c = fbm((x / size) * 10, (y / size) * 10, 3, 211, 10)
            clumps[i] = Math.abs(c - 0.5)
            grain[i] =
                hash2(x, y, 77) * 0.6 +
                fbm((x / size) * 64, (y / size) * 64, 2, 311, 64) * 0.4
        }
    }
    level(blades, 0.2)
    level(clumps, 0.2)
    level(grain, 0.2)
    const data = new Uint8Array(count * 4)
    const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
    for (let i = 0; i < count; i++) {
        data[i * 4] = byte(blades[i])
        data[i * 4 + 1] = byte(clumps[i])
        data[i * 4 + 2] = byte(grain[i])
        data[i * 4 + 3] = 128
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
}

/** A soft round spot, white with alpha falling to the edge. */
export function createSpotTexture(size = 64): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2
    )
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    return new THREE.CanvasTexture(c)
}

/** A bump map of small dots in a staggered grid, for the golf ball. */
export function createDimpleTexture(): THREE.CanvasTexture {
    const w = 256
    const h = 128
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    const cols = 32
    const rows = 16
    for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
            const x = ((q + (r % 2) * 0.5) / cols) * w
            const y = ((r + 0.5) / rows) * h
            const g = ctx.createRadialGradient(x, y, 0, x, y, 3.4)
            g.addColorStop(0, 'rgba(90,90,90,1)')
            g.addColorStop(1, 'rgba(255,255,255,0)')
            ctx.fillStyle = g
            ctx.fillRect(x - 4, y - 4, 8, 8)
        }
    }
    const tex = new THREE.CanvasTexture(c)
    tex.wrapS = THREE.RepeatWrapping
    return tex
}
