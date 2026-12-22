import {
    DAYLEN,
    DEF,
    DF,
    FIRST_RAID,
    LORDS,
    N,
    NN,
    OX,
    OY,
    SEASONLEN,
} from './config'
import { ecoInit } from './eco'
import { drawGroundAll } from './ground'
import { refreshOwn } from './land'
import { livingInit } from './livingworld'
import { rivalPlan, rivalStep } from './lords'
import { hsh } from './noise'
import { recomputePaths } from './path'
import { addSoldier, spawnVillager } from './people'
import { REALM_NAMES, isHuman, newPlayer, ownKeep, player } from './player'
import { rnd } from './rng'
import { GV, GV_SIM } from './vars'
import { closeUnopened, genWorld, lordCols, worldInit } from './world'

GV.S = undefined
// The owner id of the player who looks at this screen (player.ts, me()).
GV.me = 0
// The keep of each human player (player.ts, ownKeep()).
GV.keeps = {}
// The living captain of each player (player.ts, captain()).
GV.caps = {}
GV.flowDirty = true
GV.pathsDirty = true
GV.ownDirty = true
GV.speed = 1
GV.armed = null
GV.drag = null
GV.hover = null
GV.selected = null
GV.overOpen = false
GV.ladderToast = 0
GV.helpOpen = false
GV.jobCd = 0
GV.trainCd = 0
GV.flowCd = 0
GV.gateCd = 0
GV.cntCd = 0
GV.animT = 0
GV.lastInspect = ''
GV.lastEvent = ''
GV.tab = 0
GV.fireToast = 0
GV.curSeason = -1
GV.sqCd = 0
export const bmap = new Array(NN).fill(null)
export const terrain = new Uint8Array(NN),
    baseTerr = new Uint8Array(NN),
    pathMap = new Uint8Array(NN),
    reg = new Uint16Array(NN),
    bailey = new Uint8Array(NN)
export const flow = new Float32Array(NN)
GV.regs = []
GV.rivSpots = []
// Where the humans' keeps stand (world.ts genWorld).
GV.humanSpots = []
GV.trees = []
GV.rocks = []
GV.props = []
GV.parts = []
export const reduceMotion =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
export const inMap = (x?, y?) => x >= 0 && y >= 0 && x < N && y < N
export const bAt = (x?, y?) => (inMap(x, y) ? bmap[x + y * N] : null)
export const wx = (x?, y?) => OX + (x - y) * 16,
    wy = (x?, y?) => OY + (x + y) * 8
export const clampN = (v?) => Math.max(0, Math.min(N - 1, Math.round(v)))
export const tileI = (x?, y?) => clampN(x) + clampN(y) * N
export const regAt = (x?, y?) => GV.regs[reg[tileI(x, y)]]
/* Wild tiles that a human holds because one of their buildings stands near
   them (land.ts, refreshClaims): the owner id + 1 where claimed, 0 where not. */
export const claim = new Uint8Array(NN)
/** The owner of tile x, y: the owner of its region, or the human who claims
    the wild tile, or -1. The tile must be on the map. */
export const landOwner = (x: number, y: number) => {
    const i = x + y * N,
        o = GV.regs[reg[i]].owner
    return o === -1 ? claim[i] - 1 : o
}
/** Tile x, y is on the map and belongs to owner o. */
export const ownedT = (o: number, x: number, y: number) =>
    inMap(x, y) && landOwner(x, y) === o
/** The viewer can see tile x, y (the fog of war on screen). Only the UI and
    the render ask this: the simulation asks knows() for a given player. */
