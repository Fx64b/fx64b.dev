/* Felix Brandt, Ravenclaw. Top of every class, and he lets you know it.
   His parents' letters demand top marks; he studies until he is ill. He
   warms up if you study with him, or beat him fairly. Starts cold. */
import { friend, trait, stage, level, points } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const ID = 'felix'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('A boy with neat hair and very clean glasses looks up from a book that is thicker than his arm.')
        await d.say(ID, "You're {name}. Same year as me. I've seen your name on the class lists. Somewhere below mine.")
        await d.say(ID, "Felix Brandt. I've already read the first-year books. And the second-year ones. In case you were wondering.")
        await d.say(ID, 'What did you get on the last Charms homework?')
        const k = await d.choose([
            'Not as much as you, I bet. But I will catch up. Watch me.',
            "I don't keep count. Do you want to study together some time?",
            'Does anyone actually like you?',
        ])
        if (k === 0) {
            await d.say(ID, 'Hm. Confident. We will see.', 'calm')
            await d.narr('He almost smiles. Then he remembers not to.')
            friend(ID, 4)
        } else if (k === 1) {
            await d.say(ID, "Study? Together? I suppose I could... supervise. If you don't talk too much.")
            friend(ID, 3)
        } else {
            await d.say(ID, "I'm not here to be liked. I'm here to be first.", 'cross')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ['I have no time. I have a Potions essay, and it will be perfect.', 'cross'],
            "Your wand work in Charms was sloppy today. I'm only saying it because nobody else will.",
            ['Please move. You are standing in my light.', 'cross'],
            "Professor Tumblewick gave me ninety-eight. I'm trying to find the missing two.",
            "Rowan asked to copy my homework. I said no. He called me a toad. I'm not a toad.",
        ],
        new: [
            'I read ahead to chapter nine. Chapter nine is very good. Not that you would know yet.',
            "Elodie got a better mark than me in Astronomy. I don't understand how. She draws on her charts.",
            ['I suppose your essay was... acceptable.', 'calm'],
            "Oswin explained Mandrakes to me. I didn't need it explained. It was helpful anyway.",
            "Winter is good for studying. There is nothing else to do. That's what I tell myself.",
            "Yusuf's quill exploded in the library again. Madam Quillon nearly exploded too.",
        ],
        friend: [
            ['{name}. I saved you a seat in the library. Not the best one. The second best. That is a compliment.', 'happy'],
            "I slept eight hours last night. It was odd. I feel very rested and very guilty.",
            'Imogen beat me in the Defence practice. I told her well done. It hurt. I think I am growing.',
            ['Did you hear Professor Vex laugh today? I thought it was a crow.', 'shock'],
            "Do you want my notes for History? Professor Dimmock talks to the wall, but the wall makes good points.",
            'Spring is exam season. My favourite season. I am trying to make it a little less my favourite.',
        ],
        close: [
            ["{name}! I got an E. An E! And the sky didn't fall. I checked. Twice.", 'happy'],
            'I wrote home that I like Charms because it is fun. Not because I am first. It felt like a spell.',
            "You're the only person I let borrow my good quill. Don't tell Yusuf. He'll take it apart.",
            ["Kofi taught me a muggle card game. I lost nine times. I enjoyed it. I'm worried about myself.", 'happy'],
            'Summer reading list? I made us one. It has jokes in it. Well. One joke. I worked very hard on it.',
        ],
    },

    gift: {
        love: 'For me? This is... this is actually useful. And interesting. Thank you, {name}. I mean it.',
        like: "Thank you. That's kind. I will use it. Carefully.",
        meh: "Oh. Thank you. I'm sure it has... value.",
        hate: "Is this a joke? I don't have time for jokes, {name}.",
    },

    hang: [
        {
            title: 'A quiz in the library',
            at: ['library'],
            min: 1,
            scene: async (d) => {
                await d.narr('Felix sits behind a wall of books. He sees you and narrows his eyes.')
                await d.say(ID, "If you are going to sit there, you can be useful. I'll test you. Ten questions. You won't get five.", 'cross')
                await d.say(ID, 'Question one. What is the wand movement for the Levitation Charm?')
                const k = await d.choose([
                    needTrait('wit', 2, "Swish and flick. And question two is about Fire-Making, isn't it?"),
                    "I don't know. Will you show me?",
                    "I don't need a test from you.",
                ])
                if (k === 0) {
                    await d.say(ID, '...How did you know that?', 'shock')
                    await d.say(ID, "Fine. You're not entirely hopeless. Question three is very hard. Prepare yourself.")
                    friend(ID, 6)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr('He sighs, very loudly. Then he shows you. Then he shows you again, slower, and corrects your wrist.')
                    await d.say(ID, 'There. Now you know. Not that I care if you know.')
                    friend(ID, 5)
                } else {
                    await d.say(ID, "Then don't sit at my table.", 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'Charms homework, side by side',
            at: ['common', 'library', 'charms'],
            min: 2,
            scene: async (d) => {
                await d.narr('You both have the same Charms essay. Felix has already written three pages. You have written the title.')
                await d.say(ID, "Your title is spelled wrong. 'Charm' has no 'e' at the end.")
                await d.say(ID, 'Here. I made a list of the key points. Not for you. I just had a spare one.')
                await d.narr('The list is very neat. It is also clearly made for you: it says {name} at the top.')
                const k = await d.choose([
                    'Thank you, Felix. That was kind of you.',
                    "I'll do it my own way, thanks.",
                    'Can I just copy your essay?',
                ])
                if (k === 0) {
                    await d.say(ID, "Kind? It's not kind. It's efficient. ...You're welcome.", 'happy')
                    friend(ID, 6)
                } else if (k === 1) {
                    await d.say(ID, 'Fine. Good. Own way. That is... actually the right attitude. Annoying.')
                    friend(ID, 3)
                    trait('ambition', 1)
                } else {
                    await d.say(ID, 'No. Absolutely not. Never. Not in a hundred years.', 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'Taking apart a Remembrall',
            at: ['common', 'courtyard'],
            min: 3,
            scene: async (d) => {
                await d.narr('Felix has a cracked Remembrall and a set of tiny tools. He is not reading. That is new.')
                await d.say(ID, 'It turns red when you forget something. Mine is always red. I wanted to see why.')
                await d.say(ID, "I think it's broken. Or I forget a lot of things. I'd rather it's broken.")
                await d.narr('The glass glows red, then a slow, deep red.')
                const k = await d.choose([
                    'Maybe you forgot to have fun this week.',
                    'Help him open the brass ring at the bottom.',
                    "It's just a toy. Why bother?",
                ])
                if (k === 0) {
                    await d.narr('He stares at you. The Remembrall slowly turns clear.')
                    await d.say(ID, "That... that is not scientific. That is not allowed to be the answer.", 'shock')
                    await d.say(ID, "I'm writing it down anyway.", 'happy')
                    friend(ID, 7)
                } else if (k === 1) {
                    await d.say(ID, 'Careful. Careful... yes! Look at the little gears. Somebody made this with love.', 'happy')
                    friend(ID, 5)
                    trait('wit', 1)
                } else {
                    await d.say(ID, 'Everything is a toy if you do not understand it.')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'Staying awake in History',
            at: ['history', 'library'],
            min: 4,
            scene: async (d) => {
                await d.narr("Professor Dimmock's voice drifts through the room like fog. Felix pinches his own arm to stay awake.")
                await d.say(ID, "I can't fall asleep. If I fall asleep I miss a date. If I miss a date I lose a mark.")
                await d.say(ID, 'Talk to me. Quietly. Tell me something interesting. Anything.')
                const k = await d.choose([
                    'Tell him a ridiculous made-up History fact, very seriously.',
                    'Take notes for him and tell him to rest his eyes.',
                    'Fall asleep yourself.',
                ])
                if (k === 0) {
                    await d.say(ID, 'The Goblin Rebellion of 1612 was caused by a... rude sandwich? Is that... are you...', 'shock')
                    await d.narr("Felix laughs out loud. Professor Dimmock floats through the wall and doesn't notice.")
                    friend(ID, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(ID, "I can't let you... well... only for five minutes. Write neatly.")
                    await d.narr('He is asleep in ten seconds. You take very neat notes.')
                    friend(ID, 6)
                    trait('kindness', 1)
                } else {
                    await d.narr('You both wake up at the bell. Felix looks at you with horror.')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'A walk instead of revision',
            at: ['courtyard', 'lake'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr('You have talked Felix into ten minutes outside. He holds a book anyway, like a safety blanket.')
                await d.say(ID, 'This is ridiculous. There is a test on Friday. The air will still be here after Friday.')
                await d.say(ID, '...It is very nice air, though.')
                await d.narr('Mei flies over the pitch in the distance. Bea is feeding the ducks. Nobody is studying at all.')
                await d.say(ID, "How do they do it? Just... be here? Doesn't it feel like falling behind?")
                const k = await d.choose([
                    'Resting is part of learning. Your brain needs it.',
                    'Take the book from him and put it in your bag.',
                    "You're right. Let's go back in.",
                ])
                if (k === 0) {
                    await d.say(ID, 'Is that true? Is there a source for that?')
                    await d.say(ID, "...Matron Wilkes would say so. Fine. Ten more minutes. Not eleven.", 'happy')
                    friend(ID, 6)
                } else if (k === 1) {
                    await d.say(ID, 'Hey! That is my... oh. Oh, my hands feel strange without it.', 'shock')
                    await d.narr("He laughs, a little wildly. Then he lies down on the grass. You've never seen him lie down.")
                    friend(ID, 8)
                    trait('courage', 1)
                } else {
                    await d.say(ID, 'Yes. Good. Sensible.', 'sad')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'The quill and book shop',
            at: ['bookshop', 'village'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr('Felix walks into the quill and book shop like a child into a sweet shop.')
                await d.say(ID, 'Look at this. A self-inking quill. And this one writes in different colours when you lie.')
                await d.say(ID, 'I could buy the revision guide... or this book. "Ninety-Nine Charms Nobody Needs". It looks so silly.')
                await d.say(ID, 'Which one should I get?')
                const k = await d.choose([
                    'The silly one. You deserve something just for fun.',
                    'The revision guide. Exams are coming.',
                    'Neither. Buy me a butterbeer instead.',
                ])
                if (k === 0) {
                    await d.say(ID, '"A charm to make socks sing." That is useless. That is wonderful. I am buying it.', 'happy')
                    friend(ID, 8)
                } else if (k === 1) {
                    await d.say(ID, 'Yes. Of course. That is the right choice.')
                    await d.narr('He looks back at the silly book on his way out.')
                    friend(ID, 2)
                } else {
                    await d.say(ID, 'Ha. Nice try, {name}. You buy the butterbeer. I bought the last one.', 'happy')
                    friend(ID, 4)
                }
            },
        },
    ],

    stages: {
        0: async (d) => {
            await d.narr('Felix steps in front of you in the corridor. He is holding a list of marks.')
            await d.say(ID, "So. You beat me on one test and you think you're clever. Or you laugh at me with the others.", 'cross')
            await d.say(ID, "Fine. From today we are rivals. Every test. Every essay. I'll be first, and you'll watch.", 'cross')
            const k = await d.choose(['Fine. May the best student win.', "I never wanted to fight you, Felix."])
            if (k === 0) {
                await d.say(ID, 'The best student will win. That is the point. It will be me.', 'cross')
            } else {
                await d.say(ID, "...Then you shouldn't have made it so easy to hate you.", 'sad')
            }
        },
        1: async (d) => {
            await d.narr("Felix looks at you across the classroom with something cold in his face.")
            await d.say(ID, "I see. You're one of those people who think marks don't matter. Must be nice.", 'cross')
            await d.say(ID, "Some of us don't get to think that.")
            await d.narr('He turns back to his book before you can answer. His hand is shaking a little.')
        },
        3: async (d) => {
            await d.narr('At breakfast, an owl drops a stiff grey letter in front of Felix. He reads it and goes very pale.')
            await d.narr('He folds it small, then smaller, then pushes it into his pocket.')
            await d.say(ID, "It's nothing. My father. He likes to know my marks. All of them. Every week.")
            await d.say(ID, 'You did well in Transfiguration, by the way. I saw. ...I was not looking on purpose.')
            const k = await d.choose(['Thanks. You did better, of course.', 'Is your father always like that?'])
            if (k === 0) {
                await d.say(ID, 'Of course. ...Thank you for saying it, though.')
            } else {
                await d.say(ID, "Like what? He's... thorough. Brandts are thorough. Excuse me.", 'sad')
            }
            friend(ID, 2)
        },
        4: async (d) => {
            await d.narr('Felix is in the library long after everyone else has gone to dinner.')
            await d.say(ID, "Sit down if you like. I'm revising. Again.")
            await d.say(ID, 'My older sister left school with twelve O.W.L.s. Twelve. All O. My father has them framed. In the hall.')
            await d.say(ID, "When I got an E in my first test, he wrote: 'We expected more.' Three words. I've read them a hundred times.", 'sad')
            const k = await d.choose([
                'An E is a very good mark, Felix.',
                needTrait('courage', 2, 'That is not fair. You should tell him so.'),
                'Then you had better study harder.',
            ])
            if (k === 0) {
                await d.say(ID, '...Is it? Everyone says that. I just never believed it was about me.')
                friend(ID, 3)
            } else if (k === 1) {
                await d.say(ID, 'Tell him? Nobody tells my father anything. You just... wait for the next letter.', 'shock')
                await d.say(ID, "But. Thank you. Nobody's ever said it wasn't fair.")
                friend(ID, 4)
            } else {
                await d.say(ID, 'Yes. That is what I thought you would say. That is what everyone says.', 'sad')
                friend(ID, -2)
            }
        },
        5: async (d) => {
            await d.narr('Felix has dark rings under his eyes. His tea has gone cold. There are three empty ink bottles next to him.')
            await d.say(ID, "I haven't slept much. Exams are in eleven weeks. Eleven! That's nothing.")
            await d.say(ID, "Do you ever think what would happen if you weren't the best at something? Would anyone still... want you around?")
            await d.say(ID, 'Never mind. Stupid question. Forget it.', 'sad')
            const k = await d.choose(['I like you around. And it has nothing to do with marks.', "You're tired. Go to bed, Felix."])
            if (k === 0) {
                await d.narr('He takes his glasses off and cleans them for a long time.')
                await d.say(ID, "That's... I'm going to need a minute. And possibly a book about that.", 'sad')
                friend(ID, 3)
            } else {
                await d.say(ID, 'After one more chapter. Two. ...Fine. One.')
                friend(ID, 1)
            }
        },
        6: async (d) => {
            await d.narr('In Charms, Felix stands up to answer a question. He sways, grabs the desk, and laughs it off.')
            await d.say(ID, "I'm fine. I'm fine. I just stood up too fast. And didn't eat. Or sleep. It's fine.")
            await d.narr('After the lesson, he walks straight into a suit of armour, says "sorry" to it, and sits down on the floor.')
            await d.say(ID, '{name}... I think I might not be fine.', 'sad')
            await d.narr('You help him up. By evening, Matron Wilkes has put him to bed in the hospital wing.')
            startQuest('topmarks')
        },
        7: async (d) => {
            await d.narr('Felix runs up to you in the Great Hall. Felix does not run. Felix walks quickly at most.')
            await d.say(ID, '{name}! I got a letter. From home. Read it. No, wait, I will read it. You listen.', 'happy')
            await d.say(ID, "'Dear Felix. Your mother and I are proud of you. Please sleep. We would like to meet your friend {name}.'")
            await d.say(ID, 'They want to meet you. You! The person who made me lie down on the grass.', 'happy')
            await d.say(ID, "I've never had a best friend. I didn't think I had time. I had time. I just didn't have you yet.")
            const k = await d.choose(['Best friends, Felix. Even if you beat me in every test.', "Second best friend. I'll catch up."])
            if (k === 1) {
                await d.say(ID, 'Ha! Very funny. ...Very funny. I did laugh. I want that recorded.', 'happy')
            } else {
                await d.say(ID, "I won't beat you in every test. I'll let you win one. Maybe. Don't count on it.", 'happy')
            }
        },
    },

    quest: {
        id: 'topmarks',
        name: 'Top marks',
        giver: ID,
        blurb: 'Felix studied himself into the hospital wing. Help him rest, and help him say the truth to his parents.',
        steps: [
            {
                text: 'Visit Felix in the hospital wing',
                at: 'hospital',
                act: 'Sit by Felix\'s bed',
                parts: [0, 1, 2],
                energy: 10,
                run: async (d) => {
                    await d.narr('Felix is in a white bed, wrapped in blankets, trying to read a book under the covers.')
                    await d.say('wilkes', 'Three days of rest, Mr Brandt. Not three days of reading in bed. I see that book.')
                    await d.say(ID, 'Yes, Matron. ...She sees everything. She saw the second book too.', 'sad')
                    await d.say(ID, "{name}, my Charms notes. The essay. It's due tomorrow. If I don't hand it in, it's a zero.")
                    await d.say(ID, 'Will you take it to Professor Tumblewick? And tell him... tell him why it is late. Please.')
                    await d.narr('He hands you a stack of very neat, very long notes. There are thirty pages for a two-page essay.')
                },
            },
            {
                text: "Take Felix's notes to Professor Tumblewick",
                talk: 'tumblewick',
                act: "Give him Felix's notes",
                run: async (d) => {
                    await d.say('tumblewick', "Ah! Mr Brandt's notes. Thirty pages? Good gracious. For a two-page essay!", 'shock')
                    await d.say('tumblewick', "In the hospital wing, you say? Well. Tell him there is no rush. None at all.")
                    await d.say('tumblewick', "And tell him something else from me. A clever wizard knows when to put the wand down.")
                    await d.say('tumblewick', "I knew a young duellist once who never rested. He lost his last match asleep on his feet. That was me.", 'happy')
                    await d.narr('You bring the message back to Felix. He reads the little note the professor added at the end, twice.')
                    await d.say(ID, "'Outstanding work. Now go to sleep.' ...I want to write home. The real version. Will you help me?")
                },
            },
            {
                text: 'Help Felix write an honest letter home, in the library',
                at: 'library',
                act: 'Write the letter with Felix',
                parts: [0, 1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr('Felix, out of bed at last, sits with a blank page. He has written "Dear Father" and stopped.')
                    await d.say(ID, 'I always write my marks. Only my marks. What do I write instead?')
                    const k = await d.choose([
                        "Write that you're tired, and that you need them to be proud anyway.",
                        'Write about the things you love here. Not the grades.',
                        needTrait('wit', 3, 'Write the marks. Then write what each one cost you.'),
                    ])
                    if (k === 0) {
                        await d.say(ID, "'I am tired. I have been ill. I need you to be proud of me even when I am second.' ...That's terrifying.")
                    } else if (k === 1) {
                        await d.say(ID, "'I love Charms. I have a friend called {name}. We lay on the grass once.' ...Is that allowed in a letter?")
                    } else {
                        await d.say(ID, "'Ninety-eight in Charms. It cost me three nights of sleep and a fight with a suit of armour.' Oh. Oh, that's good.")
                    }
                    await d.narr('He writes for a long time. Then he folds the letter, carefully, and does not fold it smaller.')
                    await d.say(ID, "I'll send it. Tonight. Before I can be clever enough to talk myself out of it.")
                    await d.say(ID, "Thank you, {name}. You're the first person who helped me be worse at something. In a good way.", 'happy')
                    G.flags.felixLetter = true
                    friend(ID, 10)
                    trait('kindness', 3)
                    trait('wit', 2)
                    if (level('charms') >= 3) {
                        points(10, 'helping a classmate')
                    } else {
                        points(5, 'helping a classmate')
                    }
                },
            },
        ],
    },

    romance: {
        ask: async (d) => {
            if (stage(ID) < 6) {
                await d.say(ID, 'Hogsmeade? With me? I... have a revision timetable. Ask me again when I have learned to ignore it.')
                return false
            }
            await d.say(ID, 'Hogsmeade. You and me. As in... a date?', 'shock')
            await d.say(ID, "I'll need to move some revision. I'll move all of it. Yes. Yes, {name}. I'd like that.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('The inn is warm and full. Felix holds his butterbeer with both hands like it might be a test.')
                await d.say(ID, "I made a list of things to talk about. In case I froze. I've already frozen. Number one is the weather.")
                const k = await d.choose(['Throw the list in the fire.', 'Read number two, then.'])
                if (k === 0) {
                    await d.narr('He hesitates, then tosses it in. It goes up in a little green flame.')
                    await d.say(ID, "Oh, that's freeing. That's very freeing. Hello. I like your face. ...Too much? Not on the list.", 'happy')
                } else {
                    await d.say(ID, "Number two: 'Ask what they like about me.' Oh no. I didn't think you'd actually look.", 'shock')
                    await d.narr('You tell him. He goes red to the ears and stays that way for an hour.')
                }
                friend(ID, 4)
            },
            async (d) => {
                await d.narr('Sunset at the lake. Felix has left his books inside. All of them. He keeps reaching for a pocket that is empty.')
                await d.say(ID, "It's strange. Two years ago I'd have thought this was a waste of an evening.")
                await d.say(ID, "Now I think it might be the only evening I'll remember from this year.")
                const k = await d.choose(['Take his hand.', 'Tell him you will remember it too.'])
                if (k === 0) {
                    await d.narr('His hand is cold and a bit inky. He holds on very carefully, as if it were an exam answer he is sure of.')
                } else {
                    await d.say(ID, "Good. Then it's in two memories. That's a much safer backup.", 'happy')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Felix asks you to meet him in the library, in the second-best seat. He looks like he is about to sit an exam.')
            await d.say(ID, "{name}. I've studied this question for weeks. There is no textbook. It's very annoying.")
            await d.say(ID, 'Would you... be my partner? Not study partner. The other kind. The better kind.')
            await d.choose(['Yes, Felix.', 'Is that your final answer?'])
            await d.narr('He laughs, the real laugh, and kisses your cheek very quickly. Madam Quillon pretends not to see.')
            await d.say(ID, 'Top marks. For both of us.', 'happy')
        },
    },

    duel: {
        ask: "A duel? Fine. I've read every book on duelling theory. Theory is the same as practice. Mostly.",
        win: "You won. Fairly. That is... I'll need to read another book. Well done, {name}. Really.",
        lose: "I won. Of course. ...You were good, though. Better than last time. I noticed.",
    },
}

export default c
