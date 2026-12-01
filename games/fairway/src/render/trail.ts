/*
 * The trail of the last shot: a thin, soft white line along the path the
 * ball took. It has a constant width on screen, fades toward its start, and
 * can grow behind the ball during playback. One draw call.
 */
import * as THREE from 'three'

import type { Vec3 } from '../shared/hole'
import type { Quality } from './terrain'

export interface Trail {
    group: THREE.Group
    /** The path as ball positions (bottom of the ball). null clears it. */
    setPoints(points: readonly Vec3[] | null): void
    /** How much of the path is drawn, 0 to 1, by sample index (time). */
    setProgress(t: number): void
    /** Drawing buffer size and its pixel ratio, for the constant width. */
    setResolution(width: number, height: number, ratio: number): void
    /** Hide without losing the path (overview, title). */
    setShown(on: boolean): void
    dispose(): void
}

/** Width on screen, in CSS pixels. */
const WIDTH_PX = 2.6
/** Lift above the ball's bottom: mid ball, and clear of the turf. */
const LIFT = 0.05

export function createTrail(quality: Quality): Trail {
    const max = quality === 'high' ? 420 : 200
    let has = false
    let shown = true
    const group = new THREE.Group()
    // Two vertices for each point, one on each side of the line.
    const pos = new Float32Array(max * 2 * 3)
    const prev = new Float32Array(max * 2 * 3)
    const next = new Float32Array(max * 2 * 3)
    const side = new Float32Array(max * 2)
    const along = new Float32Array(max * 2)
    const index: number[] = []
    for (let i = 0; i < max; i++) {
        side[i * 2] = -1
        side[i * 2 + 1] = 1
        if (i < max - 1) {
            const a = i * 2
            index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aPrev', new THREE.BufferAttribute(prev, 3))
    geo.setAttribute('aNext', new THREE.BufferAttribute(next, 3))
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1))
    geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1))
    geo.setIndex(index)
    geo.setDrawRange(0, 0)

    const uniforms = {
        uRes: { value: new THREE.Vector2(1280, 720) },
        uWidth: { value: WIDTH_PX },
        uProgress: { value: 1 },
    }
    const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
            attribute vec3 aPrev;
            attribute vec3 aNext;
            attribute float aSide;
            attribute float aAlong;
            uniform vec2 uRes;
            uniform float uWidth;
            varying float vSide;
            varying float vAlong;
            void main() {
                mat4 m = projectionMatrix * modelViewMatrix;
                vec4 c = m * vec4(position, 1.0);
                vec4 a = m * vec4(aPrev, 1.0);
                vec4 b = m * vec4(aNext, 1.0);
                // Direction of the line on screen, in pixels.
                vec2 sa = a.xy / max(a.w, 1e-4) * uRes;
                vec2 sb = b.xy / max(b.w, 1e-4) * uRes;
                vec2 dir = sb - sa;
                float len = length(dir);
                dir = len > 1e-4 ? dir / len : vec2(1.0, 0.0);
                vec2 normal = vec2(-dir.y, dir.x);
                // Offset by half the width, plus a soft edge, in pixels.
                c.xy += normal * aSide * (uWidth * 0.5 + 1.0) / uRes * 2.0 * c.w;
                // A hair toward the eye, against z-fighting on the ground.
                c.z -= 0.0006 * c.w;
                vSide = aSide;
                vAlong = aAlong;
                gl_Position = c;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uProgress;
            uniform float uWidth;
            varying float vSide;
            varying float vAlong;
            void main() {
                if (vAlong > uProgress) discard;
                // Soft across the width.
                float half_ = uWidth * 0.5 + 1.0;
                float edge = 1.0 - smoothstep(half_ - 1.4, half_, abs(vSide) * half_);
                // Fainter toward the start of the shot, and a soft tip
                // while the line is still growing.
                float fade = mix(0.3, 1.0, smoothstep(0.0, 0.85, vAlong));
                float tip = uProgress < 0.999
                    ? smoothstep(0.0, 0.03, uProgress - vAlong)
                    : 1.0;
                float alpha = 0.55 * edge * fade * tip;
                if (alpha < 0.004) discard;
                gl_FragColor = vec4(1.0, 0.99, 0.95, alpha);
            }
        `,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 4
    group.add(mesh)
    group.visible = false

    return {
        group,
        setPoints(points) {
            if (!points || points.length < 2) {
                geo.setDrawRange(0, 0)
                has = false
                group.visible = false
                return
            }
            // Resample by index, so the line keeps the timing of the shot.
            const n = Math.min(max, points.length)
            const at = (i: number) => {
                const f = (i / (n - 1)) * (points.length - 1)
                const i0 = Math.min(points.length - 2, Math.floor(f))
                const t = f - i0
                const p = points[i0]
                const q = points[i0 + 1]
                return [
                    p.x + (q.x - p.x) * t,
                    p.y + (q.y - p.y) * t + LIFT,
                    p.z + (q.z - p.z) * t,
                ]
            }
            const pts: number[][] = []
            for (let i = 0; i < n; i++) {
                pts.push(at(i))
            }
            for (let i = 0; i < n; i++) {
                const c = pts[i]
                const a = pts[Math.max(0, i - 1)]
                const b = pts[Math.min(n - 1, i + 1)]
                for (let s = 0; s < 2; s++) {
                    const k = (i * 2 + s) * 3
                    pos.set(c, k)
                    prev.set(a, k)
                    next.set(b, k)
                    along[i * 2 + s] = i / (n - 1)
                }
            }
            geo.attributes.position.needsUpdate = true
            geo.attributes.aPrev.needsUpdate = true
            geo.attributes.aNext.needsUpdate = true
            geo.attributes.aAlong.needsUpdate = true
            geo.setDrawRange(0, (n - 1) * 6)
            uniforms.uProgress.value = 1
            has = true
            group.visible = shown
        },
        setProgress(t) {
            uniforms.uProgress.value = Math.min(1, Math.max(0, t))
        },
        setResolution(width, height, ratio) {
            uniforms.uRes.value.set(width, height)
            // The same width in CSS pixels at any pixel ratio.
            uniforms.uWidth.value = WIDTH_PX * ratio
        },
        setShown(on) {
            shown = on
            group.visible = has && shown
        },
        dispose() {
            geo.dispose()
            mat.dispose()
        },
    }
}
