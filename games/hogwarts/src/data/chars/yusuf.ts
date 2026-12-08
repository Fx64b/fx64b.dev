/* Yusuf Haddad, Ravenclaw. An inventor: gadgets, games, small explosions.
   His big project, a self-writing quill for the end-of-year school fair,
   keeps exploding. It is for his little sister. */
import { friend, trait, item, has, level, stage, points } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const ID = 'yusuf'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('There is a small bang, a puff of purple smoke, and a boy with singed eyebrows waves it away.')
        await d.say(ID, "Don't worry! That was supposed to happen. Mostly. Hello! I'm Yusuf. You're {name}, right? Same year.")
        await d.say(ID, "This is a Never-Lost Sock. You put it on and it can't get lost. Then it exploded. So it's lost. Ironic.")
        await d.say(ID, 'Want to hold the other one? It probably won\'t explode. Eighty percent.')
        const k = await d.choose([
            'Eighty percent? Give it here.',
            'Maybe from a safe distance. What else have you made?',
            'You are going to hurt someone with that rubbish.',
        ])
        if (k === 0) {
            await d.narr('You hold the sock. Nothing happens. Yusuf looks almost disappointed.')
            await d.say(ID, "A brave one! I like you. I'm putting you on my list of test assistants. It's a short list. It's you.", 'happy')
            friend(ID, 5)
            trait('courage', 1)
        } else if (k === 1) {
            await d.say(ID, 'Ha! Smart. Well: a hat that tells jokes, a fork that cools your soup, and a very angry teapot.', 'happy')
            friend(ID, 4)
        } else {
            await d.say(ID, "Rubbish? It's a prototype. Rubbish is what it becomes after.", 'cross')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ["Oh. Hi. I'm busy. Busy not exploding. Unlike some people's manners.", 'cross'],
            'I would show you my new gadget, but you would just call it rubbish.',
            ["Go and talk to Felix. He loves telling people what they did wrong too.", 'cross'],
            'Not now. I am counting screws. I had forty. I have thirty-nine. Somewhere a screw is free.',
            "Hm. Hello. That's all you get. That's the whole gadget.",
        ],
        new: [
            "If you hear a bang in the corridor, it wasn't me. Unless it was. It was probably me.",
            ["I made Nell a coin that always lands on heads. They're selling it. I want ten percent.", 'happy'],
            'Professor Tumblewick said my Charms are "enthusiastic". I asked if that was good. He smiled very kindly.',
            'Snow is great. Snowballs that come back to you when you throw them. Working on it.',
            "Oswin asked me for a self-watering plant pot. I made one. It watered Oswin.",
            "Mr Grubb took my Flying Fork. He doesn't even know how to steer it. Poor fork.",
        ],
        friend: [
            ['{name}! Just the person. Want to hold this? No reason. Totally safe. Just hold it.', 'happy'],
            'Elodie says the giant squid could use a gadget. I said what kind. She said "a hat". I am taking it seriously.',
            "I got an O in Charms. Felix asked how. I said 'with fire'. He doesn't find me funny. That's fine. You do.",
            ["Tamsin wants me to make a Dungbomb that smells of roses. That's just a rose, Tamsin.", 'happy'],
            'My sister sent a drawing. It is of me, exploding. Very accurate. She got the eyebrows right.',
        ],
        close: [
            ['{name}! I named a gear after you. It is the most important gear. It keeps the others calm.', 'happy'],
            "When I'm famous, I'm putting you in my speech. Not the boring part. The part with the explosion.",
            "Amira wrote 'Hello Yusuf' with the quill. Herself. I read it eleven times.",
            'Summer at home means the shed, a toolbox, and my mother shouting "Yusuf, the cat is floating again".',
            ["You're the only one who doesn't flinch when I say 'watch this'. That's real friendship.", 'happy'],
        ],
    },

    gift: {
        love: "Oh, YES. Oh, this is perfect. {name}, I'm going to build something with this and it's going to be beautiful.",
        like: "Nice! Thanks! I can definitely take this apart. In a good way.",
        meh: "Huh. Thanks! I'll... find a use for it. Maybe as a weight. Or a hat.",
        hate: "Ugh. Sorry. I'm not a fan. But thank you. Really. I'll give it to someone who is.",
    },

    hang: [
        {
            title: 'The Joking Hat',
            at: ['courtyard', 'common'],
            min: 2,
            scene: async (d) => {
                await d.say(ID, 'Okay. Okay okay okay. Put this on. It tells a joke when you are sad.')
                await d.narr('You put on the pointed hat. It says, in a tiny voice: "Why did the troll cross the road? Because it was BORED."')
                await d.say(ID, "It's still learning. The jokes are... young.")
                const k = await d.choose([
                    'Laugh anyway. That joke was so bad it was good.',
                    'Suggest a better joke for it to learn.',
                    'Take it off. It is giving you a headache.',
                ])
                if (k === 0) {
                    await d.say(ID, 'See! It works! You laughed! At it, not with it, but that counts!', 'happy')
                    friend(ID, 6)
                } else if (k === 1) {
                    await d.narr('You tell a joke about a wizard who lost his wand in a cupboard: "He just couldn\'t find the right spell."')
                    await d.narr('The hat repeats it, then repeats it again, then laughs at itself.')
                    await d.say(ID, 'You taught it! You taught a hat! Do you know how hard that is?', 'happy')
                    friend(ID, 7)
                    trait('wit', 1)
                } else {
                    await d.say(ID, 'Fair. Version two will have softer jokes.', 'sad')
                    friend(ID, 1)
                }
            },
        },
        {
            title: 'The talking suit of armour',
            at: ['corridor', 'stair'],
            min: 3,
            scene: async (d) => {
                await d.narr('Yusuf has his head inside a suit of armour. Only his legs are visible.')
                await d.say(ID, "{name}, is that you? Help me. I want it to say 'good morning' to people.")
                await d.say(ID, "So far it only says 'MOO'. Very loudly. At random.")
                await d.narr('The armour says "MOO". A passing first-year screams and runs.')
                const k = await d.choose([
                    'Hold the helmet steady while he fixes it.',
                    'Leave it. A mooing knight is better than a polite one.',
                    'Go and get a teacher before he gets stuck.',
                ])
                if (k === 0) {
                    await d.narr('Ten minutes later the armour bows and says "Good mooorning". Close enough.')
                    await d.say(ID, 'A partnership! Engineer and helmet holder! Equal credit!', 'happy')
                    friend(ID, 6)
                } else if (k === 1) {
                    await d.say(ID, "You're right. You're right! It's art now. I'm calling it 'The Cow Knight'.", 'happy')
                    friend(ID, 5)
                    trait('wit', 1)
                } else {
                    await d.say(ID, "No, no teachers, I'm fine, I'm only a little bit stuck. Okay, very stuck.", 'shock')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'A paper boat that steers itself',
            at: ['lake'],
            min: 4,
            scene: async (d) => {
                await d.narr('Yusuf kneels at the water with a paper boat covered in tiny runes.')
                await d.say(ID, "It's charmed to sail to whoever you are thinking of. Elodie says it's romantic. I say it's science.")
                await d.say(ID, 'Think of someone. Go on. Then I let it go.')
                const k = await d.choose([
                    'Think of Yusuf himself, to test it.',
                    'Think of your family at home.',
                    'Think of nobody, to see what it does.',
                ])
                if (k === 0) {
                    await d.narr('The boat turns in a little circle and sails straight back to Yusuf\'s knees.')
                    await d.say(ID, "It came to me! You were thinking of me! That's... that's a test result I'll take.", 'happy')
                    friend(ID, 7)
                } else if (k === 1) {
                    await d.narr('The boat sets off bravely across the whole lake, getting smaller and smaller.')
                    await d.say(ID, "It might take a while. It's a long way. It will get there. Probably.")
                    friend(ID, 5)
                    trait('kindness', 1)
                } else {
                    await d.narr('The boat sinks. Slowly. With dignity.')
                    await d.say(ID, "Ha! It didn't know what to do. Interesting. Sad. But interesting.")
                    friend(ID, 3)
                }
            },
        },
        {
            title: 'Exploding Snap tournament',
            at: ['common', 'hall'],
            min: 4,
            year: 2,
            scene: async (d) => {
                await d.say(ID, "Exploding Snap! I've improved the cards. Now they explode in colours. Your colour shows how you play.")
                await d.narr('The first card explodes in green sparks. The second in gold. Rowan and Mei come over to watch.')
                await d.say(ID, 'Last round. If you win, you get the title "Grand Snapper". There is no prize. The title is the prize.')
                const k = await d.choose([
                    needTrait('ambition', 2, 'Play to win. Fast hands, no mercy.'),
                    'Play for fun and cheer every explosion.',
                    'Let him win on purpose.',
                ])
                if (k === 0) {
                    await d.narr('You slam the last pair down. The cards explode in a fountain of silver. Mei cheers.')
                    await d.say(ID, 'GRAND SNAPPER! Bow, everyone! I am so proud. I am also beaten. Mostly proud.', 'happy')
                    friend(ID, 7)
                    trait('ambition', 1)
                } else if (k === 1) {
                    await d.say(ID, "That's the spirit! Nobody cares who wins! ...I won, though. Just saying.", 'happy')
                    friend(ID, 5)
                } else {
                    await d.say(ID, 'Hey. I saw that. You let me win. Do not ever let me win.', 'cross')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'Research at the joke shop',
            at: ['jokeshop', 'village'],
            min: 5,
            year: 3,
            scene: async (d) => {
                await d.narr("Yusuf walks around the joke shop like a scholar in a great library. He is taking notes.")
                await d.say(ID, 'This is research. Look at this. A teacup that bites. So simple. So elegant. So mean.')
                await d.say(ID, 'One day my things will be on these shelves. "Haddad\'s Harmless Hazards". What do you think?')
                const k = await d.choose([
                    'They will. And there will be a whole wall of them.',
                    '"Mostly Harmless Hazards" is more honest.',
                    "You'd need things that don't explode first.",
                ])
                if (k === 0) {
                    await d.say(ID, 'A whole wall. With a picture of me. And a smaller picture of you, my first test assistant.', 'happy')
                    friend(ID, 7)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, "Ha! Yes! That's the slogan. You're hired. As slogan person.", 'happy')
                    friend(ID, 6)
                    trait('wit', 1)
                } else {
                    await d.say(ID, '...Fair. Painful, but fair.', 'sad')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'Night owl-post rocket',
            at: ['owlery', 'astro'],
            min: 6,
            year: 2,
            scene: async (d) => {
                await d.narr('Yusuf has built a small brass rocket with feathers glued on. An owl is looking at it with great suspicion.')
                await d.say(ID, "Owls are slow. This is fast. A letter to Mum in four minutes. Want to send the first one?")
                await d.say(ID, 'You write. I light. Then we both duck. That part is important.')
                const k = await d.choose([
                    'Write a letter to his mum, saying how great Yusuf is.',
                    'Write to your own family.',
                    'Ask the owl what it thinks first.',
                ])
                if (k === 0) {
                    await d.narr('The rocket goes WHOOSH and disappears over the hills, trailing feathers.')
                    await d.say(ID, "You wrote to MY mum? About ME? She's going to frame that. She frames everything.", 'happy')
                    friend(ID, 8)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.narr('The rocket goes WHOOSH, then loops back and lands in the straw. The letter is a bit burnt, but readable.')
                    await d.say(ID, 'Okay. So it delivered it to... here. Version two!')
                    friend(ID, 4)
                } else {
                    await d.narr('The owl hoots, bites the rocket, and flies off with it.')
                    await d.say(ID, 'Well. The owl has spoken. And stolen.', 'shock')
                    friend(ID, 3)
                }
            },
        },
    ],

    stages: {
        3: async (d) => {
            await d.narr('Yusuf is sitting on the courtyard wall with a black, smoking quill and no eyebrows at all.')
            await d.say(ID, "Hi, {name}. Don't look at my face. The eyebrows will grow back. Matron promised.")
            await d.say(ID, "It's for the end-of-year school fair. A self-writing quill. You talk, it writes. That's the idea.")
            await d.say(ID, 'In practice, you talk, and it explodes. Eleven times so far. Twelve, counting my eyebrows.', 'sad')
            const k = await d.choose(["Twelve tries means you're close.", 'Why not just write with your hand?'])
            if (k === 0) {
                await d.say(ID, "That's exactly what I keep telling myself! Nobody else says it, though. Thanks.", 'happy')
                friend(ID, 2)
            } else {
                await d.say(ID, "Ha. Yeah. That's what everyone asks. There's a reason. Maybe I'll tell you sometime.")
            }
        },
        4: async (d) => {
            await d.narr('You find Yusuf in the Owlery, tying a fat letter to a very patient owl.')
            await d.say(ID, "It's for my little sister. Amira. She's eight. She sends me drawings. I send her diagrams.")
            await d.say(ID, 'She thinks I can make anything. Which is a lot of pressure for a person who just set fire to a sock.')
            await d.say(ID, 'Do you have brothers or sisters? Do they think you can make anything?')
            const k = await d.choose([
                'Tell him a funny story about your family.',
                'Say you think he can make anything too.',
            ])
            if (k === 0) {
                await d.say(ID, 'Ha! Families. All of them a bit explosive. Some just more than others.', 'happy')
            } else {
                await d.say(ID, "Don't. If two people believe it, I'll have to actually do it.", 'happy')
            }
            friend(ID, 2)
        },
        5: async (d) => {
            await d.narr("Yusuf is quiet tonight. That is how you know something is wrong. He's turning a letter over and over.")
            await d.say(ID, "Amira has trouble writing. Her hands shake, and the letters go wrong. The other kids at school laugh.", 'sad')
            await d.say(ID, "She's so clever. She has a hundred stories in her head. She just can't get them onto the page.")
            await d.say(ID, "That's why the quill. A quill that writes what you say. So her stories can get out. That's the reason.")
            const k = await d.choose([
                needTrait('kindness', 2, "Then we'll make it work. Together. For Amira."),
                "That's a really good reason to keep trying.",
                'Maybe she could just use a muggle typewriter?',
            ])
            if (k === 0) {
                await d.say(ID, "Together. Okay. Okay! I'll stop sulking. You can't sulk with a partner.", 'happy')
                friend(ID, 4)
            } else if (k === 1) {
                await d.say(ID, 'Yeah. It is, isn\'t it. Thanks, {name}.', 'happy')
                friend(ID, 2)
            } else {
                await d.say(ID, "Maybe. But I want to make her something. Me. Do you get it?", 'sad')
            }
        },
        6: async (d) => {
            await d.narr('A loud BANG from the Ravenclaw tower. Yusuf comes down the stairs covered in soot and looking defeated.')
            await d.say(ID, "Thirteen. The fair is coming and I've got thirteen explosions and no quill.", 'sad')
            await d.say(ID, "But I've worked out why. The feather's too weak. I need a peacock quill: strong, with a good shaft.")
            await d.say(ID, "Then a spark of a proper charm, caught fresh in the Charms classroom. And a quiet place to test it at night.")
            await d.say(ID, "I can't do it alone. Will you help me, {name}? As partner. Official. With a badge, if you want.")
            await d.choose(["Let's build it.", 'Only if I get the badge.'])
            await d.say(ID, 'YES. Team Quill is go! Bring me a peacock quill and we begin.', 'happy')
            startQuest('selfquill')
        },
        7: async (d) => {
            await d.narr('Yusuf runs to you waving a letter. The handwriting on it is big, round and perfectly straight.')
            await d.say(ID, '{name}! Read it! Read it! Amira wrote it. With the quill. Her own words.', 'happy')
            await d.narr("'Dear Yusuf and {name}. I wrote a story about a dragon who is scared of sheep. It is 9 pages. Thank you. Love, Amira.'")
            await d.say(ID, "Nine pages. NINE. She's never written nine lines before.", 'happy')
            await d.say(ID, "I wanted to say it properly. You're my best friend, {name}. The best test assistant. The best partner. The best everything.")
            const k = await d.choose(['Best friends. Explosions and all.', 'Can I read the sheep story?'])
            if (k === 1) {
                await d.say(ID, "She's sending a copy. She says you're in it. You're the sheep. It's a compliment, I think.", 'happy')
            } else {
                await d.say(ID, 'Explosions and all. Especially the explosions.', 'happy')
            }
        },
    },

    quest: {
        id: 'selfquill',
        name: 'The self-writing quill',
        giver: ID,
        blurb: "Yusuf's self-writing quill keeps exploding, and the school fair is coming. Help him make it work, for his little sister.",
        steps: [
            {
                text: 'Bring Yusuf a peacock quill',
                talk: ID,
                act: 'Give him the peacock quill',
                need: () => has('quill') || 'Peacock quill',
                run: async (d) => {
                    item('quill', -1)
                    await d.say(ID, 'Oh, look at it. Look at that shaft. That is a quill that could survive a dragon.', 'happy')
                    await d.narr('He fits it into a little brass frame full of gears, and his hands are steady for once.')
                    await d.say(ID, "Now the hard part. It needs a spark of a living charm. Caught fresh, in the Charms classroom.")
                    await d.say(ID, "My Charms aren't steady enough. Yours might be. Are they?")
                },
            },
            {
                text: 'Catch a spark of a charm in the Charms classroom',
                at: 'charms',
                act: 'Cast a charm into the quill',
                energy: 15,
                need: () => level('charms') >= 3 || 'Charms 3',
                run: async (d) => {
                    await d.narr('The classroom is empty. Feathers still float near the ceiling. Yusuf holds the quill out with both hands.')
                    await d.say(ID, 'Gently. Not a big spell. A small, clean, happy one. Like a sneeze, but nice.')
                    await d.narr('You cast. A little blue spark leaps from your wand, dances on the nib, and settles in it like a firefly.')
                    await d.say(ID, "It took it! It's humming! Can you hear it humming?", 'shock')
                    await d.narr('The quill hums. It does not explode. Yusuf looks at it as if it might change its mind.')
                    await d.say(ID, "Now we test it. Somewhere quiet. At night, when nobody's there to get hit. Just in case.")
                },
            },
            {
                text: 'Test the quill in the corridor at night',
                at: 'corridor',
                act: 'Test the quill',
                parts: [3],
                energy: 15,
                run: async (d) => {
                    await d.narr('The seventh-floor corridor is dark and empty. Yusuf puts parchment on the floor and the quill on top.')
                    await d.say(ID, 'Say something. Anything. Slowly.')
                    const k = await d.choose([
                        "Say: 'Once upon a time, there was a girl called Amira.'",
                        "Say: 'Yusuf Haddad is a genius.'",
                        needTrait('wit', 2, 'Say a tongue twister, to test it properly.'),
                    ])
                    if (k === 0) {
                        await d.narr("The quill writes, in round, steady letters: 'Once upon a time, there was a girl called Amira.'")
                        await d.say(ID, '...', 'shock')
                        await d.say(ID, "It worked. It worked first time. I'm not crying, it's the dust.", 'sad')
                    } else if (k === 1) {
                        await d.narr("The quill writes: 'Yusuf Haddad is a genius.' Then, on its own, it adds: 'sometimes'.")
                        await d.say(ID, "Hey! It has opinions! ...That's actually a feature.", 'happy')
                    } else {
                        await d.narr("The quill writes 'She sells sea shells', then 'she shells', then gives up and draws a small shell.")
                        await d.say(ID, 'It drew a shell! That is AMAZING. Nothing exploded! Nothing!', 'happy')
                    }
                    await d.narr("Somewhere below, a door creaks. Mrs Pinch's eyes shine at the end of the corridor.")
                    await d.say(ID, 'Run. Quietly. Quillfully. RUN.', 'shock')
                },
            },
            {
                text: 'Present the quill at the school fair in the Great Hall',
                at: 'hall',
                act: 'Present the quill with Yusuf',
                parts: [1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr('The Great Hall is full of stalls: singing plants, self-stirring cauldrons, and one very nervous Yusuf.')
                    await d.say(ID, "What if it explodes? In front of everyone? In front of Professor Tumblewick?", 'shock')
                    await d.me('It won\'t. And if it does, we bow.')
                    await d.narr('Professor Tumblewick climbs onto a pile of books to see. Yusuf speaks. The quill writes every word, beautifully.')
                    await d.say('tumblewick', "Splendid! Splendid! A practical, kind, and only slightly smoking piece of magic!", 'happy')
                    await d.narr('Yusuf wins a blue ribbon. He holds it up, then pulls you up on the stage next to him.')
                    await d.say(ID, 'My partner, {name}! Without whom I would still have no eyebrows!', 'happy')
                    await d.say(ID, "Amira gets the quill. I'll post it tomorrow. You're coming to the Owlery with me. Not optional.")
                    G.flags.selfquill = true
                    friend(ID, 10)
                    trait('wit', 3)
                    trait('kindness', 2)
                    points(10, 'the school fair')
                },
            },
        ],
    },

    romance: {
        ask: async (d) => {
            if (stage(ID) < 6) {
                await d.say(ID, "Hogsmeade? Like... like a date? Ha. Ask me again when I've built up the courage. I'm working on a gadget for it.")
                return false
            }
            await d.say(ID, 'A date? With me? With the explosions and everything?', 'shock')
            await d.say(ID, "Yes. Absolutely yes. I'll wear a shirt with no burn holes. I own one. Somewhere.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('Hogsmeade high street is busy and cold. Yusuf has brought a small brass box that warms your hands.')
                await d.say(ID, "I made it last night. It's a pocket fire. It's completely safe. I've only tested it on my own hands.")
                const k = await d.choose(['Hold the box, and his hand around it.', 'Ask what happens if you shake it.'])
                if (k === 0) {
                    await d.narr('His ears go pink. "Very efficient heat sharing," he says. "Very scientific."')
                } else {
                    await d.say(ID, "Do NOT shake it. ...Okay, a little. Look, it makes sparkles. I didn't plan that.", 'happy')
                }
                friend(ID, 4)
            },
            async (d) => {
                await d.narr('Sunset at the lake. Yusuf lets a dozen tiny paper lanterns float up over the water, each lit by a little charm.')
                await d.say(ID, 'No explosions. I checked. I checked forty times.')
                await d.say(ID, "I wanted to make something that was just beautiful. Not useful. For you.")
                const k = await d.choose(["It's the best thing you've ever made.", 'Kiss his cheek.'])
                if (k === 1) {
                    await d.narr('One of the lanterns pops, very softly, into a shower of gold. Yusuf does not notice. He is looking at you.')
                } else {
                    await d.say(ID, "Better than the quill? Don't tell Amira. Okay. You can tell Amira.", 'happy')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Yusuf hands you a small box. Inside is a brass ring shaped like a tiny gear. It ticks softly.')
            await d.say(ID, "It's the gear I named after you. The one that keeps the others calm.")
            await d.say(ID, "{name}, would you be my partner? I've tested this question a lot. It hasn't exploded once.")
            await d.choose(['Yes, Yusuf.', "Yes. But don't tell the gear. It'll get ideas."])
            await d.narr('Yusuf whoops so loudly that an owl falls off a beam. Then he hugs you, very carefully, like something precious.')
            await d.say(ID, 'Best invention ever. Us.', 'happy')
        },
    },

    duel: {
        ask: "Duel? Sure! I've got a new shield charm. It's only exploded once. Well. Twice.",
        win: 'Ow! Nice one! You have to show me that wrist flick. I want to build a gadget that does it.',
        lose: 'I won?! I won! Something went right and nothing caught fire! Write it down!',
    },
}

export default c