export const seenAt = (x?, y?) => regAt(x, y).disc
/** Player o has found region id. */
export const knows = (o: number, id: number) => !!player(o).disc[id]
/** Player o has found the region of tile x, y. */
export const knowsAt = (o: number, x?, y?) => knows(o, regAt(x, y).id)
/** Some human player has found region id. */
export const anyKnows = (id: number) => GV.S.pl.some((P) => !!P.disc[id])
export const fcol = (o?) => (o === 9 ? 10 : GV.fcm[o] || o)
export const season = () => ((GV.S.t / SEASONLEN) | 0) % 4
export function nightF() {
    const p = (GV.S.t % DAYLEN) / DAYLEN
    return p < 0.62
        ? 0
        : p < 0.68
          ? (p - 0.62) / 0.06
          : p < 0.95
            ? 1
            : (1 - p) / 0.05
}
export const isNight = () => nightF() > 0.5
export const rivById = (id?) => GV.S.riv.find((r?) => r.id === id)
/** A new id for a unit or traveller that a command can name (cmds.ts). */
export const nextId = () => (GV.S.nid = (GV.S.nid || 0) + 1)
export function applyTerrain() {
    terrain.set(baseTerr)
    for (const k in GV.S.tmod) {
        terrain[+k] = GV.S.tmod[k]
    }
    closeUnopened()
    rebuildProps()
}
export function rebuildProps() {
    GV.trees = []
    GV.rocks = []
    GV.props = []
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            addProp(x, y)
        }
    }
    rebuildSites()
}
/* The trees and rocks on the land of each human (owner id -> [x, y] list).
   A cache of the simulation: a snapshot must rebuild it (MULTIPLAYER.md). */
GV.myTrees = {}
GV.myRocks = {}
export const treesOf = (o: number) => GV.myTrees[o] || []
export const rocksOf = (o: number) => GV.myRocks[o] || []
/* The props of one tile, from its terrain, changed in place: a lord clears a
   tile every few seconds, and five filters of the whole lists each time cost
   more than the rest of the tick. */
export function refreshProp(x?, y?) {
    const at = (p?) => p[0] === x && p[1] === y,
        atP = (p?) => p.x === x && p.y === y
    const lists = [GV.trees, GV.rocks]
    for (const P of GV.S.pl) {
        if (GV.myTrees[P.id]) {
            lists.push(GV.myTrees[P.id])
        }
        if (GV.myRocks[P.id]) {
            lists.push(GV.myRocks[P.id])
        }
    }
    for (const L of lists) {
        for (let k = L.findIndex(at); k >= 0; k = L.findIndex(at)) {
            L.splice(k, 1)
        }
    }
    const P = GV.props,
        n = P.length
    for (let k = P.findIndex(atP); k >= 0; k = P.findIndex(atP)) {
        P.splice(k, 1)
    }
    const gone = n - P.length,
        nt = GV.trees.length,
        nr = GV.rocks.length
    addProp(x, y)
    const o = landOwner(x, y)
    if (isHuman(o)) {
        if (GV.trees.length > nt) {
            ;(GV.myTrees[o] = GV.myTrees[o] || []).push(GV.trees[nt])
        }
        if (GV.rocks.length > nr) {
            ;(GV.myRocks[o] = GV.myRocks[o] || []).push(GV.rocks[nr])
        }
    }
    // The renderer files the props anew when the list or its length changes
    // (render.ts, propCells): a prop swapped for another needs a new list.
    if (gone > 0 && P.length === n) {
        GV.props = P.slice()
    }
}
/* The prop of one tile from its terrain: a tree, a rock or a point of interest. */
function addProp(x?, y?) {
    const t = terrain[x + y * N]
    if (t === 1) {
        GV.trees.push([x, y])
        GV.props.push({
            x,
            y,
            k: 1,
            v: (hsh(x, y, GV.S.seed) * 4) | 0,
            ox: Math.round((hsh(x, y, 5) - 0.5) * 8),
            oy: Math.round((hsh(x, y, 6) - 0.5) * 4),
        })
    } else if (t === 2) {
        GV.rocks.push([x, y])
        GV.props.push({
            x,
            y,
            k: 2,
            v: (hsh(x, y, GV.S.seed) * 3) | 0,
            ox: 0,
            oy: 0,
        })
    } else if (t === 4) {
        GV.props.push({
            x,
            y,
            k: 4,
            v: 0,
            ox: 0,
            oy: 0,
            poi: GV.regs[reg[x + y * N]].poi || 'ruins',
        })
    }
}
/*
 * The props of land that has just opened: the tiles of the regions in `ids`,
 * in a rectangle. Those tiles were VOID and had no props, and open land does
 * not change when more land opens, so no list needs a filter.
 */
