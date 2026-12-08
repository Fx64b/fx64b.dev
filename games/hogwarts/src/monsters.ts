/* Small monsters: visits at irregular times from the second school year,
   before the Dark years begin. They steal, scare and break things, but they
   never take a building below a quarter of its health.

   pixie       flies in from anywhere, wrecks a workshop and takes some goods
   niffler     comes out of the forest for the Galleons, and runs back
   grindylow   rises in the lake and grabs people on the shore
   boggart     hides in a classroom: no lessons there until Riddikulus
   spider      an acromantula from the deep forest hunts near the trees
   troll       rare: walks into the castle and smashes one building

   They live in GV.S.en with mon set, so towers, the gamekeeper's hut and
   soldiers fight them like any other foe. This file moves them. */
import { DEF, DF, N } from './config'
import { gain, puff, toast } from './helpers'
import { hitEnemy } from './lords'
import { walkCost } from './path'
import { follow, goTo } from './people'
import { hurtNear, present } from './school'
import { bmap, inMap, terrain } from './state'
import { GV } from './vars'
import { Z_CASTLE, Z_FOREST, Z_GROUNDS, Z_LAKE, zone } from './world'

const t = () => GV.S.t
const HP = {
    pixie: 12,
    niffler: 25,
    grindylow: 35,
    boggart: 30,
    spider: 70,
    troll: 240,
}
const SPEED = {
    pixie: 2.6,
    niffler: 2.2,
    grindylow: 1.4,
    spider: 2.0,
    troll: 0.9,
}
const NAME = {
    pixie: 'Cornish pixies',
    niffler: 'A niffler',
    grindylow: 'Grindylows',
    boggart: 'A boggart',
    spider: 'An acromantula',
    troll: 'A mountain troll',
}

export function monInit(s?) {
    s.mon = { next: 0, seen: {} }
}
const mons = () => GV.S.en.filter((e?) => e.mon && !e.dead)
/** The Dark years have begun: the ward keeps small monsters out. */
const darkOn = () => !!(GV.S.dark && GV.S.dark.on)
const own = () => GV.S.b.filter((b?) => b.o === 0 && !b.dead)

function make(type?, x?, y?) {
    const e: any = {
        type,
        mon: 1,
        mode: 'mon',
        side: 1,
        fac: 9,
        x,
        y,
        ox: 0,
        oy: 0,
        hp: HP[type],
        max: HP[type],
        mor: 100,
        rout: 0,
        cd: 0,
        walk: 0,
        face: 1,
        moving: false,
        v: (Math.random() * 4) | 0,
        sp: SPEED[type] || 1,
        born: t(),
        st: 'go',
        path: null,
        pi: 0,
    }
    GV.S.en.push(e)
    return e
}
/* ---------- where they come from ---------- */
function randTile(pred?, near?, r0?, r1?) {
    for (let k = 0; k < 400; k++) {
        const a = Math.random() * Math.PI * 2,
            r = r0 + Math.random() * (r1 - r0),
            x = Math.round(near[0] + Math.cos(a) * r),
            y = Math.round(near[1] + Math.sin(a) * r)
        if (x > 1 && y > 1 && x < N - 2 && y < N - 2 && pred(x, y)) {
            return [x, y]
        }
    }
    return null
}
/* Huts watch the forest: fewer monsters come out near one. */
const hutNear = (x?, y?, r?) =>
    own().some((b?) => b.t === 'hut' && Math.hypot(b.cx - x, b.cy - y) < r)
const landOk = (x?, y?) =>
    terrain[x + y * N] !== 3 && terrain[x + y * N] !== 5 && !bmap[x + y * N]
function forestTile(near?) {
    for (let k = 0; k < 6; k++) {
        const p = randTile(
            (x?, y?) => zone[x + y * N] === Z_FOREST && landOk(x, y),
            near,
            12,
            34
        )
        if (p && !(hutNear(p[0], p[1], 10) && Math.random() < 0.65)) {
            return p
        }
    }
    return null
}

