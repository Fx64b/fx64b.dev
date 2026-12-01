import * as THREE from 'three'

import { SKY_GLSL, type SkyUniforms } from './atmosphere'

export interface Sky {
    mesh: THREE.Mesh
    dispose(): void
}

/**
 * A sky dome: soft gradient, sun glow, and a few light clouds. It is not tone
 * mapped, so its horizon colour is exactly the fog colour (three applies fog
 * after tone mapping).
 */
export function createSky(
    sky: SkyUniforms,
    noise: THREE.Texture,
    time: { value: number },
    clouds: boolean
): Sky {
    const geo = new THREE.SphereGeometry(1, 32, 16)
    const mat = new THREE.ShaderMaterial({
        uniforms: { ...sky, uNoise: { value: noise }, uTime: time },
        defines: clouds ? { FW_CLOUDS: '' } : {},
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
                vDir = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            ${SKY_GLSL}
            uniform sampler2D uNoise;
            uniform float uTime;
            varying vec3 vDir;
            void main() {
                vec3 d = normalize(vDir);
                vec3 c = fwSky(d);
                float sd = max(dot(d, uSunDir), 0.0);
                c += uSunGlow * smoothstep(0.99955, 0.9998, sd) * 5.0;
                #ifdef FW_CLOUDS
                if (d.y > 0.01) {
                    // Low cumulus: soft heaps on a flat sheet far above.
                    // The side toward the sun is bright, the base and the
                    // far side are a soft blue grey.
                    vec2 uv = d.xz / (d.y + 0.2) * 0.1 + vec2(uTime * 0.0011, uTime * 0.0004);
                    float n = texture2D(uNoise, uv).b * 0.6
                        + texture2D(uNoise, uv * 2.3 + 0.37).r * 0.28
                        + texture2D(uNoise, uv * 5.3 + 0.11).g * 0.12;
                    vec2 toSun = normalize(uSunDir.xz) * 0.02;
                    float n2 = texture2D(uNoise, uv + toSun).b * 0.6
                        + texture2D(uNoise, (uv + toSun) * 2.3 + 0.37).r * 0.28
                        + 0.06;
                    float fade = smoothstep(0.01, 0.12, d.y);
                    float cov = smoothstep(0.52, 0.74, n) * fade;
                    float core = smoothstep(0.6, 0.9, n);
                    // More cloud toward the sun means this place is in
                    // the shade of the heap.
                    float lit = clamp(0.62 + (n - n2) * 5.0, 0.0, 1.0);
                    vec3 shade = mix(uSkyMid, vec3(0.8, 0.84, 0.9), 0.62);
                    vec3 bright = vec3(1.0, 0.985, 0.95) + uSunGlow * 0.06 * sd;
                    vec3 cc = mix(shade, bright, lit * (0.55 + 0.45 * core));
                    // Thin edges take the colour of the sky behind them,
                    // and far clouds sink into the haze.
                    cc = mix(cc, c, 0.2 + 0.25 * (1.0 - fade));
                    c = mix(c, cc, cov * 0.9);
                    // High, thin streaks of ice cloud.
                    vec2 cq = vec2(d.x * 0.8 + d.z * 0.6, d.z * 0.8 - d.x * 0.6) / (d.y + 0.5);
                    vec2 cuv = cq * vec2(0.05, 0.13) + vec2(uTime * 0.0004, 0.31);
                    float ci = texture2D(uNoise, cuv).r * 0.6 + texture2D(uNoise, cuv * 3.1 + 0.5).g * 0.4;
                    float wisp = smoothstep(0.58, 0.9, ci) * smoothstep(0.1, 0.45, d.y) * (1.0 - cov);
                    c = mix(c, vec3(1.0, 0.99, 0.97), wisp * 0.14);
                }
                #endif
                gl_FragColor = vec4(c, 1.0);
                #include <colorspace_fragment>
            }
        `,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.scale.setScalar(5000)
    mesh.renderOrder = -1000
    mesh.frustumCulled = false
    return {
        mesh,
        dispose() {
            geo.dispose()
            mat.dispose()
        },
    }
}
