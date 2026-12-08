/* The school calendar: 7 years of 16 weeks, 7 days, 4 parts a day. */
import type { Game, Subject } from './state'

export const WEEKS = 16
export const PARTS = ['Morning', 'Afternoon', 'Evening', 'Night']
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const MONTH = [
    'September',
    'September',
    'October',
    'October',
    'November',
    'November',
    'December',
    'December',
    'January',
    'February',
    'February',
    'March',
    'March',
    'April',
    'May',
    'June',
]
export const YEAR_NAME = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'After']

export const isWeekend = (g: Game) => g.day >= 5
/** Easter week has no lessons; nor has the time after school. */
export const isHoliday = (g: Game) => g.week === 13 || g.year > 7
export const isExamWeek = (g: Game) => g.week === WEEKS && g.day < 5 && g.year <= 7
export const visitWeekend = (g: Game) => g.year >= 3 && g.year <= 7 && g.week % 4 === 2 && g.day >= 5

/** A lesson: subject, and the other house that shares it. */
export interface Lesson {
    subj: Subject
    with: number
}
const TT: Subject[][] = [
    ['charms', 'potions'],
    ['transfig', 'herbology'],
    ['defence', 'history'],
    ['charms', 'flying'], // the second one changes by year
    ['defence', 'herbology'],
]
const SUBJ_ORDER: Subject[] = [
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
]
export function partner(g: Game, s: Subject) {
    if (s === 'potions') {
        return [3, 2, 1, 0][g.house] // the old rivalry
    }
    const k = SUBJ_ORDER.indexOf(s)
    return (g.house + 1 + ((k + g.year) % 3)) % 4
}
export function lessonAt(g: Game, part = g.part): Lesson | null {
    if (isHoliday(g) || isWeekend(g) || isExamWeek(g)) {
        return null
    }
    if (g.year === 1 && g.week === 1 && g.day === 0) {
        return null // the day you arrive
    }
    let s: Subject | null = null
    if (part === 3) {
        s = g.day === 2 ? 'astronomy' : null
    } else if (part <= 1) {
        s = TT[g.day][part]
        if (g.day === 3 && part === 1) {
            s = g.year === 1 ? 'flying' : g.year === 2 ? 'potions' : g.electives[0] || 'charms'
        }
        if (g.day === 4 && part === 1 && g.year >= 3) {
            s = g.electives[1] || 'herbology'
        }
    }
    return s ? { subj: s, with: partner(g, s) } : null
}
/** The whole week as text, for the journal. */
export function timetable(g: Game) {
    const rows: [string, string, string, string][] = []
    const save = g.day
    for (let d = 0; d < 5; d++) {
        g.day = d
        const a = lessonAt(g, 0),
            b = lessonAt(g, 1),
            n = lessonAt(g, 3)
        rows.push([DAYS[d], a ? a.subj : '', b ? b.subj : '', n ? n.subj : ''])
    }
    g.day = save
    return rows
}

export function dateText(g: Game) {
    if (g.year > 7) {
        return `After school, ${DAYS[g.day]}`
    }
    return `${DAYS[g.day]}, ${MONTH[g.week - 1]} (week ${g.week}), year ${g.year}`
}
