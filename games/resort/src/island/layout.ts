// The layout of the island, made by hand: the coast, the hills, the water,
// the nine holes, the town and the walkways. The generator (build.ts) turns
// these numbers into the island data.
//
// Map frame: x goes east, z goes south, y is up. Sea level is y = 0.
// All positions are in m.

export type P2 = readonly [number, number]

/** Map area, sea included. */
export const MAP = { minX: -1700, minZ: -1300, maxX: 1700, maxZ: 1300 }

/** Fixed seed of the island. A change gives another island. */
export const ISLAND_SEED = 'resort-island-1'

/** Control points of the coast of the main island, clockwise on the map
 *  (north coast first, from the north-west point to the east). */
export const MAIN_COAST: readonly P2[] = [
    // The lighthouse point and the north coast (cliffs).
    [-1215, -655],
    [-1125, -722],
    [-960, -705],
    [-800, -760],
    // A headland and a small bay.
    [-700, -806],
    [-610, -788],
    [-480, -838],
    [-350, -850],
    // North Head.
    [-240, -882],
    [-130, -858],
    // Pelican Cove: a pocket beach between two headlands.
    [-62, -812],
    [8, -772],
    [92, -774],
    [152, -818],
    [232, -852],
    [400, -800],
    [520, -788],
    [620, -730],
    [722, -702],
    [800, -630],
    [950, -500],
    [1042, -424],
    [1070, -340],
    [1132, -160],
    [1150, 10],
    // The north arm of the harbor bay.
    [1122, 140],
    [1068, 212],
    [980, 236],
    [880, 256],
    [800, 284],
    // The quay.
    [764, 326],
    [754, 400],
    [764, 474],
    // The south arm of the harbor bay.
    [806, 522],
    [900, 546],
    [1010, 542],
    [1088, 504],
    [1124, 436],
    [1168, 452],
    [1172, 556],
    [1104, 650],
    [980, 722],
    [850, 756],
    [700, 766],
    [520, 742],
    [350, 700],
    [200, 652],
    [60, 604],
    // The south-west bight with the sea holes.
    [-30, 578],
    [-76, 540],
    [-94, 488],
    [-150, 448],
    [-230, 424],
    [-320, 410],
    [-400, 400],
    [-490, 424],
    [-545, 468],
    [-592, 492],
    [-644, 486],
    [-692, 440],
    [-765, 395],
    [-860, 378],
    [-950, 346],
    [-1030, 270],
    [-1095, 180],
    // The west coast (cliffs).
    [-1140, 50],
    [-1165, -100],
    [-1175, -250],
    [-1160, -400],
    [-1188, -525],
]

export interface IsletSpec {
    id: string
    x: number
    z: number
    /** Half axes and rotation of the outline, in m and rad. */
    a: number
    b: number
    rot: number
    /** Edge roughness, 0 to about 0.15. */
    wobble: number
}

export const ISLETS: readonly IsletSpec[] = [
    // The fairway island and the green island of hole 2.
    {
        id: 'long-cay',
        x: -261,
        z: 560,
        a: 104,
        b: 57,
        rot: -0.243,
        wobble: 0.05,
    },
    { id: 'turtle-cay', x: -472, z: 552, a: 52, b: 46, rot: 0.4, wobble: 0.06 },
    // The green rock of hole 3 and the tee rock of hole 4.
    { id: 'the-rock', x: -716, z: 565, a: 37, b: 33, rot: 0.2, wobble: 0.07 },
    { id: 'castaway', x: -800, z: 500, a: 27, b: 23, rot: 1.0, wobble: 0.07 },
    // Scenery.
    {
        id: 'gull-rock',
        x: -1300,
        z: -735,
        a: 30,
        b: 20,
        rot: 0.6,
        wobble: 0.12,
    },
    { id: 'far-cay', x: 1345, z: -230, a: 72, b: 44, rot: 1.2, wobble: 0.1 },
    { id: 'sand-bar', x: 430, z: 925, a: 66, b: 30, rot: -0.15, wobble: 0.1 },
]

/** Where the coast is a cliff. Inside `radius` of the line the cliff is
 *  full; it fades out over `fade`. `top` is the height of the cliff top
 *  and `ramp` the width of the cliff face. */
export interface CliffZone {
    line: readonly P2[]
    radius: number
    fade: number
    top: number
    ramp: number
    /** More depth of the sea at the foot of the cliff, in m. */
    deep: number
}

