import { MOP_R, bannerFlow, bannerOf, slotOf } from './army'
import {
    ARMOURED,
    flankMul,
    fleeStep,
    foesOf,
    pvp,
    shieldCover,
    shock,
} from './combat'
import { DEF, N, ORDER, TIERS, WALLISH } from './config'
import { hyp } from './detmath'
import {
    craftUpdate,
    farmYield,
    harvest,
    isCraft,
    reachBonus,
    siteLeft,
    workMul,
} from './eco'
import { amountText } from './goods'
import {
    afford,
    compass,
    freeNear,
    gain,
    garr,
    near,
    nope,
    note,
    pay,
    puff,
    toast,
    wet,
} from './helpers'
import { damageB, hitEnemy } from './lords'
import {
    costFor,
    door,
    frontTile,
    rivBlock,
    search,
    siegeOf,
    terrCost,
    trace,
    walkOf,
} from './path'
import {
    captain,
    inPlay,
    me,
    ownKeep,
    player,
    resOf,
    soleHuman,
} from './player'
import { rnd } from './rng'
import {
    bAt,
    bmap,
    clampN,
    knows,
    ownedT,
    pathMap,
    regAt,
    rivById,
    rocksOf,
    season,
    terrain,
    tileI,
    treesOf,
} from './state'
import { GV } from './vars'
import { moveMul, rangeMul } from './weather'
import { hunterUpdate } from './wildlife'

/** A new villager of human o, near their keep. */
export function spawnVillager(o: number, nearKeep: boolean) {
    const [x, y] = freeNear(
        player(o).kx + 0.5,
        player(o).ky + 2.5,
        nearKeep ? 2.5 : 5.5
    )
    GV.S.vill.push({
        x,
        y,
        // The owner: the human whose village this is.
        o,
        v: (rnd() * 5) | 0,
        role: 'idle',
        job: null,
        state: 'start',
        timer: rnd() * 2,
        path: null,
        pi: 0,
        carry: null,
        walk: rnd() * 5,
        moving: false,
        face: 1,
    })
}
export const UNITS = {
    sword: {
        name: 'Swordsman',
        plural: 'swordsmen',
        cost: { gold: 25, weapons: 1 },
        hp: 70,
        dmg: 9,
        sp: 1.9,
        rng: 0.85,
        cd: 0.8,
    },
    pike: {
        name: 'Pikeman',
        plural: 'pikemen',
        cost: { gold: 20, wood: 10, weapons: 1 },
        hp: 85,
        dmg: 7,
        sp: 1.7,
        rng: 1.05,
        cd: 0.9,
        big: 2.6,
    },
    archer: {
        name: 'Archer',
        plural: 'archers',
        cost: { gold: 25, weapons: 1 },
        hp: 40,
        dmg: 6,
        sp: 1.9,
        rng: 3.4,
        cd: 1.2,
        ranged: 1,
    },
    knight: {
        name: 'Knight',
        plural: 'knights',
        cost: { gold: 60, food: 20, weapons: 1 },
        hp: 150,
        dmg: 13,
        sp: 3,
        rng: 0.95,
        cd: 0.9,
        charge: 1,
    },
    pram: {
        name: 'Battering ram',
        plural: 'rams',
        cost: { wood: 80, gold: 20 },
        hp: 320,
        dmg: 14,
        sp: 0.75,
        rng: 1,
        cd: 1.6,
        siege: 1,
        need: 3,
    },
    pcat: {
        name: 'Catapult',
        plural: 'catapults',
        cost: { wood: 100, stone: 40, gold: 40 },
        hp: 180,
        dmg: 42,
        sp: 0.65,
        rng: 7.5,
        cd: 4.5,
        siege: 1,
        ranged: 1,
        need: 3,
    },
    shield: {
        name: 'Shield-bearer',
        plural: 'shield-bearers',
        cost: { gold: 25, wood: 15, weapons: 1 },
        hp: 150,
        dmg: 5,
        sp: 1.35,
        rng: 0.85,
        cd: 1.1,
    },
    xbow: {
        name: 'Crossbowman',
        plural: 'crossbowmen',
        cost: { gold: 40, wood: 10, weapons: 1 },
        hp: 55,
        dmg: 24,
        sp: 1.6,
        rng: 3.9,
        cd: 3.2,
        ranged: 1,
        pierce: 1,
        need: 2,
    },
    eng: {
        name: 'Engineer',
        plural: 'engineers',
        cost: { wood: 40, gold: 30, tools: 1 },
        hp: 60,
        dmg: 4,
        sp: 1.6,
        rng: 0.85,
        cd: 1,
    },
    captain: {
        name: 'Captain',
        plural: 'captain',
        hp: 120,
        dmg: 12,
        sp: 2,
        rng: 0.9,
        cd: 0.8,
    },
    scout: { name: 'Scout', plural: 'scouts', hp: 40, dmg: 0, sp: 3.2 },
}
export const BIG = { brute: 1, ram: 1, catapult: 1 }
export const costText = (cost?) =>
    Object.entries<any>(cost)
        .map(([r, n]) => amountText(r, n))
        .join(' and ')
/* The damage factor of each human's standing stones (land.ts refreshOwn sets
   it): owner id -> factor. A cache of the simulation, like treesOf() in state.ts. */
