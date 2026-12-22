/*
 * Battle rules shared by both sides: who stands near whom, morale and routing,
 * flanking, cover in the woods and the reach of high ground.
 */
import { DEF, N } from './config'
import { hyp } from './detmath'
import { note } from './helpers'
import { captain, isHuman, player } from './player'
import { rnd } from './rng'
import { bAt, clampN, inMap, ownedT, reg, terrain } from './state'
import { GV } from './vars'

/* Fighting units in buckets of 4 by 4 tiles, rebuilt once a tick, so a unit can ask
   who is near without looking at every unit on the map. */
const BS = 4,
    BW = Math.ceil(N / BS)
const cells: any[][] = Array.from({ length: BW * BW }, () => []),
    // The same units by side: your soldiers, and everyone else.
    cellsS: any[][] = Array.from({ length: BW * BW }, () => []),
    cellsE: any[][] = Array.from({ length: BW * BW }, () => [])
const cellXY = (v?) => Math.min(BW - 1, Math.max(0, (v / BS) | 0))
const used: number[] = []
/* The champions of the lords on the map, this tick. */
const heroes = []
GV.warOn = {}
function put(u?, side?) {
    const k = cellXY(u.x) + cellXY(u.y) * BW
    if (!cells[k].length) {
        used.push(k)
    }
    cells[k].push(u)
    side[k].push(u)
}
export function buildGrid() {
    for (const k of used) {
        cells[k].length = 0
        cellsS[k].length = 0
        cellsE[k].length = 0
    }
    used.length = 0
    heroes.length = 0
    for (const s of GV.S.sold) {
        if (!s.dead) {
            put(s, cellsS)
        }
    }
    GV.warOn = {}
    for (const e of GV.S.en) {
        if (!e.dead) {
            put(e, cellsE)
            if (e.mode === 'war') {
                GV.warOn[e.foe] = 1
            }
            if (e.type === 'hero') {
                heroes.push(e)
            }
        }
    }
}
/** The grid cells in use and their units, for a snapshot (snapshot.ts). */
export const gridCells = () => used.map((k) => [k, cells[k]] as [number, any[]])
/** Put back the grid of a snapshot. */
export function setGridCells(l: [number, any[]][]) {
    for (const k of used) {
        cells[k].length = 0
        cellsS[k].length = 0
        cellsE[k].length = 0
    }
    used.length = 0
    heroes.length = 0
    for (const [k, us] of l) {
        used.push(k)
        for (const u of us) {
            cells[k].push(u)
            if (u.side) {
                cellsE[k].push(u)
                if (u.type === 'hero') {
                    heroes.push(u)
                }
            } else {
                cellsS[k].push(u)
            }
        }
    }
}
export function eachNear(x?, y?, r?, fn?) {
    eachIn(cells, x, y, r, fn)
}
function eachIn(grid?, x?, y?, r?, fn?) {
    const x0 = cellXY(x - r),
        x1 = cellXY(x + r),
        y0 = cellXY(y - r),
        y1 = cellXY(y + r)
    const r2 = r * r
    for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
            const c = grid[cx + cy * BW]
            for (let k = 0; k < c.length; k++) {
                const o = c[k],
                    dx = o.x - x,
                    dy = o.y - y
                if (dx * dx + dy * dy <= r2 && !o.dead) {
                    fn(o)
                }
            }
        }
    }
}
/* Two units that fight each other: a human's soldiers and anyone else (the
   soldiers of another human too), or two lords at war. */
export function hostile(a?, b?) {
    if (a.side !== b.side) {
        return true
    }
    if (!a.side) {
        return a.o !== b.o
    }
    if (a.fac === b.fac) {
        return false
    }
    return (
        (a.mode === 'war' && a.foe === b.fac) ||
        (b.mode === 'war' && b.foe === a.fac)
    )
}
/** More than one human: the humans fight each other (MULTIPLAYER.md, phase 2
    step 1c). */
export const pvp = () => GV.S.pl.length > 1
/* The lists of foesOf, made once a tick. */
let foeS = null,
    foeTn = -1
const foeL = new Map<number, any[]>()
/** The units that human o's soldiers and towers fight: the lords' and bandits'
    units, and with more than one human the soldiers of the others. A unit of
    a lord has `side` 1, a soldier has none. Alone, this is `GV.S.en` itself. */
