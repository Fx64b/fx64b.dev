// Builds the island data from the layout: terrain, surfaces, the town and
// the harbor, walkways, props, trees and the nine holes.
import { PI, cos, sin } from '../course/dmath'
import { createNoise2D } from '../course/noise'
import { createRng } from '../course/prng'
import type { Rng } from '../course/prng'
import type { Heightfield, Tree, TreeKind, Vec2, Vec3 } from '../shared/hole'
import type {
    Building,
    BuildingKind,
    Deck,
    IslandData,
    Landmark,
    Path,
    Prop,
    PropKind,
    RoofKind,
} from '../shared/island'
import {
    type HoleGeom,
    type Raster,
    S,
    buildDetail,
    buildGeoms,
    buildHole,
    buildPonds,
    landTest,
    stampGolf,
    stampLine,
    stampShape,
} from './golf'
import {
    BEACHES,
    CLUBHOUSE,
    DECKS,
    ISLAND_SEED,
    LIGHTHOUSE,
    MAP,
    PATHS,
    PLAZA,
    PLAZA_RADIUS,
    STREETS,
    SUMMIT,
} from './layout'
import {
    atan2,
    dist,
    pointAt,
    resample,
    sampleField,
    smoothOpen,
    stationsOf,
} from './math'
import {
    CELL,
    GRID,
    blobShape,
    buildBase,
    buildCoast,
    lineDistance2,
} from './terrain'

export const ISLAND_VERSION = 1

/** Cell size of the island surface grid, in m. */
const SURFACE_CELL = 2

const GOLF_OWN = {
    tee: S.tee,
    fairway: S.fairway,
    firstCut: S.firstCut,
    green: S.green,
    bunker: S.bunker,
}

/** Rotation about y that turns the front (local +z) to a direction. */
function facing(dx: number, dz: number): number {
    return atan2(dx, dz)
}

