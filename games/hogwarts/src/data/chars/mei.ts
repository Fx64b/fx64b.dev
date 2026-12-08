/* Mei Zhao: Hufflepuff, fast, cheerful and very competitive. Her grandmother
   was a famous Seeker, and Mei carries her grandmother's old Snitch. */
import { friend, trait, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import { duel } from '../../duel/duel'
import type { CharContent } from './types'

const M = 'mei'

const c: CharContent = {
    id: M,
    intro: async (d) => {
        await d.narr("Something golden zips past your ear. A girl in a Hufflepuff scarf zips after it, and catches it in one hand.")
        await d.say(M, "Got it! Sorry. Did it hit you? It likes ears. I'm Mei. Mei Zhao. We're in the same year!", 'happy')
        await d.say(M, "I'm going to be a Seeker. The best one in the school. Maybe second year, if they let me. Definitely third.")
        await d.say(M, "Quick question, very important: race me to the end of the corridor?")
        const k = await d.choose([
            "You're on! Ready, steady... go!",
            "I'm {name}. What was that golden thing?",
            "No. Running in corridors is for children.",
        ])
        if (k === 0) {
            await d.narr("You run. She wins, by a lot. She's still delighted that you tried.")
            await d.say(M, "Ha! You're slow, but you're fun. Fun is better. Well, fast is better. But fun is close!", 'happy')
            friend(M, 5)
        } else if (k === 1) {
            await d.say(M, "Nice to meet you, {name}! That? Oh, just a very old Snitch. My nai nai's. Long story. Good story.")
            friend(M, 4)
        } else {
            await d.say(M, "We ARE children. Boring ones, apparently. Well. Bye!", 'cross')
            friend(M, -3)
        }
    },
    chat: {
        cold: [
            ["Oh. You. Bet you can't even catch a cold.", 'cross'],
            "I'm training. Don't distract me.",
            ["Move. You're in my flight path.", 'cross'],
            "Hmph. Hi.",
            "I don't have time for slow people.",
        ],
        new: [
            ["Morning, {name}! I've done three laps of the lake already. I'm going to do three more. Then breakfast!", 'happy'],
            "Madam Hawkes said I have the best eyes in the year. I said 'in the school'. She didn't answer. That's a yes.",
            "Rowan says Keepers are more important than Seekers. Rowan is wrong, but he's fun to argue with.",
            "I hate books. They just sit there. Nothing in a book ever flies away.",
            "Autumn wind! Perfect for flying. Terrible for hair. Worth it.",
            ["Bea made me a cake shaped like a Snitch. I ate the wings first. Is that cruel?", 'happy'],
        ],
        friend: [
            ["{name}! Guess what? Guess! No, guess! I beat my lap record. By two seconds!", 'happy'],
            "Oswin refuses to get on a broom. I respect it. I've given him a job: shouting 'go Mei' from the ground.",
            "Felix said Quidditch is 'just chasing balls around'. I challenged him to chase one. He didn't.",
            "Snow on the pitch means we can't train. I'm doing press-ups in the common room. Everyone hates me.",
            "My nai nai sent a letter. She wants to know my catch times. She keeps a chart. She's very proud. And strict.",
            "Professor McCrory came to watch training. She pretended she was just passing. For an hour.",
        ],
        close: [
            ["{name}! Best person! Do you want to race? You'll lose. I'll still love you.", 'happy'],
            "I don't need to be better than nai nai any more. Just better than yesterday's me.",
            "Losing a game is fine. Losing your friends is the real loss. I learned that one late.",
            "Spring final soon. If I catch it, the first person I'm looking for in the stands is you.",
            "Kofi drew me on a broom. He made me look so fast. I'm going to frame it above my bed.",
            "You know you're the only one who's ever beaten me at something? Don't get used to it.",
        ],
    },
    gift: {
        love: "Is this for me? This is AMAZING! You're amazing! I'm going to run a lap just to calm down!",
        like: "Oh, cool! Thanks, {name}!",
        meh: "Oh! Thanks. Nice.",
        hate: "A book? For me? Did you lose a bet?",
    },
    hang: [
        {
            title: 'A race round the pitch',
            at: ['pitch'],
            min: 2,
            scene: async (d) => {
                await d.say(M, "Race me! Round the pitch, on foot. Brooms would be unfair. To you.", 'happy')
                await d.narr("She's off before you answer. By the halfway post you're out of breath. She's waiting, jogging on the spot.")
                await d.say(M, "Come on! Last bit! Don't give up!")
                const k = await d.choose([
                    "Sprint to the end, as hard as you can.",
                    "Take a short cut across the grass.",
                    "Lie down on the grass and give up.",
                ])
                if (k === 0) {
                    await d.narr("You run until your legs scream. You still lose. Mei cheers anyway.")
                    await d.say(M, "That's the spirit! You never stopped. That's what Seekers do.", 'happy')
                    friend(M, 7)
                    trait('ambition', 1)
                } else if (k === 1) {
                    await d.say(M, "CHEAT! ...Clever, though. I didn't see that.", 'cross')
                    friend(M, 3)
                    trait('wit', 1)
                } else {
                    await d.say(M, "Boring! Get up! I'll do two laps for you then.")
                }
            },
        },
        {
            title: 'Gobstones in the courtyard',
            at: ['courtyard', 'common', 'hall'],
            min: 3,
            scene: async (d) => {
                await d.narr("Mei has a set of Gobstones. She's playing against Nell and losing. She doesn't like losing.")
                await d.say(M, "Nell's cheating. I don't know how. But nobody is this good at Gobstones.")
                await d.say('nell', "Talent, Zhao. Pure talent. Want a go, {name}? Two Sickles a game.", 'happy')
                const k = await d.choose([
                    needTrait('wit', 2, "Watch Nell's hands. Then whisper what you see to Mei."),
                    "I'll play Nell. For Mei's honour!",
                    "Gobstones is just marbles that spit at you. No thanks.",
                ])
                if (k === 0) {
                    await d.narr("Nell's sleeve. A spare stone. You whisper. Mei grins a very dangerous grin.")
                    await d.say(M, "Oh, Nell. Your sleeve is leaking. Rematch. No sleeves.", 'happy')
                    await d.say('nell', "...Fair. Clever friend you've got, Zhao.")
                    friend(M, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr("You lose. Spectacularly. The Gobstones spit at you, three times. Mei laughs until she cries.")
                    friend(M, 5)
                } else {
                    await d.say(M, "Marbles that spit! That's what makes it great!")
                    friend(M, 1)
                }
            },
        },
        {
            title: 'Seeker drills',
            at: ['pitch'],
            min: 4,
            scene: async (d) => {
                await d.narr("Mei hands you a bag of tennis balls. Muggle ones, from Kofi.")
                await d.say(M, "Throw them anywhere. High, low, behind me. I have to catch them all before they land.")
                await d.say(M, "Nai nai did this every day. She caught a Snitch in four minutes once. A world record.")
                const k = await d.choose([
                    "Throw them so hard and so far that she has to really try.",
                    "Throw them gently. You don't want her hurt.",
                    "Throw them all at once and run.",
                ])
                if (k === 0) {
                    await d.narr("You throw like you mean it. She dives, rolls, jumps. She catches every one but the last.")
                    await d.say(M, "YES! That was hard! Finally someone who doesn't go easy on me! Again!", 'happy')
                    friend(M, 7)
                    trait('ambition', 1)
                } else if (k === 2) {
                    await d.narr("Twenty balls in the air. Mei catches eleven. She is laughing too hard for the rest.")
                    friend(M, 5)
                } else {
                    await d.say(M, "{name}. I'm not made of glass. Throw harder!", 'cross')
                    friend(M, 2)
                }
            },
        },
        {
            title: 'A duel for fun',
            at: ['courtyard', 'defence'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.say(M, "I'm bored. Let's duel. Not a real one. Just to see who's faster.", 'happy')
                await d.say(M, "If I win, you carry my broom for a week. If you win... I'll think of something.")
                const k = await d.choose([
                    "Deal. Wands at the ready!",
                    "If I win, you read a whole book. A real one.",
                    "I'd rather not.",
                ])
                if (k === 2) {
                    await d.say(M, "Boo. Fine. I'll duel the fountain. The fountain never says no.")
                    friend(M, 1)
                    return
                }
                if (k === 1) {
                    await d.say(M, "A BOOK? That's... fine! I won't lose anyway.", 'shock')
                }
                const won = await duel(M, { friendly: true, title: 'A friendly duel with Mei' })
                if (won) {
                    await d.say(M, k === 1 ? "No! A book! Okay. A deal's a deal. Pick a short one. With pictures." : "You beat me! How? Again! No, wait, tomorrow. I need to practise.", 'shock')
                } else {
                    await d.say(M, "Ha! Faster! Here's my broom. Mind the bristles.", 'happy')
                }
                friend(M, 6)
                trait('courage', 1)
            },
        },
        {
            title: 'Stargazing on the stands',
            at: ['pitch', 'lake'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Evening on the empty stands. Mei is lying on her back, for once not moving.")
                await d.say(M, "I lost today. Against Ravenclaw. The Snitch was right there, and their Seeker was faster.")
                await d.say(M, "I keep thinking: nai nai would have caught it. She always caught it.", 'sad')
                const k = await d.choose([
                    "Your nai nai lost too, sometimes. Ask her about it.",
                    "You'll catch the next one. You always come back.",
                    "It's only a game.",
                ])
                if (k === 0) {
                    await d.say(M, "...She did, didn't she? She told me once she cried for a week after a final. I forgot.")
                    await d.say(M, "I'll write to her. Thanks, {name}. You always know where to look.", 'happy')
                    friend(M, 8)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(M, "Yeah. I do. I always do.", 'happy')
                    friend(M, 5)
                } else {
                    await d.say(M, "It's not only a game. Not to me.", 'cross')
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Mei sits on a bench, letting the old golden ball fly in little circles around her hand.")
            await d.say(M, "This is my nai nai's. Zhao Lin. Seeker for the Kendal Kestrels for twenty years.", 'happy')
            await d.say(M, "She caught this in the cup final in 1979. They let her keep it. It still remembers her hand.")
            await d.say(M, "When I hold it, it goes still. It knows I'm family.")
            const k = await d.choose(["That's amazing. Can I see it fly?", "You must miss her."])
            if (k === 0) {
                await d.narr("She lets it go. It zips round your head twice, then back into her palm.")
            } else {
                await d.say(M, "I do. She's the reason I fly.", 'happy')
            }
        },
        4: async (d) => {
            await d.narr("Mei is at the pitch, alone, at dawn. She's been there a long time. Her hands are red with cold.")
            await d.say(M, "Every Zhao who goes to Hogwarts makes the team. Every Zhao is a Seeker. Since nai nai.")
            await d.say(M, "Mum. My uncle. My cousin. If I'm not good enough, I'm the first one who isn't. So I practise.")
            await d.say(M, "Don't tell anyone I said that. I'm the cheerful one. That's my job.", 'sad')
            const k = await d.choose(["You can be cheerful and scared. Both.", "You're the best flier in our year. Easily."])
            if (k === 0) {
                await d.say(M, "Both. Huh. That's allowed?", 'happy')
                friend(M, 2)
            } else {
                await d.say(M, "I know! ...I know. Thanks.", 'happy')
            }
        },
        5: async (d) => {
            await d.narr("Mei runs to you, out of breath. Her pocket is open. The golden ball isn't in it.")
            await d.say(M, "It flew off. At the pitch. I was showing it to the first years and I opened my hand for just a second.", 'shock')
            await d.say(M, "It's never done that. Never. Maybe it doesn't know me any more. Maybe I'm not...", 'sad')
            const k = await d.choose(["It'll come back. Snitches always come back to their catcher.", "We'll find it. I promise."])
            await d.say(M, k === 0 ? "I'm not its catcher. Nai nai is. But... I hope so." : "You promise? Okay. Okay. I'm holding you to that.")
        },
        6: async (d) => {
            await d.say(M, "I can't sleep. I can't eat. I missed a catch in practice. Me! I never miss.", 'sad')
            await d.say(M, "I have to find it before nai nai's birthday. She asks about it in every letter.")
            await d.say(M, "Will you help me look? You notice things. I just run around very fast and notice nothing.")
            await d.choose(["Let's start at the pitch.", "Of course. We'll find it together."])
            await d.say(M, "Thank you. Seriously. I owe you a hundred races. I'll even let you win one. No I won't.", 'happy')
            startQuest('mei_snitch')
        },
        7: async (d) => {
            await d.narr("Mei grabs your hand and pulls you up to the top of the stands. The pitch is green and empty below you.")
            await d.say(M, "This is my favourite place in the world. Now it's yours too. I'm sharing it. That's huge for me.", 'happy')
            await d.say(M, "Nai nai said a Seeker is always alone, up high, looking. I thought that was sad.")
            await d.say(M, "But I'm not alone. I've got you. Best friend. Official. I'm writing it on my broom.")
            const k = await d.choose(["Best friends. Even if I'm slow.", "I'll race you down the stairs!"])
            await d.say(M, k === 0 ? "You're slow, but you're MINE. Ha!" : "Now you're talking! Go! No, wait for me to say go! GO!", 'happy')
        },
    },
    quest: {
        id: 'mei_snitch',
        name: "Grandmother's Snitch",
        giver: M,
        blurb: "Mei's grandmother's old Snitch flew away at the pitch. Help her find it.",
        steps: [
            {
                text: 'Search the Quidditch pitch for the Snitch',
                at: 'pitch',
                act: 'Search the pitch',
                parts: [0, 1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr("You search the stands, the hoops and the changing rooms. Mei searches the sky. Nothing golden anywhere.")
                    await d.narr("Under the Hufflepuff stand you find a tiny scratch in the wood, and a smear of mud with a boot print. A big boot.")
                    await d.say('hawkes', "Looking for something gold? Mr Grubb was here this morning, muttering about 'dangerous flying objects'.")
                    await d.say('hawkes', "He had something in a net. He confiscates everything. He keeps it in a cupboard on the seventh floor.")
                    await d.say(M, "Mr Grubb took nai nai's Snitch? To a CUPBOARD? I'm going to scream.", 'cross')
                    await d.say(M, "It'll be locked, though. Can you do the Unlocking charm? I'm useless at Charms.")
                },
            },
            {
                text: 'Open the cupboard in the seventh-floor corridor',
                at: 'corridor',
                act: 'Open the locked cupboard',
                parts: [0, 1, 2, 3],
                energy: 10,
                need: () => G.spells.includes('alohomora') || 'Alohomora',
                run: async (d) => {
                    await d.narr("A narrow cupboard with a heavy lock. The label says 'CONFISCATED. DO NOT TOUCH. THIS MEANS YOU.'")
                    await d.narr("From inside you hear a tiny, angry buzzing.")
                    const k = await d.choose([
                        needTrait('courage', 2, "Cast Alohomora right now, before anyone comes."),
                        "Check the corridor is empty first, then cast.",
                    ])
                    if (k === 0) {
                        await d.narr("Click. The door swings open. Somewhere far away, a cat meows. You don't wait to find out.")
                    } else {
                        await d.narr("Nobody. Not even Mrs Pinch. 'Alohomora.' Click.")
                    }
                    await d.narr("Inside: fanged frisbees, Dungbombs, a lot of Tamsin's things, and a little net. In the net, a golden ball beats its wings.")
                    await d.narr("You take it, very gently. It goes still in your hand, as if it is waiting for someone else.")
                },
            },
            {
                text: "Give Mei her grandmother's Snitch",
                talk: M,
                act: 'Give Mei the Snitch',
                run: async (d) => {
                    await d.say(M, "Is that... {name}! You got it! You actually got it!", 'shock')
                    await d.narr("You open your hand. The Snitch flies straight to Mei, circles her once, and settles in her palm. Still.")
                    await d.say(M, "It knows me. It still knows me. I thought it had chosen to leave.", 'happy')
                    await d.say(M, "Maybe it just wanted to fly. Like me. Doesn't mean it doesn't come home.")
                    await d.say(M, "I'm writing to nai nai tonight. And I'm telling her about you. All of it. Even the cupboard.", 'happy')
                    friend(M, 10)
                    trait('wit', 4)
                    G.flags.meiSnitch = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(M) < 6) {
                await d.say(M, "Hogsmeade? A date? Oh! Um. Wow. That's... I'm not ready for that one yet.", 'shock')
                await d.say(M, "Ask me again later? I'm fast at everything except this.")
                return false
            }
            await d.say(M, "Are you asking me out? You are! Yes! I win! Wait, what did I win? You! I win you!", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr("Hogsmeade high street. Mei walks very fast, then remembers it's a date, and walks very slowly. Then fast again.")
                await d.say(M, "I don't know how to do dates. I know how to do races. Can a date be a race?")
                const k = await d.choose(["Race you to the sweet shop!", "Let's walk slowly. Just this once."])
                if (k === 0) {
                    await d.narr("She wins. You both fall through the door of Fizzwick's laughing. The owner is not amused.")
                    await d.say(M, "Best date ever! Is that allowed to say? I'm saying it.", 'happy')
                } else {
                    await d.narr("You walk slowly. She looks at the shops, the snow, at you. 'Slow is nice,' she says, surprised.")
                }
                friend(M, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. Mei lets her grandmother's Snitch fly in slow circles above the water.")
                await d.say(M, "Nai nai said that when she met Grandpa, the Snitch flew to him first. She said it was a sign.")
                await d.narr("The golden ball circles you once, twice. Then it lands on your shoulder and goes still.")
                await d.say(M, "Oh. Oh! Well. I mean. It's just a ball. A very clever ball.", 'shock')
                await d.choose(["Take her hand.", "Hold out the Snitch to her, and her hand with it."])
                await d.narr("Her hand is cold from the wind, and she doesn't let go all the way back to the castle.")
                friend(M, 5)
            },
        ],
        partner: async (d) => {
            await d.say(M, "Okay. I'm going to say this fast, like a Snitch, so I can't chicken out.")
            await d.say(M, "Willyoubemypartner? There. Said it. Fastest question in history.", 'shock')
            await d.choose(["Yes! Fastest answer in history.", "Say it slower. ...Yes."])
            await d.narr("Mei whoops, kisses your cheek so quickly you nearly miss it, and runs a lap of the courtyard.")
            await d.say(M, "Sorry. Had to run. Too happy. Partners! We're the best team in the school!", 'happy')
        },
    },
    duel: {
        ask: "A duel? Yes! Finally! First to three hits wins. No crying.",
        win: "You WON? Okay. Okay! Rematch. Right now. No? Tomorrow. Definitely tomorrow.",
        lose: "Too fast for you! Don't be sad, nobody's faster than me. Nearly nobody.",
    },
}
export default c