GV.bless = {}
export const blessOf = (o: number) => GV.bless[o] || 1
export function addSoldier(home?, x?, y?, kind?) {
    kind = kind || (DEF[home.t].units || ['sword'])[0]
    const U = UNITS[kind],
        max =
            kind === 'captain'
                ? 120 + 30 * player(home.o).capLvl
                : Math.round(
                      U.hp * (player(home.o).boon === 'warriors' ? 1.2 : 1)
                  )
    const s = {
        x,
        y,
        home,
        // The owner: the player whose building trained this soldier.
        o: home.o,
        kind,
        side: 0,
        hp: max,
        max,
        cd: 0,
        rep: 0,
        think: rnd() * 0.4,
        postCd: 0,
        timer: 1,
        path: null,
        pi: 0,
        walk: 0,
        moving: false,
        dead: false,
        face: 1,
        tg: null,
        tb: null,
        post: null,
        onWall: false,
        run: 0,
        sw: 0,
        goal: null,
        sq: 0,
        mor: 100,
        rout: 0,
        mt: rnd() * 0.5,
        hi: 0,
        lastA: null,
        lastAT: 0,
        slot: undefined,
        v: (rnd() * 5) | 0,
    }
    GV.S.sold.push(s)
    if (kind === 'captain') {
        GV.caps[s.o] = s
    }
    return s
}
/** Extra damage from the blacksmiths of human o (up to 2 smiths count). */
export const smithBonus = (o: number) =>
    Math.min(
        2,
        GV.S.b.reduce((n?, b?) => n + (b.t === 'smith' && b.o === o ? 1 : 0), 0)
    ) * 2
export function sDmg(s?, tgt?) {
    const U = UNITS[s.kind]
    const P = player(s.o),
        cap = captain(s.o)
    let d = s.kind === 'captain' ? 12 + 3 * P.capLvl : U.dmg
    if (!U.siege) {
        d += smithBonus(s.o)
    }
    if (s !== cap && cap && !cap.dead && hyp(cap.x - s.x, cap.y - s.y) < 4.5) {
        d *= 1.2
    }
    if (P.cry > 0) {
        d *= 1.5
    }
    if (U.big && tgt && BIG[tgt.type]) {
        d *= U.big
    }
    // Bolts punch through mail and plate; arrows glance off.
    if (tgt && ARMOURED[tgt.type] && U.ranged && !U.siege) {
        d *= U.pierce ? 1.6 : 0.7
    }
    return d * blessOf(s.o)
}
export const sSpeed = (s?, f?) =>
    UNITS[s.kind].sp * (f || 1) * (player(s.o).cry > 0 ? 1.3 : 1)
export function setJob(u?, b?) {
    u.job = b
    u.role = b ? DEF[b.t].role : 'idle'
    u.state = 'start'
    u.path = null
    u.carry = null
    u.timer = 0
}
export function assignJobs() {
    for (const b of GV.S.b) {
        b.w = 0
    }
    for (const u of GV.S.vill) {
        if (u.job && (u.job.dead || u.job.o !== u.o || u.job.off)) {
            setJob(u, null)
        }
        if (u.job) {
            u.job.w++
        }
    }
    for (const P of inPlay()) {
        jobsFor(P.id)
    }
}
/** Give the idle villagers of human o work in o's buildings. */
function jobsFor(o: number) {
    const works = GV.S.b.filter((b?) => b.o === o && DEF[b.t].role && !b.off)
    const idle = GV.S.vill.filter((u?) => !u.job && u.o === o)
    // The basic jobs (up to the market) are filled first, then the workshops.
    const core = ORDER.indexOf('market') + 1
    for (const group of [ORDER.slice(0, core), ORDER.slice(core)]) {
        let go = true
        while (idle.length && go) {
            go = false
            for (const t of group) {
                for (const b of works) {
                    if (b.t === t && idle.length && b.w < DEF[t].slots) {
                        setJob(idle.pop(), b)
                        b.w++
                        go = true
                    }
                }
            }
        }
    }
    if (!idle.length) {
        const empty = works.find((b?) => b.w === 0)
        if (empty) {
            // Workshops do not pull farmers and fishers away from the food.
            const shop = ORDER.indexOf(empty.t) >= core
            let rich = null
            for (const b of works) {
                if (shop && (b.t === 'farm' || b.t === 'fisher')) {
                    continue
                }
                if (b.w >= 2 && (!rich || b.w > rich.w)) {
                    rich = b
                }
            }
            if (rich) {
                const u = GV.S.vill.find((u?) => u.job === rich)
                rich.w--
                setJob(u, empty)
                empty.w++
            }
        }
    }
}
/* Downhill on the flow field of the soldier's banner, from tile s until the
   target (tx, ty) is near. Only when the target is near the banner too. */
const LEAD_NEAR = 8
function flowLead(u?, s?, tx?, ty?) {
    const bn = bannerOf(u)
    if (
        !bn ||
        hyp(tx - bn.x, ty - bn.y) > 10 ||
        hyp(tx - u.x, ty - u.y) < LEAD_NEAR + 4
    ) {
        return null
    }
    const f = bannerFlow(u.o, u.sq)
    if (!f || !(f.d[s] < Infinity)) {
        return null
    }
    const out = [],
        d = f.d
    let c = s
    for (let k = 0; k < 600; k++) {
        const x = c % N,
            y = (c / N) | 0
        if (hyp(x - tx, y - ty) <= LEAD_NEAR) {
            break
        }
        let best = c
        if (x > 0 && d[c - 1] < d[best]) {
            best = c - 1
        }
        if (x < N - 1 && d[c + 1] < d[best]) {
            best = c + 1
        }
        if (y > 0 && d[c - N] < d[best]) {
            best = c - N
        }
        if (y < N - 1 && d[c + N] < d[best]) {
            best = c + N
        }
        if (best === c) {
            break
        }
        out.push(best)
        c = best
    }
    return out
}
/* A short walk in a straight line over easy ground needs no path search. Only
   for fighting units: villagers keep to the roads. */
const LINE_MAX = 8
function lineClear(u?, s?, t?, px?, py?, cost?) {
    const dx = px - u.x,
        dy = py - u.y,
        d = hyp(dx, dy)
    if (d > LINE_MAX) {
        return false
    }
    const n = Math.ceil(d * 4)
    let last = s
    for (let k = 1; k < n; k++) {
        const i = tileI(u.x + (dx * k) / n, u.y + (dy * k) / n)
        if (i === last || i === t) {
            continue
        }
        last = i
        // Woods, hills, water and anything in the way take the long way round.
        if (!(cost(i) < 2)) {
            return false
        }
    }
    return true
}
/* After a search finds no way, places this near the target (in tiles) count as the
   same place for a short time. A soldier picks a new spot by its banner each time. */
