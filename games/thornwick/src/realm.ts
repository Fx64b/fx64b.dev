/*
 * What makes each realm its own and how its story is told:
 * - Boons: at the start of a realm you choose one gift out of three.
 * - The chronicle: the great moments of the realm, with the day they came.
 * - Renown: a score for the realm, shown with the chronicle at the end.
 */
import { issue } from './cmd'
import { $, DAYLEN, DIFF_KEY, SEASONLEN, SEASONS } from './config'
import { pop, puff } from './helpers'
import { mulberry } from './noise'
import { type Player, inPlay, me, ownKeep, player, soleHuman } from './player'
import { GV } from './vars'

export type Boon = { id: string; name: string; text: string }

/* Each boon is checked where its rule lives: player(o).boon === id. */
export const BOONS: Boon[] = [
    {
        id: 'fertile',
        name: 'Fertile valley',
        text: 'Farms harvest a fifth more.',
    },
    {
        id: 'iron',
        name: 'Iron hills',
        text: 'Iron mines dig 1 more ore each trip, and you start with 10 tools.',
    },
    {
        id: 'hands',
        name: 'Many hands',
        text: 'New villagers come a quarter faster.',
    },
    {
        id: 'masons',
        name: "Masons' guild",
        text: 'Walls, towers and gatehouses take a sixth less damage.',
    },
    {
        id: 'merchants',
        name: 'Market town',
        text: 'Markets earn a third more gold.',
    },
    {
        id: 'warriors',
        name: 'Warrior blood',
        text: 'Soldiers have a fifth more health.',
    },
    {
        id: 'treasury',
        name: 'Old treasury',
        text: 'Start with 150 more gold, 100 more stone and 100 more wood.',
    },
]
export const boonOf = (id?: string) => BOONS.find((b) => b.id === id) || null

/* ---------- the chronicle ---------- */
function when(t: number) {
    return (
        'Day ' +
        (((t / DAYLEN) | 0) + 1) +
        ', ' +
        SEASONS[((t / SEASONLEN) | 0) % 4].toLowerCase()
    )
}
/** Add a line to the chronicle of the human player. The callers tell the story
    of Thornwick, so this writes to soleHuman() until a second human exists. */
/** A line in the chronicle of human o (by default the realm of the
    village-wide events, until each has their own). */
export function chron(text: string, o: number = soleHuman()) {
    if (!GV.S) {
        return
    }
    player(o).chron.push({ t: GV.S.t, text })
}
GV.chron = chron

/* Milestones that no single event marks: the size of the village and of the land. */
const POP_MARKS = [25, 50, 100],
    LAND_MARKS = [3, 6, 10, 15]
export function chronTick() {
    const S = GV.S
    if (!S || S.over) {
        return
    }
    for (const P of inPlay()) {
        if (P.boon) {
            chronMarks(P)
        }
    }
}
function chronMarks(P: Player) {
    const marks = P.marks,
        o = P.id,
        p = pop(o)
    for (const m of POP_MARKS) {
        if (p >= m && !marks['p' + m]) {
            marks['p' + m] = 1
            chron(m + ' people now lived in ' + P.name + '.', o)
        }
    }
    const lands = GV.regs.reduce((n, rg) => n + (rg.owner === o ? 1 : 0), 0)
    for (const m of LAND_MARKS) {
        if (lands >= m && !marks['l' + m]) {
            marks['l' + m] = 1
            chron('The banner of ' + P.name + ' flew over ' + m + ' lands.', o)
        }
    }
}

/* ---------- renown ---------- */
const DIFF_MUL = [0.6, 0.8, 1, 1.25, 1.5]
export function renown() {
    const S = GV.S
    if (!S) {
        return 0
    }
    const P = me(),
        deeds = Object.keys(P.deeds).length,
        lands = GV.regs.reduce((n, rg) => n + (rg.owner === P.id ? 1 : 0), 0),
        cath = S.b.find((b) => b.o === P.id && b.t === 'cathedral' && !b.dead),
        raw =
            20 * deeds +
            15 * P.wave +
            100 * P.taken +
            10 * lands +
            Math.floor(pop(P.id) / 2) +
            40 * ((ownKeep(P.id) ? ownKeep(P.id).lvl : 1) - 1) +
            60 * (cath ? cath.stage || 0 : 0) +
            (S.won && S.winner === P.id ? 300 : 0)
    return Math.round(raw * (DIFF_MUL[S.diff] ?? 1))
}
const BEST_KEY = DIFF_KEY + '.best'
function bestRenown(now: number) {
    let best = 0
    try {
        best = +(localStorage.getItem(BEST_KEY) || 0)
        if (now > best) {
            localStorage.setItem(BEST_KEY, String(now))
        }
    } catch {
        // storage can be blocked (private mode); the score still shows
    }
    return best
}

