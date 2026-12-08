/* The Dark years. They begin when the Great Hall becomes the Great Castle.
   After one school year of peace the Dark side attacks, about once a school
   year, in four steps:

   1  dementors drift over the grounds and drain the students' joy
   2  Death Eaters raid Hogsmeade, then climb to the castle
   3  Death Eaters with giants and acromantulas break the ward
   4  the final battle: wave after wave. Hold the Great Hall and you win.

   The attackers are ordinary raiders of side 9 (lords.ts moves them); only
   their look changes. Dementors are moved here. */
import { DEF, DF, N } from './config'
import { freeNear, puff, toast } from './helpers'
import { spawnEnemy } from './lords'
import { hapAvg, present } from './school'
import { terrain } from './state'
import { GV } from './vars'
import { STX, STY, VX, VY, Z_FOREST, Z_MOUNT, zone } from './world'

const t = () => GV.S.t
const YEAR = 540
export const STEPS = [
    'Dementors',
    'Death Eaters in Hogsmeade',
    'The castle attacked',
    'The final battle',
]
const D = () => GV.S.dark
export const darkOn = () => !!(GV.S && GV.S.dark && GV.S.dark.on)

GV.darkStart = () => {
    const S = GV.S
    if (S.dark && S.dark.on) {
        return
    }
    S.dark = {
        on: true,
        step: 0,
        next: t() + YEAR,
        att: false,
        waves: 0,
        won: false,
        hid: [],
    }
    toast(
        'The Great Castle stands, and the Dark side has noticed. You can now raise the ward round the grounds: drag ward stones in the Defence tab. In one school year, the first attack comes.',
        { warn: true }
    )
    GV.chron?.('The Great Castle was finished. The Dark years began.')
}
/** The Dark side's banner number: the outlaws' side, reused. */
const FAC = 9
/* Where an attack comes from. */
function edgeTile(pred?) {
    for (let k = 0; k < 600; k++) {
        const x = 3 + ((Math.random() * (N - 6)) | 0),
            y = 3 + ((Math.random() * (N - 6)) | 0)
        if (pred(x, y) && terrain[x + y * N] !== 3) {
            return freeNear(x, y, 3)
        }
    }
    return null
}
function fromForest() {
    return edgeTile(
        (x?, y?) =>
            zone[x + y * N] === Z_FOREST &&
            Math.abs(Math.hypot(x - GV.keep.cx, y - GV.keep.cy) - 38) < 8
    )
}
function fromMountains() {
    return edgeTile(
        (x?, y?) =>
            zone[x + y * N] === Z_MOUNT &&
            Math.abs(Math.hypot(x - GV.keep.cx, y - GV.keep.cy) - 36) < 8
    )
}
/* A host of Death Eaters, with what step needs. pw sets their strength. */
function host(at?, list?, pw?, wp?) {
    if (!at) {
        return 0
    }
    let n = 0
    for (const [type, look, k] of list) {
        for (let i = 0; i < k; i++) {
            const p = freeNear(
                at[0] + (Math.random() - 0.5) * 4,
                at[1] + (Math.random() - 0.5) * 4,
                3
            )
            const e = spawnEnemy(
                FAC,
                type,
                type === 'looter' ? 'loot' : null,
                pw,
                p[0],
                p[1],
                'atk'
            )
            e.look = look
            e.dark = 1
            if (wp) {
                e.wp = wp
                e.wpT = 0
            }
            n++
        }
    }
    return n
}
function dementors(n?) {
    const at = fromMountains() || fromForest()
    if (!at) {
        return 0
    }
    for (let i = 0; i < n; i++) {
        const e: any = {
            type: 'dementor',
            look: 'dementor',
            mon: 1,
            dark: 1,
            mode: 'mon',
            side: 1,
            fac: FAC,
            x: at[0] + (Math.random() - 0.5) * 6,
            y: at[1] + (Math.random() - 0.5) * 6,
            ox: 0,
            oy: 0,
            hp: 90 * (DF().hp || 1),
            max: 90 * (DF().hp || 1),
            mor: 100,
            rout: 0,
            cd: 0,
            walk: 0,
            face: 1,
            moving: true,
            v: 0,
            sp: 1.1,
            born: t(),
            st: 'go',
            ang: Math.random() * 7,
        }
        GV.S.en.push(e)
    }
    return n
}
function attack() {
    const d = D(),
        pw = (5 + d.step * 3) * (DF().pow || 1),
        diff = DF().atk ? 1 / DF().atk : 1,
        k = (v?) => Math.max(1, Math.round(v * diff))
    let n: number
    switch (d.step) {
        case 0:
            n = dementors(k(8))
            toast(
                'Dementors drift over the grounds. Students near them lose all joy. Patronus beacons keep them out, and Expecto Patronum drives them off.',
                { warn: true }
            )
            break
        case 1: {
            // From the south: through the station and Hogsmeade first.
            const at = freeNear(STX + 6, Math.min(N - 4, STY + 10), 4)
            n = host(
                at,
                [
                    ['raider', 'deatheater', k(7)],
                    ['looter', 'deatheater', k(4)],
                    ['earcher', 'deatheater', k(3)],
                ],
                pw,
                [VX, VY]
            )
            toast(
                'Death Eaters apparate near the station and march on Hogsmeade. The Order in the Hog’s Head and your towers must stop them.',
                { warn: true }
            )
            break
        }
        case 2:
            n =
                host(
                    fromForest(),
                    [
                        ['raider', 'deatheater', k(9)],
                        ['earcher', 'deatheater', k(5)],
                        ['brute', 'spider', k(4)],
                        ['ram', 'giant', k(1)],
                    ],
                    pw
                ) +
                host(
                    fromMountains(),
                    [
                        ['raider', 'deatheater', k(5)],
                        ['brute', 'giant', k(1)],
                    ],
                    pw
                ) +
                dementors(k(4))
            toast(
                'The Dark side attacks the castle with giants and acromantulas. They will try to break the ward.',
                { warn: true }
            )
            break
        default:
            d.waves = 3
            d.waveT = 0
            n = finalWave()
            toast(
                'The final battle begins. Three waves will come. Hold the Great Hall, and the school is saved.',
                { warn: true }
            )
    }
    d.att = n > 0
    d.attT = t()
    GV.flowDirty = true
    GV.chron?.('The Dark side attacked: ' + STEPS[Math.min(3, d.step)] + '.')
}
function finalWave() {
    const d = D(),
        pw = (16 + (3 - d.waves) * 4) * (DF().pow || 1)
    d.waves--
    d.waveT = t()
    return (
        host(
            fromForest(),
            [
                ['raider', 'deatheater', 10],
                ['earcher', 'deatheater', 6],
                ['brute', 'spider', 4],
                ['ram', 'giant', 1],
                ['hero', 'deatheater', d.waves === 0 ? 1 : 0],
            ],
            pw
        ) +
        host(
            fromMountains(),
            [
                ['raider', 'deatheater', 6],
                ['brute', 'giant', 2],
                ['catapult', 'giant', 1],
            ],
            pw
        ) +
        dementors(5)
    )
}
const foes = () => GV.S.en.filter((e?) => e.dark && !e.dead)

