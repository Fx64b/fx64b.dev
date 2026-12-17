import { assignSquads, nearOwnBanner } from './army'
import { buildGrid, highAt, inWood, moraleTick } from './combat'
import { DEF, KEEP_DMG, KX, KY } from './config'
import {
    eat,
    ecoTick,
    fireMul,
    growMul,
    hostile as lordHostile,
    reachBonus,
    stores,
    tavernTick,
} from './eco'
import { startEvent } from './events'
import { gwTick } from './greatwork'
import { tintAll } from './ground'
import {
    cap,
    compass,
    flam,
    gain,
    near,
    nearest,
    nearestSold,
    note,
    pop,
    puff,
    toast,
} from './helpers'
import { refreshOwn } from './land'
import { livingTick } from './livingworld'
import { damageB, eUpdate, hitEnemy, ignite, rivalsTick } from './lords'
import { computeFlow } from './path'
import {
    addSoldier,
    assignJobs,
    hitSold,
    sUpdate,
    spawnVillager,
    train,
    vUpdate,
} from './people'
import { bAt, clampN, isNight, regAt, rivById, season, wx, wy } from './state'
import { GV } from './vars'
import { rangeMul } from './weather'
import { worldTick } from './world'

export function tick(dt?) {
    GV.S.t += dt
    const se = season()
    if (se !== GV.curSeason) {
        if (GV.curSeason >= 0) {
            note(
                [
                    'Spring returns. The fields are sown again.',
                    'Summer. The roads are dry and armies march in strength.',
                    'Autumn. The harvest is rich, so fill the stores before the snow.',
                    'Winter has come. Farms lie fallow until spring.',
                ][se]
            )
        }
        GV.curSeason = se
        if (GV.gcv) {
            tintAll()
        }
    }
    if (GV.ownDirty) {
        refreshOwn()
    }
    if (GV.flowLazy && (GV.flowCd -= dt) <= 0) {
        GV.flowLazy = false
        GV.flowCd = 3
        GV.flowDirty = true
    }
    if (GV.flowDirty) {
        computeFlow()
    }
    if ((GV.jobCd -= dt) <= 0) {
        GV.jobCd = 1
        assignJobs()
        revealBySoldiers()
    }

    if ((GV.S.growCd -= dt) <= 0) {
        GV.S.growCd =
            (GV.S.b.some((b?) => b.t === 'chapel' && b.o === 0) ? 3.5 : 6) *
            (se === 3 ? 1.6 : 1) *
            (GV.S.boon === 'hands' ? 0.75 : 1) *
            growMul()
        if (pop() < cap() && stores() >= 20) {
            spawnVillager(false)
        }
    }
    if ((GV.S.eatCd -= dt) <= 0) {
        GV.S.eatCd = 8
        const need = pop()
        // The royal court of a Great keep doubles the tax.
        GV.S.res.gold +=
            Math.floor(GV.S.vill.length / 10) * (GV.keep.lvl >= 3 ? 2 : 1)
        const mines = GV.regs.reduce(
            (n?, rg?) => n + (rg.owner === 0 && rg.poi === 'mine' ? 1 : 0),
            0
        )
        if (mines) {
            gain('gold', 4 * mines, KX + 0.5, KY + 0.5)
        }
        if (eat(need)) {
            GV.S.hungry = 0
        } else {
            if (++GV.S.hungry >= 2 && GV.S.vill.length > 1) {
                const u =
                    GV.S.vill.find((u?) => !u.job) ||
                    GV.S.vill[GV.S.vill.length - 1]
                GV.S.vill.splice(GV.S.vill.indexOf(u), 1)
                GV.S.hungry = 0
                toast(
                    'The stores are empty. A villager has left.' +
                        (se === 3
                            ? ' Winter is hard without food.'
                            : ' Build more farms.'),
                    { key: 'food' }
                )
            } else if (GV.S.hungry === 1) {
                toast(
                    'Food has run out. Villagers will leave unless they are fed.',
                    { key: 'food' }
                )
            }
        }
    }
    if ((GV.S.tavCd -= dt) <= 0) {
        GV.S.tavCd = 10
        tavernTick()
    }
    ecoTick(dt)
    livingTick(dt)
    gwTick(dt)
    if ((GV.trainCd -= dt) <= 0) {
        GV.trainCd = 2
        for (const b of GV.S.b) {
            if (b.o === 0 && DEF[b.t].garrison && b.auto) {
                train(b, true)
            }
        }
    }
    GV.S.cry = Math.max(0, GV.S.cry - dt)
    GV.S.cryCd = Math.max(0, GV.S.cryCd - dt)
    GV.S.burnT = Math.max(0, GV.S.burnT - dt)
    GV.S.burnCd = Math.max(0, GV.S.burnCd - dt)
    if (!GV.capU && GV.S.capDown > 0 && (GV.S.capDown -= dt) <= 0) {
        addSoldier(GV.keep, KX + 0.5, KY + 2.6, 'captain')
        note('A new captain takes up the banner of Thornwick.')
    }
    if (GV.S.ev) {
        if ((GV.S.ev.ttl -= dt) <= 0) {
            const ev = GV.S.ev
            GV.S.ev = null
            if (ev.expire) {
                ev.expire()
            }
        }
    } else if ((GV.S.evCd -= dt) <= 0) {
        GV.S.evCd = 130 + Math.random() * 80
        startEvent()
    }
    rivalsTick(dt)
    worldTick(dt)

    if ((GV.gateCd -= dt) <= 0) {
        GV.gateCd = 0.5
        for (const b of GV.S.b) {
            if (b.o !== 0 || (b.t !== 'gate' && b.t !== 'bridge')) {
                continue
            }
            let n = 0,
                close = 0,
                ram = false
            for (const e of GV.S.en) {
                if (e.mode !== 'atk') {
                    continue
                }
                const d = Math.hypot(e.x - b.x, e.y - b.y)
                if (d < 7) {
                    n++
                }
                if (d < 1.8) {
                    close++
                    if (e.type === 'ram') {
                        ram = true
                    }
                }
            }
            if (b.auto) {
                if (b.t === 'gate') {
                    if (b.shut !== n > 0) {
                        b.shut = n > 0
                        GV.flowDirty = true
                    }
                } else if (b.up !== n > 0) {
                    b.up = n > 0
                    GV.flowDirty = true
                }
            }
            if (b.t === 'gate') {
                if (b.oil > 0) {
                    b.oil -= 0.5
                } else if (close >= 2 || ram) {
                    b.oil = 25
                    for (const e of GV.S.en) {
                        if (Math.hypot(e.x - b.x, e.y - b.y) < 1.9) {
                            hitEnemy(e, 45)
                        }
                    }
                    for (const o of GV.S.b) {
                        if (
                            o.ladder > 0 &&
                            Math.hypot(o.x - b.x, o.y - b.y) < 2.2
                        ) {
                            o.ladder = 0
                            GV.flowDirty = true
                        }
                    }
                    for (let i = 0; i < 16; i++) {
                        GV.parts.push({
                            x: wx(b.x, b.y) + (Math.random() - 0.5) * 30,
                            y: wy(b.x, b.y) - 16 + Math.random() * 6,
                            vx: (Math.random() - 0.5) * 20,
                            vy: 14 + Math.random() * 14,
                            t: 0,
                            life: 0.6 + Math.random() * 0.4,
                            c: i % 2 ? '#ffb02e' : '#ffe06a',
                            s: 1,
                        })
                    }
                }
            }
        }
    }

    for (const u of GV.S.vill) {
        vUpdate(u, dt)
    }
    buildGrid()
    if ((GV.sqCd -= dt) <= 0) {
        GV.sqCd = 1
        assignSquads()
    }
    for (const s of GV.S.sold) {
        if (!s.dead) {
            moraleTick(s, dt, nearOwnBanner)
            sUpdate(s, dt)
        }
    }
    for (const e of GV.S.en.slice()) {
        if (!e.dead) {
            moraleTick(e, dt)
            eUpdate(e, dt)
        }
        if (GV.S.over) {
            return
        }
    }

    const calm = !GV.S.en.some((e?) => e.mode === 'atk'),
        night = isNight(),
        foeT = {},
        targetsOf = (o?) => {
            if (!foeT[o]) {
                const w = GV.S.en.filter(
                    (x?) => x.mode === 'war' && x.foe === o
                )
                foeT[o] = w.length ? GV.S.sold.concat(w) : GV.S.sold
            }
            return foeT[o]
        }
    for (const b of GV.S.b.slice()) {
        if (b.dead) {
            continue
        }
        if (b.hit > 0) {
            b.hit -= dt
        }
        if (b.ladder > 0) {
            b.ladder -= dt * (nearestSold(b.x, b.y, 1.6, true) ? 5 : 1)
            if (b.ladder <= 0) {
                b.ladder = 0
                GV.flowDirty = true
            }
        }
        // A building under fire from a tower or a mangonel does not mend.
        if (
            b.hp < b.max &&
            b.t !== 'stakes' &&
            !(b.fire > 0) &&
            !(b.shotT > GV.S.t)
        ) {
            if (b.o === 0) {
                if (calm) {
                    b.hp = Math.min(b.max, b.hp + b.max * 0.02 * dt)
                }
            } else if (!nearestSold(b.cx, b.cy, 9, true)) {
                b.hp = Math.min(b.max, b.hp + b.max * 0.01 * dt)
            }
        }
        const d = DEF[b.t],
            isKeep = b.t === 'keep'
        if (d.range || isKeep) {
            b.cd -= dt
            // Only worked out when the building can shoot, and once per tick per lord.
            const targets =
                    b.cd > 0 ? null : b.o === 0 ? GV.S.en : targetsOf(b.o),
                foeB =
                    targets && SIEGE_SHOOTERS[b.t] && !(b.sbT > GV.S.t)
                        ? foeBldOf(b.o)
                        : null
            if (targets && (targets.length || (foeB && foeB.length))) {
                let range = isKeep
                    ? b.o === 0 && b.lvl >= 3
                        ? 5.5
                        : 4.5
                    : d.range +
                      (b.o === 0 && b.t !== 'mangonel' ? reachBonus() : 0)
                if (night && b.o === 0 && !isKeep && !near(b, 'brazier', 4.5)) {
                    range *= 0.75
                }
                if (!isKeep && highAt(b.cx, b.cy)) {
                    range += 1
                }
                range *= rangeMul()
                let e = targets.length
                    ? nearest(targets, b.cx, b.cy, range)
                    : null
                const mang = b.t === 'mangonel' && b.o === 0
                if (e && mang && Math.hypot(e.x - b.cx, e.y - b.cy) < 2.5) {
                    e = null
                    let bd = range
                    for (const o of GV.S.en) {
                        const dd = Math.hypot(o.x - b.cx, o.y - b.cy)
                        if (dd >= 2.5 && dd < bd) {
                            bd = dd
                            e = o
                        }
                    }
                }
                if (e) {
                    if (mang) {
                        b.cd = d.rate
                        GV.S.shots.push({
                            x: b.cx,
                            y: b.cy,
                            z: 16,
                            tx: e.x,
                            ty: e.y,
                            t: 0,
                            dur: Math.max(
                                0.6,
                                Math.hypot(e.x - b.cx, e.y - b.cy) / 6
                            ),
                            dmg: d.dmg,
                            stone: 1,
                        })
                    } else {
                        b.cd = isKeep ? 1 : d.rate
                        GV.S.shots.push({
                            x: b.cx,
                            y: b.cy,
                            z: isKeep
                                ? 30 + b.lvl * 8
                                : b.t === 'tower'
                                  ? 24
                                  : 18,
                            e,
                            t: 0,
                            dur: 0.28,
                            by: b.o,
                            burn: b.o === 0 && GV.S.burnT > 0,
                            dmg: isKeep
                                ? KEEP_DMG[b.lvl - 1]
                                : b.t === 'mangonel'
                                  ? 14
                                  : d.dmg,
                        })
                    }
                } else if (!(foeB && shootBuilding(b, d, range, foeB))) {
                    b.cd = 0.25
                }
            } else if (b.cd <= 0) {
                b.cd = 0.25
            }
        }
        if (b.fire > 0) {
            const wellNear = near(b, 'well', 4.6)
            b.fire -= dt * (wellNear ? 3.5 : 1) * (b.o === 0 ? fireMul() : 1)
            damageB(b, 4.2 * dt, true)
            if (GV.S.over) {
                return
            }
            if (b.dead) {
                continue
            }
            if ((b.spread -= dt) <= 0) {
                b.spread = 1.5
                if (!wellNear) {
                    for (const o of GV.S.b) {
                        if (
                            o !== b &&
                            !o.fire &&
                            flam(o) &&
                            Math.hypot(o.cx - b.cx, o.cy - b.cy) < 1.9 &&
                            Math.random() < 0.3
                        ) {
                            ignite(o)
                        }
                    }
                }
            }
            if (b.fire <= 0) {
                b.fire = 0
            }
        }
    }
    for (const a of GV.S.shots) {
        a.t += dt
        if (a.t < a.dur) {
            continue
        }
        a.done = true
        if (a.stone) {
            const hb = bAt(clampN(a.tx), clampN(a.ty))
            if (a.war) {
                if (hb && hb.o === a.war) {
                    damageB(hb, a.dmg * (a.dmgB || 1), false, a.by)
                    if (!hb.dead && Math.random() < 0.3) {
                        ignite(hb)
                    }
                }
                for (const e of GV.S.en) {
                    if (
                        e.fac === a.war &&
                        Math.hypot(e.x - a.tx, e.y - a.ty) <= 1.4
                    ) {
                        hitEnemy(e, 12, a.by)
                    }
                }
            } else if (a.side) {
                if (hb && hb.o === 0) {
                    damageB(hb, a.dmg)
                    if (!hb.dead && Math.random() < 0.35) {
                        ignite(hb)
                    }
                }
                for (const s of GV.S.sold) {
                    if (Math.hypot(s.x - a.tx, s.y - a.ty) <= 1.3) {
                        hitSold(s, 12, 'stone')
                    }
                }
            } else {
                for (const e of GV.S.en) {
                    if (Math.hypot(e.x - a.tx, e.y - a.ty) <= 1.4) {
                        hitEnemy(e, a.dmg)
                    }
                }
                if (hb && hb.o !== 0) {
                    damageB(hb, a.dmg)
                    if (!hb.dead && Math.random() < 0.3) {
                        ignite(hb)
                    }
                }
            }
            puff(a.tx, a.ty, 8, '#a89f8c')
            if (GV.S.over) {
                return
            }
        } else if (a.b) {
            if (!a.b.dead) {
                damageB(a.b, a.dmg, false, a.by)
                if (
                    a.burn &&
                    !a.b.dead &&
                    a.b.o !== 0 &&
                    Math.random() < 0.25
                ) {
                    ignite(a.b)
                }
            }
        } else if (a.e && !a.e.dead) {
            // Trees catch many of the arrows shot at those standing among them.
            if (inWood(a.e.x, a.e.y) && Math.random() < 0.35) {
                continue
            }
            if (a.e.side) {
                hitEnemy(a.e, a.dmg, a.by)
                if (a.burn) {
                    a.e.burn = 4
                }
            } else {
                hitSold(a.e, a.dmg, 'arrow')
            }
        }
    }
    GV.S.shots = GV.S.shots.filter((a?) => !a.done)
    GV.S.en = GV.S.en.filter((e?) => !e.dead)
    GV.S.sold = GV.S.sold.filter((s?) => !s.dead)
    for (const f of GV.S.floats) {
        f.t += dt
    }
    GV.S.floats = GV.S.floats.filter((f?) => f.t < 1.2)
}

