// Builds the island data from the layout: terrain, surfaces, the town and
// the harbor, walkways, props, trees and the nine holes.
import { PI, cos, sin } from '../course/dmath'
import { createNoise2D } from '../course/noise'
import { createRng } from '../course/prng'
import type { Rng } from '../course/prng'
import type { Heightfield, Tree, TreeKind, Vec2, Vec3 } from '../shared/hole'
import type {
    ArcheryRange,
    Building,
    BuildingKind,
    Deck,
    IslandData,
    Landmark,
    LifeSpot,
    LifeSpotKind,
    Path,
    Prop,
    PropKind,
    RoofKind,
    VehicleKind,
    VehicleSpot,
} from '../shared/island'
import {
    type HoleGeom,
    type Pond,
    type Raster,
    S,
    buildDetail,
    buildGeoms,
    buildHole,
    buildPonds,
    holeBox,
    holeBoxes,
    landTest,
    stampGolf,
    stampLine,
    stampShape,
} from './golf'
import { createIslandGround } from './ground'
import {
    ARCHERY,
    BEACHES,
    CHAPEL,
    CLUBHOUSE,
    DECKS,
    FARM,
    ISLAND_SEED,
    JETSKI_DOCK,
    LIGHTHOUSE,
    MAP,
    PARK,
    PATHS,
    PLANTATION,
    PLAZA,
    PLAZA_RADIUS,
    SEAPLANE,
    SHOALS,
    STREAM,
    STREAM_BED,
    STREETS,
    SUMMIT,
    TOWN_OPEN,
} from './layout'
import {
    atan2,
    dist,
    pointAt,
    polylineLength,
    resample,
    sampleField,
    smoothOpen,
    stationsOf,
} from './math'
import { type Obstacle, buildNav } from './nav'
import { shapeLand } from './relief'
import {
    CELL,
    GRID,
    blobShape,
    buildBase,
    buildCoast,
    lineDistance2,
} from './terrain'

export const ISLAND_VERSION = 1

