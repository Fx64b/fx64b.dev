/* Bea Pollard: Hufflepuff, warm and kind, a baker and a friend to every
   creature. There is something in her trunk that should not be there. */
import { friend, trait, item, has, stage } from '../../core/stats'
import { startQuest } from '../../core/quests'
import { G } from '../../core/state'
import { needTrait } from '../../ui/talk'
import type { CharContent } from './types'

const B = 'bea'

const c: CharContent = {
    id: B,
    intro: async (d) => {
        await d.narr("A round-faced girl in a Hufflepuff scarf holds out a paper bag. It smells of cinnamon.")
        await d.say(B, "Hello! You look new. Well, we're all new, we're first years. Same year! I'm Bea. Bea Pollard.", 'happy')
        await d.say(B, "Would you like a bun? I baked them on the train. Well, I baked them at home. I worried about them on the train.")
        await d.say(B, "Sorry, I talk a lot when I'm nervous. And when I'm not nervous. Have a bun.")
        const k = await d.choose([
            "Thank you! It's delicious. Did you really make these?",
            "I'm {name}. I talk a lot too. We'll get on.",
            "No thanks. I don't take food from strangers.",
        ])
        if (k === 0) {
            await d.say(B, "I did! My gran's recipe. With a pinch of something secret. Don't tell anyone, it's cinnamon.", 'happy')
            friend(B, 5)
        } else if (k === 1) {
            await d.say(B, "{name}! Oh good. Then we'll never have an awkward silence. That's a relief.", 'happy')
            friend(B, 4)
        } else {
            await d.say(B, "Oh. Of course. Very sensible. Sorry.", 'sad')
            friend(B, -3)
        }
    },
    chat: {
        cold: [
            ["Oh. Hello. I'm a bit busy, sorry.", 'sad'],
            "I don't think we have much to talk about.",
            ["Please be nicer to people. That's all.", 'cross'],
            "Excuse me.",
            "Mm. Hi.",
        ],
        new: [
            ["Morning, {name}! I made scones. The house-elves let me use the kitchen if I bring them one.", 'happy'],
            "Barnaby showed me a Bowtruckle today. It pinched me. I think it meant it in a friendly way.",
            "Oswin was so nervous in Flying that he hugged the broom. Bless him. I'd have hugged it too.",
            "Do you think the giant squid gets lonely? I worry about it. I worry about lots of things.",
            "Autumn is my favourite. Apples, pumpkins, and every creature getting fat for winter.",
            ["Mei made me run around the pitch with her. Twice. I'm going to lie down forever now.", 'sad'],
        ],
        friend: [
            ["{name}! I saved you a biscuit. It's a bit squashed. It's the thought that counts.", 'happy'],
            "Professor Fernsby says Hufflepuffs are the soil that everything grows from. I think that's nice.",
            "Rowan ate six of my cupcakes and then asked if they were for him. They were for the bake sale.",
            "Matron Wilkes gave me a lemon drop. I think we're friends now. She's quite fierce, but kind.",
            "Snow! Do you know what snow means? Hot chocolate. I'm making it for the whole common room.",
            "Tamsin put a fake spider on my bed. I named it and gave it a home. She was very confused.",
        ],
        close: [
            ["There you are! I was worried. I'm always worried, but less when you're here.", 'happy'],
            "I think about Thistle every day. Whatever happens, I'll never forget her little kettle purr.",
            "I want to work with creatures after school. Like Barnaby. But with more cleaning.",
            "Spring lambs on the hills! And baby birds in the Owlery. My heart can't take it.",
            "Kofi is drawing a cookbook with me. My recipes, his pictures. We'll be rich. In buns.",
            "You're like family to me, {name}. The kind you choose.",
        ],
    },
    gift: {
        love: "Oh, {name}! That's so thoughtful! I could cry. I might cry. Give me a moment.",
        like: "Aw, thank you! That's lovely.",
        meh: "Oh, how kind. Thank you very much.",
        hate: "Oh. Is it... going to go off? Tamsin's did. I'll keep it far away, if that's all right.",
    },
    hang: [
        {
            title: 'Feeding the hens at the hut',
            at: ['hut'],
            min: 2,
            scene: async (d) => {
                await d.narr("Barnaby's hens run around Bea's feet. One of them sits on her shoe and refuses to move.")
                await d.say(B, "That's Duchess. She's very bossy. She likes me because I bring corn.")
                await d.say(B, "Barnaby said we could help feed them. Would you like a handful?")
                const k = await d.choose([
                    "Yes! Come here, Duchess.",
                    "I'll throw it from over here, if that's okay.",
                    "Hens are just food with feathers.",
                ])
                if (k === 0) {
                    await d.narr("Duchess eats from your hand, then sits on YOUR shoe. Bea gasps with joy.")
                    await d.say(B, "She chose you! That's a great honour in hen society!", 'happy')
                    friend(B, 6)
                    trait('kindness', 1)
                } else if (k === 1) {
                    await d.say(B, "That's fine! They can be a bit pecky. Duchess especially.")
                    friend(B, 3)
                } else {
                    await d.say(B, "{name}! Not in front of Duchess!", 'shock')
                    friend(B, -2)
                }
            },
        },
        {
            title: 'Baking in the kitchens',
            at: ['kitchen', 'hall', 'common'],
            min: 3,
            scene: async (d) => {
                await d.narr("Bea has flour on her nose, her sleeves and somehow her eyebrows. A tray of buns sits in front of her.")
                await d.say(B, "It's a new recipe. Treacle and pumpkin. For Halloween. Will you taste one? Be honest.")
                await d.narr("You taste one. It's... interesting. A bit too much treacle. A lot too much treacle.")
                const k = await d.choose([
                    "It's good! Maybe a bit less treacle? And a pinch of cinnamon?",
                    "It's perfect!",
                    "Honestly? It's awful.",
                ])
                if (k === 0) {
                    await d.say(B, "Less treacle, more cinnamon. Oh, you're right! You have a baker's tongue, {name}.", 'happy')
                    await d.narr("The next batch is lovely. She gives the first one to you.")
                    friend(B, 7)
                    trait('wit', 1)
                } else if (k === 1) {
                    await d.say(B, "Really? Oh, good! ...Then why is your face doing that?")
                    friend(B, 3)
                } else {
                    await d.say(B, "Oh. Right. Thank you for being honest.", 'sad')
                    friend(B, 0)
                }
            },
        },
        {
            title: 'The lonely squid',
            at: ['lake'],
            min: 4,
            scene: async (d) => {
                await d.narr("Bea sits on the shore with a bucket of fish. She's waiting for the giant squid.")
                await d.say(B, "Barnaby says it likes company. And kippers. Nobody visits it in winter. Imagine being that big and that lonely.")
                await d.narr("A huge tentacle slides out of the water and takes a kipper, very politely.")
                const k = await d.choose([
                    "Wave at it. Then wave again.",
                    needTrait('courage', 2, "Hold out a kipper and let it take it from your hand."),
                    "Stay well back from the water.",
                ])
                if (k === 1) {
                    await d.narr("The tentacle is cold and gentle. It takes the fish, then pats your head. Bea squeaks.")
                    await d.say(B, "It patted you! It likes you! I'm so jealous and so happy!", 'happy')
                    friend(B, 8)
                    trait('courage', 1)
                } else if (k === 0) {
                    await d.narr("You wave. A tentacle waves back. Bea laughs and waves with both hands.")
                    friend(B, 6)
                } else {
                    await d.say(B, "That's all right. It's very big. You can watch from there.")
                    friend(B, 2)
                }
            },
        },
        {
            title: 'A sick owl',
            at: ['owlery', 'hospital'],
            min: 5,
            year: 2,
            scene: async (d) => {
                await d.narr("Bea holds a little brown owl wrapped in her scarf. One wing hangs a bit low.")
                await d.say(B, "I found her outside the Owlery. I think she flew into a window. Matron Wilkes won't treat owls. I asked.")
                await d.say(B, "What do we do? I don't know what to do. I always know what to do with creatures.", 'sad')
                const k = await d.choose([
                    "Keep her warm, and we'll take her to Barnaby together.",
                    "Calm down. Owls are tough.",
                    "Leave it. Someone else will deal with it.",
                ])
                if (k === 0) {
                    await d.narr("Barnaby says it's only a sprain. A week of rest and mice. Bea is so relieved she hugs Barnaby. And you.")
                    await d.say(B, "You knew exactly what to say. Thank you, {name}.", 'happy')
                    friend(B, 7)
                    trait('kindness', 2)
                } else if (k === 1) {
                    await d.say(B, "You're right. You're right. Breathe, Bea.")
                    friend(B, 3)
                } else {
                    await d.say(B, "Someone else? We ARE someone else!", 'cross')
                    friend(B, -2)
                }
            },
        },
        {
            title: 'A picnic by the forest',
            at: ['forest', 'hut', 'lake'],
            min: 6,
            year: 3,
            scene: async (d) => {
                await d.narr("Bea spreads a blanket. Sandwiches, jam tarts, and a flask of tea. At the edge of the trees, something rustles.")
                await d.say(B, "Shh! Look. Bramble-kits. A whole family. Can you see the little one at the back?")
                await d.narr("Five round, prickly little shapes roll out of the bushes. The smallest one has a white spot on its ear.")
                if (G.flags.beaKit) {
                    await d.say(B, "That's Thistle. It is. I know it is. She has her own family now.", 'happy')
                } else {
                    await d.say(B, "If Thistle were free, she'd be with them. Soon. I promise her that every night.", 'sad')
                }
                const k = await d.choose([
                    "All that care you gave her, Bea. That matters.",
                    "Should we try to catch one? Say hello?",
                    "They're cute. Can I have a jam tart?",
                ])
                if (k === 0) {
                    await d.say(B, "It does. We both did. Oh, I'm crying into the jam. It's fine. It's good jam.", 'happy')
                    friend(B, 8)
                    trait('kindness', 2)
                } else if (k === 1) {
                    await d.say(B, "No. They're wild. That's how it should be. But it's a kind thought.")
                    friend(B, 3)
                } else {
                    await d.say(B, "Of course. Have two. You helped her too.", 'happy')
                    friend(B, 3)
                }
            },
        },
    ],
    stages: {
        3: async (d) => {
            await d.narr("Bea is carrying a bowl of milk and a very large napkin. She jumps when she sees you.")
            await d.say(B, "Oh! {name}! Hello! This is for... me. I'm very thirsty. For milk.", 'shock')
            await d.say(B, "From a bowl. That's how we drink it in my family. Very normal.")
            const k = await d.choose(["Bea, what's going on?", "Okay. Enjoy your milk."])
            if (k === 0) {
                await d.say(B, "Nothing! Nothing at all. I'll tell you later. Maybe. Bye!", 'shock')
            } else {
                await d.say(B, "Thank you! I will! Goodbye!", 'happy')
            }
        },
        4: async (d) => {
            await d.narr("Bea pulls you into a quiet corner. She looks left, right, and left again.")
            await d.say(B, "I need to tell someone or I'll burst. Promise you won't tell a teacher? Not yet?")
            await d.say(B, "There's a creature. In my trunk. A baby bramble-kit. I found it at the forest edge. Its paw was hurt.")
            await d.say(B, "They're like hedgehogs, but round, and they purr like a kettle. She's the size of a teacup. I named her Thistle.")
            const k = await d.choose(["I promise. Can I meet her?", "Bea, that's against the rules..."])
            if (k === 0) {
                await d.say(B, "Soon. She's shy. But she'll love you. Everybody does.", 'happy')
                friend(B, 2)
            } else {
                await d.say(B, "I know. I know! But she was all alone. What was I supposed to do?", 'sad')
            }
        },
        5: async (d) => {
            await d.narr("Bea opens her bag a little. Inside, on a nest of socks, a round, prickly ball looks up at you and purrs. It does sound like a kettle.")
            await d.say(B, "This is Thistle. Say hello, Thistle.", 'happy')
            await d.narr("Thistle sneezes. A tiny spine lands on your sleeve.")
            await d.say(B, "She isn't eating much. And her paw isn't getting better. I think I've done everything wrong.", 'sad')
            await d.say(B, "If I tell Barnaby, will he take her away? Will I get expelled? Will SHE be all right?")
            const k = await d.choose(["Barnaby loves creatures more than anyone. He'll help.", "We'll figure it out. You're not alone."])
            await d.say(B, k === 0 ? "You're right. He would. I just needed someone to say it." : "Not alone. Thank you, {name}.", 'happy')
        },
        6: async (d) => {
            await d.say(B, "{name}, I've made a list. Lists help. Look.", 'happy')
            await d.narr("The list says: 1. Treats, so she eats. 2. Ask Barnaby (be brave). 3. Bandage from Matron Wilkes. 4. Let her go home.")
            await d.say(B, "Number four is the hardest. I wrote it smaller. But she's wild. She has a family somewhere.", 'sad')
            await d.say(B, "Will you help me do all four? Even the small one?")
            await d.choose(["Even the small one.", "All four. Starting with treats."])
            startQuest('bea_trunk')
        },
        7: async (d) => {
            await d.narr("Bea gives you a tin. Inside are buns shaped like little bramble-kits, with chocolate spines.")
            await d.say(B, "My gran always said: a friend is someone who helps you carry the heavy basket.", 'happy')
            await d.say(B, "You carried a lot of baskets for me. And a creature. And a lot of worrying.")
            await d.say(B, "You're my best friend, {name}. I hope that's all right. I've decided anyway.")
            const k = await d.choose(["It's more than all right.", "Only if I get these buns every week."])
            await d.say(B, k === 0 ? "Good! Oh, I'm so happy. Have a bun. Have three." : "Every week! It's a deal. A best-friend deal.", 'happy')
        },
    },
    quest: {
        id: 'bea_trunk',
        name: 'The secret in the trunk',
        giver: B,
        blurb: "Bea is hiding a hurt baby bramble-kit called Thistle. Help her heal it and set it free.",
        steps: [
            {
                text: 'Bring Bea some creature treats for Thistle',
                talk: B,
                act: 'Give Bea the creature treats',
                need: () => has('treats') || 'Creature treats',
                run: async (d) => {
                    item('treats', -1)
                    await d.narr("Bea opens her bag. You hold out a dried beetle. Thistle sniffs it, sneezes, and eats it in one crunch.")
                    await d.say(B, "She ate! She ate! Oh, Thistle, you greedy little thing!", 'happy')
                    await d.narr("Thistle eats four more and purrs so loudly that a passing prefect looks round.")
                    await d.say(B, "Now the brave part. We have to ask Barnaby. At his hut. In daylight.", 'sad')
                },
            },
            {
                text: 'Ask Barnaby for advice about the bramble-kit',
                talk: 'rook',
                act: 'Ask about bramble-kits',
                parts: [0, 1, 2],
                run: async (d) => {
                    await d.say('rook', "A bramble-kit? In a trunk? Bless me. Lovely little things. Shy as anything.")
                    await d.say('rook', "Miss Pollard's got it, has she? Don't look so worried, I'm not telling. Did the right thing, mostly.")
                    await d.say('rook', "That paw needs a proper bandage. Ask Matron Wilkes. She does a lovely bandage, she does.")
                    await d.say('rook', "Then let it go where you found it, or by the lake. Their families wait for 'em. Always do.")
                    await d.narr("He gives you a rock cake. You can't bite it. You thank him anyway.")
                },
            },
            {
                text: 'Get a bandage from Matron Wilkes',
                talk: 'wilkes',
                act: 'Ask for a small bandage',
                run: async (d) => {
                    await d.say('wilkes', "A bandage. For a... 'very small friend'. With a 'very small paw'.")
                    await d.say('wilkes', "I don't want to know. I'm not a vet. I am, however, very good with bandages.")
                    const k = await d.choose([
                        "It's for a creature Barnaby knows about. Please?",
                        "It's for me. I have very small paws.",
                    ])
                    if (k === 0) {
                        await d.say('wilkes', "Barnaby. Of course it is. Here. Wrap it twice, not tight. And wash your hands afterwards.")
                    } else {
                        await d.say('wilkes', "Very funny. Here. Twice round, not tight. Now go, I have real patients.")
                    }
                    await d.narr("Bea wraps Thistle's paw. Thistle wriggles, then purrs. The next day, she walks on it.")
                    await d.say(B, "She's ready. I know she is. I hate that she's ready.", 'sad')
                },
            },
            {
                text: 'Set Thistle free by the lake',
                at: 'lake',
                act: 'Let Thistle go',
                parts: [0, 1, 2],
                energy: 10,
                run: async (d) => {
                    await d.narr("Bea puts Thistle down in the grass near the trees by the lake. Thistle sniffs the air. Then she rolls away.")
                    await d.narr("At the edge of the bushes, another prickly ball waits. Then two more. Thistle purrs like a kettle about to boil.")
                    await d.say(B, "That's her family. She found them. Goodbye, Thistle. Eat your beetles.", 'sad')
                    await d.say(B, "It hurts and it's happy at the same time. Is that strange?")
                    await d.say(B, "Thank you, {name}. I couldn't have let her go without you holding my hand.", 'happy')
                    friend(B, 10)
                    trait('kindness', 4)
                    G.flags.beaKit = true
                },
            },
        ],
    },
    romance: {
        ask: async (d) => {
            if (stage(B) < 6) {
                await d.say(B, "Oh! Hogsmeade? Me? That's so sweet. I'm all fluttery now.", 'shock')
                await d.say(B, "But I think I'd like to be good friends a little longer first. Is that all right? Please ask again someday.")
                return false
            }
            await d.say(B, "A date? With me? Oh, {name}. Yes. Yes please. I'll bake something. Is that silly? I'm baking something.", 'happy')
            return true
        },
        dates: [
            async (d) => {
                await d.narr("Fizzwick's Sweets. Bea goes round slowly, reading every label like it's a love letter.")
                await d.say(B, "I want to learn how they make the fizzing whizzbees. Do you think they'd tell me? No. Secret recipe.")
                const k = await d.choose(["Let's buy one of each and work it out.", "Pick your favourite. My treat."])
                if (k === 0) {
                    await d.say(B, "Yes! Science! Delicious science!", 'happy')
                    await d.narr("You sit on the steps outside and taste everything. Bea writes notes. You float a little.")
                } else {
                    await d.say(B, "Peppermint toads. Always. You remembered I like them? You did. Oh.", 'happy')
                }
                friend(B, 5)
            },
            async (d) => {
                await d.narr("Sunset at the lake. Bea has a blanket, a basket and two slices of cake with your initials on them.")
                await d.say(B, "I practised the letters for ages. The first ones looked like worms.")
                await d.say(B, "{name}, I'm so glad it's you. Sitting here. Can I hold your hand? I'm going to anyway. Gently.")
                await d.choose(["Hold her hand.", "Wipe a bit of icing off her nose first."])
                await d.narr("Her hand is warm, and smells faintly of cinnamon. The sun goes down. Neither of you moves.")
                friend(B, 5)
            },
        ],
        partner: async (d) => {
            await d.say(B, "I've been thinking. And worrying. Mostly worrying. But in a nice way.")
            await d.say(B, "Would you be my partner? Properly? I'll bake you something every Friday. That's a promise.", 'shock')
            await d.choose(["Yes, Bea.", "Yes. And I'll do the washing up."])
            await d.narr("Bea throws her arms around you and kisses your cheek. She smells of sugar and happiness.")
            await d.say(B, "I'm going to tell Duchess. She'll be so proud.", 'happy')
        },
    },
    duel: {
        ask: "A duel? Oh dear. All right. But we stop if anyone cries. Including me.",
        win: "Well done! Are you hurt? I'm not hurt. Have a biscuit.",
        lose: "Oh! I won? Sorry! Are you all right? Have a biscuit.",
    },
}
export default c
