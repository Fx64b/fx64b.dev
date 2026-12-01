// What the people of the island say: short, warm lines in plain English.
// A line can be for some roles, for what the person does, for a place, or
// it can give a hint (then {where} becomes a direction) or a golf tip (for
// one hole). The picker does not repeat a line soon.
import type { Role } from './types'

export type HintTarget =
    | 'jetski'
    | 'plane'
    | 'bike'
    | 'archery'
    | 'lighthouse'
    | 'summit'
    | 'cart'
    | 'islandGreen'

export interface Line {
    text: string
    /** Roles that say it. Default: all but golfers on the course. */
    who?: readonly Role[]
    /** What the person does (SimPerson.doing). Default: any. */
    doing?: readonly string[]
    /** The id of the nearest landmark must contain one of these. */
    near?: readonly string[]
    /** A hint: the text holds {where}, the way to this place. */
    hint?: HintTarget
    /** A golf tip for this hole number (1 to 9). */
    hole?: number
}

const CITIZEN: readonly Role[] = ['guest', 'local', 'staff', 'child']
const ADULT: readonly Role[] = ['guest', 'local', 'staff']
const GOLFER: readonly Role[] = ['golfer']
const ANYONE: readonly Role[] = [...CITIZEN, 'golfer']

export const LINES: readonly Line[] = [
    // --- Small talk: weather and the island -----------------------------------
    { text: 'Lovely day, is it not? The breeze keeps it cool.', who: ADULT },
    { text: 'Good afternoon. Take your time here, the island does.' },
    { text: 'The light is best in the late afternoon. Stay for it.' },
    { text: 'No rain for a week now. The greens run fast.', who: ADULT },
    { text: 'You can smell the sea from every street here.', who: ADULT },
    { text: 'Hello! Are you new on the island?' },
    { text: 'I came for a week. That was three years ago.', who: ['local'] },
    { text: 'The wind turns in the evening. The palms tell you first.' },
    { text: 'I walk the same path each day, and it is never the same.' },
    { text: 'It is a small island, but it is hard to see all of it.' },
    { text: 'Hi! I can run faster than a golf cart. Almost.', who: ['child'] },
    { text: 'Did you see the turtles? I saw two today!', who: ['child'] },
    { text: 'I found a shell as big as my hand.', who: ['child'] },
    {
        text: 'Welcome to the resort. Ask me if you need the way.',
        who: ['staff'],
    },
    {
        text: 'The carts are free to use. Please park them off the greens.',
        who: ['staff'],
    },
    {
        text: 'We rake the bunkers each morning. Leave them as you find them.',
        who: ['staff'],
    },
    { text: 'Holiday is hard work. I need a rest from it.', who: ['guest'] },
    { text: 'I forgot what day it is. That is a good sign.', who: ['guest'] },
    { text: 'We booked five days. We want to stay ten.', who: ['guest'] },
    { text: 'My family has lived here for four generations.', who: ['local'] },

    // --- By activity ----------------------------------------------------------------
    { text: 'This bench has the best shade in town.', doing: ['bench'] },
    {
        text: 'I sit here and count the boats. Eleven so far.',
        doing: ['bench'],
    },
    { text: 'My feet asked for a break. I listened.', doing: ['bench'] },
    {
        text: 'Sit down for a minute. Nothing here is urgent.',
        doing: ['bench'],
    },
    { text: 'Try the lime cake. You can thank me later.', doing: ['cafe'] },
    {
        text: 'The coffee here is strong and the chairs are soft.',
        doing: ['cafe'],
    },
    {
        text: 'They squeeze the juice while you wait. It is worth it.',
        doing: ['cafe'],
    },
    { text: 'I come for breakfast and stay until lunch.', doing: ['cafe'] },
    {
        text: 'The sand is warm and the water is clear. I have no plans.',
        doing: ['beach'],
    },
    {
        text: 'Mind the sun. It is stronger than it feels in the wind.',
        doing: ['beach'],
    },
    {
        text: 'I read the same page three times. The waves win.',
        doing: ['beach'],
    },
    {
        text: 'This is my spot. The next one is free, though.',
        doing: ['beach'],
    },
    {
        text: 'Come in, the water is warm! Small fish swim around your feet.',
        doing: ['swim'],
    },
    {
        text: 'The sea is calm inside the reef. You can wade a long way.',
        doing: ['swim'],
    },
    { text: 'I saw a ray go by, slow as a kite.', doing: ['swim'] },
    {
        text: 'Nothing bites at noon. The fish take a nap too.',
        doing: ['fishing'],
    },
    {
        text: 'Snapper in the morning, nothing in the afternoon. I stay all the same.',
        doing: ['fishing'],
    },
    {
        text: 'Quiet, please. I think one looks at the hook.',
        doing: ['fishing'],
    },
    {
        text: 'The big ones live under the pier. They are clever.',
        doing: ['fishing'],
    },
    {
        text: 'I do not fish for the fish. I fish for the quiet.',
        doing: ['fishing'],
    },
    {
        text: 'The mangoes came in this morning. Smell that.',
        doing: ['market'],
    },
    { text: 'Everything at this stall grew on the island.', doing: ['market'] },
    {
        text: 'I only wanted bread. Now I carry a pineapple.',
        doing: ['market'],
    },
    {
        text: 'The fish stall sells out before ten. Come early.',
        doing: ['market'],
    },
    {
        text: 'I look at this hat each day. One day I will buy it.',
        doing: ['shop'],
    },
    {
        text: 'The shop has cards with the lighthouse on them. I send one home.',
        doing: ['shop'],
    },
    { text: 'They close for lunch. Everybody does here.', doing: ['shop'] },
    {
        text: 'Look at that view. I could stand here all day.',
        doing: ['viewpoint'],
    },
    {
        text: 'On a clear day you can see the far cays from here.',
        doing: ['viewpoint'],
    },
    {
        text: 'I come up here when I need to think. Or not to think.',
        doing: ['viewpoint'],
    },
    {
        text: 'We talk about the weather. It is always the same, and always good.',
        doing: ['chat'],
    },
    {
        text: 'Oh, hello! We only swap the news of the island.',
        doing: ['chat'],
    },
    { text: 'Join us. We try to agree on the best beach.', doing: ['chat'] },
    { text: 'Only a short run before the heat comes.', doing: ['jog'] },
    {
        text: 'Once around the harbor, then breakfast. That is the deal.',
        doing: ['jog'],
    },

    // --- By place ---------------------------------------------------------------------
    {
        text: 'The boats come back at four. The harbor wakes up then.',
        near: ['harbor'],
    },
    {
        text: 'The harbor was all there was, long before the resort.',
        near: ['harbor'],
        who: ['local'],
    },
    {
        text: 'Watch the pelicans on the pier posts. They wait for the boats.',
        near: ['harbor'],
    },
    {
        text: 'The plaza is the heart of the town. All streets end here.',
        near: ['plaza'],
    },
    {
        text: 'They light the lamps on the plaza at dusk. It looks like a small feast.',
        near: ['plaza'],
    },
    {
        text: 'The fountain is the place where we meet. Nobody is ever on time.',
        near: ['plaza'],
    },
    {
        text: 'The clubhouse terrace is the best seat for the ninth green.',
        near: ['clubhouse'],
    },
    {
        text: 'The first tee is beside the clubhouse. Do not let the gallery worry you.',
        near: ['clubhouse'],
    },
    { text: 'The sand is finest on this beach. Shoes off.', near: ['beach'] },
    {
        text: 'At low tide you can wade out to the sand bar.',
        near: ['south-beach'],
    },
    {
        text: 'The sun comes up out of the sea on this side. Come early once.',
        near: ['sunrise'],
    },
    { text: 'The lagoon is still as glass in the morning.', near: ['lagoon'] },
    {
        text: 'From the lighthouse you see the weather before it arrives.',
        near: ['lighthouse'],
    },
    {
        text: 'The keeper still climbs the stairs each evening.',
        near: ['lighthouse'],
        who: ['local', 'staff'],
    },
    {
        text: 'It is a climb to the summit, but the whole island is below you.',
        near: ['summit'],
    },

    // --- Hints: where things are ------------------------------------------------------
    {
        text: 'You can rent a jetski {where}. Stay clear of the swimmers.',
        hint: 'jetski',
    },
    {
        text: 'The jetskis are {where}. The bay is the best place for a first ride.',
        hint: 'jetski',
    },
    {
        text: 'Jetskis? Go {where}. Hold on tight, they are quick.',
        hint: 'jetski',
        who: ['child', 'guest'],
    },
    {
        text: 'The seaplane is {where}. From the air the reef looks like a painting.',
        hint: 'plane',
    },
    {
        text: 'You can fly the seaplane yourself. It is moored {where}.',
        hint: 'plane',
    },
    {
        text: 'I watched the seaplane take off this morning. It is {where}.',
        hint: 'plane',
    },
    {
        text: 'The bikes are {where}. It is the nicest way around the town.',
        hint: 'bike',
    },
    {
        text: 'Take a bike, they are {where}. It is faster than a walk and quieter than a cart.',
        hint: 'bike',
    },
    {
        text: 'The archery range is {where}. Ten arrows and a calm hand.',
        hint: 'archery',
    },
    {
        text: 'Have you tried the archery? You find the range {where}.',
        hint: 'archery',
    },
    {
        text: 'I hit the gold once at the archery range. It is {where}.',
        hint: 'archery',
        who: ['guest', 'child'],
    },
    {
        text: 'The lighthouse is {where}. Go at sunset for the view.',
        hint: 'lighthouse',
    },
    {
        text: 'Walk up to the lighthouse once. It is {where}.',
        hint: 'lighthouse',
    },
    { text: 'The summit is {where}. Take water with you.', hint: 'summit' },
    {
        text: 'There are golf carts {where}. You do not need to walk the course.',
        hint: 'cart',
    },
    {
        text: 'The green of {where} is on its own small island. Bring a spare ball.',
        hint: 'islandGreen',
    },
    {
        text: 'They say {where} is the hole that everybody remembers. Its green is in the sea.',
        hint: 'islandGreen',
    },

    // --- Golf tips, one hole each --------------------------------------------------
    {
        text: 'First Tide is a friendly start. A smooth swing is enough there.',
        hole: 1,
    },
    { text: 'On the first, play to the fairway and not to the flag.', hole: 1 },
    {
        text: 'Stepping Stones goes from cay to cay. Aim for the land, not for the flag.',
        hole: 2,
    },
    {
        text: 'On the second, three calm shots are better than two brave ones.',
        hole: 2,
    },
    {
        text: 'The Rock is short, but it is all carry. Trust your club and swing easy.',
        hole: 3,
    },
    { text: 'On the third, take one more club. Short is wet.', hole: 3 },
    {
        text: 'Castaway is long. Stay on the short grass and it is kind to you.',
        hole: 4,
    },
    {
        text: 'On Clifftop the wind comes over the edge. A lower club flies under it.',
        hole: 5,
    },
    {
        text: 'On the fifth, the safe side is the side away from the cliff.',
        hole: 5,
    },
    {
        text: 'Lookout has the best view of the course. Do not let it hurry you.',
        hole: 6,
    },
    {
        text: 'Coconut Run is a long way between the palms. The palms catch more balls than the sea.',
        hole: 7,
    },
    {
        text: 'On the seventh, keep the ball in play. The trees do not give it back.',
        hole: 7,
    },
    {
        text: 'On Lagoon the water waits near the green. Play to the wide side.',
        hole: 8,
    },
    {
        text: 'Homeward brings you back to the clubhouse. A good drive makes it easy.',
        hole: 9,
    },
    {
        text: 'On the last hole people watch from the terrace. Smile, whatever happens.',
        hole: 9,
    },

    // --- Golfers on the course ----------------------------------------------------
    {
        text: 'Go ahead, we are on the green. Play when we are off.',
        who: GOLFER,
        doing: ['golf-green'],
    },
    {
        text: 'These greens are quicker than they look. Hit it softly.',
        who: GOLFER,
        doing: ['golf-green'],
    },
    {
        text: 'Two putts and I am happy. Three and I am quiet.',
        who: GOLFER,
        doing: ['golf-green'],
    },
    {
        text: 'We let the group ahead clear first. No hurry.',
        who: GOLFER,
        doing: ['golf-wait'],
    },
    {
        text: 'Somebody is in the line. We wait until it is clear.',
        who: GOLFER,
        doing: ['golf-wait'],
    },
    {
        text: 'You can play through if you like. We are slow today.',
        who: GOLFER,
        doing: ['golf-wait', 'golf-tee'],
    },
    {
        text: 'The honour is mine. That does not happen often.',
        who: GOLFER,
        doing: ['golf-tee'],
    },
    {
        text: 'A new hole, a new chance. That is my plan.',
        who: GOLFER,
        doing: ['golf-tee'],
    },
    {
        text: 'I walk to my ball and hope that it is on the grass.',
        who: GOLFER,
        doing: ['golf-walk'],
    },
    {
        text: 'I lost two balls to the sea today. The sea is ahead.',
        who: GOLFER,
        doing: ['golf-walk'],
    },
    {
        text: 'A good walk and a few good shots. That is enough for me.',
        who: GOLFER,
        doing: ['golf-walk'],
    },
    { text: 'Keep your head still and let the club do the work.', who: GOLFER },
    { text: 'The wind is light today. No excuses, then.', who: GOLFER },
    {
        text: 'We play nine before lunch and talk about them all afternoon.',
        who: GOLFER,
    },
    {
        text: 'Swing slow, walk fast. My friend tells me that on each tee.',
        who: GOLFER,
    },
]

