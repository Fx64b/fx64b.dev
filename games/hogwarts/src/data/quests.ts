/* Castle quests: not tied to a classmate. They start when you meet the
   right person in the right place. */
import { addQuest, advanceQuest, startQuest, stepsHere } from '../core/quests'
import { addXp, friend, item, level, note, points, rank, trait } from '../core/stats'
import { G } from '../core/state'
import { actionSources, on, play } from '../flow'
import { modules } from '../modules'
import { giveCard } from '../acts/explore'
import { peopleAt } from '../core/routine'

modules.push(() => {
    // Quest steps that are done in a place show as actions there.
    actionSources.push(() =>
        stepsHere(G.place, G.part).map(({ id, step }) => ({
            id: 'q.' + id,
            label: step.act || step.text,
            desc: 'Quest: ' + step.text,
            kind: 'explore' as const,
            main: true,
            energy: step.energy || 0,
            order: 4,
            when: () => (step.need ? step.need() : true),
            run: async () => {
                const res: { ok: boolean | void } = { ok: true }
                await play(async (d) => {
                    res.ok = await step.run(d)
                })
                if (res.ok !== false) {
                    advanceQuest(id)
                }
            },
        }))
    )
    addQuest({
        id: 'dimmock-key',
        name: "The ghost's lost key",
        giver: 'dimmock',
        blurb: 'Professor Dimmock lost the key to his old desk in 1891. He would like it back. There is no hurry, he says.',
        steps: [
            {
                text: 'Look for the key on the Grand Staircase, in the dark corners (at night, with Lumos).',
                at: 'stair',
                act: 'Search the dark corners with Lumos',
                parts: [3],
                energy: 10,
                need: () => (G.spells.includes('lumos') ? true : 'Lumos'),
                run: async (d) => {
                    await d.narr('Lumos! Behind the base of a statue, in a hundred years of dust: a small, cold, silver key.')
                    item('oldkey', 1, true)
                },
            },
            {
                text: 'Give the key to Professor Dimmock in the History classroom.',
                talk: 'dimmock',
                act: 'Give him the silver key',
                run: async (d) => {
                    await d.say('dimmock', 'Ah... my key... You found it. Thank you, Mister... Miss... thank you.', 'happy')
                    await d.narr('He opens a desk that only he can see. He gives you something that a ghost cannot hold any more: an old wizard card.')
                    G.inv.oldkey = 0
                    delete G.inv.oldkey
                    G.cards.includes('merlin') ? giveCard(true) : (G.cards.push('merlin'), note('Rare card: Merlin.'))
                    addXp('history', 40)
                    points(10, 'helping a teacher')
                },
            },
        ],
    })
    addQuest({
        id: 'pinch',
        name: 'Mrs Pinch is missing',
        giver: 'grubb',
        blurb: 'The caretaker\'s cat has not come home. Mr Grubb is nearly human with worry.',
        steps: [
            {
                text: 'Look for the cat in the Owlery.',
                at: 'owlery',
                act: 'Look up into the rafters',
                parts: [0, 1, 2],
                energy: 8,
                run: async (d) => {
                    await d.narr('High up in the rafters, two yellow eyes. Mrs Pinch is stuck between the beams, and the owls are not happy.')
                    if (G.spells.includes('wingardium')) {
                        await d.me('Wingardium Leviosa!')
                        await d.narr('You float a crate up as a step. The cat walks down it as if it was her idea.')
                    } else {
                        await d.narr('You climb up on the perches. An owl bites your ear. But you get the cat.')
                        trait('courage', 2)
                    }
                },
            },
            {
                text: 'Bring Mrs Pinch back to Mr Grubb.',
                talk: 'grubb',
                act: 'Give back the cat',
                run: async (d) => {
                    await d.say('grubb', 'My sweet! My precious! Where were you?', 'shock')
                    await d.say('grubb', '...You. Hmph. Thank you. I will remember this. Maybe.', 'calm')
                    G.flags.grubbSoft = true
                    trait('kindness', 3)
                    points(5, 'kindness')
                },
            },
        ],
    })
    addQuest({
        id: 'fernsby-weed',
        name: 'Gillyweed for the greenhouse',
        giver: 'fernsby',
        blurb: 'Professor Fernsby needs fresh water-weed from the lake for her third years.',
        steps: [
            {
                text: 'Collect water-weed at the lake shore (by day).',
                at: 'lake',
                act: 'Pull up water-weed',
                parts: [0, 1, 2],
                energy: 12,
                run: async (d) => {
                    await d.narr('The weed is slimy and cold, and something under the water tugs back. You win.')
                    item('weed', 1, true)
                },
            },
            {
                text: 'Bring the weed to Professor Fernsby at the greenhouses.',
                talk: 'fernsby',
                act: 'Give her the water-weed',
                run: async (d) => {
                    await d.say('fernsby', 'Lovely! Fresh as a daisy, and twice as slimy. Well done, dear.', 'happy')
                    delete G.inv.weed
                    addXp('herbology', 35)
                    points(10, 'helping a teacher')
                    friend('kofi', 2, true)
                },
            },
        ],
    })
    addQuest({
        id: 'armour',
        name: 'The singing armour',
        giver: 'tumblewick',
        blurb: 'A suit of armour on the seventh floor sings sad songs all night. Its helmet is cracked.',
        steps: [
            {
                text: 'Mend the armour in the seventh-floor corridor (needs Reparo).',
                at: 'corridor',
                act: 'Cast Reparo on the cracked helmet',
                energy: 10,
                need: () => (G.spells.includes('reparo') ? true : 'Reparo'),
                run: async (d) => {
                    await d.me('Reparo!')
                    await d.narr('The crack closes. The armour stops in the middle of a sad song, clears its throat and sings a happy one, very loudly.')
                },
            },
            {
                text: 'Tell Professor Tumblewick.',
                talk: 'tumblewick',
                act: 'Tell him about the armour',
                run: async (d) => {
                    await d.say('tumblewick', 'A happy song? Oh dear. That is worse. No, no, well done! Ten points!', 'happy')
                    points(10, 'good charm work')
                    addXp('charms', 35)
                    giveCard()
                },
            },
        ],
    })
    addQuest({
        id: 'rumour-room',
        name: 'A room that is not there',
        giver: 'wyndgate',
        blurb: 'The headmaster once found a room full of chamber pots on the seventh floor. Or did he?',
        steps: [
            {
                text: 'Walk past the bare wall in the seventh-floor corridor and think hard about what you need (Wit 2).',
                at: 'corridor',
                act: 'Walk past the wall three times',
                energy: 10,
                need: () => (rank('wit') >= 2 ? true : 'Wit 2'),
                run: async (d) => {
                    await d.narr('Up and down, up and down. I need a place to think. A door appears in the stone.')
                    G.flags.ror = true
                    note('You found the Room of Requirement.')
                    trait('wit', 3)
                },
            },
        ],
    })

    // How the castle quests start.
    on.enter.push(async (p) => {
        const here = peopleAt(G, p.id)
        const meet = async (qid: string, who: string, lines: [string, string][]) => {
            if (G.quests[qid] || !here.includes(who) || G.acted) {
                return
            }
            await play(async (d) => {
                for (const [w, t] of lines) {
                    w ? await d.say(w, t, 'calm') : await d.narr(t)
                }
            })
            startQuest(qid)
        }
        if (p.id === 'history' && G.week >= 3) {
            await meet('dimmock-key', 'dimmock', [
                ['dimmock', '...and so... ah. You. Student. I have lost a key. A small silver key. Some time ago.'],
                ['dimmock', 'In 1891, I believe. On the stairs. If you see it... there is no hurry.'],
            ])
        }
        if (G.week >= 5 && ['stair', 'corridor', 'hall', 'courtyard'].includes(p.id)) {
            await meet('pinch', 'grubb', [
                ['grubb', 'You! Have you seen my cat? Grey, yellow eyes, knows what you did? She has not come home!'],
                ['', 'He looks more worried than angry. Almost.'],
            ])
        }
        if (p.id === 'greenhouse' && (G.year >= 2 || G.week >= 8)) {
            await meet('fernsby-weed', 'fernsby', [['fernsby', 'Oh, a helper! Could you fetch me some water-weed from the lake? My third years have eaten all of mine. Don\'t ask.']])
        }
        if (p.id === 'charms' && level('charms') >= 3 && G.year >= 2) {
            await meet('armour', 'tumblewick', [['tumblewick', 'Have you heard the armour on the seventh floor? Sad songs, all night! A cracked helmet, I think. Could you...?']])
        }
        if (p.id === 'hall' && G.part === 2 && (G.year >= 2 || G.week >= 12) && !G.flags.ror) {
            await meet('rumour-room', 'wyndgate', [
                ['wyndgate', 'Ah, {name}. Did you know that I once found a room full of chamber pots? On the seventh floor. I could never find it again.'],
                ['wyndgate', 'Perhaps I did not need chamber pots enough. Good night!'],
            ])
        }
    })
})