/** The dune sand goes up to this far behind the beach, in m. */
const DUNE_SAND = 20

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
    const relief = shapeLand(base, sd, cliff, mount, holeBoxes())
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
    const duH = relief.dune.heights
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
            // The fields of the four corners, for smooth borders between
            // the ground types inside the cell.
            // The rock of the cliffs stays on the 4 m cells: the short grass
            // of the holes depends on it.
            const cliffy = clH[k] > 0.45
            const mo00 = moH[k]
            const mo10 = moH[k + 1]
            const mo01 = moH[k + cols]
            const mo11 = moH[k + cols + 1]
            const du00 = duH[k]
            const du10 = duH[k + 1]
            const du01 = duH[k + cols]
            const du11 = duH[k + cols + 1]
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
                    const ma = mo00 + (mo10 - mo00) * u
                    const mb = mo01 + (mo11 - mo01) * u
                    const wooded = ma + (mb - ma) * v > 13
                    const sa = du00 + (du10 - du00) * u
                    const sb = du01 + (du11 - du01) * u
                    const sand = sa + (sb - sa) * v
                    if (cliffy) {
                        code =
                            slope2 > 0.12 || e < 6
                                ? S.rock
                                : wooded
                                  ? S.forest
                                  : S.grass
                    } else if (
                        // The beach, and the dune sand behind it: the sand
                        // goes further inland where `sand` is high.
                        e < 15 + DUNE_SAND * sand &&
                        (h < 1.6 || sand > 0.04)
                    ) {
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
    addBuilding('boathouse', 772, 507, facing(0.75, -0.66), 14, 9, 4.2, 'gable')
    // The town hall looks over the plaza; the chapel stands on the rise.
    addBuilding('townhall', 675, 371, facing(-0.77, 0.64), 16, 11, 6.6, 'hip')
    const chapel = addBuilding(
        'chapel',
        CHAPEL[0],
        CHAPEL[1],
        facing(0.77, 0.64),
        9,
        15,
        5.5,
        'gable'
    )
    const school = addBuilding('school', 694, 486, 0, 22, 9, 3.6, 'gable')
    // The harbor: the fish market, the harbor office and a cafe.
    addBuilding('pavilion', 739, 452, facing(1, 0), 10, 7, 3.2, 'hip')
    addBuilding('hut', 735, 346, facing(1, 0), 6, 5, 2.8, 'hip')
    addBuilding('cafe', 727, 377, facing(1, 0), 10, 8, 3.6, 'gable')
    // The jetski rental hut, the archery shelter, the farm of the palm
    // plantation.
    addBuilding(
        'hut',
        JETSKI_DOCK[0] - 13,
        JETSKI_DOCK[1] + 17,
        facing(0, -1),
        6,
        4.5,
        2.6,
        'gable'
    )
    addBuilding(
        'pavilion',
        ARCHERY.x + 9,
        ARCHERY.z,
        facing(-1, 0),
        9,
        4,
        2.6,
        'gable'
    )
    addBuilding('house', FARM[0], FARM[1], facing(-1, 0.1), 12, 8, 3.4, 'hip')
    addBuilding(
        'pavilion',
        FARM[0] + 16,
        FARM[1] + 12,
        facing(-1, 0.1),
        9,
        6,
        3,
        'gable'
    )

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
    const handPaths = PATHS.map((p) => ({
        spec: p,
        line: resample(
            smoothOpen(
                p.line.map(([x, z]) => ({ x, z })),
                6
            ),
            5
        ),
    }))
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
        for (const [ox, oz, or] of TOWN_OPEN) {
            if (dist(x, z, ox, oz) < or + r - 1.5) {
                return false
            }
        }
        for (const s of streets) {
            const need = s.spec.width / 2 + d / 2 + 1
            if (lineDistance2(s.line, x, z) < need * need) {
                return false
            }
        }
        for (const p of handPaths) {
            const need = p.spec.width / 2 + r
            if (lineDistance2(p.line, x, z) < need * need) {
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
        'shop',
        'cafe',
        'house',
        'shop',
        'house',
        'shop',
    ]
    /** Houses away from the plaza, with a garden behind. */
    const gardens: Building[] = []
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
            const w = 8 + Math.floor(rng.next() * 6)
            const d = 7 + Math.floor(rng.next() * 4)
            const p = pointAt(street.line, street.st, s)
            const central = dist(p.x, p.z, PLAZA[0], PLAZA[1]) < 80
            const kind: BuildingKind = central
                ? lotKinds[lots % lotKinds.length]
                : rng.chance(0.2)
                  ? 'shop'
                  : 'house'
            // A cafe has a terrace in front, a house away from the plaza
            // a front garden.
            const front = kind === 'cafe' ? 5.5 : central ? 2 : 4
            const off = street.spec.width / 2 + front + d / 2
            const x = p.x - p.dz * side * off
            const z = p.z + p.dx * side * off
            const floors = rng.chance(central ? 0.45 : 0.2) ? 2 : 1
            const wall = (floors === 2 ? 5.8 : 3.2) + rng.next() * 0.8
            const flat = rng.chance(0.3)
            const gable = rng.chance(0.5)
            if (!lotFree(x, z, w, d)) {
                at[k] = s + 4
                continue
            }
            const b = addBuilding(
                kind,
                x,
                z,
                // The front faces the street.
                facing(p.dz * side, -p.dx * side),
                w,
                d,
                wall,
                kind === 'shop' && flat ? 'flat' : gable ? 'gable' : 'hip'
            )
            if (kind === 'house' && !central) {
                gardens.push(b)
            }
            lots++
            // Gardens between the houses.
            at[k] = s + w + (central ? 3 : 7) + Math.floor(rng.next() * 8)
        }
    }
    // ---- Decks --------------------------------------------------------------
    const decks: Deck[] = []
    for (const spec of DECKS) {
        const line = resample(
            spec.line.map(([x, z]) => ({ x, z })),
            6
        )
        const total = polylineLength(line)
        const st = stationsOf(line)
        const points: Vec3[] = line.map((p, i) => {
            const h = height(p.x, p.z)
            const last = i === line.length - 1
            // A pier ends over the water; the other ends are on the land.
            const onLand =
                (i === 0 || last) && h > 0.3 && !(last && spec.openEnd === true)
            const level =
                spec.levelEnd === undefined
                    ? spec.level
                    : spec.level +
                      ((spec.levelEnd - spec.level) * st[i]) / total
            return {
                x: p.x,
                y: onLand ? h + 0.05 : Math.max(h + 0.25, level),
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
    for (const p of handPaths) {
        paths.push({ kind: p.spec.kind, points: p.line, width: p.spec.width })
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
    // The bed of the stream: bare rock from the spring to the creek.
    for (const bed of [STREAM, STREAM_BED]) {
        stampLine(
            raster,
            bed.map(([x, z]) => ({ x, z })),
            2,
            (i) => {
                if (
                    data[i] === S.grass ||
                    data[i] === S.rough ||
                    data[i] === S.forest
                ) {
                    data[i] = S.rock
                }
            }
        )
    }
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
    // ---- Beaches: frames, huts ------------------------------------------------
    const landmarks: Landmark[] = []
    const mark = (id: string, name: string, x: number, z: number): void => {
        landmarks.push({
            id,
            name,
            position: { x, y: Math.max(0, height(x, z)), z },
        })
    }
    const beaches = BEACHES.map((beach) => {
        const [bx, bz] = beach.at
        let gx = sampleField(sd, bx + 6, bz) - sampleField(sd, bx - 6, bz)
        let gz = sampleField(sd, bx, bz + 6) - sampleField(sd, bx, bz - 6)
        const gl = Math.sqrt(gx * gx + gz * gz)
        gx /= gl
        gz /= gl
        // A point of the coast, moved inland until it is `inland` m from
        // the water (a negative `inland` is in the water).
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
        if (beach.hut) {
            const p = spot(-(beach.umbrellas / 2) * 11 - 14, 27)
            addBuilding('hut', p.x, p.z, facing(gx, gz), 6, 4.5, 2.6, 'gable')
        }
        return { beach, gx, gz, spot }
    })

    // ---- Ground queries -----------------------------------------------------------
    // The buildings and the decks are complete now.
    const water = ponds.map((p) => ({ outline: p.outline, level: p.level }))
    const surfaces = {
        originX: MAP.minX,
        originZ: MAP.minZ,
        cellSize: SURFACE_CELL,
        cols: sCols,
        rows: sRows,
        data,
    }
    const ground = createIslandGround({
        terrain,
        surfaces,
        bounds: { ...MAP },
        decks,
        buildings,
        water,
    })
    // ---- Props ----------------------------------------------------------------
    const props: Prop[] = []
    const prng = createRng(ISLAND_SEED, 'props')
    const addProp = (
        kind: PropKind,
        x: number,
        z: number,
        rotation = 0,
        opts: { y?: number; scale?: number; label?: string } = {}
    ): Prop => {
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
        return p
    }
    /** A point in the frame of a building or a prop: u along its local x,
     *  v along its local z (the front). */
    const local = (
        o: { x: number; z: number; rotation: number },
        u: number,
        v: number
    ): Vec2 => {
        const c = cos(o.rotation)
        const s = sin(o.rotation)
        return { x: o.x + u * c + v * s, z: o.z - u * s + v * c }
    }
    /** The heading of the front of a thing with this rotation. */
    const frontHeading = (rotation: number): number =>
        atan2(cos(rotation), sin(rotation))
    /** A prop on a deck stands on the deck. */
    const onDeck = (x: number, z: number): number =>
        ground.walkHeight(x, z) ?? height(x, z)

    // Places where people stop, and lines that they walk along.
    const wanted: {
        kind: LifeSpotKind
        x: number
        z: number
        heading: number
    }[] = []
    const want = (
        kind: LifeSpotKind,
        x: number,
        z: number,
        heading: number
    ): void => {
        wanted.push({ kind, x, z, heading })
    }
    const walkLines: Vec2[][] = []
    const bench = (x: number, z: number, rotation: number): void => {
        addProp('bench', x, z, rotation, { y: onDeck(x, z) })
        want('bench', x, z, frontHeading(rotation))
    }
    /** Two people who stand and talk, face to face. */
    const chat = (x: number, z: number, angle: number): void => {
        const ux = cos(angle) * 0.6
        const uz = sin(angle) * 0.6
        want('chat', x - ux, z - uz, angle)
        want('chat', x + ux, z + uz, angle + PI)
    }
    /** A cafe table with two chairs; `seats` of them are life spots. */
    const table = (x: number, z: number, rotation: number, seats: number) => {
        const t = addProp('table', x, z, rotation, { y: onDeck(x, z) })
        for (let k = 0; k < seats; k++) {
            const p = local(t, k === 0 ? -0.8 : 0.8, 0)
            want('cafe', p.x, p.z, atan2(z - p.z, x - p.x))
        }
    }
    /** A row of hedge or wall pieces from a to b. */
    const row = (
        kind: 'hedge' | 'wall',
        ax: number,
        az: number,
        bx: number,
        bz: number
    ): void => {
        const len = dist(ax, az, bx, bz)
        const n = Math.max(1, Math.round(len / 2))
        const rotation = atan2(-(bz - az), bx - ax)
        for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n
            addProp(kind, ax + (bx - ax) * t, az + (bz - az) * t, rotation)
        }
    }
    const vehicles: VehicleSpot[] = []
    const vehicle = (
        kind: VehicleKind,
        x: number,
        z: number,
        heading: number,
        y = height(x, z)
    ): void => {
        vehicles.push({ kind, position: { x, y, z }, heading })
    }
    /** A golf cart: a 'cart' prop and its vehicle spot. */
    const cart = (x: number, z: number, heading: number): void => {
        addProp('cart', x, z, facing(cos(heading), sin(heading)))
        vehicle('cart', x, z, heading)
    }
    /** A bike rack with bikes in it. */
    const rack = (x: number, z: number, rotation: number, bikes: number) => {
        const r = addProp('bikeRack', x, z, rotation)
        for (let k = 0; k < bikes; k++) {
            const p = local(r, (k - (bikes - 1) / 2) * 0.65, 0)
            vehicle('bike', p.x, p.z, frontHeading(rotation))
        }
    }

    // The plaza: the fountain, benches, planters, people who talk.
    addProp('fountain', PLAZA[0], PLAZA[1])
    const ring: Vec2[] = []
    for (let k = 0; k < 6; k++) {
        const a = (k * PI) / 3 + 0.52
        const ux = cos(a)
        const uz = sin(a)
        bench(PLAZA[0] + ux * 17, PLAZA[1] + uz * 17, facing(-ux, -uz))
        const b = a + PI / 6
        addProp('planter', PLAZA[0] + cos(b) * 21, PLAZA[1] + sin(b) * 21)
    }
    for (let k = 0; k <= 8; k++) {
        const a = (k * PI) / 4
        ring.push({ x: PLAZA[0] + cos(a) * 11, z: PLAZA[1] + sin(a) * 11 })
    }
    walkLines.push(ring)
    chat(PLAZA[0] + 7, PLAZA[1] - 8, 0.4)
    chat(PLAZA[0] - 9, PLAZA[1] + 6, 1.9)
    chat(PLAZA[0] + 3, PLAZA[1] + 10, -0.6)
    addProp('statue', 536, 366, facing(1, 0.3))
    rack(PLAZA[0] - 10.5, PLAZA[1] + 18, facing(0.5, -0.87), 5)
    // The market: stalls beside the market roof.
    for (const [x, z, r] of [
        [654, 428, 1.2],
        [660, 446, 0.4],
        [676, 448, -0.2],
        [690, 438, -1.0],
        [688, 422, -1.6],
    ]) {
        const stall = addProp('stall', x, z, r)
        const p = local(stall, 0, 1.9)
        want('market', p.x, p.z, frontHeading(r) + PI)
    }
    walkLines.push([
        { x: 648, z: 418 },
        { x: 666, z: 438 },
        { x: 684, z: 432 },
        { x: 700, z: 420 },
    ])
    chat(668, 440, 0.2)
    // Cafes: tables on the terrace in front. Shops: a place at the door.
    for (const b of buildings) {
        if (b.kind === 'cafe') {
            for (let k = -1; k <= 1; k++) {
                const p = local(b, k * 3.2, b.depth / 2 + 2.6)
                table(
                    p.x,
                    p.z,
                    b.rotation + k * 0.5,
                    k === 0 ? 2 : k < 0 ? 1 : 0
                )
            }
            const u = local(b, 1.6, b.depth / 2 + 3)
            addProp('umbrella', u.x, u.z, 0, { scale: 0.9 })
        } else if (b.kind === 'shop') {
            const p = local(b, 0, b.depth / 2 + 1.5)
            want('shop', p.x, p.z, frontHeading(b.rotation) + PI)
        }
    }
    // Street lamps on both sides in turn; on the quay, at the water side.
    for (const s of streets) {
        const length = s.st[s.st.length - 1]
        const wide = s.spec.width >= 12
        let side = 1
        for (let at = 10; at < length - 4; at += wide ? 30 : 24) {
            const p = pointAt(s.line, s.st, at)
            const off = wide
                ? -(s.spec.width / 2 - 2.5)
                : (s.spec.width / 2 + 0.8) * side
            const x = p.x - p.dz * off
            const z = p.z + p.dx * off
            if (
                dist(x, z, PLAZA[0], PLAZA[1]) > PLAZA_RADIUS - 2 &&
                ground.walkHeight(x, z) !== null
            ) {
                addProp('lamp', x, z, facing(p.dz * side, -p.dx * side))
            }
            side = -side
        }
    }
    // ---- The harbor ---------------------------------------------------------------
    // Boats along the pier, at the quay wall and at anchor in the bay. The
    // lane of the seaplane stays free.
    for (let k = 0; k < 6; k++) {
        const x = 786 + Math.floor(k / 2) * 30
        const side = k % 2 === 0 ? -1 : 1
        addProp('boat', x, 400 + side * 8, side > 0 ? 0.08 : PI - 0.08, {
            y: 0,
            scale: 0.9 + 0.25 * prng.next(),
        })
    }
    for (const [x, z, r] of [
        // Fishing boats at the fish market, a boat at the fuel dock.
        [769, 446, 0.1],
        [771, 462, -0.1],
        [782, 334, 1.3],
        // At anchor.
        [926, 428, 1.7],
        [948, 470, 0.6],
        [1002, 444, 2.4],
        [1050, 470, -0.8],
        [842, 468, 0.3],
        [1052, 250, 1.1],
    ]) {
        addProp('boat', x, z, r, { y: 0, scale: 1 + 0.3 * prng.next() })
    }
    // Buoys: pairs on both sides of the seaplane lane, and far buoys.
    {
        const ux = cos(SEAPLANE.heading)
        const uz = sin(SEAPLANE.heading)
        for (const t of [130, 260, 390]) {
            for (const side of [-1, 1]) {
                addProp(
                    'buoy',
                    SEAPLANE.x + ux * t - uz * 42 * side,
                    SEAPLANE.z + uz * t + ux * 42 * side,
                    0,
                    { y: 0 }
                )
            }
        }
    }
    for (const [x, z] of [
        [-400, 650],
        [-610, 620],
        [-860, 570],
        [-760, 640],
        [-120, 640],
        [80, 800],
    ]) {
        addProp('buoy', x, z, 0, { y: 0 })
    }
    bench(744, 360, facing(1, 0))
    bench(744, 440, facing(1, 0))
    for (const [x, z] of [
        // The fish market, the pier, the boathouse, the fuel dock.
        [745, 448],
        [746.4, 449.2],
        [745.6, 456],
        [733, 457],
        [752, 404.5],
        [753.4, 405.2],
        [764, 498],
        [762.8, 499.4],
        [760, 334],
    ]) {
        addProp('crate', x, z, prng.range(0, PI), {
            scale: prng.range(0.8, 1.2),
        })
    }
    for (const [x, z] of [
        [743, 446],
        [743, 458],
    ]) {
        addProp('stall', x, z, facing(1, 0))
        want('market', x + 1.9, z, PI)
    }
    addProp('fuelPump', 789, 324, facing(0.26, 0.97), { y: onDeck(789, 324) })
    addProp('windsock', 877.6, 371, 0, { y: onDeck(877.6, 371) })
    for (const [x, z] of [
        [812, 397.6],
        [850, 402.4],
        [877.6, 426],
    ]) {
        addProp('lamp', x, z, 0, { y: onDeck(x, z) })
    }
    // People fish from the head of the pier, from the pier and the quay.
    for (const z of [378, 394, 410, 424]) {
        want('fishing', 882.3, z, 0)
    }
    want('fishing', 832, 402.4, PI / 2)
    for (const z of [352, 372, 432]) {
        // The edge of the quay: the last high ground toward the water.
        let x = 746
        while (x < 775 && height(x + 1.4, z) > 1.5) {
            x += 0.5
        }
        want('fishing', x, z, 0)
    }
    chat(749, 386, 1.2)
    // The cart taxi rank and the bike rack at the harbor.
    cart(741, 415, PI)
    cart(741, 418.4, PI)
    addProp('busStop', 738.6, 424.5, facing(1, 0))
    addProp('busStop', 531, 381.5, facing(0.27, -0.96))
    rack(740, 384, facing(1, 0), 4)
    // The seaplane and the jetskis.
    vehicle('plane', SEAPLANE.x, SEAPLANE.z, SEAPLANE.heading, 0)
    {
        const [jx, jz] = JETSKI_DOCK
        // Two on each side of the end of the dock, with the bow to the bay.
        for (const [u, v] of [
            [-3.8, -52],
            [3.8, -52],
            [-3.8, -47],
            [3.8, -47],
        ]) {
            vehicle('jetski', jx + u, jz + v, -PI / 2, 0)
        }
        addProp('crate', jx - 8, jz + 15, 0.4)
        addProp('flagpole', jx - 18, jz + 14)
    }

    // ---- The clubhouse, the lighthouse, the summit ------------------------------
    addProp('flagpole', clubhouse.x - 22, clubhouse.z + 22)
    for (let k = 0; k < 4; k++) {
        cart(clubhouse.x + 2 + k * 3.4, clubhouse.z + 22, -PI / 2)
    }
    rack(clubhouse.x - 9, clubhouse.z + 22.5, 0, 4)
    row(
        'hedge',
        clubhouse.x - 1,
        clubhouse.z + 26,
        clubhouse.x + 15,
        clubhouse.z + 26
    )
    bench(clubhouse.x - 14, clubhouse.z - 20, facing(-1, -0.6))
    {
        // Tables on the terrace, on the side of the last green.
        const x = clubhouse.x - clubhouse.depth / 2 - 6
        for (let k = 0; k < 4; k++) {
            table(
                x - 1.5,
                clubhouse.z - 9.6 + k * 6.4,
                k * 0.8,
                k % 2 === 0 ? 2 : 1
            )
        }
        chat(x + 2.6, clubhouse.z - 3, PI / 2)
        chat(x + 2.2, clubhouse.z + 8, 1.1)
        for (let k = 0; k < 5; k++) {
            addProp('flowers', x - 5.6, clubhouse.z - 12 + k * 6)
        }
    }
    addProp('flagpole', LIGHTHOUSE[0] + 12, LIGHTHOUSE[1] + 6)
    bench(LIGHTHOUSE[0] + 9, LIGHTHOUSE[1] - 7, facing(-0.2, -1))
    rack(LIGHTHOUSE[0] + 13, LIGHTHOUSE[1] + 12, facing(-0.6, -0.8), 3)
    want('viewpoint', LIGHTHOUSE[0] - 2, LIGHTHOUSE[1] - 11, -2.2)
    bench(SUMMIT[0] + 3, SUMMIT[1] + 4, facing(0, 1))
    want('viewpoint', SUMMIT[0] - 3, SUMMIT[1] + 5, PI / 2)

    // Tees: a sign, a ball washer and a bench behind the tee box. A cart
    // waits at some tees far from the clubhouse.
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
        const seat = back(-7.5, -3)
        bench(seat.x, seat.z, facing(teeDir.x, teeDir.z))
        // People walk behind the tee.
        walkLines.push([back(-9.5, -6), back(-9.5, 8)])
        if (geom.spec.number === 5 || geom.spec.number === 7) {
            const p = back(-9.5, 11)
            cart(p.x, p.z, atan2(teeDir.z, teeDir.x))
        }
    }

    // The way round the green of hole 3, between the two bridges of The
    // Rock.
    walkLines.push(
        [
            [-694, 546],
            [-697, 560],
            [-702, 578],
            [-716, 582],
            [-731, 576],
            [-736, 560],
            [-738, 549],
        ].map(([x, z]) => ({ x, z }))
    )

    // Along the sand from the path of hole 4 to Castaway Beach.
    walkLines.push(
        [
            [-800, 379],
            [-765, 387],
            [-738, 403],
        ].map(([x, z]) => ({ x, z }))
    )

    // ---- Beaches: umbrellas with two loungers, people, a rack ------------------
    for (const { beach, gx, gz, spot } of beaches) {
        const sea = atan2(gz, gx)
        const span = Math.max(2, beach.umbrellas) * 5.5
        for (let k = 0; k < beach.umbrellas; k++) {
            const along = (k - (beach.umbrellas - 1) / 2) * 11
            const p = spot(along, 11)
            addProp('umbrella', p.x, p.z, 0)
            const rot = facing(gx, gz)
            addProp('lounger', p.x - gz * 1.5, p.z + gx * 1.5, rot)
            addProp('lounger', p.x + gz * 1.5, p.z - gx * 1.5, rot)
            if (k % 2 === 0) {
                want('beach', p.x - gz * 1.5, p.z + gx * 1.5, sea)
            }
        }
        // People at the water line and in the shallow water.
        const places =
            beach.umbrellas >= 6 ? [-span * 0.6, span * 0.35] : [span * 0.3]
        for (const along of places) {
            const a = spot(along, 2.5)
            want('beach', a.x, a.z, sea)
            const b = spot(along + 7, -13)
            want('swim', b.x, b.z, sea + PI)
        }
        // The beach itself is a way to walk.
        const line: Vec2[] = []
        for (let along = -span - 6; along <= span + 6; along += 11) {
            line.push(spot(along, 7))
        }
        walkLines.push(line)
        const centre = spot(0, 12)
        mark(beach.id, beach.name, centre.x, centre.z)
    }
    rack(393, 662, facing(0.3, 1), 3)
    rack(1083, -157, facing(1, 0.2), 3)

    // ---- The park, the chapel, the school, the hotel --------------------------
    for (let k = 0; k < 4; k++) {
        const a = (k * PI) / 2 + PI / 4
        bench(
            PARK[0] + cos(a) * 11.5,
            PARK[1] + sin(a) * 11.5,
            facing(-cos(a), -sin(a))
        )
        for (const da of [-0.5, 0.5]) {
            addProp(
                'flowers',
                PARK[0] + cos(a + da) * 16.5,
                PARK[1] + sin(a + da) * 16.5
            )
        }
    }
    addProp('lamp', PARK[0] - 1.8, PARK[1] - 16)
    addProp('lamp', PARK[0] + 1.8, PARK[1] + 16)
    {
        // The churchyard: a low wall with a gate at the front.
        const at = (u: number, v: number): Vec2 => local(chapel, u, v)
        const corners = [at(-11, 13), at(-11, -13), at(11, -13), at(11, 13)]
        for (let k = 0; k < 3; k++) {
            const a = corners[k]
            const b = corners[k + 1]
            row('wall', a.x, a.z, b.x, b.z)
        }
        const gl = at(-2.2, 13)
        const gr = at(2.2, 13)
        row('wall', corners[0].x, corners[0].z, gl.x, gl.z)
        row('wall', gr.x, gr.z, corners[3].x, corners[3].z)
        const seat = at(7.5, 6)
        bench(seat.x, seat.z, chapel.rotation)
        const view = at(8, 10.5)
        want('viewpoint', view.x, view.z, frontHeading(chapel.rotation))
        const talk = at(-1, 10)
        chat(talk.x, talk.z, 0.5)
        for (const [u, v] of [
            [-6, 10],
            [6, 11],
            [-8, 2],
            [-8, -6],
        ]) {
            const p = at(u, v)
            addProp('flowers', p.x, p.z)
        }
    }
    {
        const at = (u: number, v: number): Vec2 => local(school, u, v)
        const pole = at(-8, 9)
        addProp('flagpole', pole.x, pole.z)
        const seat = at(7, 7)
        bench(seat.x, seat.z, school.rotation)
        const talk = at(0.5, 12)
        chat(talk.x, talk.z, 0)
        const a = at(-13, 5)
        const b = at(-13, 21)
        row('hedge', a.x, a.z, b.x, b.z)
        const c = at(13, 5)
        const d = at(13, 21)
        row('hedge', c.x, c.z, d.x, d.z)
    }
    // The hotel forecourt.
    for (const z of [326, 332, 344, 350]) {
        addProp('flowers', 684.5, z)
    }
    row('hedge', 684, 357, 672, 357)
    // Gardens behind the houses away from the plaza: a hedge at the back
    // and on one side, flowers and a bush.
    const gardenTrees: Vec2[] = []
    for (const b of gardens) {
        const w = b.width / 2 + 2
        const back = -(b.depth / 2 + 7)
        const a = local(b, -w, back)
        const c = local(b, w, back)
        row('hedge', a.x, a.z, c.x, c.z)
        const e = local(b, w, -b.depth / 2)
        row('hedge', c.x, c.z, e.x, e.z)
        const f = local(b, -w + 1.5, back + 1.6)
        addProp('flowers', f.x, f.z)
        const g = local(b, w - 2, b.depth / 2 + 1.4)
        addProp('flowers', g.x, g.z)
        const s = local(b, -w + 1, b.depth / 2 + 1.2)
        addProp('shrub', s.x, s.z)
        gardenTrees.push(local(b, 0.5, back + 3.4))
    }

    // ---- The archery range ---------------------------------------------------------
    const archery: ArcheryRange = {
        shootingLine: {
            x: ARCHERY.x,
            y: height(ARCHERY.x, ARCHERY.z),
            z: ARCHERY.z,
        },
        heading: ARCHERY.heading,
        width: 14,
        targets: [20, 40, 60, 80].map((distance, k) => {
            const x = ARCHERY.x - distance
            const z = ARCHERY.z + (k - 1.5) * 3.5
            return {
                position: { x, y: height(x, z) + 1.3, z },
                radius: 0.6,
                distance,
            }
        }),
    }
    for (const t of archery.targets) {
        // Straw bales behind each target.
        for (const dz of [-1.25, 0, 1.25]) {
            addProp('bale', t.position.x - 1.1, t.position.z + dz, PI / 2)
        }
        addProp('bale', t.position.x - 1.1, t.position.z, PI / 2, {
            y: height(t.position.x - 1.1, t.position.z) + 0.9,
        })
    }
    // A hedge on the bank behind the last target, benches, a sign.
    row('hedge', ARCHERY.x - 88, ARCHERY.z - 13, ARCHERY.x - 88, ARCHERY.z + 13)
    bench(ARCHERY.x + 6, ARCHERY.z - 10, facing(-1, 0))
    bench(ARCHERY.x + 6, ARCHERY.z + 10, facing(-1, 0))
    addProp('sign', ARCHERY.x + 8, ARCHERY.z + 17, facing(0, 1), {
        label: 'Archery',
    })
    chat(ARCHERY.x + 4.5, ARCHERY.z + 3, PI / 2)
    walkLines.push([
        { x: 731, z: -92 },
        { x: ARCHERY.x + 4.5, z: ARCHERY.z + 12 },
        { x: ARCHERY.x + 4.5, z: ARCHERY.z - 12 },
    ])
    mark('archery', 'Archery Range', ARCHERY.x + 6, ARCHERY.z + 14)

    // ---- The farm of the palm plantation ------------------------------------------
    for (const [u, v] of [
        [15, 9],
        [16.3, 10],
        [18, 14],
    ]) {
        addProp('crate', FARM[0] + u, FARM[1] + v, u)
    }
    bench(FARM[0] - 7, FARM[1] + 6, facing(-1, 0.1))
    row('hedge', FARM[0] - 8, FARM[1] - 9, FARM[0] + 10, FARM[1] - 9)

    // ---- Viewpoints and benches along the walks -----------------------------------
    for (const [x, z, dx, dz] of [
        // The coastal walk: above the east cliffs, the cove, North Head.
        [905, -500, 0.6, -0.8],
        [604, -698, 0.2, -1],
        [254, -810, 0, -1],
        [-240, -846, 0, -1],
        [-610, -754, 0, -1],
        [-960, -672, 0, -1],
        // The two tops of the lookout hill.
        [-962, -440, -1, 0.2],
        [-886, -551, 0.4, -0.9],
        // Breakwater Point.
        [1128, 502, 0.9, -0.4],
        // The lagoon, the south beach promenade, Sunrise Beach.
        [-128, 128, 0.2, -1],
        [-40, 122, -0.3, -1],
        [458, 699, 0.2, 1],
        [524, 719, 0.2, 1],
        [1056, -24, 1, 0.1],
        [868, 192, 0.6, 0.8],
    ]) {
        bench(x, z, facing(dx, dz))
        want(
            'viewpoint',
            x + dx * 2.2 + dz * 1.4,
            z + dz * 2.2 - dx * 1.4,
            atan2(dz, dx)
        )
    }
    want('viewpoint', -100, 94.5, -PI / 2)
    want('fishing', -98.9, 97, 0)
    want('viewpoint', 50, -752, -PI / 2)
    mark('lookout', 'Lookout Hill', -966, -436)
    mark('north-head', 'North Head', -240, -838)
    mark('breakwater', 'Breakwater Point', 1122, 508)
    mark('jetski', 'Jetski Dock', JETSKI_DOCK[0] - 3, JETSKI_DOCK[1] + 8)

    // ---- Signs ---------------------------------------------------------------------
    for (const [x, z, dx, dz, label] of [
        [742, 392, -1, 0, 'Harbor'],
        [540, 378, -1, 0, 'Town Plaza'],
        [484, 346, 1, 0.5, 'Clubhouse'],
        [-1092, -270, 0.3, 1, 'Lighthouse'],
        [118, 30, -0.4, 1, 'Summit Trail'],
        [756, 263, -1, 0.3, 'Sunrise Beach'],
        [747, 250, 0, 1, 'Archery Range'],
        [719, -640, 0.5, 0.8, 'Coastal Walk'],
        [1094, -146, -0.3, 1, 'Coastal Walk'],
        [54, -724, 0, 1, 'Pelican Cove'],
        [-244, -830, 0, 1, 'North Head'],
        [-796, -710, 0.6, 0.8, 'Lookout Hill'],
        [-976, -350, 0.8, 0.6, 'Lookout Hill'],
        [-1160, -626, 1, 0.3, 'Coastal Walk'],
        [-203, 418, 0, 1, 'Lagoon'],
        [-156, 146, 0.3, 1, 'Meadow Path'],
        [-840, 221, 1, 0.2, 'Lagoon'],
        [96, 63, -0.6, 0.8, 'Lagoon'],
        [735, 520, -1, 0, 'Harbor Beach'],
        [JETSKI_DOCK[0] + 4, JETSKI_DOCK[1] + 12, 0, 1, 'Jetski Rental'],
        [1118, 512, -1, 0.4, 'Breakwater Point'],
        [376, 674, 0.3, -1, 'South Beach'],
        [641, 476, 0, -1, 'South Beach'],
        [553, 273, 1, 0.6, 'Chapel'],
        [716, 408, 0, -1, 'Harbor Garden'],
        [737.5, 412.5, 1, 0, 'Cart Taxi'],
        [735, 36, -1, 0, 'Palm Farm'],
    ] as const) {
        addProp('sign', x, z, facing(dx, dz), { label })
    }
    addProp('sign', 877.6, 367.5, facing(-1, 0), {
        label: 'Seaplane',
        y: onDeck(877.6, 367.5),
    })
    // ---- Rocks ---------------------------------------------------------------------
    {
        // On the cliff coasts and round the rock islets; boulders on the
        // rock of the mountain.
        const rrng = createRng(ISLAND_SEED, 'rocks')
        for (let z = MAP.minZ + 10; z < MAP.maxZ; z += 16) {
            for (let x = MAP.minX + 10; x < MAP.maxX; x += 16) {
                const px = x + rrng.range(-7, 7)
                const pz = z + rrng.range(-7, 7)
                const keep = rrng.next()
                const size = rrng.range(0.7, 1.8)
                const d = sampleField(sd, px, pz)
                const onCoast =
                    d >= -7 && d <= 12 && sampleField(cliff, px, pz) >= 0.6
                const onRock =
                    d < -40 &&
                    sampleField(mount, px, pz) > 20 &&
                    ground.surface(px, pz) === 'rock'
                if ((onCoast && keep < 0.3) || (onRock && keep < 0.22)) {
                    props.push({
                        kind: 'rock',
                        x: px,
                        z: pz,
                        y: height(px, pz),
                        rotation: keep * 20,
                        scale: onRock ? size * 1.4 : size,
                        variant: rrng.next(),
                    })
                }
            }
        }
        // Heads of rock on the reefs, at the water line.
        for (const shoal of SHOALS) {
            if (!shoal.reef) {
                continue
            }
            const line = resample(
                shoal.line.map(([x, z]) => ({ x, z })),
                13
            )
            for (const p of line) {
                const px = p.x + rrng.range(-9, 9)
                const pz = p.z + rrng.range(-9, 9)
                const size = rrng.range(1.1, 2.3)
                const turn = rrng.range(0, 6)
                if (height(px, pz) > -1.1) {
                    props.push({
                        kind: 'rock',
                        x: px,
                        z: pz,
                        y: -0.45,
                        rotation: turn,
                        scale: size,
                        variant: rrng.next(),
                    })
                }
            }
        }
        // Boulders in the bed of the stream.
        for (const bed of [STREAM, STREAM_BED]) {
            const line = resample(
                bed.map(([x, z]) => ({ x, z })),
                11
            )
            for (const p of line) {
                const px = p.x + rrng.range(-2.5, 2.5)
                const pz = p.z + rrng.range(-2.5, 2.5)
                props.push({
                    kind: 'rock',
                    x: px,
                    z: pz,
                    y: height(px, pz),
                    rotation: rrng.range(0, 6),
                    scale: rrng.range(0.6, 1.3),
                    variant: rrng.next(),
                })
            }
        }
    }
    // ---- Ground plants ---------------------------------------------------------------
    {
        const vrng = createRng(ISLAND_SEED, 'plants')
        const duneField = relief.dune
        // Shrubs on the land side of the dunes.
        const dH = duneField.heights
        const sH = sd.heights
        for (let r = 1; r < rows - 1; r += 2) {
            for (let c = 1; c < cols - 1; c += 2) {
                const k = r * cols + c
                const e = -sH[k]
                // The line of shrubs behind the dune sand.
                const edge = 15 + DUNE_SAND * dH[k]
                if (dH[k] <= 0.05 || e < edge + 1 || e > edge + 20) {
                    continue
                }
                const px = MAP.minX + c * CELL + vrng.range(-3, 3)
                const pz = MAP.minZ + r * CELL + vrng.range(-3, 3)
                const keep = vrng.next()
                const size = vrng.range(0.7, 1.4)
                if (keep < 0.26 && ground.surface(px, pz) === 'grass') {
                    props.push({
                        kind: 'shrub',
                        x: px,
                        z: pz,
                        y: height(px, pz),
                        rotation: keep * 18,
                        scale: size,
                        variant: vrng.next(),
                    })
                }
            }
        }
        // Reeds at the edge of the lagoon, the creeks and the spring pool.
        for (const pond of ponds) {
            const s = pond.shape
            for (let z = s.minZ - 4; z <= s.maxZ + 4; z += 5) {
                for (let x = s.minX - 4; x <= s.maxX + 4; x += 5) {
                    const px = x + vrng.range(-2, 2)
                    const pz = z + vrng.range(-2, 2)
                    const keep = vrng.next()
                    const size = vrng.range(0.8, 1.3)
                    const d = s.sd(px, pz)
                    if (d < 0.4 || d > 2.6 || keep > 0.42) {
                        continue
                    }
                    const at = ground.surface(px, pz)
                    if (at === 'grass' || at === 'rough' || at === 'forest') {
                        props.push({
                            kind: 'reeds',
                            x: px,
                            z: pz,
                            y: height(px, pz),
                            rotation: keep * 15,
                            scale: size,
                            variant: vrng.next(),
                        })
                    }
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
        ponds,
        sd,
        cliff,
        mount,
        height,
        gardenTrees,
        chapel,
        streets: streets.map((s) => ({
            line: s.line,
            st: s.st,
            width: s.spec.width,
        })),
    })
    // ---- The walking network and the places of the people -----------------------
    const obstacles: Obstacle[] = []
    for (const p of props) {
        const r = PROP_RADIUS[p.kind]
        if (r !== undefined) {
            obstacles.push({ x: p.x, z: p.z, r: r * p.scale })
        }
    }
    for (const t of trees) {
        obstacles.push({ x: t.x, z: t.z, r: Math.max(0.3, 0.04 * t.height) })
    }
    for (const v of vehicles) {
        if (v.kind === 'bike') {
            obstacles.push({ x: v.position.x, z: v.position.z, r: 0.6 })
        }
    }
    const lines: Vec2[][] = []
    for (const p of paths) {
        if (p.kind !== 'boardwalk') {
            lines.push(p.points)
        }
    }
    for (const d of decks) {
        lines.push(d.points.map((p) => ({ x: p.x, z: p.z })))
    }
    lines.push(...walkLines)
    const spawn = { x: PLAZA[0] - 21, z: PLAZA[1] }
    const net = buildNav({ ground, lines, obstacles, start: spawn })
    const lifeSpots: LifeSpot[] = []
    for (const w of wanted) {
        let heading = w.heading
        heading = heading > PI ? heading - 2 * PI : heading
        heading = heading < -PI ? heading + 2 * PI : heading
        const made = net.spot(w.kind, w.x, w.z, heading)
        if (made) {
            lifeSpots.push(made)
        }
    }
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
    return {
        version: ISLAND_VERSION,
        bounds: { ...MAP },
        terrain,
        surfaces,
        coastlines: coast.polys,
        water,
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
        vehicles,
        archery,
        nav: net.nav,
        lifeSpots,
    }
}

/** How much room a prop takes on the ground, for the walking network:
 *  the radius of a circle, in m, at scale 1. Props that are not in this
 *  list do not block the way. */
const PROP_RADIUS: Partial<Record<PropKind, number>> = {
    fountain: 3.6,
    statue: 1.3,
    stall: 1.5,
    cart: 1.5,
    bikeRack: 1.4,
    table: 1.1,
    busStop: 1.6,
    crate: 0.8,
    planter: 0.7,
    lamp: 0.25,
    flagpole: 0.25,
    sign: 0.25,
    umbrella: 0.25,
    lounger: 0.9,
    bale: 0.7,
    hedge: 1,
    wall: 1,
    fuelPump: 0.5,
    windsock: 0.25,
    ballWasher: 0.3,
    bench: 0.8,
}

// --- Trees ---------------------------------------------------------------------------

interface TreeContext {
    raster: Raster
    geoms: HoleGeom[]
    buildings: Building[]
    decks: Deck[]
    props: Prop[]
    ponds: Pond[]
    sd: Heightfield
    cliff: Heightfield
    mount: Heightfield
    height: (x: number, z: number) => number
    /** A small tree in bloom goes into each of these gardens. */
    gardenTrees: Vec2[]
    chapel: Building
    streets: { line: Vec2[]; st: Float64Array; width: number }[]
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

// The look of a tree (Tree.variant), as the renderer reads it.
const COCONUT = 0.25
const ROYAL_PALM = 0.65
const FAN_PALM = 0.9
const MANGO = 0.2
const SPREADING = 0.58
const PINK_BLOOM = 0.78
const FLAME_TREE = 0.93

/** New scenery trees stay this far from the centre line of a hole, so
 *  the sight lines of the holes do not change. */
const SCENERY_GAP = 70

/** A number from 0 to 1 that depends only on the place. */
function placeNoise(x: number, z: number): number {
    const v = x * 0.754877666 + z * 0.569840291
    return v - Math.floor(v)
}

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
    /** Block a small circle. */
    const dot = (x: number, z: number, r: number): void => {
        const c0 = Math.max(0, Math.floor((x - r - raster.originX) / cs))
        const c1 = Math.min(
            raster.cols - 1,
            Math.floor((x + r - raster.originX) / cs)
        )
        const r0 = Math.max(0, Math.floor((z - r - raster.originZ) / cs))
        const r1 = Math.min(
            raster.rows - 1,
            Math.floor((z + r - raster.originZ) / cs)
        )
        for (let rr = r0; rr <= r1; rr++) {
            const dz = raster.originZ + (rr + 0.5) * cs - z
            for (let cc = c0; cc <= c1; cc++) {
                const dx = raster.originX + (cc + 0.5) * cs - x
                if (dx * dx + dz * dz <= r * r) {
                    clear[rr * raster.cols + cc] = 1
                }
            }
        }
    }
    for (const b of ctx.buildings) {
        dot(b.x, b.z, Math.max(b.width, b.depth) * 0.72 + 3)
    }
    for (const d of ctx.decks) {
        block(d.points, d.width / 2 + 4)
    }
    for (const p of ctx.props) {
        if (p.kind !== 'shrub' && p.kind !== 'reeds' && p.kind !== 'flowers') {
            dot(p.x, p.z, p.kind === 'hedge' || p.kind === 'wall' ? 1.6 : 3)
        }
    }
    dot(PLAZA[0], PLAZA[1], PLAZA_RADIUS + 2)
    // The archery range, from behind the line to the bank.
    block(
        [
            { x: ARCHERY.x + 14, z: ARCHERY.z },
            { x: ARCHERY.x - 96, z: ARCHERY.z },
        ],
        17
    )
    // Scenery trees stay away from the holes.
    const holeBoxesNear = geoms.map((geom) => {
        const b = holeBox(geom)
        return { line: geom.line, ...b }
    })
    const nearHole = (x: number, z: number): boolean => {
        for (const b of holeBoxesNear) {
            if (
                x > b.minX - 20 &&
                x < b.maxX + 20 &&
                z > b.minZ - 20 &&
                z < b.maxZ + 20 &&
                lineDistance2(b.line, x, z) < SCENERY_GAP * SCENERY_GAP
            ) {
                return true
            }
        }
        return false
    }

    /** A street tree can stand near a house: the trunk needs only a
     *  little room from walls and street furniture. */
    const streetFree = (x: number, z: number): boolean => {
        for (const b of ctx.buildings) {
            const dx = x - b.x
            const dz = z - b.z
            const c = cos(b.rotation)
            const s = sin(b.rotation)
            const u = dx * c - dz * s
            const v = dx * s + dz * c
            if (
                u > -b.width / 2 - 2.5 &&
                u < b.width / 2 + 2.5 &&
                v > -b.depth / 2 - 2.5 &&
                v < b.depth / 2 + 2.5
            ) {
                return false
            }
        }
        for (const p of ctx.props) {
            if (dist(x, z, p.x, p.z) < 1.8) {
                return false
            }
        }
        return true
    }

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
        radius: number,
        variant: number,
        scenery = false,
        /** Plant at the edge of paved ground too. */
        street = false
    ): void => {
        const c = Math.floor((x - raster.originX) / cs)
        const r = Math.floor((z - raster.originZ) / cs)
        if (c < 2 || r < 2 || c >= raster.cols - 2 || r >= raster.rows - 2) {
            return
        }
        const i = r * raster.cols + c
        const at = data[i]
        if (
            (street ? !streetFree(x, z) : clear[i] === 1) ||
            (at !== S.grass && at !== S.rough && at !== S.forest) ||
            (scenery && nearHole(x, z))
        ) {
            return
        }
        const reach = (radius < 6 ? radius : 6) + 1.2
        for (const [ux, uz] of RING) {
            const v = codeAt(x + ux * reach, z + uz * reach)
            if (
                v !== S.grass &&
                v !== S.rough &&
                v !== S.forest &&
                v !== S.path &&
                v !== S.rock &&
                !(street && v === S.paved)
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
        trees.push({
            x,
            z,
            y: ctx.height(x, z),
            height: h,
            radius,
            kind,
            variant,
        })
        occupied[or * oCols + oc] = trees.length
    }
    const palm = (rng: Rng, x: number, z: number): void =>
        plant(x, z, 'palm', rng.range(8, 13), rng.range(2.4, 3.4), COCONUT)
    const broadleaf = (
        rng: Rng,
        x: number,
        z: number,
        big: boolean,
        variant: number
    ): void =>
        big
            ? plant(
                  x,
                  z,
                  'broadleaf',
                  rng.range(10, 17),
                  rng.range(3.6, 5.6),
                  variant
              )
            : plant(
                  x,
                  z,
                  'broadleaf',
                  rng.range(8, 13),
                  rng.range(3.2, 4.8),
                  variant
              )
    /** A small tree in bloom, for gardens and streets. */
    const bloom = (rng: Rng, x: number, z: number): void => {
        const h = rng.range(5, 7.5)
        plant(
            x,
            z,
            'broadleaf',
            h,
            h * rng.range(0.46, 0.56),
            rng.chance(0.5) ? PINK_BLOOM : FLAME_TREE,
            false,
            true
        )
    }

    // The town: the big tree of Harbor Garden, royal palms round the plaza
    // and at the hotel, trees in bloom in the gardens, at the chapel and
    // along the streets.
    const trng = createRng(ISLAND_SEED, 'town-palms')
    plant(PARK[0], PARK[1], 'broadleaf', 14, 9, SPREADING)
    for (let k = 0; k < 8; k++) {
        const a = (k * PI) / 4 + 0.2
        plant(
            PLAZA[0] + cos(a) * 27.5,
            PLAZA[1] + sin(a) * 27.5,
            'palm',
            trng.range(14, 18),
            trng.range(2.6, 3.2),
            ROYAL_PALM,
            false,
            true
        )
    }
    for (const z of [322, 354]) {
        plant(681, z, 'palm', trng.range(15, 18), 3, ROYAL_PALM, false, true)
    }
    // Royal palms along the quay.
    for (const z of [338, 366, 434, 462]) {
        plant(733, z, 'palm', trng.range(14, 17), 2.8, ROYAL_PALM, false, true)
    }
    for (const p of ctx.gardenTrees) {
        bloom(trng, p.x, p.z)
    }
    {
        const c = cos(ctx.chapel.rotation)
        const s = sin(ctx.chapel.rotation)
        for (const [u, v] of [
            [-8, 8],
            [8, -8],
            [-8, -9],
        ]) {
            bloom(
                trng,
                ctx.chapel.x + u * c + v * s,
                ctx.chapel.z - u * s + v * c
            )
        }
    }
    for (const street of ctx.streets) {
        const length = street.st[street.st.length - 1]
        let side = -1
        for (let at = 22; at < length - 6; at += 24) {
            const p = pointAt(street.line, street.st, at)
            const off = (street.width / 2 + 2.4) * side
            bloom(trng, p.x - p.dz * off, p.z + p.dx * off)
            side = -side
        }
    }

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
    // The forest on the mountain and the hills: dark, dense trees, with
    // wide crowns on the lower slopes.
    const frng = createRng(ISLAND_SEED, 'forest')
    for (let z = MAP.minZ + 8; z < MAP.maxZ; z += 15) {
        for (let x = MAP.minX + 8; x < MAP.maxX; x += 15) {
            const px = x + frng.range(-6.5, 6.5)
            const pz = z + frng.range(-6.5, 6.5)
            const u = frng.next()
            const m = sampleField(mount, px, pz)
            if (m > 13 && u < 0.9) {
                broadleaf(
                    frng,
                    px,
                    pz,
                    true,
                    m < 45 && placeNoise(px, pz) < 0.3 ? SPREADING : MANGO
                )
            }
        }
    }
    // Groves on the low land, with a tree in bloom here and there.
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
                    const v = placeNoise(px, pz)
                    broadleaf(
                        grng,
                        px,
                        pz,
                        false,
                        v < 0.66
                            ? MANGO
                            : v < 0.86
                              ? SPREADING
                              : v < 0.93
                                ? PINK_BLOOM
                                : FLAME_TREE
                    )
                }
            }
        }
    }

    // ---- Scenery away from the holes ----------------------------------------
    const srng = createRng(ISLAND_SEED, 'scenery-trees')
    // The palm plantation: rows of coconut palms.
    for (let z = PLANTATION.minZ; z <= PLANTATION.maxZ; z += PLANTATION.step) {
        for (
            let x = PLANTATION.minX;
            x <= PLANTATION.maxX;
            x += PLANTATION.step
        ) {
            const px = x + srng.range(-0.8, 0.8)
            const pz = z + srng.range(-0.8, 0.8)
            const h = srng.range(9, 12)
            plant(px, pz, 'palm', h, 2.8, COCONUT, true)
        }
    }
    // Low trees with wide crowns at the banks of the lagoon and the lower
    // creek, like mangroves.
    for (const pond of ctx.ponds) {
        const s = pond.shape
        for (let z = s.minZ - 16; z <= s.maxZ + 16; z += 9) {
            for (let x = s.minX - 16; x <= s.maxX + 16; x += 9) {
                const px = x + srng.range(-3.5, 3.5)
                const pz = z + srng.range(-3.5, 3.5)
                const u = srng.next()
                const h = srng.range(5, 7.5)
                const d = s.sd(px, pz)
                if (d > 3 && d < 15 && u < 0.5) {
                    plant(px, pz, 'broadleaf', h, h * 0.62, SPREADING, true)
                }
            }
        }
    }
    // Wind-shaped needle trees on the tops of the cliffs, and short fan
    // palms behind the dunes.
    for (let z = MAP.minZ + 8; z < MAP.maxZ; z += 21) {
        for (let x = MAP.minX + 8; x < MAP.maxX; x += 21) {
            const px = x + srng.range(-9, 9)
            const pz = z + srng.range(-9, 9)
            const u = srng.next()
            const size = srng.next()
            const e = -sampleField(sd, px, pz)
            if (e < 16 || e > 78) {
                continue
            }
            const cl = sampleField(cliff, px, pz)
            if (cl > 0.6) {
                if (u < 0.42 && sampleField(mount, px, pz) < 13) {
                    plant(
                        px,
                        pz,
                        'pine',
                        9 + 6 * size,
                        2.2 + size,
                        placeNoise(px, pz),
                        true
                    )
                }
            } else if (cl < 0.3 && e > 30 && u < 0.3) {
                plant(px, pz, 'palm', 4 + 4 * size, 1.8 + size, FAN_PALM, true)
            }
        }
    }
    return trees
}
