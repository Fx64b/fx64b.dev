/*
 * The look of the day: sun direction, sky colours, haze. One place, so the
 * sky dome, the fog, the water reflection and the lights always agree.
 */
import * as THREE from 'three'

export interface Atmosphere {
    /** Unit vector toward the sun. */
    sunDir: THREE.Vector3
    sunColor: THREE.Color
    sunIntensity: number
    skyZenith: THREE.Color
    skyMid: THREE.Color
    skyHorizon: THREE.Color
    sunGlow: THREE.Color
    hemiSky: THREE.Color
    hemiGround: THREE.Color
    hemiIntensity: number
    fogDensity: number
    exposure: number
    /** A weak light from the side away from the sun: the light of the
     *  sky and of the ground on walls and trunks in shade. */
    fillColor: THREE.Color
    fillIntensity: number
}

/** A bright, calm late afternoon in the tropics: a warm sun at a middle
 *  height (long, soft shadows that show the shape of the land), a deep
 *  blue sky, a pale sea haze and a faint warm band at the horizon under
 *  the sun. There is no day and night cycle. */
export function createAtmosphere(): Atmosphere {
    return {
        sunDir: new THREE.Vector3(0.64, 0.6, 0.48).normalize(),
        sunColor: new THREE.Color(0xffe9c8),
        sunIntensity: 3.3,
        skyZenith: new THREE.Color(0x3f84cf),
        skyMid: new THREE.Color(0x8fc1ea),
        skyHorizon: new THREE.Color(0xe1ebec),
        sunGlow: new THREE.Color(0xffedc8),
        hemiSky: new THREE.Color(0xc9defa),
        // The light that comes back from sunlit grass and sand.
        hemiGround: new THREE.Color(0xb3a878),
        hemiIntensity: 1.5,
        // Thin: the far shore of the island, 3 km away, still shows.
        fogDensity: 0.00036,
        exposure: 0.94,
        fillColor: new THREE.Color(0xbfd6f2),
        fillIntensity: 0.34,
    }
}

export type SkyUniforms = {
    uSunDir: { value: THREE.Vector3 }
    uSkyZenith: { value: THREE.Color }
    uSkyMid: { value: THREE.Color }
    uSkyHorizon: { value: THREE.Color }
    uSunGlow: { value: THREE.Color }
}

export function createSkyUniforms(a: Atmosphere): SkyUniforms {
    return {
        uSunDir: { value: a.sunDir },
        uSkyZenith: { value: a.skyZenith },
        uSkyMid: { value: a.skyMid },
        uSkyHorizon: { value: a.skyHorizon },
        uSunGlow: { value: a.sunGlow },
    }
}

/** GLSL: the clear-sky colour in a direction. Shared by sky and water. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSkyZenith;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uSunGlow;

vec3 fwSky(vec3 d) {
    float h = max(d.y, 0.0);
    vec3 c = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.24, h));
    c = mix(c, uSkyZenith, smoothstep(0.1, 0.8, h));
    float sd = max(dot(d, uSunDir), 0.0);
    // The side of the sky under the sun is paler and a little warm; the
    // side away from the sun is a deeper blue.
    vec2 sxz = normalize(uSunDir.xz);
    float toward = dot(normalize(d.xz + 1e-5), sxz);
    float low = smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.05, 0.42, h));
    c = mix(c, c * vec3(1.05, 1.0, 0.9) + uSunGlow * 0.05, low * (0.5 + 0.5 * toward) * 0.55);
    c *= mix(vec3(0.93, 0.96, 1.0), vec3(1.0), 0.5 + 0.5 * toward);
    // A wide, gentle glow around the sun and a tighter bright core.
    c += uSunGlow * (0.06 * pow(sd, 2.0) + 0.17 * pow(sd, 8.0) + 0.45 * pow(sd, 64.0));
    return c;
}
`
