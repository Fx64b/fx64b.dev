/* Learning: lessons (a minigame or "follow along"), study, extra reading,
   spells that unlock with levels, and the exams at the end of the year. */
import { LESSON_PLACE, TEACHER, peopleAt } from '../core/routine'
import {
    SUBJ_NAME,
    SUBJ_SHORT,
    addXp,
    friend,
    level,
    note,
    onLevel,
    points,
    rank,
    stat,
    trait,
} from '../core/stats'
import { G, type Subject } from '../core/state'
import { isExamWeek } from '../core/time'
import { ITEMS } from '../data/items'
import { personById, STUDENTS } from '../data/people'
import { SPELLS } from '../data/spells'
import { addAction, on, play } from '../flow'
import { modules } from '../modules'
import { MINI_FOR, minigame } from '../games/index'
import { toast } from '../ui/dom'
import { lessonHook } from './basic'

export const GRADES = ['O', 'E', 'A', 'P', 'D', 'T']
export const GRADE_NAME: Record<string, string> = {
    O: 'Outstanding',
    E: 'Exceeds Expectations',
    A: 'Acceptable',
    P: 'Poor',
    D: 'Dreadful',
    T: 'Troll',
}
export const grade = (score: number) =>
    score >= 90 ? 'O' : score >= 75 ? 'E' : score >= 55 ? 'A' : score >= 40 ? 'P' : score >= 20 ? 'D' : 'T'

/** The subjects of this year. */
export function subjects(): Subject[] {
    const s: Subject[] = ['charms', 'transfig', 'potions', 'defence', 'herbology', 'astronomy', 'history']
    if (G.year === 1) {
        s.push('flying')
    }
    return [...s, ...G.electives]
}

const TOPICS: Partial<Record<Subject, string[]>> = {
    charms: ['the Levitation charm', 'Lumos and Nox', 'the Unlocking charm', 'Cheering charms', 'Summoning', 'Silencing charms', 'non-verbal charms'],
    transfig: ['matches into needles', 'beetles into buttons', 'mice into snuffboxes', 'vanishing snails', 'conjuring birds', 'human transfiguration theory', 'conjuring furniture'],
    potions: ['the Cure for Boils', 'the Forgetfulness Potion', 'the Shrinking Solution', 'the Wit-sharpening Potion', 'the Draught of Peace', 'the Draught of Living Death', 'Felix Felicis (theory)'],
    defence: ['knockback jinxes', 'shield charms', 'boggarts and grindylows', 'disarming in duels', 'stunning spells', 'non-verbal defence', 'the Patronus charm'],
    herbology: ['Mandrakes', 'Puffapods', 'Bubotubers', 'Fanged geraniums', 'Venomous Tentacula', 'Snargaluff pods', 'Devil\'s snare'],
    astronomy: ['the moons of Jupiter', 'the constellations of autumn', 'the planets', 'comets', 'star charts', 'eclipses', 'the moving sky'],
    history: ['the Goblin Rebellions', 'the founders', 'giant wars', 'witch burnings', 'the Statute of Secrecy', 'wizard councils', 'the great duels'],
    flying: ['mounting a broom', 'hovering', 'turns and stops'],
    creatures: ['Flobberworms', 'Hippogriffs', 'Bowtruckles', 'Nifflers', 'Thestrals'],
    divination: ['tea leaves', 'crystal balls', 'palmistry', 'star signs'],
    runes: ['the runic alphabet', 'translation', 'number runes', 'rune magic'],
}
const topic = (s: Subject) => {
    const t = TOPICS[s] || ['the basics']
    return t[Math.min(t.length - 1, Math.floor(((G.year - 1) * t.length) / 7 + ((G.week % 3) / 3)))]
}
const TEACH_LINE: Partial<Record<Subject, string[]>> = {
    charms: ['Wands out! Today: {t}. Remember: the wrist!', 'Good morning, good morning! Today we try {t}.'],
    transfig: ['Settle down. Today: {t}. Concentration, please.', 'Today we practise {t}. I expect results.'],
    potions: ['Today you will brew {t}. Try not to kill anyone.', 'Instructions are on the board. {t}. Begin.'],
    defence: ['Today: {t}. Wands ready!', 'Let us look at {t}. Watch closely.'],
    herbology: ['Gloves on, everyone! Today: {t}.', 'Today we care for {t}. Gently now!'],
    astronomy: ['Telescopes up. Tonight: {t}.', 'A clear night. Let us study {t}.'],
    history: ['...and today, as I was saying... {t}...', 'We continue... with {t}... ah...'],
    flying: ['Stand on the left of your broom. Today: {t}.', 'Brooms ready! {t}. On my whistle!'],
    creatures: ['Come closer, don\'t be shy! Today: {t}!', 'Right then! {t}. Mind your fingers.'],
    divination: ['The inner eye sees {t}... Open it, my dears.', 'Today, {t}. I sense great things... or terrible ones.'],
    runes: ['Today: {t}. Dictionaries open.', 'We continue with {t}.'],
}

