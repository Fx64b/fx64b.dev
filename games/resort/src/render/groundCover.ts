/*
 * Ground cover near the camera: tufts of grass in the meadows, dune grass
 * at the top of the beaches and ferns on the forest floor.
 *
 * The plants are not stored. One mesh holds a square grid of plants that
 * moves with the camera: the vertex shader gives each grid cell its plant
 * from a hash of the cell, reads the ground height and the ground type from
 * the island maps, and shrinks the plant to nothing where it does not
 * belong or where it is far away. So the whole island has plants for one
 * draw call each, a fixed number of triangles and no work on the CPU.
 */
import * as THREE from 'three'

import type { IslandMaps } from './islandMaps'
import type { Quality, TerrainUniforms, WorldUniforms } from './terrain'

export interface GroundCover {
    group: THREE.Group
    dispose(): void
}

/** A tuft: thin blades that lean out from one foot. Height 1. */
function tuftGeometry(blades: number): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.5
        const out = 0.12 + 0.42 * (((i * 37) % 10) / 10)
        const h = 0.55 + 0.45 * (((i * 53) % 10) / 10)
        const cx = Math.cos(a)
        const cz = Math.sin(a)
        const wx = -cz * 0.04
        const wz = cx * 0.04
        const fx = cx * 0.1
        const fz = cz * 0.1
        pos.push(fx - wx, 0, fz - wz, fx + wx, 0, fz + wz)
        pos.push(cx * (0.1 + out), h, cz * (0.1 + out))
        // The colour holds the height (0 at the foot, 1 at the tip).
        col.push(0, 0, 0, 0, 0, 0, h, h, h)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    // Lit like the ground, whichever way a leaf turns.
    const nor = new Float32Array(pos.length)
    for (let i = 1; i < nor.length; i += 3) {
        nor[i] = 1
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    return geo
}

