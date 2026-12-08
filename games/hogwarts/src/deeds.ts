/*
 * Deeds: a chain of goals from the first house tower to the end of the Dark
 * years. Any deed counts as soon as it is done, in any order. The tracker
 * shows the first one still open; the school sheet lists them all.
 */
import { $, ICON } from './config'
import { amountText } from './goods'
import { puff, toast } from './helpers'
import { GV } from './vars'

type Deed = {
    id: string
    name: string
    text: string
    reward: Record<string, number>
    // [what you have, what the deed needs]
    prog: () => [number, number]
}

const own = (t: string) =>
    GV.S.b.reduce((n, b) => n + (b.o === 0 && b.t === t && !b.dead ? 1 : 0), 0)
const has = (t: string) => (own(t) > 0 ? 1 : 0)
const store = (r: string) => Math.floor(GV.S.res[r] || 0)
const sch = () => GV.S.sch || {}
const towers = () => has('gryff') + has('huff') + has('raven') + has('slyth')
const students = () => (sch().roll || []).filter((u) => u.here).length
const rooms = () =>
    [
        'charms',
        'transfig',
        'potions',
        'history',
        'dada',
        'astro',
        'divin',
    ].reduce((n, t) => n + has(t), 0)
const dark = () => GV.S.dark || {}

export const DEEDS: Deed[] = [
    {
        id: 'houses',
        name: 'Four houses',
        text: 'Build a tower for each house: Gryffindor, Hufflepuff, Ravenclaw and Slytherin.',
        reward: { stone: 60 },
        prog: () => [towers(), 4],
    },
    {
        id: 'letters',
        name: 'Letters by owl',
        text: 'Build an owlery and a wand maker in Hogsmeade, so first-years can come.',
        reward: { gold: 40 },
        prog: () => [has('owlery') + has('wandmaker'), 2],
    },
    {
        id: 'lessons',
        name: 'Lessons begin',
        text: 'Build 4 classrooms, and a staff room for their teachers.',
        reward: { gold: 60 },
        prog: () => [Math.min(4, rooms()) + Math.min(1, has('staff')), 5],
    },
    {
        id: 'feast',
        name: 'The welcome feast',
        text: 'Build kitchens next to the Great Hall, and a carter in Hogsmeade to bring supplies.',
        reward: { food: 80 },
        prog: () => [has('kitchens') + has('carter'), 2],
    },
    {
        id: 'year1',
        name: 'The first year',
        text: 'Finish a school year with exams.',
        reward: { gold: 80 },
        prog: () => [(sch().hist || []).length, 1],
    },
    {
        id: 'village',
        name: 'A busy village',
        text: 'Build the Three Broomsticks and Honeydukes for the Hogsmeade weekends.',
        reward: { gold: 60 },
        prog: () => [has('tavern') + has('honeydukes'), 2],
    },
    {
        id: 'quidditch',
        name: 'Quidditch',
        text: 'Build the Quidditch pitch on the grounds.',
        reward: { gold: 80 },
        prog: () => [has('pitch'), 1],
    },
    {
        id: 'castle',
        name: 'A real castle',
        text: 'Raise the Great Hall to the Castle: 60 students and a library.',
        reward: { stone: 120, gold: 80 },
        prog: () => [GV.keep.lvl >= 2 ? 1 : 0, 1],
    },
    {
        id: 'crowd',
        name: 'A full school',
        text: 'Have 100 students at Hogwarts.',
        reward: { gold: 120 },
        prog: () => [students(), 100],
    },
    {
        id: 'pests',
        name: 'Pest control',
        text: 'Beat 10 small monsters: pixies, nifflers, boggarts and worse.',
        reward: { gold: 80 },
        prog: () => [(GV.S.mon && GV.S.mon.beat) || 0, 10],
    },
    {
        id: 'stars',
        name: 'Under the stars',
        text: 'Build the Astronomy Tower on the high crag, and the Grand Staircase to reach it.',
        reward: { gold: 100 },
        prog: () => [has('astro') + has('grand'), 2],
    },
    {
        id: 'cup',
        name: 'The House Cup',
        text: 'Give out the House Cup 3 times.',
        reward: { gold: 120 },
        prog: () => [(sch().hist || []).length, 3],
    },
    {
        id: 'great',
        name: 'The Great Castle',
        text: 'Raise the Great Hall to the Great Castle. Then the Dark years begin.',
        reward: { gold: 150 },
        prog: () => [GV.keep.lvl >= 3 ? 1 : 0, 1],
    },
    {
        id: 'ward',
        name: 'The ward',
        text: 'Lay 30 ward stones round the grounds, and a Patronus beacon.',
        reward: { stone: 150 },
        prog: () => [
            Math.min(30, own('ward')) + Math.min(1, has('beacon')),
            31,
        ],
    },
    {
        id: 'held',
        name: 'Hogwarts holds',
        text: 'Beat back 2 attacks of the Dark side.',
        reward: { gold: 150 },
        prog: () => [Math.min(2, dark().step || 0), 2],
    },
    {
        id: 'victory',
        name: 'Victory',
        text: 'Hold the castle through the final battle.',
        reward: {},
        prog: () => [dark().won ? 1 : 0, 1],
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

export const deedsDone = () => {
    GV.S.deeds = GV.S.deeds || {}
    return GV.S.deeds
}
export const nextDeed = () => DEEDS.find((d) => !deedsDone()[d.id]) || null

/* Called with the HUD. Pays out every deed that is now done. */
export function checkDeeds() {
    if (!GV.S || !GV.keep || GV.S.over) {
        return
    }
    const done = deedsDone()
    for (const d of DEEDS) {
        if (done[d.id]) {
            continue
        }
        const [a, b] = d.prog()
        if (a < b) {
            continue
        }
        done[d.id] = 1
        for (const [r, n] of Object.entries(d.reward)) {
            GV.S.res[r] = (GV.S.res[r] || 0) + n
        }
        puff(GV.keep.cx, GV.keep.cy, 10, '#e0b23a')
        GV.deedFlash = 2
        GV.chron?.('Deed done: ' + d.name.toLowerCase() + '.')
        const rw = rewardText(d.reward)
        toast(
            'Deed done: ' +
                d.name +
                '. The school is better known' +
                (rw ? ', and the Ministry sends ' + rw : '') +
                '.'
        )
    }
}

/* The tracker: the next open deed and how far along it is. */
export function deedHud() {
    const el = $('#deed')
    if (!el || !GV.S) {
        return
    }
    const d = nextDeed()
    if (!d) {
        el.hidden = true
        return
    }
    const [a, b] = d.prog(),
        f = Math.max(0, Math.min(1, a / b)),
        n = DEEDS.filter((x) => deedsDone()[x.id]).length,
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
    const done = deedsDone(),
        n = DEEDS.filter((d) => done[d.id]).length,
        next = nextDeed()
    return (
        '<p class="facts">' +
        n +
        ' of ' +
        DEEDS.length +
        ' deeds done. Each one brings a gift from the Ministry.</p><ol class="deeds">' +
        DEEDS.map((d) => {
            const ok = !!done[d.id],
                [a, b] = d.prog(),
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
