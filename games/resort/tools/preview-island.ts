// Top-down previews of the island, as PNG files.
//
//     node games/resort/tools/preview-island.ts <out dir> [holes] [detail...]
//
// Writes island.png (the whole map, 1 pixel per 2 m, north up),
// island-life.png (the same with the walking network, the life spots and
// the vehicles) and one hole-N.png (2 pixels per metre) for each hole
// number in `holes` (a list like 2,3,4; default: the three sea holes; 0
// for none). Each `detail` is a part of the map as
// minX,minZ,maxX,maxZ,scale,name; it is written to <name>.png, with the
// network, the spots and the vehicles.
// Needs Node 22.18 or newer.
import { mkdirSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { crc32, deflateSync } from 'node:zlib'

import type { SurfaceId } from '../src/shared/hole.ts'
import type {
    IslandSurfaceId,
    LifeSpotKind,
    VehicleKind,
} from '../src/shared/island.ts'

registerHooks({
    resolve(specifier, context, nextResolve) {
        try {
            return nextResolve(specifier, context)
        } catch (error) {
            if (specifier.startsWith('.')) {
                return nextResolve(`${specifier}.ts`, context)
            }
            throw error
        }
    },
})

const islandModule: typeof import('../src/island/index.ts') =
    await import('../src/island/index.ts')
const course: typeof import('../src/course/index.ts') =
    await import('../src/course/index.ts')
const { generateIsland, createIslandGround } = islandModule
const { createGround, holeLength, validateHole } = course

type Rgb = readonly [number, number, number]

const ISLAND_COLOURS: Record<IslandSurfaceId, Rgb> = {
    grass: [104, 168, 84],
    tee: [150, 214, 130],
    fairway: [124, 196, 98],
    firstCut: [104, 176, 88],
    rough: [84, 148, 74],
    bunker: [236, 222, 170],
    green: [162, 226, 132],
    beach: [240, 230, 196],
    rock: [138, 132, 124],
    path: [214, 190, 140],
    paved: [196, 190, 182],
    forest: [58, 118, 62],
    water: [70, 150, 200],
    sea: [40, 110, 170],
}
const HOLE_COLOURS: Record<SurfaceId, Rgb> = {
    tee: [150, 214, 130],
    fairway: [124, 196, 98],
    firstCut: [104, 176, 88],
    rough: [84, 148, 74],
    bunker: [236, 222, 170],
    green: [162, 226, 132],
    water: [50, 124, 186],
    ob: [44, 84, 52],
}
const TREE_COLOURS = {
    broadleaf: [34, 96, 44],
    pine: [22, 70, 48],
    birch: [96, 140, 60],
    palm: [60, 140, 70],
} as const

const SPOT_COLOURS: Record<LifeSpotKind, Rgb> = {
    bench: [150, 90, 40],
    cafe: [250, 250, 250],
    beach: [250, 200, 60],
    swim: [60, 220, 250],
    fishing: [30, 60, 160],
    market: [240, 130, 30],
    shop: [200, 60, 200],
    viewpoint: [250, 60, 60],
    chat: [60, 220, 90],
}
const VEHICLE_COLOURS: Record<VehicleKind, Rgb> = {
    cart: [250, 250, 250],
    bike: [20, 20, 20],
    jetski: [250, 220, 40],
    plane: [240, 240, 250],
}

function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
    const chunk = (type: string, body: Buffer): Buffer => {
        const head = Buffer.alloc(8)
        head.writeUInt32BE(body.length, 0)
        head.write(type, 4, 'latin1')
        const tail = Buffer.alloc(4)
        tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
        return Buffer.concat([head, body, tail])
    }
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header[8] = 8
    header[9] = 2
    const raw = Buffer.alloc((width * 3 + 1) * height)
    for (let y = 0; y < height; y++) {
        raw[y * (width * 3 + 1)] = 0
        raw.set(
            rgb.subarray(y * width * 3, (y + 1) * width * 3),
            y * (width * 3 + 1) + 1
        )
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ])
}

// A 3 x 5 pixel font for the hole numbers.
const DIGITS = [
    '111101101101111',
    '010110010010111',
    '111001111100111',
    '111001111001111',
    '101101111001001',
    '111100111001111',
    '111100111101111',
    '111001001001001',
    '111101111101111',
    '111101111001111',
]

