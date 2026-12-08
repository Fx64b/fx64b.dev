/* The game flow: places, parts of the day, actions and the side panel. */
import { LESSON_PLACE, TEACHER, peopleAt } from './core/routine'
import { SUBJ_NAME, energy, note, rel } from './core/stats'
import { G, dayStamp, saveGame } from './core/state'
import { PARTS, WEEKS, dateText, isWeekend, lessonAt } from './core/time'
import { PLACES, type Place, placeById } from './data/places'
import { personById } from './data/people'
import { hsh } from './gfx/noise'
import { buildRoom } from './gfx/room'
import { $, el, toast } from './ui/dom'
import { renderHud } from './ui/hud'
import { placeName, placeOpen, rulesBroken } from './ui/places'
import { play, talking } from './ui/talk'
import { type Actor, V, player, walkTo } from './ui/view'

/* ---------- actions ---------- */
export interface Action {
    id: string
    label: string | (() => string)
    desc?: string | (() => string)
    energy?: number // energy it costs
    /** A main action ends this part of the day. */
    main?: boolean
    where?: (p: Place) => boolean
    /** true, or a reason why not now (the button shows it), or false to hide. */
    when?: () => boolean | string
    run: () => Promise<void> | void
    order?: number
    kind?: 'lesson' | 'social' | 'rest' | 'learn' | 'explore' | 'shop' | 'duel'
}
export const ACTIONS: Action[] = []
export const addAction = (a: Action) => {
    ACTIONS.push(a)
}
/** Functions that add actions for the moment (quest steps and the like). */
export const actionSources: (() => Action[])[] = []
export const on = {
    part: [] as (() => void | 'skip' | Promise<void | 'skip'>)[],
    day: [] as (() => void | Promise<void>)[],
    week: [] as (() => void | Promise<void>)[],
    year: [] as (() => void | Promise<void>)[],
    enter: [] as ((p: Place) => void | Promise<void>)[],
    talk: null as ((id: string) => void | Promise<void>) | null,
    tile: [] as ((x: number, y: number) => void)[],
    marks: [] as ((id: string) => string | undefined)[],
}

/* ---------- places ---------- */
export const here = () => placeById(G.place)
const night = () => G.part === 3

export function tintFor() {
    const p = here()
    const out = p && p.area !== 'castle'
    return ['', out ? '#fff3e2' : '#fbf3ea', out ? '#f2c9a6' : '#f0d6bc', out ? '#5e6aa8' : '#8a86b0'][G.part]
}

export async function goPlace(id: string, opts: { quiet?: boolean; force?: boolean } = {}) {
    const p = placeById(id)
    if (!p) {
        return false
    }
    if (!opts.force) {
        const why = placeOpen(p)
        if (why) {
            toast(why, 'bad')
            return false
        }
    }
    G.place = id
    V.room = buildRoom(p, G.house, night())
    V.mode = 'room'
    placeActors()
    V.tint = tintFor()
    refresh()
    saveGame()
    if (!opts.quiet) {
        for (const f of on.enter) {
            await f(p)
        }
    }
    if (rulesBroken(p) && !opts.quiet) {
        G.flags.outOfBed = true
    }
    return true
}

/** Put everyone who is here now into the room. */
export function placeActors(keepPlayer = false) {
    const r = V.room
    const p = r.place
    const ids = peopleAt(G, p.id)
    const old = player()
    const me: Actor = {
        id: 'me',
        name: G.name,
        look: { ...G.look, grow: Math.min(6, G.year - 1) },
        x: keepPlayer && old ? old.x : p.door[0] + 0.5,
        y: keepPlayer && old ? old.y : p.door[1] + 0.5,
        path: [],
        back: true,
        flip: false,
        walk: 0,
        sit: false,
        player: true,
    }
    const taken = new Set<string>()
    taken.add(Math.floor(me.x) + ',' + Math.floor(me.y))
    taken.add(p.door[0] + ',' + p.door[1])
    // seats first, then spots, then any free tile
    const seed = dayStamp() * 4 + G.part
    const seats = r.seats.map((s, i) => ({ s, k: hsh(i, seed, 3) })).sort((a, b) => a.k - b.k).map((o) => o.s)
    const spots = (p.spots || []).map(([x, y]) => [x + 0.5, y + 0.5] as [number, number])
    const free: [number, number][] = []
    for (let y = 1; y < r.h - 1; y++) {
        for (let x = 1; x < r.w - 1; x++) {
            if (!r.block[x + y * r.w]) {
                free.push([x + 0.5, y + 0.5])
            }
        }
    }
    free.sort((a, b) => hsh(a[0] * 7, a[1] * 13, seed) - hsh(b[0] * 7, b[1] * 13, seed))
    const take = (list: [number, number][], sit: boolean): [number, number, boolean] | null => {
        for (const s of list) {
            const k = Math.floor(s[0]) + ',' + Math.floor(s[1])
            if (!taken.has(k)) {
                taken.add(k)
                return [s[0], s[1], sit]
            }
        }
        return null
    }
    const lesson = lessonAt(G)
    const teacher = lesson && LESSON_PLACE[lesson.subj] === p.id ? TEACHER[lesson.subj](G.year) : ''
    const actors: Actor[] = [me]
    for (const id of ids) {
        const per = personById(id)
        if (!per) {
            continue
        }
        let at: [number, number, boolean] | null = null
        if (id === teacher || (per.staff && !teacher)) {
            // staff stand at the front
            const front = free
                .filter(([x, y]) => y < 3.5 || x < 2.5)
                .sort((a, b) => Math.abs(a[0] - r.w / 2) + a[1] - (Math.abs(b[0] - r.w / 2) + b[1]))
            at = take(spots.length ? spots : front, false) || take(front, false)
        }
        if (!at && !per.staff) {
            at = take(seats, true)
        }
        at = at || take(spots, false) || take(free, false)
        if (!at) {
            continue
        }
        const a: Actor = {
            id,
            name: per.short,
            look: per.staff ? per.look : { ...per.look, grow: Math.min(6, G.year - 1) },
            x: at[0],
            y: at[1],
            path: [],
            back: false,
            flip: hsh(at[0], at[1], 5) < 0.5,
            walk: 0,
            sit: at[2],
        }
        actors.push(a)
    }
    V.actors = actors
    markActors()
}
export function markActors() {
    for (const a of V.actors) {
        if (a.player) {
            continue
        }
        a.mark = undefined
        for (const f of on.marks) {
            const m = f(a.id)
            if (m) {
                a.mark = m
                break
            }
        }
    }
}