/** True when the line has no special use: small talk for everybody. */
function isGeneral(l: Line): boolean {
    return !l.doing && !l.near && !l.hint && !l.hole
}

export interface LineQuery {
    role: Role
    doing: string
    /** Id of the nearest landmark, or ''. */
    near: string
    /** Hint targets that the island has, with the text for {where}. */
    hints: ReadonlyMap<HintTarget, string>
    /** Hole number for a golf tip, or 0. */
    hole: number
}

export interface LinePicker {
    /** One or two lines for this person and place. */
    pick(q: LineQuery, person: number): string[]
    /** Index of each line of the last answer in LINES. */
    readonly last: readonly number[]
}

/** Lines that were said are not said again for this many answers. */
export const NO_REPEAT = 24

export function createLinePicker(rand: () => number): LinePicker {
    const recent: number[] = []
    const lastOf = new Map<number, number>()
    const last: number[] = []
    const pool: number[] = []
    const weight: number[] = []

    const fits = (l: Line, q: LineQuery): boolean => {
        // A golf tip is for everybody; other lines without a role are
        // for the people of the town.
        const who = l.who ?? (l.hole ? ANYONE : CITIZEN)
        if (!who.includes(q.role)) {
            return false
        }
        if (l.doing && !l.doing.includes(q.doing)) {
            return false
        }
        if (l.near && !l.near.some((n) => q.near.includes(n))) {
            return false
        }
        if (l.hint && !q.hints.has(l.hint)) {
            return false
        }
        if (l.hole && l.hole !== q.hole) {
            return false
        }
        return true
    }

    const draw = (
        q: LineQuery,
        person: number,
        want: (l: Line) => boolean
    ): number => {
        pool.length = 0
        weight.length = 0
        let total = 0
        for (let i = 0; i < LINES.length; i++) {
            const l = LINES[i]
            if (
                !want(l) ||
                !fits(l, q) ||
                recent.includes(i) ||
                lastOf.get(person) === i
            ) {
                continue
            }
            // A line that fits the moment is more likely.
            const w = 1 + (l.doing ? 3 : 0) + (l.near ? 2 : 0)
            pool.push(i)
            weight.push(w)
            total += w
        }
        if (pool.length === 0) {
            return -1
        }
        let r = rand() * total
        for (let k = 0; k < pool.length; k++) {
            r -= weight[k]
            if (r <= 0) {
                return pool[k]
            }
        }
        return pool[pool.length - 1]
    }

    const say = (i: number, q: LineQuery, out: string[]): void => {
        const l = LINES[i]
        recent.push(i)
        if (recent.length > NO_REPEAT) {
            recent.shift()
        }
        last.push(i)
        out.push(
            l.hint
                ? l.text.replace('{where}', q.hints.get(l.hint) ?? '')
                : l.text
        )
    }

    return {
        last,
        pick(q, person) {
            const out: string[] = []
            last.length = 0
            const golfer = q.role === 'golfer'
            // First a line about the person and the moment.
            let first = draw(q, person, (l) => !l.hint && !l.hole)
            if (first < 0) {
                // All lines of the moment were said: forget the oldest.
                recent.splice(0, Math.ceil(recent.length / 2))
                first = draw(q, person, (l) => !l.hint && !l.hole)
            }
            if (first < 0) {
                first = draw(q, person, isGeneral)
            }
            if (first >= 0) {
                say(first, q, out)
                lastOf.set(person, first)
            }
            // Then often something useful: a tip or the way to a place.
            const r = rand()
            let second = -1
            if (q.hole > 0 && r < (golfer ? 0.5 : 0.3)) {
                second = draw(q, person, (l) => l.hole !== undefined)
            } else if (!golfer && r < 0.62) {
                second = draw(q, person, (l) => l.hint !== undefined)
            }
            if (second >= 0) {
                say(second, q, out)
            }
            return out
        },
    }
}

const COMPASS = [
    'north',
    'north-east',
    'east',
    'south-east',
    'south',
    'south-west',
    'west',
    'north-west',
]

/** The compass point of the way from a to b. North is -z. */
export function compassPoint(
    ax: number,
    az: number,
    bx: number,
    bz: number
): string {
    const bearing = Math.atan2(bx - ax, -(bz - az))
    const k = Math.round(bearing / (Math.PI / 4))
    return COMPASS[((k % 8) + 8) % 8]
}

/**
 * The words for the way to a place: 'just over there', 'a short walk to
 * the east', or 'to the north-west, near the Harbor'.
 */
export function wayText(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    nearPhrase: string
): string {
    const d = Math.hypot(toX - fromX, toZ - fromZ)
    const dir = compassPoint(fromX, fromZ, toX, toZ)
    if (d < 45) {
        return 'just over there'
    }
    if (d < 160) {
        return `a short walk to the ${dir}`
    }
    return nearPhrase
        ? `to the ${dir}, ${nearPhrase}`
        : `a good walk to the ${dir}`
}
