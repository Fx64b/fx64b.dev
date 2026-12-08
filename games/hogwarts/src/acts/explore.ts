/* Exploring, secrets, the night and the caretaker, and detention. */
import { placements } from '../core/routine'
import { addXp, energy, gold, item, note, points, rank, stat, trait } from '../core/stats'
import { G, dayStamp } from '../core/state'
import { lessonAt } from '../core/time'
import { CARDS } from '../data/cards'
import { addAction, here, on, play, refresh } from '../flow'
import { modules } from '../modules'
import { toast } from '../ui/dom'
import { rulesBroken } from '../ui/places'
import type { Dlg } from '../ui/talk'

const rnd = <T>(a: T[]) => a[(Math.random() * a.length) | 0]

export function giveCard(rare = false): string | null {
    const left = CARDS.filter((c) => !G.cards.includes(c.id) && (rare || !c.rare))
    const c = left.length ? rnd(left) : null
    if (!c) {
        toast('A card you already have. You give it to a first year.')
        return null
    }
    G.cards.push(c.id)
    toast(`New wizard card: ${c.name}`, 'big')
    stat('cards')
    return c.id
}

/* Castle lore you can find. */
const LORE = [
    'A note scratched into a desk: "The third stair on the left of the Grand Staircase vanishes on Tuesdays."',
    'A torn page: "...the founders argued for a year about whether to let in students who could not pay. Hufflepuff won."',
    'Carved into a window sill: "R.A. + M.T. forever, 1953".',
    'A list in old ink: "Things not to feed the giant squid: toast (too dry), first years (rude)."',
    'A note under a loose stone: "If you are reading this, you are also late for Potions."',
    'A sign that someone painted over: "Duelling Club: champions 1971-1975: S. Tumblewick? No: P. Tumblewick."',
    'A drawing of the castle with a door on the seventh floor that is not on any plan.',
    'A sweet wrapper and a note: "Pear. Tickle. Trust me."',
]