/* ---------- time ---------- */
let ending = false
export async function endPart() {
    if (ending) {
        return
    }
    ending = true
    try {
        const L = lessonAt(G)
        if (L && !G.flags.attended && !G.flags.away) {
            const { points } = await import('./core/stats')
            points(-5, 'missed ' + SUBJ_NAME[L.subj])
            note(`You missed ${SUBJ_NAME[L.subj]}.`)
        }
        let skip = true
        while (skip) {
            skip = false
            G.flags.attended = false
            G.acted = false
            G.flags.meal = false
            G.part++
            if (G.part > 3) {
                await newDay()
            } else {
                for (const f of on.part) {
                    if ((await f()) === 'skip') {
                        skip = true
                    }
                }
                if (!skip && G.part === 3 && G.place !== 'dorm' && G.place !== 'common' && !lessonAt(G)) {
                    toast('It is curfew. Students should be in their common rooms.', 'bad')
                }
                if (V.room) {
                    V.room = buildRoom(here(), G.house, night())
                    placeActors(true)
                    V.tint = tintFor()
                }
            }
        }
        refresh()
        saveGame()
    } finally {
        ending = false
    }
}

async function newDay() {
    G.energy = G.flags.slept ? 100 : Math.min(100, G.energy + 45)
    if (!G.flags.slept && G.energy < 100) {
        toast('You slept badly.', 'bad')
    }
    G.flags.slept = false
    G.flags.outOfBed = false
    G.flags.meal = false
    G.part = 0
    G.day++
    if (G.day > 6) {
        G.day = 0
        G.week++
        if (G.week > WEEKS) {
            G.week = 1
            G.year++
            for (const f of on.year) {
                await f()
            }
        }
        for (const f of on.week) {
            await f()
        }
    }
    for (const f of on.day) {
        await f()
    }
    if (!G.flags.away) {
        await goPlace('hall', { quiet: true, force: true })
    }
}

/* ---------- the side panel ---------- */
export function refresh() {
    renderHud()
    if (V.mode === 'room') {
        markActors()
    }
    renderPanel()
}

function actionList(p: Place) {
    return [...ACTIONS, ...actionSources.flatMap((f) => f())].filter((a) => (!a.where || a.where(p)) && (!a.when || a.when() !== false)).sort(
        (a, b) => (a.order || 50) - (b.order || 50)
    )
}

/** True while an action or a talk runs: other clicks wait. */
let busyN = 0
export const busy = () => busyN > 0 || ending || talking()
export async function whileBusy<T>(f: () => Promise<T>): Promise<T> {
    busyN++
    try {
        return await f()
    } finally {
        busyN--
    }
}

export async function runAction(a: Action) {
    if (busy()) {
        return
    }
    const w = a.when ? a.when() : true
    if (w !== true) {
        if (typeof w === 'string') {
            toast(w, 'bad')
        }
        return
    }
    if (a.main && G.acted) {
        toast('You have already done something this part of the day.', 'bad')
        return
    }
    if (a.energy && G.energy < a.energy) {
        toast('You are too tired for that. Rest or sleep first.', 'bad')
        return
    }
    if (a.energy) {
        energy(-a.energy, true)
    }
    await whileBusy(async () => {
        await a.run()
    })
    if (a.main) {
        G.acted = true
        await endPart()
    } else {
        refresh()
    }
}