export const CLIFF_ZONES: readonly CliffZone[] = [
    {
        // West and north coast.
        line: [
            [-1150, 40],
            [-1165, -100],
            [-1175, -250],
            [-1160, -400],
            [-1188, -525],
            [-1215, -655],
            [-1125, -722],
            [-960, -705],
            [-800, -760],
            [-700, -806],
            [-610, -788],
            [-480, -838],
            [-350, -850],
            [-240, -882],
        ],
        radius: 110,
        fade: 110,
        top: 17,
        ramp: 16,
        deep: 4,
    },
    {
        // The north coast east of Pelican Cove.
        line: [
            [330, -824],
            [400, -800],
            [520, -788],
            [620, -730],
            [722, -702],
            [790, -640],
        ],
        radius: 110,
        fade: 110,
        top: 17,
        ramp: 16,
        deep: 4,
    },
    // The two headlands of Pelican Cove.
    {
        line: [
            [-150, -866],
            [-78, -826],
        ],
        radius: 34,
        fade: 44,
        top: 13,
        ramp: 14,
        deep: 3,
    },
    {
        line: [
            [164, -828],
            [240, -854],
        ],
        radius: 34,
        fade: 44,
        top: 13,
        ramp: 14,
        deep: 3,
    },
    // Breakwater Point, the rocky end of the south arm of the harbor bay.
    {
        line: [
            [1158, 478],
            [1160, 540],
        ],
        radius: 26,
        fade: 34,
        top: 5,
        ramp: 10,
        deep: 1,
    },
    // The green rock of hole 3 and the tee rock of hole 4.
    { line: [[-716, 565]], radius: 50, fade: 20, top: 3.4, ramp: 9, deep: 0.8 },
    { line: [[-800, 500]], radius: 40, fade: 20, top: 2.6, ramp: 8, deep: 0.8 },
    // The bluff of the tee of hole 3.
    {
        line: [[-618, 448]],
        radius: 34,
        fade: 46,
        top: 6.5,
        ramp: 22,
        deep: 0.8,
    },
    { line: [[-1300, -735]], radius: 45, fade: 20, top: 7, ramp: 9, deep: 1.5 },
]

/** The mountain: a ridge line with heights, and the width of its foot. */
export const RIDGE: readonly (readonly [number, number, number])[] = [
    [-350, -425, 82],
    [-80, -452, 112],
    [255, -392, 168],
    [470, -335, 70],
]
export const RIDGE_RADIUS = 290
export const SUMMIT: P2 = [255, -392]

/** The trail from the tee of hole 9 to the summit. The crags of the
 *  mountain keep away from it. */
export const SUMMIT_TRAIL: readonly P2[] = [
    [112, 36],
    [150, -80],
    [120, -190],
    [190, -260],
    [170, -330],
    [255, -388],
]

/** Round hills: centre, radius and height. */
export const HILLS: readonly (readonly [number, number, number, number])[] = [
    // The lookout hill above the west cliffs (tee of hole 6).
    [-965, -430, 235, 42],
    // A low rise behind the clubhouse.
    [520, 150, 190, 7],
]

/** More hills, with a foot that is an ellipse: the second top of the
 *  lookout hill and low knolls on the plains. `wooded` hills carry forest. */
export interface KnollSpec {
    x: number
    z: number
    a: number
    b: number
    rot: number
    h: number
    wooded: boolean
}

export const KNOLLS: readonly KnollSpec[] = [
    // The lookout hill: a second top to the north-east.
    { x: -880, z: -540, a: 175, b: 115, rot: 0.45, h: 14, wooded: true },
    // The west plain.
    { x: -600, z: 110, a: 150, b: 95, rot: 0.5, h: 8, wooded: false },
    { x: -420, z: 250, a: 110, b: 75, rot: -0.4, h: 6, wooded: false },
    // The north-east plain.
    { x: 880, z: -120, a: 180, b: 110, rot: 0.9, h: 6, wooded: false },
    { x: 930, z: -380, a: 120, b: 80, rot: 0.3, h: 7, wooded: false },
    // The bank behind the targets of the archery range.
    { x: 606, z: -112, a: 12, b: 32, rot: 0, h: 3.8, wooded: false },
    // South of hole 1, and the south arm of the harbor bay.
    { x: 200, z: 572, a: 120, b: 60, rot: 0.25, h: 5, wooded: false },
    { x: 1000, z: 630, a: 110, b: 55, rot: -0.5, h: 6, wooded: false },
]

/** The stream valley on the south face of the mountain: from the spring
 *  down to the spring pool. Below the pool the stream bed goes on to the
 *  head of the upper creek. */
export const STREAM: readonly P2[] = [
    [-196, -415],
    [-206, -360],
    [-190, -300],
    [-197, -255],
    [-178, -218],
]
export const STREAM_DEPTH = 6
export const STREAM_BED: readonly P2[] = [
    [-178, -210],
    [-172, -180],
    [-176, -150],
]
export const SPRING_POOL: P2 = [-178, -218]
/** Height of the water of the spring pool. */
export const SPRING_LEVEL = 17

