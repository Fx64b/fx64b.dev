/* Rowan Ashby: Gryffindor, loud and brave. The sixth Ashby at Hogwarts, and
   the only one who has not made the house team yet. */
import { friend, trait, points, item, has, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import { duel } from '../../duel/duel'
import type { CharContent } from './types'

const R = 'rowan'

const c: CharContent = {
    id: R,
    intro: async (d) => {
        await d.narr("A boy with wild red-brown hair vaults over a bench and lands, badly, right in front of you.")
        await d.say(R, "Oi! You're new too, aren't you? Same year as me. Rowan Ashby. Future Keeper. Remember the name.", 'happy')
        await d.say(R, "Five older brothers and sisters, and every one of them played for the house team. So, you know. No pressure. Ha.")
        await d.say(R, "Do you fly? Tell me you fly. Please tell me you're not one of those 'brooms are just for sweeping' people.")
        const k = await d.choose([
            "I've never flown, but I'd love to see you block a few shots.",
            "I'm {name}. Youngest Keeper in a century? Bold. I like it.",
            "Brooms are for sweeping. And you're very loud.",
        ])
        if (k === 0) {
            await d.say(R, "Ha! An honest one. Come down to the pitch some evening and I'll show you how it's done.", 'happy')
            friend(R, 4)
        } else if (k === 1) {
            await d.say(R, "{name}! Bold is my middle name. Well, it's Bartholomew. But it should be Bold.", 'happy')
            friend(R, 5)
        } else {
            await d.say(R, "...Right. Loud and proud, mate. Enjoy your sweeping.", 'cross')
            friend(R, -3)
        }
    },
    chat: {
        cold: [
            ["Oh. It's you. Sweeping anything good lately?", 'cross'],
            "I'm busy. Keeper stuff. You wouldn't get it.",
            ["Don't you have a book to bore somebody with?", 'cross'],
            "Mind out, I'm practising my diving catch. On the stairs. It's fine.",
            "Hm. Hello, I suppose.",
        ],
        new: [
            ["Morning, {name}! Did you see the sky? Perfect flying weather. Shame about Potions.", 'happy'],
            "Professor McCrory gave me a look today. The Ashby look. She taught all five of my siblings.",
            "Mei says she'll beat me in the air any day. She's a Seeker. Seekers don't count.",
            "I tried to read the Charms chapter. I read the first line four times. Then I had a nap.",
            ["Kofi can lift a cauldron with one hand. One hand! I've asked him to try out as a Beater.", 'happy'],
            "Pudding tonight is treacle tart. I have it on good authority. Tamsin's authority, so maybe not.",
        ],
        friend: [
            ["{name}! Just the person. Did you know I blocked forty shots yesterday? Well. Thirty. Ish.", 'happy'],
            "My brother Fergus sent a letter. Three pages about his team. Zero questions about me.",
            "Madam Hawkes said my left side is weak. My left side is EXCELLENT. ...I'll practise it.",
            "Snow on the pitch! Do you know how hard it is to see a red Quaffle in snow? Very. It's very hard.",
            "Oswin fainted in Flying again. I caught him. Keeper reflexes, see?",
            "Professor Vex took ten points off me for 'breathing loudly'. Is that even a rule?",
        ],
        close: [
            ["There's my favourite person in this castle. Don't tell Mum, she thinks it's her.", 'happy'],
            "When I'm in the hoops and I hear you cheering, I swear I grow an extra arm.",
            "I don't think about being the sixth Ashby so much any more. I think about being Rowan.",
            "Spring already! New season, new broom polish, same brilliant Keeper.",
            ["Tamsin dared me to eat a whole box of Every Flavour Beans. Earwax, {name}. Three times.", 'sad'],
            "If I ever get a team photo, you're in it. I don't care if you can't fly.",
        ],
    },
    gift: {
        love: "No way. NO WAY. This is brilliant, {name}! I'm keeping this forever. Or until I eat it.",
        like: "Oh, nice one! Cheers, {name}.",
        meh: "Er. Thanks? I'll find a use for it. Probably.",
        hate: "Is this... a book? You've given me homework. As a present.",
    },
    hang: [
        {
            title: 'Shots at the hoops',
            at: ['pitch'],
            min: 2,
            scene: async (d) => {
                await d.narr("Rowan hovers in front of the middle hoop and throws you the old training Quaffle.")
                await d.say(R, "Right! Throw it at me. As hard as you can. Don't be nice about it.", 'happy')
                await d.narr("You throw. It wobbles, slowly, a good metre wide of the hoop.")
                await d.say(R, "...I'm going to count that as a save, for my confidence.")
                await d.say(R, "Again! Aim for the left. Everyone says my left is weak.")
                const k = await d.choose([
                    "Fine. Left side, full power. Don't cry.",
                    "Maybe aim for the right, so you feel good?",
                    "I'd rather sit in the stands and eat sweets.",
                ])
                if (k === 0) {
                    await d.narr("You throw hard, to the left. Rowan dives, and catches it with his fingertips.")
                    await d.say(R, "YES! Did you see that? Weak left side, my foot!", 'happy')
                    friend(R, 7)
                    trait('courage', 1)
                } else if (k === 1) {
                    await d.say(R, "Kind. But no. Keepers don't get better by feeling good.")
                    friend(R, 3)
                } else {
                    await d.say(R, "Suit yourself. Save me a Chocolate Frog.", 'sad')
                }
            },
        },
        {
            title: 'A dare in the courtyard',
            at: ['courtyard', 'hall'],
            min: 3,
            scene: async (d) => {
                await d.say(R, "{name}! Settle something. Tamsin says nobody can do a handstand on the fountain edge.")
                await d.say(R, "I say Ashbys can do anything. Watch this.")
                await d.narr("He wobbles up onto the edge of the fountain. A small crowd gathers. Somebody starts a slow clap.")
                await d.say(R, "Hold my wand. And my dignity.")
                const k = await d.choose([
                    needTrait('courage', 2, "Wait. I'll do it with you."),
                    "Rowan, get down before Professor McCrory sees.",
                    "Go on! I'll catch you. Probably.",
                ])
                if (k === 0) {
                    await d.narr("Two handstands. Two splashes. One very loud laugh, and an even louder cheer.")
                    await d.say(R, "We're soaked! Best dare ever! You're mad, {name}, and I mean it nicely.", 'happy')
                    friend(R, 8)
                    trait('courage', 2)
                } else if (k === 1) {
                    await d.say(R, "Spoilsport. ...You're right though. She's got eyes in the back of her hat.")
                    friend(R, 2)
                } else {
                    await d.narr("He goes up. He comes down. Into the fountain. You do not catch him.")
                    await d.say(R, "PROBABLY, you said. I'll remember that.", 'cross')
                    friend(R, 3)
                }
            },
        },
        {
            title: 'Treacle tart negotiations',
            at: ['hall'],
            min: 4,
            scene: async (d) => {
                await d.narr("Dinner in the Great Hall. Rowan has three slices of treacle tart and is eyeing a fourth.")
                await d.say(R, "Fuel. Keepers need fuel. It's science.")
                await d.say(R, "Fergus says he ate five slices before his first match and let in nothing. I don't believe him.")
                await d.say(R, "Do you ever feel like your whole family wrote the story before you got there?", 'sad')
                const k = await d.choose([
                    "You get to write your own bit. With or without five slices.",
                    "Eat the fourth slice. Problem solved.",
                    "Not really. My family is pretty normal.",
                ])
                if (k === 0) {
                    await d.say(R, "...My own bit. Yeah. I like that. I might put a dragon in it.", 'happy')
                    friend(R, 7)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(R, "Now you're talking! ...Ugh. I regret nothing. I regret a bit.", 'happy')
                    friend(R, 3)
                } else {
                    await d.say(R, "Lucky. Pass the custard.")
                    friend(R, 1)
                }
            },
        },
        {
            title: 'A friendly duel',
            at: ['courtyard', 'defence', 'common'],
            min: 4,
            year: 2,
            scene: async (d) => {
                await d.say(R, "I've been reading. Don't look at me like that. Only the duelling book. Only the pictures.")
                await d.say(R, "Want a friendly duel? No hexes that make hair grow. I've learned that lesson.", 'happy')
                const k = await d.choose([
                    "You're on. Wands up!",
                    "Only if you promise not to shout your spells.",
                    "Not today, I'm tired.",
                ])
                if (k === 2) {
                    await d.say(R, "Fair. Even heroes need naps. I need a lot of them.")
                    friend(R, 1)
                    return
                }
                if (k === 1) {
                    await d.say(R, "I can't promise that. Shouting is half the spell.")
                }
                const won = await duel(R, { friendly: true, title: 'A friendly duel with Rowan' })
                if (won) {
                    await d.say(R, "Flat on my back! Brilliant! Show me that last move again?", 'happy')
                } else {
                    await d.say(R, "HA! The Ashby charm. Good fight, though. Really good.", 'happy')
                }
                friend(R, k === 0 ? 6 : 4)
                trait('courage', 1)
            },
        },
        {
            title: 'Fixing a broom by the lake',
            at: ['lake', 'pitch'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr("Rowan sits on a rock with an old school broom across his knees. Three twigs are badly bent.")
                await d.say(R, "Fergus's old broom. He left it to me. It flies like a drunk hippogriff.")
                await d.say(R, "I could ask for a new one for Christmas. But it feels wrong. Like giving up on it.")
                await d.say(R, "Help me straighten the tail? You hold, I bend. If I swear, don't tell anyone.")
                const k = await d.choose([
                    "Hold on. We'll fix it, twig by twig. It's yours now, not his.",
                    "Just buy a new broom. Old things are old.",
                    "I'll hold. But I can't promise I won't laugh.",
                ])
                if (k === 0) {
                    await d.narr("It takes an hour. When he rides it over the water, it only wobbles a little.")
                    await d.say(R, "Mine now. Yeah. Thanks, {name}. Really.", 'happy')
                    friend(R, 8)
                    trait('kindness', 2)
                } else if (k === 2) {
                    await d.say(R, "You laughed eleven times. I counted. ...Thanks, though.", 'happy')
                    friend(R, 4)
                } else {
                    await d.say(R, "It's not about old or new. Forget it.", 'sad')
                    friend(R, -2)
                }
            },
        },
        {
            title: 'Night talk in the common room',
            at: ['common'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Late. The fire is low. Rowan lies on the rug, staring at the ceiling.")
                await d.say(R, "Can I tell you a secret? Sometimes I don't even like Quidditch that much.")
                await d.say(R, "I like flying. I like the wind. But the team... I think I wanted it because they all had it.")
                await d.say(R, "Is that awful? An Ashby who doesn't want to be on the team?", 'sad')
                const k = await d.choose([
                    "It's not awful. You can love flying for your own reasons.",
                    "You're just tired. You'll want it again tomorrow.",
                    "Then quit. Easy.",
                ])
                if (k === 0) {
                    await d.say(R, "My own reasons. Wind and treacle tart and a friend in the stands. That's a good list.", 'happy')
                    friend(R, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(R, "Maybe. Probably. You're likely right.")
                    friend(R, 3)
                } else {
                    await d.say(R, "It's not easy, {name}. Nothing about this is easy.", 'cross')
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Rowan runs up, waving a letter. There's a Gryffindor crest on the paper, and a lot of exclamation marks.")
            await d.say(R, "From my sister Maeve. She was Captain, you know. Seventh year she won the Cup.", 'happy')
            await d.say(R, "She wrote: 'Can't wait to see you in red and gold, little brother!' Underlined. Twice.")
            await d.say(R, "Everybody in my family can't wait. Which is great! It's great. Totally fine.")
            await d.narr("He folds the letter very small, and then smaller.")
            const k = await d.choose(["It sounds like a lot of people watching you.", "Your sister sounds nice!"])
            if (k === 0) {
                await d.say(R, "...Yeah. A bit. Don't tell anyone I said that.")
            } else {
                await d.say(R, "She is. She's the best. That's sort of the problem.", 'sad')
            }
        },
        4: async (d) => {
            await d.narr("You find Rowan behind the stands, alone, with a bloody nose and a big grin.")
            await d.say(R, "Bludger. Don't worry. I saw it coming. Then I saw it going. Into my face.", 'happy')
            await d.say(R, "I'm practising every night, {name}. Every single one. Did you know my brothers didn't have to?")
            await d.say(R, "They just... got on a broom and were good. I have to fight for every save.")
            await d.say(R, "There. Now you know the big Ashby secret. The sixth one is the slow one.", 'sad')
            const k = await d.choose([
                "Fighting for it means you'll be good AND tough.",
                "Maybe you need a rest, not more practice.",
            ])
            if (k === 0) {
                await d.say(R, "Good and tough. I'm writing that on my mirror.", 'happy')
                friend(R, 2)
            } else {
                await d.say(R, "Rest. Huh. I'll think about it. Tomorrow. After practice.")
            }
        },
        5: async (d) => {
            await d.narr("The Gryffindor common room. Rowan holds up a poster: Keeper trials, Saturday, pitch, all years welcome.")
            await d.say(R, "There it is. The poster. I've walked past it fourteen times today.")
            await d.say(R, "If I don't try, nobody can say I failed. If I try and I fail, I'm the first Ashby ever to not make it.")
            await d.say(R, "Mum would still love me. Obviously. But at Christmas, at the table, with all of them...", 'sad')
            await d.say(R, "You'd be there, wouldn't you? If I tried. You'd come.")
            const k = await d.choose(["Front row. With a banner.", "Of course. Even if it rains."])
            await d.say(R, k === 0 ? "A banner! With my name spelled right, please." : "It will rain. It always rains on important days.", 'happy')
        },
        6: async (d) => {
            await d.say(R, "{name}. I put my name on the list. In ink. It can't come off. I tried. Ha.", 'shock')
            await d.say(R, "The trials are soon. I need to be ready, properly ready. Not Ashby ready. Rowan ready.")
            await d.say(R, "Will you help me? Evening practice, a bit of broom care, and... just being there.")
            const k = await d.choose(["Of course I'll help.", "Only if I get to throw things at your head."])
            if (k === 1) {
                await d.say(R, "That's literally the plan. Perfect.", 'happy')
            } else {
                await d.say(R, "I knew you would. Right. Rowan's trials start now!", 'happy')
            }
            startQuest('rowan_trials')
        },
        7: async (d) => {
            await d.narr("Rowan catches you at the top of the Grand Staircase and nearly knocks you down the steps with a hug.")
            await d.say(R, "I wrote home today. The whole letter was about you. Not Quidditch. You.", 'happy')
            await d.say(R, "Maeve wrote back: 'Who's this {name}? Keep them.' So I'm keeping you. Sorry. No refunds.")
            await d.say(R, "Five brothers and sisters, and I still found a best friend on my own. That one's all mine.")
            const k = await d.choose(["Best friends. No refunds.", "You're stuck with me too, Ashby."])
            await d.say(R, k === 0 ? "Shake on it! Spit optional. ...No? No spit. Fine." : "Best news I've had all year. Even better than treacle tart.", 'happy')
        },
    },
    quest: {
        id: 'rowan_trials',
        name: "Rowan's trials",
        giver: R,
        blurb: 'Rowan is trying out for Keeper. Help him get ready, and be there when it counts.',
        steps: [
            {
                text: 'Practise with Rowan at the pitch in the evening',
                at: 'pitch',
                act: 'Practise with Rowan',
                parts: [2],
                energy: 15,
                run: async (d) => {
                    await d.narr("The sky goes orange, then pink. Rowan hovers at the hoops while you throw, again and again.")
                    await d.say(R, "Left! Right! Middle! Faster! Throw like you hate me!")
                    await d.narr("By the end your arm aches. He has saved most of them, and his left side looks much better.")
                    await d.say(R, "Not bad. But my broom is pulling to the right. It needs proper polish, and I'm broke.", 'sad')
                    await d.say(R, "Could you get some? A Fleetwood kit. By owl order, or wherever.")
                },
            },
            {
                text: 'Bring Rowan a broom polish kit',
                talk: R,
                act: 'Give Rowan the broom polish',
                need: () => has('polish') || 'Broom polish kit',
                run: async (d) => {
                    item('polish', -1)
                    await d.say(R, "Is that... Fleetwood? The real one, with the little brush? {name}!", 'happy')
                    await d.narr("He polishes his broom until it shines like a mirror. You can see your faces in the handle.")
                    await d.say(R, "It's flying straight now. Straight as an arrow. Straight as Professor Vex's hair.")
                    await d.say(R, "Next is the trials. Meet me in the Great Hall before? I'll need someone to stop me being sick.")
                },
            },
            {
                text: 'Cheer Rowan on in the Great Hall before the trials',
                at: 'hall',
                act: 'Cheer Rowan on',
                parts: [0, 1, 2],
                run: async (d) => {
                    await d.narr("Rowan sits with a plate of toast he has not touched. His knee bounces under the table.")
                    await d.say(R, "What if I freeze? What if I let in every single one? What if they write to Mum?", 'sad')
                    const k = await d.choose([
                        needTrait('courage', 2, "Stand up. Say it with me: I am Rowan, and I'm ready."),
                        "You've practised harder than anyone. You're ready.",
                        "Eat your toast. Then go and be brilliant.",
                    ])
                    if (k === 0) {
                        await d.narr("You both stand on the bench. Half the Gryffindor table joins in. Professor McCrory pretends not to see.")
                    } else if (k === 1) {
                        await d.say(R, "Harder than anyone. Yeah. I did, didn't I?")
                    } else {
                        await d.narr("He eats the toast. Then two more. Colour comes back to his face.")
                    }
                    await d.say(R, "Right. Weekend morning. The pitch. You'll be there?", 'happy')
                },
            },
            {
                text: 'Watch the trials at the pitch on a weekend morning',
                at: 'pitch',
                act: "Watch Rowan's trials",
                parts: [0],
                energy: 10,
                need: () => G.day >= 5 || 'On a weekend morning',
                run: async (d) => {
                    await d.narr("Cold wind, grey sky. Six students try for Keeper. Rowan goes last.")
                    await d.narr("The Chasers fly at him, one after another. He saves the first. And the second. And the left one.")
                    await d.narr("He lets in one. Then saves seven more in a row. The Captain blows the whistle.")
                    await d.say(R, "{name}! {name}! I'm on the team! ROWAN Ashby is on the team!", 'happy')
                    await d.say(R, "Not because of my brothers. Because of the practice. And the polish. And you.")
                    await d.say(R, "I'm writing to Maeve tonight. First line: 'My best friend helped.'", 'happy')
                    friend(R, 10)
                    trait('courage', 4)
                    points(10, "Rowan's trials")
                    G.flags.rowanKeeper = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(R) < 6) {
                await d.say(R, "Hogsmeade? With me? I... that's really nice. But can we be mates a bit longer first?", 'shock')
                await d.say(R, "I'm rubbish at this. Ask me again later, yeah? I mean it.")
                return false
            }
            await d.say(R, "You're asking ME? To Hogsmeade? Like... a date?", 'shock')
            await d.narr("His ears go as red as his scarf.")
            await d.say(R, "Yes. Yes! Obviously yes. I'll wash my hair. Twice.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr("The Hopping Hearth is warm and loud. Rowan carries two butterbeers and spills only a bit of one.")
                await d.say(R, "Mine has more foam. Want to swap? You should have the good one. That's how dates work, I think.")
                await d.say(R, "I've never been on a date. Fergus gave me advice. It was all about Quidditch.")
                const k = await d.choose(["Then tell me about Quidditch. I don't mind.", "Tell me something that isn't Quidditch."])
                if (k === 0) {
                    await d.say(R, "Really? Right, so, the Wronski Feint... no. No! Not on a date. You're too nice.", 'happy')
                } else {
                    await d.say(R, "Something else... I can whistle like a blackbird. Listen.", 'happy')
                    await d.narr("He can. The whole inn turns to look. He goes red again, but he doesn't stop.")
                }
                friend(R, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. Rowan skims stones. Most of them sink at once.")
                await d.say(R, "I'm better at stopping things than throwing them. That's a Keeper for you.")
                await d.say(R, "{name}... can I hold your hand? You can say no. I'll just skim another stone and pretend I didn't ask.")
                await d.choose(["Take his hand.", "Skim a stone first. Then take his hand."])
                await d.narr("His hand is warm, and a bit sweaty, and he holds on like it's the last Quaffle of the match.")
                await d.say(R, "Best save of my life.", 'happy')
                friend(R, 5)
            },
        ],
        partner: async (d) => {
            await d.say(R, "So, I was thinking. You, me. Officially. Like, a pair. Partners. If you want.", 'shock')
            await d.say(R, "I'll still be loud. I'll still eat too much tart. But I'll be YOUR loud tart-eating person.")
            await d.choose(["Yes, Rowan. Officially.", "Only if I get a team scarf."])
            await d.narr("He whoops so loud that a portrait shouts at him to be quiet. He kisses your cheek, quick as a Snitch.")
            await d.say(R, "Partners! Wait until Maeve hears. Actually, I'm telling everyone. Now.", 'happy')
        },
    },
    duel: {
        ask: "A duel? Brilliant! Just don't aim at the face. I need it for my good looks.",
        win: "Beaten fair and square! Again! No, wait, I mean good fight. Again!",
        lose: "Ha! The Ashby reflexes strike again. Want a rematch? Course you do.",
    },
}
export default c