interface Find {
    w: number
    ok?: () => boolean
    run: (d: Dlg) => Promise<void> | void
}
function finds(place: string): Find[] {
    const night = G.part === 3
    const f: Find[] = [
        {
            w: 6,
            run: async (d) => {
                const n = 1 + ((Math.random() * (night ? 4 : 3)) | 0)
                await d.narr(rnd(['Under a loose stone you find some coins.', 'A Galleon glints in a dusty corner.', 'In the pocket of an old cloak: money.']))
                gold(n)
            },
        },
        {
            w: 3,
            ok: () => CARDS.some((c) => !c.rare && !G.cards.includes(c.id)),
            run: async (d) => {
                await d.narr('Behind a tapestry: a wizard card that somebody lost.')
                giveCard()
            },
        },
        {
            w: 3,
            run: async (d) => {
                const it = rnd(['frog', 'beans', 'cake'])
                await d.narr('Somebody left a sweet here. Finders keepers.')
                item(it)
            },
        },
        {
            w: 4,
            run: async (d) => {
                const k = (G.flags.lore ||= []) as number[]
                const left = LORE.map((_, i) => i).filter((i) => !k.includes(i))
                if (!left.length) {
                    await d.narr('You look around carefully. Nothing new.')
                    return
                }
                const i = rnd(left)
                k.push(i)
                await d.narr(LORE[i])
                G.notes.push(LORE[i])
                trait('wit', 1)
            },
        },
        {
            w: 3,
            run: async (d) => {
                await d.narr(rnd(['You find dust, a lost sock and a very old bogey. Nothing useful.', 'A portrait snores at you. Nothing else here.', 'A ghost floats through the wall, apologises, and floats away.']))
            },
        },
    ]
    // place secrets
    if (place === 'hall' || place === 'courtyard') {
        f.push({
            w: 3,
            ok: () => !G.flags.kitchens,
            run: async (d) => {
                await d.narr('You follow two house-elves with an empty tray down a stair to a painting of a bowl of fruit. One of them tickles the pear. The pear giggles, and becomes a door handle!')
                G.flags.kitchens = true
                note('You found the way into the kitchens.')
                toast('New place: the Kitchens', 'big')
            },
        })
    }
    if (place === 'corridor') {
        f.push({
            w: 4,
            ok: () => !G.flags.ror && (G.year >= 2 || G.week >= 10) && rank('wit') >= 2,
            run: async (d) => {
                await d.narr('You walk up and down the empty corridor, thinking hard: I need a place to think. A place to be alone. Three times...')
                await d.narr('A door appears in the bare wall. A real door, with a brass handle.')
                G.flags.ror = true
                note('You found the Room of Requirement.')
                toast('New place: the Room of Requirement', 'big')
                trait('wit', 3)
            },
        })
        f.push({
            w: 3,
            ok: () => night && G.year >= 3 && !G.flags.wanderMap && G.spells.includes('alohomora'),
            run: async (d) => {
                await d.narr('Mr Grubb\'s office door is locked. Alohomora! Inside, a drawer: "CONFISCATED AND HIGHLY DANGEROUS". Under the dungbombs, an old, blank piece of parchment.')
                await d.narr('When you touch it with your wand, ink spreads over it: a map of the castle, with tiny names that move. The Wanderer\'s Map!')
                G.flags.wanderMap = true
                note('You have the Wanderer\'s Map. At night it shows Mr Grubb.')
                toast('The Wanderer\'s Map: the caretaker shows on your map at night', 'big')
            },
        })
        f.push({
            w: 2,
            ok: () => G.year >= 3,
            run: async (d) => {
                await d.narr('A wardrobe shakes and rattles. Something comes out: your worst fear. A boggart!')
                if (G.spells.includes('riddikulus')) {
                    await d.me('Riddikulus!')
                    await d.narr('The thing trips over its own feet and turns into a balloon. It floats away with a sad hiss.')
                    addXp('defence', 30)
                    trait('courage', 3)
                } else {
                    await d.narr('You run. Your heart pounds for an hour.')
                    energy(-10, true)
                }
            },
        })
    }
    if (place === 'library') {
        f.push({
            w: 4,
            ok: () => night && G.spells.includes('lumos'),
            run: async (d) => {
                await d.narr('Lumos! The Restricted Section. The books whisper. One of them screams when you open it, but you read a page about counter-curses first.')
                addXp('defence', 25)
                addXp('charms', 15)
                trait('courage', 1)
            },
        })
    }
    if (place === 'lake' || place === 'forest' || place === 'hut') {
        f.push({
            w: 3,
            run: async (d) => {
                await d.narr(rnd(['A bowtruckle watches you from a branch and throws a twig at you.', 'You find a feather from something very big.', 'A unicorn hair, silver, caught on a thorn. You keep it.']))
                addXp('creatures', 10)
                addXp('herbology', 8)
            },
        })
    }
    if (place === 'astro' || place === 'owlery') {
        f.push({
            w: 2,
            ok: () => !G.cards.includes('squid') && place === 'astro',
            run: async (d) => {
                await d.narr('From up here you see the lake. Something huge waves a tentacle at you. On the floor by your feet: a rare card, The Giant Squid.')
                G.cards.push('squid')
                toast('Rare wizard card: The Giant Squid', 'big')
            },
        })
    }
    return f
}