export function chronicleHTML(final?: boolean) {
    const S = GV.S,
        list = S ? me().chron : [],
        r = renown(),
        best = final ? bestRenown(r) : 0,
        b = boonOf(S ? me().boon : '')
    return (
        '<p class="renown"><b>Renown ' +
        r.toLocaleString('en') +
        '</b>' +
        (final
            ? best && best >= r
                ? '<span class="note"> Your best: ' +
                  best.toLocaleString('en') +
                  '</span>'
                : best
                  ? '<span class="note"> A new best! Before: ' +
                    best.toLocaleString('en') +
                    '</span>'
                  : ''
            : '<span class="note"> so far</span>') +
        '</p>' +
        (b
            ? '<p class="note">Boon of the realm: ' +
              b.name.toLowerCase() +
              '.</p>'
            : '') +
        '<ol class="chron">' +
        (list.length
            ? list
                  .map(
                      (e) =>
                          '<li><time>' +
                          when(e.t) +
                          '</time><span>' +
                          e.text +
                          '</span></li>'
                  )
                  .join('')
            : '<li class="empty">Nothing is written yet.</li>') +
        '</ol>'
    )
}
/* The chronicle under the last words of a realm. */
GV.renderChronicle = () => {
    const el = $('#overChron')
    if (el) {
        el.innerHTML =
            '<h3>The chronicle of Thornwick</h3>' + chronicleHTML(true)
    }
}

/* ---------- choosing a boon ---------- */
GV.boonOpen = false
export function showBoons() {
    const S = GV.S
    if (!S || me().boon) {
        return
    }
    // Three different boons, drawn from the seed of this realm. The offer is
    // a menu and not a tick, so it must not draw from the simulation's numbers.
    const pool = BOONS.slice(),
        r = mulberry(S.seed + 7)
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1))
        ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    const pick = pool.slice(0, 3)
    $('#boonCards').innerHTML = pick
        .map(
            (b) =>
                '<button class="boon" type="button" data-boon="' +
                b.id +
                '"><b>' +
                b.name +
                '</b><span>' +
                b.text +
                '</span></button>'
        )
        .join('')
    GV.boonOpen = true
    $('#boonLead').textContent =
        'No two realms are alike. Choose one gift for ' +
        me().name +
        '. It lasts as long as the realm.'
    $('#boon').hidden = false
    ;($('#boonCards').querySelector('button') as HTMLElement)?.focus()
}
export function applyBoon(id: string, o = soleHuman()) {
    const S = GV.S,
        b = boonOf(id)
    if (!S || !b) {
        return
    }
    const P = player(o),
        R = P.res
    // One boon for each realm.
    if (P.boon) {
        return
    }
    P.boon = id
    if (id === 'iron') {
        R.tools = (R.tools || 0) + 10
    } else if (id === 'treasury') {
        R.gold += 150
        R.stone += 100
        R.wood += 100
    }
    chron(
        P.name + ' was founded, blessed with ' + b.name.toLowerCase() + '.',
        o
    )
    puff(P.kx + 0.5, P.ky + 0.5, 12, '#e0b23a')
    if (o === GV.me) {
        closeBoons()
    }
}
/** The boon cards go away. */
export function closeBoons() {
    GV.boonOpen = false
    $('#boon').hidden = true
    GV.hud?.()
}
$('#boonCards').addEventListener('click', (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>('[data-boon]')
    if (c) {
        issue('boon', { id: c.dataset.boon })
        // In a shared game the command runs later; the cards go now.
        closeBoons()
    }
})
