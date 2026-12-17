import { DEF, DF, HOME, KX, KY, N, NN, WALLISH } from './config'
import { buildVeil } from './ground'
import { compass, note, toast } from './helpers'
import { spawnVillager } from './people'
import { bailey, bmap, claim, rebuildSites, reg, regAt, rivById } from './state'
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
    GV.regs[HOME].owner = 0
    for (const k in GV.S.conq) {
        if (GV.regs[+k].owner === -1) {
            GV.regs[+k].owner = 0
        }
    }
    for (const b of GV.S.b) {
        if (b.t === 'outpost' && b.o === 0) {
            const rg = regAt(b.x, b.y)
            if (rg.owner === -1) {
                rg.owner = 0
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
        if (b.t === 'outpost' && b.o > 0 && b.o < 9) {
            const rv = rivById(b.o),
                rg = regAt(b.x, b.y)
            if (rv && !rv.dead && rg.owner === -1) {
                rg.owner = b.o
            }
        }
    }
    refreshClaims()
    for (const rg of GV.regs) {
        if (rg.owner === 0) {
            GV.S.disc[rg.id] = 1
            for (const a of rg.adj) {
                GV.S.disc[a] = 1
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
        rg.disc = !!GV.S.disc[rg.id]
        if (rg.disc && !was && rg.poi && !quiet) {
            notes.push(
                POI[rg.poi].seen.replace('#', compass(rg.sx - KX, rg.sy - KY))
            )
        }
        if (rg.owner === 0 && rg.poi && !GV.S.loot[rg.id]) {
            GV.S.loot[rg.id] = 1
            if (rg.poi === 'ruins') {
                GV.S.res.gold += 120
            }
            if (rg.poi === 'hamlet') {
                for (let i = 0; i < 4; i++) {
                    spawnVillager(false)
                }
            }
            if (!quiet) {
                notes.push(POI[rg.poi].won)
            }
        }
    }
    GV.blessMul =
        1 +
        0.12 *
            GV.regs.reduce(
                (n?, rg?) =>
                    n + (rg.owner === 0 && rg.poi === 'stones' ? 1 : 0),
                0
            )
    for (const rv of GV.S.riv) {
        // A lord who rose later is named the first time their land is found.
        let news = false
        if (rv.nw && !rv.ann && !rv.dead && GV.regs[rv.r].disc) {
            rv.ann = 1
            news = !quiet
            if (news) {
                notes.push([
                    'A new lord rules the land to the ' +
                        compass(rv.kx - KX, rv.ky - KY) +
                        ': ' +
                        rv.name +
                        '.',
                    lordNews(rv),
                ])
            }
        }
        if (!rv.awake && !rv.dead && GV.regs[rv.r].disc) {
            rv.awake = true
            if (rv.id > 1) {
                rv.atkIn = 100 * DF().atk
            }
            if (!quiet && !news) {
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
    return base ? base + (GV.keep ? GV.keep.lvl - 1 : 0) : 0
}
/* Your buildings on your own land claim the wild (unowned, discovered) tiles
   round them. Buildings that stand on claimed tiles claim nothing more, so the
   claim cannot creep across the map: outposts still take whole regions. */
export function refreshClaims() {
    claim.fill(0)
    for (const b of GV.S.b) {
        if (b.o !== 0 || b.dead) {
            continue
        }
        if (GV.regs[reg[b.x + b.y * N]].owner !== 0) {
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
                if (rg.owner === -1 && rg.disc) {
                    claim[x + y * N] = 1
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
export const ownedCount = () =>
    GV.regs.reduce((n?, rg?) => n + (rg.owner === 0 ? 1 : 0), 0)
export function costOf(t?) {
    if (t === 'outpost') {
        return { wood: 40, stone: 20, gold: 25 * ownedCount() }
    }
    return DEF[t].cost
}
/*
 * The rings round each tile depend only on where your walls, towers and gates
 * stand. A signature of those (two sums, so the order of the list does not
 * matter) skips the work when none was built or lost since the last time.
 */
let baileySig = ''
let dq: Int32Array = null
export function computeBailey() {
    let n = 0,
        h1 = 0,
        h2 = 0
    for (const b of GV.S.b) {
        if (b.o === 0 && WALLISH[b.t]) {
            const k = b.x + b.y * N + b.s * NN
            n++
            h1 = (h1 + Math.imul(k, 0x9e3779b1)) | 0
            h2 = (h2 + Math.imul(k ^ (k >>> 7), 0x85ebca6b)) | 0
        }
    }
    const sig = n + ':' + h1 + ':' + h2
    if (sig === baileySig) {
        return
    }
    baileySig = sig
    bailey.fill(255)
    dq = dq || new Int32Array(NN * 2 + 4)
    let h = NN,
        tl = NN
    const wc = (i?) => {
        const b = bmap[i]
        return b && b.o === 0 && WALLISH[b.t] ? 1 : 0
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
