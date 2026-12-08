import { plantBanner } from './army'
import { DEF, KEEP3_PERKS, KEEP_UP, KX, KY, N, TIERS } from './config'
import { resetSite } from './eco'
import { gwPlaceErr } from './greatwork'
import { adjWater, afford, compass, gain, pay, puff, toast } from './helpers'
import { costOf } from './land'
import { removeB, setTerr } from './lords'
import { hallNeeds } from './school'
import { castAt, isSpell } from './spells'
import {
    addB,
    baseTerr,
    bmap,
    inMap,
    ownedT,
    reg,
    regAt,
    rivById,
    seenAt,
    terrain,
} from './state'
import { isTool, placeTool } from './tools'
import { buildCards } from './ui'
import { GV } from './vars'
import { Z_CASTLE, Z_GROUNDS, hgt, ramp, zone } from './world'

export const UPG = {
    wall: ['palisade'],
    tower: ['palisade', 'wall'],
    gate: ['palisade', 'wall'],
    shouse: ['house'],
}
/** Rocks on or next to the tile, or hill country: where iron is found. */
export function rockyAt(x?, y?) {
    if (regAt(x, y).type === 'hills') {
        return true
    }
    for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
            if (inMap(x + a, y + b) && terrain[x + a + (y + b) * N] === 2) {
                return true
            }
        }
    }
    return false
}
/* What may stand on the high crag. */
const CRAG_OK = {
    astro: 1,
    divin: 1,
    owlery: 1,
    tower: 1,
    wall: 1,
    gate: 1,
    grand: 1,
    stairs: 1,
    banner: 1,
    brazier: 1,
    statue: 1,
    garden: 1,
    knight: 1,
    beacon: 1,
    ward: 1,
}
/* The rules of height: level ground, the dungeons and the crag, stairs where
   two levels meet, and the viaduct at castle height. */
