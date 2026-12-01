/*
 * Markers on the island: the flag of every green, and (while the player
 * walks) a soft light on each tee box that says "a hole starts here".
 */
import * as THREE from 'three'

import type { IslandHole } from '../shared/island'
import type { HeightSampler } from './height'

export interface IslandMarkers {
    group: THREE.Group
    /** Shows or hides the lights on the tee boxes. */
    setTeeMarkers(on: boolean): void
    /** Hides the flag of one hole (the hole in play has its own flag with
     *  a cup). 0 shows all flags. */
    hideFlag(holeNumber: number): void
    dispose(): void
}

const POLE = 2.15
const CLOTH_W = 0.62
const CLOTH_H = 0.4

export function createIslandMarkers(
    holes: readonly IslandHole[],
    ground: HeightSampler,
    time: { value: number },
    castShadows: boolean
): IslandMarkers {
    const group = new THREE.Group()
    const hide = { value: 0 }

    // --- Flags: one mesh. A flag grows a little with distance, so a green
    // can be found from far away.
    const pos: number[] = []
    const col: number[] = []
    const nor: number[] = []
    const pivot: number[] = []
    const wave: number[] = []
    const idx: number[] = []
    const white = new THREE.Color(0xf2efe4)
    const red = new THREE.Color(0xe8472c)
    // The breeze: all flags point the same way.
    const wind = new THREE.Vector2(0.94, 0.34).normalize()
    for (const h of holes) {
        const pin = h.hole.pin
        const vert = (
            x: number,
            y: number,
            z: number,
            c: THREE.Color,
            k: number,
            nx: number,
            ny: number,
            nz: number
        ) => {
            pos.push(pin.x + x, pin.y + y, pin.z + z)
            col.push(c.r, c.g, c.b)
            nor.push(nx, ny, nz)
            pivot.push(pin.x, pin.y, pin.z)
            wave.push(k, h.number)
            return pos.length / 3 - 1
        }
        // The stick: three sides.
        const base = pos.length / 3
        for (let j = 0; j < 2; j++) {
            for (let i = 0; i < 3; i++) {
                const a = (i / 3) * Math.PI * 2
                vert(
                    Math.cos(a) * 0.016,
                    j * POLE,
                    Math.sin(a) * 0.016,
                    white,
                    0,
                    Math.cos(a),
                    0,
                    Math.sin(a)
                )
            }
        }
        for (let i = 0; i < 3; i++) {
            const a = base + i
            const b = base + ((i + 1) % 3)
            idx.push(a, a + 3, b, b, a + 3, b + 3)
        }
        // The cloth.
        const nx = 8
        const ny = 3
        const cb = pos.length / 3
        for (let j = 0; j <= ny; j++) {
            for (let i = 0; i <= nx; i++) {
                const u = (i / nx) * CLOTH_W
                vert(
                    wind.x * u,
                    POLE - 0.02 - (j / ny) * CLOTH_H,
                    wind.y * u,
                    red,
                    i / nx,
                    -wind.y,
                    0.4,
                    wind.x
                )
            }
        }
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                const a = cb + j * (nx + 1) + i
                const b = a + 1
                const c = a + nx + 1
                idx.push(a, c, b, b, c, c + 1)
            }
        }
    }
    const flagGeo = new THREE.BufferGeometry()
    flagGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    flagGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    flagGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    flagGeo.setAttribute('aPivot', new THREE.Float32BufferAttribute(pivot, 3))
    flagGeo.setAttribute('aWave', new THREE.Float32BufferAttribute(wave, 2))
    flagGeo.setIndex(idx)
    const flagMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        // A little glow, so a flag reads in shade and from far away.
        emissive: 0x2a1410,
    })
    flagMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time
        shader.uniforms.uHide = hide
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                uniform float uTime;
                uniform float uHide;
                attribute vec3 aPivot;
                attribute vec2 aWave;`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `#include <begin_vertex>
                {
                    float k = aWave.x;
                    float ph = k * 5.6 - uTime * 4.6 + aPivot.x * 0.7;
                    vec3 side = vec3(${(-wind.y).toFixed(4)}, 0.0, ${wind.x.toFixed(4)});
                    transformed += side * (sin(ph) * 0.045 * k + sin(ph * 0.6 + position.y * 5.0) * 0.022 * k);
                    transformed.y -= k * k * 0.05;
                    float s = clamp(distance(aPivot, cameraPosition) / 42.0, 1.0, 5.0);
                    transformed = aPivot + (transformed - aPivot) * s;
                    if (abs(aWave.y - uHide) < 0.5) transformed = aPivot;
                }`
            )
    }
    flagMat.customProgramCacheKey = () => 'fw-island-flags'
    const flags = new THREE.Mesh(flagGeo, flagMat)
    flags.frustumCulled = false
    flags.castShadow = castShadows
    group.add(flags)

    // --- Tee lights: a thin outline of the tee box on the ground, a soft
    // column of light and a small marker that floats above it.
    const tp: number[] = []
    const ta: number[] = []
    const tb: number[] = []
    const ti: number[] = []
    const tv = (x: number, y: number, z: number, alpha: number, bob = 0) => {
        tp.push(x, y, z)
        ta.push(alpha)
        tb.push(bob)
        return tp.length / 3 - 1
    }
    for (const h of holes) {
        const t = h.teeBox
        const fx = Math.cos(t.heading)
        const fz = Math.sin(t.heading)
        const at = (along: number, across: number) => {
            const x = t.center.x + fx * along - fz * across
            const z = t.center.z + fz * along + fx * across
            return { x, z, y: Math.max(ground(x, z), t.center.y) + 0.07 }
        }
        // The outline: an inner and an outer loop, bright on the inside.
        const w = 0.22
        const corners = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ]
        const loop = corners.map(([a, c]) => {
            const i = at(a * t.halfDepth, c * t.halfWidth)
            const o = at(a * (t.halfDepth + w), c * (t.halfWidth + w))
            return [tv(i.x, i.y, i.z, 0.85), tv(o.x, o.y, o.z, 0.0)]
        })
        for (let i = 0; i < 4; i++) {
            const a = loop[i]
            const b = loop[(i + 1) % 4]
            ti.push(a[0], b[0], a[1], a[1], b[0], b[1])
        }
        // The column.
        const segs = 10
        const c = at(0, 0)
        const ring: number[][] = []
        for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2
            const x = c.x + Math.cos(a) * 0.7
            const z = c.z + Math.sin(a) * 0.7
            ring.push([tv(x, c.y, z, 0.34), tv(x, c.y + 11, z, 0)])
        }
        for (let i = 0; i < segs; i++) {
            const a = ring[i]
            const b = ring[(i + 1) % segs]
            ti.push(a[0], a[1], b[0], b[0], a[1], b[1])
        }
        // The floating marker: a small double pyramid.
        const my = c.y + 2.7
        const topV = tv(c.x, my + 0.34, c.z, 1, 1)
        const botV = tv(c.x, my - 0.34, c.z, 0.8, 1)
        const mid: number[] = []
        for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2
            mid.push(
                tv(
                    c.x + Math.cos(a) * 0.2,
                    my,
                    c.z + Math.sin(a) * 0.2,
                    0.95,
                    1
                )
            )
        }
        for (let i = 0; i < 4; i++) {
            ti.push(
                topV,
                mid[i],
                mid[(i + 1) % 4],
                botV,
                mid[(i + 1) % 4],
                mid[i]
            )
        }
    }
    const teeGeo = new THREE.BufferGeometry()
    teeGeo.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
    teeGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(ta, 1))
    teeGeo.setAttribute('aBob', new THREE.Float32BufferAttribute(tb, 1))
    teeGeo.setIndex(ti)
    const teeMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: time },
        vertexShader: /* glsl */ `
            uniform float uTime;
            attribute float aAlpha;
            attribute float aBob;
            varying float vAlpha;
            void main() {
                vec3 p = position;
                p.y += aBob * sin(uTime * 1.6 + position.x) * 0.12;
                float pulse = 0.8 + 0.2 * sin(uTime * 2.2 + position.x * 0.3);
                vAlpha = aAlpha * mix(pulse, 1.0, aBob);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            varying float vAlpha;
            void main() {
                gl_FragColor = vec4(1.0, 0.97, 0.8, vAlpha);
            }
        `,
    })
    const tees = new THREE.Mesh(teeGeo, teeMat)
    tees.frustumCulled = false
    tees.renderOrder = 3
    tees.visible = false
    group.add(tees)

    return {
        group,
        setTeeMarkers(on) {
            tees.visible = on
        },
        hideFlag(holeNumber) {
            hide.value = holeNumber
        },
        dispose() {
            flagGeo.dispose()
            flagMat.dispose()
            teeGeo.dispose()
            teeMat.dispose()
        },
    }
}