/** An image of a part of the map: x right, z down (north up). */
class Canvas {
    readonly width: number
    readonly height: number
    readonly rgb: Uint8Array
    readonly minX: number
    readonly minZ: number
    readonly scale: number
    constructor(
        minX: number,
        minZ: number,
        maxX: number,
        maxZ: number,
        scale: number
    ) {
        this.minX = minX
        this.minZ = minZ
        this.scale = scale
        this.width = Math.round((maxX - minX) * scale)
        this.height = Math.round((maxZ - minZ) * scale)
        this.rgb = new Uint8Array(this.width * this.height * 3)
    }
    put(px: number, py: number, c: Rgb, a = 1): void {
        if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
            return
        }
        const i = (py * this.width + px) * 3
        for (let k = 0; k < 3; k++) {
            this.rgb[i + k] = Math.round(this.rgb[i + k] * (1 - a) + c[k] * a)
        }
    }
    disc(x: number, z: number, radius: number, c: Rgb, a = 1): void {
        const cx = (x - this.minX) * this.scale
        const cy = (z - this.minZ) * this.scale
        const r = Math.max(0.8, radius * this.scale)
        for (let py = Math.floor(cy - r); py <= cy + r; py++) {
            for (let px = Math.floor(cx - r); px <= cx + r; px++) {
                const dx = px + 0.5 - cx
                const dy = py + 0.5 - cy
                if (dx * dx + dy * dy <= r * r) {
                    this.put(px, py, c, a)
                }
            }
        }
    }
    line(
        ax: number,
        az: number,
        bx: number,
        bz: number,
        width: number,
        c: Rgb,
        a = 1
    ): void {
        const len = Math.hypot(bx - ax, bz - az)
        const n = Math.max(1, Math.ceil(len * this.scale * 2))
        for (let i = 0; i <= n; i++) {
            const t = i / n
            this.disc(ax + (bx - ax) * t, az + (bz - az) * t, width / 2, c, a)
        }
    }
    text(x: number, z: number, value: string, c: Rgb, size = 2): void {
        const cx = Math.round((x - this.minX) * this.scale)
        const cy = Math.round((z - this.minZ) * this.scale)
        let ox = cx - Math.floor((value.length * 4 * size) / 2)
        for (const ch of value) {
            const glyph = DIGITS[Number(ch)]
            if (glyph) {
                for (let gy = -1; gy <= 5; gy++) {
                    for (let gx = -1; gx <= 3; gx++) {
                        const on =
                            gx >= 0 &&
                            gx < 3 &&
                            gy >= 0 &&
                            gy < 5 &&
                            glyph[gy * 3 + gx] === '1'
                        for (let sy = 0; sy < size; sy++) {
                            for (let sx = 0; sx < size; sx++) {
                                const px = ox + gx * size + sx
                                const py = cy + gy * size + sy
                                if (on) {
                                    this.put(px, py, c)
                                } else {
                                    this.put(px, py, [0, 0, 0], 0.35)
                                }
                            }
                        }
                    }
                }
            }
            ox += 4 * size
        }
    }
    save(path: string): void {
        writeFileSync(path, encodePng(this.width, this.height, this.rgb))
    }
}

const outDir = process.argv[2]
if (!outDir) {
    process.stderr.write(
        'usage: node preview-island.ts <out dir> [hole numbers, e.g. 2,3,4]\n'
    )
    process.exit(1)
}
mkdirSync(outDir, { recursive: true })
const holeList = (process.argv[3] ?? '2,3,4').split(',').map(Number)

const started = performance.now()
const island = generateIsland()
const elapsed = performance.now() - started
const ground = createIslandGround(island)
const b = island.bounds

function shade(nx: number, ny: number, nz: number): number {
    const lit = nx * -0.5 + ny * 0.75 + nz * -0.45
    return Math.min(1.5, Math.max(0.5, 1 + (lit - 0.75) * 3.5))
}

