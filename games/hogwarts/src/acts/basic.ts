/* Everyday actions: lessons, meals, rest and sleep, and the morning post. */
import { LESSON_PLACE } from '../core/routine'
import { SUBJ_NAME, energy, gold, item } from '../core/stats'
import { G } from '../core/state'
import { lessonAt } from '../core/time'
import { ITEMS } from '../data/items'
import { addAction, on, play } from '../flow'
import { toast } from '../ui/dom'

export interface Post {
    from: string
    text: string
    gold?: number
    item?: string
}
/** Letters for the next breakfast. */
export function postLater(p: Post) {
    ;(G.flags.post ||= []).push(p)
}

/** Lessons are filled in by the learning module; this is the fallback. */
export const lessonHook: { run: (subj: string) => Promise<void> } = {
    run: async () => {},
}

export function initBasic() {
    addAction({
        id: 'lesson',
        label: () => {
            const L = lessonAt(G)
            return L ? `Take part in ${SUBJ_NAME[L.subj]}` : 'Lesson'
        },
        desc: 'The lesson takes this part of the day.',
        kind: 'lesson',
        main: true,
        energy: 12,
        order: 1,
        where: (p) => {
            const L = lessonAt(G)
            return !!L && LESSON_PLACE[L.subj] === p.id
        },
        when: () => (G.flags.attended ? false : true),
        run: async () => {
            const L = lessonAt(G)
            G.flags.attended = true
            await lessonHook.run(L.subj)
        },
    })
    addAction({
        id: 'meal',
        label: () => (G.part === 0 ? 'Eat breakfast' : G.part === 1 ? 'Eat lunch' : 'Eat dinner'),
        desc: 'Food gives energy. It does not take the time of an action.',
        kind: 'rest',
        order: 5,
        where: (p) => p.id === 'hall',
        when: () => (G.part < 3 && !G.flags.meal ? true : G.part < 3 ? 'You are full.' : false),
        run: () => {
            G.flags.meal = true
            energy(G.part === 2 ? 20 : 12)
        },
    })
    addAction({
        id: 'rest',
        label: 'Rest',
        desc: 'Sit by the fire, read a comic, close your eyes.',
        kind: 'rest',
        main: true,
        order: 60,
        where: (p) => ['common', 'dorm', 'hospital', 'lake', 'courtyard', 'ror', 'inn'].includes(p.id),
        when: () => (G.part === 3 ? false : true),
        run: () => {
            energy(G.place === 'hospital' ? 45 : 30)
        },
    })
    addAction({
        id: 'bed',
        label: () => (G.part === 3 ? 'Go to sleep' : 'Go to bed early'),
        desc: () => (G.part === 3 ? 'Sleep well: full energy tomorrow.' : 'Skip the night: full energy, and a little extra.'),
        kind: 'rest',
        order: 2,
        where: (p) => p.id === 'dorm',
        when: () => (G.part >= 2 ? true : false),
        run: async () => {
            const early = G.part === 2
            G.flags.slept = true
            if (early) {
                G.part = 3 // the night passes
            }
            toast(early ? 'You sleep early and long.' : 'You sleep.')
        },
        main: true,
    })
    addAction({
        id: 'tobed',
        label: 'Go up to the dormitory',
        kind: 'rest',
        order: 3,
        where: (p) => p.id === 'common',
        run: async () => {
            const { goPlace } = await import('../flow')
            await goPlace('dorm', { force: true })
        },
    })
    addAction({
        id: 'down',
        label: 'Go down to the common room',
        order: 90,
        where: (p) => p.id === 'dorm',
        run: async () => {
            const { goPlace } = await import('../flow')
            await goPlace('common', { force: true })
        },
    })
    addAction({
        id: 'eat',
        label: 'Eat something from your bag',
        kind: 'rest',
        order: 70,
        when: () => (Object.keys(G.inv).some((k) => ITEMS[k]?.energy) ? true : false),
        run: async () => {
            const k = Object.keys(G.inv)
                .filter((k) => ITEMS[k]?.energy)
                .sort((a, b) => ITEMS[a].energy - ITEMS[b].energy)[0]
            item(k, -1, true)
            toast(`You eat the ${ITEMS[k].name.toLowerCase()}.`)
            energy(ITEMS[k].energy)
        },
    })

    // The morning post comes at breakfast.
    on.day.push(async () => {
        if (G.day === 0 && G.year <= 7) {
            postLater({ from: 'Your family', text: 'Here is your pocket money for the week. Eat properly and write more often!', gold: 5 })
        }
        const post: Post[] = G.flags.post || []
        G.flags.post = []
        if (!post.length) {
            return
        }
        await play(async (d) => {
            await d.narr(
                post.length === 1
                    ? 'At breakfast, an owl swoops down to your plate with a letter.'
                    : `At breakfast, ${post.length} owls swoop down to your plate.`
            )
            for (const p of post) {
                await d.narr(`From ${p.from}: "${p.text}"`)
                if (p.gold) {
                    gold(p.gold)
                }
                if (p.item) {
                    item(p.item)
                }
            }
        })
    })
}
