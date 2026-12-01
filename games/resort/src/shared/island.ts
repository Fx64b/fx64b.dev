/*
 * The island: the shared data contract between the island generator
 * (src/island), the renderer (src/render), the walking mode and the game
 * (src/game, src/ui, src/input).
 *
 * Conventions (the same as shared/hole.ts):
 * - SI units: metres, seconds, radians. y is up, the ground is x/z.
 * - One world frame for the whole island. The island centre is near the
 *   origin. Sea level is y = 0 (SEA_LEVEL).
 * - The island is fixed: it is built from a fixed seed and a version, and
 *   must be identical on every device. Hole data inside it uses the same
 *   world frame, so a hole is NOT at the origin and does NOT always run
 *   toward +z.
 * - Plain data only. Queries (height, walking) live in src/island.
 */
import type { Heightfield, HoleData, Tree, Vec2, Vec3, WaterBody } from './hole'

export const SEA_LEVEL = 0

/** Ground types of the island map, for rendering and walking. The golf
 *  surfaces have the same meaning as in SurfaceId. */
export type IslandSurfaceId =
    | 'grass' // plain resort lawn and meadow
    | 'tee'
    | 'fairway'
    | 'firstCut'
    | 'rough'
    | 'bunker'
    | 'green'
    | 'beach' // sand at the shore
    | 'rock' // cliffs and rocky shore
    | 'path' // sand paths
    | 'paved' // town streets, plaza, harbor quay
    | 'forest' // forest floor under dense trees
    | 'water' // ponds, lagoon and creeks above sea level
    | 'sea' // the sea, below SEA_LEVEL

// Index order for IslandSurfaceGrid.data. Do not reorder.
export const ISLAND_SURFACE_IDS: readonly IslandSurfaceId[] = [
    'grass',
    'tee',
    'fairway',
    'firstCut',
    'rough',
    'bunker',
    'green',
    'beach',
    'rock',
    'path',
    'paved',
    'forest',
    'water',
    'sea',
]

/** Like SurfaceGrid, with indices into ISLAND_SURFACE_IDS. */
export interface IslandSurfaceGrid {
    originX: number
    originZ: number
    cellSize: number
    cols: number
    rows: number
    data: Uint8Array
}

export type BuildingKind =
    | 'clubhouse'
    | 'lighthouse'
    | 'house'
    | 'shop'
    | 'cafe'
    | 'hotel'
    | 'hut' // beach hut, kiosk
    | 'boathouse'
    | 'pavilion' // open roof on posts (market, starter hut)
    | 'chapel' // small church: a nave, with a bell tower at the front
    | 'townhall' // town hall, two floors, with a clock gable at the front
    | 'school' // long low school house with a porch at the front

export type RoofKind = 'gable' | 'hip' | 'flat' | 'dome' | 'cone'

/** A simple building: a box footprint with a roof. Renderers may add
 *  windows, doors, awnings and so on from `variant`. */
export interface Building {
    kind: BuildingKind
    /** Footprint centre and the ground height at its base. */
    x: number
    z: number
    y: number
    /** Rotation about y, in rad. The front (door) faces local +z. */
    rotation: number
    /** Footprint size along local x and z, and wall height, in m. */
    width: number
    depth: number
    height: number
    roof: RoofKind
    /** Free number for colour and detail choices, 0..1. */
    variant: number
}

export type PropKind =
    | 'bench'
    | 'lamp'
    | 'fountain'
    | 'stall' // market stall
    | 'umbrella' // beach or cafe umbrella
    | 'lounger'
    | 'boat' // moored boat; y is the water level
    | 'buoy'
    | 'flagpole'
    | 'sign' // direction or hole sign
    | 'ballWasher'
    | 'cart' // golf cart
    | 'planter'
    | 'rock' // a large rock
    | 'statue'
    // Sizes below are for scale 1: length along local x, depth along
    // local z, height. The front, where there is one, faces local +z.
    | 'bikeRack' // steel rack for 6 bikes: 4 x 0.8 x 0.9 m
    | 'table' // round cafe table with two chairs: 2 x 2 x 0.75 m
    | 'crate' // stack of wooden crates or fish boxes: 1.2 x 1.2 x 1.2 m
    | 'bale' // straw bale: 1.2 x 0.5 x 0.9 m
    | 'hedge' // piece of a cut hedge: 2 x 0.8 x 1.2 m
    | 'wall' // piece of a low stone wall: 2 x 0.4 x 0.9 m
    | 'shrub' // green bush or beach shrub: 1.5 m across, 1.2 m high
    | 'flowers' // flower bed or bush in bloom: 1.2 m across, 0.6 m high
    | 'reeds' // clump of reeds at fresh water: 1.2 m across, 1.6 m high
    | 'fuelPump' // fuel pump on the fuel dock: 0.6 x 0.4 x 1.5 m
    | 'busStop' // shelter with a bench (cart taxi stop): 3 x 1.5 x 2.4 m
    | 'windsock' // mast of 6 m with a windsock (seaplane dock)

export interface Prop {
    kind: PropKind
    x: number
    z: number
    /** Base height (ground, deck or water level). */
    y: number
    rotation: number
    /** 1 = normal size. */
    scale: number
    /** Free number for colour and detail choices, 0..1. */
    variant: number
    /** Short text for signs, e.g. 'Hole 4' or 'Harbor'. */
    label?: string
}

export type PathKind = 'sand' | 'stone' | 'boardwalk'

/** A path on the ground (drawn into the surface grid as 'path' or
 *  'paved'; a boardwalk is also a raised deck, see Deck). */
export interface Path {
    kind: PathKind
    points: Vec2[]
    width: number
}