// ---- The island, or a part of it ---------------------------------------------
function drawIsland(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    scale: number,
    file: string,
    life: boolean
): void {
    const img = new Canvas(minX, minZ, maxX, maxZ, scale)
    for (let py = 0; py < img.height; py++) {
        for (let px = 0; px < img.width; px++) {
            const x = minX + (px + 0.5) / scale
            const z = minZ + (py + 0.5) / scale
            const s = ground.surface(x, z)
            const h = ground.height(x, z)
            let c = ISLAND_COLOURS[s]
            let k = 1
            if (s === 'sea') {
                // Shallow water is lighter.
                const depth = Math.min(1, -h / 7)
                c = [
                    Math.round(120 - 90 * depth),
                    Math.round(214 - 110 * depth),
                    Math.round(214 - 40 * depth),
                ]
            } else if (s !== 'water') {
                const e = scale < 1 ? 4 : 2
                const dx =
                    (ground.height(x + e, z) - ground.height(x - e, z)) /
                    (2 * e)
                const dz =
                    (ground.height(x, z + e) - ground.height(x, z - e)) /
                    (2 * e)
                const inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz)
                k = shade(-dx * inv, inv, -dz * inv)
            }
            img.put(px, py, [
                Math.min(255, c[0] * k),
                Math.min(255, c[1] * k),
                Math.min(255, c[2] * k),
            ])
        }
    }
    for (const t of island.trees) {
        img.disc(t.x, t.z, t.radius, TREE_COLOURS[t.kind], 0.9)
    }
    for (const d of island.decks) {
        for (let i = 1; i < d.points.length; i++) {
            const p = d.points[i - 1]
            const q = d.points[i]
            img.line(p.x, p.z, q.x, q.z, Math.max(4, d.width), [150, 104, 60])
        }
    }
    for (const g of island.buildings) {
        const cr = Math.cos(g.rotation)
        const sr = Math.sin(g.rotation)
        const roof: Rgb =
            g.kind === 'clubhouse'
                ? [200, 60, 50]
                : g.kind === 'lighthouse'
                  ? [250, 250, 250]
                  : g.kind === 'pavilion'
                    ? [220, 180, 90]
                    : [176, 86, 62]
        for (let u = -g.width / 2; u <= g.width / 2; u += 1) {
            for (let v = -g.depth / 2; v <= g.depth / 2; v += 1) {
                img.disc(g.x + u * cr + v * sr, g.z - u * sr + v * cr, 1, roof)
            }
        }
    }
    for (const p of island.props) {
        if (p.kind === 'boat') {
            img.disc(p.x, p.z, 3, [250, 250, 250])
        } else if (p.kind === 'buoy') {
            img.disc(p.x, p.z, 2, [240, 90, 40])
        } else if (p.kind === 'umbrella') {
            img.disc(p.x, p.z, 2, [240, 70, 90])
        } else if (p.kind === 'rock') {
            img.disc(p.x, p.z, 1.5 * p.scale, [100, 96, 92])
        }
    }
    for (const h of island.holes) {
        const line = h.hole.centerline
        for (let i = 1; i < line.length; i++) {
            img.line(
                line[i - 1].x,
                line[i - 1].z,
                line[i].x,
                line[i].z,
                1,
                [255, 255, 255],
                0.35
            )
        }
        img.disc(h.hole.pin.x, h.hole.pin.z, 4, [220, 30, 30])
        img.disc(h.hole.tee.x, h.hole.tee.z, 4, [40, 40, 200])
        img.text(
            h.hole.tee.x + 14,
            h.hole.tee.z - 16,
            String(h.number),
            [255, 255, 80],
            3
        )
    }
    if (island.archery) {
        const a = island.archery
        const ux = Math.cos(a.heading)
        const uz = Math.sin(a.heading)
        const p = a.shootingLine
        img.line(
            p.x + (uz * a.width) / 2,
            p.z - (ux * a.width) / 2,
            p.x - (uz * a.width) / 2,
            p.z + (ux * a.width) / 2,
            1,
            [255, 255, 255]
        )
        for (const t of a.targets) {
            img.disc(t.position.x, t.position.z, 1.4, [255, 255, 255])
            img.disc(t.position.x, t.position.z, 0.9, [230, 40, 40])
            img.disc(t.position.x, t.position.z, 0.4, [250, 220, 60])
        }
    }
    const dot: Partial<Record<string, Rgb>> = {
        table: [250, 250, 250],
        bikeRack: [60, 60, 70],
        crate: [150, 110, 60],
        bale: [226, 200, 110],
        hedge: [30, 110, 50],
        wall: [150, 150, 150],
        shrub: [70, 130, 60],
        flowers: [240, 110, 170],
        reeds: [150, 170, 80],
        fuelPump: [220, 40, 40],
        busStop: [70, 110, 190],
        windsock: [250, 130, 30],
        lamp: [250, 230, 120],
        bench: [120, 80, 40],
        planter: [40, 160, 60],
        stall: [230, 140, 40],
        fountain: [90, 190, 240],
        sign: [250, 250, 250],
        cart: [240, 240, 240],
        lounger: [250, 250, 250],
        flagpole: [250, 60, 60],
        statue: [90, 90, 90],
        ballWasher: [200, 40, 40],
    }
    if (scale >= 1) {
        for (const p of island.props) {
            const c = dot[p.kind]
            if (c) {
                img.disc(p.x, p.z, 0.8, c)
            }
        }
    }
    if (life) {
        const big = scale < 1
        for (const [i, j] of island.nav.edges) {
            const p = island.nav.nodes[i]
            const q = island.nav.nodes[j]
            img.line(p.x, p.z, q.x, q.z, big ? 2 : 0.5, [255, 255, 255], 0.8)
        }
        if (!big) {
            for (const p of island.nav.nodes) {
                img.disc(p.x, p.z, 0.7, [40, 40, 40])
            }
        }
        for (const s of island.lifeSpots) {
            const p = s.position
            const c = SPOT_COLOURS[s.kind]
            if (!big) {
                const q = island.nav.nodes[s.node]
                img.line(p.x, p.z, q.x, q.z, 0.3, c, 0.6)
                img.line(
                    p.x,
                    p.z,
                    p.x + Math.cos(s.heading) * 1.6,
                    p.z + Math.sin(s.heading) * 1.6,
                    0.4,
                    [0, 0, 0]
                )
            }
            img.disc(p.x, p.z, big ? 5 : 0.9, c)
        }
        for (const v of island.vehicles) {
            const p = v.position
            const c = VEHICLE_COLOURS[v.kind]
            const len = v.kind === 'plane' ? 5 : v.kind === 'bike' ? 0.9 : 1.6
            img.line(
                p.x - Math.cos(v.heading) * len,
                p.z - Math.sin(v.heading) * len,
                p.x + Math.cos(v.heading) * len,
                p.z + Math.sin(v.heading) * len,
                big ? 8 : v.kind === 'bike' ? 0.4 : 1.4,
                c
            )
            if (v.kind === 'plane') {
                // The wing.
                img.line(
                    p.x + Math.sin(v.heading) * 5.5,
                    p.z - Math.cos(v.heading) * 5.5,
                    p.x - Math.sin(v.heading) * 5.5,
                    p.z + Math.cos(v.heading) * 5.5,
                    big ? 6 : 1.4,
                    c
                )
            }
        }
    }
    img.disc(
        island.spawn.position.x,
        island.spawn.position.z,
        scale < 1 ? 4 : 1,
        [255, 0, 255]
    )
    img.save(file)
}
drawIsland(b.minX, b.minZ, b.maxX, b.maxZ, 0.5, `${outDir}/island.png`, false)
drawIsland(
    b.minX,
    b.minZ,
    b.maxX,
    b.maxZ,
    0.5,
    `${outDir}/island-life.png`,
    true
)
// Optional detail views: minX,minZ,maxX,maxZ,scale,name.
for (const arg of process.argv.slice(4)) {
    const q = arg.split(',')
    drawIsland(
        Number(q[0]),
        Number(q[1]),
        Number(q[2]),
        Number(q[3]),
        Number(q[4] ?? 2),
        `${outDir}/${q[5] ?? 'detail'}.png`,
        true
    )
}

