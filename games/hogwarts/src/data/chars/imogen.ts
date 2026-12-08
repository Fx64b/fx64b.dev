/* Imogen Crowe, Slytherin. Cool and ambitious, the best duellist in the
   year. She wants to win the Duelling Club ladder for a summer place with a
   famous duelling master, and she never lets anyone help. Starts cold. */
import { friend, trait, stage, points } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import { duel } from '../../duel/duel'
import type { CharContent } from './types'

const ID = 'imogen'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('A tall girl in Slytherin green is practising wand movements against an empty wall. Fast. Precise. Silent.')
        await d.say(ID, "You're blocking my light. ...You're {name}. Same year. I watched you in Defence.")
        await d.say(ID, "Imogen Crowe. I'm going to be the best duellist this school has seen in fifty years. Nice to meet you.")
        await d.say(ID, 'Your stance is wrong, by the way. Your feet are too close. You would fall over in a real duel.')
        const k = await d.choose([
            'Show me how to stand, then.',
            "Thanks. I'll beat you one day, you know.",
            "Nobody asked for your opinion.",
        ])
        if (k === 0) {
            await d.narr('She moves your foot with her own, without a word. Then she steps back.')
            await d.say(ID, "Better. You listen. That's rare.")
            friend(ID, 4)
        } else if (k === 1) {
            await d.say(ID, 'Good. Try. I need someone to beat who actually tries.', 'happy')
            friend(ID, 5)
            trait('ambition', 1)
        } else {
            await d.say(ID, "You'll get it anyway. Free of charge. Enjoy falling over.", 'cross')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ["I'm training. Talk to someone who has time to waste.", 'cross'],
            'I watched your Charms practice. You flick from the elbow. Stop it.',
            ['Rowan challenged me in the courtyard. He lost in nine seconds. I timed it.', 'calm'],
            "I don't do small talk. Small talk is for people who aren't going anywhere.",
            ["You're still here. Why are you still here?", 'cross'],
        ],
        new: [
            "Professor Tumblewick was a duelling champion. Look at him: tiny, on a pile of books. Never judge a wand by its size.",
            'Cassius thinks duelling is about style. Style is what you have left when you lose.',
            "Felix read every duelling book in the library. He still blinks before he casts. I told him. He didn't thank me.",
            ['Cold mornings are good for practice. Your hands wake up angry.', 'calm'],
            "Mei asked me to try out for Quidditch. Why would I chase a ball when I could chase a title?",
            "Nell sold me a 'lucky' wand polish. It's just boot polish. I knew. I bought it anyway. They needed the money.",
        ],
        friend: [
            ["{name}. You're late. I've been waiting... I mean, I happened to be here.", 'calm'],
            'I beat a sixth-year last night. He cried. I nearly said sorry. Nearly.',
            ['You held your guard well today. I noticed. Don\'t make it a big thing.', 'happy'],
            "The ladder is posted on Monday. I'm third. Third is the first loser with a good view.",
            "Spring means the club gets crowded. Everyone wants to duel when the sun's out. Amateurs.",
        ],
        close: [
            ['{name}! I won. Six in a row. I wanted you to be the first to know. ...You are the first. I checked.', 'happy'],
            "I used to think a friend would make me slow. You make me better. I've had to rethink a lot of things.",
            'My mother wrote. She asked about you. I told her you were my sparring partner. And my friend. In that order. No, the other order.',
            ["Imogen Crowe, asking for help. Write it in the History books. Page one.", 'happy'],
            "Summer with Master Okoro. Six weeks. I'll write every week. Short letters. Mostly about footwork.",
        ],
    },

    gift: {
        love: 'Oh. This is... actually useful. You thought about this. Thank you, {name}.',
        like: "Thank you. That's... kind. I'll use it.",
        meh: 'Hm. Thank you. I suppose.',
        hate: "Sweets? Really? I'm training. Give them to Nell. They'll sell them back to you.",
    },

    hang: [
        {
            title: 'Watching her practise',
            at: ['defence', 'courtyard'],
            min: 1,
            scene: async (d) => {
                await d.narr('Imogen is practising alone, hitting a straw dummy with a stream of fast, perfect spells.')
                await d.say(ID, "If you're going to stand there, stand there quietly. I'm working.", 'cross')
                await d.narr('Her spells are perfect. Her face is hard. She has clearly been here for hours.')
                const k = await d.choose([
                    'Ask her how she makes her spells so fast.',
                    "Tell her she's very good.",
                    "Tell her it's just a straw dummy, it can't fight back.",
                ])
                if (k === 0) {
                    await d.say(ID, '...Fine. Speed is in the wrist and the breath. Breathe out as you cast. Like this.')
                    await d.narr('She shows you. You try. It is a bit faster. She nods, once.')
                    await d.say(ID, 'You actually wanted to learn. Most people just want to watch me win.')
                    friend(ID, 6)
                    trait('ambition', 1)
                } else if (k === 1) {
                    await d.say(ID, 'I know. Very good is not the best.')
                    friend(ID, 2)
                } else {
                    await d.say(ID, 'Then you fight back. Go on. Wand up.', 'cross')
                    await d.narr('You decide not to. She smirks and goes back to the dummy.')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'Duelling books in the library',
            at: ['library'],
            min: 2,
            scene: async (d) => {
                await d.narr('Imogen has six duelling books open at once. She is writing notes in tiny, sharp letters.')
                await d.say(ID, "This one says always open with a shield. This one says never open with a shield. They're both by champions.")
                await d.say(ID, 'Which would you trust?')
                const k = await d.choose([
                    needTrait('wit', 2, 'Neither. It depends on your opponent. Watch them first.'),
                    'The one who won more duels.',
                    "Why not ask Professor Tumblewick? He was a champion.",
                ])
                if (k === 0) {
                    await d.say(ID, "...That's what my mother used to say. Watch first. Then strike.", 'shock')
                    await d.say(ID, "You're not stupid, {name}. I'll remember that.")
                    friend(ID, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(ID, 'Simple. Not wrong. Not right either.')
                    friend(ID, 3)
                } else {
                    await d.say(ID, "Ask a teacher? I don't ask for help. I'll work it out.", 'cross')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'Running the Grand Staircase',
            at: ['stair'],
            min: 3,
            scene: async (d) => {
                await d.say(ID, 'Duellists need legs. Stairs are free. Race me to the seventh floor.')
                await d.narr('You race. The stairs move halfway up. Imogen jumps a gap without looking. A portrait screams.')
                await d.narr('At the top she is breathing hard and, for once, almost laughing.')
                await d.say(ID, 'Again?')
                const k = await d.choose([
                    'Again. And this time I win.',
                    'Sit on the top step with her and catch your breath.',
                    "No way. You're mad.",
                ])
                if (k === 0) {
                    await d.narr('You race again. You lose by a step. She grins, a real grin.')
                    await d.say(ID, 'Close. Closer than anyone. Tomorrow, same time.', 'happy')
                    friend(ID, 7)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.narr('She hesitates. Then she sits too. The castle hums below you.')
                    await d.say(ID, "I never stop. I don't remember how. ...This is nice. Don't tell anyone.")
                    friend(ID, 6)
                } else {
                    await d.say(ID, 'Probably. Mad wins duels.')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'Duelling Club night',
            at: ['defence', 'hall'],
            min: 4,
            year: 2,
            scene: async (d) => {
                await d.narr('Duelling Club. Imogen wins her first match in seconds. Her second opponent is a big fifth-year who never stops attacking.')
                await d.narr('Between rounds she comes over, wiping her face, and speaks very low.')
                await d.say(ID, "He's strong. I can't out-hit him. Did you see anything? Anything at all?")
                const k = await d.choose([
                    'He always attacks twice, then he has to breathe. Shield, then strike.',
                    "You're better than him. Just believe it.",
                    "Maybe let this one go. It's just a club night.",
                ])
                if (k === 0) {
                    await d.narr('She nods once. In the next round she shields twice, then disarms him in one clean move.')
                    await d.say(ID, 'Shield, then strike. You saw that. You SAW that.', 'happy')
                    friend(ID, 8)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr('She wins, barely, after a long and painful duel.')
                    await d.say(ID, 'Believing helps less than you think. But thank you.')
                    friend(ID, 3)
                } else {
                    await d.say(ID, '"Just a club night." Nothing is just anything, {name}.', 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'Skimming stones at the lake',
            at: ['lake'],
            min: 5,
            scene: async (d) => {
                await d.narr('Imogen skims stones across the lake. Seven bounces. Eight. She does it the way she does everything: perfectly.')
                await d.say(ID, 'My mother taught me this. Before she stopped... doing things.')
                await d.say(ID, 'She was a duellist. A great one. Then she lost one match, in front of everyone. She never held a wand in a ring again.', 'sad')
                await d.say(ID, "She says: 'Never need anyone, Immy. Then nobody can let you down.'")
                const k = await d.choose([
                    needTrait('kindness', 2, "But you're allowed to need people. That's not losing."),
                    'Hand her a stone and skim one with her.',
                    'Your mother sounds very wise.',
                ])
                if (k === 0) {
                    await d.narr('She holds a stone for a long time without throwing it.')
                    await d.say(ID, "...That doesn't feel true. But I want it to be. That's new.", 'sad')
                    friend(ID, 8)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.narr('You throw. Three bounces. She throws. Nine. Then she shows you her grip, patiently, for a whole hour.')
                    friend(ID, 6)
                } else {
                    await d.say(ID, 'Wise. Yes. That is what I tell myself too.', 'sad')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'A day off in Hogsmeade',
            at: ['village', 'inn', 'sweetshop'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr('You have convinced Imogen to take one day off. She stands in the high street like a soldier on holiday.')
                await d.say(ID, 'What do people do on days off? Do they just... walk? Where to?')
                await d.say(ID, 'I feel like I am forgetting something. I keep reaching for my wand.')
                const k = await d.choose([
                    "Take her to the inn for a butterbeer and teach her to do nothing.",
                    'Take her to watch the people. Spot who would win a duel.',
                    'Give up and go and practise.',
                ])
                if (k === 0) {
                    await d.narr('She drinks her butterbeer very slowly, then, very slowly, she leans back in her chair.')
                    await d.say(ID, "Oh. Doing nothing is hard. I'm good at hard things. I'm going to be excellent at this.", 'happy')
                    friend(ID, 7)
                } else if (k === 1) {
                    await d.say(ID, "That old witch at the window. Wins every duel. Look at her eyes. Ha! This is fun. Is this allowed?", 'happy')
                    friend(ID, 6)
                    trait('wit', 1)
                } else {
                    await d.say(ID, 'Thank goodness. ...No. Wait. Let me try a bit longer.')
                    friend(ID, 2)
                }
            },
        },
    ],

    stages: {
        0: async (d) => {
            await d.narr('Imogen is waiting for you outside the Defence classroom, her wand already in her hand.')
            await d.say(ID, "I'm done being polite, {name}. You're in my way. In class, in the club, in everything.", 'cross')
            await d.say(ID, "From now on you're my rival. Every duel, I'll be there. And I'll win.", 'cross')
            const k = await d.choose(["Then I'll see you on the duelling floor.", "I don't want to be your enemy, Imogen."])
            if (k === 0) {
                await d.say(ID, 'Good. At least you have the nerve for it.')
            } else {
                await d.say(ID, "Then you shouldn't have got in my way.", 'cross')
            }
        },
        1: async (d) => {
            await d.narr('Imogen walks past you without a word. Then she stops.')
            await d.say(ID, "I thought you might be worth my time. I was wrong. It happens. Rarely.", 'cross')
            await d.narr('She walks on, wand in hand, toward the Defence classroom. Alone, as usual.')
        },
        3: async (d) => {
            await d.narr('Late in the evening. The Defence classroom is dark except for the flash of spells. Imogen is alone.')
            await d.say(ID, "Oh. It's you. I come here when everyone is asleep. Nobody watches. Nobody counts.")
            await d.say(ID, "The Duelling Club ladder. Every win, you climb. I'm going to be at the top. Not near it. At it.")
            const k = await d.choose(["Why does it matter so much?", 'Can I watch you practise?'])
            if (k === 0) {
                await d.say(ID, 'Because the top is the only place where nobody can tell you that you are not good enough.')
                friend(ID, 2)
            } else {
                await d.say(ID, '...Fine. Stand behind the line. And be quiet.')
                await d.narr('You watch her for an hour. She does not tell you to leave.')
                friend(ID, 2)
            }
        },
        4: async (d) => {
            await d.narr('Imogen sits down next to you at breakfast. That has never happened. She puts a letter on the table.')
            await d.say(ID, 'Read it. Quickly. Before I change my mind.')
            await d.narr("'Master Adaeze Okoro, duelling champion of Europe, will take one Hogwarts student for summer training. The winner of the Duelling Club ladder.'")
            await d.say(ID, 'One student. One summer. With the greatest duellist alive. She has taught three world champions.', 'happy')
            await d.say(ID, "That student will be me. I've never wanted anything this much. I've never told anyone that.")
            const k = await d.choose(["Then you'll get it.", 'Why tell me?'])
            if (k === 0) {
                await d.say(ID, 'Yes. I will.', 'happy')
            } else {
                await d.say(ID, "I don't know. You looked like someone who wouldn't laugh.")
            }
            friend(ID, 2)
        },
        5: async (d) => {
            await d.narr('After a lesson, Imogen asks you to stay. She is turning her wand in her fingers.')
            await d.say(ID, "Master Okoro once beat my mother. In the final, twenty years ago. Mother never duelled again.", 'sad')
            await d.say(ID, 'If I train with her... it feels like I am finishing what my mother left. Or betraying her. I can\'t tell which.')
            await d.say(ID, "And I can't ask anyone. Asking is weakness. That's what I was taught.")
            const k = await d.choose([
                needTrait('wit', 2, "You're not finishing her story. You're starting your own."),
                "Asking me isn't weakness. You just did it, and you're still standing.",
                'Maybe you should talk to your mother about it.',
            ])
            if (k === 0) {
                await d.say(ID, "My own. ...I've never thought of it like that. I've only thought of it as hers.", 'shock')
                friend(ID, 4)
            } else if (k === 1) {
                await d.narr('She looks down at her feet. They are still standing. She almost laughs.')
                await d.say(ID, "That's annoying. And true. Annoyingly true.")
                friend(ID, 3)
            } else {
                await d.say(ID, "Maybe. One day. We don't really talk. We discuss.", 'sad')
                friend(ID, 1)
            }
        },
        6: async (d) => {
            await d.narr('The Duelling Club. Imogen loses a match to Rowan Ashby. Her first loss all year. The room goes silent.')
            await d.narr('Later you find her on the Astronomy Tower, furious, her knuckles white on the rail.')
            await d.say(ID, 'Rowan. ROWAN. He just kept attacking. Like a bull. And I froze. I never freeze.', 'cross')
            await d.say(ID, "The final is in a few weeks. He'll be there. And I don't know how to beat him.", 'sad')
            await d.say(ID, "...You could spar with me. I'm not asking for help. I'm asking for a sparring partner. It's different.")
            await d.choose(["Of course. It's different.", "Is it, though?"])
            await d.say(ID, 'Shut up. Defence classroom. Bring your best. I will know if you hold back.', 'happy')
            startQuest('sparring')
        },
        7: async (d) => {
            await d.narr('Imogen finds you in the courtyard. She is holding a letter with a gold seal, and she is smiling. Openly. In public.')
            if (G.flags.imogenLadder) {
                await d.say(ID, 'Master Okoro wrote. She says she watched the final. She says my counter-shield was the best she has seen in years.', 'happy')
                await d.say(ID, "She asked who taught me to watch my opponents. I told her: my sparring partner, {name}.")
            } else {
                await d.say(ID, 'I wrote to my mother. A real letter. About the club, and about you. She wrote back four pages.', 'happy')
            }
            await d.say(ID, "I always thought I had to do everything alone. That's how you win, I thought.")
            await d.say(ID, "I was wrong. You're my best friend. That's how I win.")
            const k = await d.choose(['Best friends. And still rivals.', "Does that mean you'll finally let me win one?"])
            if (k === 1) {
                await d.say(ID, 'Absolutely not. Never. ...Maybe on your birthday. No. Not even then.', 'happy')
            } else {
                await d.say(ID, 'Always rivals. Best kind.', 'happy')
            }
        },
    },

    quest: {
        id: 'sparring',
        name: 'Sparring partner',
        giver: ID,
        blurb: 'Imogen lost to Rowan, and the ladder final is coming. Be her sparring partner, even if she will not call it help.',
        steps: [
            {
                text: 'Spar with Imogen in the Defence classroom',
                at: 'defence',
                act: 'Spar with Imogen',
                parts: [1, 2],
                energy: 20,
                run: async (d) => {
                    await d.narr('The Defence classroom, after lessons. Imogen has pushed the desks against the walls.')
                    await d.say(ID, "Duel me. Properly. Attack like Rowan does: hard, and without stopping. Don't be nice.")
                    const won = await duel(ID, { friendly: true, title: 'Sparring with Imogen' })
                    if (won) {
                        await d.say(ID, '...You beat me. With attack after attack. Just like him.', 'shock')
                        await d.say(ID, "So it's not a fluke. It's a gap. My shield comes a moment too late when I'm pushed. Good. Now I know.")
                        trait('courage', 1)
                    } else {
                        await d.say(ID, 'Good. You pushed hard. Harder than I thought.', 'calm')
                        await d.say(ID, "But I won because you slowed down after a hit. Rowan won't. He never slows down. I need to know how he thinks.")
                    }
                    await d.say(ID, 'The Duelling Club keeps records of every match in the library. If his habits are anywhere, they are there.')
                },
            },
            {
                text: "Study Rowan's duelling habits in the library",
                at: 'library',
                act: 'Read the Duelling Club records',
                parts: [0, 1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr("You find the Duelling Club records: fat ledgers with every match, every spell, in a judge's tiny writing.")
                    await d.narr("Rowan Ashby. Match after match. You make a list. He opens with an attack. Always.")
                    await d.narr('After he lands a hit, he attacks again. And again. But after two shields in a row against him, he gets impatient and tries a trick.')
                    await d.say('quillon', 'Those ledgers are two hundred years old. Turn the pages like they are made of butterfly wings.')
                    await d.narr('You copy it all out neatly. Shield, shield, then strike: Rowan will walk right into it.')
                },
            },
            {
                text: 'Give Imogen what you found',
                talk: ID,
                act: 'Show her your notes on Rowan',
                run: async (d) => {
                    await d.say(ID, 'What is that? Notes? On Rowan? ...You read two hundred years of ledgers for me?', 'shock')
                    await d.narr('She reads in silence. Her finger stops on one line. Shield twice, then he tries a trick.')
                    await d.say(ID, "This is it. This is the gap. I'd never have found it. I'd have just... trained harder. And lost.")
                    await d.say(ID, "{name}, I'm going to say something and you're not allowed to make a face.")
                    await d.say(ID, 'Thank you for your help. ...There. I said it. Help. Nobody died.', 'happy')
                    const k = await d.choose(['Nobody died. I told you so.', "You'd have done the same for me."])
                    if (k === 1) {
                        await d.say(ID, "Yes. I would. I didn't know that until now. That's the strange part.", 'happy')
                    } else {
                        await d.say(ID, "Don't push your luck. ...But yes. You told me so.", 'happy')
                    }
                    await d.narr("Two weeks later, in the final, Imogen shields twice. Rowan tries a trick. She disarms him in one clean move.")
                    await d.narr('The whole club cheers. Imogen looks straight past the crowd, finds you, and nods.')
                    G.flags.imogenLadder = true
                    friend(ID, 10)
                    trait('wit', 2)
                    trait('ambition', 3)
                    if (G.house === 3) {
                        points(10, 'the Duelling Club final')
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
                await d.say(ID, "Hogsmeade? With you? I'm training. Ask me again when I've won something. Or when you have.")
                return false
            }
            await d.say(ID, 'A date. Hogsmeade. With me.', 'shock')
            await d.say(ID, "...Yes. I'll schedule it. Between practice and practice. It will be the best part of the day.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('The sweet shop. Imogen, who hates sweets, stands in the middle of it looking deeply suspicious.')
                await d.say(ID, 'Everything here is sugar and noise. Why did I agree to this?')
                await d.say(ID, "Oh. Because you're here. Right. That's why.")
                const k = await d.choose(['Find her the most sour sweet in the shop.', 'Take her outside for a walk instead.'])
                if (k === 0) {
                    await d.narr('She eats a Sour Thunder Drop. Her face does something you have never seen. Then she laughs, hard.')
                    await d.say(ID, "That was horrible. Get me another one.", 'happy')
                } else {
                    await d.narr('You walk the high street. Snow falls. She lets her hand bump into yours, and then she keeps it there.')
                }
                friend(ID, 4)
            },
            async (d) => {
                await d.narr('Sunset at the lake. Imogen has left her wand in her bag. She keeps looking at the bag.')
                await d.say(ID, "I used to think the only feeling worth having was winning. This is better. I hate that it's better.")
                const k = await d.choose(['Take her hand.', 'Tell her you hate it too. Very much.'])
                if (k === 0) {
                    await d.narr('She laces her fingers with yours, firm, like a good grip on a wand. She does not let go until dark.')
                } else {
                    await d.say(ID, 'Ha. Liar. You love it. ...So do I.', 'happy')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Imogen asks you to the Defence classroom after hours. There are no dummies, no desks. Just her.')
            await d.say(ID, "I've prepared for this like a duel. I've studied your habits. You always say yes when you're happy.")
            await d.say(ID, '{name}. Will you be my partner? The kind of partner that has nothing to do with duelling.')
            await d.choose(['Yes. Obviously yes.', 'You studied my habits?'])
            await d.narr('She laughs, kisses your cheek, and then looks very pleased with herself, as if she has won a title.')
            await d.say(ID, "Best match I've ever won.", 'happy')
        },
    },

    duel: {
        ask: "A duel? Good. Don't hold back. I'll know.",
        win: "...You won. That was clean. Tomorrow, again. I won't lose twice.",
        lose: 'Too slow on the second spell. Again. And breathe out when you cast.',
    },
}

export default c
