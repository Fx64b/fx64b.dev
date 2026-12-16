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
import { addB, bmap, knows, reg, season, terrain } from './state'
import { TALES } from './tales'
import { GV } from './vars'

export const EVENTS = {
    merchant() {
        const R = resOf(evO()),
            want = R.stone < R.wood ? 'stone' : 'wood'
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
    mercs() {
        const g = 70 + 8 * player(evO()).wave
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
    plague() {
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
    bandits() {
        const cand = GV.regs.filter(
            (rg?) =>
                knows(evO(), rg.id) && !isLord(rg.owner) && !isHomeReg(rg.id)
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
                            lookAt(x, y)
                        },
                    },
                    { label: 'Noted' },
                ],
            }
        }
        return null
    },
    truce() {
        const rv = GV.S.riv.filter(
            (r?) => r.awake && !r.dead && r.truce <= 0 && !r.out
        )[0]
        if (!rv) {
            return null
        }
        const g = 40 + 25 * rv.tier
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
                        tellNote(rv.name + ' agrees to four minutes of peace.')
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
    settlers() {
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
    lightning() {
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
    harvest() {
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
            ev = (TALES[id] || EVENTS[id])()
        if (ev) {
            ev.ttl = ev.max = 45
            ev.o = evO()
            player(evO()).ev = ev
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
    if (o.act) {
        o.act()
    }
    GV.evO = undefined
}
