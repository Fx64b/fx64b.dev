/* Tamsin Hale: Gryffindor, the castle's joker. The jokes are loud so that
   nobody hears the letters she does not open. */
import { friend, trait, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const T = 'tamsin'

const c: CharContent = {
    id: T,
    intro: async (d) => {
        await d.narr("Someone taps your shoulder. You turn. Nobody. You turn back, and a girl with a crooked grin is eating your biscuit.")
        await d.say(T, "Classic. Works every time. Tamsin Hale, first year, same as you. Gryffindor, obviously, I'm far too charming for anything else.", 'happy')
        await d.say(T, "I'm making a list of everyone in our year. Name, house, and how easy you are to prank. What's yours?")
        const k = await d.choose([
            "{name}. And I'll be very hard to prank. Watch your back.",
            "{name}. Can I help with the next prank?",
            "That was my biscuit. Rude.",
        ])
        if (k === 0) {
            await d.say(T, "Oh, a challenge! I love a challenge. {name}, you're going on the list in red ink.", 'happy')
            friend(T, 5)
        } else if (k === 1) {
            await d.say(T, "An apprentice! The first rule: never laugh before the trap goes off. The second rule: always laugh after.", 'happy')
            friend(T, 4)
        } else {
            await d.say(T, "It was a very average biscuit. I did you a favour. Tch. No sense of humour.", 'cross')
            friend(T, -3)
        }
    },
    chat: {
        cold: [
            ["Oh look, the fun police. Arrest anyone today?", 'cross'],
            "I'm not talking to you. I'm talking to the wall. The wall is funnier.",
            ["Don't worry, you're not worth a prank. Yet.", 'cross'],
            "Shoo. I'm thinking up something clever.",
            "Hmph.",
        ],
        new: [
            ["Psst. Don't sit on the third bench in Charms. Trust me. Actually don't trust me. But don't sit there.", 'happy'],
            "Professor Tumblewick laughed at my joke today. Then he gave me lines. Worth it.",
            "Rowan believes anything. I told him the lake is filled with pumpkin juice. He's out there with a cup.",
            ["Mr Grubb's cat follows me everywhere. I think she's a fan.", 'happy'],
            "I hate tea. It's just leaf soup. Who decided leaf soup was a good idea?",
            "First snow tomorrow, I can smell it. Snowball war by lunch. Choose your side.",
        ],
        friend: [
            ["{name}! I need a lookout. Ten minutes. No questions. Excellent.", 'happy'],
            "Kofi doesn't like pranks, so I only do nice ones near him. I enchanted his quill to compliment his drawings.",
            "Did you hear? Somebody turned the Slytherin banner pink. It wasn't me. It was totally me.",
            "Bea gave me a cupcake for no reason. I checked it for traps. It was just a cupcake. Strange girl. I love her.",
            "History of Magic is the only lesson where I sleep with my eyes open. It's a skill.",
            ["Valentine's is coming. I'm sending Felix forty singing cards. From 'an admirer'.", 'happy'],
        ],
        close: [
            ["My favourite person! Don't let it go to your head. Fine, let it go a little.", 'happy'],
            "Some days I'm funny because I'm happy. Some days it's armour. You can always tell. Annoying.",
            "Being funny is easy. Being honest is the hard trick. You taught me that one.",
            "Summer soon. Two houses, two bedrooms. I'm going to prank both of them.",
            ["Nell offered to sell me a howler that sings opera. I may need a loan.", 'happy'],
            "If you're ever sad, tell me. I owe you about a hundred bad jokes.",
        ],
    },
    gift: {
        love: "Oh, this is perfect. Wicked. I'm going to use it for evil. Thanks, {name}!",
        like: "Ooh, nice! I accept this tribute.",
        meh: "Huh. Thanks. I'll find a way to make it funny.",
        hate: "Tea? You've given me leaf soup? Is this a prank? Did you prank ME? ...It's not a good one.",
    },
    hang: [
        {
            title: 'The fake spider',
            at: ['courtyard', 'hall'],
            min: 2,
            scene: async (d) => {
                await d.narr("Tamsin has a large knitted spider on a string. Its eyes are buttons. It is quite terrible.")
                await d.say(T, "Felix is coming round the corner. When I nod, you drop it from the arch. On his head.", 'happy')
                await d.say(T, "Not on his book, though. Madam Quillon would end us both.")
                const k = await d.choose([
                    "Drop it, and then help him laugh about it.",
                    "Drop it and run!",
                    "Pranks are mean. I'm out.",
                ])
                if (k === 0) {
                    await d.narr("The spider lands. Felix screams, then sees the buttons. You both say 'Sorry, it's knitted!' Even Felix smiles.")
                    await d.say(T, "You made the victim laugh! That's advanced pranking. I'm impressed, {name}.", 'happy')
                    friend(T, 7)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.narr("You run. Felix shouts something about detention. Tamsin laughs all the way up the stairs.")
                    friend(T, 3)
                } else {
                    await d.say(T, "Not mean! It's KNITTED. ...Fine. Spider and I will go alone.", 'sad')
                }
            },
        },
        {
            title: 'Exploding Snap tournament',
            at: ['common', 'courtyard'],
            min: 3,
            scene: async (d) => {
                await d.narr("Tamsin shuffles a pack of Exploding Snap cards. Her eyebrows are a little bit singed.")
                await d.say(T, "Best of three. Loser has to say something nice about Professor Vex. Out loud. In the Great Hall.")
                await d.narr("The cards snap and pop. By the last round, you're both covered in soot.")
                await d.say(T, "Final card. Do you dare?")
                const k = await d.choose([
                    needTrait('wit', 2, "Wait for her to blink, then snap."),
                    "Snap!",
                    "I forfeit. I like my eyebrows.",
                ])
                if (k === 0) {
                    await d.narr("She blinks. You snap. The cards explode in her face. She laughs so hard she falls off the chair.")
                    await d.say(T, "Sneaky! I love it. Fine, Vex has... very nice... hair. Ugh.", 'happy')
                    friend(T, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr("Too slow. Boom. Tamsin cackles.")
                    await d.say(T, "Tomorrow at breakfast. 'Professor Vex is a kind man.' I'll bring a crowd.", 'happy')
                    friend(T, 5)
                } else {
                    await d.say(T, "Coward! ...Wise coward, though.")
                    friend(T, 2)
                }
            },
        },
        {
            title: 'A song on the staircase',
            at: ['stair', 'corridor'],
            min: 4,
            scene: async (d) => {
                await d.narr("Tamsin sits on a moving staircase, humming. The stairs swing slowly to the left, then to the right.")
                await d.say(T, "I'm writing a song. It's called 'Ode to Mr Grubb's Cat'. Twelve verses. All rude.")
                await d.say(T, "I need a rhyme for 'Pinch'. Everything I find is about lunch.")
                const k = await d.choose([
                    "'She gives the rule-breakers a flinch.'",
                    "'Clinch'? 'Winch'? 'Finch'?",
                    "Maybe write about something nice instead.",
                ])
                if (k === 0) {
                    await d.say(T, "YES. Perfect. You're a poet, {name}. A wicked, wicked poet.", 'happy')
                    await d.narr("She sings it. Loudly. Somewhere far below, a cat hisses.")
                    friend(T, 7)
                } else if (k === 1) {
                    await d.say(T, "'Finch'. A cat chasing a finch. That works. Thanks!")
                    friend(T, 3)
                } else {
                    await d.say(T, "Nice songs are for people with nice lives.", 'sad')
                    await d.narr("She says it lightly. Too lightly.")
                    friend(T, 2)
                }
            },
        },
        {
            title: 'Fake owl post',
            at: ['owlery', 'hall'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr("Tamsin is writing a letter in very fancy handwriting. It is addressed to Rowan, from 'The Ministry of Brooms'.")
                await d.say(T, "It says he's won a free broom, and he must collect it by doing a dance in the Great Hall.")
                await d.narr("Under her elbow you can see a real letter. Unopened. The seal says 'Hale'. She moves her arm over it.")
                const k = await d.choose([
                    "Add a P.S.: 'Bring a friend.' Then dance with him. Both of us.",
                    "That letter under your arm. Is it from home?",
                    "Rowan will be crushed. Don't send it.",
                ])
                if (k === 0) {
                    await d.say(T, "You'd dance? In front of everyone? Oh, this is the best day of my life.", 'happy')
                    friend(T, 6)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.say(T, "What letter? There's no letter. Look, a pigeon!", 'shock')
                    await d.narr("There is no pigeon. She leaves fast. But at the door she says, quietly: 'Thanks for asking.'")
                    friend(T, 3)
                } else {
                    await d.say(T, "Crushed? He'll love it. ...Fine. Maybe a smaller dance.")
                    friend(T, 2)
                }
            },
        },
        {
            title: 'The roof of the Owlery',
            at: ['owlery'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Tamsin sits by the big window of the Owlery, feeding a grumpy brown owl bits of bacon.")
                await d.say(T, "This is Admiral. He's Dad's owl. He keeps flying here even when he has no post.")
                await d.say(T, "I think Dad sends him empty. To check on me. He's not good with words. Neither am I, it turns out.")
                const k = await d.choose([
                    "Write something short. Admiral can take it back.",
                    "You're good with words. Just funny ones.",
                    "Owls are smelly. Let's go.",
                ])
                if (k === 0) {
                    await d.narr("She writes three words on a scrap of paper. She doesn't show you. She ties it to Admiral's leg.")
                    await d.say(T, "There. Done. Don't look at me. I have something in my eye. Owl dust.", 'sad')
                    friend(T, 8)
                    trait('kindness', 2)
                } else if (k === 1) {
                    await d.say(T, "Funny ones are easy. They don't cost anything.")
                    friend(T, 4)
                } else {
                    await d.say(T, "Yeah. Smelly. Let's go.", 'sad')
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Breakfast. The owls come in. Tamsin's owl drops a letter in front of her. She puts it in her bag without looking at it.")
            await d.say(T, "Fan mail. I get so much. Very tiresome, being famous.", 'happy')
            await d.say(T, "Anyway! Did you see that Yusuf's hair is blue today? I may have helped.")
            const k = await d.choose(["Aren't you going to read your letter?", "Blue? Show me!"])
            if (k === 0) {
                await d.say(T, "Later. Letters are better later. Like cheese.", 'cross')
            } else {
                await d.say(T, "Come on, he's at the Ravenclaw table, and he's still blue!", 'happy')
            }
        },
        4: async (d) => {
            await d.narr("You find Tamsin in an empty classroom. She's practising a joke for the Halloween feast. She's not smiling.")
            await d.say(T, "Oh. Hi. Don't look so worried. I'm rehearsing. Even comedians practise their sad face.")
            await d.say(T, "My mum and dad used to do this thing at dinner. One starts a joke, the other one finishes it.")
            await d.say(T, "They don't do it any more. That's all. Anyway, why did the troll cross the corridor?")
            const k = await d.choose(["Why?", "Tamsin. Are your parents okay?"])
            if (k === 0) {
                await d.say(T, "To get to the other SIDE-dish! Feast joke. It's bad. It'll kill.", 'happy')
            } else {
                await d.say(T, "They're fine. Everyone's fine. Ask me another day.", 'sad')
            }
        },
        5: async (d) => {
            await d.narr("Tamsin tips out her school bag, looking for a Dungbomb. Out fall five letters. All closed. All from home.")
            await d.say(T, "Ah. You saw. Brilliant. Very sneaky of you, having eyes.")
            await d.say(T, "Mum's writing. Dad's writing. Separately. Two owls. That tells you everything, doesn't it?")
            await d.say(T, "If I don't open them, nothing has happened yet. That's how it works. Right?", 'sad')
            const k = await d.choose(["It doesn't work like that. But you don't have to do it alone.", "Right. Nothing has happened yet."])
            if (k === 0) {
                await d.say(T, "...Not alone. Hm. Maybe. Not today. But maybe.")
                friend(T, 2)
            } else {
                await d.say(T, "See? You get it. Now help me find the Dungbomb.")
            }
        },
        6: async (d) => {
            await d.narr("Tamsin wasn't at dinner. Rowan says she wasn't at Charms either. And she took the letters with her.")
            await d.say('rowan', "She does this sometimes. Disappears. Last time we found her up with the owls. Or in that corridor on the seventh floor.")
            await d.narr("You think of the five unopened letters. Maybe she's finally ready. Maybe she just needs someone to find her.")
            startQuest('tamsin_letters')
        },
        7: async (d) => {
            await d.narr("Tamsin pulls you into an alcove and gives you a small box. It does not explode. You check twice.")
            await d.say(T, "It's not a trap. I know. I'm shocked too.", 'happy')
            await d.narr("Inside is a tiny charm: a golden letter with a broken seal. It's open.")
            await d.say(T, "You're my best friend, {name}. There. I said a true thing. Quick, say something stupid so I don't cry.")
            const k = await d.choose(["Why did the troll cross the corridor?", "Best friends. I'm keeping this forever."])
            await d.say(T, k === 0 ? "To get to the other SIDE-dish! You remembered! I'm crying anyway. Ugh." : "Good. Forever is the plan. And many, many pranks.", 'happy')
        },
    },
    quest: {
        id: 'tamsin_letters',
        name: 'The unopened letters',
        giver: T,
        blurb: "Tamsin has run off with the letters from home she will not open. Find her, and help her face them.",
        steps: [
            {
                text: 'Find Tamsin in the Owlery in the evening or at night',
                at: 'owlery',
                act: 'Look for Tamsin among the owls',
                parts: [2, 3],
                energy: 10,
                run: async (d) => {
                    await d.narr("Wind through the open windows. Feathers everywhere. Tamsin sits in the straw, the five letters in her lap.")
                    await d.say(T, "Oh. You found me. Bad hiding spot. Too many witnesses.", 'sad')
                    await d.narr("A few hundred owls blink at you both.")
                    await d.say(T, "I came here to send them back. Unopened. 'Return to sender.' Very grown up.")
                    await d.say(T, "Then I couldn't do that either. I'm stuck, {name}. In the middle. Like always.")
                    await d.say(T, "Come and find me tomorrow. I'll... think about it.")
                },
            },
            {
                text: 'Help Tamsin open the letters',
                talk: T,
                act: 'Open the letters together',
                run: async (d) => {
                    await d.say(T, "Okay. Okay okay okay. You read the first line. Then I'll do the rest. Maybe.")
                    const k = await d.choose([
                        needTrait('kindness', 2, "Hold her hand while she reads them herself."),
                        "Read the first line out loud.",
                        "Rip it open quickly, like a plaster.",
                    ])
                    if (k === 0) {
                        await d.narr("She holds your hand so tight it hurts. She reads. She reads all five.")
                    } else if (k === 1) {
                        await d.me("'Dear Tam. Whatever happens with us, you are the best thing we ever made together.'")
                    } else {
                        await d.narr("Rip. She jumps. Then laughs, a bit wet. Then she reads.")
                    }
                    await d.say(T, "They're splitting up. They are. But they both say it's not my fault. Twice each. Underlined.", 'sad')
                    await d.say(T, "And Dad says Admiral will fly to both houses. So I'll always know where to send things.")
                    await d.say(T, "I need some air. The lake. Will you come?")
                },
            },
            {
                text: 'Sit with Tamsin by the lake',
                at: 'lake',
                act: 'Sit by the lake with Tamsin',
                parts: [0, 1, 2],
                energy: 10,
                run: async (d) => {
                    await d.narr("The lake is grey and still. The giant squid waves one lazy arm. Tamsin throws it a crust.")
                    await d.say(T, "I made jokes so nobody would ask. And nobody did. Except you. Annoying.")
                    await d.say(T, "I'm going to write back. To both of them. A real letter. With maybe only one joke in it.")
                    await d.say(T, "Two homes. More Christmas presents, right? Silver lining.", 'happy')
                    await d.say(T, "Thank you, {name}. I mean it. No trick. Check my sleeves.", 'happy')
                    friend(T, 10)
                    trait('kindness', 5)
                    G.flags.tamsinLetters = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(T) < 6) {
                await d.say(T, "Hogsmeade? You and me? Is this a prank? It's a very good one if it is.", 'shock')
                await d.say(T, "Ask me again when I know you're serious. And when I've finished being suspicious.")
                return false
            }
            await d.say(T, "Are you asking me on a date, {name}? A real one? With no traps?", 'shock')
            await d.say(T, "Yes. But I'm bringing a Dungbomb, just in case it's boring.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr("Fizzwick's Sweets. Tamsin moves along the shelves like a general planning a war.")
                await d.say(T, "Rule one of dates: always buy the weirdest sweet. Rule two: make the other person eat it first.")
                await d.narr("She hands you a Pepper Imp. Smoke comes out of your ears. She laughs so hard she has to sit on a barrel.")
                const k = await d.choose(["Your turn. Eat this Acid Pop.", "I'm buying you a chocolate frog. A normal one."])
                if (k === 0) {
                    await d.say(T, "Fair! Ow! My tongue! This is the best date ever!", 'happy')
                } else {
                    await d.say(T, "A normal one? From you? That's... actually really sweet. Pun intended.", 'happy')
                }
                friend(T, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. Tamsin is quiet, which is so rare that you check she's still breathing.")
                await d.say(T, "Sorry. I'm thinking. It's a new hobby.")
                await d.say(T, "You're the only person I don't have to be funny for. Do you know how nice that is?")
                await d.narr("She leans her head on your shoulder. A while later, she finds your hand.")
                await d.choose(["Hold her hand.", "Tell her one very bad joke."])
                await d.say(T, "Perfect. Whatever you just did. Perfect.", 'happy')
                friend(T, 5)
            },
        ],
        partner: async (d) => {
            await d.say(T, "Okay. Big question. Bigger than 'who put frogs in the teapot'. Which was me.")
            await d.say(T, "Do you want to be... mine? Officially. I'll stop pranking you. Mostly. Partly.", 'shock')
            await d.choose(["Yes. Officially.", "Yes, but keep pranking me. I'd miss it."])
            await d.narr("Tamsin kisses your cheek, very quickly, and then pretends it was a sneeze.")
            await d.say(T, "Partners in crime. Literally. I'm so happy I could hex someone.", 'happy')
        },
    },
    duel: {
        ask: "A duel? With me? I should warn you, I fight dirty. Tickling charms. Lots of them.",
        win: "Beaten! By you! Fine. I'll get you back. You won't know when. Or how.",
        lose: "And THAT is why you never duel a joker. Good try, though. Your face was great.",
    },
}
export default c