const NOWAY_R = 3
function noWay(u?, tx?, ty?, cost?) {
    u.path = null
    u.nwT = GV.S.t + 2 + rnd() * 1.5
    u.nwC = cost.k || ''
    u.nwX = tx
    u.nwY = ty
    return false
}
export function goTo(u?, tx?, ty?, px?, py?, cost?) {
    const s = tileI(u.x, u.y),
        t = tx + ty * N
    cost = cost || walkOf(u.o ?? soleHuman())
    // A unit that found no way to a place does not look again at once. Behind a
    // closed ring of walls each search covers the whole map, and many callers
    // ask again every frame while the unit has no path.
    if (
        u.nwT > GV.S.t &&
        u.nwC === (cost.k || '') &&
        Math.abs(u.nwX - tx) + Math.abs(u.nwY - ty) <= NOWAY_R
    ) {
        u.path = null
        return false
    }
    // The banner's flow field holds every tile with a way to the banner. A
    // target with a way there, from a tile without one, cannot be reached.
    if (u.sq && cost === siegeOf(u.o)) {
        const f = bannerFlow(u.o, u.sq)
        if (f && f.d[t] < Infinity && !(f.d[s] < Infinity)) {
            return noWay(u, tx, ty, cost)
        }
    }
    let pts = []
    if (s !== t && u.side !== undefined && lineClear(u, s, t, px, py, cost)) {
        u.path = [[px, py]]
        u.pi = 0
        return true
    }
    // A soldier far from a target near its banner walks the banner's flow field
    // most of the way, and searches only the last stretch.
    const lead = u.sq && cost === siegeOf(u.o) ? flowLead(u, s, tx, ty) : null,
        s2 = lead && lead.length ? lead[lead.length - 1] : s
    // Every cost here is at least 0.55 a tile, so A* keeps the cheapest path.
    if (s2 !== t && search([s2], t, cost, false, 0.55)) {
        pts = trace(s2, t).map((i?) => [i % N, (i / N) | 0])
    }
    if (lead && lead.length) {
        if (!pts.length && s2 !== t) {
            // The last stretch has no way through: search the whole way.
            if (search([s], t, cost, false, 0.55)) {
                pts = trace(s, t).map((i?) => [i % N, (i / N) | 0])
            }
        } else {
            pts = lead.map((i?) => [i % N, (i / N) | 0]).concat(pts)
            if (s2 === t) {
                pts.push([px, py])
            }
        }
    }
    if (pts.length) {
        pts[pts.length - 1] = [px, py]
    } else if (
        s !== t &&
        !(Math.abs((s % N) - tx) + Math.abs(((s / N) | 0) - ty) <= 1)
    ) {
        return noWay(u, tx, ty, cost)
    } else {
        pts = [[px, py]]
    }
    u.path = pts
    u.pi = 0
    return true
}
export function goToB(u?, b?) {
    const d = door(b),
        f = frontTile(b)
    goTo(u, f % N, (f / N) | 0, d[0], d[1])
}
export function follow(u?, dt?, sp?) {
    const tx = clampN(u.x),
        ty = clampN(u.y),
        ti = tx + ty * N
    sp *= moveMul(tx, ty)
    if (wet(tx, ty)) {
        sp *= 0.45
    } else if (u.side !== undefined && terrain[ti] === 1) {
        // Soldiers and raiders push slowly through the woods.
        sp *= 0.7
    } else if (pathMap[ti]) {
        sp *= 1.3
    }
    const p = u.path[u.pi],
        dx = p[0] - u.x,
        dy = p[1] - u.y,
        d = hyp(dx, dy),
        st = sp * dt
    u.walk += dt
    u.moving = true
    if (Math.abs(dx - dy) > 0.01) {
        u.face = dx - dy > 0 ? 1 : -1
    }
    if (d <= st) {
        u.x = p[0]
        u.y = p[1]
        if (++u.pi >= u.path.length) {
            u.path = null
        }
    } else {
        u.x += (dx / d) * st
        u.y += (dy / d) * st
    }
}
export function pickSite(b?, list?) {
    if (!list.length) {
        return null
    }
    // The three nearest, in one pass: the lists hold thousands of trees, and a
    // sort of all of them for three was slow. Ties keep the order of the list.
    let p0 = null,
        p1 = null,
        p2 = null,
        d0 = Infinity,
        d1 = Infinity,
        d2 = Infinity
    for (const p of list) {
        const dx = p[0] - b.x,
            dy = p[1] - b.y,
            d = dx * dx + dy * dy
        if (d < d2) {
            if (d < d1) {
                p2 = p1
                d2 = d1
                if (d < d0) {
                    p1 = p0
                    d1 = d0
                    p0 = p
                    d0 = d
                } else {
                    p1 = p
                    d1 = d
                }
            } else {
                p2 = p
                d2 = d
            }
        }
    }
    const n = Math.min(3, list.length)
    return [p0, p1, p2][(rnd() * n) | 0]
}
export function vUpdate(u?, dt?) {
    if (u.path) {
        follow(u, dt, 1.6)
        return
    }
    u.moving = false
    const b = u.job
    if (b && isCraft(u.role)) {
        craftUpdate(u, dt)
        return
    }
    if (b && u.role === 'hunter') {
        hunterUpdate(u, dt)
        return
    }
    if (!b) {
        u.timer -= dt
        if (u.timer <= 0) {
            u.timer = 2 + rnd() * 5
            const t = freeNear(player(u.o).kx + 0.5, player(u.o).ky + 3, 3.5)
            goTo(
                u,
                t[0],
                t[1],
                t[0] + (rnd() - 0.5) * 0.5,
                t[1] + (rnd() - 0.5) * 0.5
            )
        }
        return
    }
    if (u.role === 'farmer' || u.role === 'fisher') {
        const farm = u.role === 'farmer',
            se = season()
        const spot = () =>
            farm ? [b.x + 0.1 + rnd() * 1.3, b.y + 0.5 + rnd() * 1] : door(b)
        if (u.state === 'start') {
            u.state = 'work'
            u.timer = farm ? 6 : 5
            const s = spot()
            goTo(u, Math.round(s[0]), Math.round(s[1]), s[0], s[1])
            return
        }
        const idle = farm && se === 3 && !player(b.o).tech.plough
        u.timer -= dt * (idle ? 1 : workMul(u))
        if (!idle) {
            u.walk += dt
        }
        if (u.timer <= 0) {
            if (farm) {
                u.timer = 6
                const f = farmYield(b, se, near(b, 'mill', 4.5))
                if (f > 0) {
                    gain(u.o, 'food', f, b.cx, b.cy)
                }
                const s = spot()
                u.path = [s]
                u.pi = 0
            } else {
                u.timer = 5
                gain(u.o, 'food', se === 3 ? 2 : 4, b.x, b.y)
            }
        }
        return
    }
    const merchant = u.role === 'merchant'
    switch (u.state) {
        case 'start':
            if (merchant) {
                goToB(u, ownKeep(u.o))
            } else {
                const s = pickSite(
                    b,
                    u.role === 'woodcutter' ? treesOf(u.o) : rocksOf(u.o)
                )
                if (!s) {
                    u.timer = 3
                    u.state = 'wait'
                    break
                }
                u.site = s
                goTo(u, s[0], s[1], s[0] + (rnd() - 0.5) * 0.5, s[1] + 0.35)
            }
            u.state = 'toSite'
            break
        case 'wait':
            u.timer -= dt
            if (u.timer <= 0) {
                u.state = 'start'
            }
            break
        case 'toSite':
            u.state = 'work'
            u.timer = merchant ? 1.5 : u.role === 'mason' ? 4 : 3
            break
        case 'work':
            u.timer -= dt * (merchant ? 1 : workMul(u))
            u.walk += dt
            if (u.timer <= 0) {
                u.carry = merchant
                    ? 'gold'
                    : u.role === 'mason'
                      ? 'stone'
                      : 'wood'
                if (!merchant && u.site) {
                    u.carryN =
                        u.role === 'mason' ? (player(u.o).tech.deep ? 6 : 5) : 6
                    // The tree or rock may be gone already; then come home with what is left.
                    u.carryN = Math.min(
                        u.carryN,
                        siteLeft(u.site[0], u.site[1])
                    )
                    harvest(u.site[0], u.site[1], u.carryN)
                    u.site = null
                    if (!u.carryN) {
                        u.carry = null
                    }
                }
                goToB(u, b)
                u.state = 'toHome'
            }
            break
        case 'toHome':
            if (merchant) {
                const lim = { food: 80, wood: 40, stone: 40 }
                const R = resOf(u.o)
                const spare = ['food', 'wood', 'stone']
                    .filter((r?) => R[r] > lim[r])
                    .sort((a?, c?) => R[c] - R[a])
                let g = 2
                if (spare.length) {
                    R[spare[0]] -= 3
                    g = 6
                }
                gain(
                    u.o,
                    'gold',
                    player(u.o).boon === 'merchants' ? Math.round(g * 1.34) : g,
                    b.x,
                    b.y
                )
            } else if (u.carryN) {
                gain(u.o, u.carry, u.carryN, b.x, b.y)
            }
            u.carry = null
            u.carryN = 0
            u.state = 'start'
            break
    }
}
export function pickPost(s?) {
    if ((s.postCd -= 0.4) > 0 && s.post && !s.post.dead) {
        return
    }
    s.postCd = 3
    let foe = null,
        fd = 1e9
    for (const e of foesOf(s.o)) {
        if ((!e.side || e.mode === 'atk') && !e.dead) {
            const d = hyp(e.x - player(s.o).kx, e.y - player(s.o).ky)
            // The soldiers of another human count only when they come near.
            if (!e.side && d > 30) {
                continue
            }
            if (d < fd) {
                fd = d
                foe = e
            }
        }
    }
    let best = null,
        bd = 1e9
    for (const b of GV.S.b) {
        if (b.o !== s.o || (b.t !== 'wall' && b.t !== 'gate')) {
            continue
        }
        if (b.arch && b.arch !== s && !b.arch.dead) {
            continue
        }
        const d = foe
            ? hyp(b.x - foe.x, b.y - foe.y)
            : hyp(b.x - s.x, b.y - s.y) + (b === s.post ? -3 : 0)
        if (d < bd) {
            bd = d
            best = b
        }
    }
    if (best !== s.post) {
        if (s.post && s.post.arch === s) {
            s.post.arch = null
        }
        s.post = best
        if (best) {
            best.arch = s
        }
        s.path = null
    }
}
export function attackB(s?, b?) {
    const U = UNITS[s.kind]
    if (s.kind === 'pcat') {
        s.cd = U.cd
        GV.S.shots.push({
            x: s.x,
            y: s.y,
            z: 14,
            tx: b.cx,
            ty: b.cy,
            t: 0,
            dur: Math.max(0.7, hyp(b.cx - s.x, b.cy - s.y) / 6),
            dmg: U.dmg,
            stone: 1,
            // With more than one human, the stone also hits the soldiers and
            // buildings of the other humans (sim.ts).
            ...(pvp() ? { o: s.o } : {}),
        })
    } else if (U.ranged) {
        s.cd = s.kind === 'xbow' ? U.cd : 1.3
        GV.S.shots.push({
            x: s.x,
            y: s.y,
            z: 10,
            b,
            t: 0,
            dur: 0.3,
            dmg: sDmg(s) * 0.5,
            burn: player(s.o).burnT > 0,
        })
    } else {
        s.cd = U.cd
        s.walk += 0.3
        damageB(b, sDmg(s) * (s.kind === 'pram' ? (b.t === 'keep' ? 4 : 7) : 1))
    }
}
export function anchorOf(s?) {
    const bn = bannerOf(s)
    return bn ? [bn.x, bn.y] : [s.home.cx, s.home.cy + 1]
}
export function idleMove(s?, dt?) {
    if (s.path) {
        sMove(s, dt, sSpeed(s, 0.85))
        return
    }
    s.timer -= dt
    const bn = bannerOf(s),
        slot = bn && s.slot !== undefined ? slotOf(s, bn) : null,
        si = slot ? clampN(slot[0]) + clampN(slot[1]) * N : -1
    // Shield-bearers form a line in front of the banner, archers stand behind it.
    if (slot && !bmap[si] && terrain[si] !== 3 && terrain[si] < 4) {
        if (s.timer <= 0) {
            s.timer = 1.5
            if (hyp(s.x - slot[0], s.y - slot[1]) > 0.45) {
                goTo(
                    s,
                    clampN(slot[0]),
                    clampN(slot[1]),
                    slot[0],
                    slot[1],
                    siegeOf(s.o)
                )
            } else if (bn.fx - bn.fy !== 0) {
                s.face = bn.fx - bn.fy > 0 ? 1 : -1
            }
        }
        return
    }
    const [ax, ay] = anchorOf(s)
    if (s.timer <= 0 || hyp(s.x - ax, s.y - ay) > 4) {
        s.timer = 3 + rnd() * 5
        const t = freeNear(ax, ay, 2.2)
        goTo(
            s,
            t[0],
            t[1],
            t[0] + (rnd() - 0.5) * 0.4,
            t[1] + (rnd() - 0.5) * 0.4,
            siegeOf(s.o)
        )
    }
}
/* A soldier who has lost heart runs for home for a few seconds. */
export function routMove(s?, dt?) {
    s.cd -= dt
    s.moving = false
    if (s.post) {
        if (s.post.arch === s) {
            s.post.arch = null
        }
        s.post = null
    }
    fleeStep(s, s.home.cx, s.home.cy + 1, dt, sSpeed(s) * 1.1)
}
export function scoutUpdate(s?, dt?) {
    if (s.path) {
        follow(s, dt, sSpeed(s))
    }
    if (s.goal !== null) {
        const g = GV.regs[s.goal]
        if (regAt(s.x, s.y).id === s.goal || knows(s.o, s.goal)) {
            if (!knows(s.o, s.goal)) {
                player(s.o).disc[s.goal] = 1
                GV.S.scoutNote =
                    'Your scout has mapped the ' +
                    g.type +
                    ' lands to the ' +
                    compass(g.sx - player(s.o).kx, g.sy - player(s.o).ky) +
                    '.'
                GV.ownDirty = true
            }
            s.goal = null
            goToB(s, ownKeep(s.o))
        } else if (!s.path) {
            if (!goTo(s, clampN(g.sx), clampN(g.sy), g.sx, g.sy)) {
                toast('Your scout could not find a way into that land.')
                resOf(s.o).gold += 15
                s.dead = true
            }
        }
    } else if (!s.path) {
        s.dead = true
    }
}
/*
 * The place a soldier fights for: its banner, or the ground of a siege just won
 * (s.mop), where it attacks what is left before it goes home. Gives [x, y, r].
 */