/* ---------- visits ---------- */
function pickVisit() {
    const yr = GV.S.sch ? GV.S.sch.year : 0,
        list = ['pixie', 'pixie', 'niffler', 'niffler', 'boggart', 'grindylow']
    if (yr >= 3) {
        list.push('spider', 'spider')
    }
    if (yr >= 3 && Math.random() < 0.35) {
        list.push('troll')
    }
    return list[(Math.random() * list.length) | 0]
}
export function startVisit(type?) {
    const keep = GV.keep
    if (!keep) {
        return false
    }
    const home = [keep.cx, keep.cy]
    let made = 0
    switch (type) {
        case 'pixie': {
            const p = randTile(() => true, home, 18, 26)
            if (!p) {
                return false
            }
            const n = 3 + ((Math.random() * 3) | 0)
            for (let k = 0; k < n; k++) {
                const e = make(
                    'pixie',
                    p[0] + Math.random() * 2,
                    p[1] + Math.random() * 2
                )
                e.fly = 1
                made++
            }
            break
        }
        case 'niffler':
        case 'spider': {
            const p = forestTile(home)
            if (!p) {
                return false
            }
            const e = make(type, p[0], p[1])
            e.hx = p[0]
            e.hy = p[1]
            made++
            break
        }
        case 'grindylow': {
            const p = randTile(
                (x?, y?) =>
                    zone[x + y * N] === Z_LAKE &&
                    terrain[x + y * N] === 3 &&
                    [
                        [1, 0],
                        [-1, 0],
                        [0, 1],
                        [0, -1],
                    ].some(([a, b]) => terrain[x + a + (y + b) * N] !== 3),
                home,
                10,
                45
            )
            if (!p) {
                return false
            }
            for (let k = 0; k < 2; k++) {
                const e = make('grindylow', p[0], p[1])
                e.water = 1
                e.hx = p[0]
                e.hy = p[1]
                made++
            }
            break
        }
        case 'boggart': {
            const rooms = own().filter(
                (b?) => DEF[b.t].subj && !b.boggart && b !== keep
            )
            if (!rooms.length) {
                return false
            }
            const b = rooms[(Math.random() * rooms.length) | 0]
            const e = make('boggart', b.cx + 0.6, b.cy + 0.6)
            e.room = b
            b.boggart = e
            made++
            break
        }
        case 'troll': {
            const p = randTile(
                (x?, y?) => zone[x + y * N] === Z_GROUNDS && landOk(x, y),
                home,
                20,
                30
            )
            if (!p) {
                return false
            }
            const e = make('troll', p[0], p[1])
            e.hx = p[0]
            e.hy = p[1]
            made++
            break
        }
    }
    if (!made) {
        return false
    }
    const s = GV.S.mon
    const first = !s.seen[type]
    s.seen[type] = 1
    toast(
        NAME[type] +
            (type === 'pixie' || type === 'grindylow' ? ' are' : ' is') +
            ' about! ' +
            (first ? HINT[type] : ''),
        { warn: true }
    )
    return true
}
const HINT = {
    pixie: 'They wreck workshops and take goods. Cast Stupefy on them, and Finite on the mess.',
    niffler: 'It wants Galleons. Stop it before it gets back to the forest.',
    grindylow:
        'They grab people on the shore. Keep students away from the water, or stun them.',
    boggart:
        'No lessons in that classroom until you cast Riddikulus on it, or a teacher deals with it.',
    spider: 'It hunts near the forest. A gamekeeper’s hut or towers will drive it off.',
    troll: 'It will smash a building in the castle. Stun it and let the towers and teachers finish it.',
}

