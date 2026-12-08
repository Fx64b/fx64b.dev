/* Draws a place: the floor and back walls once into a background canvas, and
   the props as separate sprites so that people can walk behind them. */
import type { Floor, Place, Wall } from '../data/places'
import { HOUSE } from './people'
import { Canvas, LL, LR, LT, TX, box, finish, surf } from './vox'
import { hsh, tw } from './noise'
import { PROPS, type PropSpr, propSprite } from './props'

export const T = 16 // world units per tile
const RR = 2 // pixels per unit (the kit's R)

export interface Item {
    cv: HTMLCanvasElement
    x: number // canvas position in room pixels
    y: number
    depth: number
    kind: string
    // the footprint in tiles, for drawing order
    x0: number
    y0: number
    x1: number
    y1: number
    wall: boolean
}
export interface Room {
    place: Place
    bg: HTMLCanvasElement
    ox: number // where world (0,0,0) is in the background canvas
    oy: number
    W: number // canvas size
    H: number
    items: Item[]
    block: Uint8Array // tiles people cannot stand on
    seats: [number, number][] // tile coordinates (can be fractional) of seats
    w: number
    h: number
}

const WALL_H: Record<Wall, number> = { stone: 52, dungeon: 52, wood: 44, glass: 40, low: 7, none: 0 }

function floorTex(f: Floor | 'water', house: number) {
    switch (f) {
        case 'flag':
        case 'dungeon': {
            const c = f === 'flag' ? 0x8e939a : 0x5f646e
            return (_u, _v, _nu, _nv, U, V) => {
                const bx = Math.floor(U / 14 + (Math.floor(V / 14) % 2) * 0.5),
                    by = Math.floor(V / 14)
                const eu = (U + (by % 2) * 7) % 14,
                    ev = V % 14
                if (eu === 0 || ev === 0) {
                    return tw(c, 0.66)
                }
                const h = hsh(bx, by, 5)
                let k = 0.9 + h * 0.18
                if (hsh(U, V, 6) < 0.08) {
                    k *= 0.92
                }
                if (eu === 1 || ev === 1) {
                    k *= 1.08
                }
                return tw(c, k)
            }
        }
        case 'wood':
            return (_u, _v, _nu, _nv, U, V) => {
                const board = Math.floor(V / 6),
                    off = Math.floor(hsh(board, 0, 7) * 40)
                if (V % 6 === 0 || (U + off) % 40 === 0) {
                    return 0x4a321e
                }
                const g = hsh(U >> 2, V, 8) < 0.2 ? 0.9 : 1
                return tw(0x8a5f38, (0.9 + hsh(board, 1, 9) * 0.16) * g)
            }
        case 'carpet': {
            const c = house >= 0 ? tw(HOUSE[house], 0.72) : 0x7a2a26
            const t = house >= 0 ? HOUSE[house] : 0xa8261e
            return (_u, _v, _nu, _nv, U, V) => {
                const a = (U % 16) - 8,
                    b = (V % 16) - 8
                if (Math.abs(a) + Math.abs(b) === 6) {
                    return tw(t, 1.1)
                }
                return tw(c, hsh(U, V, 4) < 0.12 ? 0.9 : 1)
            }
        }
        case 'grass':
            return (_u, _v, _nu, _nv, U, V) => {
                const h = hsh(U, V, 11),
                    h2 = hsh(U >> 3, V >> 3, 12)
                const c = h2 < 0.3 ? 0x5a8a3e : h2 > 0.8 ? 0x6e9a44 : 0x63923f
                return tw(c, h < 0.1 ? 0.84 : h > 0.93 ? 1.14 : 1)
            }
        case 'dirt':
            return TX.speck(0x7a6248, 13)
        case 'straw':
            return (_u, _v, _nu, _nv, U, V) =>
                tw(0xb8984e, hsh(U, V >> 1, 14) < 0.3 ? 0.82 : hsh(U, V, 15) > 0.9 ? 1.12 : 1)
        case 'cobble':
            return (_u, _v, _nu, _nv, U, V) => {
                const cx = Math.floor(U / 6 + (Math.floor(V / 5) % 2) * 0.5),
                    cy = Math.floor(V / 5)
                const eu = (U + (cy % 2) * 3) % 6,
                    ev = V % 5
                if (eu === 0 || ev === 0) {
                    return 0x4a4a4e
                }
                return tw(0x8a8680, 0.86 + hsh(cx, cy, 16) * 0.24)
            }
        case 'water':
            return (_u, _v, _nu, _nv, U, V) => {
                const r = Math.sin(U * 0.35 + Math.sin(V * 0.2) * 2) > 0.92
                return r ? 0x6a9ab8 : tw(0x2e5a78, hsh(U >> 2, V >> 1, 17) < 0.2 ? 0.9 : 1)
            }
    }
}

