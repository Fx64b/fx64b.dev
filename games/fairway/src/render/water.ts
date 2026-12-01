import * as THREE from 'three'

import type { WaterBody } from '../shared/hole'
import { SKY_GLSL, type SkyUniforms } from './atmosphere'
import type { TerrainUniforms } from './terrain'

export interface Water {
    group: THREE.Group
    dispose(): void
}

/**
 * Calm, clear pond water: a flat sheet with a dark, deep body colour that
 * mirrors the sky at flat angles (Fresnel) and the far bank and its trees
 * near the horizon, with small slow ripples (high quality only) and an edge
 * that thins out at the shore.
 */
export function createWater(
    bodies: readonly WaterBody[],
    sky: SkyUniforms,
    terrain: TerrainUniforms,
    time: { value: number },
    ripples: boolean
): Water {
    const group = new THREE.Group()
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
            ...sky,
            uNoise: terrain.uNoise,
            uSplatB: terrain.uSplatB,
            uSplatRect: terrain.uSplatRect,
            uTime: time,
            uDeep: { value: new THREE.Color(0x18393a) },
            uShallow: { value: new THREE.Color(0x3a6a5c) },
            uBank: { value: new THREE.Color(0x27421f) },
        },
        defines: ripples ? { FW_RIPPLES: '' } : {},
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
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
            uniform sampler2D uSplatB;
            uniform vec4 uSplatRect;
            uniform float uTime;
            uniform vec3 uDeep;
            uniform vec3 uShallow;
            uniform vec3 uBank;
            varying vec3 vWorld;
            void main() {
                vec3 toEye = cameraPosition - vWorld;
                float dist = length(toEye);
                vec3 V = toEye / dist;
                vec2 p = vWorld.xz;
                vec3 N = vec3(0.0, 1.0, 0.0);
                vec2 rip = vec2(0.0);
                #ifdef FW_RIPPLES
                // Small, slow ripples at two scales that drift across each
                // other. They flatten with distance, before they could
                // shimmer.
                vec2 r1 = texture2D(uNoise, p * 0.045 + uTime * vec2(0.009, 0.005)).rg - 0.5;
                vec2 r2 = texture2D(uNoise, p * 0.17 - uTime * vec2(0.011, 0.016)).gr - 0.5;
                vec2 r3 = texture2D(uNoise, p * 0.41 + uTime * vec2(-0.021, 0.014)).rg - 0.5;
                rip = (r1 * 0.9 + r2 * 0.75 + r3 * 0.5) * (1.0 - smoothstep(60.0, 260.0, dist));
                N = normalize(vec3(rip.x * 0.03, 1.0, rip.y * 0.03));
                #endif
                vec3 R = reflect(-V, N);
                R.y = abs(R.y);
                // The sky in the water: taken a little higher up than the true
                // mirror direction, so a pond seen at a flat angle is still
                // blue and not the pale colour of the horizon. Water gives
                // back less light than it gets.
                vec3 refl = fwSky(normalize(vec3(R.x, R.y * 1.8 + 0.3, R.z)));
                refl *= vec3(0.62, 0.7, 0.76);
                // The far bank and its trees, mirrored: a dark band with an
                // uneven top, like crowns. It uses the flat mirror direction
                // and only a little of the ripples, so it is a band with a
                // soft, streaky edge and not blotches.
                float az = atan(V.z, V.x);
                float crowns = texture2D(uNoise, vec2(az * 1.7, 0.37)).b * 0.72
                    + texture2D(uNoise, vec2(az * 4.3, 0.61)).r * 0.28;
                float line = 0.05 + 0.11 * crowns;
                float flatY = abs(V.y) + (rip.x + rip.y) * 0.011;
                float bank = 1.0 - smoothstep(line - 0.035, line + 0.045, flatY);
                vec3 trees = uBank * (0.85 + 0.3 * texture2D(uNoise, vec2(az * 2.3, 0.83)).g);
                refl = mix(refl, trees, bank * 0.9);
                float fres = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
                // Depth from the baked ground: 0 at the shore, 1 at 1.6 m.
                vec2 suv = (p - uSplatRect.xy) * uSplatRect.zw;
                float depth = texture2D(uSplatB, suv).b;
                // Clear over the shelf at the shore, dark and deep in the
                // middle.
                vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 0.5, depth));
                vec3 col = mix(body, refl, clamp(fres * 0.94 + 0.035, 0.0, 1.0));
                float glint = pow(max(dot(R, uSunDir), 0.0), 220.0);
                col += uSunGlow * glint * 1.1;
                // The water thins out to nothing at the shore.
                float edge = smoothstep(0.0, 0.05, depth);
                float alpha = edge * mix(0.5, 0.97, smoothstep(0.02, 0.36, depth));
                // Mirror-like at a flat angle even in the shallows.
                alpha = max(alpha, edge * clamp(fres * 1.3, 0.0, 0.97));
                gl_FragColor = vec4(col, alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `,
    })
    const geos: THREE.BufferGeometry[] = []
    for (const body of bodies) {
        if (body.outline.length < 3) {
            continue
        }
        let cx = 0
        let cz = 0
        for (const p of body.outline) {
            cx += p.x
            cz += p.z
        }
        cx /= body.outline.length
        cz /= body.outline.length
        // A little larger than the outline: the terrain hides the rest, so
        // the shoreline follows the real ground.
        const shape = new THREE.Shape(
            body.outline.map(
                (p) =>
                    new THREE.Vector2(
                        cx + (p.x - cx) * 1.3,
                        cz + (p.z - cz) * 1.3
                    )
            )
        )
        const geo = new THREE.ShapeGeometry(shape)
        geo.rotateX(Math.PI / 2)
        geos.push(geo)
        const mesh = new THREE.Mesh(geo, mat)
        mesh.position.y = body.level
        mesh.renderOrder = 1
        group.add(mesh)
    }
    return {
        group,
        dispose() {
            for (const g of geos) {
                g.dispose()
            }
            mat.dispose()
        },
    }
}
