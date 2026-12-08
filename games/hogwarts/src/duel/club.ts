/* The Duelling Club ladder and duels in the corridors. */
import { peopleAt } from '../core/routine'
import { energy, friend, note, points, stage, stat, trait } from '../core/stats'
import { G, weekStamp } from '../core/state'
import { personById } from '../data/people'
import { addAction, endPart, on, play, refresh } from '../flow'
import { modules } from '../modules'
import { duel } from './duel'
import { LADDER, OPPONENTS } from './opponents'

const clubDay = () => (G.day === 2 || G.day === 4) && G.part === 2 && (G.year >= 2 || G.week >= 6) && G.year <= 7
const oppName = (id: string) => personById(id)?.short || OPPONENTS[id]?.name || id

modules.push(() => {
    addAction({
        id: 'club',
        label: () =>
            G.duel.rank >= LADDER.length
                ? 'Duelling Club: defend your title'
                : `Duelling Club: challenge ${oppName(LADDER[G.duel.rank])}`,
        desc: () => `Ladder place ${Math.min(G.duel.rank, LADDER.length - 1) + 1} of ${LADDER.length}. Wednesday and Friday evenings.`,
        kind: 'duel',
        main: true,
        energy: 25,
        order: 8,
        where: (p) => p.id === 'hall',
        when: () => (clubDay() ? true : G.part === 2 && (G.year >= 2 || G.week >= 6) ? 'The club meets on Wednesday and Friday evenings' : false),
        run: async () => {
            const top = G.duel.rank >= LADDER.length
            const id = top ? LADDER[LADDER.length - 1 - ((G.duel.wins + G.week) % 3)] : LADDER[G.duel.rank]
            if (!G.flags.clubMet) {
                G.flags.clubMet = true
                await play(async (d) => {
                    await d.say('tumblewick', 'Welcome, welcome to the Duelling Club! Wands up, bow, and no Unforgivable Curses, please. Ha!', 'happy')
                    await d.say('tumblewick', 'We have a ladder. Beat the duellist above you to climb it. The champion of the club is a seventh year who has not lost in two years.', 'calm')
                })
            }
            const about = OPPONENTS[id]?.about
            await play(async (d) => {
                await d.narr(`The tables are pushed back. A long platform stands in the middle of the hall. Your opponent: ${oppName(id)}.${about ? ' ' + about : ''}`)
            })
            const won = await duel(id, { title: top ? 'Duelling Club: title defence' : `Duelling Club, ladder place ${G.duel.rank + 1}` })
            stat('duels')
            if (won) {
                G.duel.wins++
                if (!top) {
                    G.duel.rank++
                }
                points(5, 'Duelling Club')
                trait('courage', 2)
                trait('ambition', 1)
                if (personById(id)) {
                    friend(id, stage(id) <= 1 ? 4 : 2)
                }
                if (G.duel.rank >= LADDER.length && !G.flags.champion) {
                    G.flags.champion = true
                    points(30, 'club champion')
                    note('You are the champion of the Duelling Club!')
                    await play((d) => d.say('tumblewick', 'Extraordinary! A new champion of the club! Oh, I must sit down.', 'shock'))
                }
            } else {
                G.duel.losses++
                trait('courage', 1)
                await play((d) => d.say('tumblewick', 'A fine effort! Watch how they duel, and try again next time.', 'calm'))
            }
        },
    })

    // Rivals sometimes start a duel in a corridor.
    on.enter.push(async (p) => {
        if (!['corridor', 'courtyard', 'stair'].includes(p.id) || G.part > 2 || G.acted) {
            return
        }
        if (G.flags.challengeWeek === weekStamp() || Math.random() > 0.35) {
            return
        }
        const here = peopleAt(G, p.id)
        const rival = here.find((id) => OPPONENTS[id] && G.rel[id]?.met && stage(id) <= 1)
        if (!rival) {
            return
        }
        G.flags.challengeWeek = weekStamp()
        const teacher = here.some((id) => personById(id)?.staff)
        let k = 0
        await play(async (d) => {
            await d.say(rival, 'Well, well. If it isn\'t {name}. Wands out, then, unless you are scared?', 'cross')
            k = await d.choose(['Accept the duel', 'Walk away'])
        })
        if (k === 1) {
            await play((d) => d.say(rival, 'Thought so.', 'happy'))
            friend(rival, -1, true)
            return
        }
        if (G.energy < 15) {
            await play((d) => d.narr('You are too tired to duel well, but you try anyway.'))
        }
        energy(-15, true)
        const won = await duel(rival, { title: 'A duel in the corridor' })
        stat('duels')
        if (won) {
            trait('courage', 2)
            friend(rival, 3)
            await play((d) => d.say(rival, 'Lucky. That was luck.', 'cross'))
        } else {
            trait('courage', 1)
            await play((d) => d.say(rival, 'Better luck next time, {name}.', 'happy'))
        }
        if (teacher || Math.random() < 0.25) {
            await play((d) => d.say('grubb', 'DUELLING! In MY corridor! Points, points from both of you!', 'cross'))
            points(-10, 'duelling in a corridor')
        }
        G.acted = true
        await endPart()
        refresh()
    })
})
