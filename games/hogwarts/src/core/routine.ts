/* Where everyone is in the current part of the day. The answer is the same
   for a given time, so the world feels steady, and it changes with the
   days so that you must look for people. */
import { STUDENTS, defenceTeacher, potionsTeacher } from '../data/people'
import { hsh } from '../gfx/noise'
import { type Game, dayStamp } from './state'
import { isHoliday, isWeekend, lessonAt, visitWeekend } from './time'

export const LESSON_PLACE: Record<string, string> = {
    charms: 'charms',
    transfig: 'transfig',
    potions: 'potions',
    defence: 'defence',
    herbology: 'greenhouse',
    astronomy: 'astro',
    history: 'history',
    flying: 'pitch',
    creatures: 'hut',
    divination: 'astro',
    runes: 'history',
}
export const TEACHER: Record<string, (y: number) => string> = {
    charms: () => 'tumblewick',
    transfig: () => 'mccrory',
    potions: (y) => potionsTeacher(y).id,
    defence: (y) => defenceTeacher(y).id,
    herbology: () => 'fernsby',
    astronomy: () => 'orrin',
    history: () => 'dimmock',
    flying: () => 'hawkes',
    creatures: () => 'rook',
    divination: () => 'orrin',
    runes: () => 'dimmock',
}

/** Places of people now: id -> place id ('common:2' is house 2's room). */
let cacheKey = ''
let cache = new Map<string, string>()
/** Extra placements for this part, set by quests and events. */
export const overrides = new Map<string, string>()

export function placements(g: Game): Map<string, string> {
    const key = dayStamp(g) + ':' + g.part + ':' + g.year + ':' + JSON.stringify([...overrides])
    if (key === cacheKey) {
        return cache
    }
    const m = new Map<string, string>()
    const t = dayStamp(g) * 4 + g.part
    const lesson = lessonAt(g)
    const school = !isHoliday(g) && !isWeekend(g) && g.part <= 1
    const visit = visitWeekend(g) && g.part <= 1
    const absent = g.flags.away // Christmas at home: nobody shown
    // ---- students
    STUDENTS.forEach((p, i) => {
        if (absent) {
            return
        }
        if (g.part === 3) {
            if (lesson && (p.house === g.house || p.house === lesson.with)) {
                m.set(p.id, LESSON_PLACE[lesson.subj])
            } else if (['tamsin', 'nell', 'rowan', 'yusuf'].includes(p.id) && hsh(t, i, g.seed) < 0.12) {
                m.set(p.id, hsh(t, i, 7) < 0.5 ? 'corridor' : 'kitchen')
            }
            return
        }
        if (school) {
            if (lesson && (p.house === g.house || p.house === lesson.with)) {
                m.set(p.id, LESSON_PLACE[lesson.subj])
            }
            return // in another lesson
        }
        let haunts = [...(p.haunts || [])]
        if (g.part === 2) {
            haunts.push(['hall', 4], ['common', 2])
        }
        if (visit) {
            haunts = [
                ['village', 3],
                ['sweetshop', 2],
                ['inn', 3],
                ['jokeshop', p.likes.includes('pranks') ? 3 : 1],
                ['bookshop', p.likes.includes('books') ? 3 : 1],
            ]
        }
        const total = haunts.reduce((s, h) => s + h[1], 0)
        let r = hsh(t, i * 31 + 5, g.seed) * total
        let pick = haunts[0][0]
        for (const [pl, w] of haunts) {
            r -= w
            if (r < 0) {
                pick = pl
                break
            }
        }
        if (pick === 'forest' || (pick === 'kitchen' && !g.flags.kitchens)) {
            pick = 'courtyard'
        }
        m.set(p.id, pick === 'common' ? 'common:' + p.house : pick)
    })
    // ---- staff
    const teach = lesson ? TEACHER[lesson.subj](g.year) : ''
    if (teach) {
        m.set(teach, LESSON_PLACE[lesson.subj])
    }
    const set = (id: string, pl: string) => {
        if (!m.has(id)) {
            m.set(id, pl)
        }
    }
    const day = g.part <= 2
    if (g.part === 2) {
        set('wyndgate', 'hall')
    }
    if (day) {
        set('mccrory', 'transfig')
        set(potionsTeacher(g.year).id, 'potions')
        set('tumblewick', 'charms')
        set('fernsby', 'greenhouse')
        set('hawkes', 'pitch')
        set('rook', 'hut')
        set('quillon', 'library')
        set(defenceTeacher(g.year).id, 'defence')
    }
    if (g.part === 3) {
        set('orrin', 'astro')
    }
    set('dimmock', 'history')
    set('wilkes', 'hospital')
    const roam = ['corridor', 'stair', 'hall', 'library', 'courtyard', 'kitchen', 'owlery']
    set('grubb', roam[(hsh(t, 99, g.seed) * roam.length) | 0])
    for (const [k, v] of overrides) {
        m.set(k, v)
    }
    cacheKey = key
    cache = m
    return m
}

/** Who is in a place now (the player's common room is 'common'). */
export function peopleAt(g: Game, place: string): string[] {
    const m = placements(g)
    const want = place === 'common' || place === 'dorm' ? 'common:' + g.house : place
    const out: string[] = []
    for (const [id, pl] of m) {
        if (pl === want || (place === 'common' && pl === 'common')) {
            out.push(id)
        }
    }
    return out
}
export function whereIs(g: Game, id: string): string | undefined {
    return placements(g).get(id)
}