/*
 * Towers, watchtowers and mangonels that have no foe in reach shoot at foe
 * buildings near them. Yours shoot at a bandit camp, and at the buildings of
 * every lord you have no trade route with, or who is at war with you. A
 * lord's shoot at the buildings of whoever that lord is at war with.
 */
const SIEGE_SHOOTERS = { watch: 1, tower: 1, mangonel: 1 }
/* The owners whose buildings the defences of owner o may shoot at, or null. */
function foeOwners(o?) {
    const set = {}
    let any = false
    if (o === 0) {
        set[9] = 1
        for (const rv of GV.S.riv) {
            if (
                !rv.dead &&
                (lordHostile(rv) || !GV.S.trade.some((r?) => r.r === rv.id))
            ) {
                set[rv.id] = 1
            }
        }
        return set
    }
    const rv = rivById(o)
    if (!rv || rv.dead) {
        return null
    }
    if (lordHostile(rv)) {
        set[0] = 1
        any = true
    }
    for (const x of GV.S.riv) {
        if (
            x !== rv &&
            !x.dead &&
            ((rv.out && rv.foe === x.id) || (x.out && x.foe === rv.id))
        ) {
            set[x.id] = 1
            any = true
        }
    }
    return any ? set : null
}
/* The buildings the defences of owner o may shoot at. Made at most once a
   second per owner: buildings that fell since are skipped where it is used. */