export function fightArea(s?, dt?) {
    const bn = bannerOf(s)
    if (bn) {
        s.mop = null
        return [bn.x, bn.y, 0]
    }
    const m = s.mop
    if (m && (m.t -= dt) > 0) {
        return [m.x, m.y, MOP_R]
    }
    s.mop = null
    return null
}
export function siegeUpdate(s?, dt?) {
    const U = UNITS[s.kind],
        flag = fightArea(s, dt)
    s.cd -= dt
    s.moving = false
    if ((s.think -= dt) <= 0) {
        s.think = 0.8
        s.tb = null
        if (flag) {
            let bd = 1e9
            const r = flag[2] || 9
            for (const b of GV.S.b) {
                if (b.o !== s.o && hyp(b.cx - flag[0], b.cy - flag[1]) < r) {
                    // Rams go for gates and the keep, catapults for towers.
                    const d =
                        hyp(b.cx - s.x, b.cy - s.y) -
                        (s.kind === 'pram'
                            ? b.t === 'gate' || b.t === 'keep'
                                ? 2.5
                                : 0
                            : b.t === 'tower' ||
                                b.t === 'watch' ||
                                b.t === 'mangonel'
                              ? 3
                              : 0)
                    if (d < bd) {
                        bd = d
                        s.tb = b
                    }
                }
            }
            if (!s.tb && flag[2]) {
                s.mop = null
            }
        }
    }
    const b = s.tb && !s.tb.dead ? s.tb : null
    if (b) {
        const d = hyp(b.cx - s.x, b.cy - s.y),
            reach = U.ranged ? U.rng : 0.8 + b.s * 0.45
        if (Math.abs(b.cx - b.cy - (s.x - s.y)) > 0.05) {
            s.face = b.cx - b.cy > s.x - s.y ? 1 : -1
        }
        if (d <= reach) {
            s.path = null
            if (s.cd <= 0) {
                attackB(s, b)
            }
        } else {
            s.rep -= dt
            if (s.rep <= 0 || !s.path) {
                s.rep = 1.2
                goTo(s, clampN(b.cx), clampN(b.cy), b.cx, b.cy, siegeOf(s.o))
            }
            if (s.path) {
                sMove(s, dt, sSpeed(s))
            }
        }
        return
    }
    if (!GV.S.en.length || ownedT(s.o, clampN(s.x), clampN(s.y))) {
        s.hp = Math.min(s.max, s.hp + 2 * dt)
    }
    idleMove(s, dt)
}
/* Engineers only step round buildings, never through them, and climb walls with
   a siege tower: the cost for the engineers of human o. */
