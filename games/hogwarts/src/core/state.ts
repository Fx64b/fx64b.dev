/* The saved game. Everything that must live across a reload is in G (one
   plain object, written to localStorage as JSON). Screen state that can be
   rebuilt is kept elsewhere. */
import type { Look } from '../gfx/people'

export const SUBJECTS = [
    'charms',
    'transfig',
    'potions',
    'defence',
    'herbology',
    'astronomy',
    'history',
    'flying',
    'creatures',
    'divination',
    'runes',
] as const
export type Subject = (typeof SUBJECTS)[number]
export const TRAITS = ['courage', 'kindness', 'wit', 'ambition'] as const
export type Trait = (typeof TRAITS)[number]

export interface Rel {
    v: number // -100 .. 100
    lvl: number // the highest level whose scene has played
    met: boolean
    talk: number // day stamp of the last small talk
    hang: number // day stamp of the last time together
    gift: number // week stamp of the last gift
    partner?: boolean
    dates?: number
}
export interface Quest {
    step: number
    done?: boolean
    failed?: boolean
    t?: number // day stamp it started
}
export interface Game {
    v: number
    slot: number // save slot 0..2
    seed: number
    name: string
    pron: 'she' | 'he' | 'they'
    look: Look
    house: number
    // time
    year: number // 1..7, 8 = after school
    week: number // 1..16
    day: number // 0 Monday .. 6 Sunday
    part: number // 0 morning, 1 afternoon, 2 evening, 3 night
    acted: boolean // the main action of this part is used
    // where
    place: string
    pos: [number, number]
    // you
    energy: number
    gold: number
    traits: Record<Trait, number>
    xp: Partial<Record<Subject, number>>
    spells: string[]
    electives: Subject[]
    inv: Record<string, number>
    cards: string[]
    notes: string[]
    // others
    rel: Record<string, Rel>
    points: number[] // house points this year
    cups: number[] // House Cup winners by year
    quests: Record<string, Quest>
    flags: Record<string, any>
    grades: Record<string, string[]> // 'y1.charms' -> grades this year
    exams: Record<string, string> // 'y1.charms' -> exam grade
    duel: { rank: number; wins: number; losses: number }
    log: { d: number; t: string }[]
    stats: Record<string, number>
    played: number // seconds
}

export let G: Game = null as any
export const setG = (g: Game) => {
    G = g
}

export const dayStamp = (g = G) => (g.year - 1) * 112 + (g.week - 1) * 7 + g.day
export const weekStamp = (g = G) => (g.year - 1) * 16 + g.week

export function newGame(slot: number, name: string, pron: Game['pron'], look: Look): Game {
    return {
        v: 1,
        slot,
        seed: (Math.random() * 1e9) | 0,
        name,
        pron,
        look,
        house: look.house ?? 0,
        year: 1,
        week: 1,
        day: 0,
        part: 2,
        acted: false,
        place: 'hall',
        pos: [5, 7],
        energy: 80,
        gold: 20,
        traits: { courage: 0, kindness: 0, wit: 0, ambition: 0 },
        xp: {},
        spells: ['lumos'],
        electives: [],
        inv: {},
        cards: [],
        notes: [],
        rel: {},
        points: [0, 0, 0, 0],
        cups: [],
        quests: {},
        flags: {},
        grades: {},
        exams: {},
        duel: { rank: 0, wins: 0, losses: 0 },
        log: [],
        stats: {},
        played: 0,
    }
}

/* ---------- saves ---------- */
const KEY = 'hogwarts.life.'
export interface SaveInfo {
    slot: number
    name: string
    house: number
    year: number
    week: number
    day: number
    look: Look
    at: number
}
export function saveGame(g = G) {
    if (!g) {
        return
    }
    try {
        localStorage.setItem(KEY + g.slot, JSON.stringify(g))
        localStorage.setItem(
            KEY + 'info.' + g.slot,
            JSON.stringify({
                slot: g.slot,
                name: g.name,
                house: g.house,
                year: g.year,
                week: g.week,
                day: g.day,
                look: g.look,
                at: Date.now(),
            } as SaveInfo)
        )
        localStorage.setItem(KEY + 'last', String(g.slot))
    } catch {
        // storage full or blocked: the game goes on without a save
    }
}
export function loadGame(slot: number): Game | null {
    try {
        const s = localStorage.getItem(KEY + slot)
        return s ? migrate(JSON.parse(s)) : null
    } catch {
        return null
    }
}
export function saveInfo(slot: number): SaveInfo | null {
    try {
        const s = localStorage.getItem(KEY + 'info.' + slot)
        return s ? JSON.parse(s) : null
    } catch {
        return null
    }
}
export function lastSlot(): number {
    const s = localStorage.getItem(KEY + 'last')
    return s == null ? -1 : +s
}
export function deleteSave(slot: number) {
    localStorage.removeItem(KEY + slot)
    localStorage.removeItem(KEY + 'info.' + slot)
}
/* Old saves get the fields that later versions added. */
function migrate(g: any): Game {
    const base = newGame(g.slot, g.name, g.pron, g.look)
    for (const k in base) {
        if (g[k] === undefined) {
            g[k] = (base as any)[k]
        }
    }
    return g
}
