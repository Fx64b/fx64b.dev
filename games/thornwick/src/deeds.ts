/*
 * Deeds: a chain of goals that leads from the first fields to the crown.
 * They fill the gap between "survive the next attack" and "take every keep",
 * and they point at the trades the Great keep needs (tools, cloth, 40 people).
 * Any deed counts as soon as it is done, in any order. The tracker shows the
 * first one still open; the Realm sheet lists them all.
 */
import { $, ICON } from './config'
import { amountText } from './goods'
import { pop, puff, toast } from './helpers'
import { inPlay, ownKeep, player, resOf, soleHuman } from './player'
import { GV } from './vars'

type Deed = {
    id: string
    name: string
    text: string
    reward: Record<string, number>
    // [what you have, what the deed needs]
    prog: (o: number) => [number, number]
}

/* What player o has, for the progress of a deed. */
const own = (o: number, t: string) =>
    GV.S.b.reduce((n, b) => n + (b.o === o && b.t === t && !b.dead ? 1 : 0), 0)
const has = (o: number, t: string) => (own(o, t) > 0 ? 1 : 0)
const store = (o: number, r: string) => Math.floor(resOf(o)[r] || 0)
const lands = (o: number) =>
    GV.regs.reduce((n, rg) => n + (rg.owner === o ? 1 : 0), 0)
const studied = (o: number) => Object.keys(player(o).tech).length

export const DEEDS: Deed[] = [
    {
        id: 'fields',
        name: 'First fields',
        text: 'Build a farm and a lumber camp.',
        reward: { wood: 40 },
        prog: (o) => [has(o, 'farm') + has(o, 'lumber'), 2],
    },
    {
        id: 'homes',
        name: 'A growing village',
        text: 'Have 16 people in Thornwick.',
        reward: { food: 50 },
        prog: (o) => [pop(o), 16],
    },
    {
        id: 'hold',
        name: 'Hold the keep',
        text: 'Beat back an attack.',
        reward: { gold: 40 },
        prog: (o) => [player(o).wave, 1],
    },
    {
        id: 'stone',
        name: 'Walls of stone',
        text: 'Rebuild the keep in stone.',
        reward: { stone: 80 },
        prog: (o) => [ownKeep(o).lvl >= 2 ? 1 : 0, 1],
    },
    {
        id: 'border',
        name: 'Beyond the border',
        text: 'Hold 3 lands. Raise outposts on the dim land past your border.',
        reward: { gold: 60 },
        prog: (o) => [lands(o), 3],
    },
    {
        id: 'iron',
        name: 'Iron and hammer',
        text: 'Have 10 tools in store. An iron mine digs ore and a blacksmith forges it.',
        reward: { gold: 60 },
        prog: (o) => [store(o, 'tools'), 10],
    },
    {
        id: 'ale',
        name: 'Ale and prayer',
        text: 'Build a tavern and a chapel.',
        reward: { gold: 60 },
        prog: (o) => [has(o, 'tavern') + has(o, 'chapel'), 2],
    },
    {
        id: 'loom',
        name: 'Wool and loom',
        text: 'Have 15 cloth in store. A sheep farm shears wool and a weaver makes cloth.',
        reward: { gold: 80 },
        prog: (o) => [store(o, 'cloth'), 15],
    },
    {
        id: 'learn',
        name: 'Learned men',
        text: 'Finish 2 studies at a scriptorium.',
        reward: { gold: 80 },
        prog: (o) => [studied(o), 2],
    },
    {
        id: 'town',
        name: 'A town',
        text: 'Have 40 people in Thornwick. The Great keep needs them.',
        reward: { wood: 120, stone: 120 },
        prog: (o) => [pop(o), 40],
    },
    {
        id: 'great',
        name: 'The Great keep',
        text: 'Rebuild the keep as a Great keep.',
        reward: { gold: 150, weapons: 20 },
        prog: (o) => [ownKeep(o).lvl >= 3 ? 1 : 0, 1],
    },
    {
        id: 'stone1',
        name: 'The first stone',
        text: 'Lay the footings of the great cathedral.',
        reward: { gold: 100 },
        prog: (o) => [
            GV.S.b.some((b) => b.o === o && b.t === 'cathedral' && !b.dead)
                ? 1
                : 0,
            1,
        ],
    },
    {
        id: 'six',
        name: 'Unbroken',
        text: 'Beat back 6 attacks.',
        reward: { gold: 150 },
        prog: (o) => [player(o).wave, 6],
    },
    {
        id: 'siege',
        name: 'Lay low a lord',
        text: 'Take the keep of a rival lord.',
        reward: { gold: 200 },
        prog: (o) => [player(o).taken, 1],
    },
    {
        id: 'crown',
        name: 'The crown',
        text: 'Take every rival keep once the realm has reached its full size, or finish the great cathedral.',
        reward: {},
        prog: (o) => [GV.S.won && GV.S.winner === o ? 1 : 0, 1],
    },
]