export function darkTick(dt?) {
    const d = D()
    if (!d || !d.on) {
        return
    }
    wardCharge(dt)
    for (const e of GV.S.en) {
        if (e.type === 'dementor' && !e.dead) {
            dementorStep(e, dt)
        }
    }
    if (d.won) {
        return
    }
    if (!d.att) {
        if (t() > d.next) {
            attack()
        }
        return
    }
    const left = foes().length
    if (d.step >= 3 && d.waves > 0 && (left < 6 || t() - d.waveT > 120)) {
        finalWave()
        toast('Another wave comes out of the dark.', { warn: true })
        return
    }
    if (left === 0 || t() - d.attT > 300) {
        // The attack is over.
        for (const e of foes()) {
            e.mode = 'flee'
            e.path = null
        }
        d.att = false
        bringBack()
        if (d.step >= 3) {
            d.won = true
            if (GV.S.sch) {
                GV.S.sch.rep += 30
            }
            toast(
                'Victory! The castle held and the Dark side is broken. Hogwarts goes on in peace.',
                { warn: true }
            )
            GV.chron?.('The castle held through the final battle. Victory.')
            GV.endScreen?.(true)
        } else {
            toast(
                'The attack is over. The castle held. ' +
                    'Repair the damage: the next attack comes in about a school year.'
            )
            d.step++
            d.next = t() + YEAR * 0.85
        }
    }
}
/* Ward stones draw strength from the castle and mend over time. */
function wardCharge(dt?) {
    for (const b of GV.S.b) {
        if (b.t === 'ward' && b.o === 0 && !b.dead && b.hp < b.max) {
            b.hp = Math.min(b.max, b.hp + b.max * 0.008 * dt)
        }
    }
}
/* Dementors: they drift toward the students, drain joy near them, and
   cannot enter the light of a Patronus beacon. */
const beacons = () =>
    GV.S.b.filter((b?) => b.t === 'beacon' && b.o === 0 && !b.dead)
