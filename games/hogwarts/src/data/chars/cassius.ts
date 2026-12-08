/* Cassius Vane, Slytherin. Old family, old money, old ideas. Sharp words,
   and something sad under them: his father's cold letters, and a secret
   love of muggle adventure novels. Starts as a rival. */
import { friend, trait, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const ID = 'cassius'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('A pale boy in robes that cost more than your whole trunk looks you up and down, slowly.')
        await d.say(ID, "Cassius Vane. You will have heard the name. We're in the same year, I'm told. A pity about the year.")
        await d.say(ID, "And you are... {name}. From which family? No, don't tell me. I can see from the shoes.")
        const k = await d.choose([
            'My shoes are very happy, thank you. Yours look like they bite.',
            needTrait('wit', 2, 'From the family of people who know your shoes are last year\'s.'),
            'From a family that taught me manners. Yours clearly did not.',
        ])
        if (k === 0) {
            await d.say(ID, 'Hm. They do bite, actually. Dragon leather.')
            await d.narr('For a moment, something like a smile. It is gone before you can be sure.')
            friend(ID, 4)
        } else if (k === 1) {
            await d.say(ID, '...They are NOT last year\'s.', 'shock')
            await d.say(ID, 'You have a tongue on you. How irritating. How rare.')
            friend(ID, 5)
            trait('wit', 1)
        } else {
            await d.say(ID, 'Manners. How quaint. Run along.', 'cross')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ["Oh, look. It's {name}. The day was going so well.", 'cross'],
            'Do step aside. This corridor was built for people with somewhere to be.',
            ['Is that a stain on your robe, or a fashion choice? Either way, tragic.', 'cross'],
            "Rowan Ashby tried to talk to me about Quidditch. I'll need a week to recover.",
            'I have nothing to say to you. I am saying it now, so you know.',
            ["My father says people like you are why the standards have fallen. I'm inclined to agree today.", 'cross'],
        ],
        new: [
            "Imogen beat a fifth-year in the Duelling Club. She'll be impossible all week. She deserves it.",
            "Professor Vex gave me an E. He looked as if it hurt him. It hurt me more.",
            "Winter in the dungeons. The lake goes green-black outside the windows. It's rather beautiful. Don't repeat that.",
            ['Your tie is crooked. No. The other way. ...Fine, come here.', 'calm'],
            "Nell sold me a pair of cufflinks. I'm fairly sure they were mine to begin with.",
            "Felix Brandt corrected my Latin. I corrected his face. With a look. Only a look.",
        ],
        friend: [
            ["Ah, {name}. You may walk with me. It's an honour, you understand. A small one.", 'happy'],
            "Mother sent new gloves. Father sent a list of my faults. Both are very well made.",
            "I read on the Astronomy Tower now. Nobody goes up there in the day. Except Elodie, who doesn't count. She's nice.",
            ['Have you ever been on a ship? A real one? ...No reason. Just asking.', 'calm'],
            "Spring makes the courtyard smell of grass. It's very common. I like it.",
        ],
        close: [
            ["{name}. I finished 'The Captain of the Lost Star'. The ending. I may have wept. You'll tell no one.", 'sad'],
            "You're the only person who calls me Cass. Don't let it go to your head. Do keep doing it.",
            ['Imogen asked why I smile more. I said indigestion. She did not believe me.', 'happy'],
            "When we leave school, I'll go somewhere far. By ship. You'll come. That's not a question.",
            "I wrote to Father about my marks. Then I wrote you a list of books. Guess which letter I enjoyed.",
        ],
    },

    gift: {
        love: 'This is... in fact, perfect. You have taste, {name}. I am almost alarmed.',
        like: 'Acceptable. More than acceptable. Thank you.',
        meh: 'How... thoughtful. I shall find a drawer for it.',
        hate: "Is this meant to be an insult? Because I respect a good insult, and this isn't one.",
    },

    hang: [
        {
            title: 'Words on the stairs',
            at: ['stair', 'courtyard', 'hall'],
            min: 0,
            scene: async (d) => {
                await d.narr('Cassius blocks your way on the stairs, with two Slytherin fourth-years watching for fun.')
                await d.say(ID, "Where are you rushing to, {name}? Is there a sale on second-hand robes?", 'cross')
                await d.narr('The fourth-years laugh. Cassius does not. He is watching what you will do.')
                const k = await d.choose([
                    needTrait('wit', 2, "Yes, and I saved the best one for you. It's in your size: small."),
                    'Say nothing, and walk calmly around him.',
                    'Shove past him.',
                ])
                if (k === 0) {
                    await d.narr('The fourth-years laugh even harder, this time at Cassius. He raises one eyebrow.')
                    await d.say(ID, "...Well. Not bad. Not bad at all. Go on, then.", 'happy')
                    friend(ID, 6)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr('You walk around him. Behind you, Cassius says, quietly: "Hm. Calm. Interesting."')
                    friend(ID, 3)
                    trait('courage', 1)
                } else {
                    await d.say(ID, 'Charming. Like a troll in a china shop.', 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'A game of wizard chess',
            at: ['common', 'courtyard', 'hall'],
            min: 1,
            scene: async (d) => {
                await d.narr('Cassius sits alone with a wizard chess set. His pieces are silver and very polite. To him.')
                await d.say(ID, "Nobody in this school can play. Imogen plays like a duel and Nell cheats. You won't be better.")
                await d.say(ID, '...Sit, if you must.')
                await d.narr("You play. His knight insults your bishop's mother. It is a long, close game.")
                const k = await d.choose([
                    'Play your best and fight to the end, win or lose.',
                    'Make a bold, risky move to surprise him.',
                    'Let him win, to keep him happy.',
                ])
                if (k === 0) {
                    await d.narr('He wins, just. He sits back and looks at the board for a long time.')
                    await d.say(ID, 'You made me work for that. Nobody makes me work. Same time next week.', 'happy')
                    friend(ID, 6)
                } else if (k === 1) {
                    await d.narr('Your queen crashes through his defence. Checkmate. His king throws its crown on the floor.')
                    await d.say(ID, '...Where did you learn that? No. Don\'t tell me. Show me. Again.', 'shock')
                    friend(ID, 7)
                    trait('ambition', 1)
                } else {
                    await d.say(ID, "You let me win. I am many things, {name}. A person who wants charity is not one.", 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'A lesson in tailoring',
            at: ['common', 'courtyard', 'stair'],
            min: 3,
            scene: async (d) => {
                await d.say(ID, 'Stop. Stand still. Your collar has been folded wrong since September. It has been hurting me.')
                await d.narr('Cassius fixes your collar with quick, careful fingers. Then your tie. Then he steps back.')
                await d.say(ID, "There. Now you look like a person who knows where they're going.")
                await d.say(ID, 'My grandmother taught me that. The only nice thing anyone in my family taught me.')
                const k = await d.choose([
                    'Ask him about his grandmother.',
                    'Thank him, and say he has a good eye.',
                    'Say clothes are not important.',
                ])
                if (k === 0) {
                    await d.say(ID, 'She liked cake for breakfast and hated my father. A great woman.', 'happy')
                    await d.say(ID, "She died when I was nine. The house went very quiet. ...Why am I telling you this?")
                    friend(ID, 7)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, 'I do. Finally, someone notices.', 'happy')
                    friend(ID, 5)
                } else {
                    await d.say(ID, 'Said by someone whose collar was folded wrong since September.')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'Duelling practice in the courtyard',
            at: ['courtyard', 'defence'],
            min: 4,
            year: 2,
            scene: async (d) => {
                await d.say(ID, 'Wand up. No, higher. A duellist stands like they own the room. You stand like you are lost in it.')
                await d.narr('He shows you a guard position. He is very good, and very serious, and secretly enjoying himself.')
                await d.say(ID, 'Now. Disarm me. If you can.')
                const k = await d.choose([
                    'Feint left, then disarm him from the right.',
                    'Go straight for it, fast and clean.',
                    needTrait('courage', 3, 'Lower your wand and step right up to him, then strike.'),
                ])
                if (k === 0) {
                    await d.narr('His wand flies into a hedge. He stares at it.')
                    await d.say(ID, "A feint. A FEINT. You're a snake at heart. I knew it.", 'happy')
                    friend(ID, 6)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr('He blocks you easily, then hands you your own wand back.')
                    await d.say(ID, 'Honest. Too honest. We will fix that.')
                    friend(ID, 3)
                } else {
                    await d.narr('He is so surprised that he forgets to block. His wand clatters across the stones.')
                    await d.say(ID, "That was reckless and stupid and brilliant. Never do it again. Do it again.", 'shock')
                    friend(ID, 8)
                    trait('courage', 1)
                }
            },
        },
        {
            title: 'A chapter on the Astronomy Tower',
            at: ['astro'],
            min: 5,
            scene: async (d) => {
                await d.narr('Cassius sits in a corner of the tower, out of the wind, with a muggle book in a fake leather cover.')
                await d.say(ID, "'Chapter Twelve. The Captain stood at the wheel as the storm broke.' ...You can sit. Quietly.")
                await d.narr('He reads aloud. He does the voices. The pirate has a very bad Scottish accent.')
                await d.say(ID, 'The captain is going to lose the ship. I know it. Should I read on, or stop here, where she still has it?')
                const k = await d.choose([
                    'Read on. Brave people read the ending.',
                    'Stop here. Some stories can wait.',
                    'Say it is only a muggle book anyway.',
                ])
                if (k === 0) {
                    await d.narr('He reads on. The captain loses the ship, and finds an island, and a crew that loves her.')
                    await d.say(ID, '...Oh. Losing it was the start, not the end. That is a much better book than I thought.', 'happy')
                    friend(ID, 7)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.say(ID, 'Hm. Yes. Let her have one more night with her ship.')
                    friend(ID, 5)
                    trait('kindness', 1)
                } else {
                    await d.say(ID, "'Only'. That's what my father would say. Exactly in that voice.", 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'The back shelf of the bookshop',
            at: ['bookshop', 'village'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr('Cassius goes straight to the back of the quill and book shop. Behind the spellbooks is a small shelf of muggle novels.')
                await d.say(ID, 'The owner thinks nobody knows about this shelf. I have bought eleven books from it. Under a false name.')
                await d.say(ID, "'Mr Ship.' Don't laugh. ...You're laughing.")
                const k = await d.choose([
                    'Choose a book for him, and pay for it yourself.',
                    "Ask him to choose one for you. You'll read it together.",
                    'Tell him he should stop hiding it.',
                ])
                if (k === 0) {
                    await d.narr('You pick one with a balloon on the cover. He holds it as if it might break.')
                    await d.say(ID, "Nobody has ever bought me a book. Only books I was told to read.", 'sad')
                    await d.say(ID, 'Thank you, {name}. I mean it. I will mean it for a long time.', 'happy')
                    friend(ID, 8)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, "A reading club. Of two. A secret society. I like it very much.", 'happy')
                    friend(ID, 7)
                } else {
                    await d.say(ID, "Easy for you to say. You don't have my father.", 'sad')
                    friend(ID, 2)
                }
            },
        },
    ],

    stages: {
        0: async (d) => {
            await d.narr('Cassius stops in front of you in the Great Hall, loudly enough for the whole Slytherin table to hear.')
            await d.say(ID, "Let's be clear, {name}. I don't like you. I don't like your sort. And I never forget a slight.", 'cross')
            await d.say(ID, 'Keep out of my way, and we will get along. In the sense that we will not get along at all.', 'cross')
            const k = await d.choose(['Fine by me, Vane.', "What did I ever do to you?"])
            if (k === 1) {
                await d.narr('For a second he hesitates. Then the cold face is back.')
                await d.say(ID, "You exist where people can see. That's enough.")
            } else {
                await d.say(ID, 'Good. We understand each other.')
            }
        },
        1: async (d) => {
            await d.narr('Cassius passes you in the corridor. He looks at you as if you were a stain that might, one day, become an interesting pattern.')
            await d.say(ID, "You're still beneath my notice, {name}. Mostly.")
            await d.narr('He walks on. But he looks back, once, before the corner.')
        },
        3: async (d) => {
            await d.narr("In a quiet corner of the library, Cassius is reading a book with 'Advanced Arithmancy' on the cover.")
            await d.narr('He turns a page. There is a picture of a pirate ship. Arithmancy does not usually have pirate ships.')
            await d.say(ID, "What are you looking at? It's... an Arithmancy book. About ships. Arithmetical ships.", 'shock')
            const k = await d.choose(['It looks good. What happens next?', 'Say nothing, and just nod.'])
            if (k === 0) {
                await d.say(ID, '...The captain is about to be betrayed by her first mate. Obviously. Everyone could see it coming.')
                await d.say(ID, 'Not a word about this. To anyone. Or you will regret it. Somehow. I will think of something.')
                friend(ID, 2)
            } else {
                await d.say(ID, 'Good. Wise. Very wise. Off you go.')
                friend(ID, 1)
            }
        },
        4: async (d) => {
            await d.narr('Cassius finds you alone in the courtyard. He seems to have been looking for you, and seems annoyed about it.')
            await d.say(ID, "You didn't tell anyone. About the book. I checked. I have... sources.")
            await d.say(ID, "It's a muggle novel. When I was seven, a boy in the village left one on a bench. I took it home in my coat.")
            await d.say(ID, 'I read it under the covers. Pirates, storms, islands. Places where nobody knows your name.')
            await d.say(ID, 'If my father ever found one, he would burn it. And then he would look at me as if I were something on his shoe.', 'sad')
            const k = await d.choose([
                'Your secret is safe with me. Always.',
                needTrait('courage', 2, "Then your father doesn't know what he's missing."),
            ])
            if (k === 0) {
                await d.say(ID, "...Thank you. I don't say that often. Remember it.")
            } else {
                await d.say(ID, 'Ha. No. He never has. Not about the books, and not about me.', 'sad')
            }
            friend(ID, 3)
        },
        5: async (d) => {
            await d.narr('At breakfast, a black eagle-owl drops a letter in front of Cassius. He reads it without moving his face at all.')
            await d.narr('Later, you find him on the stairs. He hands you the letter without a word.')
            await d.narr("'Cassius. Your report was adequate. Adequate is not a Vane word. Do not write again until you have better news. Father.'")
            await d.say(ID, "That's the longest letter he's sent this year. I suppose I should be flattered.", 'sad')
            await d.say(ID, "Don't look at me like that. I'm used to it. I am. I've been used to it since I could read.")
            const k = await d.choose([
                'Sit next to him in silence for a while.',
                'Tell him he is far more than adequate.',
                "Say: 'At least he writes.'",
            ])
            if (k === 0) {
                await d.narr('You sit. After a long time, his shoulder leans very slightly against yours.')
                friend(ID, 4)
            } else if (k === 1) {
                await d.say(ID, 'You would say that. You have terrible taste in friends.', 'sad')
                await d.say(ID, '...Thank you.')
                friend(ID, 3)
            } else {
                await d.say(ID, 'Yes. How lucky I am.', 'cross')
                friend(ID, -3)
            }
        },
        6: async (d) => {
            await d.narr('Cassius grabs your sleeve in the corridor. He is white as chalk. You have never seen him scared.')
            await d.say(ID, "{name}. Grubb caught me. Reading. In the corridor, like an idiot. He took the book.", 'shock')
            await d.say(ID, "'The Captain of the Lost Star.' He said it's muggle rubbish, and he'll send it to my father. With a note.")
            await d.say(ID, "The post goes on Friday. If my father sees it... I don't know what he'll do. I don't want to know.", 'sad')
            await d.say(ID, "It's in Grubb's office, off the seventh-floor corridor. The door is locked. At night, he's out on his rounds.")
            await d.say(ID, 'I would never ask anyone for anything. I am asking you.')
            await d.choose(["I'll get it back, Cass.", 'Leave it to me.'])
            await d.say(ID, '...Cass. Nobody calls me that. Fine. Go. Be careful. I can\'t lose the book and you in one week.')
            startQuest('lostbook')
        },
        7: async (d) => {
            await d.narr('Cassius waits for you at the top of the Astronomy Tower with two cups of hot chocolate and a wrapped parcel.')
            await d.say(ID, "It's a book. Of course it's a book. Open it.")
            await d.narr("It is a battered copy of 'The Captain of the Lost Star'. Inside the cover, in his sharp, neat hand:")
            await d.narr("'For {name}, who stole back my favourite thing, and then became it. - C.'")
            await d.say(ID, "Don't read that part out loud. I may have been sentimental. It happens once a decade.")
            const k = await d.choose(["You're my best friend too, Cass.", "I'll read it under the covers."])
            if (k === 1) {
                await d.say(ID, 'Ha! As it should be read. With a torch. And a guilty conscience.', 'happy')
            } else {
                await d.say(ID, "Best friend. A Vane with a best friend. My father would have a fit. That's a bonus.", 'happy')
            }
        },
    },

    quest: {
        id: 'lostbook',
        name: 'The confiscated book',
        giver: ID,
        blurb: "Mr Grubb took Cassius's secret muggle novel and wants to send it to his father. Get it back, and keep the secret.",
        steps: [
            {
                text: "Get the book back from Mr Grubb's office (seventh-floor corridor, at night)",
                at: 'corridor',
                act: "Open Mr Grubb's office",
                parts: [3],
                energy: 15,
                need: () => G.spells.includes('alohomora') || 'Alohomora',
                run: async (d) => {
                    await d.narr("The corridor is dark. Somewhere far below, Mr Grubb's lamp swings on its rounds.")
                    await d.narr('You point your wand at the lock and whisper "Alohomora". It clicks open.')
                    await d.narr("The office smells of damp and cat. There are filing cabinets everywhere, and a drawer labelled 'CONFISCATED. VERY.'")
                    await d.narr("Inside, between a Fanged Frisbee and a jar of something wriggling, is a book with a ship on the cover.")
                    await d.narr("Next to it, a note in shaky capitals: 'TO MR VANE. YOUR SON READS MUGGLE FILTH.' You take both.")
                    await d.narr('Two yellow eyes shine in the doorway. Mrs Pinch. She looks at you. You look at her.')
                    const k = await d.choose(['Stay very still and wait.', 'Run for it.'])
                    if (k === 0) {
                        await d.narr('After a long moment, the cat yawns and wanders away. Even cats get bored.')
                        trait('courage', 1)
                    } else {
                        await d.narr('You run. Behind you, a long angry miaow. Mr Grubb shouts, far away. But you are already gone.')
                    }
                    G.flags.cassiusBook = true
                },
            },
            {
                text: 'Give the book back to Cassius',
                talk: ID,
                act: 'Give him the book',
                run: async (d) => {
                    await d.narr('You hand Cassius the book, and the note. He reads the note, and his jaw goes tight.')
                    await d.say(ID, 'You got it. You actually... and the note, too.', 'shock')
                    await d.narr('He tears the note into very small pieces, and holds the book against his chest for a second.')
                    await d.say(ID, "{name}, I won't forget this. A Vane never forgets a debt. That part of the family motto is true.")
                    await d.say(ID, 'But be careful. Someone saw you coming back from that corridor. Tamsin Hale. And Tamsin talks.')
                },
            },
            {
                text: 'Keep the secret when Tamsin asks about the book',
                talk: 'tamsin',
                act: 'Ask Tamsin what she saw',
                run: async (d) => {
                    await d.say('tamsin', "There you are! Out at night, were we? With a book with a ship on it? Whose was it? Spill.", 'happy')
                    await d.say('tamsin', 'I saw Cassius Vane hugging a book the next morning. Cassius! Hugging! This is the best rumour of the year.')
                    const k = await d.choose([
                        needTrait('courage', 2, "It's mine. I love muggle adventure books. Want to borrow one?"),
                        'He was hugging his Arithmancy homework. He really loves Arithmancy.',
                        "Fine. It's Cassius's. A muggle novel. Don't tell anyone.",
                    ])
                    if (k === 0) {
                        await d.say('tamsin', "Yours? Huh. Boring. ...Actually, is it good? Does anyone get eaten by a shark?", 'calm')
                        await d.narr('Tamsin drops it. You have a new reader for your books, and no rumour.')
                        G.flags.cassiusSecret = 'kept'
                        trait('courage', 1)
                    } else if (k === 1) {
                        await d.say('tamsin', 'Arithmancy. Hugging Arithmancy. ...You know what, that is weirder. I believe it.', 'shock')
                        G.flags.cassiusSecret = 'kept'
                        trait('wit', 1)
                    } else {
                        await d.say('tamsin', 'A MUGGLE book? Cassius Vane? Oh, this is too good. My lips are sealed. Mostly.', 'happy')
                        G.flags.cassiusSecret = 'told'
                        friend(ID, -10)
                    }
                },
            },
            {
                text: 'Tell Cassius how it went with Tamsin',
                talk: ID,
                act: 'Talk to Cassius about the rumour',
                run: async (d) => {
                    if (G.flags.cassiusSecret === 'told') {
                        await d.say(ID, 'The whole common room knows. Someone left a picture book of ships on my bed.', 'cross')
                        await d.say(ID, '...But my father does not. You got the book back. I will hold on to that part.', 'sad')
                        await d.say(ID, "I'm angry with you, {name}. I'll stop. Eventually. Give me a few weeks. And a very good book.")
                        friend(ID, 5)
                        trait('kindness', 2)
                    } else {
                        await d.say(ID, 'Tamsin has a new rumour today, and it has nothing to do with me. I listened very carefully.')
                        await d.say(ID, 'You kept it. You walked into that and kept it.', 'shock')
                        await d.say(ID, 'Nobody has ever been on my side without wanting something. You are a very strange person, {name}.', 'happy')
                        await d.say(ID, 'Here. My second favourite book. It has a dragon and a hot-air balloon. I want it back. With your opinions.')
                        friend(ID, 10)
                        trait('kindness', 3)
                        trait('courage', 2)
                    }
                    G.flags.cassiusNovels = true
                },
            },
        ],
    },

    romance: {
        ask: async (d) => {
            if (stage(ID) < 6) {
                await d.say(ID, "Hogsmeade? With you? Don't be absurd. ...Ask me again in a few months. I may be less absurd by then.")
                return false
            }
            await d.say(ID, 'You are asking me. To Hogsmeade. As in a date.', 'shock')
            await d.say(ID, "...Yes. Wear something decent. Or don't. I find I don't mind. That's alarming.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('The inn is crowded. Cassius has somehow got the best table by the fire. He does not explain how.')
                await d.say(ID, "I've never done this. Sat somewhere for no reason, with someone I like. It's very inefficient.")
                await d.say(ID, 'I am enjoying it enormously. Please do not tell anyone at all.')
                const k = await d.choose(['Clink your butterbeers.', 'Tell him he looks happy.'])
                if (k === 0) {
                    await d.narr('The mugs clink. Foam goes on his nose. He does not notice for ten minutes. You do not tell him.')
                } else {
                    await d.say(ID, 'Happy. Hm. I suppose I do. Strange. It suits me, does it?', 'happy')
                }
                friend(ID, 4)
            },
            async (d) => {
                await d.narr('Sunset at the lake. Cassius skims stones. He is terrible at it, and laughing about it.')
                await d.say(ID, "In the books, this is where the captain says something brave. I've rehearsed it. It's gone.")
                await d.say(ID, "So I'll just say: I'm glad you stole that book. I'm glad you're here.")
                const k = await d.choose(['Take his hand.', "Say: 'Aye, captain.'"])
                if (k === 0) {
                    await d.narr('His hand is cold. He holds on tight anyway, and looks out at the water like it leads somewhere.')
                } else {
                    await d.say(ID, 'Ha! That was terrible. Do it again.', 'happy')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Cassius meets you in the courtyard, in his very best robes. He has a single silver rose.')
            await d.say(ID, '{name}. I would like to make it known. To the castle. To my house. Possibly to my father.')
            await d.say(ID, 'That you and I are... together. If you will have me. Sharp edges and all.')
            await d.choose(['Sharp edges and all, Cass.', 'Especially the sharp edges.'])
            await d.narr('He kisses your cheek, very formally, and then grins like a boy with a stolen book.')
            await d.say(ID, 'Then it is done. Let them talk.', 'happy')
        },
    },

    duel: {
        ask: "A duel? With me? You're braver than you look. Which isn't hard. Wands up.",
        win: '...You won. Fairly. I hate it. Well fought, {name}. I mean that, which is worse.',
        lose: 'As expected. Do not sulk. You were almost not embarrassing.',
    },
}

export default c