// ---- Holes -----------------------------------------------------------------------
for (const number of holeList) {
    const entry = island.holes.find((h) => h.number === number)
    if (!entry) {
        continue
    }
    const hole = entry.hole
    const hg = createGround(hole)
    const hb = hole.bounds
    const scale = 2
    const img = new Canvas(hb.minX, hb.minZ, hb.maxX, hb.maxZ, scale)
    for (let py = 0; py < img.height; py++) {
        for (let px = 0; px < img.width; px++) {
            const x = hb.minX + (px + 0.5) / scale
            const z = hb.minZ + (py + 0.5) / scale
            const s = hg.surface(x, z)
            let c = HOLE_COLOURS[s]
            let k = 1
            if (s === 'water') {
                const depth = Math.min(1, -hg.height(x, z) / 7)
                c = [
                    Math.round(120 - 90 * depth),
                    Math.round(214 - 110 * depth),
                    Math.round(214 - 40 * depth),
                ]
            } else {
                const n = hg.normal(x, z)
                k = shade(n.x, n.y, n.z)
            }
            img.put(px, py, [
                Math.min(255, c[0] * k),
                Math.min(255, c[1] * k),
                Math.min(255, c[2] * k),
            ])
        }
    }
    for (const d of island.decks) {
        for (let i = 1; i < d.points.length; i++) {
            const p = d.points[i - 1]
            const q = d.points[i]
            img.line(p.x, p.z, q.x, q.z, d.width, [150, 104, 60])
        }
    }
    for (const t of hole.trees) {
        img.disc(t.x + 1.2, t.z + 1.2, t.radius, [10, 30, 16], 0.35)
    }
    for (const t of hole.trees) {
        img.disc(t.x, t.z, t.radius, TREE_COLOURS[t.kind])
    }
    for (const p of entry.targets ?? []) {
        img.disc(p.x, p.z, 1.5, [255, 220, 40])
    }
    for (const p of entry.pins) {
        img.disc(p.x, p.z, 0.7, [255, 255, 255])
    }
    img.disc(hole.tee.x, hole.tee.z, 1.2, [255, 255, 255])
    img.disc(hole.tee.x, hole.tee.z, 0.7, [40, 40, 200])
    img.disc(hole.pin.x, hole.pin.z, 1.2, [255, 255, 255])
    img.disc(hole.pin.x, hole.pin.z, 0.7, [220, 30, 30])
    img.save(`${outDir}/hole-${number}.png`)
}

