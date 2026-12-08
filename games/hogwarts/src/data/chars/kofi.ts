/* Kofi Mensah: Gryffindor, quiet and strong, muggle-born. He draws and grows
   things, and he misses his little sister Ama. */
import { friend, trait, item, has, level, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const K = 'kofi'

const c: CharContent = {
    id: K,
    intro: async (d) => {
        await d.narr("A tall boy sits on a step with a sketchbook. He is drawing a portrait, and the portrait is posing for him.")
        await d.say(K, "Oh. Hello. Sorry, am I in the way? I'm Kofi. First year. Same as you, I think.")
        await d.say(K, "This lady keeps changing her hat while I draw her. It's the third hat. I don't mind. It's amazing.")
        await d.say(K, "Two months ago I thought magic was a man on the telly pulling coins out of ears.")
        const k = await d.choose([
            "Can I see the drawing? It looks really good.",
            "I'm {name}. It's all new to me too, honestly.",
            "Drawing? Shouldn't you be learning spells?",
        ])
        if (k === 0) {
            await d.narr("He shows you, a little shy. It's very good. The lady in the portrait waves at her own drawing.")
            await d.say(K, "Thank you. That's... thank you. You can come and watch any time, {name}.", 'happy')
            friend(K, 5)
        } else if (k === 1) {
            await d.say(K, "That makes me feel better. We can be new together.", 'happy')
            friend(K, 4)
        } else {
            await d.say(K, "...I do both. But all right.", 'sad')
            friend(K, -3)
        }
    },
    chat: {
        cold: [
            "Hello.",
            ["I'm busy, sorry.", 'cross'],
            "I don't really want to talk right now.",
            "Mm. Excuse me.",
            ["Please don't touch the sketchbook.", 'cross'],
        ],
        new: [
            "Good morning, {name}. The greenhouse smells like rain today. I like that.",
            ["Professor Fernsby said my mandrake was the healthiest in the class. It bit me. Still proud.", 'happy'],
            "Rowan asked me to be a Beater. I said I'd think about it. I'm thinking about not.",
            "My mum asked if I've seen a dragon yet. I told her it's mostly homework.",
            "Leaves are turning on the Forbidden Forest. Gold and red. Like Gryffindor did the decorating.",
            "Tamsin enchanted my quill to praise my drawings. I asked her to stop. It's still a bit nice.",
        ],
        friend: [
            ["{name}! Look, I drew the giant squid. It waved while I drew it. I think it likes art.", 'happy'],
            "Oswin showed me a plant that sings when you water it. We spent the whole free period there.",
            "In my old school, tea came in bags. Here the house-elves make it in a pot the size of a cauldron.",
            "History of Magic. Goblin wars. I drew Professor Dimmock instead. He didn't notice. He's a ghost.",
            "Snow on the greenhouses. All the plants are wearing little wool hats. Professor Fernsby knitted them.",
            "Ama sent me a drawing. It's me on a broom. I'm very big and the broom is very small. Accurate.",
        ],
        close: [
            ["There you are. I saved you the good seat by the window.", 'happy'],
            "I have a new sketchbook. The first page is you. Don't ask to see it. Okay, you can.",
            "Ama writes every week now. Two pages of crayon. Mostly questions about you.",
            "Spring in the greenhouse. Everything wants to grow at once. I know the feeling.",
            "Bea and I are baking for the end of term. She bakes. I eat. It's a team.",
            "When I came here I was scared I'd always be the muggle boy. Now I'm just Kofi. Thanks for that.",
        ],
    },
    gift: {
        love: "Oh... this is lovely, {name}. I'll use it every day. Thank you.",
        like: "That's kind of you. Thank you.",
        meh: "Oh, thanks. That's nice.",
        hate: "Is this going to jump at me? Tamsin gave me one that jumped. ...Thank you, I suppose.",
    },
    hang: [
        {
            title: 'Drawing in the greenhouse',
            at: ['greenhouse'],
            min: 2,
            scene: async (d) => {
                await d.narr("Kofi sits between two rows of Puffapods, sketching. Every few minutes a pod goes 'pop' and he flinches.")
                await d.say(K, "They pop when you look at them too long. So I look, draw, look away. Look, draw, look away.")
                await d.say(K, "Want to try? You hold the pencil, I'll tell you when to look away.")
                const k = await d.choose([
                    "Yes! Teach me.",
                    "I'll just watch you. You're better.",
                    "Drawing plants is a bit boring, isn't it?",
                ])
                if (k === 0) {
                    await d.narr("Your Puffapod looks like a potato with ambitions. Kofi doesn't laugh. Well. Only a little.")
                    await d.say(K, "That's a good start! Really. The shading is nice. On the... left potato part.", 'happy')
                    friend(K, 6)
                } else if (k === 1) {
                    await d.say(K, "It's nicer with someone here, though. Thanks.")
                    friend(K, 3)
                } else {
                    await d.say(K, "Oh. Sorry. You don't have to stay.", 'sad')
                }
            },
        },
        {
            title: 'Skimming stones',
            at: ['lake'],
            min: 3,
            scene: async (d) => {
                await d.narr("Kofi skims a stone across the lake. Seven bounces. A tentacle comes up and throws it back.")
                await d.say(K, "Every time. I think it's a game for the squid. I like that it wants to play.")
                await d.say(K, "Back home, my dad took me to the canal on Sundays. Ama always fell in. Every time, too.")
                await d.say(K, "Do you ever miss home, {name}? Even with all this?")
                const k = await d.choose([
                    "Sometimes. Tell me more about the canal Sundays.",
                    "No, this place is way better.",
                    "Why would anyone miss a muggle canal?",
                ])
                if (k === 0) {
                    await d.say(K, "Dad would bring a flask of tea and say 'This is the life.' Every week. Same words.", 'happy')
                    await d.narr("He talks for a long time. He doesn't usually. You listen.")
                    friend(K, 7)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(K, "It's very good. But home is home, you know?")
                    friend(K, 2)
                } else {
                    await d.say(K, "Because it was mine.", 'cross')
                    friend(K, -2)
                }
            },
        },
        {
            title: 'Library cups of tea',
            at: ['library', 'common'],
            min: 4,
            scene: async (d) => {
                await d.narr("Kofi has a whole Transfiguration essay in front of him. The first line says 'Transfiguration is'. That's all.")
                await d.say(K, "I know the magic. I can DO it. I just can't write it in the fancy words.")
                await d.say(K, "Felix writes three feet of parchment before breakfast. I write four words and draw a cat.")
                const k = await d.choose([
                    "Draw it first. Then write what you drew.",
                    needTrait('wit', 2, "Let's plan it together, one point at a time."),
                    "Copy Felix's. He won't notice.",
                ])
                if (k === 0) {
                    await d.narr("He draws the steps: a teacup, a wand, a tortoise. Then the words come, one under each picture.")
                    await d.say(K, "That... worked. {name}, that worked! A whole foot!", 'happy')
                    friend(K, 7)
                } else if (k === 1) {
                    await d.narr("You make a list. He makes a better one. By the end, the essay is done and almost tidy.")
                    await d.say(K, "Thank you. I feel less stupid. Not stupid at all, actually.", 'happy')
                    friend(K, 6)
                    trait('wit', 1)
                } else {
                    await d.say(K, "Felix would notice. And I'd know. No thanks.", 'cross')
                }
            },
        },
        {
            title: 'Muggle tricks',
            at: ['courtyard', 'hall'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr("Kofi holds a coin. He makes it vanish, then pulls it from Mei's ear. Mei shrieks.")
                await d.say(K, "No wand. A muggle trick. My uncle taught me. It's all in the fingers.")
                await d.say('mei', "That's not possible. Do it again. DO IT AGAIN.", 'shock')
                await d.say(K, "The magic kids go wild for it. It's very funny. Should I tell her how?")
                const k = await d.choose([
                    "Never. A good trick is a secret.",
                    "Teach us both! Muggle magic is cool.",
                    "Isn't real magic better?",
                ])
                if (k === 1) {
                    await d.narr("Twenty minutes later, three of you drop coins all over the courtyard. Kofi is laughing harder than you've ever seen.")
                    friend(K, 7)
                    trait('kindness', 1)
                } else if (k === 0) {
                    await d.say(K, "Ha! Uncle would say the same. Sorry, Mei.", 'happy')
                    friend(K, 4)
                } else {
                    await d.say(K, "It's not better or worse. It's just different magic.")
                    friend(K, 1)
                }
            },
        },
        {
            title: 'Night garden',
            at: ['greenhouse', 'lake'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Evening. Kofi has found a moonflower opening by the greenhouse wall. It glows silver as it unfolds.")
                await d.say(K, "Shh. It only opens if it's quiet. Oswin told me. It takes about ten minutes.")
                await d.say(K, "I wanted someone to see it with me. Not anyone. You.")
                const k = await d.choose([
                    "Sit with him in silence and watch.",
                    "Whisper: 'Draw it. I'll hold the lamp.'",
                    "Ten minutes? For a flower?",
                ])
                if (k === 0) {
                    await d.narr("The flower opens petal by petal. Neither of you says a word. You don't need to.")
                    await d.say(K, "Thank you for being quiet with me.", 'happy')
                    friend(K, 8)
                    trait('kindness', 2)
                } else if (k === 1) {
                    await d.narr("He draws by your lamp light. Later he gives you the page.")
                    friend(K, 6)
                } else {
                    await d.narr("The flower hears you and closes. Kofi sighs.")
                    friend(K, -2)
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Kofi sits with a letter written in crayon. Purple crayon. With hearts.")
            await d.say(K, "My little sister, Ama. She's six. She asks if I've met a unicorn and if I can turn Dad into a frog.")
            await d.say(K, "I can't tell her much. The Statute of Secrecy. She thinks I'm at a school for posh kids in Scotland.")
            await d.say(K, "Which... is true, I suppose.", 'happy')
            const k = await d.choose(["She sounds wonderful.", "Did you meet a unicorn yet?"])
            await d.say(K, k === 0 ? "She is. She's loud and brave. The opposite of me." : "Not yet! Barnaby says next year maybe. Ama will explode.", 'happy')
        },
        4: async (d) => {
            await d.narr("Kofi shows you a pressed flower from Herbology, flat between two pages of his sketchbook.")
            await d.say(K, "I wanted to send this to Ama. But it moves. Look. It's waving. A muggle can't have a waving flower.")
            await d.say(K, "Everything good here, I can't share with her. It's like having a whole world in my pocket and it's locked.", 'sad')
            const k = await d.choose(["Maybe there's something magic that would still look normal.", "That's really hard. I'm sorry."])
            if (k === 0) {
                await d.say(K, "Something magic that looks normal... I'll think about that. Thanks, {name}.")
                friend(K, 2)
            } else {
                await d.say(K, "Thanks. It helps that someone knows.")
            }
        },
        5: async (d) => {
            await d.narr("Kofi runs to you, which he never does. He has a book from the library: 'Gentle Plants for Gentle Homes'.")
            await d.say(K, "Look! Page ninety. The lullaby lily. It hums very softly at bedtime. That's all it does.", 'happy')
            await d.say(K, "To muggles it just sounds like a breeze. The book says it's allowed! Safe for muggle homes!")
            await d.say(K, "Ama can't sleep since I left. She says the house is too quiet.")
            await d.say(K, "It's very hard to grow, though. Herbology skill and real care. I'm not sure I can.")
            const k = await d.choose(["We can. I'll help.", "You're the best gardener I know."])
            await d.say(K, k === 0 ? "We. I like 'we'." : "After Oswin. But thank you.", 'happy')
        },
        6: async (d) => {
            await d.say(K, "{name}. I've decided. I'm going to grow a lullaby lily for Ama. For her birthday.", 'happy')
            await d.say(K, "First we need seeds. Rare ones. Then a lot of careful growing. Then I want to draw it for her, with a note.")
            await d.say(K, "Then the Owlery. Mum will collect it from the post office and say it's from a 'school garden club'.")
            await d.say(K, "Will you help me? I don't want to do this with anyone else.")
            await d.choose(["Of course. For Ama.", "Let's grow the best lily in Scotland."])
            await d.say(K, "Thank you. Really.", 'happy')
            startQuest('kofi_ama')
        },
        7: async (d) => {
            await d.narr("Kofi hands you a folded piece of paper. It's a drawing: you, him and a tiny girl in a purple dress, all on one broom.")
            await d.say(K, "Ama drew the first one. I copied it. She says you're her brother's best friend. She decided.")
            await d.say(K, "She's right. You are. I didn't know I could have a friend like this, {name}.", 'happy')
            await d.say(K, "When I'm old and I tell people about Hogwarts, I won't start with the magic. I'll start with you.")
            await d.choose(["Best friends. Always.", "Tell Ama I said hello."])
            await d.say(K, "I will. And I'll tell her the squid says hello too.", 'happy')
        },
    },
    quest: {
        id: 'kofi_ama',
        name: 'A gift for Ama',
        giver: K,
        blurb: "Kofi wants to send his little sister a lullaby lily: a magical plant that is safe for a muggle home.",
        steps: [
            {
                text: 'Find seeds for the lullaby lily (rare seeds, or search the greenhouses)',
                at: 'greenhouse',
                act: 'Look for lullaby lily seeds',
                parts: [0, 1, 2],
                energy: 10,
                need: () => has('seeds') || level('herbology') >= 2 || 'Rare seeds or Herbology 2',
                run: async (d) => {
                    if (has('seeds')) {
                        item('seeds', -1)
                        await d.narr("You open your packet of rare seeds. Mixed in with the fanged geraniums are three tiny silver seeds.")
                        await d.say(K, "Those are them! Silver, like the book says. {name}, you had them all along!", 'happy')
                    } else {
                        await d.narr("You search the seed drawers at the back of Greenhouse Three. In the very last one, three tiny silver seeds.")
                        await d.say(K, "You found them! The label says 'L. lullabia. Do not shout near.'", 'happy')
                    }
                    await d.say(K, "Now the hard part. Professor Fernsby says only good gardeners should try it.")
                },
            },
            {
                text: 'Grow the lily with Kofi in the greenhouses',
                at: 'greenhouse',
                act: 'Grow the lullaby lily',
                parts: [0, 1, 2],
                energy: 20,
                need: () => level('herbology') >= 3 || 'Herbology 3',
                run: async (d) => {
                    await d.narr("Soil, warm water, a little dragon dung (Kofi holds his nose). Then you must hum to the seed every day for a week.")
                    await d.say(K, "The book says it needs to learn a song before it grows. What do we hum?")
                    const k = await d.choose(["A muggle song Ama knows.", "The Hogwarts school song.", "Just hum anything."])
                    if (k === 0) {
                        await d.narr("Kofi hums a slow, sweet song. You learn it. A week later, a pale blue bud opens and hums it back.")
                    } else if (k === 1) {
                        await d.narr("The Hogwarts song is long and odd. The lily learns it anyway. It sounds a little confused.")
                    } else {
                        await d.narr("You hum many things. The lily picks the softest one. It's a clever plant.")
                    }
                    await d.say(K, "It's singing. It's really singing. Ama's going to love it.", 'happy')
                },
            },
            {
                text: 'Sketch the lily with Kofi for a note to Ama',
                talk: K,
                act: 'Sketch the lily together',
                run: async (d) => {
                    await d.narr("You sit together with the lily between you. Kofi draws it. You write the note, slowly, in your best hand.")
                    await d.say(K, "'Dear Ama. This flower sings when it's dark. When you hear it, I'm thinking of you.'")
                    await d.say(K, "Do you want to add something? From you?")
                    const k = await d.choose(["'Your brother is the bravest person I know.'", "'P.S. The squid says hello.'"])
                    await d.say(K, k === 0 ? "...I'm not. But thank you. She'll read it a hundred times." : "Ha! She'll want to know everything about the squid.", 'happy')
                    await d.say(K, "Let's take it to the Owlery. The big owls can carry a pot.")
                },
            },
            {
                text: 'Send the lily to Ama from the Owlery',
                at: 'owlery',
                act: "Send Ama's parcel",
                parts: [0, 1, 2],
                run: async (d) => {
                    await d.narr("A big barn owl takes the parcel very carefully, as if it knows what's inside. The lily hums a goodbye.")
                    await d.narr("You watch together until it's just a dot over the mountains.")
                    await d.say(K, "I can't tell her about magic. But I gave her some anyway. A little bit. A safe bit.", 'happy')
                    await d.say(K, "Thank you, {name}. I couldn't have done this alone. I wouldn't have wanted to.")
                    friend(K, 10)
                    trait('kindness', 4)
                    G.flags.kofiAma = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(K) < 6) {
                await d.say(K, "Oh. Oh! That's... thank you for asking. I'm not ready, I think. I need to know you better.", 'shock')
                await d.say(K, "Is that all right? I don't want to say no forever. Just not now.")
                return false
            }
            await d.say(K, "You want to go to Hogsmeade? With me? As a... yes. Yes, I'd like that.", 'shock')
            await d.say(K, "I'll bring my sketchbook. Is that strange? I'll bring it anyway.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr("The Hopping Hearth. Kofi orders tea, then remembers where he is and changes it to butterbeer.")
                await d.say(K, "My first butterbeer was with Rowan. He drank three and sang. I'm not doing that.")
                await d.say(K, "Can I draw you? While we talk? I won't show anyone.")
                const k = await d.choose(["Of course. Draw away.", "Only if I can draw you after."])
                if (k === 0) {
                    await d.narr("He draws, looks up, draws. When he shows you, you look happier than you remember being.")
                } else {
                    await d.narr("Your drawing of Kofi is mostly a circle with a nice smile. He keeps it.")
                }
                await d.say(K, "This is a good day.", 'happy')
                friend(K, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. The water is pink and gold. Kofi has brought a small lullaby lily in a pot. It hums.")
                await d.say(K, "I grew another one. For you. So you don't have a quiet room either.")
                await d.say(K, "{name}... can I hold your hand?")
                await d.choose(["Take his hand.", "Lean on his shoulder."])
                await d.narr("He is warm and very still, as if you are a moonflower that might close.")
                await d.say(K, "Good. That's good.", 'happy')
                friend(K, 5)
            },
        ],
        partner: async (d) => {
            await d.say(K, "I'm not good with words. You know that. So I drew it.")
            await d.narr("The drawing shows two people under a tree. One of them is you. Underneath: 'Together?'")
            await d.choose(["Write 'Yes' under it.", "Say it out loud: yes."])
            await d.narr("Kofi smiles the biggest smile you've seen on him. He kisses your cheek, very softly.")
            await d.say(K, "I'm going to frame this. And tell Ama. She'll be unbearable.", 'happy')
        },
    },
    duel: {
        ask: "A duel? All right. Friendly, though. I don't like hurting people.",
        win: "You're quick. Very good. I'll practise more.",
        lose: "Sorry! Are you all right? I didn't mean to hit so hard.",
    },
}
export default c