export const engOf = (o: number) =>
    costFor('eng', o, (o) => (i?) => {
        const b = bmap[i]
        if (
            b &&
            b.o !== o &&
            (b.t === 'gate' || (!DEF[b.t].walk && !(b.stw >= 1)))
        ) {
            return Infinity
        }
        if (b && b.o === o && !DEF[b.t].walk) {
            return Infinity
        }
        return terrCost(i, b)
    })
const ENG_WALL = { wall: 1, palisade: 1, tower: 1 }
export function engTarget(s?, bn?) {
    const tunnel = bn.eng === 'tunnel'
    let best = null,
        bs = 1e9
    for (const b of GV.S.b) {
        if (b.o === s.o || b.o === 9 || !ENG_WALL[b.t]) {
            continue
        }
        if (hyp(b.cx - bn.x, b.cy - bn.y) > 9) {
            continue
        }
        if (!tunnel) {
            if (b.stw >= 1) {
                return null
            }
            if (b.t === 'tower') {
                continue
            }
        }
        const sc =
            hyp(b.cx - s.x, b.cy - s.y) - (b.dig > 0 || b.stw > 0 ? 5 : 0)
        if (sc < bs) {
            bs = sc
            best = b
        }
    }
    return best
}
/* A tunnel under a wall: the segment falls, and the stretch next to it is badly
   cracked. by: the human whose engineers dug it. */