export function renderPanel() {
    const P = $('panel')
    if (!G || V.mode === 'none') {
        P.hidden = true
        return
    }
    P.hidden = false
    const kids: (Node | null)[] = []
    const L = lessonAt(G)
    if (L && !G.flags.attended) {
        const lp = placeById(LESSON_PLACE[L.subj])
        const there = G.place === lp.id
        kids.push(
            el(
                'div',
                { class: 'lesson-now' },
                el('b', null, `${PARTS[G.part]} lesson: ${SUBJ_NAME[L.subj]}`),
                el('span', null, there ? 'It is here. Take your seat.' : `In the ${lp.name}.`),
                there ? null : el('button', { class: 'btn primary small', onclick: () => goPlace(lp.id) }, 'Go there')
            )
        )
    }
    if (V.mode === 'map') {
        kids.push(el('h2', null, 'The map'), el('p', { class: 'muted' }, 'Choose a place to go. Names show where the people you know are now.'))
        const list = el('div', { class: 'places' })
        for (const area of ['castle', 'grounds', 'village'] as const) {
            const ps = PLACES.filter((p) => p.area === area && p.id !== 'dorm' && (!p.secret || G.flags[p.secret]))
            list.appendChild(el('h3', null, area === 'castle' ? 'Castle' : area === 'grounds' ? 'Grounds' : 'Hogsmeade'))
            for (const p of ps) {
                const why = placeOpen(p)
                const n = peopleAt(G, p.id).filter((id) => personById(id)?.staff || G.rel[id]?.met).length
                list.appendChild(
                    el(
                        'button',
                        {
                            class: 'place' + (p.id === G.place ? ' here' : ''),
                            disabled: !!why,
                            title: why || p.blurb,
                            onclick: () => goPlace(p.id),
                        },
                        el('span', null, placeName(p)),
                        n ? el('small', null, String(n)) : null
                    )
                )
            }
        }
        kids.push(list)
        kids.push(el('button', { class: 'btn', onclick: () => backToRoom() }, 'Back to ' + placeName(here())))
        P.replaceChildren(...kids.filter(Boolean))
        return
    }
    const p = here()
    if (!p) {
        return
    }
    kids.push(el('h2', null, placeName(p)), el('p', { class: 'muted blurb' }, p.blurb))
    // people
    const ppl = V.actors.filter((a) => !a.player)
    if (ppl.length) {
        kids.push(
            el(
                'div',
                { class: 'people' },
                ppl.map((a) => {
                    const per = personById(a.id)
                    const r = per && !per.staff ? rel(a.id) : null
                    return el(
                        'button',
                        {
                            class: 'person',
                            onclick: () => !busy() && walkTo(a.x, a.y, true, () => V.onTalk?.(a.id)),
                            title: per?.role || '',
                        },
                        el('span', { class: 'nm' }, r && !r.met ? '?' : a.name),
                        a.mark ? el('i', { class: 'mk' }, a.mark) : null
                    )
                })
            )
        )
    }
    // actions
    const acts = actionList(p)
    const box = el('div', { class: 'acts' })
    for (const a of acts) {
        const w = a.when ? a.when() : true
        const lbl = typeof a.label === 'function' ? a.label() : a.label
        const desc = typeof a.desc === 'function' ? a.desc() : a.desc
        const blocked = (a.main && G.acted) || w !== true || (a.energy && G.energy < a.energy)
        box.appendChild(
            el(
                'button',
                {
                    class: 'act ' + (a.kind || '') + (a.main ? ' main' : ''),
                    disabled: !!blocked,
                    title: typeof w === 'string' ? w : desc || '',
                    onclick: () => runAction(a),
                },
                el('span', { class: 'l' }, lbl),
                a.energy ? el('small', { class: 'e' }, `-${a.energy} energy`) : null,
                typeof w === 'string' ? el('small', { class: 'why' }, w) : desc ? el('small', null, desc) : null
            )
        )
    }
    kids.push(box)
    kids.push(
        el(
            'div',
            { class: 'row' },
            el('button', { class: 'btn', onclick: () => openMap() }, 'Map'),
            el(
                'button',
                {
                    class: 'btn ghost',
                    title: 'End this part of the day without doing more.',
                    onclick: () => {
                        if (!talking()) {
                            endPart()
                        }
                    },
                },
                G.part === 3 ? 'Stay up until morning' : 'Let time pass'
            )
        )
    )
    P.replaceChildren(...kids.filter(Boolean))
}

export function openMap() {
    if (talking()) {
        return
    }
    V.mode = 'map'
    refresh()
}
export function backToRoom() {
    V.mode = 'room'
    refresh()
}

export function initFlow() {
    V.onExit = () => openMap()
    V.onPlace = (id) => {
        if (id === G.place) {
            backToRoom()
        } else {
            goPlace(id)
        }
    }
    V.onTalk = (id) => {
        if (!busy()) {
            void whileBusy(async () => on.talk?.(id))
        }
    }
    V.onTile = (x, y) => on.tile.forEach((f) => f(x, y))
}

export const nowText = () => `${dateText(G)} - ${PARTS[G.part]}`
export const weekend = () => isWeekend(G)
export { play }