export function openProps(x0?, y0?, x1?, y1?, ids?: Set<number>) {
    const nt = GV.trees.length,
        nr = GV.rocks.length
    for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++) {
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
            if (ids.has(reg[x + y * N])) {
                addProp(x, y)
            }
        }
    }
    for (let k = nt; k < GV.trees.length; k++) {
        const p = GV.trees[k],
            o = landOwner(p[0], p[1])
        if (isHuman(o)) {
            ;(GV.myTrees[o] = GV.myTrees[o] || []).push(p)
        }
    }
    for (let k = nr; k < GV.rocks.length; k++) {
        const p = GV.rocks[k],
            o = landOwner(p[0], p[1])
        if (isHuman(o)) {
            ;(GV.myRocks[o] = GV.myRocks[o] || []).push(p)
        }
    }
}
export function rebuildSites() {
    GV.myTrees = {}
    GV.myRocks = {}
    for (const P of GV.S.pl) {
        GV.myTrees[P.id] = GV.trees.filter((p?) => ownedT(P.id, p[0], p[1]))
        GV.myRocks[P.id] = GV.rocks.filter((p?) => ownedT(P.id, p[0], p[1]))
    }
}
/** A new realm. The seed fixes the land and the simulation's random numbers.
    ids are the owner ids of the human players (MULTIPLAYER.md). */
export function blank(seed = (Math.random() * 1e9) | 0, ids: number[] = [0]) {
    const s = {
        seed,
        // The simulation's random number state (rng.ts): rngS is the state,
        // rngN the number of draws.
        rngS: seed,
        rngN: 0,
        // The number of the last tick (sim.ts).
        tn: 0,
        // The human players (player.ts).
        pl: ids.map((id, k) =>
            newPlayer(id, undefined, undefined, undefined, REALM_NAMES[k])
        ),
        /** The human who won the realm, or -1. */
        winner: -1,
        b: [],
        vill: [],
        sold: [],
        en: [],
        shots: [],
        floats: [],
        tmod: {},
        riv: [],
        loot: {},
        scoutNote: '',
        mineCd: 8,
        t: 0,
        over: false,
        won: false,
        diff: 2,
        rconq: {},
    }
    ecoInit(s)
    livingInit(s)
    worldInit(s)
    return s
}
/** Raise building t of owner o at x, y. */
export function addB(
    t: string,
    x: number,
    y: number,
    quiet: boolean,
    o: number
) {
    const d = DEF[t],
        s = d.size || 1,
        hp = Array.isArray(d.hp) ? d.hp[0] : d.hp
    const b: any = {
        t,
        x,
        y,
        s,
        o,
        lvl: 1,
        hp,
        max: hp,
        cd: rnd(),
        auto: t !== 'stables' && t !== 'workshop',
        shut: false,
        up: false,
        oil: 0,
        ladder: 0,
        fire: 0,
        spread: 0,
        arch: null,
        w: 0,
        dead: false,
        hit: 0,
        v: (hsh(x, y, 91) * 2) | 0,
        drop: quiet ? 0 : 1,
        cx: x + (s - 1) / 2,
        cy: y + (s - 1) / 2,
        seed: hsh(x, y, 92),
        stw: 0,
        dig: 0,
    }
    GV.S.b.push(b)
    for (let j = 0; j < s; j++) {
        for (let i = 0; i < s; i++) {
            bmap[x + i + (y + j) * N] = b
        }
    }
    // The lords build all the time across a large world: their buildings update
    // the raiders' paths a few seconds later, in one go.
    if (isHuman(b.o)) {
        GV.flowDirty = GV.pathsDirty = true
    } else {
        GV.flowLazy = true
    }
    // Your buildings claim the wild land near them (land.ts, refreshClaims).
    if (t === 'outpost' || isHuman(b.o)) {
        GV.ownDirty = true
    }
    return b
}
export const kMul = (rv?) => 2 + 0.5 * rv.tier
/* Lord number k of the world's first lords, or (with o) a lord with this id, spot,
   profile (index into LORDS) and tier. */