export function buildIsland(): IslandData {
    const coast = buildCoast()
    const sd = coast.sd
    const { base, cliff, highCliff, mount } = buildBase(coast)
    const geoms = buildGeoms(base, sd)
    const ponds = buildPonds()
    const detail = buildDetail(geoms, ponds)

    // ---- Terrain ----------------------------------------------------------
    const { cols, rows } = GRID
    const heights = new Float32Array(cols * rows)
    for (let r = 0; r < rows; r++) {
        const z = MAP.minZ + r * CELL
        for (let c = 0; c < cols; c++) {
            const i = r * cols + c
            heights[i] = detail.apply(MAP.minX + c * CELL, z, base.heights[i])
        }
    }
    const terrain: Heightfield = { ...GRID, heights }
    const height = (x: number, z: number): number => sampleField(terrain, x, z)

    // ---- Surfaces ---------------------------------------------------------
    const sCols = (MAP.maxX - MAP.minX) / SURFACE_CELL
    const sRows = (MAP.maxZ - MAP.minZ) / SURFACE_CELL
    const data = new Uint8Array(sCols * sRows)
    const raster: Raster = {
        originX: MAP.minX,
        originZ: MAP.minZ,
        cellSize: SURFACE_CELL,
        cols: sCols,
        rows: sRows,
        data,
    }
    const sdH = sd.heights
    const clH = cliff.heights
    const moH = mount.heights
    // One terrain cell (4 m) holds 2 x 2 surface cells.
    for (let nr = 0; nr < rows - 1; nr++) {
        for (let nc = 0; nc < cols - 1; nc++) {
            const k = nr * cols + nc
            const h00 = heights[k]
            const h10 = heights[k + 1]
            const h01 = heights[k + cols]
            const h11 = heights[k + cols + 1]
            const o = nr * 2 * sCols + nc * 2
            if (h00 < -0.02 && h10 < -0.02 && h01 < -0.02 && h11 < -0.02) {
                data[o] = S.sea
                data[o + 1] = S.sea
                data[o + sCols] = S.sea
                data[o + sCols + 1] = S.sea
                continue
            }
            // Slope of this terrain cell.
            const gx = (h10 - h00 + h11 - h01) / (2 * CELL)
            const gz = (h01 - h00 + h11 - h10) / (2 * CELL)
            const slope2 = gx * gx + gz * gz
            const cliffy = clH[k] > 0.45
            const wooded = moH[k] > 13
            for (let q = 0; q < 4; q++) {
                const u = q % 2 === 0 ? 0.25 : 0.75
                const v = q < 2 ? 0.25 : 0.75
                const ha = h00 + (h10 - h00) * u
                const hb = h01 + (h11 - h01) * u
                const h = ha + (hb - ha) * v
                let code: number
                if (h < -0.02) {
                    code = S.sea
                } else {
                    const da = sdH[k] + (sdH[k + 1] - sdH[k]) * u
                    const db =
                        sdH[k + cols] + (sdH[k + cols + 1] - sdH[k + cols]) * u
                    const e = -(da + (db - da) * v)
                    if (cliffy) {
                        code =
                            slope2 > 0.12 || e < 6
                                ? S.rock
                                : wooded
                                  ? S.forest
                                  : S.grass
                    } else if (e < 15 && h < 1.6) {
                        code = S.beach
                    } else if (slope2 > 0.5) {
                        code = S.rock
                    } else if (wooded) {
                        code = S.forest
                    } else {
                        code = S.grass
                    }
                }
                data[o + (q % 2) + (q < 2 ? 0 : sCols)] = code
            }
        }
    }
    for (const pond of ponds) {
        stampShape(raster, pond.shape, 0, (i) => {
            data[i] = S.water
        })
    }
    // Golf: rough around each hole, then the short grass, sand and greens.
    const land = landTest({ sd, surfaces: raster })
    for (const geom of geoms) {
        stampLine(raster, geom.line, 48, (i) => {
            if (data[i] === S.grass || data[i] === S.forest) {
                data[i] = S.rough
            }
        })
    }
    for (const geom of geoms) {
        stampGolf(raster, geom, GOLF_OWN, land)
    }

    // ---- Buildings ----------------------------------------------------------
    const rng = createRng(ISLAND_SEED, 'town')
    const buildings: Building[] = []
    const addBuilding = (
        kind: BuildingKind,
        x: number,
        z: number,
        rotation: number,
        width: number,
        depth: number,
        h: number,
        roof: RoofKind
    ): Building => {
        const b: Building = {
            kind,
            x,
            z,
            y: height(x, z),
            rotation,
            width,
            depth,
            height: h,
            roof,
            variant: rng.next(),
        }
        buildings.push(b)
        return b
    }
    const clubhouse = addBuilding(
        'clubhouse',
        CLUBHOUSE[0],
        CLUBHOUSE[1],
        -PI / 2,
        28,
        15,
        5,
        'hip'
    )
    addBuilding('pavilion', 386, 354, facing(-0.9, 0.4), 5, 5, 2.8, 'hip')
    addBuilding(
        'lighthouse',
        LIGHTHOUSE[0],
        LIGHTHOUSE[1],
        facing(0.6, 0.8),
        7,
        7,
        23,
        'cone'
    )
    addBuilding('hotel', 694, 338, -PI / 2, 34, 14, 9, 'hip')
    addBuilding('cafe', 610, 370, PI / 4, 12, 9, 3.6, 'gable')
    addBuilding('pavilion', 672, 434, 0, 12, 8, 3.2, 'gable')
    addBuilding('boathouse', 746, 498, facing(1, 0), 14, 9, 4.2, 'gable')

    const streets = STREETS.map((s) => {
        const line = resample(
            smoothOpen(
                s.line.map(([x, z]) => ({ x, z })),
                6
            ),
            4
        )
        return { spec: s, line, st: stationsOf(line) }
    })
    const footprintRadius = (b: Building): number =>
        Math.max(b.width, b.depth) / 2 + 1.5
    const lotFree = (x: number, z: number, w: number, d: number): boolean => {
        if (sampleField(sd, x, z) > -11) {
            return false
        }
        const r = Math.max(w, d) / 2 + 1.5
        if (dist(x, z, PLAZA[0], PLAZA[1]) < PLAZA_RADIUS + d / 2 + 3) {
            return false
        }
        for (const s of streets) {
            const need = s.spec.width / 2 + d / 2 + 1
            if (lineDistance2(s.line, x, z) < need * need) {
                return false
            }
        }
        for (const b of buildings) {
            if (dist(x, z, b.x, b.z) < r + footprintRadius(b)) {
                return false
            }
        }
        return true
    }
    const lotKinds: BuildingKind[] = [
        'shop',
        'house',
        'house',
        'shop',
        'house',
        'cafe',
        'house',
        'shop',
    ]
    let lots = 0
    for (const street of streets) {
        const most = lots + street.spec.lots
        const length = street.st[street.st.length - 1]
        // The two sides in turn, each with its own place along the street.
        const at = [12, 18]
        while (lots < most && (at[0] < length - 8 || at[1] < length - 8)) {
            const k = at[0] <= at[1] ? 0 : 1
            const side = k === 0 ? 1 : -1
            const s = at[k]
            if (s >= length - 8) {
                at[k] = Infinity
                continue
            }
            const w = 9 + Math.floor(rng.next() * 5)
            const d = 8 + Math.floor(rng.next() * 3)
            const p = pointAt(street.line, street.st, s)
            const off = street.spec.width / 2 + 2 + d / 2
            const x = p.x - p.dz * side * off
            const z = p.z + p.dx * side * off
            if (!lotFree(x, z, w, d)) {
                at[k] = s + 4
                continue
            }
            const kind = lotKinds[lots % lotKinds.length]
            addBuilding(
                kind,
                x,
                z,
                // The front faces the street.
                facing(p.dz * side, -p.dx * side),
                w,
                d,
                kind === 'house' ? 3.2 + rng.next() : 3.6 + rng.next(),
                kind === 'shop' && rng.chance(0.4)
                    ? 'flat'
                    : rng.chance(0.5)
                      ? 'gable'
                      : 'hip'
            )
            lots++
            // Gardens between the houses.
            at[k] = s + w + 4 + Math.floor(rng.next() * 9)
        }
    }

    // ---- Decks --------------------------------------------------------------
    const decks: Deck[] = []
    for (const spec of DECKS) {
        const line = resample(
            spec.line.map(([x, z]) => ({ x, z })),
            6
        )
        const points: Vec3[] = line.map((p, i) => {
            const h = height(p.x, p.z)
            const end = i === 0 || i === line.length - 1
            // A pier ends over the water; the other ends are on the land.
            const onLand = end && h > 0.3
            return {
                x: p.x,
                y: onLand ? h + 0.05 : Math.max(h + 0.25, spec.level),
                z: p.z,
            }
        })
        decks.push({
            kind: spec.kind,
            points,
            width: spec.width,
            rails: spec.rails,
        })
    }
    // The clubhouse terrace, on the side of the last green.
    {
        const x = clubhouse.x - clubhouse.depth / 2 - 6
        const y = clubhouse.y + 0.15
        decks.push({
            kind: 'terrace',
            points: [
                { x, y, z: clubhouse.z - 13 },
                { x, y, z: clubhouse.z + 13 },
            ],
            width: 10,
            rails: false,
        })
    }

    // ---- Paths --------------------------------------------------------------
    const paths: Path[] = []
    for (const s of streets) {
        paths.push({ kind: 'stone', points: s.line, width: s.spec.width })
    }
    for (const p of PATHS) {
        paths.push({
            kind: p.kind,
            points: resample(
                smoothOpen(
                    p.line.map(([x, z]) => ({ x, z })),
                    6
                ),
                5
            ),
            width: p.width,
        })
    }
    const dryLand = (x: number, z: number): boolean => {
        if (sampleField(sd, x, z) > -5) {
            return false
        }
        for (const pond of ponds) {
            if (pond.shape.sd(x, z) < 4) {
                return false
            }
        }
        return true
    }
    const addRuns = (points: Vec2[]): void => {
        // Keep the parts on dry land.
        let run: Vec2[] = []
        for (const p of points) {
            if (dryLand(p.x, p.z)) {
                run.push(p)
            } else {
                if (run.length > 1) {
                    paths.push({ kind: 'sand', points: run, width: 2.5 })
                }
                run = []
            }
        }
        if (run.length > 1) {
            paths.push({ kind: 'sand', points: run, width: 2.5 })
        }
    }
    geoms.forEach((geom, k) => {
        const { spec, line, stations, length } = geom
        if (spec.pathSide !== 0) {
            const half = Math.max(16, ...geom.fairways.map((f) => f.half))
            const pts: Vec2[] = []
            for (let s = 4; s < length - 22; s += 12) {
                const p = pointAt(line, stations, s)
                // Outside the fairway bunkers.
                const off = spec.pathSide * (half + 19)
                pts.push({ x: p.x - p.dz * off, z: p.z + p.dx * off })
            }
            addRuns(resample(smoothOpen(pts, 4), 5))
        }
        // From this green to the next tee.
        const next = geoms[(k + 1) % geoms.length]
        if (k < geoms.length - 1) {
            const a = geom.green
            const b = next.tee
            const len = dist(a.x, a.z, b.x, b.z)
            const pts: Vec2[] = []
            for (let s = 18; s <= len - 6; s += 4) {
                pts.push({
                    x: a.x + ((b.x - a.x) * s) / len,
                    z: a.z + ((b.z - a.z) * s) / len,
                })
            }
            if (pts.every((p) => sampleField(sd, p.x, p.z) < -3)) {
                addRuns(pts)
            }
        }
    })
    // Draw the plaza and the paths on free ground only.
    const pathFree = (v: number): boolean =>
        v === S.grass ||
        v === S.rough ||
        v === S.forest ||
        v === S.beach ||
        v === S.rock ||
        v === S.path
    stampShape(
        raster,
        blobShape(PLAZA[0], PLAZA[1], PLAZA_RADIUS, PLAZA_RADIUS, 0),
        0,
        (i) => {
            data[i] = S.paved
        }
    )
    for (const p of paths) {
        const code = p.kind === 'stone' ? S.paved : S.path
        stampLine(raster, p.points, p.width / 2, (i) => {
            if (pathFree(data[i])) {
                data[i] = code
            }
        })
    }
    for (const d of decks) {
        if (d.kind === 'boardwalk' || d.kind === 'bridge') {
            paths.push({
                kind: 'boardwalk',
                points: d.points.map((p) => ({ x: p.x, z: p.z })),
                width: d.width,
            })
        }
    }

    // ---- Props ----------------------------------------------------------------
    const props: Prop[] = []
    const prng = createRng(ISLAND_SEED, 'props')
    const addProp = (
        kind: PropKind,
        x: number,
        z: number,
        rotation = 0,
        opts: { y?: number; scale?: number; label?: string } = {}
    ): void => {
        const p: Prop = {
            kind,
            x,
            z,
            y: opts.y ?? height(x, z),
            rotation,
            scale: opts.scale ?? 1,
            variant: prng.next(),
        }
        if (opts.label !== undefined) {
            p.label = opts.label
        }
        props.push(p)
    }
    // The plaza.
    addProp('fountain', PLAZA[0], PLAZA[1])
    for (let k = 0; k < 6; k++) {
        const a = (k * PI) / 3 + 0.52
        const ux = cos(a)
        const uz = sin(a)
        addProp(
            'bench',
            PLAZA[0] + ux * 17,
            PLAZA[1] + uz * 17,
            facing(-ux, -uz)
        )
        const b = a + PI / 6
        addProp('planter', PLAZA[0] + cos(b) * 21, PLAZA[1] + sin(b) * 21)
    }
    addProp('statue', 536, 366, facing(1, 0.3))
    // Market stalls beside the market roof, cafe umbrellas.
    for (const [x, z, r] of [
        [654, 428, 1.2],
        [660, 446, 0.4],
        [676, 448, -0.2],
        [690, 438, -1.0],
        [688, 422, -1.6],
    ]) {
        addProp('stall', x, z, r)
    }
    for (const [x, z] of [
        [621, 381],
        [626, 374],
        [616, 388],
    ]) {
        addProp('umbrella', x, z, 0, { scale: 0.9 })
    }
    // Street lamps on both sides in turn.
    for (const s of streets) {
        const length = s.st[s.st.length - 1]
        let side = 1
        for (let at = 10; at < length - 4; at += 24) {
            const p = pointAt(s.line, s.st, at)
            const off = (s.spec.width / 2 + 0.8) * side
            const x = p.x - p.dz * off
            const z = p.z + p.dx * off
            if (dist(x, z, PLAZA[0], PLAZA[1]) > PLAZA_RADIUS - 2) {
                addProp('lamp', x, z, facing(p.dz * side, -p.dx * side))
            }
            side = -side
        }
    }
    // Harbor: boats along the pier and at anchor, buoys, benches.
    for (let k = 0; k < 6; k++) {
        const x = 786 + Math.floor(k / 2) * 30
        const side = k % 2 === 0 ? -1 : 1
        addProp('boat', x, 400 + side * 8, side > 0 ? 0.08 : PI - 0.08, {
            y: 0,
            scale: 0.9 + 0.25 * prng.next(),
        })
    }
    for (const [x, z, r] of [
        [905, 372, 1.5],
        [905, 430, 1.7],
        [930, 320, 0.6],
        [990, 440, 2.4],
        [1010, 350, -0.8],
        [840, 480, 0.3],
    ]) {
        addProp('boat', x, z, r, { y: 0, scale: 1 + 0.3 * prng.next() })
    }
    for (const [x, z] of [
        [1096, 262],
        [1108, 392],
        [1230, 330],
        [-400, 650],
        [-610, 620],
        [-860, 570],
        [-760, 640],
        [-120, 640],
        [80, 800],
    ]) {
        addProp('buoy', x, z, 0, { y: 0 })
    }
    addProp('bench', 744, 360, facing(1, 0))
    addProp('bench', 744, 440, facing(1, 0))
    addProp('sign', 742, 392, facing(-1, 0), { label: 'Harbor' })
    addProp('sign', 540, 378, facing(-1, 0), { label: 'Town Plaza' })
    addProp('sign', 484, 346, facing(1, 0.5), { label: 'Clubhouse' })
    addProp('sign', -1092, -270, facing(0.3, 1), { label: 'Lighthouse' })
    addProp('sign', 118, 30, facing(-0.4, 1), { label: 'Summit Trail' })
    // Clubhouse: flag, carts.
    addProp('flagpole', clubhouse.x - 22, clubhouse.z + 22)
    for (let k = 0; k < 4; k++) {
        addProp('cart', clubhouse.x + 2 + k * 3.4, clubhouse.z + 22, PI)
    }
    addProp('bench', clubhouse.x - 14, clubhouse.z - 20, facing(-1, -0.6))
    addProp('flagpole', LIGHTHOUSE[0] + 12, LIGHTHOUSE[1] + 6)
    addProp('bench', SUMMIT[0] + 3, SUMMIT[1] + 4, facing(0, 1))
    // Tees: a sign, a ball washer and a bench behind the tee box.
    for (const geom of geoms) {
        const { tee, teeDir } = geom
        const back = (along: number, across: number): Vec2 => ({
            x: tee.x + teeDir.x * along - teeDir.z * across,
            z: tee.z + teeDir.z * along + teeDir.x * across,
        })
        const sign = back(-6.5, 5)
        addProp('sign', sign.x, sign.z, facing(-teeDir.x, -teeDir.z), {
            label: `Hole ${geom.spec.number}`,
        })
        const washer = back(-4, 5.4)
        addProp('ballWasher', washer.x, washer.z)
        const bench = back(-7.5, -3)
        addProp('bench', bench.x, bench.z, facing(teeDir.x, teeDir.z))
    }
    // Beaches: umbrellas with two loungers, and a hut.
    const landmarks: Landmark[] = []
    const mark = (id: string, name: string, x: number, z: number): void => {
        landmarks.push({
            id,
            name,
            position: { x, y: Math.max(0, height(x, z)), z },
        })
    }
    for (const beach of BEACHES) {
        const [bx, bz] = beach.at
        let gx = sampleField(sd, bx + 6, bz) - sampleField(sd, bx - 6, bz)
        let gz = sampleField(sd, bx, bz + 6) - sampleField(sd, bx, bz - 6)
        const gl = Math.sqrt(gx * gx + gz * gz)
        gx /= gl
        gz /= gl
        // A point of the coast, moved inland until it is `inland` m from
        // the water.
        const spot = (along: number, inland: number): Vec2 => {
            let x = bx - gz * along
            let z = bz + gx * along
            for (let k = 0; k < 3; k++) {
                const d = sampleField(sd, x, z) + inland
                x -= gx * d
                z -= gz * d
            }
            return { x, z }
        }
        for (let k = 0; k < beach.umbrellas; k++) {
            const along = (k - (beach.umbrellas - 1) / 2) * 11
            const p = spot(along, 11)
            addProp('umbrella', p.x, p.z, 0)
            const rot = facing(gx, gz)
            addProp('lounger', p.x - gz * 1.5, p.z + gx * 1.5, rot)
            addProp('lounger', p.x + gz * 1.5, p.z - gx * 1.5, rot)
        }
        if (beach.hut) {
            const p = spot(-(beach.umbrellas / 2) * 11 - 14, 27)
            addBuilding('hut', p.x, p.z, facing(gx, gz), 6, 4.5, 2.6, 'gable')
        }
        const centre = spot(0, 12)
        mark(beach.id, beach.name, centre.x, centre.z)
    }
    // Rocks on the cliff coasts and around the rock islets.
    {
        const rrng = createRng(ISLAND_SEED, 'rocks')
        for (let z = MAP.minZ + 10; z < MAP.maxZ; z += 16) {
            for (let x = MAP.minX + 10; x < MAP.maxX; x += 16) {
                const px = x + rrng.range(-7, 7)
                const pz = z + rrng.range(-7, 7)
                const keep = rrng.next()
                const size = rrng.range(0.7, 1.8)
                const d = sampleField(sd, px, pz)
                if (d < -7 || d > 12 || sampleField(cliff, px, pz) < 0.6) {
                    continue
                }
                if (keep < 0.3) {
                    props.push({
                        kind: 'rock',
                        x: px,
                        z: pz,
                        y: height(px, pz),
                        rotation: keep * 20,
                        scale: size,
                        variant: rrng.next(),
                    })
                }
            }
        }
    }

    // ---- Landmarks ----------------------------------------------------------------
    mark('harbor', 'Harbor', 746, 400)
    mark('plaza', 'Town Plaza', PLAZA[0], PLAZA[1] + 10)
    mark('clubhouse', 'Clubhouse', clubhouse.x - 16, clubhouse.z + 4)
    mark('lighthouse', 'Lighthouse', LIGHTHOUSE[0] + 8, LIGHTHOUSE[1] + 9)
    mark('summit', 'Summit', SUMMIT[0], SUMMIT[1])
    mark('lagoon', 'Lagoon', -100, 132)
    for (const geom of geoms) {
        const { tee, teeDir, spec } = geom
        mark(
            `tee-${spec.number}`,
            `Hole ${spec.number}: ${spec.name}`,
            tee.x - teeDir.x * 8,
            tee.z - teeDir.z * 8
        )
    }

    // ---- Trees --------------------------------------------------------------------
    const trees = plantTrees({
        raster,
        geoms,
        buildings,
        decks,
        props,
        sd,
        cliff,
        mount,
        height,
    })

    // ---- Holes --------------------------------------------------------------------
    const ctx = {
        base,
        terrain,
        sd,
        highCliff,
        detail,
        geoms,
        ponds,
        surfaces: raster,
        trees,
        version: ISLAND_VERSION,
    }
    const holes = geoms.map((geom) => buildHole(ctx, geom))
    const spawn = { x: PLAZA[0] - 21, z: PLAZA[1] }
    return {
        version: ISLAND_VERSION,
        bounds: { ...MAP },
        terrain,
        surfaces: {
            originX: MAP.minX,
            originZ: MAP.minZ,
            cellSize: SURFACE_CELL,
            cols: sCols,
            rows: sRows,
            data,
        },
        coastlines: coast.polys,
        water: ponds.map((p) => ({ outline: p.outline, level: p.level })),
        trees,
        buildings,
        props,
        paths,
        decks,
        landmarks,
        holes,
        spawn: {
            position: { x: spawn.x, y: height(spawn.x, spawn.z), z: spawn.z },
            // Toward the fountain, the main street and the harbor.
            heading: 0,
        },
        // Placeholders until the world agent places them. The carts come
        // from the 'cart' props for now.
        vehicles: props
            .filter((p) => p.kind === 'cart')
            .map((p) => ({
                kind: 'cart' as const,
                position: { x: p.x, y: p.y, z: p.z },
                heading: Math.atan2(Math.cos(p.rotation), Math.sin(p.rotation)),
            })),
        archery: null,
        nav: { nodes: [], edges: [] },
        lifeSpots: [],
    }
}