function levelErr(t?, x?, y?, s?) {
    const d = DEF[t],
        h0 = hgt[x + y * N]
    for (let j = 0; j < s; j++) {
        for (let i = 0; i < s; i++) {
            const k = x + i + (y + j) * N
            if (hgt[k] !== h0 && t !== 'viaduct') {
                return 'The ground is not level there. Build on one level.'
            }
            if (ramp[k] && t !== 'stairs') {
                return 'The castle road climbs here. Keep it clear.'
            }
        }
    }
    if (h0 === 3 && !CRAG_OK[t]) {
        return 'Only towers fit on the high crag: the Astronomy Tower, Divination, owleries and plain towers, with the Grand Staircase up to them.'
    }
    if (d.high && h0 !== 3) {
        return d.name + ' must stand on the high crag behind the castle.'
    }
    if (d.low && h0 !== 2) {
        return d.name + ' must stand on the main castle level, not the crag.'
    }
    const nb = (f?) =>
        [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ].some(([a, b]) => f(x + a, y + b))
    if (t === 'stairs') {
        const meet = nb(
            (X?, Y?) =>
                inMap(X, Y) &&
                Math.abs(hgt[X + Y * N] - h0) === 1 &&
                Math.max(hgt[X + Y * N], h0) >= 2
        )
        if (!meet) {
            return 'Stairs go where a cliff meets the ground one level below.'
        }
    }
    if (t === 'grand') {
        let lo = false,
            hi = false
        for (let j = -1; j <= s; j++) {
            for (let i = -1; i <= s; i++) {
                const X = x + i,
                    Y = y + j
                if (inMap(X, Y) && (i < 0 || j < 0 || i >= s || j >= s)) {
                    const h = hgt[X + Y * N]
                    lo = lo || h === 2
                    hi = hi || h === 3
                }
            }
        }
        if (!(lo && (hi || h0 === 3))) {
            return 'The Grand Staircase must stand where the castle meets the crag.'
        }
    }
    if (t === 'viaduct') {
        const high = nb(
            (X?, Y?) =>
                inMap(X, Y) &&
                (hgt[X + Y * N] === 2 ||
                    (bmap[X + Y * N] && bmap[X + Y * N].t === 'viaduct'))
        )
        if (!high) {
            return 'A viaduct starts at the edge of the castle plateau, or at another piece of viaduct.'
        }
        if (h0 >= 2) {
            return 'The viaduct runs out from the plateau, over lower land.'
        }
    }
    return ''
}
export function placeErr(t?, x?, y?) {
    const ue = gwPlaceErr(t)
    if (ue) {
        return ue
    }
    const d = DEF[t],
        s = d.size || 1
    for (let j = 0; j < s; j++) {
        for (let i = 0; i < s; i++) {
            const X = x + i,
                Y = y + j
            if (X < 1 || Y < 1 || X > N - 2 || Y > N - 2) {
                return 'Leave the map edge clear.'
            }
            const k = X + Y * N,
                tr = terrain[k],
                rg = GV.regs[reg[k]]
            if (!rg.disc) {
                return 'That land is unknown. Claim the regions next to it first.'
            }
            const z = zone[k]
            if (d.zone === 'castle' && z !== Z_CASTLE) {
                return 'Castle buildings stand on the castle plateau.'
            }
            if (d.zone === 'grounds' && z !== Z_GROUNDS) {
                return 'This belongs on the school grounds, round the castle.'
            }
            if (d.zone !== 'castle' && !FREE[t] && z === Z_CASTLE) {
                return 'The plateau is for the castle. Build this lower down.'
            }
            if (t === 'hut' && rg.owner === 0) {
                // A hut may stand on your own land too: it claims nothing new.
            } else if (t === 'outpost' || t === 'hut') {
                if (rg.owner > 0) {
                    return (
                        'That land belongs to ' +
                        rivById(rg.owner).name +
                        '. Take their keep to win it.'
                    )
                }
                let nearOwn = false
                for (let b = -3; b <= 3 && !nearOwn; b++) {
                    for (let a = -3; a <= 3; a++) {
                        if (ownedT(X + a, Y + b)) {
                            nearOwn = true
                            break
                        }
                    }
                }
                if (!nearOwn) {
                    return 'Too far from your land. Build the hut within 3 tiles of your border.'
                }
            } else if (rg.owner !== 0) {
                return rg.owner > 0
                    ? 'That land belongs to ' + rivById(rg.owner).name + '.'
                    : "That land is not yours yet. Build a gamekeeper's hut there to claim it."
            }
            if (bmap[k]) {
                const ob = bmap[k]
                if (!(
                    s === 1 &&
                    ob.o === 0 &&
                    UPG[t] &&
                    UPG[t].includes(ob.t)
                )) {
                    return 'Something is already built there.'
                }
                continue
            }
            if (d.onWater) {
                if (tr !== 3) {
                    return 'A bridge needs water under it.'
                }
            } else if (tr === 3 && !d.span) {
                return 'That is water. Lay a bridge to cross it.'
            } else if (tr === 1) {
                return 'Trees are in the way. Clear them with Remove.'
            } else if (tr === 2) {
                return 'Rocks are in the way. Clear them with Remove.'
            } else if (tr === 4) {
                return 'Old ruins stand here.'
            }
        }
    }
    const le = levelErr(t, x, y, s)
    if (le) {
        return le
    }
    if (d.water && !adjWater(x, y)) {
        return d.name + ' must touch water.'
    }
    if (d.unique && GV.S.b.some((b?) => b.t === t && b.o === 0 && !b.dead)) {
        return 'There can be only one ' + d.name + '.'
    }
    if (d.nextKeep && !touches(x, y, s, GV.keep)) {
        return d.name + ' must touch the Great Hall.'
    }
    if (d.rock && !rockyAt(x, y)) {
        return 'An iron mine must touch rocks, or stand in hill country.'
    }
    return ''
}
/* Buildings that may stand anywhere, the plateau too. */
const FREE = {
    stairs: 1,
    viaduct: 1,
    gate: 1,
    banner: 1,
    brazier: 1,
    garden: 1,
    statue: 1,
    beacon: 1,
    knight: 1,
    grove: 1,
    moat: 1,
    ward: 1,
}
/** True when the square of size s at (x, y) touches building b. */
export function touches(x?, y?, s?, b?) {
    return (
        x <= b.x + b.s &&
        x + s >= b.x &&
        y <= b.y + b.s &&
        y + s >= b.y &&
        !(x + s === b.x && y + s === b.y) &&
        !(x === b.x + b.s && y === b.y + b.s) &&
        !(x + s === b.x && y === b.y + b.s) &&
        !(x === b.x + b.s && y + s === b.y)
    )
}
export function removeAt(x?, y?, loud?) {
    if (!inMap(x, y)) {
        return false
    }
    const i = x + y * N,
        b = bmap[i]
    if (b) {
        if (b.o !== 0) {
            if (loud) {
                toast(
                    'That is not yours to remove. Plant a war banner on it to send your army.'
                )
            }
            return false
        }
        if (b === GV.keep) {
            if (loud) {
                toast('The Great Hall cannot be removed.')
            }
            return false
        }
        demolish(b)
        return true
    }
    if (x < 1 || y < 1 || x > N - 2 || y > N - 2 || !ownedT(x, y)) {
        return false
    }
    if (terrain[i] === 1) {
        resetSite(i)
        setTerr(x, y, 0, true)
        gain('wood', 4, x, y)
        puff(x, y, 5, '#6c9a4a')
        return true
    }
    if (terrain[i] === 2) {
        resetSite(i)
        setTerr(x, y, 0, true)
        gain('stone', 4, x, y)
        puff(x, y, 5, '#b5b4aa')
        return true
    }
    if (terrain[i] === 3) {
        if (baseTerr[i] === 3) {
            if (loud) {
                toast('A lake cannot be filled in. Bridge it instead.')
            }
            return false
        }
        setTerr(x, y, 0, true)
        puff(x, y, 5, '#9a7b52')
        return true
    }
    return false
}
export function tryPlace(t?, x?, y?, loud?) {
    if (GV.S.over) {
        return false
    }
    if (isTool(t)) {
        return placeTool(t, x, y)
    }
    if (t === 'flag') {
        if (!inMap(x, y) || !seenAt(x, y)) {
            if (loud) {
                toast('Your soldiers will not march into the unknown.')
            }
            return false
        }
        const bn = plantBanner(x, y, GV.moveBn)
        GV.moveBn = 0
        GV.armed = null
        GV.hover = null
        if (!bn) {
            return false
        }
        const rg = regAt(x, y)
        toast(
            rg.owner > 0
                ? 'Banner ' +
                      bn.id +
                      ' flies in the lands of ' +
                      rivById(rg.owner).name +
                      '. Its squad marches.'
                : 'Banner ' + bn.id + ' is planted. Its squad gathers there.'
        )
        return true
    }
    if (t === 'remove') {
        return removeAt(x, y, loud)
    }
    if (isSpell(t)) {
        return castAt(t.slice(6), x, y, loud)
    }
    const d = DEF[t]
    if (d.tier > GV.keep.lvl) {
        if (loud) {
            toast(
                'Raise the Great Hall to the ' +
                    TIERS[d.tier - 1] +
                    ' to unlock this.'
            )
        }
        return false
    }
    const err = placeErr(t, x, y)
    if (err) {
        if (loud) {
            toast(err)
        }
        return false
    }
    const cost = costOf(t)
    if (!afford(cost)) {
        const r = Object.keys(cost).find((r?) => GV.S.res[r] < cost[r])
        toast('Not enough ' + r + ' for that.')
        return false
    }
    pay(cost)
    if (t === 'moat') {
        setTerr(x, y, 3, true)
        puff(x, y, 5, '#9a7b52')
    } else if (t === 'grove') {
        resetSite(x + y * N)
        setTerr(x, y, 1, true)
        puff(x, y, 4, '#6c9a4a')
    } else {
        const old = bmap[x + y * N]
        if (old && old.o === 0) {
            removeB(old)
        }
        const b = addB(t, x, y)
        puff(b.cx, b.cy, b.s === 2 ? 14 : 7)
        if (t === 'outpost' || t === 'hut') {
            const rg = regAt(x, y)
            if (rg.owner !== 0) {
                toast(
                    'The ' +
                        (rg.type === 'hills' ? 'mountain' : rg.type) +
                        ' land to the ' +
                        compass(rg.sx - KX, rg.sy - KY) +
                        ' is now part of the school grounds.'
                )
            }
        }
    }
    return true
}
export function upgradeKeep() {
    if (GV.keep.lvl >= 3) {
        return
    }
    const c = KEEP_UP[GV.keep.lvl - 1],
        miss = hallNeeds(GV.keep.lvl).filter((n?) => !n[0])
    if (miss.length) {
        toast(
            'The Great Hall still needs ' +
                miss.map((n?) => n[1]).join(' and ') +
                '.'
        )
        return
    }
    if (!afford(c)) {
        toast('Not enough stores to raise the Great Hall.')
        return
    }
    pay(c)
    GV.keep.lvl++
    GV.keep.fire = 0
    const m = DEF.keep.hp[GV.keep.lvl - 1]
    GV.keep.hp += m - GV.keep.max
    GV.keep.max = m
    GV.keep.drop = 1
    puff(GV.keep.cx, GV.keep.cy, 20)
    toast(
        'The Great Hall is now the ' +
            TIERS[GV.keep.lvl - 1] +
            '. New buildings are open.' +
            (GV.keep.lvl === 3 ? ' ' + KEEP3_PERKS : '')
    )
    buildCards()
    GV.chron?.('The school became the ' + TIERS[GV.keep.lvl - 1] + '.')
    if (GV.keep.lvl === 3) {
        GV.darkStart?.()
    }
}
export function demolish(b?) {
    if (b === GV.keep || b.o !== 0) {
        return
    }
    if (DEF[b.t].cost) {
        for (const [r, n] of Object.entries<any>(DEF[b.t].cost)) {
            GV.S.res[r] += Math.floor(n / 2)
        }
    }
    puff(b.cx, b.cy, 6)
    removeB(b)
}
