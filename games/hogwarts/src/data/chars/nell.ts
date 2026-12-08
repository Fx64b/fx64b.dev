/* Nell Pike, Slytherin (they/them). A trader: sweets and 'rare goods', for
   a price. Sly and funny, loyal underneath. The money goes home to a big
   family. Someone stole their stock. */
import { friend, trait, gold, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const ID = 'nell'

const c: CharContent = {
    id: ID,

    intro: async (d) => {
        await d.narr('Someone in Slytherin green leans out from behind a pillar and opens their robe like a shop window. It is lined with sweets.')
        await d.say(ID, "Psst. New face. Same year as me, aren't you? Nell Pike. I can get you anything. Within reason. Mostly outside reason.")
        await d.say(ID, 'Chocolate frogs, fizzing toffee, a quill that spells for you. Badly. Half price for new customers.')
        await d.say(ID, "That's a lie, it's full price. But I said half, and you felt nice for a second. That's free.")
        const k = await d.choose([
            "Ha! Fine, I'll buy a frog. Full price, for the honesty.",
            "I'm {name}. I'm not buying anything. But I like your style.",
            'Is any of that stuff even legal?',
        ])
        if (k === 0) {
            await d.say(ID, 'A customer with a sense of humour! My favourite kind. Here. The card inside is a rare one. Probably.', 'happy')
            friend(ID, 5)
        } else if (k === 1) {
            await d.say(ID, "Style's free. Everything else costs. Nice to meet you, {name}.", 'happy')
            friend(ID, 4)
        } else {
            await d.say(ID, "Legal is a strong word. Anyway, you've got a face like a prefect. Off you go.", 'cross')
            friend(ID, -3)
        }
    },

    chat: {
        cold: [
            ["Shop's closed. For you, specially.", 'cross'],
            'Oh, look, the customer who never buys anything. Moving on.',
            ["Prices just went up. Just now. When you walked over.", 'cross'],
            "I don't do business with people who look at me like that.",
            "Tamsin's got gossip, Rowan's got muscles, and you've got... nothing I need today.",
        ],
        new: [
            'Psst. Got a new line. Peppermint toads that croak in Latin. Educational. Two Galleons.',
            ["Yusuf made me a coin that always lands on heads. I bet Rowan on it. Rowan's out three Sickles.", 'happy'],
            "Mr Grubb took my cauldron cakes. All twelve. I bet he ate them. He's looking rounder.",
            'Bea bakes better cakes than me. I offered her a deal. She gave them to me for free. I nearly fainted.',
            'Winter means sweets sell better. People are sad and cold. Not that I like people sad. I like them hungry.',
            "Imogen bought 'lucky' polish from me. I think she knew. She bought it anyway. Respect.",
        ],
        friend: [
            ['{name}! Friends get the friend price. Which is the normal price, but I smile while I say it.', 'happy'],
            "Cassius tried to pay me in compliments. I don't accept compliments. I accept Galleons, frogs and favours.",
            'My little brother Tom lost a tooth. He sent it to me. By owl. In a letter. Thanks, Tom.',
            ['Do you know what a sickle looks like at the bottom of a long week? Huge. Like the moon.', 'calm'],
            "Spring sale! Everything must go. Mostly because the chocolate is starting to melt.",
            'Mei bet me she could beat me to the Owlery on a broom. I bet she could. She did. I lost a toffee.',
        ],
        close: [
            ['{name}, my favourite person. Not customer. Person. Big difference. Huge.', 'happy'],
            'Mum wrote. The roof is fixed. She says thank you. To me. And to "that friend of yours". That is you.',
            "I'd never sell you anything. ...Fine, I'd sell you some things. At cost. Almost at cost.",
            ["Seven brothers and sisters at home, and one at school. You. Honorary Pike. No refunds.", 'happy'],
            'Summer means the market stall with Dad. I sell. He talks. Between us we sell to everyone.',
        ],
    },

    gift: {
        love: "For me? A gift? Nobody gives me things, I sell them things. {name}, you're a menace. Thank you.",
        like: "Ooh, nice. I'll keep it. Probably. Unless someone makes a really good offer.",
        meh: 'Hm. Thanks! I know someone who might want this. For a price.',
        hate: "A book? For me? I'll... use it to hold a door open. With love.",
    },

    hang: [
        {
            title: 'Running the courtyard shop',
            at: ['courtyard', 'hall'],
            min: 2,
            scene: async (d) => {
                await d.narr('Nell has set up shop on a stone bench. Sweets, cards, a quill, and a sign: "NO REFUNDS. NO PREFECTS."')
                await d.say(ID, 'Help me out. You hold the frogs. When I say "rare card", you look impressed.')
                await d.narr('A nervous first-year comes up with two Sickles and a very hopeful face.')
                await d.say(ID, 'Now. Watch the master at work.')
                const k = await d.choose([
                    'Look very impressed, and slip the kid an extra frog.',
                    "Tell the kid the 'rare card' isn't rare.",
                    'Do the sales talk yourself, even better.',
                ])
                if (k === 0) {
                    await d.narr('The first-year leaves delighted. Nell looks at the empty space where the extra frog was.')
                    await d.say(ID, "You gave away stock. You... that was very kind. I'm taking it out of your pocket. ...No, I'm not.", 'happy')
                    friend(ID, 6)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, 'Traitor! ...It was not rare. Fine. Honest shop today. Bad for business. Good for my soul.', 'cross')
                    friend(ID, 2)
                } else {
                    await d.narr('You sell the kid a frog, a toffee and the idea of being a frog-card champion.')
                    await d.say(ID, 'Oh, you are GOOD. You are dangerous. Partner?', 'happy')
                    friend(ID, 7)
                    trait('ambition', 1)
                }
            },
        },
        {
            title: 'Exploding Snap for high stakes',
            at: ['corridor', 'common', 'courtyard'],
            min: 3,
            scene: async (d) => {
                await d.say(ID, 'Exploding Snap. Stakes: one chocolate frog per round. Loser buys. Winner gloats.')
                await d.narr('Nell shuffles. The cards spark. Nell is very, very fast, and seems to know where every card is.')
                await d.say(ID, "Snap! Ha! Oh, unlucky. That's three frogs you owe me.")
                const k = await d.choose([
                    needTrait('wit', 2, "Point out that the deck has two Queens of Dragons. Grin."),
                    'Laugh and pay up.',
                    'Accuse them of cheating, loudly.',
                ])
                if (k === 0) {
                    await d.narr('Nell looks at the deck. Then at you. Then bursts out laughing.')
                    await d.say(ID, "Caught! Nobody's caught me since my sister Jo. You get all three frogs back, and my respect.", 'happy')
                    friend(ID, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(ID, "A good loser! Rare. Here, have one back. Don't tell anyone I went soft.", 'happy')
                    friend(ID, 5)
                } else {
                    await d.say(ID, "Cheating's a strong word. 'Advanced shuffling'. Anyway. Game over.", 'cross')
                    friend(ID, 0)
                }
            },
        },
        {
            title: 'Accounts in the Owlery',
            at: ['owlery'],
            min: 4,
            scene: async (d) => {
                await d.narr('Nell sits in the straw with a little notebook and a pile of coins. They count it twice. Then three times.')
                await d.say(ID, "Oh. You. Don't look at the notebook. It's a very boring notebook. All numbers. Nothing personal.")
                await d.narr("You can see the columns anyway. 'Stock.' 'Food.' And a big one at the end: 'HOME.'")
                await d.say(ID, 'Half of this goes home. With the old brown owl, Biscuit. She is very slow and very honest.')
                const k = await d.choose([
                    "Help them count it, and say nothing about it.",
                    'Ask about home.',
                    'Ask why they need so much money.',
                ])
                if (k === 0) {
                    await d.narr('You count together, quietly. It comes to exactly the same, three more times. Nell tucks it into a sock.')
                    await d.say(ID, "Thanks. You're a good counter. And a good not-asker. That's rarer.", 'happy')
                    friend(ID, 6)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, "Home is loud. Seven little Pikes. And Mum, and Dad, and a goat called Professor.", 'happy')
                    await d.say(ID, '...I miss the noise. This place is quiet at night. Too quiet.')
                    friend(ID, 7)
                } else {
                    await d.say(ID, "Business is business, {name}. Don't make it a sad story.", 'cross')
                    friend(ID, 2)
                }
            },
        },
        {
            title: 'A small revenge on Mr Grubb',
            at: ['corridor', 'stair'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.say(ID, "Mr Grubb took my cauldron cakes. Twelve of them. Today, the cakes are avenged.")
                await d.narr('Nell has a single Dungbomb, a long piece of string, and the face of a general before a battle.')
                await d.say(ID, 'His office is down there. Just a small one. A little hello. Are you in?')
                const k = await d.choose([
                    'Suggest something better: fill his drawers with singing paper birds.',
                    "I'm in. Light it.",
                    "Talk them out of it. It's not worth a detention.",
                ])
                if (k === 0) {
                    await d.narr('An hour later, every drawer in the office sings when it opens. Mrs Pinch hides under the desk.')
                    await d.say(ID, "That's art. That's real art. We're never getting caught for that. They'll blame Tamsin.", 'happy')
                    friend(ID, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.narr('A small green cloud. A distant howl of rage. You both run and laugh until you can\'t breathe.')
                    friend(ID, 5)
                    trait('courage', 1)
                } else {
                    await d.say(ID, "Ugh. You're right. I can't afford a detention. Literally. Saturday's my best selling day.", 'sad')
                    friend(ID, 3)
                }
            },
        },
        {
            title: 'Meeting a supplier in Hogsmeade',
            at: ['sweetshop', 'village', 'jokeshop'],
            min: 4,
            year: 3,
            scene: async (d) => {
                await d.narr("Nell walks into the sweet shop as if they own it. The shop owner groans. 'You again.'")
                await d.say(ID, "Watch. I buy wholesale. Forty frogs, thirty toffees. He gives me a price. I give him a look.")
                await d.say(ID, "Then I need you to say something to make him think we're about to leave. Ready?")
                const k = await d.choose([
                    "Say loudly: 'The joke shop sells frogs now, doesn't it?'",
                    'Just walk slowly toward the door.',
                    'Pay the full price yourself to be nice to the owner.',
                ])
                if (k === 0) {
                    await d.narr("The owner sweats. 'Fine! Ten percent off! Get out of my shop, the pair of you!'")
                    await d.say(ID, "Ten percent! You're a natural. If you ever want a job, the Pike Trading Company is hiring.", 'happy')
                    friend(ID, 7)
                    trait('ambition', 1)
                } else if (k === 1) {
                    await d.narr('The owner watches you go. Then calls, weakly, "Five percent?"')
                    await d.say(ID, 'Five! Not bad. Subtle. I like subtle.', 'happy')
                    friend(ID, 5)
                } else {
                    await d.say(ID, "You... paid. Full. For MY stock? I don't know whether to hug you or fire you.", 'shock')
                    friend(ID, 3)
                    trait('kindness', 1)
                }
            },
        },
        {
            title: 'A midnight feast in the kitchens',
            at: ['kitchen'],
            min: 6,
            year: 2,
            scene: async (d) => {
                await d.narr('The kitchens are warm. Tibby the house-elf brings plates piled with treacle tart. Nell sits by the fire, glowing.')
                await d.say(ID, "This is the best place in the castle. Free food. Warm. Nobody wants to buy anything. I can just... sit.")
                await d.say(ID, "At home we never have a whole tart. We cut it into nine. The pieces are very, very thin.")
                const k = await d.choose([
                    'Wrap up a tart and send it home by owl.',
                    'Eat a whole piece each, in honour of the nine.',
                    'Say they should sell the tarts.',
                ])
                if (k === 0) {
                    await d.narr('Tibby wraps it in a cloth, very proudly. Nell looks at it and has to look away for a moment.')
                    await d.say(ID, "Biscuit's going to need a bigger owl. ...Thanks, {name}. Really.", 'happy')
                    friend(ID, 8)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(ID, 'To the nine! And to Professor the goat, who would eat the plate.', 'happy')
                    friend(ID, 6)
                } else {
                    await d.say(ID, "Ha. I thought about it. But not this. This is ours.")
                    friend(ID, 2)
                }
            },
        },
    ],

    stages: {
        3: async (d) => {
            await d.narr("Nell's courtyard shop is busy. They sell three frogs, a toffee and a broken Sneakoscope in five minutes.")
            await d.say(ID, '{name}! My best non-customer. Want to see the books? The money books, not the reading kind. Ugh.')
            await d.narr("They show you a neat, tiny ledger. Every Knut is written down. There is a column at the end you can't read.")
            await d.say(ID, "Every coin, counted. You'd be amazed how fast it goes if you don't watch it.")
            const k = await d.choose(["You're very organised.", "What's that last column?"])
            if (k === 0) {
                await d.say(ID, 'A trader without numbers is just a person with sweets. And I am MUCH more than that.', 'happy')
            } else {
                await d.say(ID, "That? That's... nothing. A savings thing. Don't be nosy. It's bad for business.")
            }
            friend(ID, 2)
        },
        4: async (d) => {
            await d.narr('You find Nell in the Owlery, tying a heavy little purse to an old brown owl.')
            await d.say(ID, "This is Biscuit. She carries the money home. She's never lost a Knut. Better than the bank.")
            await d.say(ID, "My dad hurt his back last year. He can't work much. Mum does what she can. There are seven of us at home.")
            await d.say(ID, "So I sell things. Half goes home. It's not a sad story. It's a business plan. Don't go soft on me.")
            const k = await d.choose([
                'Not soft. Impressed.',
                needTrait('kindness', 2, "Can I help? Not charity. As a partner."),
                "Shouldn't your parents look after you, not the other way round?",
            ])
            if (k === 0) {
                await d.say(ID, 'Impressed. I can work with impressed.', 'happy')
                friend(ID, 3)
            } else if (k === 1) {
                await d.say(ID, "A partner. Hm. I'll think about it. That means yes, but slowly.", 'happy')
                friend(ID, 4)
            } else {
                await d.say(ID, "They do. In every way that doesn't cost money. Don't judge my family, {name}.", 'cross')
                friend(ID, -3)
            }
        },
        5: async (d) => {
            await d.narr('Nell stays at school for the holidays. Again. They are in the common room with a big, messy parcel.')
            await d.say(ID, "Couldn't afford the train. Don't tell anyone. Well. You know now. That's fine. You're allowed.")
            await d.narr('The parcel is full of drawings. Lumpy knitted socks. A letter in seven different handwritings.')
            await d.say(ID, "'To Nell, the richest wizard in the world.' Ha. They think I'm rich. They think I'm a great witch-merchant.", 'sad')
            await d.say(ID, "...I'm not going to cry. I'm a Slytherin. We cry in private. Look away.")
            const k = await d.choose([
                'Look away, and hand them a hanky without looking.',
                'Say they ARE the richest person you know.',
                "Laugh and say it's just socks.",
            ])
            if (k === 0) {
                await d.narr('A hanky disappears from your hand. There is a short sound like a sniff. Then: "Thanks."')
                friend(ID, 4)
            } else if (k === 1) {
                await d.say(ID, 'Oh, shut up. ...Okay. Maybe. In socks, definitely.', 'happy')
                friend(ID, 3)
            } else {
                await d.say(ID, 'Just socks. Right.', 'sad')
                friend(ID, -2)
            }
        },
        6: async (d) => {
            await d.narr('Nell runs up to you, out of breath. You have never seen them without a grin. You see it now.')
            await d.say(ID, "{name}. It's gone. All of it. My stock. The whole trunk. From my hiding place by the Owlery.", 'shock')
            await d.say(ID, 'Forty frogs. Thirty toffees. Every cake. Everything I had to sell this month.')
            await d.say(ID, "If I can't sell, nothing goes home. And Mum's counting on it. The roof is leaking.", 'sad')
            await d.say(ID, "I don't ask people for help. Bad for business. But you're not people. Will you help me find it?")
            await d.choose(["Of course. Let's find your thief.", "Partners, remember?"])
            await d.say(ID, "Right. Thank you. First: Tamsin. She hears everything. If anyone's been eating a lot of sweets, she'll know.", 'happy')
            startQuest('missingstock')
        },
        7: async (d) => {
            await d.narr('Nell slides into the seat next to you and pushes a small envelope across the table, like a secret deal.')
            await d.say(ID, 'For you. Official document. Read it.')
            await d.narr("'The Pike Trading Company grants {name} a LIFETIME DISCOUNT of 100 PERCENT. Signed, Nell Pike, owner. And Biscuit (owl).'")
            await d.say(ID, "That means free. Forever. I've never given anything away for free in my life. My hands are shaking.", 'happy')
            await d.say(ID, "You're my best friend, {name}. You're family now. Honorary Pike. You'll get socks at Christmas. Lumpy ones.")
            const k = await d.choose(["Best friends. I'll wear the socks.", "Is there a catch?"])
            if (k === 1) {
                await d.say(ID, "The catch is you're stuck with me. Forever. No refunds.", 'happy')
            } else {
                await d.say(ID, 'You say that now. Wait till you see them. My brother Tom knitted one with five toes. Separate.', 'happy')
            }
        },
    },

    quest: {
        id: 'missingstock',
        name: 'The missing stock',
        giver: ID,
        blurb: "Someone stole Nell's whole trunk of sweets, and the money for home with it. Find the thief, and settle it.",
        steps: [
            {
                text: 'Ask Tamsin if she has heard anything',
                talk: 'tamsin',
                act: "Ask about Nell's missing sweets",
                run: async (d) => {
                    await d.say('tamsin', "Nell's stock? Ooh. I did hear something. Not hear. See. Last night, on the Owlery stairs.")
                    await d.say('tamsin', "Toffee wrappers. Loads of them. And something small running, with big ears. Smaller than a first-year.")
                    await d.say('tamsin', "I thought it was a goblin. Or Professor Tumblewick in a hurry. Go and look. And tell me EVERYTHING after.", 'happy')
                },
            },
            {
                text: 'Look for clues in the Owlery',
                at: 'owlery',
                act: 'Search the straw for clues',
                energy: 10,
                run: async (d) => {
                    await d.narr("Nell's hiding place behind the crates is empty. Only a few wrappers, and a lot of very curious owls.")
                    await d.narr('In the straw: a chocolate frog box, licked clean. And footprints. Tiny, bare footprints.')
                    await d.narr('One owl has a wrapper in its beak. It drops it at your feet, like a tip.')
                    await d.narr("Outside the door, another wrapper. And another, down the stairs. A trail, going down and down.")
                    await d.narr('The wrappers lead toward the ground floor, near the Great Hall.')
                },
            },
            {
                text: 'Follow the trail of wrappers below the Great Hall',
                at: 'hall',
                act: 'Follow the trail of sweet wrappers',
                parts: [1, 2],
                energy: 15,
                run: async (d) => {
                    await d.narr('The wrappers lead down a staircase beside the Great Hall, into a warm corridor that smells of bread.')
                    await d.narr('They stop at a big painting of a bowl of fruit. The last wrapper is stuck in the frame.')
                    const k = await d.choose([
                        needTrait('wit', 2, 'Look closely at the fruit. One pear looks... ticklish?'),
                        'Knock on the painting.',
                        'Pull the frame hard.',
                    ])
                    if (k === 0) {
                        await d.narr('You tickle the pear. It giggles, wriggles, and turns into a green door handle.')
                    } else {
                        await d.narr('Nothing. Then a tiny giggle from the pear in the picture. You tickle it, and it turns into a green door handle.')
                    }
                    await d.narr('The door opens on a huge, warm kitchen full of house-elves, pots and wonderful smells.')
                    G.flags.kitchens = true
                    await d.narr("In a corner, behind a sack of flour, sits a very small house-elf. It is surrounded by Nell's trunk, and wrappers, and guilt.")
                    await d.narr("'Tibby is sorry! Tibby is so sorry! Tibby is new, and the sweets smelled so good, and Tibby was so hungry!'")
                    await d.narr("Half of the stock is gone. The other half is still in the trunk. Tibby's cheeks are full of toffee.")
                },
            },
            {
                text: 'Tell Nell what you found, and settle it',
                talk: ID,
                act: 'Tell Nell about the kitchens',
                run: async (d) => {
                    await d.narr('You bring Nell down to the kitchens. They look at the half-empty trunk. Then at little Tibby.')
                    await d.say(ID, 'A house-elf. A tiny, sticky house-elf. I was ready to fight a Gryffindor.', 'shock')
                    await d.say(ID, "Half my stock. That's half of what goes home. ...What do I do, {name}?")
                    const k = await d.choose([
                        'Make a deal: Tibby gets a sweet a week, Nell gets kitchen cakes to sell.',
                        'Let it go. Tibby was hungry. Take what is left.',
                        'Report it to Mr Grubb so it never happens again.',
                    ])
                    if (k === 0) {
                        await d.say(ID, "A deal. A DEAL. With the kitchens. Fresh cakes, every week, and I sell them. That's... that's a goldmine.", 'happy')
                        await d.narr("Tibby bursts into happy tears and shakes Nell's hand for a whole minute.")
                        await d.say(ID, "{name}, you just turned a theft into the best business deal of my life. Here. Your cut. Don't argue.", 'happy')
                        G.flags.nellDeal = true
                        friend(ID, 10)
                        trait('kindness', 2)
                        trait('wit', 3)
                        gold(5)
                    } else if (k === 1) {
                        await d.say(ID, 'Yeah. I know what hungry feels like. Here, Tibby. Have a frog. A whole one. Just for you.')
                        await d.narr('Tibby hugs Nell around the knees. Nell pats the little elf on the head, awkwardly, and smiles.')
                        await d.say(ID, "I'll be short this month. But I'd rather be short than mean. Thanks for finding it, {name}.", 'happy')
                        G.flags.nellDeal = false
                        friend(ID, 10)
                        trait('kindness', 4)
                    } else {
                        await d.say(ID, "Grubb? He'd... no. No, {name}. Tibby's tiny. They'd get in so much trouble.", 'sad')
                        await d.say(ID, "I'll take what's left. Thanks for finding it. Let's just go.")
                        friend(ID, 5)
                        trait('courage', 1)
                    }
                    await d.say(ID, "And hey. We know where the kitchens are now. Midnight feasts, forever. That's worth more than toffee.", 'happy')
                },
            },
        ],
    },

    romance: {
        ask: async (d) => {
            if (stage(ID) < 6) {
                await d.say(ID, 'A date? With me? Hm. Ask me later. I need to check my schedule. And my feelings. Mostly my feelings.')
                return false
            }
            await d.say(ID, "Hogsmeade. With you. As a date? Not a supplier meeting?", 'shock')
            await d.say(ID, "Yes. Free of charge. That's how you know I mean it.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr('The sweet shop. Nell does not buy anything. For the first time in their life, they just look.')
                await d.say(ID, "It's weird. I always come here to work. Now I'm here with you, and I just want to look at the colours.")
                const k = await d.choose(['Buy them their favourite sweet.', 'Hold their hand and look at the colours too.'])
                if (k === 0) {
                    await d.narr('You buy a bag of fizzing toffee. Nell holds it like treasure and does not sell a single piece.')
                    await d.say(ID, 'I can feel the profit leaving my body. It feels nice.', 'happy')
                } else {
                    await d.narr('Their hand is sticky with sugar. Neither of you minds.')
                }
                friend(ID, 4)
            },
            async (d) => {
                await d.narr('Sunset at the lake. Nell has brought a treacle tart from the kitchens, wrapped in a cloth. Two pieces. Thick ones.')
                await d.say(ID, 'At home I cut everything into nine. With you, it just needs two. That still feels rich.')
                const k = await d.choose(['Lean your head on their shoulder.', "Tell them they're the best deal you ever made."])
                if (k === 1) {
                    await d.say(ID, 'Oh, that was smooth. I should hire you. ...I mean it. I mean the other thing too.', 'happy')
                } else {
                    await d.narr('Nell goes very still, and then rests their cheek on your hair. The sun goes down. Nobody sells anything.')
                }
                friend(ID, 4)
            },
        ],
        partner: async (d) => {
            await d.narr('Nell hands you a contract. It is very official. It has a wax seal shaped like a chocolate frog.')
            await d.say(ID, "'The undersigned, Nell Pike and {name}, agree to be partners. Not business partners. The other kind.'")
            await d.say(ID, "'Terms: forever-ish. Payment: none. Refunds: absolutely not.' ...Will you sign?")
            await d.choose(['Sign it.', 'Sign it, and add a heart.'])
            await d.narr('Nell grins, kisses you quickly on the cheek, and rolls the contract up very carefully.')
            await d.say(ID, "Best deal I've ever made. I'm framing this. Next to Biscuit.", 'happy')
        },
    },

    duel: {
        ask: "A duel? Fine. Loser buys frogs. From me. At full price.",
        win: 'Ow. Good shot. Here. One frog. A consolation prize for me, from me.',
        lose: "Ha! I won! Pay up. Kidding. ...Mostly kidding. Two Galleons. Kidding!",
    },
}

export default c
