/* Elodie Marchetti, Ravenclaw. Dreamy, full of theories, fond of creatures
   and stars. Everyone laughs at her Glimmerfish; she wants one person to
   believe her. */
import { friend, trait, item, has, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const ID = 'elodie'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('A girl with a feather behind her ear is lying on her back, looking very hard at the ceiling.')
        await d.say(ID, "Oh, hello. Don't mind me. I'm counting the candles. They're never the same number twice.")
        await d.say(ID, "I'm Elodie. We're in the same year, I think. I saw you on the boats. You were the one not falling in.")
        await d.say(ID, 'Do you think the candles move when we sleep, or do they just get bored and swap places?')
        const k = await d.choose([
            'Maybe they swap places. I would, if I were a candle.',
            "I'm {name}. What happens if you count them all at once?",
            "That's a bit of an odd thing to think about.",
        ])
        if (k === 0) {
            await d.say(ID, "Yes! Exactly. Someone understands. You'd be a very good candle, {name}.", 'happy')
            friend(ID, 5)
        } else if (k === 1) {
            await d.say(ID, "Nobody's ever tried. That's the trouble with most things. Nice to meet you, {name}.", 'happy')
            friend(ID, 4)
        } else {
            await d.say(ID, "Mm. People often say that. They say it in exactly that voice, too.", 'sad')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ["Oh. It's you. I'm busy listening to the wind.", 'sad'],
            "I don't need anyone to laugh at me today, thank you. Tamsin did it already.",
            ["The owls are better company. They don't make faces.", 'sad'],
            'Some people have small minds. I am trying not to say who.',
            "I'll talk to you when you've thought about it. Whatever 'it' is.",
        ],
        new: [
            'Did you know the moss on the north side of the castle hums? Very quietly. You have to put your ear to it.',
            "Professor Orrin says Mars is bright this month. I think Mars is showing off.",
            ["Kofi lent me a muggle torch. It works without a wand. I don't understand it at all, and I love it.", 'happy'],
            'I lost my left shoe again. I think the Nifflers take them. Or the house-elves. Or my left foot is a wanderer.',
            'Bea gave the giant squid a biscuit at breakfast. It waved. I think they are friends now.',
            "Yusuf says my theories are 'scientifically adventurous'. I've decided that's a compliment.",
        ],
        friend: [
            ["Hello, {name}! I saved you a page in my notebook. It's blank, but it's yours.", 'happy'],
            'Professor Tumblewick let me float a feather all through the lesson. It went out of the window. I hope it is happy.',
            "When it snows, the lake goes very quiet. Like it's listening for something.",
            'Oswin says the Mandrakes are teething. I sent them a card. It seemed polite.',
            'Felix asked me what I got in Astronomy. Then he looked cross for an hour. I think that means I did well?',
            ["Spring is coming. The thestrals know first. Barnaby says they go all twitchy.", 'happy'],
        ],
        close: [
            ['{name}! You look like a person who needs a theory. I have seven.', 'happy'],
            "I used to sit alone at the lake. Now I sit there and wait for you. It's much nicer.",
            "Gran would have liked you. She liked people who listen with their whole face.",
            ["Mei said I'm 'weird but in a good way'. I've written it on my wall.", 'happy'],
            "I wrote your name next to a star in my chart. It's a small star. It's very bright, though.",
            'Summer feels long without the castle. Will you write? Real letters. With drawings.',
        ],
    },

    gift: {
        love: "Oh! Oh, {name}. This is exactly the right thing. How did you know? Did a little bird tell you? I knew they talked.",
        like: "How lovely. I'll keep it by my bed, next to the moon rock that is probably a potato.",
        meh: "Thank you. I'm sure it has a secret purpose. I'll find it.",
        hate: "Oh. It's very... shiny. I'm sure someone loves this. It just isn't me.",
    },

    hang: [
        {
            title: 'Cloud shapes',
            at: ['courtyard', 'lake'],
            min: 2,
            scene: async (d) => {
                await d.narr('Elodie lies on the grass and pats the spot next to her.')
                await d.say(ID, "Lie down. Clouds only show their real shapes if you're lower than they are.")
                await d.say(ID, "That one is a hippogriff eating a teapot. Obviously.")
                await d.say(ID, 'What do you see?')
                const k = await d.choose([
                    "A dragon wearing Professor McCrory's hat.",
                    'Just a cloud, really.',
                    "Shouldn't we be doing homework?",
                ])
                if (k === 0) {
                    await d.say(ID, 'Ha! Yes! And look, it is giving the dragon detention.', 'happy')
                    await d.narr('You both laugh until a passing prefect gives you a strange look.')
                    friend(ID, 6)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(ID, "That's all right. Some days the clouds are shy.")
                    friend(ID, 2)
                } else {
                    await d.say(ID, "Homework will still be there later. This cloud won't.", 'sad')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'The secret names of owls',
            at: ['owlery'],
            min: 3,
            scene: async (d) => {
                await d.narr('The Owlery is full of rustling. Elodie offers a bit of bacon to a very old, very rude owl.')
                await d.say(ID, 'Every owl has a secret name. The one on its letter is just for us. The real one is a sound.')
                await d.say(ID, "This one is called something like 'Hoo-rrrk'. It means 'eats the best bit of the bacon'.")
                await d.narr('The owl bites her finger, gently, and takes all the bacon.')
                await d.say(ID, 'See? Accurate.', 'happy')
                await d.say(ID, 'Do you want to guess the name of that little brown one in the corner?')
                const k = await d.choose([
                    "'Pip-pip-hoo'. It means 'very small, very brave'.",
                    'Owls probably just have owl names.',
                    "I'd rather not. Owls scare me a bit.",
                ])
                if (k === 0) {
                    await d.narr('The little owl puffs up its feathers and hoots twice.')
                    await d.say(ID, "It answered! {name}, it answered! You've got a gift.", 'happy')
                    friend(ID, 7)
                } else if (k === 1) {
                    await d.say(ID, "That's what they want you to think.")
                    friend(ID, 2)
                } else {
                    await d.say(ID, "Oh, that's fine. Oswin is scared of them too. They don't mind. They think it's sweet.")
                    friend(ID, 3)
                    trait('kindness', 1)
                }
            },
        },
        {
            title: 'Counting falling stars',
            at: ['astro'],
            min: 4,
            scene: async (d) => {
                await d.narr('The top of the Astronomy Tower. The wind is cold and the sky is enormous.')
                await d.say(ID, 'Professor Orrin says falling stars are only dust burning up.')
                await d.say(ID, "I think that's true. But I think it's also true that you should make a wish. Both can be true.")
                await d.narr('A bright streak crosses the sky.')
                await d.say(ID, 'Quick! Wish!', 'shock')
                const k = await d.choose([
                    'Wish for something for her, and tell her so.',
                    'Wish for good marks in the exams.',
                    'Say wishes are for little kids.',
                ])
                if (k === 0) {
                    await d.say(ID, "For me? You're not supposed to tell, you know. Now it's twice as strong.", 'happy')
                    await d.say(ID, "I wished for something for you, too. I won't say what. One of us has to follow the rules.")
                    friend(ID, 7)
                    trait('kindness', 2)
                } else if (k === 1) {
                    await d.say(ID, "Sensible. Felix wishes for that every night. I've heard him.")
                    friend(ID, 3)
                } else {
                    await d.say(ID, 'Then I am a little kid. I am a very happy little kid.', 'cross')
                    friend(ID, -2)
                }
            },
        },
        {
            title: 'Moon-moths in the greenhouses',
            at: ['greenhouse'],
            min: 4,
            year: 2,
            scene: async (d) => {
                await d.narr('It is getting dark. Elodie has a jar with holes in the lid and a very serious face.')
                await d.say(ID, 'Moon-moths come to the night-blooming lilies. Professor Fernsby says they are very rare.')
                await d.say(ID, 'I want to draw one. Not catch it. Just borrow it for a minute. With its permission.')
                await d.narr('Something pale flutters past the glass. Then another. Then a whole cloud of soft light.')
                await d.say(ID, "Oh... {name}. Look.", 'shock')
                const k = await d.choose([
                    needTrait('kindness', 2, 'Hold very still, so they can land on you.'),
                    'Try to catch one in the jar for her.',
                    'Whisper what you see so she can draw it fast.',
                ])
                if (k === 0) {
                    await d.narr('A moon-moth lands on your sleeve. Elodie draws it, smiling, without a word.')
                    await d.say(ID, "That's the nicest thing a moth has ever done for me. And you, too.", 'happy')
                    friend(ID, 8)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.narr('The moths scatter like snow in the wind.')
                    await d.say(ID, "Oh. They don't like jars. Nobody likes jars, really.", 'sad')
                    friend(ID, 0)
                } else {
                    await d.say(ID, 'Yes, yes... wings like tea-stained paper... perfect. Keep going.')
                    friend(ID, 5)
                    trait('wit', 1)
                }
            },
        },
        {
            title: 'The book of impossible creatures',
            at: ['library'],
            min: 5,
            scene: async (d) => {
                await d.narr('Elodie has found a very old book in a very dusty corner of the library.')
                await d.say(ID, "'Creatures That Do Not Exist, Volume Two.' Isn't that wonderful? Somebody needed two volumes.")
                await d.say(ID, 'Half of these turned out to be real later. The Crumple-Horned... no, wait. That one was a hat.')
                await d.say(ID, 'Madam Quillon is watching us. Look studious.')
                await d.narr('You both stare at the book with great seriousness. Elodie snorts.')
                await d.say(ID, 'Which one should be real, do you think?')
                const k = await d.choose([
                    'The Pudding Toad. It turns rain into custard.',
                    'The Glimmerfish. It should be in here too.',
                    "None of them. That's why they're in the book.",
                ])
                if (k === 0) {
                    await d.say(ID, 'A practical choice. We would never go hungry in Scotland.', 'happy')
                    friend(ID, 5)
                } else if (k === 1) {
                    await d.say(ID, "It isn't in here. It isn't anywhere. That's why I'm going to write Volume Three.", 'happy')
                    await d.say(ID, 'Thank you for remembering it.')
                    friend(ID, 7)
                } else {
                    await d.say(ID, "Mm. That's what they said about the giant squid once.")
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'Drawing the giant squid',
            at: ['lake'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr('A grey afternoon at the lake. Elodie sits on a rock with her sketchbook and a pencil behind each ear.')
                await d.say(ID, "The squid poses on Thursdays. It's vain. Don't tell it I said so.")
                await d.narr('A long tentacle rises from the water and waves, slowly, like a duchess.')
                await d.say(ID, "I've drawn it forty times. Every time it's a bit different. I think it changes its mind about who it is.")
                await d.say(ID, 'I sometimes think I do that too. Is that strange?')
                const k = await d.choose([
                    'Not strange. It means you are still growing.',
                    'Ask her to draw you, as you are today.',
                    "You're the same Elodie to me.",
                ])
                if (k === 0) {
                    await d.say(ID, "Growing. Like a squid. I'll take it.", 'happy')
                    friend(ID, 6)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.narr('She draws for a long time. When she shows you, the picture is smiling, and so is she.')
                    await d.say(ID, 'There. Now I have you on Thursdays too.', 'happy')
                    friend(ID, 8)
                } else {
                    await d.say(ID, "That's sweet. But I hope I'm a slightly better Elodie each year. With fewer lost shoes.")
                    friend(ID, 4)
                }
            },
        },
    ],

    stages: {
        3: async (d) => {
            await d.narr('Elodie is sitting alone at the end of the Ravenclaw table, writing in a notebook covered in stars.')
            await d.say(ID, "Oh, {name}. You can sit. Most people don't, because of... well. You'll hear.")
            await d.say(ID, "There's a creature in the lake. A fish that shines. Silver and blue, like the moon fell in and decided to stay.")
            await d.say(ID, "I call it the Glimmerfish. I told people in my first week. Tamsin calls me 'Glimmer' now. Not nicely.", 'sad')
            const k = await d.choose(['Tell me about it. The fish, I mean.', 'Tamsin teases everyone. Ignore her.'])
            if (k === 0) {
                await d.say(ID, 'Really? You want to know?', 'shock')
                await d.say(ID, "It's about this long. It comes up when the water is very still. I've only seen it once. Once is enough.", 'happy')
                friend(ID, 3)
            } else {
                await d.say(ID, 'I know. It still stings a little. Like nettles, but in your ears.')
            }
            await d.say(ID, "Thank you for sitting, {name}. That's a good theory, sitting. I'll keep testing it.")
        },
        4: async (d) => {
            await d.narr('Elodie meets you at the lake shore. She is looking at the water as if it owes her a letter.')
            await d.say(ID, 'Do you remember the boats, on the first night? Everyone was looking at the castle.')
            await d.say(ID, 'I was looking down. And under my boat there was a light. A slow, swimming light.')
            await d.say(ID, 'It looked at me, {name}. Fish are not supposed to look at you. But it did.')
            await d.say(ID, "I drew it that night so I wouldn't forget. Here.")
            await d.narr('The drawing shows a long fish with fins like veils. Even in pencil, it seems to glow.')
            const k = await d.choose(['It looks beautiful. I believe you saw it.', 'Could it have been a reflection?'])
            if (k === 0) {
                await d.say(ID, '...', 'shock')
                await d.say(ID, "Nobody has ever said that. Not once. I don't know what to do with my face.", 'happy')
                friend(ID, 3)
            } else {
                await d.say(ID, "That's a fair question. I asked it too. But reflections don't swim against the wind.")
            }
        },
        5: async (d) => {
            await d.narr('Elodie is in the Owlery, holding a letter she is not sending.')
            await d.say(ID, 'My gran studied creatures. Real ones, and ones nobody believed in. People called her mad too.', 'sad')
            await d.say(ID, 'She told me about a shining fish in a Scottish lake. She said it only shows itself to people who are waiting for it.')
            await d.say(ID, 'She died last spring. I write to her anyway. The owls are very patient about it.', 'sad')
            await d.say(ID, "I don't want to prove it to the whole school. Just... I want one person to see it with me. So it's real.")
            const k = await d.choose([
                needTrait('kindness', 2, 'Take her hand and say: then it will be me.'),
                "I'll help you look. I promise.",
                'Maybe your gran was just telling you a story.',
            ])
            if (k === 0) {
                await d.say(ID, "{name}... thank you. I'll hold you to it. Gently. But firmly.", 'happy')
                friend(ID, 4)
            } else if (k === 1) {
                await d.say(ID, "A promise. I'll write that in the letter. She'd be glad.", 'happy')
                friend(ID, 2)
            } else {
                await d.say(ID, 'Maybe. But stories are where true things hide when nobody listens.', 'sad')
                friend(ID, -3)
            }
        },
        6: async (d) => {
            await d.say(ID, "{name}! I've worked it out. Gran's notes, the moon, the water temperature. I have a plan.", 'happy')
            await d.say(ID, "First we read everything the library has about lake creatures. Even the boring books. Especially those.")
            await d.say(ID, "Then treats. Creature treats. Barnaby says even shy fish like a snack.")
            await d.say(ID, "And then the lake. At night, when it's still. With Lumos. It's against the rules, I know.")
            await d.say(ID, 'Will you come?')
            await d.choose(['Of course I will.', "Try and stop me."])
            await d.say(ID, 'Then it begins. Operation Glimmerfish. I made a badge. I only made one. You can have it.', 'happy')
            startQuest('glimmerfish')
        },
        7: async (d) => {
            await d.narr('Elodie finds you in the morning with a parcel wrapped in a map of the stars.')
            await d.say(ID, "I've been thinking. A best friend is someone who sees the shining thing with you. Even when it's only a feeling.")
            await d.say(ID, 'So I made you this.')
            await d.narr('Inside is a small glass bottle. A silver scale floats in it, and glows softly, like a tiny moon.')
            if (G.flags.glimmer) {
                await d.say(ID, "It's one of the scales it left on the shore that night. I've kept the other. Now we both have proof.", 'happy')
            } else {
                await d.say(ID, "It's a scale. Don't ask from where. One day you'll understand. I hope it's a nice day.", 'happy')
            }
            const k = await d.choose(['I will keep it forever.', "You're my best friend too, Elodie."])
            if (k === 1) {
                await d.say(ID, 'Oh good. I hoped it was mutual. Otherwise this would be a very odd gift.', 'happy')
            } else {
                await d.say(ID, "Forever is a long time. Good. I'm planning to be around for all of it.", 'happy')
            }
            item('starchart', 1)
            await d.say(ID, 'Oh, and a star chart. Your star is circled. Obviously.')
        },
    },

    quest: {
        id: 'glimmerfish',
        name: 'The Glimmerfish',
        giver: ID,
        blurb: "Everyone laughs at Elodie's shining fish in the lake. Help her find it, so that one person sees it with her.",
        steps: [
            {
                text: 'Read about lake creatures in the library',
                at: 'library',
                act: 'Search the old bestiaries',
                parts: [0, 1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr('You spend hours with dusty books about water creatures. Most of them are about grindylows.')
                    await d.narr("Then, in the margin of a very old book, a note in faded ink: 'Lux piscis. Seen at the Black Lake, 1802. Rises to still water at night, to a light and a gift.'")
                    await d.say(ID, "A light and a gift! Lumos, and treats! {name}, that's it. That's Gran's fish!", 'shock')
                    await d.say(ID, 'Madam Quillon is coming. Act like a normal person. Quick, how do normal people sit?')
                    await d.narr('You both sit very normally. It is suspicious, but Madam Quillon lets it go.')
                },
            },
            {
                text: 'Bring creature treats to Elodie',
                talk: ID,
                act: 'Give her the creature treats',
                need: () => has('treats') || 'Creature treats',
                run: async (d) => {
                    item('treats', -1)
                    await d.say(ID, "Treats! The good kind. The ones that smell like a pond on a sunny day.", 'happy')
                    await d.say(ID, "Now we only need a still, clear night. And a little courage. I've got some. Have you?")
                    await d.say(ID, "Meet me at the lake at night. If Mr Grubb comes, we are studying the moon. For Astronomy. Very hard.")
                },
            },
            {
                text: 'Go to the lake at night with Elodie and Lumos',
                at: 'lake',
                act: 'Light your wand over the water',
                parts: [3],
                energy: 20,
                need: () => G.spells.includes('lumos') || 'Lumos',
                run: async (d) => {
                    await d.narr('The lake is black and perfectly still. Elodie is already there, wrapped in a blanket, shaking a little.')
                    await d.say(ID, 'You came. Of course you came. Light your wand. Hold it low.')
                    await d.narr('You whisper "Lumos". Elodie drops a treat into the water. Nothing. Another. Nothing. A long minute passes.')
                    await d.say(ID, "Maybe... maybe they were right, and I'm just...", 'sad')
                    await d.narr('Then, deep down, a light wakes. It rises slowly: silver and blue, fins like veils, eyes like two small moons.')
                    await d.narr('The Glimmerfish eats the treat from the surface, looks at you both, and turns once in a ring of shining water.')
                    await d.say(ID, '{name}. {name}. Are you seeing it? Tell me you are seeing it.', 'shock')
                    await d.me('I see it. It is real, Elodie.')
                    await d.narr('The light sinks away. Elodie is crying and laughing at the same time.')
                    await d.say(ID, "I don't need anyone else to believe me now. I have you. That's more than enough.", 'happy')
                    G.flags.glimmer = true
                    friend(ID, 10)
                    trait('kindness', 3)
                    trait('courage', 2)
                },
            },
        ],
    },

    romance: {
        ask: async (d) => {
            if (stage(ID) < 6) {
                await d.say(ID, "Hogsmeade? With you? That's a nice idea. Ask me again when the idea has had time to grow.")
                return false
            }
            await d.say(ID, 'Hogsmeade? Together? Like a... oh. Like that.', 'shock')
            await d.say(ID, "Yes. I'd like that very much. I'll wear my good earrings. The radish ones.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('The sweet shop is loud and bright. Elodie studies a jar of sugar mice as if they might escape.')
                await d.say(ID, 'I always feel sorry for the sugar mice. So I eat them quickly. So they don\'t worry.')
                await d.say(ID, 'Which sweet are you, do you think? I think you are a peppermint toad. Brave, and a bit fizzy.')
                const k = await d.choose(['And you are a star-shaped sherbet.', 'Buy her a bag of sugar mice to rescue.'])
                if (k === 1) {
                    await d.say(ID, 'A rescue mission! We will set them free in my mouth.', 'happy')
                } else {
                    await d.say(ID, "Star-shaped. Yes. That's the nicest thing anyone's called me in a sweet shop.", 'happy')
                }
                friend(ID, 4)
                await d.narr('On the way back she takes your hand to cross a puddle, and then forgets to let go.')
            },
            async (d) => {
                await d.narr('Sunset at the lake. The water is gold, then pink, then a deep, quiet blue.')
                await d.say(ID, "This is the time when the light can't decide. I like it. It doesn't have to choose yet.")
                await d.say(ID, "{name}, I think I've decided something, though. I'm glad it's you sitting here.")
                const k = await d.choose(["I'm glad too.", 'Lean your head on her shoulder.'])
                if (k === 1) {
                    await d.narr('She leans her head on yours. Out on the water, far away, something silver blinks once.')
                } else {
                    await d.say(ID, 'Good. Then we are two glad people at a lake. That is a very good theory.', 'happy')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Elodie finds you in the courtyard. She has clearly practised this. There are notes on her hand.')
            await d.say(ID, "I've made a theory. It says you and I should be... together. Officially. With a capital T.")
            await d.say(ID, 'I tested it twice in Hogsmeade. The results were very good. I would like to keep testing it. For years.')
            const k = await d.choose(['Yes. I would like that.', 'Only if I can read your notes.'])
            if (k === 1) {
                await d.narr("She shows you her hand. It says: 'Be brave. Be Elodie. Don't mention the radish earrings.'")
            }
            await d.narr('She laughs, kisses you quickly on the cheek, and goes very pink.')
            await d.say(ID, 'There. Theory proven. I shall write it down.', 'happy')
        },
    },

    duel: {
        ask: "A duel? All right. But I'll warn you, I sometimes cast the spell I'm thinking of instead of the one I'm saying.",
        win: 'You win! That was lovely. Like a thunderstorm, but polite.',
        lose: "Oh! I won? I wasn't really looking. Sorry. Was it the moon? It might have been the moon.",
    },
}

export default c