const rewardText = (r: Record<string, number>) =>
    Object.entries(r)
        .map(([k, n]) => amountText(k, n))
        .join(' and ')
const rewardHTML = (r: Record<string, number>) =>
    Object.entries(r)
        .map(
            ([k, n]) =>
                '<span class="c" title="' +
                k +
                '">' +
                (ICON[k] || '') +
                n +
                '</span>'
        )
        .join('')

export const deedsDone = (o: number) => player(o).deeds
export const nextDeed = (o: number) =>
    DEEDS.find((d) => !deedsDone(o)[d.id]) || null

/* Called with the HUD. Pays out every deed that is now done. */
export function checkDeeds() {
    if (!GV.S || !ownKeep(soleHuman()) || GV.S.over) {
        return
    }
    for (const P of inPlay()) {
        deedsOf(P.id)
    }
}
function deedsOf(o: number) {
    const done = deedsDone(o)
    for (const d of DEEDS) {
        if (done[d.id]) {
            continue
        }
        const [a, b] = d.prog(o)
        if (a < b) {
            continue
        }
        done[d.id] = 1
        const R = resOf(o)
        for (const [r, n] of Object.entries(d.reward)) {
            R[r] = (R[r] || 0) + n
        }
        puff(ownKeep(o).cx, ownKeep(o).cy, 10, '#e0b23a')
        GV.deedFlash = 2
        GV.chron?.('Deed done: ' + d.name.toLowerCase() + '.')
        const rw = rewardText(d.reward)
        toast(
            'Deed done: ' +
                d.name +
                '.' +
                (rw ? ' The realm sends ' + rw + '.' : ' Your renown grows.')
        )
    }
}

/* The tracker: the next open deed and how far along it is. */
export function deedHud() {
    const el = $('#deed')
    if (!el || !GV.S) {
        return
    }
    const d = nextDeed(GV.me)
    if (!d) {
        el.hidden = true
        return
    }
    const [a, b] = d.prog(GV.me),
        f = Math.max(0, Math.min(1, a / b)),
        n = DEEDS.filter((x) => deedsDone(GV.me)[x.id]).length,
        key = d.id + ':' + Math.min(a, b) + '/' + b
    if (el._k !== key) {
        el._k = key
        el.querySelector('.dn').textContent = d.name
        el.querySelector('.dp').textContent =
            b > 1 ? Math.min(a, b) + '/' + b : ''
        el.querySelector('.dt').textContent = d.text
        ;(el.querySelector('.bar i') as HTMLElement).style.width =
            Math.round(f * 100) + '%'
        el.setAttribute(
            'aria-label',
            'Deed ' +
                (n + 1) +
                ' of ' +
                DEEDS.length +
                ': ' +
                d.name +
                '. ' +
                d.text
        )
    }
    el.hidden = false
    if (GV.deedFlash > 0) {
        GV.deedFlash -= 0.25
        el.classList.add('flash')
    } else {
        el.classList.remove('flash')
    }
}

/* The Deeds page of the Realm sheet. */
export function deedsHTML() {
    const done = deedsDone(GV.me),
        n = DEEDS.filter((d) => done[d.id]).length,
        next = nextDeed(GV.me)
    return (
        '<p class="facts">' +
        n +
        ' of ' +
        DEEDS.length +
        ' deeds done. Each one brings a gift from the realm.</p><ol class="deeds">' +
        DEEDS.map((d) => {
            const ok = !!done[d.id],
                [a, b] = d.prog(GV.me),
                f = ok ? 1 : Math.max(0, Math.min(1, a / b)),
                cls = ok ? 'done' : d === next ? 'now' : ''
            return (
                '<li class="' +
                cls +
                '"><div class="nh"><b>' +
                (ok ? '✓ ' : '') +
                d.name +
                '</b><span class="costs">' +
                rewardHTML(d.reward) +
                '</span></div><p class="note">' +
                d.text +
                (!ok && b > 1 ? ' (' + Math.min(a, b) + '/' + b + ')' : '') +
                '</p>' +
                (ok
                    ? ''
                    : '<div class="hp prog"><i style="width:' +
                      Math.round(f * 100) +
                      '%"></i></div>') +
                '</li>'
            )
        }).join('') +
        '</ol>'
    )
}