/* ---------- each tick ---------- */
export function monsterTick(dt?) {
    const S = GV.S
    if (!S.mon) {
        monInit(S)
    }
    const s = S.mon,
        yr = S.sch ? S.sch.year : 0
    // Visits start in the second school year; the ward ends them later.
    if (yr >= 2 && !darkOn()) {
        if (!s.next) {
            s.next = t() + 40 + Math.random() * 60
        } else if (t() > s.next) {
            const mul = DF().wolf || 1
            s.next = t() + (100 + Math.random() * 200) / Math.max(0.3, mul)
            if (mons().length < 8) {
                startVisit(pickVisit())
            }
        }
    }
    for (const e of mons()) {
        if (e.stun > 0) {
            e.stun -= dt
            e.moving = false
            continue
        }
        e.cd -= dt
        teachersFight(e, dt)
        if (e.dead) {
            continue
        }
        switch (e.type) {
            case 'pixie':
                pixieStep(e, dt)
                break
            case 'niffler':
                nifflerStep(e, dt)
                break
            case 'grindylow':
                grindyStep(e, dt)
                break
            case 'boggart':
                boggartStep(e, dt)
                break
            case 'spider':
                spiderStep(e, dt)
                break
            case 'troll':
                trollStep(e, dt)
                break
        }
        // Everyone goes home in the end.
        if (t() - e.born > 150 && e.st !== 'home') {
            e.st = 'home'
            e.path = null
        }
    }
}
/* Teachers nearby fight back (in the castle and on the grounds near it). */
function teachersFight(e?, dt?) {
    const T = GV.S.sch ? GV.S.sch.teach : []
    for (const tc of T) {
        if (tc.inside || Math.hypot(tc.x - e.x, tc.y - e.y) > 4) {
            continue
        }
        hitEnemy(e, 5 * dt)
        if (e.dead) {
            return
        }
    }
}
/* Straight flight, over everything. */
function flyTo(e?, x?, y?, dt?) {
    const dx = x - e.x,
        dy = y - e.y,
        d = Math.hypot(dx, dy),
        st = e.sp * dt
    e.moving = true
    e.walk += dt
    if (Math.abs(dx - dy) > 0.01) {
        e.face = dx - dy > 0 ? 1 : -1
    }
    if (d <= st) {
        e.x = x
        e.y = y
        return true
    }
    e.x += (dx / d) * st
    e.y += (dy / d) * st
    return false
}
/* Walk along a path; find one when there is none. */
function walkTo(e?, x?, y?, dt?, cost?) {
    if (!e.path) {
        if (Math.hypot(e.x - x, e.y - y) < 0.8) {
            return true
        }
        if (e.cd > 0) {
            return false
        }
        e.cd = 1.5
        const tx = Math.round(x),
            ty = Math.round(y)
        if (!goTo(e, tx, ty, x, y, cost || walkCost)) {
            // No way through: go straight there, slowly.
            e.path = [[x, y]]
            e.pi = 0
        }
        return false
    }
    follow(e, dt, e.sp)
    return !e.path && Math.hypot(e.x - x, e.y - y) < 1
}
/** Leave the map: a monster that got home is gone. */
function goneHome(e?) {
    e.dead = true
    puff(e.x, e.y, 3, '#7a8a6a')
}
const shops = () =>
    own().filter(
        (b?) =>
            b !== GV.keep &&
            (DEF[b.t].role || DEF[b.t].subj || b.t === 'market') &&
            DEF[b.t].zone !== 'castle'
    )