function dementorStep(e?, dt?) {
    if (e.stun > 0) {
        e.stun -= dt
    }
    e.walk += dt
    e.moving = true
    if (e.st === 'flee' || t() - e.born > 160) {
        const dx = e.x - GV.keep.cx,
            dy = e.y - GV.keep.cy,
            m = Math.hypot(dx, dy) || 1
        e.x += (dx / m) * e.sp * 2 * dt
        e.y += (dy / m) * e.sp * 2 * dt
        if (m > 45) {
            e.dead = true
        }
        return
    }
    // Drift toward the nearest student, with a slow circling.
    const P = present().filter((u?) => !u.inside)
    let tx = GV.keep.cx,
        ty = GV.keep.cy,
        bd = 1e9
    for (const u of P) {
        const dd = Math.hypot(u.x - e.x, u.y - e.y)
        if (dd < bd) {
            bd = dd
            tx = u.x
            ty = u.y
        }
    }
    e.ang += dt * 0.8
    tx += Math.cos(e.ang) * 1.5
    ty += Math.sin(e.ang) * 1.5
    let dx = tx - e.x,
        dy = ty - e.y
    // The light of a beacon pushes them back.
    for (const b of beacons()) {
        const r = DEF.beacon.reach || 7,
            bx = e.x - b.cx,
            by = e.y - b.cy,
            dd = Math.hypot(bx, by)
        if (dd < r) {
            dx = bx
            dy = by
            if (!e.burnT || t() - e.burnT > 1) {
                e.burnT = t()
                puff(e.x, e.y, 3, '#e8f4ff')
            }
        }
    }
    const m = Math.hypot(dx, dy) || 1
    if (m > 0.3) {
        e.x += (dx / m) * e.sp * dt
        e.y += (dy / m) * e.sp * dt
        if (Math.abs(dx - dy) > 0.01) {
            e.face = dx - dy > 0 ? 1 : -1
        }
    }
    // Despair: students close by lose happiness; the school loses joy.
    if ((e.cd -= dt) <= 0) {
        e.cd = 1
        const s = GV.S.sch
        for (const u of P) {
            if (Math.hypot(u.x - e.x, u.y - e.y) < 3) {
                u.hap = Math.max(0, u.hap - 0.04)
                if (s) {
                    s.joy = Math.max(0, s.joy - 0.01)
                    s.safe = Math.max(0, s.safe - 0.01)
                }
            }
        }
    }
}
/** Expecto Patronum: dementors within r of x, y flee. Returns how many. */
GV.patronus = (x?, y?, r?) => {
    let n = 0
    for (const e of GV.S.en) {
        if (
            e.type === 'dementor' &&
            !e.dead &&
            e.st !== 'flee' &&
            Math.hypot(e.x - x, e.y - y) <= r
        ) {
            e.st = 'flee'
            n++
        }
    }
    return n
}
/* The Room of Requirement: students in years 1 to 4 go through the secret
   way to the Hog's Head while an attack lasts. */
GV.rorEvac = () => {
    const d = D()
    if (!d || !d.att) {
        toast('Nothing threatens the school now.')
        return
    }
    const young = present().filter((u?) => u.yr <= 4)
    for (const u of young) {
        u.here = false
        u.path = null
        u.inside = false
        u.hid = 1
    }
    d.hid = (d.hid || []).concat(young)
    toast(
        young.length +
            ' young students go through the Room of Requirement to the Hog’s Head. They are safe until the attack ends.'
    )
}
function bringBack() {
    const d = D()
    for (const u of d.hid || []) {
        if (!u.gone) {
            const ror = GV.S.b.find((b?) => b.t === 'ror' && !b.dead)
            const at = ror || GV.keep
            u.here = true
            u.hid = 0
            u.x = at.cx + 0.5
            u.y = at.cy + 0.5
        }
    }
    d.hid = []
}
/** The pennant text while the Dark years last, or null. */
GV.darkPennant = () => {
    const d = D()
    if (!d || !d.on || d.won) {
        return null
    }
    if (d.att) {
        const n = foes().length
        return [
            'The Dark side',
            STEPS[Math.min(3, d.step)],
            n + (n === 1 ? ' attacker left' : ' attackers left'),
        ]
    }
    const left = Math.max(0, d.next - t())
    if (left < 90) {
        const m = Math.floor(left / 60),
            s = Math.floor(left % 60)
        return [
            'The Dark side',
            m + ':' + (s < 10 ? '0' : '') + s,
            'until: ' + STEPS[Math.min(3, d.step)],
        ]
    }
    return null
}
/** For the school panel: what the Dark years hold now. */
export function darkInfo() {
    const d = D()
    if (!d || !d.on) {
        return ''
    }
    if (d.won) {
        return 'The Dark side was beaten. The school is at peace.'
    }
    return (
        'The Dark years: step ' +
        (Math.min(3, d.step) + 1) +
        ' of 4, ' +
        STEPS[Math.min(3, d.step)].toLowerCase() +
        (d.att
            ? '. An attack is on now.'
            : ', in about ' + Math.ceil((d.next - t()) / 60) + ' minutes.') +
        ' Happiness: ' +
        Math.round(hapAvg() * 100) +
        '%.'
    )
}
