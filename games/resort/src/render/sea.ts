/*
 * The sea: one flat sheet to the horizon that moves with the camera. Its
 * colour comes from the depth of the bed under it: clear and turquoise over
 * the sand shallows, deep blue further out. Small ripples carry the sky and
 * the glitter of the sun, and a thin line of foam laps at the shore.
 */
import * as THREE from 'three'

import { SEA_LEVEL } from '../shared/island'
import { SKY_GLSL, type SkyUniforms } from './atmosphere'
import { type IslandMaps, SEA_DEPTH_RANGE } from './islandMaps'

export interface Sea {
    mesh: THREE.Mesh
    /** Keeps the sheet under the camera. */
    follow(x: number, z: number): void
    dispose(): void
}

const RADIUS = 9000

export function createSea(
    maps: IslandMaps,
    sky: SkyUniforms,
    noise: THREE.Texture,
    time: { value: number },
    fine: boolean
): Sea {
    // Rings that grow with distance: small triangles near the camera.
    const rings = fine ? 28 : 18
    const segs = fine ? 64 : 40
    const pos: number[] = [0, 0, 0]
    const idx: number[] = []
    for (let r = 1; r <= rings; r++) {
        const radius = 6 * Math.pow(RADIUS / 6, r / rings)
        for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2
            pos.push(Math.cos(a) * radius, 0, Math.sin(a) * radius)
        }
    }
    for (let i = 0; i < segs; i++) {
        idx.push(0, 1 + ((i + 1) % segs), 1 + i)
    }
    for (let r = 1; r < rings; r++) {
        const a0 = 1 + (r - 1) * segs
        const b0 = a0 + segs
        for (let i = 0; i < segs; i++) {
            const j = (i + 1) % segs
            idx.push(a0 + i, a0 + j, b0 + i, a0 + j, b0 + j, b0 + i)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)

    const mat = new THREE.ShaderMaterial({
        uniforms: {
            ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
            ...sky,
            uNoise: { value: noise },
            uIsleN: { value: maps.texN },
            uIsleNRect: { value: maps.nRect },
            uHeight: { value: maps.texHeight },
            uHRect: { value: maps.hRect },
            uHSize: { value: maps.hSize },
            uTime: time,
            uShallow: { value: new THREE.Color(0x4fd0c2) },
            uMid: { value: new THREE.Color(0x1f9fb8) },
            uDeep: { value: new THREE.Color(0x1d5f9e) },
        },
        defines: fine ? { FW_FINE: '' } : {},
        transparent: true,
        depthWrite: false,
        fog: true,
        vertexShader: /* glsl */ `
            #include <common>
            #include <fog_pars_vertex>
            varying vec3 vWorld;
            void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorld = wp.xyz;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }
        `,
        fragmentShader: /* glsl */ `
            #include <common>
            #include <fog_pars_fragment>
            ${SKY_GLSL}
            uniform sampler2D uNoise;
            uniform sampler2D uIsleN;
            uniform vec4 uIsleNRect;
            uniform highp sampler2D uHeight;
            uniform vec4 uHRect;
            uniform vec2 uHSize;
            uniform float uTime;
            uniform vec3 uShallow;
            uniform vec3 uMid;
            uniform vec3 uDeep;
            varying vec3 vWorld;

            float heightAt(vec2 w) {
                vec2 g = clamp((w - uHRect.xy) * uHRect.z, vec2(0.0), uHSize - 1.001);
                ivec2 i = ivec2(floor(g));
                vec2 f = g - vec2(i);
                float a = texelFetch(uHeight, i, 0).r;
                float b = texelFetch(uHeight, i + ivec2(1, 0), 0).r;
                float c = texelFetch(uHeight, i + ivec2(0, 1), 0).r;
                float d = texelFetch(uHeight, i + ivec2(1, 1), 0).r;
                return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
            }

            void main() {
                vec3 toEye = cameraPosition - vWorld;
                float dist = length(toEye);
                vec3 V = toEye / dist;
                vec2 p = vWorld.xz;

                // Depth of the bed. Far away it comes from a small, smooth
                // map; near the camera from the exact ground, so the foam
                // sits on the real waterline.
                vec2 uv = (p - uIsleNRect.xy) * uIsleNRect.zw;
                float dcode = texture2D(uIsleN, uv).b;
                float depth = dcode * dcode * ${SEA_DEPTH_RANGE.toFixed(1)};
                // Past the edge of the map the sea goes on, and gets deeper.
                vec2 past = max(max(-uv, uv - 1.0), 0.0) / uIsleNRect.zw;
                depth += length(past) * 0.01;
                float land = 1.0 - smoothstep(0.0, 0.03, dcode);
                float nearK = 1.0 - smoothstep(180.0, 320.0, dist);
                if (nearK > 0.0) {
                    float exact = ${SEA_LEVEL.toFixed(1)} - heightAt(p);
                    depth = mix(depth, max(exact, 0.0), nearK);
                    land = mix(land, step(exact, 0.0), nearK);
                }
                if (land > 0.995) discard;

                // Small ripples at two scales that drift across each other.
                // They flatten with distance, before they could shimmer.
                vec2 r1 = texture2D(uNoise, p * 0.021 + uTime * vec2(0.011, 0.006)).rg - 0.5;
                vec2 r2 = texture2D(uNoise, p * 0.083 - uTime * vec2(0.013, 0.019)).gr - 0.5;
                #ifdef FW_FINE
                vec2 r3 = texture2D(uNoise, p * 0.31 + uTime * vec2(-0.027, 0.018)).rg - 0.5;
                vec2 rip = r1 * 0.9 + r2 * 0.8 + r3 * 0.55;
                #else
                vec2 rip = r1 * 1.0 + r2 * 0.9;
                #endif
                float calm = 1.0 - smoothstep(150.0, 1400.0, dist);
                vec3 N = normalize(vec3(rip.x * 0.11 * calm, 1.0, rip.y * 0.11 * calm));
                vec3 R = reflect(-V, N);
                R.y = abs(R.y);
                // The sky in the water, taken a little higher than the true
                // mirror direction, so a calm sea is blue to the horizon.
                vec3 refl = fwSky(normalize(vec3(R.x, R.y * 1.5 + 0.22, R.z)));
                refl *= vec3(0.74, 0.82, 0.88);
                float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);

                // The body of the water: turquoise over the shallows, then
                // a clear mid blue, then deep blue.
                vec3 body = mix(uShallow, uMid, 1.0 - exp(-depth * 0.42));
                body = mix(body, uDeep, 1.0 - exp(-max(depth - 1.5, 0.0) * 0.16));
                // A little lighter where the ripples face the sun.
                body *= 1.0 + (rip.x * uSunDir.x + rip.y * uSunDir.z) * 0.22 * calm;
                vec3 col = mix(body, refl, clamp(fres * 0.9, 0.0, 1.0));

                // Soft glitter under the sun.
                float sd = max(dot(R, uSunDir), 0.0);
                float spark = smoothstep(0.52, 0.9, texture2D(uNoise, p * 0.47 + uTime * vec2(0.05, -0.04)).a);
                col += uSunGlow * (pow(sd, 260.0) * 1.4 + pow(sd, 36.0) * 0.16 * (0.4 + spark));

                // Foam: a thin, broken line at the waterline, and one or two
                // soft bands that drift in over the shallows.
                float shore = 1.0 - smoothstep(0.0, 1.1, depth);
                float fn = texture2D(uNoise, p * 0.11 + uTime * vec2(0.012, -0.009)).b;
                float fn2 = texture2D(uNoise, p * 0.53).r;
                float lap = sin(depth * 7.5 + uTime * 0.75 + fn * 5.0);
                float band = smoothstep(0.55, 0.95, lap) * shore * smoothstep(0.02, 0.2, depth);
                float edge = 1.0 - smoothstep(0.0, 0.07 + 0.05 * (0.5 + 0.5 * sin(uTime * 0.75 + fn * 5.0)), depth);
                float foam = clamp(edge * 0.9 + band * smoothstep(0.35, 0.7, fn2) * 0.75, 0.0, 1.0);
                // No foam where it would only flicker.
                foam *= 1.0 - smoothstep(350.0, 900.0, dist);
                col = mix(col, vec3(0.97, 0.985, 0.98), foam);

                // Clear at the shore: the sand shows through.
                float alpha = 1.0 - exp(-depth * 0.75) * 0.9;
                alpha = max(alpha, clamp(fres * 1.2, 0.0, 0.96));
                alpha = max(alpha, foam * 0.92);
                alpha *= 1.0 - land;
                gl_FragColor = vec4(col, alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = SEA_LEVEL
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    mesh.name = 'sea'
    return {
        mesh,
        follow(x, z) {
            mesh.position.x = x
            mesh.position.z = z
        },
        dispose() {
            geo.dispose()
            mat.dispose()
        },
    }
}
