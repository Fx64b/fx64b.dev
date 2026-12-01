/*
 * The decoration of the island: shrubs at the edges of the woods and on the
 * lawns, patches of tropical flowers beside the paths and the buildings,
 * and reeds at the ponds. Only for the eye. All places come from a hash of
 * the position, so the island looks the same on every device.
 */
import * as THREE from 'three'

import { ISLAND_SURFACE_IDS, type IslandData } from '../shared/island'
import { flowerGeometry, plantMaterial, reedGeometry } from './decor'
import type { IslandMaps } from './islandMaps'
import { fbm, hash2, mulberry32 } from './noise'
import type { Quality } from './terrain'
import type { ShrubSpot } from './trees'

export interface IslandDecor {
    group: THREE.Group
    /** Shrubs, drawn by the tree system. */
    shrubs: ShrubSpot[]
    dispose(): void
}

const GRASS = ISLAND_SURFACE_IDS.indexOf('grass')
const ROUGH = ISLAND_SURFACE_IDS.indexOf('rough')
const FOREST = ISLAND_SURFACE_IDS.indexOf('forest')

export function createIslandDecor(
    island: IslandData,
    maps: IslandMaps,
    quality: Quality,
    time: { value: number },
    castShadows: boolean
): IslandDecor {
    const group = new THREE.Group()
    const high = quality === 'high'
    const disposables: { dispose(): void }[] = []
    const keep = <T extends { dispose(): void }>(x: T): T => {
        disposables.push(x)
        return x
    }
    const surf = maps.surfaceAt
    const soft = (id: number) => id === GRASS || id === ROUGH || id === FOREST
    /** Soft ground at the point and all around it. */
    const open = (x: number, z: number, r: number, lawnOnly = false) => {
        const id = surf(x, z)
        if (lawnOnly ? id !== GRASS : !soft(id)) {
            return false
        }
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2
            if (!soft(surf(x + Math.cos(a) * r, z + Math.sin(a) * r))) {
                return false
            }
        }
        return true
    }
    const inBuilding = (x: number, z: number, margin: number) =>
        island.buildings.some(
            (b) =>
                Math.hypot(b.x - x, b.z - z) <
                Math.hypot(b.width, b.depth) / 2 + margin
        )
    const nearTrunk = (() => {
        // A coarse grid of the trunks.
        const cell = 4
        const set = new Set<number>()
        const key = (x: number, z: number) =>
            Math.floor(x / cell) * 4096 + Math.floor(z / cell)
        for (const t of island.trees) {
            set.add(key(t.x, t.z))
        }
        return (x: number, z: number) => set.has(key(x, z))
    })()

    // --- Shrubs: in loose groups, mostly near the woods.
    const shrubs: ShrubSpot[] = []
    {
        const b = island.bounds
        const step = 11
        const max = high ? 520 : 200
        const found: ShrubSpot[] = []
        for (let z = b.minZ; z < b.maxZ; z += step) {
            for (let x = b.minX; x < b.maxX; x += step) {
                const ix = Math.round(x)
                const iz = Math.round(z)
                const px = x + hash2(ix, iz, 61) * step
                const pz = z + hash2(ix, iz, 62) * step
                const id = surf(px, pz)
                if (!soft(id)) {
                    continue
                }
                const group = fbm(px / 70, pz / 70, 2, 33)
                const chance =
                    (id === FOREST ? 0.2 : id === ROUGH ? 0.1 : 0.03) +
                    (group > 0.6 ? 0.16 : 0)
                if (
                    hash2(ix, iz, 63) > chance ||
                    !open(px, pz, 2.6) ||
                    inBuilding(px, pz, 2) ||
                    nearTrunk(px, pz)
                ) {
                    continue
                }
                const size = hash2(ix, iz, 64)
                const radius = 0.7 + 0.8 * size
                found.push({
                    x: px,
                    z: pz,
                    y: maps.height(px, pz),
                    radius,
                    height: radius * (0.95 + 0.45 * hash2(ix, iz, 65)),
                    // One kind on the low tier: fewer draw calls.
                    variant: high && hash2(ix, iz, 66) < 0.5 ? 1 : 0,
                })
            }
        }
        // Keep an even part of them when there are too many.
        const every = Math.max(1, found.length / max)
        for (let i = 0; i < found.length; i += every) {
            shrubs.push(found[Math.floor(i)])
        }
    }

    const m4 = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const quat2 = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    const posv = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const lean = new THREE.Vector3()
    const tint = new THREE.Color()

    // --- Flowers: patches beside the paths, at the buildings, at the tee
    // boxes and here and there in the lawns.
    {
        const rnd = mulberry32(0x5e50f7)
        const colours = [
            [0.95, 0.24, 0.3], // hibiscus
            [1.0, 0.56, 0.72], // pink
            [1.0, 0.86, 0.3], // yellow
            [1.0, 0.98, 0.92], // white
            [1.0, 0.58, 0.2], // orange
            [0.74, 0.6, 0.95], // violet
        ]
        const centres: { x: number; z: number }[] = []
        for (const path of island.paths) {
            for (let i = 1; i < path.points.length; i++) {
                const a = path.points[i - 1]
                const c = path.points[i]
                const len = Math.hypot(c.x - a.x, c.z - a.z)
                const n = Math.floor(len / 26)
                for (let k = 0; k <= n; k++) {
                    const t = (k + rnd()) / (n + 1)
                    const side = rnd() < 0.5 ? -1 : 1
                    const off = path.width / 2 + 1.6 + rnd() * 3
                    const pick = rnd()
                    if (pick > 0.45) {
                        continue
                    }
                    centres.push({
                        x:
                            a.x +
                            (c.x - a.x) * t -
                            ((c.z - a.z) / len) * off * side,
                        z:
                            a.z +
                            (c.z - a.z) * t +
                            ((c.x - a.x) / len) * off * side,
                    })
                }
            }
        }
        for (const bld of island.buildings) {
            for (let k = 0; k < 2; k++) {
                const a = rnd() * Math.PI * 2
                const d = Math.hypot(bld.width, bld.depth) / 2 + 2 + rnd() * 3
                centres.push({
                    x: bld.x + Math.cos(a) * d,
                    z: bld.z + Math.sin(a) * d,
                })
            }
        }
        for (const h of island.holes) {
            const t = h.teeBox
            for (const side of [-1, 1]) {
                const off = t.halfWidth + 3 + rnd() * 3
                centres.push({
                    x:
                        t.center.x -
                        Math.sin(t.heading) * off * side -
                        Math.cos(t.heading) * 3,
                    z:
                        t.center.z +
                        Math.cos(t.heading) * off * side -
                        Math.sin(t.heading) * 3,
                })
            }
        }
        const b = island.bounds
        const meadows = high ? 260 : 120
        for (let i = 0; i < meadows; i++) {
            centres.push({
                x: b.minX + rnd() * (b.maxX - b.minX),
                z: b.minZ + rnd() * (b.maxZ - b.minZ),
            })
        }
        const perPatch = high ? 64 : 28
        const max = high ? 4200 : 1400
        const spots: { x: number; z: number; c: number[]; s: number }[] = []
        for (const c of centres) {
            const colour = colours[Math.floor(rnd() * colours.length)]
            const spread = 1.8 + rnd() * 2.4
            if (
                spots.length >= max ||
                !open(c.x, c.z, 3.5, true) ||
                inBuilding(c.x, c.z, 0.5)
            ) {
                continue
            }
            for (let i = 0; i < perPatch; i++) {
                const a = rnd() * Math.PI * 2
                const d = spread * Math.pow(rnd(), 0.7)
                const x = c.x + Math.cos(a) * d
                const z = c.z + Math.sin(a) * d
                const s = 0.5 + 0.5 * rnd()
                const col =
                    rnd() < 0.14 ? colours[(i + 1) % colours.length] : colour
                if (surf(x, z) === GRASS) {
                    spots.push({ x, z, c: col, s })
                }
            }
        }
        if (spots.length > 0) {
            const geo = keep(flowerGeometry())
            const mat = keep(plantMaterial(time, 34, 68, 0.06))
            const mesh = new THREE.InstancedMesh(geo, mat, spots.length)
            spots.forEach((s, i) => {
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                lean.set(rnd() - 0.5, 0, rnd() - 0.5).normalize()
                quat.premultiply(quat2.setFromAxisAngle(lean, rnd() * 0.5))
                // Heads of 5 to 9 cm on stems of 8 to 24 cm.
                const head = 0.05 + 0.04 * s.s
                scl.set(head, 0.08 + 0.16 * rnd(), head)
                posv.set(s.x, maps.height(s.x, s.z) - 0.01, s.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                tint.setRGB(s.c[0], s.c[1], s.c[2])
                mesh.setColorAt(i, tint)
            })
            mesh.receiveShadow = castShadows
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    // --- Reeds: loose clumps at the edge of the ponds, on soft ground.
    if (island.water.length > 0) {
        const rnd = mulberry32(0x2eed5)
        const reeds: { x: number; y: number; z: number; h: number }[] = []
        const max = high ? 1500 : 500
        for (const body of island.water) {
            const o = body.outline
            if (o.length < 3) {
                continue
            }
            let cx = 0
            let cz = 0
            for (const p of o) {
                cx += p.x
                cz += p.z
            }
            cx /= o.length
            cz /= o.length
            for (let i = 0; i < o.length; i++) {
                const p0 = o[i]
                const p1 = o[(i + 1) % o.length]
                const seg = Math.hypot(p1.x - p0.x, p1.z - p0.z)
                const steps = Math.max(1, Math.round(seg / 2.5))
                for (let k = 0; k < steps; k++) {
                    const pick = rnd()
                    const t = (k + rnd()) / steps
                    const count = 12 + Math.floor(rnd() * 14)
                    const tall = 0.75 + 0.6 * rnd()
                    if (pick > 0.3) {
                        continue
                    }
                    const px = p0.x + (p1.x - p0.x) * t
                    const pz = p0.z + (p1.z - p0.z) * t
                    // The land beside this piece of shore must be soft.
                    const ox = px - cx
                    const oz = pz - cz
                    const ol = Math.hypot(ox, oz) || 1
                    if (!open(px + (ox / ol) * 4, pz + (oz / ol) * 4, 2.2)) {
                        continue
                    }
                    for (let j = 0; j < count && reeds.length < max; j++) {
                        const a = rnd() * Math.PI * 2
                        const d = 0.8 * Math.sqrt(rnd())
                        const x = px + Math.cos(a) * d
                        const z = pz + Math.sin(a) * d
                        const g = maps.height(x, z)
                        const h = tall * (0.6 + 0.5 * rnd())
                        // Only in shallow water or right at its edge.
                        if (g < body.level - 0.45 || g > body.level + 0.25) {
                            continue
                        }
                        reeds.push({
                            x,
                            y: Math.min(g, body.level) - 0.05,
                            z,
                            h,
                        })
                    }
                }
            }
        }
        if (reeds.length > 0) {
            const geo = keep(reedGeometry())
            const mat = keep(plantMaterial(time, 90, 150, 0.1))
            const mesh = new THREE.InstancedMesh(geo, mat, reeds.length)
            reeds.forEach((r, i) => {
                quat.setFromAxisAngle(up, rnd() * Math.PI * 2)
                scl.set(0.035 + 0.025 * rnd(), r.h, 0.6 + 0.8 * rnd())
                posv.set(r.x, r.y, r.z)
                mesh.setMatrixAt(i, m4.compose(posv, quat, scl))
                const k = 0.8 + 0.35 * rnd()
                tint.setRGB(k, k, k * 0.9)
                mesh.setColorAt(i, tint)
            })
            mesh.frustumCulled = false
            group.add(keep(mesh))
        }
    }

    return {
        group,
        shrubs,
        dispose() {
            for (const d of disposables) {
                d.dispose()
            }
        },
    }
}