export function foesOf(o: number): any[] {
    if (!pvp()) {
        return GV.S.en
    }
    if (foeS !== GV.S || foeTn !== GV.S.tn) {
        foeS = GV.S
        foeTn = GV.S.tn
        foeL.clear()
    }
    let l = foeL.get(o)
    if (!l) {
        l = GV.S.en.concat(GV.S.sold.filter((s?) => s.o !== o && !s.dead))
        foeL.set(o, l)
    }
    return l
}
/** A soldier of another human within r of (x, y), for human o. */
export function foeSoldNear(o: number, x: number, y: number, r: number) {
    let hit = false
    eachNear(x, y, r, (u?) => {
        if (!u.side && u.o !== o) {
            hit = true
        }
    })
    return hit
}
export const ARMOURED = { brute: 1, hero: 1, ram: 1 }
const ENGINES = { ram: 1, catapult: 1, pram: 1, pcat: 1 }
/* How much a unit counts when its side sizes up a fight. */
function weight(u?) {
    const k = u.side ? u.type : u.kind
    if (k === 'scout' || u.rout > 0) {
        return 0
    }
    if (ENGINES[k] || k === 'ladder') {
        return 0.3
    }
    return k === 'hero'
        ? 3
        : k === 'captain'
          ? 2
          : k === 'brute' || k === 'knight' || k === 'shield'
            ? 1.6
            : 1
}
/* Engines, scouts, castle guards, the captain and champions never lose heart. */
export function noMorale(u?) {
    const k = u.side ? u.type : u.kind
    return (
        !!ENGINES[k] ||
        k === 'scout' ||
        k === 'captain' ||
        k === 'hero' ||
        k === 'ladder' ||
        u.mode === 'guard'
    )
}
export const MOR_BREAK = 15
GV.routToast = 0
export function startRout(u?) {
    if (u.rout > 0 || noMorale(u) || u.dead) {
        return
    }
    u.rout = 6 + rnd() * 2.5
    u.path = null
    u.next = null
    u.tg = null
    u.tk = u.tk === 'near' ? null : u.tk
    if (u.ri) {
        u.ri = 0
    }
    u.mor = 0
    if (!u.side && u.o === GV.me && GV.S.t > GV.routToast) {
        GV.routToast = GV.S.t + 40
        note('Some of your soldiers lose heart and fall back.')
    }
}
/* A blow to morale for one side near (x, y), when a comrade or a leader falls.
   fac: the lord, or for the soldiers (side 0) the human who owns them. */
export function shock(x?, y?, side?, fac?, amt?, r?) {
    eachNear(x, y, r, (o?) => {
        if (o.side !== side || (side ? o.fac : o.o) !== fac || noMorale(o)) {
            return
        }
        o.mor = (o.mor === undefined ? 100 : o.mor) - amt
        if (o.mor < MOR_BREAK) {
            startRout(o)
        }
    })
}
/* High ground: hills lands, or a tile next to rocks. Archers and towers there reach further. */
export function highAt(x?, y?) {
    const tx = clampN(x),
        ty = clampN(y)
    if (GV.regs[reg[tx + ty * N]].type === 'hills') {
        return true
    }
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            if (inMap(tx + i, ty + j) && terrain[tx + i + (ty + j) * N] === 2) {
                return true
            }
        }
    }
    return false
}
export const inWood = (x?, y?) => terrain[clampN(x) + clampN(y) * N] === 1
/* The captain (yours) or a champion (a lord's) within 5 tiles, on the side of u. */
function leaderNear(u?) {
    const near = (o?) =>
        o !== u &&
        !o.dead &&
        (o.x - u.x) * (o.x - u.x) + (o.y - u.y) * (o.y - u.y) <= 25
    if (!u.side) {
        const c = captain(u.o)
        return !!c && near(c)
    }
    for (const h of heroes) {
        if (h.fac === u.fac && h.side === u.side && near(h)) {
            return true
        }
    }
    return false
}
/* Every half second: look around, gain or lose heart, and break when it runs out. */
export function moraleTick(u?, dt?, bannerAt?) {
    if (u.rout > 0) {
        u.rout -= dt
        if (u.rout <= 0) {
            u.rout = 0
            u.mor = 45
            u.path = null
            u.next = null
        }
        return
    }
    if (u.mt === undefined) {
        u.mt = rnd() * 0.5
    }
    if ((u.mt -= dt) > 0) {
        return
    }
    u.mt = 0.5
    u.hi = highAt(u.x, u.y) ? 1 : 0
    if (u.mor === undefined) {
        u.mor = 100
    }
    if (noMorale(u)) {
        return
    }
    let al = 0,
        fo = 0,
        lead = false
    // Foes first, from the grid of the other side. Most units most of the time
    // have none near, and then the weight of their friends does not matter.
    const foe = (o?) => {
        if (o !== u && hostile(u, o) && hyp(o.x - u.x, o.y - u.y) < 4.5) {
            fo += weight(o)
        }
    }
    if (u.side) {
        eachIn(cellsS, u.x, u.y, 5, foe)
        // Units of the lords fight each other only in a war (hostile).
        if (u.mode === 'war' || GV.warOn[u.fac]) {
            eachIn(cellsE, u.x, u.y, 5, foe)
        }
    } else {
        eachIn(cellsE, u.x, u.y, 5, foe)
        if (pvp()) {
            eachIn(cellsS, u.x, u.y, 5, foe)
        }
    }
    if (fo > 0) {
        eachNear(u.x, u.y, 5, (o?) => {
            if (o === u || hostile(u, o) || o.side !== u.side) {
                return
            }
            al += weight(o)
            if (
                (o.kind === 'captain' && o === captain(o.o)) ||
                (o.type === 'hero' && o.fac === u.fac)
            ) {
                lead = true
            }
        })
    } else {
        lead = leaderNear(u)
    }
    let d = 3
    if (fo > al * 1.4 + 1) {
        d -= 4 * Math.min(3, fo / (al + 1))
    }
    if (u.hp < u.max * 0.3) {
        d -= 3
    }
    if (lead) {
        d += 4
    }
    if (!u.side) {
        if (bannerAt && bannerAt(u)) {
            d += 3
        }
        if (ownedT(u.o, clampN(u.x), clampN(u.y))) {
            d += 2
        }
        if (player(u.o).cry > 0) {
            d += 12
        }
    }
    u.mor = Math.max(0, Math.min(100, u.mor + d * 0.5))
    if (u.mor < MOR_BREAK) {
        startRout(u)
    }
}
/* Attackers who strike a unit already busy with someone else, or from behind, hit harder.
   Shield-bearers turn to face every blow. */
