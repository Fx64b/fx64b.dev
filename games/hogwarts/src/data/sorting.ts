/* The Sorting: each answer gives points to houses (Gryffindor, Hufflepuff,
   Ravenclaw, Slytherin). The Hat takes the highest, but listens if you ask. */
export const SORT_Q: { q: string; a: [string, number[]][] }[] = [
    {
        q: 'A door in a dark corridor is open by a hand width. Inside, something moves.',
        a: [
            ['You go in. You must know.', [3, 0, 1, 0]],
            ['You find a teacher. It may be dangerous for others.', [0, 3, 0, 1]],
            ['You watch from the door and think about what it can be.', [0, 0, 3, 1]],
            ['You remember the door. It can be useful later.', [0, 0, 1, 3]],
        ],
    },
    {
        q: 'In a hundred years, what do you want people to say about you?',
        a: [
            ['That I was brave when it mattered.', [3, 0, 0, 1]],
            ['That I was kind, and a good friend.', [0, 3, 0, 0]],
            ['That I found something that nobody knew.', [0, 0, 3, 0]],
            ['That I was great.', [0, 0, 0, 3]],
        ],
    },
    {
        q: 'A classmate cheats in a test and gets a better grade than you.',
        a: [
            ['You tell them to their face that it is wrong.', [3, 0, 0, 0]],
            ['You ask them if something is wrong at home.', [0, 3, 0, 0]],
            ['You find the flaw in the charm they used.', [0, 0, 3, 0]],
            ['You keep the secret. They owe you now.', [0, 0, 0, 3]],
        ],
    },
    {
        q: 'Which of these smells do you like most?',
        a: [
            ['A fire on a cold night.', [2, 1, 0, 0]],
            ['Fresh bread, and the soil after rain.', [0, 3, 0, 0]],
            ['Old books and new ink.', [0, 0, 3, 0]],
            ['The sea, and something expensive.', [0, 0, 0, 3]],
        ],
    },
    {
        q: 'You can have one of these. Which?',
        a: [
            ['A sword that only the brave can lift.', [3, 0, 0, 0]],
            ['A cup that is never empty, to share.', [0, 3, 0, 0]],
            ['A crown that makes you wise.', [0, 0, 3, 0]],
            ['A locket that makes people listen to you.', [0, 0, 0, 3]],
        ],
    },
    {
        q: 'The boat across the lake tips. A first year falls in.',
        a: [
            ['You jump in after them.', [3, 1, 0, 0]],
            ['You calm the others and hold out an oar.', [0, 3, 0, 0]],
            ['You remember the charm for light and show the way.', [0, 0, 3, 0]],
            ['You shout for the groundskeeper. He is the biggest.', [0, 0, 1, 2]],
        ],
    },
    {
        q: 'What do you fear most?',
        a: [
            ['To be a coward.', [3, 0, 0, 0]],
            ['To be alone.', [0, 3, 0, 0]],
            ['To be stupid.', [0, 0, 3, 0]],
            ['To be ordinary.', [0, 0, 0, 3]],
        ],
    },
]

export const HAT_SAYS = [
    'Hmm. Plenty of nerve, I see, and a good heart under it. Better be... GRYFFINDOR!',
    'Loyal, patient, and not afraid of hard work. Well then... HUFFLEPUFF!',
    'A sharp mind, and a hunger to know things. It must be... RAVENCLAW!',
    'Ambition, and the cunning to use it. You will do great things in... SLYTHERIN!',
]
export const HAT_ASK = [
    'Gryffindor? You are sure? Brave, then, to ask. So be it... GRYFFINDOR!',
    'Hufflepuff? A modest wish, and a wise one. So be it... HUFFLEPUFF!',
    'Ravenclaw? Then you must use that head. So be it... RAVENCLAW!',
    'Slytherin? Ambition, then. Do not waste it. So be it... SLYTHERIN!',
]
