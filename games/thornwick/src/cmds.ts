/*
 * The handlers of the player commands (cmd.ts). Each gets the issuer o and
 * plain arguments: a building by its tile (x, y), a banner, region, lord or
 * traveller by its id. Each checks again that the command is good for o.
 */
import { bannerById, plantBanner, recallAll, removeBanner } from './army'
import { demolish, rebuildStone, tryPlace, upgradeKeep } from './build'
import { onCmd } from './cmd'
import { DEF } from './config'
import { TRADE_GOODS, closeRoute, openRoute, startResearch } from './eco'
import { pickEvent } from './events'
import { gwAct } from './greatwork'
import { note, toast } from './helpers'
import { keepFalls } from './lords'
import { UNITS, fireArrows, huntDown, sendScout, train, warCry } from './people'
import { player } from './player'
import { applyBoon } from './realm'
import { bAt, clampN, rivById } from './state'
import { isTool, placePieces, rowBuild, unpackPieces } from './tools'
import { hireKnight, sendOn } from './travel'
import { GV } from './vars'

const int = (v?) => (Number.isFinite(+v) ? Math.round(+v) : -1)
/* The building of player o at tile (x, y), or null. */
function own(o: number, a: any) {
    const b = bAt(int(a.x), int(a.y))
    return b && !b.dead && b.o === o ? b : null
}
const trav = (id?) =>
    (GV.trav || []).find((t?) => t.id === id && !t.gone) || null

onCmd('place', (o, a) =>
    typeof a.t === 'string' && !isTool(a.t)
        ? tryPlace(a.t, int(a.x), int(a.y), a.loud !== false, o, int(a.mv))
        : false
)
onCmd('pieces', (o, a) =>
    placePieces(o, int(a.x), int(a.y), a.q ? unpackPieces(a.t, a.q) : a.p)
)
onCmd('row', (o, a) => rowBuild(o, a.t, a.plan))
onCmd('upKeep', (o) => upgradeKeep(o))
onCmd('demo', (o, a) => {
    const b = own(o, a)
    if (b) {
        demolish(b)
    }
})
onCmd('train', (o, a) => {
    const b = own(o, a),
        units = b && DEF[b.t].units
    if (!units || (a.k && !units.includes(a.k))) {
        return
    }
    if (a.k) {
        b.trainKind = a.k
    }
    train(b, false, a.k || undefined)
})
onCmd('stance', (o, a) => {
    if (a.st === 'hold' || a.st === 'charge') {
        player(o).stance = a.st
    }
})
/* auto: a gate or bridge works by itself, a barracks recruits by itself. */
onCmd('gate', (o, a) => {
    const b = own(o, a)
    if (!b) {
        return
    }
    if (a.op === 'auto') {
        b.auto = !!a.v
    } else if (a.op === 'shut' && b.t === 'gate') {
        b.auto = false
        b.shut = !b.shut
        GV.flowDirty = true
    } else if (a.op === 'lift' && b.t === 'bridge') {
        b.auto = false
        b.up = !b.up
        GV.flowDirty = true
    }
})
onCmd('stone', (o, a) => {
    const b = own(o, a)
    if (b && (b.t === 'palisade' || b.t === 'house')) {
        return rebuildStone(b, !!a.all, o)
    }
})
onCmd('recall', (o) => {
    recallAll(o)
    note('The banners come down. Your soldiers return to their posts.')
})
onCmd('cry', (o) => warCry(o))
onCmd('fire', (o) => fireArrows(o))
onCmd('hunt', (o, a) => {
    const e = GV.S.en.find((e?) => e.id === a.id && !e.dead)
    const n = e ? huntDown(e, o) : 0
    toast(
        n
            ? n +
                  (n === 1 ? ' soldier rides' : ' soldiers ride') +
                  ' after the rider.'
            : 'You have no soldiers to send after him.'
    )
    return n
})
onCmd('scout', (o, a) => sendScout(int(a.rg), o))
/* A banner before the walls of a lord's castle or a bandit camp at (x, y). */
onCmd('siege', (o, a) => {
    const b = bAt(int(a.x), int(a.y))
    if (!b || b.dead || b.o === o) {
        return null
    }
    const bn = plantBanner(clampN(b.cx), clampN(b.cy + b.s), 0, o)
    if (bn) {
        const rv = rivById(b.o)
        note(
            'Banner ' +
                bn.id +
                ' flies before ' +
                (b.t === 'camp'
                    ? 'the bandit camp'
                    : 'the walls of ' + (rv ? rv.name : 'the castle')) +
                '. Its squad marches.'
        )
    }
    return bn ? bn.id : null
})
/* Banner orders: squad size, stance, engineers, taking it down. */
onCmd('bn', (o, a) => {
    const b = bannerById(o, int(a.id))
    if (!b) {
        return
    }
    const now = GV.S.sold.filter(
        (s?) =>
            s.o === o &&
            s.sq === b.id &&
            s.kind !== 'captain' &&
            s.kind !== 'eng' &&
            !UNITS[s.kind].siege
    ).length
    switch (a.op) {
        case 'less':
            b.n = Math.max(
                1,
                (b.n === null || b.n === undefined ? now : b.n) - 1
            )
            break
        case 'more':
            b.n = (b.n === null || b.n === undefined ? now : b.n) + 1
            break
        case 'auto':
            b.n = null
            break
        case 'st':
            b.st = a.arg === 'hold' ? 'hold' : 'charge'
            break
        case 'eng':
            b.eng = a.arg === 'tunnel' ? 'tunnel' : 'tower'
            break
        case 'rm':
            removeBanner(b.id, o)
            note('Banner ' + b.id + ' is taken down. Its squad returns home.')
            break
    }
    GV.sqCd = 0
})
onCmd('off', (o, a) => {
    const b = own(o, a)
    if (b) {
        b.off = !a.v
        GV.jobCd = 0
    }
})
onCmd('mk', (o, a) => {
    const b = own(o, a)
    if (b && typeof a.v === 'string' && a.v.length < 20) {
        b.mk = a.v
    }
})
onCmd('rs', (o, a) => startResearch(a.id, o))
onCmd('route', (o, a) =>
    a.open ? openRoute(int(a.id), o) : closeRoute(int(a.id), o)
)
onCmd('routeGood', (o, a) => {
    const rt = player(o).trade.find((r?) => r.r === int(a.id))
    if (rt && (a.k === 's' || a.k === 'b') && TRADE_GOODS.includes(a.v)) {
        rt[a.k] = a.v
    }
})
onCmd('boon', (o, a) => applyBoon(a.id, o))
onCmd('event', (o, a) => pickEvent(int(a.i), o))
onCmd('knight', (o, a) => hireKnight(trav(a.id), o))
onCmd('sendOn', (o, a) => sendOn(trav(a.id), o))
onCmd('gw', (o, a) => gwAct('gw', own(o, a), o))
// A player who leaves a shared game gives up: the relay sends this for them.
onCmd('resign', (o) => {
    for (const Q of GV.S.pl) {
        GV.chron?.(player(o).name + ' left the realm.', Q.id)
    }
    keepFalls(o)
})
