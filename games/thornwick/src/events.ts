import { N } from './config'
import { hyp } from './detmath'
import {
    afford,
    cap,
    compass,
    dropVillager,
    flam,
    nope,
    pay,
    pop,
    tell,
    tellNote,
    villOf,
} from './helpers'
import { lookAt } from './input'
import { ignite, setTerr } from './lords'
import { addSoldier, spawnVillager } from './people'
import {
    evO,
    isHomeKeep,
    isHomeReg,
    isLord,
    ownKeep,
    player,
    resOf,
} from './player'
import { rnd } from './rng'
import { addB, bmap, knows, reg, rivById, season, terrain } from './state'
import { TALES } from './tales'
import { GV } from './vars'

/** An event card: what the player reads and the choices, with what each
    choice does. */
export type Card = {
    title: string
    text: string
    expire?: () => void
    opts: { label: string; cost?: Record<string, number>; act?: () => void }[]
}
/** An event or a tale. make() checks that it can happen now, does what it
    does at once, and returns the facts of its card (plain data), or null.
    card(a) makes the card of those facts: it changes nothing, so a peer
    that loads a snapshot makes the same card again (snapshot.ts). */
export type Tale = { make: () => any; card?: (a: any) => Card }
const talesOf = () => ({ ...EVENTS, ...TALES }) as Record<string, Tale>
/** The card of the event ev of a player, with the acts of its choices. */
export const cardOf = (ev: any): Card => talesOf()[ev.k].card(ev.a)

