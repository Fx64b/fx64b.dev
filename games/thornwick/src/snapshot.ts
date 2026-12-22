/*
 * A snapshot of the whole simulation: everything a peer needs to go on from
 * a tick as if it had run all the ticks before (MULTIPLAYER.md, snapshot
 * step). A peer that joins late, or that is out of step, loads the snapshot
 * of another peer instead of running the whole game again.
 *
 * The state is a graph: a building is in GV.S.b, in the tile map and in the
 * order of a soldier. The encoder keeps each object once and writes a
 * reference for each later path to it, so the loaded graph has the same
 * shape. It also keeps what JSON loses: undefined, NaN, the infinities, -0,
 * holes in arrays, typed arrays, Maps and Sets. Objects of the fixed tables
 * (DEF, LORDS, ...) are written as a name, so the loaded state points at the
 * same table objects.
 */
import { bannerFlows, setBannerFlows } from './army'
import { UPG } from './build'
import { gridCells, setGridCells } from './combat'
import { BUILD, DEF, DIFFS, LORDS, N, NN, RES, TIERS } from './config'
import { DEEDS } from './deeds'
import { CRAFT, RESEARCH, ROUTE_COST, SPEC, TRADE_GOODS } from './eco'
import { EVENTS } from './events'
import { GOODS } from './goods'
import { STAGES } from './greatwork'
import { drawGroundAll } from './ground'
import { POI } from './land'
import { LIVING_KINDS } from './livingworld'
import { flowsOf } from './path'
import { UNITS } from './people'
import { me } from './player'
import { BOONS } from './realm'
import {
    bailey,
    baseTerr,
    bmap,
    claim,
    flow,
    newGame,
    pathMap,
    rebuildProps,
    reg,
    terrain,
} from './state'
import { TALES } from './tales'
import { GV } from './vars'
import { lordCols } from './world'

/** The format of the snapshot. A peer refuses a snapshot of another format. */
export const SNAP_V = 1
/** The most bytes a packed snapshot may unpack to. */
const MAX_RAW = 48 << 20

/** The keys of GV that the simulation reads and writes (not the picture). */
export const SNAP_GV = [
    'acar',
    'bless',
    'caps',
    'cntCd',
    'curSeason',
    'flowCd',
    'flowDirty',
    'flowLazy',
    'flowTick',
    'foeBAt',
    'foeBT',
    'fogCd',
    'gateCd',
    'humanSpots',
    'jobCd',
    'keeps',
    'myRocks',
    'myTrees',
    'ownDirty',
    'pathsDirty',
    'rivSpots',
    'roads',
    'rocks',
    'sqCd',
    'trainCd',
    'trav',
    'tree0',
    'tree0T',
    'trees',
    'wArrows',
    'wCd',
    'warOn',
    'wb',
    'wild',
]
/** Keys that hold pictures (canvases, images): the loader draws them again. */
const SKIP = new Set(['img', 'cv', 'spr'])
/** Keys that only the picture uses, written as their start value: the text
    that floats up from a building, and the drop of a new building. Each
    peer animates them at its own frame rate. */
const VIEW: Record<string, () => unknown> = { floats: () => [], drop: () => 0 }

const TYPED: Record<string, any> = {
    U8: Uint8Array,
    U16: Uint16Array,
    I32: Int32Array,
    U32: Uint32Array,
    F32: Float32Array,
    F64: Float64Array,
}
const typedName = (o: object) => {
    for (const k in TYPED) {
        if (o instanceof TYPED[k]) {
            return k
        }
    }
    throw new Error('snapshot: unknown typed array')
}

/* The fixed tables: their objects are written by name, not by value. */
let consts: Map<object, string> | null = null,
    constByName: Map<string, object> | null = null
function tables(): Record<string, unknown> {
    return {
        BOONS,
        BUILD,
        CRAFT,
        DEEDS,
        DEF,
        DIFFS,
        EVENTS,
        GOODS,
        LIVING_KINDS,
        LORDS,
        POI,
        RES,
        RESEARCH,
        ROUTE_COST,
        SPEC,
        STAGES,
        TALES,
        TIERS,
        TRADE_GOODS,
        UNITS,
        UPG,
    }
}
function constMaps() {
    if (!consts) {
        consts = new Map()
        constByName = new Map()
        const walk = (v: unknown, name: string) => {
            if (!v || typeof v !== 'object' || consts.has(v)) {
                return
            }
            consts.set(v, name)
            constByName.set(name, v)
            for (const k of Object.keys(v)) {
                walk((v as any)[k], name + '/' + k)
            }
        }
        const t = tables()
        for (const k of Object.keys(t)) {
            walk(t[k], k)
        }
    }
    return { consts, constByName }
}

const b64 = (u: Uint8Array) => {
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) {
        s += String.fromCharCode.apply(
            null,
            u.subarray(i, i + 0x8000) as unknown as number[]
        )
    }
    return btoa(s)
}
const unb64 = (s: string) => {
    const bin = atob(s),
        u = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) {
        u[i] = bin.charCodeAt(i)
    }
    return u
}