/** Shallow ground in the sea: a sand bar or a reef along a line. */
export interface ShoalSpec {
    id: string
    line: readonly P2[]
    half: number
    /** Height of the top (below sea level). */
    top: number
    /** A reef: broken, with rocks. */
    reef: boolean
}

export const SHOALS: readonly ShoalSpec[] = [
    {
        // A walker can wade from South Beach to the sand bar islet.
        id: 'sand-bar-ford',
        line: [
            [425, 738],
            [432, 898],
        ],
        half: 18,
        top: -0.3,
        reef: false,
    },
    {
        id: 'sunrise-reef',
        line: [
            [1238, -330],
            [1264, -200],
            [1252, -60],
            [1226, 40],
        ],
        half: 22,
        top: -0.55,
        reef: true,
    },
    {
        id: 'south-reef',
        line: [
            [720, 862],
            [860, 852],
            [980, 812],
        ],
        half: 20,
        top: -0.6,
        reef: true,
    },
]

/** Flat ground for buildings: centre, radius, blend width and level
 *  (null = the natural height at the centre). */
export interface FlatSpec {
    x: number
    z: number
    r: number
    blend: number
    level: number | null
}

export const TOWN_LEVEL = 2.2
export const CHAPEL: P2 = [532, 254]
export const PLAZA: P2 = [640, 400]
export const PLAZA_RADIUS = 24

export const FLATS: readonly FlatSpec[] = [
    { x: 640, z: 400, r: 125, blend: 60, level: TOWN_LEVEL },
    { x: 742, z: 400, r: 100, blend: 30, level: TOWN_LEVEL },
    // Clubhouse.
    { x: 458, z: 322, r: 36, blend: 30, level: null },
    // Lighthouse.
    { x: -1180, z: -628, r: 15, blend: 14, level: null },
    // The chapel on the rise above the town.
    { x: CHAPEL[0], z: CHAPEL[1], r: 15, blend: 16, level: null },
]

/** The harbor basin: the sea floor in front of the quay is dredged, so
 *  that boats can lie at the quay wall and at the pier. */
export const HARBOR_BASIN = { x: 806, z: 400, r: 95, depth: 2.6 }

/** Ponds and creeks: a blob or a line with a half width. */
export interface PondSpec {
    id: string
    /** A blob: centre, half axes, rotation. */
    blob?: { x: number; z: number; a: number; b: number; rot: number }
    /** A creek: centre line and half width. */
    line?: readonly P2[]
    half?: number
    /** Height of the water surface. */
    level: number
    depth: number
    /** Slope of the bank above the water. */
    bank: number
}

/** Water level of the lagoon. The lower creek goes down to the sea in
 *  steps (one water body per step, with a small weir between them). */
export const LAGOON_LEVEL = 2.2

export const PONDS: readonly PondSpec[] = [
    {
        id: 'lagoon',
        blob: { x: -95, z: 32, a: 100, b: 74, rot: 0.25 },
        level: LAGOON_LEVEL,
        depth: 1.5,
        bank: 0.2,
    },
    {
        // From the mountain foot into the lagoon; it crosses hole 8.
        id: 'upper-creek',
        line: [
            [-176, -146],
            [-160, -100],
            [-140, -55],
            [-118, -20],
        ],
        half: 4.5,
        level: LAGOON_LEVEL,
        depth: 0.8,
        bank: 0.28,
    },
    // From the lagoon to the bight, in four steps.
    {
        id: 'lower-creek-1',
        line: [
            [-165, 88],
            [-196, 160],
        ],
        half: 5,
        level: LAGOON_LEVEL,
        depth: 0.8,
        bank: 0.28,
    },
    {
        id: 'lower-creek-2',
        line: [
            [-196, 160],
            [-222, 250],
        ],
        half: 5,
        level: 1.6,
        depth: 0.8,
        bank: 0.28,
    },
    {
        id: 'lower-creek-3',
        line: [
            [-222, 250],
            [-244, 330],
        ],
        half: 5,
        level: 1.0,
        depth: 0.8,
        bank: 0.28,
    },
    {
        id: 'lower-creek-4',
        line: [
            [-244, 330],
            [-260, 388],
            [-267, 410],
        ],
        half: 5,
        level: 0.4,
        depth: 0.7,
        bank: 0.28,
    },
    {
        // The pool at the foot of the stream valley. A walker can wade it.
        id: 'spring-pool',
        blob: { x: SPRING_POOL[0], z: SPRING_POOL[1], a: 8, b: 6, rot: 0.3 },
        level: SPRING_LEVEL,
        depth: 0.5,
        bank: 0.3,
    },
]