export const EVENTS: Record<string, Tale> = {
    merchant: {
        make() {
            const R = resOf(evO())
            return { want: R.stone < R.wood ? 'stone' : 'wood' }
        },
        card({ want }) {
            return {
                title: 'A travelling merchant',
                text: 'A trader has pulled his cart up to the gate and lays out his goods.',
                opts: [
                    {
                        label: 'Buy 60 ' + want,
                        cost: { gold: 40 },
                        act() {
                            resOf(evO())[want] += 60
                            tellNote('The merchant unloads 60 ' + want + '.')
                        },
                    },
                    {
                        label: 'Buy 10 weapons',
                        cost: { gold: 45 },
                        act() {
                            resOf(evO()).weapons += 10
                            tellNote('The merchant unloads 10 weapons.')
                        },
                    },
                    {
                        label: 'Sell 80 food',
                        cost: { food: 80 },
                        act() {
                            resOf(evO()).gold += 35
                            tellNote('The merchant pays 35 gold for the food.')
                        },
                    },
                    { label: 'Send him on' },
                ],
            }
        },
    },
    mercs: {
        make() {
            return { g: 70 + 8 * player(evO()).wave }
        },
        card({ g }) {
            return {
                title: 'Swords for hire',
                text: 'Three hard-eyed swordsmen offer to fight under your banner.',
                opts: [
                    {
                        label: 'Hire them',
                        cost: { gold: g },
                        act() {
                            for (let i = 0; i < 3; i++) {
                                addSoldier(
                                    ownKeep(evO()),
                                    player(evO()).kx + 0.5 + i * 0.3,
                                    player(evO()).ky + 2.6,
                                    'sword'
                                )
                            }
                            tellNote('Three mercenaries join your garrison.')
                        },
                    },
                    { label: 'Turn them away' },
                ],
            }
        },
    },
    plague: {
        make() {
            if (villOf(evO()) < 8) {
                return null
            }
            if (
                GV.S.b.some((b?) => b.t === 'chapel' && b.o === evO()) ||
                player(evO()).tech.herbal
            ) {
                tellNote(
                    'Fever is going round the valley, but the care of your ' +
                        (player(evO()).tech.herbal ? 'herbalists' : 'chapel') +
                        ' spares the village.'
                )
                return null
            }
            return {}
        },
        card() {
            const lose = () => {
                for (let i = 0; i < 2 && villOf(evO()) > 2; i++) {
                    dropVillager(evO())
                }
                tell('The fever takes two villagers before it passes.')
            }
            return {
                title: 'Fever in the village',
                text: 'Several villagers have taken ill. A healer is passing through and names her price.',
                expire: lose,
                opts: [
                    {
                        label: 'Pay the healer',
                        cost: { gold: 30 },
                        act() {
                            tellNote(
                                'The healer tends the sick and the fever breaks.'
                            )
                        },
                    },
                    { label: 'Let it pass', act: lose },
                ],
            }
        },
    },
    bandits: {
        make() {
            const cand = GV.regs.filter(
                (rg?) =>
                    knows(evO(), rg.id) &&
                    !isLord(rg.owner) &&
                    !isHomeReg(rg.id)
            )
            if (!cand.length || GV.S.b.some((b?) => b.t === 'camp')) {
                return null
            }
            const rg = cand[(rnd() * cand.length) | 0]
            for (let k = 0; k < 30; k++) {
                const x = Math.round(rg.sx + (rnd() - 0.5) * 8),
                    y = Math.round(rg.sy + (rnd() - 0.5) * 8)
                if (
                    x < 2 ||
                    y < 2 ||
                    x > N - 3 ||
                    y > N - 3 ||
                    reg[x + y * N] !== rg.id ||
                    bmap[x + y * N] ||
                    terrain[x + y * N] >= 3 ||
                    hyp(x - player(evO()).kx, y - player(evO()).ky) < 9
                ) {
                    continue
                }
                if (terrain[x + y * N]) {
                    setTerr(x, y, 0, true)
                }
                const b = addB('camp', x, y, false, 9)
                b.cd = 25
                return { x, y }
            }
            return null
        },
        card({ x, y }) {
            return {
                title: 'Bandits in the wild',
                text:
                    'Outlaws have pitched a camp to the ' +
                    compass(x - player(evO()).kx, y - player(evO()).ky) +
                    '. They will raid your village until the camp is burned out.',
                opts: [
                    {
                        label: 'Show me',
                        act() {
                            // A command runs on every peer: only the
                            // owner's screen moves.
                            if (evO() === GV.me) {
                                lookAt(x, y)
                            }
                        },
                    },
                    { label: 'Noted' },
                ],
            }
        },
    },
    truce: {
        make() {
            const rv = GV.S.riv.filter(
                (r?) => r.awake && !r.dead && r.truce <= 0 && !r.out
            )[0]
            return rv ? { rv: rv.id, g: 40 + 25 * rv.tier } : null
        },
        card({ rv: id, g }) {
            const rv = rivById(id)
            return {
                title: 'An envoy from ' + rv.name,
                text: '"Pay tribute, and my lord will stay his hand for a season."',
                expire() {
                    rv.atkIn = Math.min(rv.atkIn, 40)
                },
                opts: [
                    {
                        label: 'Pay tribute',
                        cost: { gold: g },
                        act() {
                            rv.truce = 240
                            tellNote(
                                rv.name + ' agrees to four minutes of peace.'
                            )
                        },
                    },
                    {
                        label: 'Refuse',
                        act() {
                            rv.atkIn = Math.min(rv.atkIn, 40)
                            tell(
                                'The envoy leaves in anger. ' +
                                    rv.name +
                                    ' will come sooner.'
                            )
                        },
                    },
                ],
            }
        },
    },
    settlers: {
        make() {
            if (pop(evO()) + 3 > cap(evO())) {
                return null
            }
            for (let i = 0; i < 3; i++) {
                spawnVillager(evO(), false)
            }
            tellNote(
                'A family of settlers has heard of Thornwick and joins the village.'
            )
            return null
        },
    },
    lightning: {
        make() {
            if (season() === 3) {
                return null
            }
            const c = GV.S.b.filter(
                (b?) => b.o === evO() && flam(b) && !isHomeKeep(b)
            )
            if (!c.length) {
                return null
            }
            ignite(c[(rnd() * c.length) | 0])
            tell('A summer storm. Lightning sets a roof alight.', {
                key: 'fire',
                tone: 'warn',
            })
            return null
        },
    },
    harvest: {
        make() {
            if (
                season() !== 2 ||
                !GV.S.b.some((b?) => b.t === 'farm' && b.o === evO())
            ) {
                return null
            }
            resOf(evO()).food += 50
            tellNote('A fine harvest. The barns take in 50 extra food.')
            return null
        },
    },
}
export function startEvent() {
    const base = [
        'merchant',
        'merchant',
        'mercs',
        'plague',
        'bandits',
        'truce',
        'settlers',
        'lightning',
        'harvest',
    ]
    // The living world adds its own tales, and tells the lightning story as a storm.
    const ids = base.concat(
        Object.keys(TALES).filter((k?) => !base.includes(k))
    )
    for (let k = 0; k < 4; k++) {
        const id = ids[(rnd() * ids.length) | 0],
            a = (TALES[id] || EVENTS[id]).make()
        if (a) {
            // The card in the state is plain data: the acts of its choices
            // come from cardOf() when they run.
            const c = (TALES[id] || EVENTS[id]).card(a)
            player(evO()).ev = {
                k: id,
                a,
                title: c.title,
                text: c.text,
                opts: c.opts.map((o) =>
                    o.cost
                        ? { label: o.label, cost: o.cost }
                        : { label: o.label }
                ),
                ttl: 45,
                max: 45,
                o: evO(),
            }
            GV.lastEvent = ''
            return
        }
        if (k === 0) {
            return
        }
    }
}
/** Human `who` picks choice i of their event card. */
export function pickEvent(i: number, who: number) {
    const P = player(who),
        ev = P.ev
    if (!ev) {
        return
    }
    const o = ev.opts[i]
    if (!o) {
        return
    }
    GV.evO = who
    if (o.cost) {
        if (!afford(who, o.cost)) {
            if (who === GV.me) {
                nope('You cannot afford that.')
            }
            GV.evO = undefined
            return
        }
        pay(who, o.cost)
    }
    P.ev = null
    const act = cardOf(ev).opts[i].act
    if (act) {
        act()
    }
    GV.evO = undefined
}