function wallTex(w: Wall, night: boolean) {
    switch (w) {
        case 'stone':
            return TX.stone(0x8c96a3, 21)
        case 'dungeon':
            return TX.stone(0x5a606c, 22)
        case 'wood':
            return (_u, _v, _nu, _nv, U, V) => {
                if (V < 24) {
                    // panels below
                    return U % 24 === 0 || V % 24 === 0 ? 0x3c2818 : tw(0x6a4628, hsh(U >> 3, 0, 3) < 0.4 ? 0.94 : 1)
                }
                return tw(0xcdbf9e, hsh(U, V, 23) < 0.08 ? 0.92 : 1)
            }
        case 'glass':
            return (_u, _v, _nu, _nv, U, V) =>
                U % 16 < 2 || V % 20 < 2
                    ? 0x3e5a4a
                    : night
                      ? 0x2a3e52
                      : tw(0xb6d4d8, (U + V) % 23 === 0 ? 1.12 : 1)
        default:
            return TX.stone(0x8c96a3, 24)
    }
}

const roomCache = new Map<string, Room>()
export function clearRooms() {
    roomCache.clear()
}

/** Build (or fetch) the drawing of a place for a house and time of day. */
export function buildRoom(pl: Place, house: number, night: boolean): Room {
    const key = pl.id + house + night
    const hit = roomCache.get(key)
    if (hit) {
        return hit
    }
    const W = pl.w * T,
        Hh = pl.h * T
    const wh = WALL_H[pl.wall]
    const m = 6
    const ox = (Hh + 4) * RR + m,
        oy = (4 + wh) * RR + m
    const cw = (W + Hh + 8) * RR + 2 * m,
        ch = (W + Hh) + (4 + wh) * RR + 2 * m + 4
    Canvas(cw, ch, ox, oy)
    // floor
    const fl = floorTex(pl.floor, house)
    surf([0, 0, 0], [1, 0, 0], [0, 1, 0], W, Hh, fl, LT)
    for (const [k, x0, y0, x1, y1] of pl.paint || []) {
        surf([x0 * T, y0 * T, 0.02], [1, 0, 0], [0, 1, 0], (x1 - x0 + 1) * T, (y1 - y0 + 1) * T, floorTex(k, house), LT)
    }
    // walls
    if (wh) {
        const t = wallTex(pl.wall, night)
        const top =
            pl.wall === 'glass' ? TX.flat(0x3e5a4a) : pl.wall === 'wood' ? TX.flat(0x3c2818) : TX.speck(0x7c8592, 25)
        box(-4, -4, W, 0, 0, wh, t, top)
        box(-4, 0, 0, Hh, 0, wh, t, top)
        if (pl.wall === 'low') {
            // crenellations on the parapet
            for (let x = 2; x < W; x += 8) {
                box(x, -4, x + 4, 0, wh, wh + 5, t, top)
            }
            for (let y = 2; y < Hh; y += 8) {
                box(-4, y, 0, y + 4, wh, wh + 5, t, top)
            }
        }
        if (pl.wall === 'stone' || pl.wall === 'dungeon') {
            // a skirting of darker stone
            const sk = TX.stone(pl.wall === 'stone' ? 0x6c7583 : 0x464b56, 26)
            surf([0, 0.01, 0], [1, 0, 0], [0, 0, 1], W, 4, sk, LL)
            surf([0.01, 0, 0], [0, 1, 0], [0, 0, 1], Hh, 4, sk, LR)
        }
    }
    // the door you came in by: a mat on the floor
    const [dx, dy] = pl.door
    surf([dx * T + 3, dy * T + 3, 0.05], [1, 0, 0], [0, 1, 0], 10, 10, (_u, _v, _nu, _nv, U, V) =>
        U < 2 || V < 2 || U > 17 || V > 17 ? 0x4a3020 : (U + V) % 4 < 2 ? 0x9a6a3a : 0x8a5a30, LT)
    const bgr = finish()
    // props
    const items: Item[] = []
    const block = new Uint8Array(pl.w * pl.h)
    const seats: [number, number][] = []
    for (const [kind, x, y, o0] of pl.props) {
        const def = PROPS[kind]
        if (!def) {
            continue
        }
        const o = { ...(o0 || {}) }
        if (o.house === -1) {
            o.house = house
        }
        o.night = night
        const side = o.side === 'w' ? 'w' : 'n'
        const fw = side === 'w' ? def.h : def.w,
            fh = side === 'w' ? def.w : def.h
        let spr: PropSpr
        try {
            spr = propSprite(kind, o.v || 0, o)
        } catch {
            continue
        }
        const X = x * T,
            Y = y * T
        const sx = ox + (X - Y) * RR - spr.ox,
            sy = oy + ((X + Y) / 2) * RR - spr.oy
        const depth = def.wall ? -100 + x + y : x + fw / 2 + y + fh / 2
        const thin = 0.3
        items.push({
            cv: spr.cv,
            x: sx,
            y: sy,
            depth,
            kind,
            x0: x,
            y0: y,
            x1: def.wall && side === 'w' ? x + thin : x + fw,
            y1: def.wall && side === 'n' ? y + thin : y + fh,
            wall: !!def.wall,
        })
        if (def.block !== false) {
            for (let j = 0; j < fh; j++) {
                for (let i = 0; i < fw; i++) {
                    if (x + i < pl.w && y + j < pl.h) {
                        block[x + i + (y + j) * pl.w] = 1
                    }
                }
            }
        }
        for (const s of def.seat || []) {
            const [sx0, sy0] = side === 'w' ? [s[1], s[0]] : s
            seats.push([x + sx0, y + sy0])
        }
    }
    // water is not for walking
    for (const [k, x0, y0, x1, y1] of pl.paint || []) {
        if (k === 'water') {
            for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                    block[x + y * pl.w] = 1
                }
            }
        }
    }
    block[dx + dy * pl.w] = 0
    const r: Room = {
        place: pl,
        bg: bgr.parts[0].cv,
        ox,
        oy,
        W: cw,
        H: ch,
        items,
        block,
        seats,
        w: pl.w,
        h: pl.h,
    }
    roomCache.set(key, r)
    return r
}

/** Room canvas pixel of a world point given in tiles (z in world units). */
export const toScreen = (r: Room, tx: number, ty: number, z = 0): [number, number] => [
    r.ox + (tx - ty) * T * RR,
    r.oy + (((tx + ty) * T) / 2 - z) * RR,
]
/** The floor point under a room canvas pixel, in tiles. */
export function fromScreen(r: Room, px: number, py: number): [number, number] {
    const a = (px - r.ox) / RR, // X - Y
        b = ((py - r.oy) / RR) * 2 // X + Y
    return [(a + b) / 2 / T, (b - a) / 2 / T]
}