export type DeckKind = 'pier' | 'bridge' | 'boardwalk' | 'terrace'

/** A raised walkable deck. The deck top follows `points` (y included),
 *  with this width; posts go down to the ground or the sea floor. */
export interface Deck {
    kind: DeckKind
    points: Vec3[]
    width: number
    /** Railings on both sides. */
    rails: boolean
}

/** A named place for signs, the map and the walking menu. */
export interface Landmark {
    id: string
    name: string
    position: Vec3
}

/** The area on a tee box that starts a hole when the player walks in. */
export interface TeeBox {
    center: Vec3
    /** Direction of play from the tee, atan2(dz, dx). */
    heading: number
    /** Half size across and along the line of play, in m. */
    halfWidth: number
    halfDepth: number
}

export interface IslandHole {
    /** 1..9 */
    number: number
    /** Short name, e.g. 'Lighthouse Point'. */
    name: string
    /** The hole for the physics and the round, in world coordinates, with
     *  the default pin and calm default conditions. */
    hole: HoleData
    teeBox: TeeBox
    /** Pin positions for the daily challenge; pins[0] is hole.pin. Each
     *  lies on the green on a slope of at most 2.6%. */
    pins: Vec3[]
    /** A safe plan for the hole: the landing point of each full shot in
     *  order; the last point is the green centre. For the caddie (club
     *  and aim suggestion) on holes where the centre line crosses the
     *  sea. */
    targets?: Vec2[]
}

/** Where the walk starts, and where the player returns after a round. */
export interface SpawnPoint {
    position: Vec3
    /** View direction, atan2(dz, dx). */
    heading: number
}

// --- Vehicles, activities and life ------------------------------------------

export type VehicleKind = 'cart' | 'bike' | 'jetski' | 'plane'

/** Where a vehicle stands at the start: a cart park, a bike rack, a jetski
 *  dock, the seaplane mooring. A jetski or the seaplane floats: its y is
 *  SEA_LEVEL. Each cart also has a 'cart' prop at the same place. The
 *  bikes stand in 'bikeRack' props. The seaplane points along its take-off
 *  run: out of the harbor bay to the east, into the usual trade wind, with
 *  450 m of free water ahead. */
export interface VehicleSpot {
    kind: VehicleKind
    position: Vec3
    /** Direction the front of the vehicle points, atan2(dz, dx). */
    heading: number
}

/** One archery target: a round face that stands upright and faces the
 *  shooting line. */
export interface ArcheryTarget {
    /** Centre of the target face. */
    position: Vec3
    /** Radius of the face, in m. */
    radius: number
    /** Horizontal distance from the shooting line, in m. */
    distance: number
}

/** The archery range: a shooting line and targets in a safe direction. */
export interface ArcheryRange {
    /** Centre of the shooting line (the archer stands here, y is ground). */
    shootingLine: Vec3
    /** Direction from the line toward the targets, atan2(dz, dx). */
    heading: number
    /** Width of the shooting line, in m. */
    width: number
    targets: ArcheryTarget[]
}

/** The walking network for the people of the island: nodes on paths,
 *  streets, the plaza, the quay, piers, beaches and cart paths, with edges
 *  that a person can walk along in a straight line (walkHeight is not null
 *  along the whole edge, and no building is in the way). */
export interface NavGraph {
    nodes: Vec3[]
    /** Pairs of node indices. Undirected. */
    edges: [number, number][]
}

export type LifeSpotKind =
    | 'bench' // sit
    | 'cafe' // sit at a cafe table
    | 'beach' // lie or stand on the beach
    | 'swim' // stand in shallow water
    | 'fishing' // fish from the pier or quay
    | 'market' // browse a stall
    | 'shop' // stand at a shop front
    | 'viewpoint' // look at the view
    | 'chat' // a place where people stand and talk

/** A place where a person stops and spends time. */
export interface LifeSpot {
    kind: LifeSpotKind
    position: Vec3
    /** Direction the person faces there, atan2(dz, dx). */
    heading: number
    /** The nearest NavGraph node, to walk there. */
    node: number
}

export interface IslandData {
    /** Island generator version. */
    version: number
    /** Map area, sea included. Walking stops at its edge. */
    bounds: { minX: number; minZ: number; maxX: number; maxZ: number }
    /** Coarse terrain of the whole map (about 4 m cells). Below SEA_LEVEL
     *  is the sea floor. It agrees with each hole's own terrain inside the
     *  hole (within a few cm), so the hole fits into the island. */
    terrain: Heightfield
    /** Ground types of the whole map (about 2 m cells). */
    surfaces: IslandSurfaceGrid
    /** Closed outlines of the land at SEA_LEVEL: the main island first,
     *  then the islets. For the shore, foam, minimap and map. */
    coastlines: Vec2[][]
    /** Ponds, lagoon and creeks above sea level (not the sea). */
    water: WaterBody[]
    /** Every tree on the island, golf holes included. A HoleData holds its
     *  own copy of the trees that matter for its physics; render this
     *  list, not the per-hole lists. */
    trees: Tree[]
    buildings: Building[]
    props: Prop[]
    paths: Path[]
    decks: Deck[]
    landmarks: Landmark[]
    holes: IslandHole[]
    spawn: SpawnPoint
    /** Start places of the vehicles (carts, bikes, jetskis, seaplane). */
    vehicles: VehicleSpot[]
    /** The archery range, or null before it is placed. */
    archery: ArcheryRange | null
    /** Walking network for the people of the island. */
    nav: NavGraph
    /** Places where people stop: benches, cafes, beaches, the pier. */
    lifeSpots: LifeSpot[]
}
