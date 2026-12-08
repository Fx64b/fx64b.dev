/* What the staff say when you talk to them. */
import type { Chat } from './chars/types'

export const STAFF_CHAT: Record<string, Chat[]> = {
    wyndgate: [
        ['Ah, {name}. Have you tried a lemon sherbet? They help with almost everything.', 'happy'],
        'Happiness can be found even in the darkest of times, if one only remembers to turn on the lights. Lumos helps.',
        'Socks. One can never have enough socks. Nobody ever gives me socks.',
        ['I hear you have been busy. Good. Busy is the second-best thing to be.', 'happy'],
        'The castle has many secrets, {name}. Most of them are only shy.',
    ],
    mccrory: [
        'Walk, do not run, in my corridors.',
        ['Your homework was... adequate. Adequate is a beginning.', 'calm'],
        ['If {house} loses the Quidditch cup again this year, I will not be responsible for my actions.', 'cross'],
        'Transfiguration is precise work. Precise. Not "roughly a teapot".',
        ['Hmph. A biscuit? Only one.', 'happy'],
    ],
    vex: [
        ['Do you want something? Or are you here to waste my time?', 'cross'],
        'A potion is a question of patience. Most students have none.',
        ['Ten points from... ah. No. Not today. Go away.', 'calm'],
        'Do not touch anything on that shelf. Some of it bites. Some of it is worse.',
        ['Fame. Glory. A cork in death. All in a bottle, for those who listen.', 'calm'],
    ],
    tumblewick: [
        ['Oh! Hello, hello! Mind the feathers.', 'happy'],
        'Swish and flick, swish and flick! The wrist does all the work.',
        ['Did you know I won the Duelling Cup in my youth? Twice! Well. Once and a half.', 'happy'],
        'A charm is a little song that you sing with your wand.',
        ['Excellent wand work this week! Excellent!', 'happy'],
    ],
    fernsby: [
        ['Dragon dung, dear. It works wonders. Wash your hands after.', 'happy'],
        'Talk to your plants. Kindly. They hear more than you think.',
        'Earmuffs on for Mandrakes. Every time. Every single time.',
        ['Hufflepuffs, Gryffindors, Slytherins, Ravenclaws: all the same to a Venomous Tentacula. Remember that.', 'calm'],
    ],
    orrin: [
        'The sky is the oldest book there is. And it never lies.',
        'Mars is bright this month. Some say it means war. I say it means a clear night.',
        ['Do not fall asleep at the telescope. Do not fall off the tower either.', 'calm'],
    ],
    dimmock: [
        'Ah... yes. The Goblin Rebellion of 1612... or was it 1613...',
        'I do not remember the day I died. I remember the next lesson, though.',
        ['Miss... ah... Mister... ah... you. Yes. Hello.', 'calm'],
    ],
    hawkes: [
        'Mount your broom. Kick off hard. Keep your eyes open. Simple.',
        ['I have seen worse flying. Not much worse.', 'calm'],
        'The Quidditch season is coming. If you want to watch, sit with your house.',
    ],
    rook: [
        ['Come in, come in! Kettle\'s on. Mind Biscuit, he drools.', 'happy'],
        'Nothin\' in that forest is evil, really. Just... misunderstood. And hungry.',
        ['Rock cake? Careful with yer teeth.', 'happy'],
        'Saw somethin\' big in the lake last night. Shiny. Couldn\'t say what.',
    ],
    grubb: [
        ['Students. Everywhere. Like mice.', 'cross'],
        ['I know what you did. I don\'t know what yet, but I know.', 'cross'],
        'Mrs Pinch sees everything. Don\'t you, my sweet?',
        ['In my day, rule-breakers hung by their thumbs in the dungeons. Good days.', 'calm'],
    ],
    quillon: [
        ['Shh.', 'cross'],
        'Books are to be read. Not eaten, not used as pillows, not thrown.',
        'The Restricted Section is restricted. That is why it has the name.',
    ],
    wilkes: [
        'Rest. Water. Then more rest.',
        ['Another broom accident? No? Well. The day is young.', 'calm'],
        'I can mend bones in a minute. I cannot mend foolishness.',
    ],
    marsh: [
        ['G-good day. D-do you have a question?', 'shock'],
        'The D-dark Arts are many, varied, ever-changing... and eternal.',
    ],
    sparkle: [
        ['Ah, a fan! Would you like a signed photograph? Of course you would.', 'happy'],
        'Did I tell you about the time I defeated the Bandon Banshee? It is in chapter four.',
    ],
    ashdown: [
        ['Chocolate? It helps more than people think.', 'happy'],
        'Fear of a name only increases fear of the thing itself.',
        'You are doing well. Better than you think.',
    ],
    grindle: [
        ['CONSTANT CARE!', 'cross'],
        'Only drink from your own flask. Always.',
    ],
    pinkham: [
        ['Hem, hem. Is there a reason you are in this corridor, dear?', 'happy'],
        'There is no need for practical spells. Theory is enough for the exams.',
    ],
    vex2: ['The Dark Arts are not a subject one learns. They are a subject one survives.'],
    crale: ['Be brief.', 'Your work is acceptable. That is not a compliment.'],
    plumley: [
        ['My dear {name}! Have you heard of my little supper club? Only the most promising students.', 'happy'],
        'Crystallised pineapple. My weakness. Do remember it.',
    ],
}
