import { plantBanner } from './army'
import { DEF, KEEP_POP, KEEP_UP, N, TIERS } from './config'
import { resetSite } from './eco'
import { gwPlaceErr } from './greatwork'
import {
    adjWater,
    afford,
    compass,
    gain,
    nope,
    note,
    pay,
    pop,
    puff,
    toast,
} from './helpers'
import { costOf } from './land'
import { removeB, setTerr } from './lords'
import { costText } from './people'
import {
    isHomeKeep,
    isHuman,
    isLord,
    me,
    ownKeep,
    player,
    resOf,
    soleHuman,
} from './player'
import {
    addB,
    bAt,
    baseTerr,
    bmap,
    inMap,
    knows,
    knowsAt,
    landOwner,
    ownedT,
    reg,
    regAt,
    rivById,
    terrain,
} from './state'
import { isTool, placeTool } from './tools'
import { buildCards } from './ui'
import { GV } from './vars'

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
/** Why player o cannot raise building t at x, y, or '' when they can. */
export function placeErr(t: string, x: number, y: number, o: number) {
    const ue = gwPlaceErr(t, o)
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
            if (player(o).out) {
                return 'Your keep has fallen. You can only watch.'
            }
            if (!knows(o, rg.id)) {
                return 'That land is unknown. Claim the regions next to it first.'
            }
            if (t === 'outpost') {
                if (rg.owner === o) {
                    return 'This land is already yours. Raise outposts on the dim land past your border.'
                }
                if (isLord(rg.owner)) {
                    return (
                        'That land belongs to ' +
                        rivById(rg.owner).name +
                        '. Take their keep to win it.'
                    )
                }
                if (isHuman(rg.owner)) {
                    return 'That land belongs to another player.'
                }
                let nearOwn = false
                for (let b = -3; b <= 3 && !nearOwn; b++) {
                    for (let a = -3; a <= 3; a++) {
                        if (ownedT(o, X + a, Y + b)) {
                            nearOwn = true
                            break
                        }
                    }
                }
                if (!nearOwn) {
                    return 'Too far from home. Raise the outpost within 3 tiles of your border.'
                }
            } else if (!ownedT(o, X, Y)) {
                return isLord(rg.owner)
                    ? 'That land belongs to ' + rivById(rg.owner).name + '.'
                    : isHuman(landOwner(X, Y))
                      ? 'That land belongs to another player.'
                      : 'That land is not yours yet. Raise an outpost there to claim it.'
            }
            if (bmap[k]) {
                const ob = bmap[k]
                if (!(
                    s === 1 &&
                    ob.o === o &&
                    UPG[t] &&
                    UPG[t].includes(ob.t)
                )) {
                    return 'Something is already built there.'
                }
                continue
            }
            if (d.onWater) {
                if (tr !== 3) {
                    return 'A drawbridge needs water under it.'
                }
            } else if (tr === 3) {
                return 'That is water. Lay a drawbridge to cross it.'
            } else if (tr === 1) {
                return 'Trees are in the way. Clear them with Remove.'
            } else if (tr === 2) {
                return 'Rocks are in the way. Clear them with Remove.'
            } else if (tr === 4) {
                return 'Old ruins stand here.'
            }
        }
    }
    if (d.water && !adjWater(x, y)) {
        return "A fisher's hut must touch water."
    }
    if (d.rock && !rockyAt(x, y)) {
        return 'An iron mine must touch rocks, or stand in hill country.'
    }
    return ''
}
export function removeAt(x?, y?, loud?, o = soleHuman()) {
    if (!inMap(x, y)) {
        return false
    }
    const i = x + y * N,
        b = bmap[i]
    if (b) {
        if (b.o !== o) {
            if (loud) {
                nope('Not yours to remove. Plant a war banner on it instead.')
            }
            return false
        }
        if (isHomeKeep(b)) {
            if (loud) {
                nope('The keep cannot be removed.')
            }
            return false
        }
        demolish(b)
        return true
    }
    if (x < 1 || y < 1 || x > N - 2 || y > N - 2 || !ownedT(o, x, y)) {
        return false
    }
    if (terrain[i] === 1) {
        resetSite(i)
        setTerr(x, y, 0, true)
        gain(o, 'wood', 4, x, y)
        puff(x, y, 5, '#6c9a4a')
        return true
    }
    if (terrain[i] === 2) {
        resetSite(i)
        setTerr(x, y, 0, true)
        gain(o, 'stone', 4, x, y)
        puff(x, y, 5, '#b5b4aa')
        return true
    }
    if (terrain[i] === 3) {
        if (baseTerr[i] === 3) {
            if (loud) {
                nope('A lake cannot be filled in. Bridge it instead.')
            }
            return false
        }
        setTerr(x, y, 0, true)
        puff(x, y, 5, '#9a7b52')
        return true
    }
    return false
}
/** Player o builds t at (x, y). t can also be 'flag' (a war banner; mv: the
    banner to move), 'remove', or a wall tool. loud: say why it cannot. */