async function lesson(subj: Subject, exam = false) {
    const tid = TEACHER[subj](G.year)
    const t = topic(subj)
    const tl = (TEACH_LINE[subj] || ['Today: {t}.'])[(G.week + G.day) % 2].replace('{t}', t)
    let follow = false
    await play(async (d) => {
        if (exam) {
            await d.narr(`The ${SUBJ_NAME[subj]} exam. The Great Hall is silent, apart from quills.`)
        } else {
            await d.say(tid, tl, 'calm')
        }
        const k = await d.choose([
            exam ? 'Do your best' : 'Take part (play)',
            exam ? 'Do it on instinct (no game, a result from your level)' : 'Follow along (no game, less to learn)',
        ])
        follow = k === 1
    })
    const lvl = level(subj)
    const tired = G.energy < 25
    let score: number
    if (follow) {
        const base = 38 + lvl * 6 + (tired ? -10 : 0) + rank('wit') * 2
        score = Math.max(5, Math.min(97, base + (Math.random() - 0.5) * 24))
    } else {
        score = await minigame(MINI_FOR[subj], {
            title: `${SUBJ_NAME[subj]}: ${t}`,
            subj,
            level: lvl,
            year: Math.min(7, G.year),
            tired,
            exam,
            teacher: exam ? undefined : tl,
        })
    }
    score = Math.round(score)
    const gr = grade(score)
    const key = `y${G.year}.${subj}`
    if (exam) {
        G.exams[key] = gr
    } else {
        ;(G.grades[key] ||= []).push(gr)
    }
    const xp = (exam ? 30 : 18) * (0.4 + score / 100) * (follow ? 0.6 : 1) * (tired ? 0.8 : 1)
    addXp(subj, xp)
    stat(exam ? 'exams' : 'lessons')
    // teacher reaction and points
    await play(async (d) => {
        const mood = gr === 'O' || gr === 'E' ? 'happy' : gr === 'A' ? 'calm' : 'cross'
        const said = {
            O: 'Outstanding! Truly. Points to your house.',
            E: 'Very good work. Well done.',
            A: 'Acceptable. You can do better, I think.',
            P: 'Poor. Practise, please.',
            D: 'Dreadful. See me if you need help.',
            T: 'I... have no words. None.',
        }[gr]
        if (exam) {
            await d.narr(`You put down your quill. You think it went... ${GRADE_NAME[gr].toLowerCase()}. The results come in the summer.`)
        } else {
            await d.say(tid, said, mood)
            await d.narr(`Result: ${GRADE_NAME[gr]} (${score}).`)
        }
    })
    if (!exam) {
        if (gr === 'O') {
            points(G.flags.favour === tid ? 10 : 5, 'great work')
        } else if (gr === 'T') {
            points(-3, 'a disaster')
        }
        // a classmate at the next desk
        const mates = peopleAt(G, LESSON_PLACE[subj]).filter((id) => STUDENTS.some((s) => s.id === id) && G.rel[id]?.met)
        if (mates.length) {
            const m = mates[(Math.random() * mates.length) | 0]
            friend(m, 2)
            toast(`You worked next to ${personById(m).short}.`)
        }
    }
    if (gr === 'O' || gr === 'E') {
        trait(subj === 'defence' || subj === 'flying' ? 'courage' : 'wit', 1)
    }
}

