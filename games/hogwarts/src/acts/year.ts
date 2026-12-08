/* The school year: feasts, Quidditch, Christmas, the House Cup, the summer,
   electives, the new Defence teacher, and graduation. */
import { peopleAt } from '../core/routine'
import { REL_LVL, SUBJ_NAME, energy, friend, gold, item, note, rel, stage } from '../core/stats'
import { G, type Subject } from '../core/state'
import { WEEKS, YEAR_NAME } from '../core/time'
import { STUDENTS, defenceTeacher, personById } from '../data/people'
import { HOUSE_NAME, portrait } from '../gfx/people'
import { addAction, goPlace, on, play, refresh } from '../flow'
import { modules } from '../modules'
import { CARDS } from '../data/cards'
import { closeLayer, el, layer, pixImg, toast } from '../ui/dom'
import { GRADE_NAME } from './learn'
import { postLater } from './basic'

/* Quidditch: three matches a year. */
const MATCHES: { week: number; a: number; b: number }[] = [
    { week: 5, a: 0, b: 3 },
    { week: 10, a: 1, b: 2 },
    { week: 14, a: -1, b: -2 }, // the final: the two best houses so far
]
function matchToday() {
    if (G.day !== 5 || G.part > 1 || G.year > 7) {
        return null
    }
    return MATCHES.find((m) => m.week === G.week) || null
}
function teams(m: { a: number; b: number }): [number, number] {
    if (m.a >= 0) {
        return [m.a, m.b]
    }
    const order = [0, 1, 2, 3].sort((x, y) => G.points[y] - G.points[x])
    return [order[0], order[1]]
}

/** Points that the other students win for their houses each day. */
function housemates() {
    if (G.year > 7 || G.flags.away) {
        return
    }
    const school = G.day < 5 && G.week !== 13
    for (let h = 0; h < 4; h++) {
        const r = Math.random()
        let n = school ? Math.round(r * 7) - 1 : Math.round(r * 3)
        if (h === G.house) {
            n = Math.round(n * 0.6) // your housemates help, but you matter most
        }
        G.points[h] += n
    }
}

function houseCup(): number {
    let best = 0
    for (let h = 1; h < 4; h++) {
        if (G.points[h] > G.points[best]) {
            best = h
        }
    }
    return best
}

/** What each new Defence teacher says at the welcome feast. */
const HELLO: Record<string, string> = {
    marsh: 'G-good evening. I am s-s-so pleased to be here. Truly. Do not look at my hat.',
    sparkle: 'Me! Yes, me! You may have read my books. All fifteen of them. Signed copies after the feast!',
    ashdown: 'Good evening. I hope that we will learn a lot together. And eat a lot of chocolate.',
    grindle: 'Dark wizards do not wait for you to be ready. Neither do I. CONSTANT CARE!',
    pinkham: 'Hem, hem. Good evening, children. We will do things properly this year. The Ministry\'s way.',
    vex2: 'At last. This year, you will learn to defend yourselves. Or you will learn to regret it.',
    crale: 'You are in your last year. I expect excellence. I will accept nothing less.',
}

async function summer() {
    const y = G.year - 1 // the year that just ended
    const ex = Object.entries(G.exams).filter(([k]) => k.startsWith(`y${y}.`))
    const friends = STUDENTS.filter((p) => G.rel[p.id]?.met).sort((a, b) => rel(b.id).v - rel(a.id).v)
    await new Promise<void>((res) =>
        layer(
            el(
                'div',
                { class: 'card summer' },
                el('p', { class: 'kicker' }, 'Summer'),
                el('h2', null, `The end of your ${YEAR_NAME[y].toLowerCase()} year`),
                el('p', null, 'The train takes you home through green hills. A long summer, letters from friends, and then, again, the castle.'),
                ex.length
                    ? el(
                          'div',
                          null,
                          el('h3', null, y === 5 ? 'OWL results' : y === 7 ? 'NEWT results' : 'Exam results'),
                          el(
                              'ul',
                              null,
                              ex.map(([k, g]) => el('li', null, `${SUBJ_NAME[k.split('.')[1] as Subject]}: ${GRADE_NAME[g]}`))
                          )
                      )
                    : el('p', { class: 'muted' }, 'You did not sit any exams this year.'),
                el('h3', null, 'Friends'),
                friends.length
                    ? el(
                          'ul',
                          null,
                          friends.slice(0, 6).map((p) => el('li', null, `${p.short}: ${REL_LVL[stage(p.id)][1]}`))
                      )
                    : el('p', { class: 'muted' }, 'You kept to yourself this year.'),
                el(
                    'div',
                    { class: 'row end' },
                    el(
                        'button',
                        {
                            class: 'btn primary',
                            autofocus: true,
                            onclick: () => {
                                closeLayer()
                                res()
                            },
                        },
                        G.year > 7 ? 'Continue' : `On to the ${YEAR_NAME[G.year].toLowerCase()} year`
                    )
                )
            ),
            'full paper'
        )
    )
}