export function makeRival(k?, o?) {
    o = o || {}
    const sp = o.sp || GV.rivSpots[k],
        lp = o.lp || k + 1,
        L = LORDS[lp]
    if (k < 0) {
        k = 3
    }
    return {
        id: o.id || k + 1,
        name: L.name,
        pers: L.pers,
        prof: L,
        lp,
        nw: o.nw ? 1 : 0,
        born: 0,
        ann: 0,
        deadT: 0,
        tier: o.tier || [1, 2, 2, 3, 3, 4, 4, 5][k],
        r: sp.r,
        kx: sp.kx,
        ky: sp.ky,
        awake: false,
        dead: false,
        wealth: 0,
        pi: 0,
        k: 0,
        atkIn: 300 + k * 45,
        truce: 0,
        out: false,
        q: [],
        scd: 0,
        bcd: 2,
        gcd: 5,
        nh: 0,
        nf: 0,
        nb: 0,
        nt: 0,
        ng: 1,
        pw: 0,
        keepB: null,
        plan: null,
        foe: null,
        nextFoe: null,
        ecd: 150 + k * 20,
        route: null,
        outT: 0,
        heroCd: 0,
        hp0: 0,
        heroFell: false,
        atkDir: null,
        wp: null,
        scoutOut: false,
        broke: false,
        rcd: 0,
    }
}
export function newGame(seed?: number, ids?: number[], me?: number) {
    // The simulation state outside GV.S starts as on a new page: a peer that
    // played alone before must start a shared game like the others.
    for (const k of [...GV_SIM, 'fogCd']) {
        GV[k] = 0
    }
    GV.flowTick = undefined
    GV.foeBT = {}
    GV.foeBAt = -1
    GV.flowDirty = GV.pathsDirty = GV.ownDirty = true
    flow.fill(0)
    GV.S = blank(seed, ids)
    // The player on this screen: each peer of a shared game has its own. Set
    // before the land is drawn, so that the fog shown is that player's.
    GV.me = me ?? GV.S.pl[0].id
    GV.S.diff = GV.nextDiff
    bmap.fill(null)
    genWorld(GV.S.seed, GV.S.pl.length)
    applyTerrain()
    GV.parts = []
    GV.caps = {}
    GV.keeps = {}
    // Each human takes a keep spot of genWorld: one human the middle, more a
    // ring round it (MULTIPLAYER.md, phase 2 step 2).
    GV.S.pl.forEach((Q?, k?) => {
        const sp = GV.humanSpots[k]
        Q.kx = sp.kx
        Q.ky = sp.ky
        Q.home = sp.r
    })
    for (const Q of GV.S.pl) {
        GV.keeps[Q.id] = addB('keep', Q.kx, Q.ky, true, Q.id)
    }
    for (let k = 0; k < GV.rivSpots.length; k++) {
        const rv = makeRival(k)
        GV.S.riv.push(rv)
        rv.keepB = addB('keep', rv.kx, rv.ky, true, rv.id)
        rv.keepB.max = rv.keepB.hp = Math.round(rv.keepB.max * kMul(rv))
        rv.plan = rivalPlan(rv)
        for (let n = 0; n < 400; n++) {
            const res = rivalStep(rv, true)
            if (res === rv.tier || res === false) {
                break
            }
        }
    }
    for (const Q of GV.S.pl) {
        Q.disc[Q.home] = 1
    }
    // The first raid: alone, from the nearest lord; on a ring, each human from
    // the lord on its left, so that all start alike.
    GV.S.pl.forEach((Q?, k?) => {
        const rv = GV.S.riv[k]
        Q.disc[rv.r] = 1
        rv.atkIn = FIRST_RAID * DF().first
        rv.nextFoe = Q.id
    })
    lordCols()
    refreshOwn(true)
    for (const Q of GV.S.pl) {
        for (let i = 0; i < 6; i++) {
            spawnVillager(Q.id, true)
        }
    }
    for (const Q of GV.S.pl) {
        addSoldier(ownKeep(Q.id), Q.kx + 0.5, Q.ky + 2.6, 'captain')
    }
    GV.selected = null
    GV.armed = null
    GV.curSeason = -1
    pathMap.fill(0)
    recomputePaths(true)
    drawGroundAll()
}