/** Learn every spell that the levels and the year now allow. */
export function checkSpells(quiet = false) {
    for (const s of SPELLS) {
        if (!G.spells.includes(s.id) && level(s.subj) >= s.lvl && G.year >= s.year) {
            G.spells.push(s.id)
            if (!quiet) {
                toast(`New spell: ${s.words} (${s.name})`, 'big')
                note(`You learned ${s.words}.`)
            }
        }
    }
}

const EXAM_DAYS: Subject[][] = [
    ['charms', 'transfig'],
    ['potions', 'defence'],
    ['herbology', 'history'],
    ['astronomy', 'flying'],
    [],
]

modules.push(() => {
    lessonHook.run = (s) => lesson(s as Subject)
    onLevel.push(() => checkSpells())
    on.year.push(() => checkSpells())
    addAction({
        id: 'study',
        label: 'Study',
        desc: 'Read and practise. XP in a subject.',
        kind: 'learn',
        main: true,
        energy: 15,
        order: 20,
        where: (p) => ['library', 'common', 'ror', 'history'].includes(p.id),
        when: () => (G.part === 3 && G.place === 'library' ? false : true),
        run: async () => {
            const subs = subjects()
            let k = 0
            await play(async (d) => {
                k = await d.choose(subs.map((s) => `${SUBJ_SHORT[s]} (level ${level(s)})`))
            })
            const s = subs[k]
            const bonus = G.place === 'library' ? 1.25 : 1
            addXp(s, (16 + rank('wit') * 3) * bonus * (G.energy < 25 ? 0.7 : 1))
            trait('wit', 1)
            stat('study')
        },
    })
    addAction({
        id: 'read',
        label: 'Read a book from your bag',
        desc: 'A book you own gives XP once.',
        kind: 'learn',
        main: true,
        energy: 10,
        order: 21,
        when: () => (Object.keys(G.inv).some((k) => ITEMS[k]?.xp && !G.flags['read.' + k]) && G.part < 3 ? true : false),
        run: async () => {
            const k = Object.keys(G.inv).find((k) => ITEMS[k]?.xp && !G.flags['read.' + k])
            G.flags['read.' + k] = true
            await play((d) => d.narr(`You read "${ITEMS[k].name}" from cover to cover.`))
            addXp(ITEMS[k].xp as Subject, 45)
        },
    })
    addAction({
        id: 'practise',
        label: 'Practise spells',
        desc: 'Wand practice. Charms and Defence XP.',
        kind: 'learn',
        main: true,
        energy: 18,
        order: 22,
        where: (p) => ['courtyard', 'common', 'ror', 'defence', 'charms'].includes(p.id),
        when: () => (G.part === 3 ? false : true),
        run: async () => {
            const s: Subject = Math.random() < 0.5 ? 'charms' : 'defence'
            const score = await minigame('wand', {
                title: 'Spell practice',
                subj: s,
                level: level(s),
                year: Math.min(7, G.year),
                tired: G.energy < 25,
            })
            addXp(s, 10 + score * 0.18)
            trait('courage', 1)
        },
    })
    // Exams: at the Great Hall in the last week.
    addAction({
        id: 'exam',
        label: () => {
            const s = EXAM_DAYS[G.day]?.[G.part]
            return s ? `Sit the ${SUBJ_NAME[s]} exam` : 'Exam'
        },
        desc: () => (G.year === 5 ? 'OWL exam' : G.year === 7 ? 'NEWT exam' : 'End-of-year exam'),
        kind: 'lesson',
        main: true,
        energy: 15,
        order: 0,
        where: (p) => p.id === 'hall',
        when: () => {
            if (!isExamWeek(G) || G.part > 1) {
                return false
            }
            const s = EXAM_DAYS[G.day]?.[G.part]
            if (!s || (s === 'flying' && G.year > 1)) {
                const el = G.electives[G.part]
                return G.day === 3 && el && !G.exams[`y${G.year}.${el}`] ? true : false
            }
            return G.exams[`y${G.year}.${s}`] ? false : true
        },
        run: async () => {
            let s = EXAM_DAYS[G.day]?.[G.part]
            if (!s || (s === 'flying' && G.year > 1)) {
                s = G.electives[G.part]
            }
            if (s) {
                await lesson(s, true)
            }
        },
    })
})