export type BunkerSpec =
    | {
          /** Beside the green: angle from the direction of play (0 = behind
           *  the green, pi = in front), gap to the green edge, half axes. */
          at: 'green'
          angle: number
          gap: number
          a: number
          b: number
      }
    | {
          /** Beside the fairway: station, offset to the right, half axes. */
          at: 'line'
          s: number
          off: number
          a: number
          b: number
      }

export interface HoleSpec {
    number: number
    name: string
    par: 3 | 4 | 5
    difficulty: number
    /** Centre line control points: the tee first, the green centre last. */
    line: readonly P2[]
    /** Fairway parts by station in m. A negative `to` counts from the end. */
    fairways: readonly { from: number; to: number; half: number }[]
    /** More fairway, as a line with a half width (a bail-out area). */
    extra?: readonly { line: readonly P2[]; half: number }[]
    /** Grade the ground along the centre line (not for sea holes). */
    grade: boolean
    green: { a: number; b: number; rot: number; level?: number }
    /** Direction and size of the main slope of the green. */
    tilt: readonly [number, number]
    teeLevel?: number
    bunkers: readonly BunkerSpec[]
    /** Landing points of a safe plan, the green centre not included.
     *  Default: points on the centre line at driver and wood distance. */
    targets?: readonly P2[]
    /** Side of the walking path along the hole: 1 right, -1 left, 0 none. */
    pathSide: 1 | -1 | 0
    /** Density of the palms along the hole, 0..1. */
    palms: number
    /** Half width of the corridor that stays free of trees. */
    clear: number
}