export function tryPlace(t?, x?, y?, loud?, o = soleHuman(), mv = 0) {
    if (GV.S.over) {
        return false
    }
    if (isTool(t)) {
        return placeTool(t, x, y)
    }
    if (t === 'flag') {
        if (!inMap(x, y) || !knowsAt(o, x, y)) {
            if (loud) {
                nope('Your soldiers will not march into the unknown.')
            }
            return false
        }
        const bn = plantBanner(x, y, mv, o)
        if (!bn) {
            return false
        }
        const rg = regAt(x, y)
        note(
            isLord(rg.owner)
                ? 'Banner ' +
                      bn.id +
                      ' flies in the lands of ' +
                      rivById(rg.owner).name +
                      '. Its squad marches.'
                : isHuman(rg.owner) && rg.owner !== o
                  ? 'Banner ' +
                    bn.id +
                    " flies in another player's lands. Its squad marches."
                  : 'Banner ' + bn.id + ' is planted. Its squad gathers there.'
        )
        return true
    }
    if (t === 'remove') {
        return removeAt(x, y, loud, o)
    }
    const d = DEF[t]
    if (!d) {
        return false
    }
    if (d.tier > ownKeep(o).lvl) {
        if (loud) {
            nope(
                'Rebuild the keep as a ' +
                    TIERS[d.tier - 1].toLowerCase() +
                    ' to unlock this.'
            )
        }
        return false
    }
    const err = placeErr(t, x, y, o)
    if (err) {
        if (loud) {
            nope(err)
        }
        return false
    }
    const cost = costOf(t, o)
    if (!afford(o, cost)) {
        const r = Object.keys(cost).find((r?) => resOf(o)[r] < cost[r])
        nope('Not enough ' + r + ' for that.')
        return false
    }
    pay(o, cost)
    if (t === 'moat') {
        setTerr(x, y, 3, true)
        puff(x, y, 5, '#9a7b52')
    } else if (t === 'grove') {
        resetSite(x + y * N)
        setTerr(x, y, 1, true)
        puff(x, y, 4, '#6c9a4a')
    } else {
        const old = bmap[x + y * N]
        if (old && old.o === o) {
            removeB(old)
        }
        const b = addB(t, x, y, false, o)
        puff(b.cx, b.cy, b.s === 2 ? 14 : 7)
        if (t === 'outpost') {
            const rg = regAt(x, y)
            note(
                'The ' +
                    rg.type +
                    ' lands to the ' +
                    compass(rg.sx - me().kx, rg.sy - me().ky) +
                    ' are claimed for Thornwick.'
            )
        }
    }
    return true
}
export function upgradeKeep(o = soleHuman()) {
    const K = ownKeep(o)
    if (K.lvl >= 3) {
        return
    }
    const c = KEEP_UP[K.lvl - 1],
        need = KEEP_POP[K.lvl - 1]
    if (pop(K.o) < need) {
        nope('The keep needs ' + need + ' people before it can be rebuilt.')
        return
    }
    if (!afford(K.o, c)) {
        nope('Not enough stores to rebuild the keep.')
        return
    }
    pay(K.o, c)
    K.lvl++
    // A greater keep pushes the land your buildings claim further out.
    GV.ownDirty = true
    K.fire = 0
    const m = DEF.keep.hp[K.lvl - 1]
    K.hp += m - K.max
    K.max = m
    K.drop = 1
    puff(K.cx, K.cy, 20)
    toast(
        'The keep is now a ' +
            TIERS[K.lvl - 1].toLowerCase() +
            '. New buildings are open.' +
            (K.lvl === 3 ? ' The court moves here: the tax is doubled.' : ''),
        { tone: 'good' }
    )
    if (o === GV.me) {
        buildCards()
    }
    GV.chron?.(
        'The keep was rebuilt as a ' + TIERS[K.lvl - 1].toLowerCase() + '.',
        o
    )
}
export function demolish(b?) {
    if (isHomeKeep(b) || !isHuman(b.o)) {
        return
    }
    if (DEF[b.t].cost) {
        for (const [r, n] of Object.entries<any>(DEF[b.t].cost)) {
            resOf(b.o)[r] += Math.floor(n / 2)
        }
    }
    puff(b.cx, b.cy, 6)
    removeB(b)
}
export function palLine(b?) {
    const out = [b],
        seen = new Set([b])
    for (let i = 0; i < out.length; i++) {
        const c = out[i]
        for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ]) {
            const o = bAt(c.x + dx, c.y + dy)
            if (o && o.o === b.o && o.t === 'palisade' && !seen.has(o)) {
                seen.add(o)
                out.push(o)
            }
        }
    }
    return out
}
/** Player o rebuilds b (or the whole palisade line of b) in stone. Returns
    the new building. */
export function rebuildStone(b?, all?, o = soleHuman()) {
    if (!b || b.o !== o) {
        return null
    }
    const to = b.t === 'palisade' ? 'wall' : 'shouse'
    if (ownKeep(o).lvl < DEF[to].tier) {
        nope('Rebuild the keep in stone first.')
        return null
    }
    const list = all ? palLine(b) : [b],
        cost = {}
    for (const [r, n] of Object.entries<any>(DEF[to].cost)) {
        cost[r] = n * list.length
    }
    if (!afford(o, cost)) {
        nope('That needs ' + costText(cost) + '.')
        return null
    }
    pay(o, cost)
    let nb = null
    for (const p of list) {
        removeB(p)
        nb = addB(to, p.x, p.y, false, o)
        puff(p.x, p.y, 4)
    }
    note(
        list.length > 1
            ? list.length + ' sections of palisade are rebuilt in stone.'
            : 'Rebuilt in stone.'
    )
    return nb
}
