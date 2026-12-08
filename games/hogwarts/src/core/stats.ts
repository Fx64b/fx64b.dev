/* Changes to the player's numbers, with a short message for each. */
import { HOUSE_NAME } from '../gfx/people'
import { toast } from '../ui/dom'
import { hooks } from '../ui/hooks'
import { G, type Rel, type Subject, type Trait, dayStamp } from './state'
import { personById } from '../data/people'

export const SUBJ_NAME: Record<Subject, string> = {
    charms: 'Charms',
    transfig: 'Transfiguration',
    potions: 'Potions',
    defence: 'Defence Against the Dark Arts',
    herbology: 'Herbology',
    astronomy: 'Astronomy',
    history: 'History of Magic',
    flying: 'Flying',
    creatures: 'Care of Magical Creatures',
    divination: 'Divination',
    runes: 'Ancient Runes',
}
export const SUBJ_SHORT: Record<Subject, string> = {
    charms: 'Charms',
    transfig: 'Transfiguration',
    potions: 'Potions',
    defence: 'Defence',
    herbology: 'Herbology',
    astronomy: 'Astronomy',
    history: 'History',
    flying: 'Flying',
    creatures: 'Creatures',
    divination: 'Divination',
    runes: 'Runes',
}
export const TRAIT_NAME: Record<Trait, string> = {
    courage: 'Courage',
    kindness: 'Kindness',
    wit: 'Wit',
    ambition: 'Ambition',
}

/* ---------- energy ---------- */
export function energy(n: number, quiet = false) {
    const before = G.energy
    G.energy = Math.max(0, Math.min(100, G.energy + n))
    if (!quiet && n > 0 && G.energy > before) {
        toast(`Energy +${G.energy - before}`, 'good')
    }
    hooks.refresh()
}
export const tired = () => G.energy < 25

/* ---------- traits ---------- */
export const rank = (t: Trait) => Math.min(5, 1 + Math.floor((G.traits[t] || 0) / 20))
export function trait(t: Trait, n: number) {
    const r0 = rank(t)
    G.traits[t] = Math.max(0, Math.min(100, (G.traits[t] || 0) + n))
    const r1 = rank(t)
    if (r1 > r0) {
        toast(`${TRAIT_NAME[t]} is now rank ${r1}`, 'big')
    } else if (n > 0) {
        toast(`${TRAIT_NAME[t]} +${n}`)
    }
}

/* ---------- subjects ---------- */
export const XP_LVL = [0, 40, 100, 180, 280, 400, 540, 700, 880, 1080, 1300]
export function level(s: Subject) {
    const x = G.xp[s] || 0
    let l = 0
    while (l < 10 && x >= XP_LVL[l + 1]) {
        l++
    }
    return l + 1 > 10 ? 10 : l + 1
}
export function xpInLevel(s: Subject): [number, number] {
    const l = level(s)
    if (l >= 10) {
        return [1, 1]
    }
    const x = G.xp[s] || 0
    return [x - XP_LVL[l - 1], XP_LVL[l] - XP_LVL[l - 1]]
}
export const onLevel: ((s: Subject, l: number) => void)[] = []
export function addXp(s: Subject, n: number) {
    n = Math.round(n)
    if (n <= 0) {
        return
    }
    const l0 = level(s)
    G.xp[s] = (G.xp[s] || 0) + n
    const l1 = level(s)
    toast(`${SUBJ_SHORT[s]} +${n} XP`)
    if (l1 > l0) {
        toast(`${SUBJ_NAME[s]}: level ${l1}!`, 'big')
        onLevel.forEach((f) => f(s, l1))
    }
}

/* ---------- house points ---------- */
export function points(n: number, why = '') {
    if (!n) {
        return
    }
    G.points[G.house] += n
    toast(`${n > 0 ? '+' : ''}${n} points to ${HOUSE_NAME[G.house]}${why ? ' (' + why + ')' : ''}`, n > 0 ? 'good' : 'bad')
    hooks.refresh()
}
export function gold(n: number) {
    G.gold = Math.max(0, G.gold + n)
    if (n) {
        toast(`${n > 0 ? '+' : ''}${n} Galleons`, n > 0 ? 'good' : '')
    }
    hooks.refresh()
}
export function item(id: string, n = 1, quiet = false) {
    G.inv[id] = Math.max(0, (G.inv[id] || 0) + n)
    if (!G.inv[id]) {
        delete G.inv[id]
    }
    if (!quiet && n) {
        void import('../data/items').then((m) =>
            toast(`${n > 0 ? 'Got' : 'Used'}: ${m.ITEMS[id]?.name || id}${Math.abs(n) > 1 ? ' x' + Math.abs(n) : ''}`)
        )
    }
}
export const has = (id: string, n = 1) => (G.inv[id] || 0) >= n

/* ---------- people ---------- */
export const REL_LVL = [
    [-100, 'Rival'],
    [-20, 'Cold'],
    [0, 'Stranger'],
    [10, 'Acquaintance'],
    [25, 'Friend'],
    [45, 'Good friend'],
    [65, 'Close friend'],
    [85, 'Best friend'],
] as const
export function rel(id: string): Rel {
    let r = G.rel[id]
    if (!r) {
        const p = personById(id)
        r = G.rel[id] = { v: p?.start || 0, lvl: 0, met: false, talk: -1, hang: -1, gift: -1 }
    }
    return r
}
/** The friendship stage, 0 = Rival .. 7 = Best friend. */
export function stage(id: string) {
    const v = rel(id).v
    let k = 0
    for (let i = 0; i < REL_LVL.length; i++) {
        if (v >= REL_LVL[i][0]) {
            k = i
        }
    }
    return k
}
export const stageName = (id: string) => REL_LVL[stage(id)][1]
export const onStage: ((id: string, st: number, up: boolean) => void)[] = []
export function friend(id: string, n: number, quiet = false) {
    const r = rel(id)
    const s0 = stage(id)
    r.v = Math.max(-100, Math.min(100, r.v + n))
    const s1 = stage(id)
    const p = personById(id)
    if (!quiet && n) {
        toast(`${p?.short || id}: ${n > 0 ? '+' : ''}${n}`, n > 0 ? 'good' : 'bad')
    }
    if (s1 !== s0) {
        toast(`${p?.short || id} is now: ${REL_LVL[s1][1]}`, 'big')
        onStage.forEach((f) => f(id, s1, s1 > s0))
    }
}
export function note(t: string) {
    G.log.unshift({ d: dayStamp(), t })
    G.log.length = Math.min(G.log.length, 60)
}
export function stat(k: string, n = 1) {
    G.stats[k] = (G.stats[k] || 0) + n
}