async function chooseElectives() {
    const opts: Subject[] = ['creatures', 'divination', 'runes']
    const chosen: Subject[] = []
    await new Promise<void>((res) => {
        const draw = () =>
            layer(
                el(
                    'div',
                    { class: 'card' },
                    el('h2', null, 'Choose two electives'),
                    el('p', null, 'From the third year, you take two more subjects. Choose two.'),
                    el(
                        'div',
                        { class: 'answers' },
                        opts.map((s) =>
                            el(
                                'button',
                                {
                                    class: 'btn answer' + (chosen.includes(s) ? ' primary' : ''),
                                    onclick: () => {
                                        const i = chosen.indexOf(s)
                                        i >= 0 ? chosen.splice(i, 1) : chosen.length < 2 && chosen.push(s)
                                        draw()
                                    },
                                },
                                `${SUBJ_NAME[s]}${s === 'creatures' ? ' (with Barnaby, at his hut)' : s === 'divination' ? ' (in the Astronomy Tower)' : ' (in the History classroom)'}`
                            )
                        )
                    ),
                    el(
                        'div',
                        { class: 'row end' },
                        el(
                            'button',
                            {
                                class: 'btn primary',
                                disabled: chosen.length !== 2,
                                onclick: () => {
                                    closeLayer()
                                    res()
                                },
                            },
                            'Done'
                        )
                    )
                ),
                'full paper'
            )
        draw()
    })
    G.electives = chosen
}