export const HOLES: readonly HoleSpec[] = [
    {
        number: 1,
        name: 'First Tide',
        par: 4,
        difficulty: 0.25,
        line: [
            [372, 368],
            [218, 408],
            [56, 428],
        ],
        fairways: [{ from: 62, to: -30, half: 20 }],
        grade: true,
        green: { a: 15, b: 12.5, rot: 0.2 },
        tilt: [0.008, -0.006],
        bunkers: [
            { at: 'green', angle: 2.3, gap: 5, a: 8, b: 5 },
            { at: 'green', angle: -1.5, gap: 5, a: 7, b: 4.5 },
            { at: 'line', s: 212, off: 30, a: 9, b: 6 },
        ],
        pathSide: 1,
        palms: 0.6,
        clear: 28,
    },
    {
        number: 2,
        name: 'Stepping Stones',
        par: 5,
        difficulty: 0.75,
        line: [
            [-20, 500],
            [-229, 552],
            [-344, 578],
            [-472, 552],
        ],
        fairways: [{ from: 160, to: 338, half: 29 }],
        grade: false,
        green: { a: 13.5, b: 11.5, rot: 0.4, level: 2.3 },
        tilt: [0.007, 0.005],
        bunkers: [{ at: 'green', angle: 1.5, gap: 5, a: 6.5, b: 4.5 }],
        targets: [
            [-222, 550],
            [-326, 574],
        ],
        pathSide: 0,
        palms: 0.3,
        clear: 34,
    },
    {
        number: 3,
        name: 'The Rock',
        par: 3,
        difficulty: 0.6,
        line: [
            [-620, 450],
            [-716, 565],
        ],
        fairways: [],
        grade: false,
        green: { a: 12.5, b: 11.5, rot: 0.3, level: 3.4 },
        tilt: [0.006, 0.006],
        bunkers: [{ at: 'green', angle: 2.6, gap: 4.6, a: 5, b: 3.6 }],
        pathSide: 0,
        palms: 0,
        clear: 24,
    },
    {
        number: 4,
        name: 'Castaway',
        par: 4,
        difficulty: 0.7,
        line: [
            [-800, 500],
            [-872, 318],
            [-960, 215],
        ],
        fairways: [{ from: 152, to: -28, half: 22 }],
        extra: [
            {
                line: [
                    [-748, 376],
                    [-790, 350],
                    [-872, 316],
                ],
                half: 19,
            },
        ],
        grade: true,
        green: { a: 14, b: 12, rot: -0.5 },
        tilt: [-0.007, 0.006],
        teeLevel: 2.6,
        bunkers: [
            { at: 'green', angle: -1.9, gap: 5, a: 7.5, b: 5 },
            { at: 'line', s: 236, off: 31, a: 8, b: 5.5 },
        ],
        targets: [[-871, 317]],
        pathSide: 1,
        palms: 0.45,
        clear: 30,
    },
    {
        number: 5,
        name: 'Clifftop',
        par: 4,
        difficulty: 0.65,
        line: [
            [-1030, 120],
            [-1096, -60],
            [-1100, -236],
        ],
        fairways: [{ from: 70, to: -28, half: 20 }],
        grade: true,
        green: { a: 14.5, b: 12, rot: 1.2 },
        tilt: [0.008, 0.004],
        bunkers: [
            { at: 'green', angle: 1.7, gap: 5, a: 7, b: 4.5 },
            { at: 'line', s: 215, off: 29, a: 8, b: 5 },
        ],
        pathSide: 1,
        palms: 0.3,
        clear: 28,
    },
    {
        number: 6,
        name: 'Lookout',
        par: 3,
        difficulty: 0.45,
        line: [
            [-960, -348],
            [-822, -256],
        ],
        fairways: [],
        grade: false,
        green: { a: 15, b: 13, rot: 0.6 },
        tilt: [0.006, -0.007],
        bunkers: [
            { at: 'green', angle: 2.2, gap: 5, a: 7, b: 4.5 },
            { at: 'green', angle: -1.2, gap: 5, a: 6.5, b: 4.5 },
        ],
        pathSide: -1,
        palms: 0,
        clear: 24,
    },
    {
        number: 7,
        name: 'Coconut Run',
        par: 5,
        difficulty: 0.5,
        line: [
            [-768, -222],
            [-598, -214],
            [-455, -152],
            [-338, -126],
        ],
        fairways: [{ from: 70, to: -30, half: 22 }],
        grade: true,
        green: { a: 15, b: 12.5, rot: -0.3 },
        tilt: [-0.006, 0.007],
        bunkers: [
            { at: 'green', angle: 2.0, gap: 5, a: 7.5, b: 5 },
            { at: 'green', angle: -2.2, gap: 5, a: 7, b: 4.5 },
            { at: 'line', s: 222, off: -32, a: 9, b: 6 },
            { at: 'line', s: 365, off: 31, a: 8, b: 5.5 },
        ],
        pathSide: 1,
        palms: 1,
        clear: 30,
    },
    {
        number: 8,
        name: 'Lagoon',
        par: 4,
        difficulty: 0.6,
        line: [
            [-275, -84],
            [-62, -106],
            [48, 14],
        ],
        fairways: [{ from: 66, to: -28, half: 21 }],
        grade: true,
        green: { a: 14, b: 12.5, rot: 0.9 },
        tilt: [-0.007, 0.006],
        bunkers: [
            { at: 'green', angle: 0.4, gap: 5, a: 7, b: 4.5 },
            { at: 'line', s: 218, off: -31, a: 8.5, b: 5.5 },
        ],
        pathSide: -1,
        palms: 0.5,
        clear: 28,
    },
    {
        number: 9,
        name: 'Homeward',
        par: 4,
        difficulty: 0.45,
        line: [
            [100, 46],
            [250, 142],
            [392, 262],
        ],
        fairways: [{ from: 70, to: -30, half: 21 }],
        grade: true,
        green: { a: 16, b: 13, rot: 0.7 },
        tilt: [0.006, 0.007],
        bunkers: [
            { at: 'green', angle: 1.9, gap: 5, a: 8, b: 5 },
            { at: 'green', angle: -1.9, gap: 5, a: 7.5, b: 5 },
            { at: 'line', s: 225, off: 32, a: 9, b: 6 },
        ],
        pathSide: -1,
        palms: 0.6,
        clear: 28,
    },
]

// --- Town, harbor, clubhouse ---------------------------------------------------

export interface StreetSpec {
    line: readonly P2[]
    width: number
    /** Most building lots along the street. */
    lots: number
}

export const STREETS: readonly StreetSpec[] = [
    // Main street: from the west gate over the plaza to the quay.
    {
        line: [
            [528, 372],
            [600, 392],
            [640, 400],
            [748, 400],
        ],
        width: 7,
        lots: 13,
    },
    // North street.
    {
        line: [
            [640, 400],
            [648, 330],
            [690, 274],
            [752, 258],
        ],
        width: 6,
        lots: 7,
    },
    // South street.
    {
        line: [
            [640, 400],
            [636, 470],
            [672, 512],
            [730, 514],
        ],
        width: 6,
        lots: 6,
    },
    // The quay.
    {
        line: [
            [756, 326],
            [745, 400],
            [756, 474],
        ],
        width: 16,
        lots: 0,
    },
    // Harbor road: from the north street down to the quay.
    {
        line: [
            [752, 258],
            [772, 292],
            [760, 326],
        ],
        width: 6,
        lots: 2,
    },
    // From the south street to the quay.
    {
        line: [
            [730, 514],
            [750, 496],
            [756, 474],
        ],
        width: 6,
        lots: 0,
    },
    // Chapel lane: up the rise to the chapel.
    {
        line: [
            [648, 330],
            [612, 306],
            [574, 284],
            [548, 268],
        ],
        width: 4.5,
        lots: 4,
    },
]

