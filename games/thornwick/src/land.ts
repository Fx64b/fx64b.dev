import { DEF, DF, N, NN, WALLISH } from './config'
import { buildVeil } from './ground'
import { compass, note, toast } from './helpers'
import { spawnVillager } from './people'
import { inPlay, isHuman, isLord, me, ownKeep, resOf } from './player'
import {
    anyKnows,
    bailey,
    bmap,
    claim,
    knows,
    rebuildSites,
    reg,
    regAt,
    rivById,
} from './state'
import { GV } from './vars'
import { lordNews } from './world'

export function refreshOwn(quiet?) {
    GV.ownDirty = false
    for (const rg of GV.regs) {
        rg.owner = -1
    }
    for (const rv of GV.S.riv) {
        if (!rv.dead) {
            GV.regs[rv.r].owner = rv.id
        }
    }
    for (const P of inPlay()) {
        GV.regs[P.home].owner = P.id
    }
    for (const P of inPlay()) {
        for (const k in P.conq) {
            if (GV.regs[+k].owner === -1) {
                GV.regs[+k].owner = P.id
            }
        }
    }
    for (const b of GV.S.b) {
        if (b.t === 'outpost' && isHuman(b.o)) {
            const rg = regAt(b.x, b.y)
            if (rg.owner === -1) {
                rg.owner = b.o
            }
        }
    }
    for (const k in GV.S.rconq) {
        const rv = rivById(GV.S.rconq[k])
        if (rv && !rv.dead && GV.regs[+k] && GV.regs[+k].owner === -1) {
            GV.regs[+k].owner = rv.id
        }
    }
    for (const b of GV.S.b) {
        if (b.t === 'outpost' && isLord(b.o)) {
            const rv = rivById(b.o),
                rg = regAt(b.x, b.y)
            if (rv && !rv.dead && rg.owner === -1) {
                rg.owner = b.o
            }
        }
    }
    refreshClaims()
    for (const P of inPlay()) {
        for (const rg of GV.regs) {
            if (rg.owner === P.id) {
                P.disc[rg.id] = 1
                for (const a of rg.adj) {
                    P.disc[a] = 1
                }
            }
        }
    }
    const notes = []
    if (GV.S.scoutNote) {
        notes.push(GV.S.scoutNote)
        GV.S.scoutNote = ''
    }
    for (const rg of GV.regs) {
        const was = rg.disc
        rg.disc = !!me().disc[rg.id]
        if (rg.disc && !was && rg.poi && !quiet) {
            notes.push(
                POI[rg.poi].seen.replace(
                    '#',
                    compass(rg.sx - me().kx, rg.sy - me().ky)
                )
            )
        }
        if (isHuman(rg.owner) && rg.poi && !GV.S.loot[rg.id]) {
            GV.S.loot[rg.id] = 1
            if (rg.poi === 'ruins') {
                resOf(rg.owner).gold += 120
            }
            if (rg.poi === 'hamlet') {
                for (let i = 0; i < 4; i++) {
                    spawnVillager(rg.owner, false)
                }
            }
            if (!quiet && rg.owner === GV.me) {
                notes.push(POI[rg.poi].won)
            }
        }
    }
    // Each circle of standing stones a player holds adds to their soldiers' damage.
    const stones = {}
    for (const rg of GV.regs) {
        if (isHuman(rg.owner) && rg.poi === 'stones') {
            stones[rg.owner] = (stones[rg.owner] || 0) + 1
        }
    }
    GV.bless = {}
    for (const o in stones) {
        GV.bless[o] = 1 + 0.12 * stones[o]
    }
    for (const rv of GV.S.riv) {
        // A lord who rose later is named the first time their land is found.
        // Any human who finds the land wakes the lord; the news is for the
        // viewer only when they know it too.
        let news = false
        const seen = knows(GV.me, rv.r)
        if (rv.nw && !rv.ann && !rv.dead && anyKnows(rv.r)) {
            rv.ann = 1
            news = !quiet && seen
            if (news) {
                notes.push([
                    'A new lord rules the land to the ' +
                        compass(rv.kx - me().kx, rv.ky - me().ky) +
                        ': ' +
                        rv.name +
                        '.',
                    lordNews(rv),
                ])
            }
        }
        if (!rv.awake && !rv.dead && anyKnows(rv.r)) {
            rv.awake = true
            // The first lords keep the time of their first raid (state.ts newGame):
            // lord 1 alone, one lord for each human on a ring.
            if (rv.id > GV.S.pl.length) {
                rv.atkIn = 100 * DF().atk
            }
            if (!quiet && !news && seen) {
                notes.push(
                    rv.name +
                        ' has noticed your banners. A new rival enters the war.'
                )
            }
        }
    }
    if (notes.length) {
        // All news goes to the log; the card shows only the last, most important one.
        const last = notes.pop()
        for (const n of notes) {
            note(n)
        }
        if (Array.isArray(last)) {
            toast(last[0], { log: last[1] })
        } else {
            toast(last)
        }
    }
    rebuildSites()
    // Who owns the land does not change the raiders' paths, only the village's.
    GV.pathsDirty = true
    GV.flowLazy = true
    if (GV.vcv) {
        buildVeil()
    }
}
/* How far (in tiles) a building claims the wild land round it. Costly buildings
   reach further, and each keep upgrade adds a tile: a 25-wood cottage claims 1
   tile, a stone tower 2, a mangonel 3; at the Great keep each reaches 2 more. */
