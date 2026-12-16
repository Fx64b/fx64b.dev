/*
 * A hash of the simulation state. Peers in a multiplayer game compare it to
 * find a desync: two peers that ran the same ticks with the same commands
 * must have the same hash. Numbers are hashed bit for bit, so the smallest
 * difference shows.
 *
 * The hash covers GV.S, the regions, the tile maps and the cooldowns that the
 * simulation keeps in GV. It skips what only the picture uses.
 */
import { bailey, claim, flow, pathMap, terrain } from './state'
import { GV } from './vars'

/** Keys that only the picture uses: they change per frame or per viewer. */
const SKIP = new Set(['floats', 'drop', 'img', 'cv', 'spr'])
/** Cooldowns in GV that the simulation counts down in each tick. */
const GV_SIM = ['jobCd', 'trainCd', 'flowCd', 'gateCd', 'cntCd', 'sqCd', 'wCd']

const f64 = new Float64Array(1),
    u32 = new Uint32Array(f64.buffer)

class Hasher {
    h = 0x811c9dc5 | 0
    seen = new Map<object, number>()
    int(v: number) {
        this.h = Math.imul(this.h ^ (v | 0), 0x01000193)
    }
    num(v: number) {
        f64[0] = v
        this.int(u32[0])
        this.int(u32[1])
    }
    str(s: string) {
        this.int(s.length)
        for (let i = 0; i < s.length; i++) {
            this.int(s.charCodeAt(i))
        }
    }
    val(v: unknown) {
        switch (typeof v) {
            case 'number':
                this.int(1)
                this.num(v)
                return
            case 'string':
                this.int(2)
                this.str(v)
                return
            case 'boolean':
                this.int(v ? 3 : 4)
                return
            case 'undefined':
                this.int(5)
                return
            case 'function':
                this.int(6)
                return
        }
        if (v === null) {
            this.int(7)
            return
        }
        const o = v as object
        const ref = this.seen.get(o)
        if (ref !== undefined) {
            // A second path to an object hashes as a reference to the first.
            this.int(8)
            this.int(ref)
            return
        }
        this.seen.set(o, this.seen.size)
        if (ArrayBuffer.isView(o)) {
            const a = o as unknown as ArrayLike<number>
            this.int(9)
            this.int(a.length)
            for (let i = 0; i < a.length; i++) {
                this.num(a[i])
            }
        } else if (Array.isArray(o)) {
            this.int(10)
            this.int(o.length)
            for (const x of o) {
                this.val(x)
            }
        } else if (o instanceof Map) {
            this.int(11)
            for (const [k, x] of o) {
                this.val(k)
                this.val(x)
            }
        } else if (o instanceof Set) {
            this.int(12)
            for (const x of o) {
                this.val(x)
            }
        } else if (typeof HTMLElement !== 'undefined' && o instanceof Node) {
            this.int(13)
        } else {
            this.int(14)
            for (const k of Object.keys(o)) {
                if (SKIP.has(k)) {
                    continue
                }
                this.str(k)
                this.val((o as Record<string, unknown>)[k])
            }
        }
    }
}

/** The hash of each part of the state, and of all parts together. */
export function simHash(): Record<string, number> {
    const parts: Record<string, unknown> = {}
    for (const k of Object.keys(GV.S)) {
        if (!SKIP.has(k)) {
            parts['S.' + k] = GV.S[k]
        }
    }
    // rg.disc is the fog on the screen of the viewer, not shared state: each
    // peer has its own viewer. The fog of each player is in GV.S.pl[i].disc.
    parts.regs = GV.regs.map((rg) => {
        const r = { ...rg }
        delete r.disc
        return r
    })
    parts.cd = GV_SIM.map((k) => GV[k])
    parts.terrain = terrain
    parts.pathMap = pathMap
    parts.bailey = bailey
    parts.claim = claim
    parts.flow = flow
    // One hasher for all parts, so shared objects hash the same way each time.
    const H = new Hasher(),
        out: Record<string, number> = {}
    let all = 0x811c9dc5 | 0
    for (const k of Object.keys(parts)) {
        const before = H.h
        H.h = 0x811c9dc5 | 0
        H.val(parts[k])
        out[k] = H.h >>> 0
        all = Math.imul(all ^ H.h, 0x01000193)
        H.h = before
    }
    out.all = all >>> 0
    return out
}