/** Turn a value graph into a JSON value. The ids of objects are the order in
    which the encoder meets them, so the decoder finds them in the same order
    and the ids need no space. */
export function encode(
    root: unknown,
    skip?: (o: object, k: string) => boolean
): unknown {
    const ids = new Map<object, number>(),
        { consts } = constMaps()
    // The keys down to the value now, for the error of a value it cannot keep.
    const path: (string | number)[] = []
    const no = (what: string) =>
        new Error('snapshot: cannot keep a ' + what + ' at ' + path.join('.'))
    const enc = (v: unknown): unknown => {
        switch (typeof v) {
            case 'number':
                if (Number.isNaN(v)) {
                    return { $n: 'NaN' }
                }
                if (v === Infinity) {
                    return { $n: 'Inf' }
                }
                if (v === -Infinity) {
                    return { $n: '-Inf' }
                }
                if (Object.is(v, -0)) {
                    return { $n: '-0' }
                }
                return v
            case 'string':
            case 'boolean':
                return v
            case 'undefined':
                return { $u: 1 }
            case 'function':
            case 'symbol':
            case 'bigint':
                throw no(typeof v)
        }
        if (v === null) {
            return null
        }
        const o = v as object
        const c = consts.get(o)
        if (c !== undefined) {
            return { $c: c }
        }
        const id = ids.get(o)
        if (id !== undefined) {
            return { $r: id }
        }
        ids.set(o, ids.size)
        if (ArrayBuffer.isView(o)) {
            const a = o as unknown as Uint8Array
            return {
                $t: typedName(o),
                d: b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)),
            }
        }
        if (Array.isArray(o)) {
            const out = new Array(o.length)
            for (let i = 0; i < o.length; i++) {
                path.push(i)
                out[i] = i in o ? enc(o[i]) : { $h: 1 }
                path.pop()
            }
            return out
        }
        if (o instanceof Map) {
            const out = []
            for (const [k, x] of o) {
                out.push([enc(k), enc(x)])
            }
            return { $m: out }
        }
        if (o instanceof Set) {
            const out = []
            for (const x of o) {
                out.push(enc(x))
            }
            return { $s: out }
        }
        const pr = Object.getPrototypeOf(o)
        if (pr !== Object.prototype && pr !== null) {
            throw no(pr.constructor?.name || 'thing')
        }
        const out: Record<string, unknown> = {}
        for (const k of Object.keys(o)) {
            if (k.charCodeAt(0) === 36 || k === '__proto__') {
                throw new Error('snapshot: bad key ' + k)
            }
            if (SKIP.has(k) || (skip && skip(o, k))) {
                continue
            }
            path.push(k)
            out[k] = enc(
                Object.hasOwn(VIEW, k)
                    ? VIEW[k]()
                    : (o as Record<string, unknown>)[k]
            )
            path.pop()
        }
        return out
    }
    return enc(root)
}

/** Turn a JSON value of encode() back into the value graph. */
export function decode(root: unknown): unknown {
    const objs: unknown[] = [],
        { constByName } = constMaps()
    const dec = (v: unknown): unknown => {
        if (v === null || typeof v !== 'object') {
            return v
        }
        if (Array.isArray(v)) {
            const out = new Array(v.length)
            objs.push(out)
            for (let i = 0; i < v.length; i++) {
                const x = v[i]
                if (x && typeof x === 'object' && (x as any).$h === 1) {
                    continue
                }
                out[i] = dec(x)
            }
            return out
        }
        const t = v as Record<string, any>
        if ('$n' in t) {
            const n = { NaN: NaN, Inf: Infinity, '-Inf': -Infinity, '-0': -0 }[
                t.$n as string
            ]
            if (n === undefined) {
                throw new Error('snapshot: bad number')
            }
            return n
        }
        if ('$u' in t) {
            return undefined
        }
        if ('$c' in t) {
            const c = constByName.get(String(t.$c))
            if (!c) {
                throw new Error('snapshot: unknown table ' + t.$c)
            }
            return c
        }
        if ('$r' in t) {
            const r = t.$r
            if (!Number.isInteger(r) || r < 0 || r >= objs.length) {
                throw new Error('snapshot: bad reference')
            }
            return objs[r]
        }
        if ('$t' in t) {
            const T = TYPED[t.$t]
            if (!T || typeof t.d !== 'string') {
                throw new Error('snapshot: bad typed array')
            }
            const u = unb64(t.d),
                a = new T(u.buffer, 0, u.byteLength / T.BYTES_PER_ELEMENT)
            objs.push(a)
            return a
        }
        if ('$m' in t) {
            const m = new Map()
            objs.push(m)
            for (const [k, x] of t.$m) {
                m.set(dec(k), dec(x))
            }
            return m
        }
        if ('$s' in t) {
            const s = new Set()
            objs.push(s)
            for (const x of t.$s) {
                s.add(dec(x))
            }
            return s
        }
        const out: Record<string, unknown> = {}
        objs.push(out)
        for (const k of Object.keys(t)) {
            if (k === '__proto__' || k === 'constructor' || k[0] === '$') {
                throw new Error('snapshot: bad key ' + k)
            }
            out[k] = dec(t[k])
        }
        return out
    }
    return dec(root)
}

