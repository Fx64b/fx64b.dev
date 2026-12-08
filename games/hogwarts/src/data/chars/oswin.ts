/* Oswin Garrow: Hufflepuff, nervous and clumsy, a genius with plants. He is
   afraid of heights, and he is tired of being afraid. */
import { friend, trait, rank, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const O = 'oswin'

const c: CharContent = {
    id: O,
    intro: async (d) => {
        await d.narr("A boy with big glasses walks backwards into you, holding a pot plant. The plant hisses at you both.")
        await d.say(O, "Oh! Sorry! Sorry. I'm so sorry. Are you hurt? She doesn't bite. Much. Hardly at all.", 'shock')
        await d.say(O, "I'm Oswin. Garrow. Hufflepuff. First year, like you, I think? I've seen you in the corridors. Not in a strange way.")
        await d.say(O, "This is a Snapping Fern. I'm taking her to Professor Fernsby. She's got a cold. The fern, I mean.")
        const k = await d.choose([
            "A fern with a cold? Can I come and see how she treats it?",
            "I'm {name}. Don't worry, I'm not hurt.",
            "Watch where you're going, plant boy.",
        ])
        if (k === 0) {
            await d.say(O, "Really? Nobody ever wants to come. Yes! You can hold the watering can. If you want. No pressure.", 'happy')
            friend(O, 5)
        } else if (k === 1) {
            await d.say(O, "Oh, good. Phew. Nice to meet you, {name}. Properly. Without crashing.", 'happy')
            friend(O, 4)
        } else {
            await d.say(O, "Sorry. Yes. Sorry.", 'sad')
            friend(O, -3)
        }
    },
    chat: {
        cold: [
            ["Oh. Um. Hello. I was just leaving.", 'sad'],
            "Sorry, I have to... water something. Anything.",
            ["Please don't knock my books over again.", 'cross'],
            "...Hi.",
            "I'd rather be alone, if that's all right.",
        ],
        new: [
            "Good morning, {name}! Did you know mandrakes have moods? Today they're grumpy. Like me before breakfast.",
            ["Flying lesson tomorrow. I've been sick twice already. In advance.", 'sad'],
            "Kofi and I re-potted forty Puffapods. He's very calm. Plants like calm people. So do I.",
            "Madam Quillon smiled at me today. I think. It might have been a twitch.",
            "The first frost is coming. I have to wrap the Venomous Tentacula. It doesn't like being wrapped.",
            ["An owl looked at me at breakfast. Just looked. For a long time. I didn't eat my toast.", 'shock'],
        ],
        friend: [
            ["{name}! I got an O in Herbology. An O! Professor Fernsby clapped. With her gloves on.", 'happy'],
            "Rowan shouts at Quidditch matches so loudly. I hear him from the greenhouses. With the doors shut.",
            "I'm reading about star maps. Not for the tower. Just reading. Reading is safe. Low down.",
            "Mei tried to get me on a broom. I lay down on the grass and refused. She was very nice about it.",
            "Spring is the busiest time for plants. Everything wants water, light and attention. Very needy. Like Tamsin.",
            "Bea brought me a cake for no reason. Hufflepuffs are the best. Sorry, I'm not biased. I'm a bit biased.",
        ],
        close: [
            ["There you are! I was looking for you. On purpose. I like that we do that now.", 'happy'],
            "I looked out of a third-floor window today. On purpose. I didn't even hold the frame. Well, one finger.",
            "Professor Fernsby asked if I'd like to help in the greenhouses next summer. Me! Teaching!",
            "I'm still a bit scared of most things. But now I'm scared and I do them anyway. That's the trick.",
            "Elodie says the stars have opinions about us. I hope they think I'm doing all right.",
            "You make the castle feel smaller. Not in a bad way. In a safe way.",
        ],
    },
    gift: {
        love: "For me? Oh, {name}, it's perfect. I don't know what to say. Thank you. Thank you!",
        like: "Oh, that's very kind. Thank you very much.",
        meh: "Oh, um. Thank you. That's nice of you.",
        hate: "Oh. A Quidditch thing. That's... I'll put it somewhere safe. Far from me.",
    },
    hang: [
        {
            title: 'The grumpy mandrakes',
            at: ['greenhouse'],
            min: 2,
            scene: async (d) => {
                await d.narr("Oswin gives you a pair of fluffy earmuffs. Rows of mandrakes sulk in their pots.")
                await d.say(O, "We need to move them to bigger pots. Pull firmly, then in quickly. They scream, but only a little at this age.")
                await d.say(O, "Some people sing to them. It calms them. I'm too shy to sing. Would you...?")
                const k = await d.choose([
                    "Sing to the mandrakes, loudly and badly.",
                    "Just pull fast and get it over with.",
                    "This is gross. You do it.",
                ])
                if (k === 0) {
                    await d.narr("You sing. The mandrakes stop crying to stare at you. Oswin laughs so hard he drops his earmuffs, then panics.")
                    await d.say(O, "That was brilliant! They loved it! Well, they were confused. Confused is calm!", 'happy')
                    friend(O, 7)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.say(O, "Good, good. Firm and fast. You're a natural.")
                    friend(O, 3)
                } else {
                    await d.say(O, "Oh. Right. I'll do them. It's fine.", 'sad')
                }
            },
        },
        {
            title: 'Quiet study',
            at: ['library'],
            min: 3,
            scene: async (d) => {
                await d.narr("Oswin has built a wall of books around himself. Inside the wall, he's drawing tiny diagrams of roots.")
                await d.say(O, "It's my fort. Nobody can see me in here. Except Madam Quillon. She sees everything.")
                await d.say(O, "I'm writing a Herbology essay. Six feet. Professor Fernsby asked for two. I got carried away.")
                const k = await d.choose([
                    "Teach me about roots. I'm terrible at them.",
                    "Can I sit in the fort too?",
                    "Six feet? You need to get out more.",
                ])
                if (k === 0) {
                    await d.say(O, "You want to know? Really? Okay. Okay! So roots are the plant's way of saying 'I'm staying.'", 'happy')
                    await d.narr("He explains for an hour. You understand roots now. And you understand Oswin a bit better.")
                    friend(O, 6)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(O, "Yes. Bring a book. Any book. It's a two-person fort now.", 'happy')
                    friend(O, 5)
                } else {
                    await d.say(O, "Probably. But out is very big and loud.", 'sad')
                    friend(O, 1)
                }
            },
        },
        {
            title: 'The owl problem',
            at: ['owlery', 'hall'],
            min: 4,
            scene: async (d) => {
                await d.narr("Oswin holds a letter for his gran. He stands at the very bottom of the Owlery stairs. He has been there for twenty minutes.")
                await d.say(O, "Owls. They have such... eyes. And claws. And they come from ABOVE. Everything bad comes from above.")
                await d.say(O, "Gran's birthday is tomorrow. If I don't send it now, it'll be late.")
                const k = await d.choose([
                    "Walk up with me. I'll go first and you hold my sleeve.",
                    needTrait('kindness', 2, "I'll send it for you, and you tell me what you'd say to the owl."),
                    "They're just birds, Oswin.",
                ])
                if (k === 0) {
                    await d.narr("Step by step. At the top, a small grey owl hops onto his arm. He doesn't scream. Nearly.")
                    await d.say(O, "I did it. I'm touching an owl. I'm touching an owl, {name}!", 'happy')
                    friend(O, 8)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.say(O, "Tell her: 'Please be careful, it's for my gran, and she's eighty, and you're very handsome.'", 'happy')
                    await d.narr("You tell the owl exactly that. It looks pleased.")
                    friend(O, 6)
                    trait('kindness', 1)
                } else {
                    await d.say(O, "Birds with KNIVES on their feet!", 'shock')
                    friend(O, 0)
                }
            },
        },
        {
            title: 'Night-blooming plants',
            at: ['greenhouse', 'courtyard'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr("Dusk. Oswin is crouched by a pot of Starbloom. The buds are glowing faintly blue.")
                await d.say(O, "They open toward the brightest star in the sky. Every night, a slightly different one.")
                await d.say(O, "I've always wanted to see what they see. From high up. But high up is... high up.")
                const k = await d.choose([
                    "Then we'll look from here first. Point at the star it chooses.",
                    "One day you'll go high up. I'll come with you.",
                    "Plants can't see, Oswin.",
                ])
                if (k === 0) {
                    await d.narr("The bud turns slowly. You both follow it with your fingers to one bright star over the tower.")
                    await d.say(O, "That one. Up there. Over the Astronomy Tower. Of course it's over the tower.", 'happy')
                    friend(O, 7)
                } else if (k === 1) {
                    await d.say(O, "You'd come? Hm. I'll remember that.", 'happy')
                    friend(O, 5)
                    trait('kindness', 1)
                } else {
                    await d.say(O, "Not with eyes. But they know. It's called phototropism. Never mind.", 'sad')
                    friend(O, 1)
                }
            },
        },
        {
            title: 'A walk on the walls',
            at: ['stair', 'courtyard', 'lake'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Oswin stops at a low wall above the lake. It's only waist high. He looks down, then at you.")
                await d.say(O, "I've been practising. Higher every week. Window, then balcony, then the tower. Now I want to sit on this.")
                await d.say(O, "Just sit. Legs over the edge. It's a three metre drop. I've measured. Twice.")
                const k = await d.choose([
                    "Sit down next to him, legs over the edge.",
                    "Hold his arm while he sits.",
                    "Be careful, you could fall!",
                ])
                if (k === 0) {
                    await d.narr("You sit side by side. Your feet swing over the water. After a while, he stops gripping the stone.")
                    await d.say(O, "This is nice. It's actually nice. I never thought high-up could be nice.", 'happy')
                    friend(O, 8)
                    trait('courage', 2)
                } else if (k === 1) {
                    await d.say(O, "Thanks. You can let go now. Oh, you have. I'm sitting by myself!", 'happy')
                    friend(O, 6)
                } else {
                    await d.say(O, "I KNOW I could fall. That's the whole... I'll try another day.", 'cross')
                    friend(O, -2)
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Flying lesson. Everybody is in the air except Oswin, who is lying flat on the grass, holding a broom like a pillow.")
            await d.say(O, "I'm fine! Just checking the grass. For Herbology. Very important grass.", 'shock')
            await d.say(O, "...I got one metre up. My knees stopped working. My whole body said 'no thank you'.")
            const k = await d.choose(["One metre is more than zero.", "Lots of people hate flying."])
            await d.say(O, k === 0 ? "That's... true. Mathematically true. Thanks, {name}." : "Do they? Rowan says nobody does. Rowan says many things.", 'happy')
        },
        4: async (d) => {
            await d.narr("Oswin stands at a window on the fourth floor, very far back from it. His hands are shaking.")
            await d.say(O, "I fell out of a tree when I was six. Broke both wrists. Since then: no heights. No ladders. No top bunk.")
            await d.say(O, "It's silly. I'm a wizard. Wizards fly. And I can't even look out of a window.", 'sad')
            await d.say(O, "Gran says fear is just a plant. If you don't water it, it dies. I water mine every day, I think.")
            const k = await d.choose(["Let's look out of the window together. Just a step closer.", "It's not silly. It's just a fear."])
            if (k === 0) {
                await d.narr("One step. Then another. He looks out for three whole seconds.")
                await d.say(O, "Three seconds. My record. Thank you.", 'happy')
                friend(O, 2)
            } else {
                await d.say(O, "Just a fear. Yes. Not a whole person. Thanks.")
            }
        },
        5: async (d) => {
            await d.narr("Oswin shows you a notice: Astronomy, top of the tower, the meteor shower, next term. Optional. Extra credit.")
            await d.say(O, "Professor Orrin said it's the best night of the year to see stars. Once in eleven years.")
            await d.say(O, "Everyone's going. Even Rowan. And I'll be in the dormitory with a pillow over my head. Again.", 'sad')
            await d.say(O, "Unless. Unless I wasn't afraid. Unless I could just... try.")
            const k = await d.choose(["Then let's make a plan. A real one.", "You don't have to. But I'd love to see it with you."])
            await d.say(O, k === 0 ? "A plan. Plans are good. Plans are like roots." : "With me. Hm. That makes it a bit less terrible.", 'happy')
        },
        6: async (d) => {
            await d.say(O, "I've decided. I'm going up the Astronomy Tower. All the way. At night. For the stars.", 'shock')
            await d.say(O, "I've said it out loud now, so I have to. That's how it works.")
            await d.say(O, "But I need a plan. And a friend who is braver than me. That's you. Please say it's you.")
            await d.choose(["It's me.", "We'll get there. Step by step."])
            await d.say(O, "Library first. Plans start in the library. Everything good starts in the library.", 'happy')
            startQuest('oswin_tower')
        },
        7: async (d) => {
            await d.narr("Oswin gives you a small pot. In it grows a Starbloom, its buds already glowing.")
            await d.say(O, "I grew it for you. It turns toward the brightest star. Wherever you are, it'll find one.", 'happy')
            await d.say(O, "Before Hogwarts I had plants and Gran. Now I have plants and Gran and a best friend.")
            await d.say(O, "That's you. In case it wasn't clear. I get nervous and it comes out wrong.")
            const k = await d.choose(["It came out just right.", "Best friends, Oswin. Even on the ground."])
            await d.say(O, k === 0 ? "Did it? Oh good. Oh, I'm so glad." : "Especially on the ground. But sometimes in towers.", 'happy')
        },
    },
    quest: {
        id: 'oswin_tower',
        name: 'The top of the tower',
        giver: O,
        blurb: 'Oswin wants to climb the Astronomy Tower and see the stars, and stop being afraid of heights.',
        steps: [
            {
                text: 'Plan the climb with Oswin in the library',
                at: 'library',
                act: 'Plan the stars night with Oswin',
                parts: [0, 1, 2],
                energy: 10,
                run: async (d) => {
                    await d.narr("Oswin has a star chart, a map of the tower and a list. The list is titled 'Things That Could Go Wrong'. It is long.")
                    await d.say(O, "Two hundred and forty-two steps. Eleven windows. One bit where the wall is low. I'll shut my eyes there.")
                    const k = await d.choose([
                        "Let's write a second list: 'Things That Could Go Right'.",
                        "We'll count the steps out loud together.",
                    ])
                    if (k === 0) {
                        await d.narr("The second list gets longer than the first. Item one: 'Stars.' Item nine: 'Being proud.'")
                    } else {
                        await d.say(O, "Counting. Yes. Numbers are calm. Numbers don't have claws.")
                    }
                    await d.say(O, "First, a practice. Halfway up, in the evening, while it's still light. Then, the real night.")
                },
            },
            {
                text: 'Climb halfway up the Astronomy Tower in the evening (needs courage)',
                at: 'astro',
                act: 'Climb halfway with Oswin',
                parts: [2],
                energy: 15,
                need: () => rank('courage') >= 2 || 'Courage 2',
                run: async (d) => {
                    await d.narr("Step one hundred and nine. Oswin stops. His back is pressed to the wall. He's breathing very fast.")
                    await d.say(O, "I can't. I can't. Everything's tilting. Is it tilting? It's tilting.", 'shock')
                    const k = await d.choose([
                        needTrait('courage', 3, "Sit on the step with him. 'We'll wait until it stops tilting. Then one more.'"),
                        "Breathe in for four, out for four. Count with me.",
                        "Don't look down. Look at me.",
                    ])
                    if (k === 0) {
                        await d.narr("You sit. You wait. Five minutes. Then he stands up by himself and climbs ten more steps.")
                    } else if (k === 1) {
                        await d.narr("In for four. Out for four. His breathing slows. Then his feet start moving again.")
                    } else {
                        await d.narr("He looks at you. Only at you. Step by step, you reach the halfway window.")
                    }
                    await d.say(O, "Halfway. I'm halfway. Next time, the top. At night. With the stars.", 'happy')
                },
            },
            {
                text: 'Climb to the top of the Astronomy Tower with Oswin at night',
                at: 'astro',
                act: 'Climb to the top with Oswin',
                parts: [3],
                energy: 15,
                run: async (d) => {
                    await d.narr("Two hundred and forty-two steps. You count them all, out loud, together. Then there's no more tower above you. Only sky.")
                    await d.narr("Oswin stands at the rail. His knuckles are white. Then he looks up.")
                    await d.narr("A meteor crosses the sky. Then another. Then hundreds, silver threads over the whole valley.")
                    await d.say(O, "Oh. Oh, {name}. Look at it. Look at all of it.", 'happy')
                    await d.say(O, "I'm up. I'm really up. And I'm scared, and I don't care. I don't care!", 'happy')
                    await d.narr("He laughs, quietly. Then he sits down very suddenly, because his legs have decided that is enough. He is still smiling.")
                    await d.say(O, "Thank you. I'll never forget this. Not one star.")
                    friend(O, 10)
                    trait('courage', 4)
                    G.flags.oswinTower = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(O) < 6) {
                await d.say(O, "H-Hogsmeade? With me? Oh. Oh no, my face is hot. Is my face hot?", 'shock')
                await d.say(O, "Can we wait? Not forever. Just until I can say a sentence near you without dropping something.")
                return false
            }
            await d.say(O, "Me? A date? With you? Yes! I mean... yes. I mean, I'd like that very much.", 'shock')
            await d.narr("He drops his book. He picks it up. He drops it again. He is smiling the whole time.")
            return true
        },
        dates: [
            async (d) => {
                await d.narr("Scrivener's Quills & Books is quiet and warm. Then you go to the Hopping Hearth. Oswin has a list of topics. Just in case.")
                await d.say(O, "Topic one: favourite plant. Topic two: favourite star. Topic three: favourite... sorry. This is silly.")
                const k = await d.choose(["Not silly. Mine's Starbloom. Because you grew one.", "Throw the list away. Just talk."])
                if (k === 0) {
                    await d.say(O, "You can't say things like that. I'll fall off my chair. That's a height, technically.", 'happy')
                } else {
                    await d.narr("He folds the list into a paper bird. You talk for three hours. He doesn't drop anything.")
                }
                friend(O, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. Oswin sits on the low wall, legs over the edge, without holding on.")
                await d.say(O, "Look. No hands. I wanted to show you. It's sort of my party trick now.")
                await d.say(O, "Could I... hold your hand, though? Not because I'm scared. Because I want to.")
                await d.choose(["Hold his hand.", "Smile and offer your hand."])
                await d.narr("His hand is cold and a bit shaky, and then it isn't. The sun sets. The first star comes out.")
                await d.say(O, "That's the one. Our one.", 'happy')
                friend(O, 5)
            },
        ],
        partner: async (d) => {
            await d.say(O, "I wrote this down so I wouldn't mess it up. Okay. Here goes.")
            await d.say(O, "'Would you like to be my partner? I'm nervous and clumsy, but I'll always remember to water you.'", 'shock')
            await d.say(O, "That last bit sounded better on paper.")
            await d.choose(["Yes, Oswin. Water me forever.", "Yes. That was perfect."])
            await d.narr("He laughs, and kisses your cheek, and then goes so red you worry about him.")
            await d.say(O, "I'm the happiest person on the ground. And in towers.", 'happy')
        },
    },
    duel: {
        ask: "A d-duel? Must we? ...All right. But gently. My wand arm is mostly for watering.",
        win: "You won. Of course you did. I'm fine. I'm lying down by choice.",
        lose: "I WON? How? I closed my eyes! Sorry! Are you all right?",
    },
}
export default c