let foeBT = {},
    foeBAt = -1,
    foeBS = null
function foeBldOf(o?) {
    if (foeBS !== GV.S || GV.S.t - foeBAt >= 1 || GV.S.t < foeBAt) {
        foeBT = {}
        foeBAt = GV.S.t
        foeBS = GV.S
    }
    if (!foeBT[o]) {
        foeBT[o] = foeBuildings(o)
    }
    return foeBT[o]
}
function foeBuildings(o?) {
    const set = foeOwners(o)
    return set ? GV.S.b.filter((x?) => set[x.o] && !x.dead && x.max > 0) : []
}
/* Shoot at the best foe building in reach. Buildings that shoot back come first.
   Gives false when there is none. */
function shootBuilding(b?, d?, range?, list?) {
    const mang = b.t === 'mangonel'
    let best = null,
        bs = Infinity
    for (const o of list) {
        if (o.dead) {
            continue
        }
        const dc = Math.hypot(o.cx - b.cx, o.cy - b.cy)
        // A mangonel cannot throw at what stands too close.
        if (dc - (o.s - 1) / 2 > range || (mang && dc < 2.5)) {
            continue
        }
        const sc = dc - (DEF[o.t].range || o.t === 'keep' ? 3 : 0)
        if (sc < bs) {
            bs = sc
            best = o
        }
    }
    if (!best) {
        // Nothing in reach: look again in a second, not every quarter.
        b.sbT = GV.S.t + 1
        return false
    }
    b.cd = d.rate
    best.shotT = GV.S.t + 6
    if (mang) {
        // Stones crush buildings. A lord's stone also hurts the soldiers by it.
        GV.S.shots.push({
            x: b.cx,
            y: b.cy,
            z: 16,
            tx: best.cx,
            ty: best.cy,
            t: 0,
            dur: Math.max(0.6, Math.hypot(best.cx - b.cx, best.cy - b.cy) / 6),
            dmg: d.dmg,
            stone: 1,
            side: b.o === 0 ? 0 : 1,
            war: b.o === 0 || best.o === 0 ? 0 : best.o,
            by: b.o,
        })
    } else {
        // Arrows do little to timber and stone: half their damage.
        GV.S.shots.push({
            x: b.cx,
            y: b.cy,
            z: b.t === 'tower' ? 24 : 18,
            b: best,
            t: 0,
            dur: 0.28,
            by: b.o,
            burn: b.o === 0 && GV.S.burnT > 0,
            dmg: d.dmg * 0.5,
        })
    }
    return true
}
/* Soldiers who march into land no one has seen reveal it, as a scout would. */
function revealBySoldiers() {
    let found = null
    for (const s of GV.S.sold) {
        if (s.dead) {
            continue
        }
        const rg = regAt(s.x, s.y)
        if (rg && rg.gen !== false && !GV.S.disc[rg.id]) {
            GV.S.disc[rg.id] = 1
            GV.ownDirty = true
            found = rg
        }
    }
    if (found && GV.S.t > (GV.revealToast || 0)) {
        GV.revealToast = GV.S.t + 20
        note(
            'Your soldiers march into unknown land to the ' +
                compass(found.sx - KX, found.sy - KY) +
                '. It is now on your map.'
        )
    }
}
