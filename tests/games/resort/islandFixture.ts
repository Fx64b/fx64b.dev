// A small, fixed test island for the walk, flow and map tests. It does not
// use the island generator, so these tests do not change when the island
// does.
//
// - Land: the square |x| <= 150, |z| <= 150 at y = 2; shallow water to 153,
//   then deep sea (no walking).
// - A cliff: the block 60 <= x <= 100, -20 <= z <= 20 is a 10 m plateau.
// - A deck: a pier from (0, -150) to (0, -190) at y = 2.4.
// - A house at (15, -12), 10 x 8 m, turned 0.5 rad. A palm at (0, 30).
// - Nine holes: tee boxes on a ring of radius 60, each hole runs outward
//   (so in nine directions), pins 70 m from the tee.
import type { IslandGround } from '../../../games/resort/src/island'
import type {
    Heightfield,
    HoleData,
    Vec3,
} from '../../../games/resort/src/shared/hole'
import {
    ISLAND_SURFACE_IDS,
    type IslandData,
    type IslandHole,
    type IslandSurfaceId,
} from '../../../games/resort/src/shared/island'

export const LAND = 150
export const LAND_Y = 2
export const PIER_Y = 2.4

function inCliff(x: number, z: number): boolean {
    return x >= 60 && x <= 100 && z >= -20 && z <= 20
}

function onPier(x: number, z: number): boolean {
    return Math.abs(x) <= 1.5 && z <= -150 && z >= -190
}

export function terrainHeight(x: number, z: number): number {
    if (inCliff(x, z)) {
        return 12
    }
    const d = Math.max(Math.abs(x), Math.abs(z))
    if (d <= LAND) {
        return LAND_Y
    }
    return d <= 153 ? -0.3 : -4
}

export function testGround(): IslandGround {
    return {
        height: terrainHeight,
        walkHeight(x, z) {
            if (onPier(x, z)) {
                return PIER_Y
            }
            const h = terrainHeight(x, z)
            return h < -0.6 ? null : Math.max(h, -0.6)
        },
        surface(x, z): IslandSurfaceId {
            const d = Math.max(Math.abs(x), Math.abs(z))
            if (d > LAND) {
                return 'sea'
            }
            if (d > 140) {
                return 'beach'
            }
            if (Math.abs(x) < 10 && Math.abs(z) < 10) {
                return 'paved'
            }
            return 'grass'
        },
    }
}

function holeData(n: number, tee: Vec3, pin: Vec3): HoleData {
    const field: Heightfield = {
        originX: 0,
        originZ: 0,
        cellSize: 1,
        cols: 2,
        rows: 2,
        heights: new Float32Array(4),
    }
    return {
        version: 1,
        seed: `test-${n}`,
        number: 900 + n,
        par: n % 3 === 0 ? 3 : n % 3 === 1 ? 4 : 5,
        difficulty: 0.5,
        bounds: { minX: -200, minZ: -200, maxX: 200, maxZ: 200 },
        tee,
        pin,
        centerline: [
            { x: tee.x, z: tee.z },
            { x: (tee.x + pin.x) / 2, z: (tee.z + pin.z) / 2 },
            { x: pin.x, z: pin.z },
        ],
        terrain: field,
        greenField: field,
        surfaces: { ...field, data: new Uint8Array(4) },
        bunkers: [],
        water: [],
        trees: [],
        conditions: {
            windSpeed: 0,
            windDirection: 0,
            airDensity: 1.2,
            stimp: 10,
        },
    }
}

export function testIsland(): IslandData {
    const holes: IslandHole[] = []
    for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.3
        const tee = {
            x: Math.cos(a) * 60,
            y: LAND_Y,
            z: Math.sin(a) * 60,
        }
        const pin = {
            x: Math.cos(a) * 130,
            y: LAND_Y,
            z: Math.sin(a) * 130,
        }
        const n = i + 1
        holes.push({
            number: n,
            name: `Test ${n}`,
            hole: holeData(n, tee, pin),
            teeBox: {
                center: { ...tee },
                heading: a,
                halfWidth: 4,
                halfDepth: 5,
            },
            pins: [
                { ...pin },
                { x: pin.x + 3, y: LAND_Y, z: pin.z },
                { x: pin.x, y: LAND_Y, z: pin.z + 3 },
            ],
        })
    }
    const cols = 101
    const heights = new Float32Array(cols * cols)
    for (let r = 0; r < cols; r++) {
        for (let c = 0; c < cols; c++) {
            heights[r * cols + c] = terrainHeight(-200 + c * 4, -200 + r * 4)
        }
    }
    const scols = 100
    const data = new Uint8Array(scols * scols)
    const g = testGround()
    for (let r = 0; r < scols; r++) {
        for (let c = 0; c < scols; c++) {
            data[r * scols + c] = ISLAND_SURFACE_IDS.indexOf(
                g.surface(-200 + (c + 0.5) * 4, -200 + (r + 0.5) * 4)
            )
        }
    }
    return {
        version: 7,
        bounds: { minX: -200, minZ: -200, maxX: 200, maxZ: 200 },
        terrain: {
            originX: -200,
            originZ: -200,
            cellSize: 4,
            cols,
            rows: cols,
            heights,
        },
        surfaces: {
            originX: -200,
            originZ: -200,
            cellSize: 4,
            cols: scols,
            rows: scols,
            data,
        },
        coastlines: [
            [
                { x: -LAND, z: -LAND },
                { x: LAND, z: -LAND },
                { x: LAND, z: LAND },
                { x: -LAND, z: LAND },
            ],
        ],
        water: [],
        trees: [
            { x: 0, z: 30, y: LAND_Y, height: 10, radius: 3, kind: 'palm' },
        ],
        buildings: [
            {
                kind: 'house',
                x: 15,
                z: -12,
                y: LAND_Y,
                rotation: 0.5,
                width: 10,
                depth: 8,
                height: 4,
                roof: 'hip',
                variant: 0.2,
            },
            {
                kind: 'pavilion',
                x: -40,
                z: -60,
                y: LAND_Y,
                rotation: 0,
                width: 8,
                depth: 8,
                height: 3,
                roof: 'flat',
                variant: 0.5,
            },
        ],
        props: [],
        paths: [],
        decks: [
            {
                kind: 'pier',
                points: [
                    { x: 0, y: PIER_Y, z: -150 },
                    { x: 0, y: PIER_Y, z: -190 },
                ],
                width: 3,
                rails: true,
            },
        ],
        landmarks: [
            { id: 'plaza', name: 'Plaza', position: { x: 0, y: LAND_Y, z: 0 } },
            {
                id: 'house',
                name: 'Beach House',
                position: { x: 15, y: LAND_Y, z: -12 },
            },
            {
                id: 'pier',
                name: 'Pier',
                position: { x: 0, y: PIER_Y, z: -170 },
            },
        ],
        holes,
        spawn: { position: { x: 0, y: LAND_Y, z: 0 }, heading: 0 },
        vehicles: [],
        archery: null,
        nav: { nodes: [], edges: [] },
        lifeSpots: [],
    }
}