export function claimRadius(b?) {
    const c = DEF[b.t].cost
    if (!c || b.t === 'keep') {
        return 0
    }
    const v = Object.values<any>(c).reduce((a?, n?) => a + n, 0),
        base = v < 20 ? 0 : v < 50 ? 1 : v < 100 ? 2 : v < 200 ? 3 : 4
    return base ? base + (ownKeep(b.o) ? ownKeep(b.o).lvl - 1 : 0) : 0
}
/* A human's buildings on their own land claim the wild (unowned, discovered)
   tiles round them. Buildings that stand on claimed tiles claim nothing more,
   so the claim cannot creep across the map: outposts still take whole
   regions. Where two humans reach the same wild tile, the older building wins. */
export function refreshClaims() {
    claim.fill(0)
    for (const b of GV.S.b) {
        if (!isHuman(b.o) || b.dead) {
            continue
        }
        if (GV.regs[reg[b.x + b.y * N]].owner !== b.o) {
            continue
        }
        const r = claimRadius(b)
        if (!r) {
            continue
        }
        const rr = (r + 0.5) * (r + 0.5)
        for (let y = b.y - r; y < b.y + b.s + r; y++) {
            for (let x = b.x - r; x < b.x + b.s + r; x++) {
                if (x < 1 || y < 1 || x > N - 2 || y > N - 2) {
                    continue
                }
                // Distance to the nearest tile of the building.
                const dx = Math.max(0, b.x - x, x - (b.x + b.s - 1)),
                    dy = Math.max(0, b.y - y, y - (b.y + b.s - 1))
                if (dx * dx + dy * dy > rr) {
                    continue
                }
                const rg = GV.regs[reg[x + y * N]]
                const i = x + y * N
                if (rg.owner === -1 && !claim[i] && knows(b.o, rg.id)) {
                    claim[i] = b.o + 1
                }
            }
        }
    }
}
export const POI = {
    ruins: {
        name: 'Old ruins',
        seen: 'Crumbling ruins stand to the #. Claim the land to search them.',
        won: 'Your people search the old ruins and carry home 120 gold.',
        info: 'Claim this land to search the ruins for 120 gold.',
    },
    mine: {
        name: 'Old gold mine',
        seen: 'An old gold mine lies to the #. Claim the land to work it.',
        won: 'The old gold mine is yours. It will bring in gold steadily.',
        info: 'Claim this land and the mine brings in 4 gold every few seconds.',
    },
    stones: {
        name: 'Standing stones',
        seen: 'Your people speak of standing stones to the #, humming in the dark.',
        won: 'The standing stones are yours. Your soldiers fight harder under their watch.',
        info: 'Claim this land and your soldiers deal a little more damage, for each circle you hold.',
    },
    hamlet: {
        name: 'Abandoned hamlet',
        seen: 'An abandoned hamlet lies empty to the #.',
        won: 'Families return to the old hamlet and join Thornwick.',
        info: 'Claim this land and four settlers join you, with room for three more.',
    },
}
/** The number of regions owner o holds. */
export const ownedCount = (o: number) =>
    GV.regs.reduce((n?, rg?) => n + (rg.owner === o ? 1 : 0), 0)
/** What building t costs player o. An outpost costs more for each region held. */
export function costOf(t: string, o: number) {
    if (t === 'outpost') {
        return { wood: 40, stone: 20, gold: 25 * ownedCount(o) }
    }
    return DEF[t].cost
}
/*
 * The rings round each tile depend only on where your walls, towers and gates
 * stand. A signature of those (two sums, so the order of the list does not
 * matter) skips the work when none was built or lost since the last time.
 */
let baileySig = ''
let baileyS = null
let dq: Int32Array = null
export function computeBailey() {
    let n = 0,
        h1 = 0,
        h2 = 0
    for (const b of GV.S.b) {
        if (isHuman(b.o) && WALLISH[b.t]) {
            const k = b.x + b.y * N + b.s * NN
            n++
            h1 = (h1 + Math.imul(k, 0x9e3779b1)) | 0
            h2 = (h2 + Math.imul(k ^ (k >>> 7), 0x85ebca6b)) | 0
        }
    }
    const sig = n + ':' + h1 + ':' + h2
    if (baileyS === GV.S && sig === baileySig) {
        return
    }
    baileyS = GV.S
    baileySig = sig
    bailey.fill(255)
    dq = dq || new Int32Array(NN * 2 + 4)
    let h = NN,
        tl = NN
    const wc = (i?) => {
        const b = bmap[i]
        return b && isHuman(b.o) && WALLISH[b.t] ? 1 : 0
    }
    for (let k = 0; k < N; k++) {
        for (const i of [k, k + (N - 1) * N, k * N, N - 1 + k * N]) {
            if (bailey[i] === 255) {
                bailey[i] = 0
                dq[tl++] = i
            }
        }
    }
    while (h < tl) {
        const m = dq[h++],
            x = m % N,
            y = (m / N) | 0,
            d = bailey[m]
        for (let k = 0; k < 4; k++) {
            const nx = x + +(k === 0) - +(k === 1),
                ny = y + +(k === 2) - +(k === 3)
            if (nx < 0 || ny < 0 || nx >= N || ny >= N) {
                continue
            }
            const n = nx + ny * N,
                c = d + wc(n)
            if (c < bailey[n]) {
                bailey[n] = c
                if (c === d && h > 0) {
                    dq[--h] = n
                } else {
                    dq[tl++] = n
                }
            }
        }
    }
}
export const baileyOf = (b?) =>
    WALLISH[b.t] ? 0 : Math.min(2, bailey[b.x + b.y * N])