/** A fern: a rosette of arching fronds. Radius 1, height about 0.6. */
function fernGeometry(fronds: number, steps: number): THREE.BufferGeometry {
    const pos: number[] = []
    const col: number[] = []
    for (let i = 0; i < fronds; i++) {
        const a = (i / fronds) * Math.PI * 2 + (i % 2) * 0.35
        const reach = 0.75 + 0.25 * (((i * 29) % 10) / 10)
        const cx = Math.cos(a)
        const cz = Math.sin(a)
        const at = (j: number, side: number): number[] => {
            const t = j / steps
            const r = reach * t
            const y = 1.25 * t - 0.85 * t * t
            const w = 0.14 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1))
            return [cx * r - cz * w * side, y, cz * r + cx * w * side]
        }
        for (let j = 0; j < steps; j++) {
            const t0 = j / steps
            const t1 = (j + 1) / steps
            const k0 = 0.25 + 0.75 * t0
            const k1 = 0.25 + 0.75 * t1
            if (j === steps - 1) {
                pos.push(...at(j, -1), ...at(j, 1), ...at(j + 1, 0))
                col.push(k0, k0, k0, k0, k0, k0, k1, k1, k1)
            } else {
                pos.push(...at(j, -1), ...at(j, 1), ...at(j + 1, 1))
                pos.push(...at(j, -1), ...at(j + 1, 1), ...at(j + 1, -1))
                col.push(k0, k0, k0, k0, k0, k0, k1, k1, k1)
                col.push(k0, k0, k0, k1, k1, k1, k1, k1, k1)
            }
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    // Lit like the ground, whichever way a leaf turns.
    const nor = new Float32Array(pos.length)
    for (let i = 1; i < nor.length; i += 3) {
        nor[i] = 1
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    return geo
}

type Plant = 'grass' | 'fern'

function coverMaterial(
    plant: Plant,
    uniforms: Record<string, { value: unknown }>,
    cell: number,
    half: number
): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
    })
    mat.defines = { FW_FERN: plant === 'fern' ? 1 : 0 }
    const reach = cell * half
    mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `#include <common>
                attribute vec2 aCell;
                uniform float uTime;
                uniform highp sampler2D uHeight;
                uniform vec4 uHRect;
                uniform vec2 uHSize;
                uniform sampler2D uSplatA;
                uniform sampler2D uSplatB;
                uniform sampler2D uIsleC;
                uniform sampler2D uIsleD;
                uniform sampler2D uNoise;
                uniform vec4 uIsleRect;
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
                vec3 fwHash(vec2 c) {
                    vec3 q = vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)));
                    return fract(sin(q) * 43758.5453);
                }`
            )
            .replace(
                '#include <color_vertex>',
                /* glsl */ `
                // Which plant stands in this cell of the grid.
                vec2 fwCellId = floor(cameraPosition.xz / ${cell.toFixed(2)}) + aCell;
                vec3 fwRnd = fwHash(fwCellId);
                vec3 fwRnd2 = fwHash(fwCellId + 71.3);
                vec2 fwAt = (fwCellId + fwRnd.xy) * ${cell.toFixed(2)};
                float fwGround = fwHeightAt(fwAt);
                vec2 fwUv = (fwAt - uIsleRect.xy) * uIsleRect.zw;
                vec4 fwA = textureLod(uSplatA, fwUv, 0.0);
                vec4 fwB = textureLod(uSplatB, fwUv, 0.0);
                vec4 fwC = textureLod(uIsleC, fwUv, 0.0);
                vec4 fwD = textureLod(uIsleD, fwUv, 0.0);
                float fwPatch = textureLod(uNoise, fwAt * 0.0131 + 0.37, 0.0).r;
                float fwMacro = textureLod(uNoise, vec2(fwAt.x * 0.8 - fwAt.y * 0.6, fwAt.x * 0.6 + fwAt.y * 0.8) * 0.00173 + 0.61, 0.0).r;
                float fwHard = max(max(fwC.g, fwC.b), max(fwC.a, max(fwB.r, fwB.g)));
                float fwSize = 0.0;
                float fwDry = 0.0;
                #if FW_FERN == 1
                // Ferns: on the forest floor, in loose groups.
                fwSize = step(0.6, fwD.r) * step(fwHard, 0.12) * step(fwC.r, 0.2) * step(fwA.r, 0.1)
                    * step(fwRnd.z, 0.25 + 0.5 * smoothstep(0.35, 0.65, fwPatch))
                    * (0.3 + 0.4 * fwRnd2.x);
                #else
                // Meadow grass: on the lawn, in the fields that are not
                // mown (the same fields as the dry and the lush patches of
                // the ground), and not on any golf surface or path.
                float fwLawn = step(max(max(fwHard, fwC.r), max(fwA.r, max(fwD.r, fwD.g))), 0.1);
                float fwMeadow = smoothstep(0.44, 0.6, fwPatch * 0.6 + fwMacro * 0.4);
                fwSize = fwLawn * step(fwRnd.z, fwMeadow * 0.9) * (0.12 + 0.2 * fwRnd2.x * fwRnd2.x);
                // Dune grass: at the top of the beach, taller and pale.
                float fwDune = step(0.5, fwC.r) * step(fwHard, 0.12) * smoothstep(0.9, 1.5, fwGround)
                    * step(fwRnd.z, 0.2 * smoothstep(0.3, 0.6, fwPatch) + 0.35 * smoothstep(1.8, 2.6, fwGround));
                fwSize = max(fwSize, fwDune * (0.26 + 0.24 * fwRnd2.x));
                fwDry = max(fwDune * 0.8, smoothstep(0.5, 0.85, fwMacro + (fwPatch - 0.5) * 0.35) * 0.5);
                #endif
                // Not in the sea, and gone before the edge of the grid.
                float fwDist = distance(vec3(fwAt.x, fwGround, fwAt.y), cameraPosition);
                fwSize *= step(0.25, fwGround) * (1.0 - smoothstep(${(reach * 0.55).toFixed(1)}, ${(reach * 0.94).toFixed(1)}, fwDist));
                float fwTip = color.r;
                #if FW_FERN == 1
                vec3 fwCol = mix(vec3(0.045, 0.1, 0.035), vec3(0.12, 0.25, 0.06), fwTip) * (0.75 + 0.5 * fwRnd2.y);
                fwCol *= mix(vec3(1.0), vec3(1.25, 1.1, 0.7), step(0.85, fwRnd2.z));
                #else
                vec3 fwCol = mix(vec3(0.085, 0.17, 0.05), vec3(0.2, 0.36, 0.1), fwTip) * (0.8 + 0.4 * fwRnd2.y);
                fwCol = mix(fwCol, mix(vec3(0.24, 0.22, 0.1), vec3(0.5, 0.45, 0.22), fwTip), fwDry * (0.5 + 0.5 * fwRnd2.z));
                #endif
                // In the baked shadow of a tree or a house.
                vColor = vec4(fwCol * (1.0 - fwB.a * 0.6), 1.0);`
            )
            .replace(
                '#include <begin_vertex>',
                /* glsl */ `
                float fwTurn = fwRnd2.z * 6.2832;
                float fwCs = cos(fwTurn);
                float fwSn = sin(fwTurn);
                vec3 fwLocal = vec3(position.x * fwCs - position.z * fwSn, position.y, position.x * fwSn + position.z * fwCs);
                #if FW_FERN == 1
                fwLocal *= vec3(1.0, 1.1, 1.0) * fwSize * 1.4;
                #else
                fwLocal *= vec3(0.9, 1.0 + fwDry * 0.5, 0.9) * fwSize * 1.6;
                #endif
                // The breeze.
                float fwPh = fwAt.x * 1.7 + fwAt.y * 1.3;
                float fwGust = 0.65 + 0.35 * sin(dot(fwAt, vec2(0.021, 0.013)) - uTime * 0.6);
                float fwSw = (sin(uTime * 1.3 + fwPh) + 0.5 * sin(uTime * 2.9 + fwPh * 1.9)) * fwGust;
                fwLocal.x += fwSw * fwLocal.y * 0.16;
                fwLocal.z += fwSw * fwLocal.y * 0.09;
                vec3 transformed = vec3(fwAt.x, fwGround - 0.02, fwAt.y) + fwLocal;`
            )
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <normal_fragment_begin>',
            /* glsl */ `#include <normal_fragment_begin>
            // A thin leaf is lit the same from both sides, like the ground
            // it stands on.
            normal = normalize(vNormal);`
        )
    }
    mat.customProgramCacheKey = () => `fw-cover-${plant}-${cell}-${half}`
    return mat
}