export const FLANK = 1.3
export function flankMul(a?, t?) {
    let m = 1
    if (t.rout > 0) {
        m = FLANK
    } else if (
        t.lastA &&
        t.lastA !== a &&
        !t.lastA.dead &&
        GV.S.t - t.lastAT < 1.2
    ) {
        m = FLANK
    } else if ((a.x - a.y - (t.x - t.y)) * (t.face || 1) < -0.25) {
        m = FLANK
    }
    if (t.kind === 'shield' && !(t.rout > 0)) {
        m = 1
    }
    t.lastA = a
    t.lastAT = GV.S.t
    return m
}
/* A shield-bearer close by catches arrows meant for archers. */
export function shieldCover(s?) {
    let c = false
    eachNear(s.x, s.y, 1.7, (o?) => {
        if (
            !o.side &&
            o.o === s.o &&
            o.kind === 'shield' &&
            o !== s &&
            !(o.rout > 0)
        ) {
            c = true
        }
    })
    return c
}
/* Run from the fight toward (hx, hy), sliding round anything in the way. */
export function fleeStep(u?, hx?, hy?, dt?, sp?) {
    const dx = hx - u.x,
        dy = hy - u.y,
        d = hyp(dx, dy)
    if (d < 0.6) {
        u.moving = false
        return
    }
    const tx = clampN(u.x),
        ty = clampN(u.y)
    if (terrain[tx + ty * N] === 3) {
        sp *= 0.45
    } else if (terrain[tx + ty * N] === 1) {
        sp *= 0.7
    }
    const a0 = Math.atan2(dy, dx),
        st = sp * dt
    for (const off of [0, 0.7, -0.7, 1.4, -1.4]) {
        const a = a0 + off,
            nx = u.x + Math.cos(a) * st,
            ny = u.y + Math.sin(a) * st,
            cx = clampN(nx),
            cy = clampN(ny)
        if (!inMap(cx, cy) || terrain[cx + cy * N] >= 4) {
            continue
        }
        const b = bAt(cx, cy)
        if (
            b &&
            b !== bAt(tx, ty) &&
            (!DEF[b.t].walk || (u.side && isHuman(b.o) && b.t === 'gate'))
        ) {
            continue
        }
        u.x = nx
        u.y = ny
        u.walk += dt
        u.moving = true
        const sx = Math.cos(a) - Math.sin(a)
        if (Math.abs(sx) > 0.01) {
            u.face = sx > 0 ? 1 : -1
        }
        return
    }
    u.moving = false
}
