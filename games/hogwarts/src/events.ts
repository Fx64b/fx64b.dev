import { KX, KY } from './config'
import { afford, cap, flam, pay, pop, toast } from './helpers'
import { ignite } from './lords'
import { addSoldier, spawnVillager } from './people'
import { season } from './state'
import { TALES } from './tales'
import { GV } from './vars'

export const EVENTS = {
    merchant() {
        const want = GV.S.res.stone < GV.S.res.wood ? 'stone' : 'wood'
        return {
            title: 'A peddler from Diagon Alley',
            text: 'A witch with a bottomless trunk has set up by the Great Hall and lays out her goods.',
            opts: [
                {
                    label: 'Buy 60 ' + want,
                    cost: { gold: 40 },
                    act() {
                        GV.S.res[want] += 60
                        toast(
                            'The peddler unpacks 60 ' +
                                want +
                                ' from her trunk.'
                        )
                    },
                },
                {
                    label: 'Buy 12 books',
                    cost: { gold: 35 },
                    act() {
                        GV.S.res.books += 12
                        toast('Twelve books go to the library.')
                    },
                },
                {
                    label: 'Sell 80 food',
                    cost: { food: 80 },
                    act() {
                        GV.S.res.gold += 35
                        toast('The peddler pays 35 Galleons for the food.')
                    },
                },
                { label: 'Send her on' },
            ],
        }
    },
    aurors() {
        if (!(GV.S.dark && GV.S.dark.on) || GV.S.dark.won) {
            return null
        }
        return {
            title: 'Aurors on leave',
            text: 'Three Aurors offer to guard the castle while the Dark years last.',
            opts: [
                {
                    label: 'Take them in',
                    cost: { gold: 90 },
                    act() {
                        for (let i = 0; i < 3; i++) {
                            addSoldier(
                                GV.keep,
                                KX + 0.5 + i * 0.3,
                                KY + 2.6,
                                'order'
                            )
                        }
                        toast('Three Aurors join the defenders of Hogwarts.')
                    },
                },
                { label: 'Thank them, no' },
            ],
        }
    },
    plague() {
        if (GV.S.vill.length < 8) {
            return null
        }
        if (GV.S.b.some((b?) => b.t === 'hospital' && b.o === 0)) {
            toast(
                'Dragon pox is going round the valley, but the Hospital Wing sends potions and spares the village.'
            )
            return null
        }
        const lose = () => {
            for (let i = 0; i < 2 && GV.S.vill.length > 2; i++) {
                GV.S.vill.pop()
            }
            toast(
                'Two villagers leave Hogsmeade to recover at St Mungo\u2019s.'
            )
        }
        return {
            title: 'Dragon pox in Hogsmeade',
            text: 'Several villagers are covered in green spots. A healer from St Mungo\u2019s names her price.',
            expire: lose,
            opts: [
                {
                    label: 'Pay the healer',
                    cost: { gold: 30 },
                    act() {
                        toast('The healer brews a cure and the spots fade.')
                    },
                },
                { label: 'Let it pass', act: lose },
            ],
        }
    },
    inspector() {
        if (!GV.S.sch || GV.S.sch.year < 1) {
            return null
        }
        return {
            title: 'A Ministry inspector',
            text: 'A small woman in pink arrives with a clipboard. She wants to see the accounts.',
            expire() {
                GV.S.sch.rep = Math.max(0, GV.S.sch.rep - 4)
            },
            opts: [
                {
                    label: 'Show her the books',
                    cost: { gold: 40 },
                    act() {
                        GV.S.sch.rep = Math.min(100, GV.S.sch.rep + 5)
                        toast(
                            'The inspector leaves, almost pleased. The school is better known.'
                        )
                    },
                },
                {
                    label: 'Show her the door',
                    act() {
                        GV.S.sch.rep = Math.max(0, GV.S.sch.rep - 4)
                        toast(
                            'Her report is not kind. Fewer families trust the school.'
                        )
                    },
                },
            ],
        }
    },
    feast() {
        const s = GV.S.sch
        if (!s || !s.roll.some((u?) => u.here) || GV.S.res.food < 60) {
            return null
        }
        return {
            title: 'A feast night',
            text: 'The house-elves offer to cook a great feast in the Great Hall.',
            opts: [
                {
                    label: 'Hold the feast',
                    cost: { food: 60 },
                    act() {
                        s.joy = Math.min(1, s.joy + 0.35)
                        toast(
                            'Pumpkin pasties, treacle tart and floating candles. The students are delighted.'
                        )
                    },
                },
                { label: 'Not tonight' },
            ],
        }
    },
    settlers() {
        if (pop() + 3 > cap()) {
            return null
        }
        for (let i = 0; i < 3; i++) {
            spawnVillager(false)
        }
        toast(
            'A family of witches and wizards has heard of Hogsmeade and moves into the village.'
        )
        return null
    },
    lightning() {
        if (season() === 3) {
            return null
        }
        const c = GV.S.b.filter((b?) => b.o === 0 && flam(b) && b !== GV.keep)
        if (!c.length) {
            return null
        }
        ignite(c[(Math.random() * c.length) | 0])
        toast('A summer storm. Lightning has set a roof alight.')
        return null
    },
    harvest() {
        if (
            season() !== 2 ||
            !GV.S.b.some(
                (b?) => (b.t === 'farm' || b.t === 'pumpkin') && b.o === 0
            )
        ) {
            return null
        }
        GV.S.res.food += 50
        toast('A fine pumpkin harvest. The stores take in 50 extra food.')
        return null
    },
}
export function startEvent() {
    const ids = [
        'merchant',
        'merchant',
        'aurors',
        'plague',
        'inspector',
        'feast',
        'feast',
        'settlers',
        'lightning',
        'harvest',
    ]
    for (let k = 0; k < 4; k++) {
        const id = ids[(Math.random() * ids.length) | 0],
            ev = (TALES[id] || EVENTS[id])()
        if (ev) {
            ev.ttl = ev.max = 45
            GV.S.ev = ev
            GV.lastEvent = ''
            return
        }
        if (k === 0) {
            return
        }
    }
}
export function pickEvent(i?) {
    const ev = GV.S.ev
    if (!ev) {
        return
    }
    const o = ev.opts[i]
    if (!o) {
        return
    }
    if (o.cost) {
        if (!afford(o.cost)) {
            toast('You cannot afford that.')
            return
        }
        pay(o.cost)
    }
    GV.S.ev = null
    if (o.act) {
        o.act()
    }
}