/** Ground in the town that stays free of building lots: centre, radius. */
export const TOWN_OPEN: readonly (readonly [number, number, number])[] = [
    // The market and its stalls.
    [672, 436, 24],
    // Harbor Garden, the small park.
    [712, 446, 21],
    // The school yard.
    [694, 502, 12],
]
export const PARK: P2 = [712, 446]

export const CLUBHOUSE: P2 = [462, 320]
/** The farm house of the palm plantation. */
export const FARM: P2 = [774, 24]
/** The land end of the jetski dock, on the beach inside the harbor bay. */
export const JETSKI_DOCK: P2 = [890, 549]
/** The seaplane at its dock, and the direction of its take-off run: out
 *  of the harbor bay to the east, into the trade wind. */
export const SEAPLANE = { x: 887.5, z: 338, heading: -0.217 }
/** The archery range: centre of the shooting line and the direction of
 *  the shots (west, into the foot of the mountain). */
export const ARCHERY = { x: 708, z: -112, heading: 3.141592653589793 }
export const LIGHTHOUSE: P2 = [-1180, -628]

/** Raised walkways over the water: land point, land point, kind. The ends
 *  are on the land; the generator sets the heights. */
export interface DeckSpec {
    kind: 'pier' | 'bridge' | 'boardwalk'
    line: readonly P2[]
    width: number
    rails: boolean
    /** Height of the deck over the water. */
    level: number
    /** The deck goes down (or up) to this level at its last point. */
    levelEnd?: number
    /** The last point is over the water of a pond, not on its bed. */
    openEnd?: boolean
}

export const DECKS: readonly DeckSpec[] = [
    // The harbor pier with its head.
    {
        kind: 'pier',
        line: [
            [750, 400],
            [880, 400],
        ],
        width: 6,
        rails: false,
        level: 1.5,
    },
    {
        kind: 'pier',
        line: [
            [880, 372],
            [880, 428],
        ],
        width: 6,
        rails: false,
        level: 1.5,
    },
    // Hole 2: main island to Long Cay, Long Cay to Turtle Cay.
    {
        kind: 'bridge',
        line: [
            [-76, 512],
            [-176, 540],
        ],
        width: 4.5,
        rails: true,
        level: 1.6,
    },
    {
        kind: 'boardwalk',
        line: [
            [-350, 586],
            [-436, 562],
        ],
        width: 4.5,
        rails: true,
        level: 1.4,
    },
    // Turtle Cay to the main island (to the tee of hole 3).
    {
        kind: 'boardwalk',
        line: [
            [-488, 524],
            [-524, 486],
            [-556, 462],
        ],
        width: 4.5,
        rails: true,
        level: 1.4,
    },
    // Main island to The Rock, The Rock to Castaway.
    {
        kind: 'bridge',
        line: [
            // The land end is where the bank is as high as the bridge.
            [-645, 476],
            [-672, 520],
            [-694, 546],
        ],
        width: 4.5,
        rails: true,
        level: 1.8,
    },
    {
        kind: 'bridge',
        line: [
            [-738, 549],
            [-784, 513],
        ],
        width: 4.5,
        rails: true,
        level: 1.8,
    },
    // Creek bridges.
    {
        kind: 'bridge',
        line: [
            [-180, -128],
            [-150, -132],
        ],
        width: 4.5,
        rails: true,
        level: 3.3,
    },
    {
        kind: 'bridge',
        line: [
            [-240, 396],
            [-282, 384],
        ],
        width: 4.5,
        rails: true,
        level: 1.5,
    },
    // The seaplane dock: a ramp down from the pier head, then a float.
    {
        kind: 'pier',
        line: [
            [880, 370],
            [880, 358],
        ],
        width: 4,
        rails: false,
        level: 1.5,
        levelEnd: 0.7,
    },
    {
        kind: 'pier',
        line: [
            [880, 358],
            [880, 326],
        ],
        width: 4,
        rails: false,
        level: 0.7,
    },
    // The fuel dock at the north end of the quay.
    {
        kind: 'pier',
        line: [
            [763, 331],
            [793, 323],
        ],
        width: 4,
        rails: false,
        level: 1.2,
    },
    // The jetski dock on Harbor Beach.
    {
        kind: 'pier',
        line: [
            [JETSKI_DOCK[0], JETSKI_DOCK[1]],
            [JETSKI_DOCK[0], JETSKI_DOCK[1] - 54],
        ],
        width: 3.5,
        rails: false,
        level: 0.8,
    },
    // The bridge of the meadow path over the lower creek.
    {
        kind: 'bridge',
        line: [
            [-160, 140],
            [-206, 126],
        ],
        width: 4.5,
        rails: true,
        level: 3.3,
    },
    // The jetty on the south bank of the lagoon.
    {
        kind: 'pier',
        line: [
            [-100, 118],
            [-100, 92],
        ],
        width: 3.5,
        rails: false,
        level: LAGOON_LEVEL + 0.5,
        openEnd: true,
    },
]