function pixieStep(e?, dt?) {
    if (e.st === 'home') {
        if (flyTo(e, e.hx || 2, e.hy || 2, dt)) {
            goneHome(e)
        }
        return
    }
    if (!e.tgt || e.tgt.dead) {
        const L = shops()
        e.tgt = L.length ? L[(Math.random() * L.length) | 0] : GV.keep
        e.hx = e.x
        e.hy = e.y
    }
    if (flyTo(e, e.tgt.cx + 0.4, e.tgt.cy + 0.4, dt)) {
        // A mess: the workshop stops for a minute, and goods go missing.
        const b = e.tgt
        b.mess = t() + 60
        const res = GV.S.res,
            keys = Object.keys(res).filter((r?) => r !== 'gold' && res[r] >= 4),
            r = keys[(Math.random() * keys.length) | 0]
        if (r) {
            const n = Math.min(res[r], 3 + ((Math.random() * 5) | 0))
            res[r] -= n
        }
        puff(b.cx, b.cy, 6, '#6ab0ff')
        e.st = 'home'
    }
}
function nifflerStep(e?, dt?) {
    if (e.st === 'home') {
        if (walkTo(e, e.hx, e.hy, dt)) {
            goneHome(e)
        }
        return
    }
    const k = GV.keep
    if (walkTo(e, k.cx + 1.2, k.cy + 1.2, dt)) {
        const n = Math.min(GV.S.res.gold, 20 + ((Math.random() * 30) | 0))
        GV.S.res.gold -= n
        e.loot = n
        puff(e.x, e.y, 5, '#ffd95a')
        toast('The niffler took ' + n + ' Galleons and runs for the forest.')
        e.st = 'home'
        e.path = null
    }
}
GV.monDown = (e?) => {
    if (GV.S.mon && !e.dark) {
        GV.S.mon.beat = (GV.S.mon.beat || 0) + 1
    }
    // A niffler that falls drops what it took; a boggart leaves its room.
    if (e.loot) {
        gain('gold', e.loot, e.x, e.y)
        e.loot = 0
    }
    if (e.room) {
        e.room.boggart = null
    }
}
function grindyStep(e?, dt?) {
    if (e.st === 'home' || t() - e.born > 70) {
        goneHome(e)
        return
    }
    // Swim along the shore and grab anyone close to the water.
    if (!e.path || e.cd <= 0) {
        if (e.cd <= 0) {
            e.cd = 3
            const p = [
                e.hx + (Math.random() - 0.5) * 8,
                e.hy + (Math.random() - 0.5) * 8,
            ]
            const tx = Math.round(p[0]),
                ty = Math.round(p[1])
            if (inMap(tx, ty) && terrain[tx + ty * N] === 3) {
                e.path = [p]
                e.pi = 0
            }
            if (hurtNear(e.x, e.y, 2.2)) {
                toast('A grindylow grabbed a student on the shore.')
            }
            for (const v of GV.S.vill) {
                if (Math.hypot(v.x - e.x, v.y - e.y) < 2) {
                    v.timer = (v.timer || 0) + 10
                }
            }
        }
    }
    if (e.path) {
        follow(e, dt, e.sp)
    }
}
function boggartStep(e?, dt?) {
    const b = e.room
    e.moving = false
    if (!b || b.dead) {
        goneHome(e)
        return
    }
    // A teacher in the room deals with it in time.
    if (b.teacher && b.teacher.inside && b.teacher.dest === b) {
        e.tw = (e.tw || 0) + dt
        if (e.tw > 30) {
            banish(e)
        }
    }
    if (t() - e.born > 140) {
        banish(e)
    }
}
function banish(e?) {
    const tgt =
        e && e.type === 'boggart' ? e : e && e.boggart ? e.boggart : null
    if (!tgt) {
        return
    }
    tgt.dead = true
    if (tgt.room) {
        tgt.room.boggart = null
        puff(tgt.room.cx, tgt.room.cy, 6, '#d8c8f0')
    }
}
GV.banishBoggart = banish
function spiderStep(e?, dt?) {
    if (e.st === 'home') {
        if (walkTo(e, e.hx, e.hy, dt)) {
            goneHome(e)
        }
        return
    }
    // Hunt the nearest person within 14 tiles of its lair.
    if (!e.prey || e.cd2 <= 0) {
        e.cd2 = 4
        let best = null,
            bd = 14
        for (const u of present().concat(GV.S.vill)) {
            const d = Math.hypot(u.x - e.hx, u.y - e.hy)
            if (!u.inside && d < bd) {
                bd = d
                best = u
            }
        }
        e.prey = best
        e.path = null
    }
    e.cd2 = (e.cd2 || 0) - dt
    if (!e.prey) {
        e.st = 'home'
        return
    }
    if (walkTo(e, e.prey.x, e.prey.y, dt)) {
        if (e.prey.house !== undefined) {
            hurtNear(e.x, e.y, 1.5)
        } else {
            e.prey.timer = (e.prey.timer || 0) + 15
        }
        puff(e.x, e.y, 4, '#5a4a3a')
        e.st = 'home'
        e.path = null
    }
}
function trollStep(e?, dt?) {
    if (e.st === 'home') {
        if (walkTo(e, e.hx, e.hy, dt)) {
            goneHome(e)
        }
        return
    }
    if (!e.tgt || e.tgt.dead) {
        const L = own().filter(
            (b?) => DEF[b.t].zone === 'castle' && b !== GV.keep
        )
        e.tgt = L.length ? L[(Math.random() * L.length) | 0] : GV.keep
        e.path = null
    }
    const b = e.tgt
    if (walkTo(e, b.cx + b.s / 2 + 0.3, b.cy + b.s / 2 + 0.3, dt, trollCost)) {
        // Smash, but never below a quarter of its health.
        if (e.cd <= 0) {
            e.cd = 1.2
            const floor = b.max * 0.25
            if (b.shield > t() || b.hp <= floor) {
                e.smash = (e.smash || 0) + 1
            } else {
                b.hp = Math.max(floor, b.hp - 30 * (DF().dmg || 1))
                b.hit = 0.15
                puff(b.cx, b.cy, 4, '#9a9488')
            }
            hurtNear(e.x, e.y, 1.6)
            if (b.hp <= floor || e.smash > 4) {
                e.st = 'home'
                e.path = null
            }
        }
    }
}
/* A troll climbs the castle road like anyone, but walks over gardens. */
const trollCost = (i?) => {
    const b = bmap[i]
    if (b && b.o === 0 && zone[i] === Z_CASTLE) {
        return 3
    }
    return walkCost(i)
}