// ---- Report ----------------------------------------------------------------------
let bytes = island.terrain.heights.byteLength + island.surfaces.data.byteLength
let par = 0
let metres = 0
const lines: string[] = []
for (const h of island.holes) {
    const hole = h.hole
    bytes +=
        hole.terrain.heights.byteLength +
        hole.greenField.heights.byteLength +
        hole.surfaces.data.byteLength
    const check = validateHole(hole)
    const len = holeLength(hole)
    par += hole.par
    metres += len
    lines.push(
        `  ${h.number} ${h.name.padEnd(16)} par ${hole.par}  ${(len / 0.9144).toFixed(0).padStart(3)} yd  ` +
            `tee ${hole.tee.y.toFixed(1)} m  green ${hole.pin.y.toFixed(1)} m  pins ${h.pins.length}  ` +
            `trees ${hole.trees.length}  ${hb(hole)}  ` +
            `${check.ok ? 'valid' : `NOT VALID: ${check.issues.join('; ')}`}`
    )
}
function hb(hole: {
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}): string {
    const q = hole.bounds
    return `${q.maxX - q.minX} x ${q.maxZ - q.minZ} m`
}
const kinds = new Map<string, number>()
for (const t of island.trees) {
    kinds.set(t.kind, (kinds.get(t.kind) ?? 0) + 1)
}
process.stdout.write(
    [
        `island v${island.version}  generated in ${elapsed.toFixed(0)} ms`,
        `map ${b.maxX - b.minX} x ${b.maxZ - b.minZ} m  grids ${(bytes / 1048576).toFixed(1)} MB`,
        `trees ${island.trees.length} (${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')})`,
        `buildings ${island.buildings.length}  props ${island.props.length}  decks ${island.decks.length}  paths ${island.paths.length}`,
        `nav ${island.nav.nodes.length} nodes, ${island.nav.edges.length} edges  life spots ${island.lifeSpots.length}  vehicles ${island.vehicles.length}`,
        `par ${par}  ${(metres / 0.9144).toFixed(0)} yd`,
        ...lines,
        `wrote ${outDir}/island.png and holes ${holeList.join(', ')}`,
    ].join('\n') + '\n'
)