/** Night: the caretaker may catch you. Returns true if caught. */
export async function nightRisk(extra = 0): Promise<boolean> {
    if (G.part !== 3) {
        return false
    }
    const p = here()
    if (!p || !rulesBroken(p)) {
        return false
    }
    const grubbHere = placements(G).get('grubb') === p.id
    let chance = (grubbHere ? 0.7 : 0.18) + extra
    if (G.flags.grubbSoft) {
        chance *= 0.6
    }
    if (Math.random() > chance) {
        return false
    }
    let k = 0
    await play(async (d) => {
        await d.narr('A meow. A yellow-eyed cat sits in the dark, watching you. Then a lamp, and footsteps: Mr Grubb!')
        k = await d.choose([
            { t: 'Hide behind a tapestry (Wit)', need: () => true },
            { t: 'Run for it (Courage)', need: () => true },
            'Give up',
        ])
    })
    const escape = k === 0 ? 0.15 + rank('wit') * 0.12 : k === 1 ? 0.15 + rank('courage') * 0.12 : 0
    if (Math.random() < escape) {
        await play((d) => d.narr(k === 0 ? 'You hold your breath. The lamp passes by. Mrs Pinch stares at the tapestry a long time, then leaves.' : 'You run through a secret shortcut and up two staircases. Safe!'))
        trait(k === 0 ? 'wit' : 'courage', 2)
        return false
    }
    await play(async (d) => {
        await d.say('grubb', 'Out of bed! Out of BED! Oh, you are in trouble now. Detention, and points, lots of points!', 'cross')
    })
    points(-10, 'out of bed at night')
    G.flags.detention = dayStamp() + 1
    note('Caught out of bed at night. Detention tomorrow evening.')
    stat('caught')
    // back to bed
    const { goPlace } = await import('../flow')
    await goPlace('dorm', { force: true, quiet: true })
    return true
}

modules.push(() => {
    addAction({
        id: 'explore',
        label: () => (G.part === 3 ? 'Explore in the dark' : 'Explore'),
        desc: 'Look around for secrets, lost things and coins.',
        kind: 'explore',
        main: true,
        energy: 12,
        order: 30,
        where: (p) => !['dorm', 'common'].includes(p.id) && p.area !== 'village',
        when: () => {
            if (lessonAt(G)) {
                return 'Not during a lesson'
            }
            const p = here()
            if (G.part === 3 && !G.spells.includes('lumos')) {
                return 'You need Lumos to explore at night'
            }
            if (G.flags['explored.' + p.id] === dayStamp()) {
                return 'You looked here today'
            }
            return true
        },
        run: async () => {
            const p = here()
            G.flags['explored.' + p.id] = dayStamp()
            stat('explore')
            if (await nightRisk(0.05)) {
                return
            }
            const list = finds(p.id).filter((f) => !f.ok || f.ok())
            const total = list.reduce((s, f) => s + f.w, 0)
            let r = Math.random() * total
            let pick = list[0]
            for (const f of list) {
                r -= f.w
                if (r < 0) {
                    pick = f
                    break
                }
            }
            await play((d) => pick.run(d))
            trait('courage', G.part === 3 ? 1 : 0)
        },
    })
    addAction({
        id: 'frog',
        label: 'Open a chocolate frog',
        desc: 'Catch it before it jumps away. Each has a wizard card.',
        order: 71,
        when: () => ((G.inv.frog || 0) > 0 ? true : false),
        run: async () => {
            item('frog', -1, true)
            if (Math.random() < 0.15) {
                toast('The frog jumps out of the window! At least you have the card.')
            } else {
                energy(10)
            }
            giveCard(Math.random() < 0.08)
        },
    })
    // Going out at night: a check each time you arrive in a forbidden place.
    on.enter.push(async (p) => {
        if (G.part === 3 && rulesBroken(p)) {
            await nightRisk()
            refresh()
        }
    })
    // Detention takes the evening.
    on.part.push(async () => {
        if (G.part === 2 && G.flags.detention && G.flags.detention <= dayStamp()) {
            G.flags.detention = 0
            await play(async (d) => {
                await d.say('grubb', 'Detention. Trophies. Every one of them. With a cloth. No magic.', 'happy')
                await d.narr('Three hours later your arms ache and every cup in the trophy room shines.')
            })
            energy(-15, true)
            return 'skip' as const
        }
    })
})