function cupText(n: number) {
    if (!n) {
        return ''
    }
    const times = n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`
    return `${HOUSE_NAME[G.house]} won the House Cup ${times} in your years.`
}

async function graduation() {
    const friends = STUDENTS.filter((p) => G.rel[p.id]?.met).sort((a, b) => rel(b.id).v - rel(a.id).v)
    const best = friends.filter((p) => stage(p.id) >= 6)
    const partner = friends.find((p) => rel(p.id).partner)
    const newts = Object.entries(G.exams).filter(([k, g]) => k.startsWith('y7.') && (g === 'O' || g === 'E')).map(([k]) => k.split('.')[1] as Subject)
    const topSubj = (Object.keys(G.xp) as Subject[]).sort((a, b) => (G.xp[b] || 0) - (G.xp[a] || 0))[0]
    const career: Record<string, string> = {
        defence: 'You train to be an Auror. Dark wizards learn your name, and they do not like it.',
        charms: 'You become a charm-maker. Your work fills the shop windows of the wizarding world.',
        potions: 'You become a potioneer, and your Draught of Peace is the best in the country.',
        herbology: 'You travel the world for rare plants, and later come back to teach Herbology.',
        transfig: 'You become a Transfiguration researcher. Professor McCrory is quietly very proud.',
        creatures: 'You work with dragons in the mountains. You lose an eyebrow, and gain a lifelong love.',
        astronomy: 'You map the sky for the Ministry, and name a small star after a friend.',
        history: 'You become a historian of magic, and your lectures, unlike some, keep people awake.',
    }
    const lines = [
        `Seven years ago, you sat under the Sorting Hat. Today you walk out of the Great Hall for the last time, ${G.pron === 'she' ? 'a witch' : G.pron === 'he' ? 'a wizard' : 'a graduate'} of ${HOUSE_NAME[G.house]}.`,
        career[topSubj] || 'You find your own way in the wizarding world, as you always did.',
        newts.length ? `Your NEWTs open many doors: ${newts.map((s) => SUBJ_NAME[s]).join(', ')}.` : 'Your NEWTs were not the best. It does not matter as much as people say.',
        best.length
            ? `${best.map((p) => p.short).join(', ')} ${best.length > 1 ? 'stay your closest friends' : 'stays your closest friend'} for life.`
            : 'You keep in touch with a few classmates, by owl, now and then.',
        partner ? `You and ${partner.short} stay together. At the station, nobody is surprised.` : '',
        G.flags.champion ? 'Your name stays on the Duelling Club wall for a long, long time.' : '',
        cupText(G.cups.filter((c) => c === G.house).length),
        G.cards.length >= CARDS.length ? 'And you have every wizard card. Every single one.' : '',
    ].filter(Boolean)
    await new Promise<void>((res) =>
        layer(
            el(
                'div',
                { class: 'card summer' },
                el('p', { class: 'kicker' }, 'Graduation'),
                el('h2', null, G.name),
                pixImg(portrait(G.look, 'happy'), 3, 'face'),
                lines.map((l) => el('p', null, l)),
                el('p', { class: 'muted' }, 'You can go on in free play: the castle is open, with no lessons.'),
                el(
                    'div',
                    { class: 'row end' },
                    el(
                        'button',
                        {
                            class: 'btn primary',
                            autofocus: true,
                            onclick: () => {
                                closeLayer()
                                res()
                            },
                        },
                        'Continue'
                    )
                )
            ),
            'full paper'
        )
    )
}

modules.push(() => {
    on.day.push(() => housemates())

    // A new year starts: summer, electives, the feast and the new teacher.
    on.year.push(async () => {
        if (G.flags.graduated) {
            return
        }
        const won = houseCup()
        G.cups.push(won)
        if (G.year > 7) {
            G.flags.graduated = true
            await graduation()
            G.points = [0, 0, 0, 0]
            note('You graduated from Hogwarts.')
            return
        }
        await summer()
        if (G.year === 3 && !G.electives.length) {
            await chooseElectives()
        }
        G.points = [0, 0, 0, 0]
        G.energy = 100
        postLater({ from: 'Your family', text: `Have a wonderful ${YEAR_NAME[G.year].toLowerCase()} year! Here is something for books.`, gold: 15 })
        G.flags.newYearFeast = true
        note(`Your ${YEAR_NAME[G.year].toLowerCase()} year begins.`)
    })
    on.day.push(async () => {
        if (G.flags.newYearFeast) {
            G.flags.newYearFeast = false
            const dt = defenceTeacher(G.year)
            await goPlace('hall', { quiet: true, force: true })
            await play(async (d) => {
                await d.narr('Back in the Great Hall. New first years shiver in front of the Sorting Hat. Your friends wave at you from the table.')
                await d.say('wyndgate', `Welcome back! This year we welcome a new teacher of Defence Against the Dark Arts: ${dt.name}!`, 'happy')
                await d.narr(personById(dt.id)?.about || '')
                await d.say(dt.id, HELLO[dt.id] || 'Good evening. I look forward to teaching you.', 'calm')
            })
            rel(dt.id).met = true
        }
    })

    // Feasts and holidays.
    on.part.push(async () => {
        if (G.year > 7 || G.flags.away) {
            return
        }
        if (G.week === 4 && G.day === 3 && G.part === 2) {
            await goPlace('hall', { quiet: true, force: true })
            await play(async (d) => {
                await d.narr('The Halloween feast! A thousand bats fly under the ceiling, the pumpkins grin, and the ghosts float in with a dance from the 1400s.')
                await d.narr('You eat until you cannot move.')
            })
            energy(30)
            for (const id of peopleAt(G, 'hall')) {
                if (G.rel[id]?.met && !personById(id)?.staff) {
                    friend(id, 2, true)
                }
            }
        }
        if (G.week === WEEKS && G.day === 5 && G.part === 2) {
            await goPlace('hall', { quiet: true, force: true })
            const won = houseCup()
            await play(async (d) => {
                await d.narr('The end-of-year feast. The hall is hung with the colours of the house that won the Cup...')
                const order = [0, 1, 2, 3].sort((a, b) => G.points[b] - G.points[a])
                await d.say(
                    'wyndgate',
                    `Another year gone! The points stand thus: in fourth place, ${HOUSE_NAME[order[3]]}, with ${G.points[order[3]]}. Third, ${HOUSE_NAME[order[2]]}, ${G.points[order[2]]}. Second, ${HOUSE_NAME[order[1]]}, ${G.points[order[1]]}.`,
                    'calm'
                )
                await d.say('wyndgate', `And in first place, with ${G.points[won]} points: ${HOUSE_NAME[won]}!`, 'happy')
                await d.narr(won === G.house ? 'Your table explodes in cheers. Somebody hugs you. Hats fly into the air!' : 'You clap politely. Next year, you think. Next year.')
            })
            if (won === G.house) {
                note(`${HOUSE_NAME[won]} won the House Cup!`)
            }
        }
    })

    // Holidays that start in the morning (a new day runs the day hooks, not the part hooks).
    on.day.push(async () => {
        if (G.year > 7) {
            return
        }
        if (G.week === 13 && G.day === 0) {
            toast('Easter holidays: no lessons this week. Time to revise!', 'big')
        }
        if (G.week === 9 && G.day === 0 && !G.flags[`xmas${G.year}`]) {
            G.flags[`xmas${G.year}`] = true
            let k = 0
            await play(async (d) => {
                await d.narr('The Christmas holidays came and went.')
                k = await d.choose(['You stayed at Hogwarts for Christmas', 'You went home for Christmas'])
            })
            if (k === 0) {
                const close = STUDENTS.filter((p) => stage(p.id) >= 4)
                await play(async (d) => {
                    await d.narr('Twelve Christmas trees in the Great Hall, crackers that explode with real mice, snowball fights in the courtyard.')
                    if (close.length) {
                        await d.narr(`On Christmas morning there are presents at the end of your bed, from ${close.map((p) => p.short).join(', ')}.`)
                    }
                })
                for (const p of close) {
                    item(p.likes.includes('sweets') ? 'cake' : 'frog', 1, true)
                    friend(p.id, 3, true)
                }
            } else {
                await play((d) => d.narr('Home: your own bed, too much food, and a lot of questions about school. You come back rested, with a new jumper.'))
                gold(10)
            }
            energy(100, true)
        }
        if (G.week === 11 && G.day === 0 && G.year >= 4) {
            const fans = STUDENTS.filter((p) => stage(p.id) >= 6 && !rel(p.id).partner)
            if (fans.length) {
                await play((d) => d.narr('Valentine\'s day. At breakfast a pink card lands on your plate. It is not signed, but the handwriting looks familiar...'))
            }
        }
    })

    // Quidditch matches on some Saturday mornings.
    addAction({
        id: 'match',
        label: () => {
            const m = matchToday()
            const [a, b] = m ? teams(m) : [0, 0]
            return m ? `Watch the match: ${HOUSE_NAME[a]} v ${HOUSE_NAME[b]}` : 'Quidditch'
        },
        desc: 'The whole school is in the stands.',
        kind: 'social',
        main: true,
        energy: 5,
        order: 2,
        where: (p) => p.id === 'pitch',
        when: () => (matchToday() ? true : false),
        run: async () => {
            const m = matchToday()
            if (!m) {
                return
            }
            const [a, b] = teams(m)
            const mine = a === G.house || b === G.house
            const pa = 0.5 + (a === G.house ? 0.1 : 0) - (b === G.house ? 0.1 : 0)
            const win = Math.random() < pa ? a : b
            const lose = win === a ? b : a
            await play(async (d) => {
                await d.narr(`The stands are full of ${HOUSE_NAME[a]} and ${HOUSE_NAME[b]} colours. Madam Hawkes blows her whistle, and fourteen brooms shoot into the sky.`)
                await d.narr(
                    `It is a hard game. Bludgers fly, a Chaser falls into the stands (she is fine), and at last the ${HOUSE_NAME[win]} Seeker dives... and catches the Snitch!`
                )
                await d.narr(mine ? (win === G.house ? 'Your house wins! You shout yourself hoarse.' : 'Your house loses. The common room is very quiet tonight.') : `${HOUSE_NAME[win]} wins, ${HOUSE_NAME[lose]} goes home sad.`)
            })
            G.points[win] += 50
            for (const id of ['rowan', 'mei']) {
                if (G.rel[id]?.met) {
                    friend(id, 2, true)
                }
            }
            if (win === G.house) {
                toast(`+50 points to ${HOUSE_NAME[win]} (Quidditch)`, 'good')
            }
            refresh()
        },
    })
})