/** The state of the simulation now, as a JSON string. Take it between two
    ticks: a tick leaves no half-done work behind. */
export function takeSnapshot(): string {
    const S = GV.S,
        bm: [number, unknown][] = []
    for (let i = 0; i < NN; i++) {
        if (bmap[i]) {
            bm.push([i, bmap[i]])
        }
    }
    const gv: Record<string, unknown> = {}
    for (const k of SNAP_GV) {
        gv[k] = GV[k]
    }
    // rg.disc is the fog of the viewer: the loader works it out for its own.
    const regs = new Set<object>(GV.regs)
    return JSON.stringify({
        v: SNAP_V,
        n: N,
        seed: S.seed,
        ids: S.pl.map((P) => P.id),
        root: encode(
            {
                S,
                gv,
                regs: GV.regs,
                bmap: bm,
                terrain,
                // A new lord changes the base land (world.ts stampLord).
                baseTerr,
                pathMap,
                bailey,
                claim,
                flow,
                reg,
                flowsOf: [...flowsOf],
                banner: bannerFlows(),
                grid: gridCells(),
            },
            (o, k) => k === 'disc' && regs.has(o)
        ),
    })
}

/** Load a snapshot of takeSnapshot(). me is the player on this screen. The
    loaded game goes on from the tick of the snapshot. With game, the
    snapshot must be of that seed and those players. */
export function loadSnapshot(
    json: string,
    me0: number,
    game?: { seed: number; ids: number[] }
) {
    const top = JSON.parse(json)
    if (!top || top.v !== SNAP_V || top.n !== N) {
        throw new Error('snapshot: another format')
    }
    if (
        game &&
        (top.seed !== game.seed ||
            JSON.stringify(top.ids) !== JSON.stringify(game.ids))
    ) {
        throw new Error('snapshot: another game')
    }
    const r = decode(top.root) as Record<string, any>
    if (!r || !r.S || !Array.isArray(r.S.pl) || !Array.isArray(r.regs)) {
        throw new Error('snapshot: no state')
    }
    // A new game of the same seed draws the land that does not change (the
    // base terrain, the fixed pictures), then the snapshot goes over it.
    newGame(top.seed, top.ids, me0)
    GV.S = r.S
    for (const k of SNAP_GV) {
        GV[k] = r.gv[k]
    }
    GV.regs = r.regs
    const put = (a: any, b: any) => {
        if (!b || b.length !== a.length || b.constructor !== a.constructor) {
            throw new Error('snapshot: bad map')
        }
        a.set(b)
    }
    put(terrain, r.terrain)
    put(baseTerr, r.baseTerr)
    put(pathMap, r.pathMap)
    put(bailey, r.bailey)
    put(claim, r.claim)
    put(flow, r.flow)
    put(reg, r.reg)
    bmap.fill(null)
    for (const [i, b] of r.bmap) {
        if (!Number.isInteger(i) || i < 0 || i >= NN) {
            throw new Error('snapshot: bad tile')
        }
        bmap[i] = b
    }
    flowsOf.clear()
    for (const [k, f] of r.flowsOf) {
        flowsOf.set(k, f)
    }
    setBannerFlows(r.banner)
    setGridCells(r.grid)
    // What only the picture uses: drawn again from the loaded state.
    const sim = {
        trees: GV.trees,
        rocks: GV.rocks,
        myTrees: GV.myTrees,
        myRocks: GV.myRocks,
    }
    rebuildProps()
    Object.assign(GV, sim)
    for (const rg of GV.regs) {
        rg.disc = !!me().disc[rg.id]
    }
    GV.parts = []
    GV.selected = GV.armed = GV.hover = GV.drag = null
    lordCols()
    drawGroundAll()
}

/** Pack a snapshot string small for the network: gzip, then base64. */
export async function packSnapshot(s: string): Promise<string> {
    const cs = new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))
    return b64(new Uint8Array(await new Response(cs).arrayBuffer()))
}
/** Unpack packSnapshot(). Refuses more than MAX_RAW bytes. */
export async function unpackSnapshot(p: string): Promise<string> {
    const st = new Blob([unb64(p)])
        .stream()
        .pipeThrough(new DecompressionStream('gzip'))
    const rd = st.getReader(),
        parts: Uint8Array[] = []
    let n = 0
    for (;;) {
        const { done, value } = await rd.read()
        if (done) {
            break
        }
        n += value.length
        if (n > MAX_RAW) {
            await rd.cancel()
            throw new Error('snapshot: too large')
        }
        parts.push(value)
    }
    const all = new Uint8Array(n)
    let o = 0
    for (const p2 of parts) {
        all.set(p2, o)
        o += p2.length
    }
    return new TextDecoder().decode(all)
}