export function collapse(b?, by = GV.me) {
    const rv = rivById(b.o)
    puff(b.cx, b.cy, 18, '#8a7058')
    for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ]) {
        const o = bAt(b.x + dx, b.y + dy)
        if (o && o !== b && o.o === b.o && WALLISH[o.t]) {
            damageB(o, o.max * 0.6, true)
        }
    }
    damageB(b, b.hp + 1, true)
    if (by === GV.me) {
        toast(
            'Your engineers bring down a stretch of ' +
                (rv ? rv.name + "'s" : 'the') +
                ' wall from below.'
        )
    }
}
export function engUpdate(s?, dt?) {
    const bn = bannerOf(s)
    s.cd -= dt
    s.moving = false
    if ((s.think -= dt) <= 0) {
        s.think = 1.2
        s.tb = bn ? engTarget(s, bn) : null
    }
    const b = bn && s.tb && !s.tb.dead && s.tb.o !== s.o ? s.tb : null
    if (b) {
        const d = hyp(b.cx - s.x, b.cy - s.y)
        if (d <= 1.35) {
            s.path = null
            s.walk += dt
            s.moving = true
            if (Math.abs(b.cx - b.cy - (s.x - s.y)) > 0.05) {
                s.face = b.cx - b.cy > s.x - s.y ? 1 : -1
            }
            if (bn.eng === 'tunnel') {
                b.dig = (b.dig || 0) + dt / 30
                if (b.dig >= 1) {
                    collapse(b, s.o)
                    s.tb = null
                }
            } else if (!(b.stw >= 1)) {
                b.stw = Math.min(1, (b.stw || 0) + dt / 16)
                if (b.stw >= 1 && s.o === GV.me) {
                    const rv = rivById(b.o)
                    toast(
                        'A siege tower stands at the walls of ' +
                            (rv ? rv.name : 'the castle') +
                            '. Your soldiers can climb over.'
                    )
                }
            }
            return
        }
        s.rep -= dt
        if (s.rep <= 0 || !s.path) {
            s.rep = 1.5
            if (!goTo(s, clampN(b.cx), clampN(b.cy), b.cx, b.cy, engOf(s.o))) {
                s.tb = null
                s.think = 3
            }
        }
        if (s.path) {
            follow(s, dt, sSpeed(s))
            if (hyp(b.cx - s.x, b.cy - s.y) <= 1.3) {
                s.path = null
            }
        }
        return
    }
    if (!GV.S.en.length || ownedT(s.o, clampN(s.x), clampN(s.y))) {
        s.hp = Math.min(s.max, s.hp + 2 * dt)
    }
    idleMove(s, dt)
}
export function sUpdate(s?, dt?) {
    if (s.kind === 'scout') {
        return scoutUpdate(s, dt)
    }
    if (s.home.dead || s.home.o !== s.o) {
        s.home = ownKeep(s.o)
    }
    if (s.rout > 0) {
        return routMove(s, dt)
    }
    if (s.kind === 'eng') {
        return engUpdate(s, dt)
    }
    if (UNITS[s.kind].siege) {
        return siegeUpdate(s, dt)
    }
    s.cd -= dt
    s.moving = false
    s.think -= dt
    const bn = bannerOf(s),
        flag = fightArea(s, dt),
        mopR = flag ? flag[2] : 0,
        U = UNITS[s.kind],
        arch = !!U.ranged,
        shield = s.kind === 'shield',
        hold = !mopR && (bn ? bn.st : player(s.o).stance) === 'hold',
        hi = arch ? s.hi || 0 : 0
    const [ax, ay] = anchorOf(s)
    if (s.hunt && (s.hunt.dead || (s.huntT -= dt) <= 0)) {
        s.hunt = null
    }
    if (s.think <= 0) {
        s.think = 0.4
        let best = s.hunt || null,
            bd = s.hunt ? -1 : 1e9
        for (const e of foesOf(s.o)) {
            if (e.dead || s.hunt) {
                continue
            }
            const d = hyp(e.x - s.x, e.y - s.y)
            let ok
            if (hold) {
                ok =
                    d < (s.onWall ? 6 : arch ? 4 : shield ? 1.6 : 2.5) + hi ||
                    (!s.onWall && hyp(e.x - ax, e.y - ay) < (shield ? 3 : 5))
            } else {
                ok =
                    d < (s.onWall ? 6 : 4.5) + hi ||
                    (flag
                        ? hyp(e.x - flag[0], e.y - flag[1]) < (mopR || 7)
                        : !(arch && s.post) &&
                          d < 24 &&
                          (ownedT(s.o, clampN(e.x), clampN(e.y)) ||
                              hyp(e.x - player(s.o).kx, e.y - player(s.o).ky) <
                                  15))
            }
            if (ok && d < bd) {
                bd = d
                best = e
            }
        }
        s.tg = best
        s.tb = null
        if (!best && flag) {
            let b2 = 1e9
            for (const b of GV.S.b) {
                if (
                    b.o !== s.o &&
                    hyp(b.cx - flag[0], b.cy - flag[1]) < (mopR || 8)
                ) {
                    const ds =
                        hyp(b.cx - s.x, b.cy - s.y) + (WALLISH[b.t] ? 10 : 0)
                    if (ds < b2) {
                        b2 = ds
                        s.tb = b
                    }
                }
            }
        }
        // Nothing left to fight where the siege was won: go home.
        if (mopR && !best && !s.tb) {
            s.mop = null
        }
        if (arch && !flag) {
            pickPost(s)
        } else if (s.post) {
            if (s.post.arch === s) {
                s.post.arch = null
            }
            s.post = null
        }
    }
    if (s.post && s.post.dead) {
        s.post = null
    }
    s.onWall = !!(s.post && hyp(s.x - s.post.x, s.y - s.post.y) < 0.3)
    const e = s.tg && !s.tg.dead ? s.tg : null
    if (e) {
        const d = hyp(e.x - s.x, e.y - s.y),
            rng = arch
                ? ((s.onWall ? U.rng + 1.8 : U.rng) + hi + reachBonus(s.o)) *
                  rangeMul()
                : U.rng
        if (Math.abs(e.x - e.y - (s.x - s.y)) > 0.05) {
            s.face = e.x - e.y > s.x - s.y ? 1 : -1
        }
        if (d <= rng) {
            s.path = null
            if (s.cd <= 0) {
                if (arch) {
                    s.cd = U.cd
                    GV.S.shots.push({
                        x: s.x,
                        y: s.y,
                        z: s.onWall ? 22 : 10,
                        e,
                        t: 0,
                        dur: 0.3,
                        dmg: sDmg(s, e),
                        burn: player(s.o).burnT > 0,
                        bolt: U.pierce ? 1 : 0,
                    })
                } else {
                    let dm = sDmg(s, e) * flankMul(s, e)
                    if (U.charge && s.run > 2.5) {
                        dm *= 2.4
                        puff(e.x, e.y, 5, '#e8dcc0')
                    }
                    s.run = 0
                    s.cd = U.cd
                    s.walk += 0.3
                    // A soldier of another human (phase 2 step 1c).
                    if (e.side) {
                        hitEnemy(e, dm)
                    } else {
                        hitSold(e, dm, 'melee')
                    }
                }
            }
            return
        }
        if (!s.hunt && hold && hyp(s.x - ax, s.y - ay) > (shield ? 3 : 5.5)) {
            s.tg = null
        } else if (!s.onWall && !(arch && s.post && !flag)) {
            s.rep -= dt
            if (s.rep <= 0 || !s.path) {
                s.rep = 0.6
                goTo(s, clampN(e.x), clampN(e.y), e.x, e.y, siegeOf(s.o))
            }
            if (s.path) {
                const ox = s.x,
                    oy = s.y
                sMove(s, dt, sSpeed(s))
                s.run += hyp(s.x - ox, s.y - oy)
            }
            return
        }
    }
    const b = !e && s.tb && !s.tb.dead ? s.tb : null
    if (b) {
        const d = hyp(b.cx - s.x, b.cy - s.y),
            reach = arch ? 3.6 : 0.8 + b.s * 0.45
        if (d <= reach) {
            s.path = null
            if (s.cd <= 0) {
                attackB(s, b)
            }
        } else {
            s.rep -= dt
            if (s.rep <= 0 || !s.path) {
                s.rep = 0.9
                goTo(s, clampN(b.cx), clampN(b.cy), b.cx, b.cy, siegeOf(s.o))
            }
            if (s.path) {
                sMove(s, dt, sSpeed(s, 0.9))
            }
        }
        return
    }
    s.run = Math.max(0, s.run - dt)
    if (!GV.S.en.length || ownedT(s.o, clampN(s.x), clampN(s.y))) {
        s.hp = Math.min(s.max, s.hp + 3 * dt)
    }
    if (s.post && !flag && !s.path) {
        if (!s.onWall) {
            goTo(s, s.post.x, s.post.y, s.post.x, s.post.y)
        }
        return
    }
    if (s.post && !flag) {
        sMove(s, dt, sSpeed(s, 0.85))
        return
    }
    idleMove(s, dt)
}
export function sMove(s?, dt?, sp?) {
    const p = s.path[s.pi],
        b = bAt(clampN(p[0]), clampN(p[1]))
    if (
        b &&
        rivBlock(b, s.o) &&
        b !== s.tb &&
        hyp(b.cx - s.x, b.cy - s.y) < 1.4
    ) {
        if (s.cd <= 0) {
            attackB(s, b)
        }
        if (b.dead) {
            s.path = null
        }
        return
    }
    follow(s, dt, sp)
}
/* how: 'arrow', 'melee' or 'stone'. att: the unit striking, for flanking. */
export function hitSold(s?, dmg?, how?, att?) {
    if (s.dead) {
        return
    }
    if (att && how === 'melee') {
        dmg *= flankMul(att, s)
    }
    if (s.kind === 'shield') {
        dmg *= how === 'arrow' ? 0.4 : how === 'melee' ? 0.75 : 1
    } else if (how === 'arrow' && UNITS[s.kind].ranged && shieldCover(s)) {
        dmg *= 0.5
    }
    s.hp -= s.onWall ? dmg * 0.5 : dmg
    if (s.hp <= 0) {
        s.dead = true
        puff(s.x, s.y, 4, '#b9b0a0')
        if (s.post && s.post.arch === s) {
            s.post.arch = null
        }
        if (s === captain(s.o)) {
            GV.caps[s.o] = null
            player(s.o).capDown = 60
            shock(s.x, s.y, 0, s.o, 35, 10)
            if (s.o === GV.me) {
                toast(
                    'The captain has fallen. A new one will take up the banner in a while.'
                )
            }
        } else if (s.kind !== 'scout') {
            shock(s.x, s.y, 0, s.o, 10, 4)
        }
    }
}
/* A unit is open once the keep is grand enough for it. */
export const unitOpen = (k: string, o: number) =>
    !UNITS[k].need || ownKeep(o).lvl >= UNITS[k].need