/** Walking paths made by hand (the paths along the holes and between
 *  greens and tees are made by the generator). */
export const PATHS: readonly {
    kind: 'sand' | 'stone'
    line: readonly P2[]
    width: number
}[] = [
    // The hotel forecourt.
    {
        kind: 'stone',
        line: [
            [652, 338],
            [686, 338],
        ],
        width: 5,
    },
    // Town to the clubhouse.
    {
        kind: 'stone',
        line: [
            [528, 372],
            [500, 352],
            [478, 336],
        ],
        width: 4,
    },
    // Coast path: hole 1 green, hole 2 tee, the bight, the creek bridge,
    // to the boardwalk of Turtle Cay and the tee of hole 3.
    {
        kind: 'sand',
        line: [
            [40, 456],
            [-10, 486],
            [-60, 500],
            [-76, 512],
        ],
        width: 3,
    },
    {
        kind: 'sand',
        line: [
            [-64, 494],
            [-120, 446],
            [-190, 416],
            [-240, 396],
        ],
        width: 3,
    },
    {
        kind: 'sand',
        line: [
            [-282, 384],
            [-340, 382],
            [-420, 378],
            [-500, 400],
            [-556, 462],
            [-600, 452],
            [-618, 458],
            [-652, 478],
        ],
        width: 3,
    },
    // South beach.
    {
        kind: 'sand',
        line: [
            [636, 470],
            [560, 560],
            [470, 640],
            [380, 672],
        ],
        width: 3,
    },
    {
        kind: 'sand',
        line: [
            [372, 384],
            [350, 500],
            [330, 640],
        ],
        width: 3,
    },
    // Sunrise beach, north-east of the town.
    {
        kind: 'sand',
        line: [
            [752, 258],
            [860, 200],
            [980, 110],
            [1060, -20],
            [1090, -150],
        ],
        width: 3,
    },
    // The lighthouse path from the green of hole 5.
    {
        kind: 'stone',
        line: [
            [-1088, -262],
            [-1100, -380],
            [-1124, -500],
            [-1160, -590],
            [-1176, -616],
        ],
        width: 3,
    },
    // Up to the tee of hole 6.
    {
        kind: 'sand',
        line: [
            [-1084, -252],
            [-1030, -300],
            [-972, -344],
        ],
        width: 3,
    },
    // The summit trail, from the tee of hole 9.
    { kind: 'sand', line: SUMMIT_TRAIL, width: 2.5 },
    // Clubhouse to the tee of hole 1 and from the green of hole 9.
    {
        kind: 'stone',
        line: [
            [446, 334],
            [410, 356],
            [380, 366],
        ],
        width: 3,
    },
    {
        kind: 'stone',
        line: [
            [412, 278],
            [436, 300],
            [446, 312],
        ],
        width: 3,
    },
    // To the archery range, and on along the foot of the mountain to the
    // north coast.
    {
        kind: 'sand',
        line: [
            [752, 258],
            [744, 180],
            [732, 70],
            [730, -30],
            [732, -92],
        ],
        width: 3,
    },
    {
        kind: 'sand',
        line: [
            [732, -92],
            [742, -200],
            [770, -320],
            [800, -440],
            [780, -560],
            [722, -640],
        ],
        width: 2.5,
    },
    // The coastal walk: from Sunrise Beach along the north cliffs, behind
    // Pelican Cove and over North Head, to the lighthouse.
    {
        kind: 'sand',
        line: [
            [1090, -150],
            [1082, -290],
            [1010, -400],
            [905, -490],
            [790, -590],
            [722, -640],
            [600, -690],
            [480, -745],
            [380, -760],
            [250, -800],
            [160, -768],
            [50, -728],
        ],
        width: 2.5,
    },
    {
        kind: 'sand',
        line: [
            [50, -728],
            [-60, -760],
            [-140, -812],
            [-240, -836],
            [-350, -806],
            [-480, -794],
            [-610, -744],
            [-700, -762],
            [-800, -716],
            [-960, -662],
            [-1090, -672],
            [-1150, -642],
            [-1166, -620],
        ],
        width: 2.5,
    },
    // Down to the beach of Pelican Cove.
    {
        kind: 'sand',
        line: [
            [50, -728],
            [50, -758],
        ],
        width: 2.5,
    },
    // Over the two tops of the lookout hill to the coastal walk.
    {
        kind: 'sand',
        line: [
            [-972, -344],
            [-990, -396],
            [-968, -436],
            [-925, -495],
            [-890, -545],
            [-850, -630],
            [-800, -716],
        ],
        width: 2.5,
    },
    // The meadow path: from the creek bridge over the west plain to hole 4.
    {
        kind: 'sand',
        line: [
            [-206, 126],
            [-300, 140],
            [-420, 186],
            [-540, 170],
            [-690, 150],
            [-790, 196],
            [-845, 216],
        ],
        width: 2.5,
    },
    // The lagoon path: from the coast path up the creek to the lagoon, and
    // round the lagoon to the tee of hole 9.
    {
        kind: 'sand',
        line: [
            [-200, 412],
            [-214, 330],
            [-195, 250],
            [-172, 172],
            [-160, 140],
        ],
        width: 2.5,
    },
    {
        kind: 'sand',
        line: [
            [-160, 140],
            [-100, 134],
            [-30, 126],
            [40, 92],
            [92, 58],
        ],
        width: 2.5,
    },
    {
        kind: 'sand',
        line: [
            [-100, 134],
            [-100, 118],
        ],
        width: 2.5,
    },
    // To Harbor Beach and the jetski dock, and on to Breakwater Point.
    {
        kind: 'sand',
        line: [
            [730, 514],
            [790, 542],
            [850, 562],
            [JETSKI_DOCK[0], JETSKI_DOCK[1] + 9],
        ],
        width: 3,
    },
    {
        kind: 'sand',
        line: [
            [JETSKI_DOCK[0], JETSKI_DOCK[1] + 9],
            [980, 574],
            [1070, 560],
            [1124, 506],
        ],
        width: 2.5,
    },
    {
        kind: 'sand',
        line: [
            [JETSKI_DOCK[0], JETSKI_DOCK[1] + 9],
            [JETSKI_DOCK[0], JETSKI_DOCK[1]],
        ],
        width: 3,
    },
    // The promenade behind South Beach.
    {
        kind: 'sand',
        line: [
            [330, 640],
            [380, 668],
            [416, 675],
            [452, 693],
            [520, 714],
            [600, 728],
        ],
        width: 3,
    },
    // Harbor Garden: from the main street round the big tree to the quay.
    {
        kind: 'stone',
        line: [
            [712, 404],
            [712, 432],
        ],
        width: 2.5,
    },
    {
        kind: 'stone',
        line: [
            [712, 432],
            [726, 446],
            [712, 460],
            [698, 446],
            [712, 432],
        ],
        width: 2.5,
    },
    {
        kind: 'stone',
        line: [
            [712, 460],
            [726, 470],
            [742, 470],
        ],
        width: 2.5,
    },
    // The school yard.
    {
        kind: 'stone',
        line: [
            [694, 513],
            [694, 500],
        ],
        width: 4,
    },
    // To the farm of the palm plantation.
    {
        kind: 'sand',
        line: [
            [731, 32],
            [FARM[0] - 10, FARM[1] + 1],
        ],
        width: 2.5,
    },
]

/** The palm plantation on the north-east plain: rows of coconut palms. */
export const PLANTATION = {
    minX: 800,
    maxX: 968,
    minZ: -64,
    maxZ: 96,
    step: 13,
}

/** Beaches with umbrellas: a point at the water line. */
export const BEACHES: readonly {
    id: string
    name: string
    at: P2
    umbrellas: number
    hut: boolean
}[] = [
    {
        id: 'south-beach',
        name: 'South Beach',
        at: [350, 700],
        umbrellas: 8,
        hut: true,
    },
    {
        id: 'sunrise-beach',
        name: 'Sunrise Beach',
        at: [1132, -160],
        umbrellas: 6,
        hut: true,
    },
    {
        id: 'castaway-beach',
        name: 'Castaway Beach',
        at: [-720, 420],
        umbrellas: 3,
        hut: false,
    },
    {
        id: 'harbor-beach',
        name: 'Harbor Beach',
        at: [950, 546],
        umbrellas: 4,
        hut: false,
    },
    {
        id: 'pelican-cove',
        name: 'Pelican Cove',
        at: [50, -773],
        umbrellas: 0,
        hut: false,
    },
]