export function createGroundCover(
    maps: IslandMaps,
    terrain: TerrainUniforms,
    world: WorldUniforms,
    quality: Quality,
    time: { value: number },
    receiveShadows: boolean
): GroundCover {
    const group = new THREE.Group()
    const high = quality === 'high'
    const disposables: { dispose(): void }[] = []
    const uniforms = {
        uTime: time,
        uHeight: world.uHeight,
        uHRect: world.uHRect,
        uHSize: world.uHSize,
        uSplatA: { value: maps.texA },
        uSplatB: { value: maps.texB },
        uIsleC: world.uIsleC,
        uIsleD: world.uIsleD,
        uIsleRect: world.uIsleRect,
        uNoise: terrain.uNoise,
    }
    const add = (
        plant: Plant,
        base: THREE.BufferGeometry,
        cell: number,
        half: number
    ) => {
        const geo = new THREE.InstancedBufferGeometry()
        geo.setAttribute('position', base.getAttribute('position'))
        geo.setAttribute('color', base.getAttribute('color'))
        geo.setAttribute('normal', base.getAttribute('normal'))
        const cells = new Float32Array(4 * half * half * 2)
        let k = 0
        for (let j = -half; j < half; j++) {
            for (let i = -half; i < half; i++) {
                cells[k++] = i
                cells[k++] = j
            }
        }
        geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2))
        geo.instanceCount = 4 * half * half
        const mat = coverMaterial(plant, uniforms, cell, half)
        const mesh = new THREE.Mesh(geo, mat)
        mesh.frustumCulled = false
        mesh.receiveShadow = receiveShadows
        mesh.name = `cover-${plant}`
        group.add(mesh)
        disposables.push(geo, mat, base)
    }
    // The grid of the grass is fine and reaches about 42 m (26 m on the
    // low tier); the ferns stand further apart.
    add('grass', tuftGeometry(high ? 7 : 5), high ? 1.1 : 1.25, high ? 40 : 22)
    add('fern', fernGeometry(high ? 7 : 5, 2), 2.1, high ? 17 : 11)
    return {
        group,
        dispose() {
            for (const d of disposables) {
                d.dispose()
            }
        },
    }
}