// --- Trees ---------------------------------------------------------------------------

interface TreeContext {
    raster: Raster
    geoms: HoleGeom[]
    buildings: Building[]
    decks: Deck[]
    props: Prop[]
    sd: Heightfield
    cliff: Heightfield
    mount: Heightfield
    height: (x: number, z: number) => number
}

const RING = [
    [1, 0],
    [0.7071, 0.7071],
    [0, 1],
    [-0.7071, 0.7071],
    [-1, 0],
    [-0.7071, -0.7071],
    [0, -1],
    [0.7071, -0.7071],
]

function plantTrees(ctx: TreeContext): Tree[] {
    const { raster, geoms, sd, cliff, mount } = ctx
    const data = raster.data
    const cs = raster.cellSize
    // Cells that must stay free of trees: the lines of play, the tees and
    // greens, and the ground near buildings, decks and props.
    const clear = new Uint8Array(data.length)
    const mask: Raster = { ...raster, data: clear }
    const block = (line: Vec2[], half: number): void =>
        stampLine(mask, line, half, (i) => {
            clear[i] = 1
        })
    for (const geom of geoms) {
        block(geom.line, geom.spec.clear)
        block([geom.tee], 15)
        block([geom.green], Math.max(geom.spec.green.a, geom.spec.green.b) + 11)
        for (const t of geom.targets) {
            block([t], 24)
        }
        for (const e of geom.spec.extra ?? []) {
            block(
                e.line.map(([x, z]) => ({ x, z })),
                e.half + 7
            )
        }
    }
    for (const b of ctx.buildings) {
        block([b], Math.max(b.width, b.depth) * 0.72 + 3)
    }
    for (const d of ctx.decks) {
        block(d.points, d.width / 2 + 4)
    }
    for (const p of ctx.props) {
        block([p], 3)
    }
    block([{ x: PLAZA[0], z: PLAZA[1] }], PLAZA_RADIUS + 2)

    const trees: Tree[] = []
    // One tree per 4 m cell, for the spacing test.
    const oCols = Math.ceil((MAP.maxX - MAP.minX) / 4)
    const oRows = Math.ceil((MAP.maxZ - MAP.minZ) / 4)
    const occupied = new Int32Array(oCols * oRows)
    const codeAt = (x: number, z: number): number => {
        const c = Math.floor((x - raster.originX) / cs)
        const r = Math.floor((z - raster.originZ) / cs)
        if (c < 0 || r < 0 || c >= raster.cols || r >= raster.rows) {
            return S.sea
        }
        return data[r * raster.cols + c]
    }
    const plant = (
        x: number,
        z: number,
        kind: TreeKind,
        h: number,
        radius: number
    ): void => {
        const c = Math.floor((x - raster.originX) / cs)
        const r = Math.floor((z - raster.originZ) / cs)
        if (c < 2 || r < 2 || c >= raster.cols - 2 || r >= raster.rows - 2) {
            return
        }
        const i = r * raster.cols + c
        const at = data[i]
        if (
            clear[i] === 1 ||
            (at !== S.grass && at !== S.rough && at !== S.forest)
        ) {
            return
        }
        const reach = radius + 1.2
        for (const [ux, uz] of RING) {
            const v = codeAt(x + ux * reach, z + uz * reach)
            if (
                v !== S.grass &&
                v !== S.rough &&
                v !== S.forest &&
                v !== S.path &&
                v !== S.rock
            ) {
                return
            }
        }
        const oc = Math.floor((x - MAP.minX) / 4)
        const or = Math.floor((z - MAP.minZ) / 4)
        const gap = radius * 0.9 + 1.5
        for (let rr = or - 2; rr <= or + 2; rr++) {
            for (let cc = oc - 2; cc <= oc + 2; cc++) {
                if (rr < 0 || cc < 0 || rr >= oRows || cc >= oCols) {
                    continue
                }
                const k = occupied[rr * oCols + cc]
                if (k !== 0) {
                    const t = trees[k - 1]
                    if (dist(x, z, t.x, t.z) < gap) {
                        return
                    }
                }
            }
        }
        trees.push({ x, z, y: ctx.height(x, z), height: h, radius, kind })
        occupied[or * oCols + oc] = trees.length
    }
    const palm = (rng: Rng, x: number, z: number): void =>
        plant(x, z, 'palm', rng.range(8, 13), rng.range(2.4, 3.4))
    const broadleaf = (rng: Rng, x: number, z: number, big: boolean): void =>
        big
            ? plant(x, z, 'broadleaf', rng.range(10, 17), rng.range(3.6, 5.6))
            : plant(x, z, 'broadleaf', rng.range(8, 13), rng.range(3.2, 4.8))

    // Palms along the holes.
    const erng = createRng(ISLAND_SEED, 'edge-palms')
    for (const geom of geoms) {
        const { spec, line, stations, length } = geom
        const rowsOfPalms = spec.palms >= 1 ? 2 : 1
        for (let s = 24; s < length + 20; s += 14) {
            for (const side of [1, -1]) {
                for (let row = 0; row < rowsOfPalms; row++) {
                    const u = erng.next()
                    const off =
                        side * (spec.clear + 2 + row * 11 + erng.range(0, 9))
                    const along = s + erng.range(-5, 5)
                    if (u > spec.palms * 0.72) {
                        continue
                    }
                    const p = pointAt(line, stations, Math.min(along, length))
                    const extra = along > length ? along - length : 0
                    palm(
                        erng,
                        p.x - p.dz * off + p.dx * extra,
                        p.z + p.dx * off + p.dz * extra
                    )
                }
            }
        }
    }
    // Palms around the plaza.
    const trng = createRng(ISLAND_SEED, 'town-palms')
    for (let k = 0; k < 8; k++) {
        const a = (k * PI) / 4 + 0.2
        palm(trng, PLAZA[0] + cos(a) * 29.5, PLAZA[1] + sin(a) * 29.5)
    }
    // Palms behind the beaches.
    const brng = createRng(ISLAND_SEED, 'beach-palms')
    for (let z = MAP.minZ + 8; z < MAP.maxZ; z += 15) {
        for (let x = MAP.minX + 8; x < MAP.maxX; x += 15) {
            const px = x + brng.range(-6, 6)
            const pz = z + brng.range(-6, 6)
            const u = brng.next()
            const d = sampleField(sd, px, pz)
            if (d > -23 || d < -64 || u > 0.5) {
                continue
            }
            if (sampleField(cliff, px, pz) < 0.3) {
                palm(brng, px, pz)
            }
        }
    }
    // The forest on the mountain and the hills.
    const frng = createRng(ISLAND_SEED, 'forest')
    for (let z = MAP.minZ + 8; z < MAP.maxZ; z += 15) {
        for (let x = MAP.minX + 8; x < MAP.maxX; x += 15) {
            const px = x + frng.range(-6.5, 6.5)
            const pz = z + frng.range(-6.5, 6.5)
            const u = frng.next()
            if (sampleField(mount, px, pz) > 13 && u < 0.9) {
                broadleaf(frng, px, pz, true)
            }
        }
    }
    // Groves on the low land.
    const grng = createRng(ISLAND_SEED, 'groves')
    const grove = createNoise2D(grng)
    for (let z = MAP.minZ + 8; z < MAP.maxZ; z += 22) {
        for (let x = MAP.minX + 8; x < MAP.maxX; x += 22) {
            const px = x + grng.range(-9, 9)
            const pz = z + grng.range(-9, 9)
            const u = grng.next()
            if (
                sampleField(sd, px, pz) > -40 ||
                sampleField(mount, px, pz) > 13
            ) {
                continue
            }
            const n = grove(px / 240, pz / 240)
            if (n > 0.1 && u < 0.85) {
                if (u < 0.3) {
                    palm(grng, px, pz)
                } else {
                    broadleaf(grng, px, pz, false)
                }
            }
        }
    }
    return trees
}