export function train(b?, auto?, kind?) {
    const d = DEF[b.t]
    kind =
        kind ||
        b.trainKind ||
        d.units.find((k?) => unitOpen(k, b.o)) ||
        d.units[0]
    const U = UNITS[kind]
    if (!unitOpen(kind, b.o)) {
        if (!auto) {
            nope(
                U.plural[0].toUpperCase() +
                    U.plural.slice(1) +
                    ' need a ' +
                    TIERS[U.need - 1].toLowerCase() +
                    '.'
            )
        }
        return
    }
    if (garr(b) >= d.garrison) {
        if (!auto) {
            nope(
                'This ' +
                    d.name.toLowerCase() +
                    ' is full. Build another for more.'
            )
        }
        return
    }
    if (!afford(b.o, U.cost)) {
        if (
            auto &&
            U.cost.weapons &&
            resOf(b.o).weapons < U.cost.weapons &&
            afford(b.o, { ...U.cost, weapons: 0 }) &&
            GV.S.t > (GV.weapToast || 0)
        ) {
            GV.weapToast = GV.S.t + 120
            toast(
                'Your ' +
                    d.name.toLowerCase() +
                    ' cannot recruit: no weapons left. A blacksmith or a caravan can get more.',
                { key: 'weapons', tone: 'warn' }
            )
        }
        if (!auto) {
            nope(
                'A ' +
                    U.name.toLowerCase() +
                    ' costs ' +
                    costText(U.cost) +
                    '.' +
                    (U.cost.weapons && resOf(b.o).weapons < U.cost.weapons
                        ? ' A blacksmith or a caravan can get weapons.'
                        : '')
            )
        }
        return
    }
    // A villager of the owner of the building.
    let u = GV.S.vill.find((u?) => !u.job && u.o === b.o)
    if (!u && !auto) {
        u = GV.S.vill
            .filter((u?) => u.o === b.o)
            .sort((a?, c?) => (c.job ? c.job.w : 0) - (a.job ? a.job.w : 0))[0]
    }
    if (!u) {
        if (!auto) {
            nope('No villagers to train. Build houses to grow the village.')
        }
        return
    }
    pay(b.o, U.cost)
    GV.S.vill.splice(GV.S.vill.indexOf(u), 1)
    addSoldier(b, u.x, u.y, kind)
}
export function sendScout(rgId?, o = soleHuman()) {
    const rg = GV.regs[rgId]
    if (!rg) {
        return false
    }
    if (knows(o, rgId)) {
        nope('That land is already known.')
        return false
    }
    if (!rg.adj.some((a?) => knows(o, a))) {
        nope('Too deep in the unknown. Scout the lands next to it first.')
        return false
    }
    if (
        GV.S.sold.some(
            (s?) => s.kind === 'scout' && s.o === o && s.goal === rgId
        )
    ) {
        nope('A scout is already riding there.')
        return false
    }
    const R = resOf(o)
    if (R.gold < 15) {
        nope('A scout needs 15 gold for the road.')
        return false
    }
    R.gold -= 15
    const s = addSoldier(
        ownKeep(o),
        player(o).kx + 0.5,
        player(o).ky + 2.6,
        'scout'
    )
    s.goal = rgId
    note(
        'A scout rides out toward the ' +
            compass(rg.sx - me().kx, rg.sy - me().ky) +
            '.'
    )
    return true
}
export function warCry(o = soleHuman()) {
    const P = player(o)
    if (!captain(P.id)) {
        nope('The captain must be alive to sound the war cry.')
        return
    }
    if (P.cryCd > 0) {
        return
    }
    P.cry = 15
    P.cryCd = 90
    for (const s of GV.S.sold) {
        if (s.o === o && UNITS[s.kind].dmg && !UNITS[s.kind].siege) {
            puff(s.x, s.y, 3, '#e8c45a')
        }
    }
    note(
        'The captain sounds the war cry. Your soldiers strike harder for fifteen seconds.'
    )
}
export function fireArrows(o = soleHuman()) {
    const P = player(o),
        R = P.res
    if (P.burnCd > 0) {
        return
    }
    if (R.wood < 20) {
        nope('Fire arrows need 20 wood for pitch and kindling.')
        return
    }
    R.wood -= 20
    P.burnT = 12
    P.burnCd = 100
    note(
        'Braziers are lit along the walls. For twelve seconds every arrow flies burning.'
    )
}

/* Send the nearest free soldiers after an enemy rider: knights first, then the rest. */
export function huntDown(e?, o = soleHuman()) {
    const pool = GV.S.sold.filter(
        (s?) =>
            !s.dead &&
            s.o === o &&
            s.kind !== 'scout' &&
            s.kind !== 'captain' &&
            !UNITS[s.kind].siege &&
            s.kind !== 'engineer'
    )
    pool.sort(
        (a?, b?) =>
            (b.kind === 'knight' ? 1 : 0) - (a.kind === 'knight' ? 1 : 0) ||
            hyp(a.x - e.x, a.y - e.y) - hyp(b.x - e.x, b.y - e.y)
    )
    const go = pool.slice(0, 4)
    for (const s of go) {
        s.hunt = e
        s.huntT = 90
        s.think = 0
        s.path = null
    }
    return go.length
}
