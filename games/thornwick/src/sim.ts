import { assignSquads, nearOwnBanner } from './army'
import {
    buildGrid,
    foeSoldNear,
    foesOf,
    highAt,
    inWood,
    moraleTick,
    pvp,
} from './combat'
import { DEF, KEEP_DMG } from './config'
import { checkDeeds } from './deeds'
import { hyp } from './detmath'
import {
    eat,
    ecoTick,
    fireMul,
    growMul,
    hostileTo,
    reachBonus,
    stores,
    tavernTick,
} from './eco'
import { cardOf, startEvent } from './events'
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
    villOf,
} from './helpers'
import { refreshOwn } from './land'
import { livingTick } from './livingworld'
import { damageB, eUpdate, hitEnemy, ignite, rivalsTick } from './lords'
import { computeFlow, recomputePaths } from './path'
import {
    addSoldier,
    assignJobs,
    hitSold,
    sUpdate,
    spawnVillager,
    train,
    vUpdate,
} from './people'
import {
    type Player,
    captain,
    inPlay,
    isHuman,
    me,
    ownKeep,
    player,
    resOf,
} from './player'
import { chronTick } from './realm'
import { rnd } from './rng'
import {
    bAt,
    clampN,
    isNight,
    knows,
    regAt,
    rivById,
    season,
    wx,
    wy,
} from './state'
import { GV } from './vars'
import { rangeMul } from './weather'
import { worldTick } from './world'

export function tick(dt?) {
    // rng.ts counts the draws made outside a tick: in lockstep each is a desync.
    GV.inTick = true
    try {
        runTick(dt)
    } finally {
        GV.inTick = false
    }
}
function runTick(dt?) {
    // The tick number. Multiplayer peers apply each command at a fixed tick.
    GV.S.tn = (GV.S.tn || 0) + 1
    if (GV.onTick) {
        GV.onTick(GV.S.tn)
    }
    // Flush the dirty maps in the tick, after its commands, and not once per
    // frame in main.ts: a frame can run more than one tick, and each peer must
    // see the same maps. The road map is costly (a search to each building),
    // so it is built again at most every 15 ticks, at the same ticks on all
    // peers.
    if (GV.ownDirty) {
        refreshOwn()
    }
    if (GV.pathsDirty && GV.S.tn % 15 === 0) {
        recomputePaths()
    }
    GV.S.t += dt
    // Deeds pay resources and the chronicle marks milestones. They change the
    // realm, so they run in the tick and not with the HUD (once per frame).
    if (GV.S.tn % 8 === 0) {
        checkDeeds()
        chronTick()
    }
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

    for (const P of inPlay()) {
        villageTick(P, dt, se)
    }
    ecoTick(dt)
    livingTick(dt)
    gwTick(dt)
    if ((GV.trainCd -= dt) <= 0) {
        GV.trainCd = 2
        for (const b of GV.S.b) {
            if (isHuman(b.o) && DEF[b.t].garrison && b.auto) {
                train(b, true)
            }
        }
    }
    for (const P of inPlay()) {
        P.cry = Math.max(0, P.cry - dt)
        P.cryCd = Math.max(0, P.cryCd - dt)
        P.burnT = Math.max(0, P.burnT - dt)
        P.burnCd = Math.max(0, P.burnCd - dt)
        if (!captain(P.id) && P.capDown > 0 && (P.capDown -= dt) <= 0) {
            addSoldier(ownKeep(P.id), P.kx + 0.5, P.ky + 2.6, 'captain')
            if (P.id === GV.me) {
                note('A new captain takes up the banner of ' + P.name + '.')
            }
        }
    }
    // Each player's event card. The event code acts for GV.evO (evO()).
    for (const P of inPlay()) {
        GV.evO = P.id
        if (P.ev) {
            if ((P.ev.ttl -= dt) <= 0) {
                const ex = cardOf(P.ev).expire
                P.ev = null
                if (ex) {
                    ex()
                }
            }
        } else if ((P.evCd -= dt) <= 0) {
            P.evCd = 130 + rnd() * 80
            startEvent()
        }
    }
    GV.evO = undefined
    rivalsTick(dt)
    worldTick(dt)

    if ((GV.gateCd -= dt) <= 0) {
        GV.gateCd = 0.5
        for (const b of GV.S.b) {
            if (!isHuman(b.o) || (b.t !== 'gate' && b.t !== 'bridge')) {
                continue
            }
            let n = 0,
                close = 0,
                ram = false
            // The raiders, and with more than one human the soldiers of the others.
            for (const e of foesOf(b.o)) {
                if (e.side ? e.mode !== 'atk' : e.dead) {
                    continue
                }
                const d = hyp(e.x - b.x, e.y - b.y)
                if (d < 7) {
                    n++
                }
                if (d < 1.8) {
                    close++
                    if (e.type === 'ram' || e.kind === 'pram') {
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
                    for (const e of foesOf(b.o)) {
                        if (hyp(e.x - b.x, e.y - b.y) < 1.9) {
                            if (e.side) {
                                hitEnemy(e, 45)
                            } else {
                                hitSold(e, 45, 'stone')
                            }
                        }
                    }
                    for (const o of GV.S.b) {
                        if (o.ladder > 0 && hyp(o.x - b.x, o.y - b.y) < 2.2) {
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
            if (isHuman(b.o)) {
                // A siege by another human stops the repairs too.
                if (calm && !(pvp() && foeSoldNear(b.o, b.cx, b.cy, 9))) {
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
                    b.cd > 0
                        ? null
                        : isHuman(b.o)
                          ? foesOf(b.o)
                          : targetsOf(b.o),
                foeB =
                    targets && SIEGE_SHOOTERS[b.t] && !(b.sbT > GV.S.t)
                        ? foeBldOf(b.o)
                        : null
            if (targets && (targets.length || (foeB && foeB.length))) {
                let range = isKeep
                    ? isHuman(b.o) && b.lvl >= 3
                        ? 5.5
                        : 4.5
                    : d.range +
                      (isHuman(b.o) && b.t !== 'mangonel' ? reachBonus(b.o) : 0)
                if (
                    night &&
                    isHuman(b.o) &&
                    !isKeep &&
                    !near(b, 'brazier', 4.5)
                ) {
                    range *= 0.75
                }
                if (!isKeep && highAt(b.cx, b.cy)) {
                    range += 1
                }
                range *= rangeMul()
                let e = targets.length
                    ? nearest(targets, b.cx, b.cy, range)
                    : null
                const mang = b.t === 'mangonel' && isHuman(b.o)
                if (e && mang && hyp(e.x - b.cx, e.y - b.cy) < 2.5) {
                    e = null
                    let bd = range
                    for (const o of targets) {
                        const dd = hyp(o.x - b.cx, o.y - b.cy)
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
                            dur: Math.max(0.6, hyp(e.x - b.cx, e.y - b.cy) / 6),
                            dmg: d.dmg,
                            stone: 1,
                            ...(pvp() ? { o: b.o } : {}),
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
                            burn: isHuman(b.o) && player(b.o).burnT > 0,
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
            b.fire -=
                dt * (wellNear ? 3.5 : 1) * (isHuman(b.o) ? fireMul(b.o) : 1)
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
                            hyp(o.cx - b.cx, o.cy - b.cy) < 1.9 &&
                            rnd() < 0.3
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
                    if (!hb.dead && rnd() < 0.3) {
                        ignite(hb)
                    }
                }
                for (const e of GV.S.en) {
                    if (e.fac === a.war && hyp(e.x - a.tx, e.y - a.ty) <= 1.4) {
                        hitEnemy(e, 12, a.by)
                    }
                }
            } else if (a.side) {
                if (hb && isHuman(hb.o)) {
                    damageB(hb, a.dmg)
                    if (!hb.dead && rnd() < 0.35) {
                        ignite(hb)
                    }
                }
                for (const s of GV.S.sold) {
                    if (hyp(s.x - a.tx, s.y - a.ty) <= 1.3) {
                        hitSold(s, 12, 'stone')
                    }
                }
            } else {
                for (const e of GV.S.en) {
                    if (hyp(e.x - a.tx, e.y - a.ty) <= 1.4) {
                        hitEnemy(e, a.dmg)
                    }
                }
                // A stone of a human, with more than one human: it hits the
                // soldiers and buildings of the others too.
                const pv = a.o !== undefined
                if (pv) {
                    for (const s of GV.S.sold) {
                        if (s.o !== a.o && hyp(s.x - a.tx, s.y - a.ty) <= 1.3) {
                            hitSold(s, 12, 'stone')
                        }
                    }
                }
                if (hb && (!isHuman(hb.o) || (pv && hb.o !== a.o))) {
                    damageB(hb, a.dmg)
                    if (!hb.dead && rnd() < 0.3) {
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
                // Fire arrows set foe buildings alight: a lord's, or with more
                // humans another human's.
                if (
                    a.burn &&
                    !a.b.dead &&
                    (!isHuman(a.b.o) || (pvp() && a.b.o !== a.by)) &&
                    rnd() < 0.25
                ) {
                    ignite(a.b)
                }
            }
        } else if (a.e && !a.e.dead) {
            // Trees catch many of the arrows shot at those standing among them.
            if (inWood(a.e.x, a.e.y) && rnd() < 0.35) {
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
/* The owners whose buildings the defences of owner o may shoot at, or null.
   A human's: the bandits, the lords at war with that human, and with more
   than one human the other humans in play. A lord's: the humans it is at
   war with, and a lord it fights. */
function foeOwners(o?) {
    const set = {}
    let any = false
    if (isHuman(o)) {
        set[9] = 1
        const tr = player(o).trade
        for (const rv of GV.S.riv) {
            if (
                !rv.dead &&
                (hostileTo(rv, o) || !tr.some((r?) => r.r === rv.id))
            ) {
                set[rv.id] = 1
            }
        }
        if (pvp()) {
            for (const Q of inPlay()) {
                if (Q.id !== o) {
                    set[Q.id] = 1
                }
            }
        }
        return set
    }
    const rv = rivById(o)
    if (!rv || rv.dead) {
        return null
    }
    for (const Q of inPlay()) {
        if (hostileTo(rv, Q.id)) {
            set[Q.id] = 1
            any = true
        }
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
   second per owner: buildings that fell since are skipped where it is used.
   Kept on GV so snapshots restore the exact cache timing. */
function foeBldOf(o?) {
    if (
        !GV.foeBT ||
        GV.foeBAt === undefined ||
        GV.S.t - GV.foeBAt >= 1 ||
        GV.S.t < GV.foeBAt
    ) {
        GV.foeBT = {}
        GV.foeBAt = GV.S.t
    }
    if (!GV.foeBT[o]) {
        GV.foeBT[o] = foeBuildings(o)
    }
    return GV.foeBT[o]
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
        const dc = hyp(o.cx - b.cx, o.cy - b.cy)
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
            dur: Math.max(0.6, hyp(best.cx - b.cx, best.cy - b.cy) / 6),
            dmg: d.dmg,
            stone: 1,
            side: isHuman(b.o) ? 0 : 1,
            war: isHuman(b.o) || isHuman(best.o) ? 0 : best.o,
            by: b.o,
            // With more humans a human's stone hurts the others (see the
            // stones below).
            ...(pvp() && isHuman(b.o) ? { o: b.o } : {}),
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
            burn: isHuman(b.o) && player(b.o).burnT > 0,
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
        if (rg && rg.gen !== false && !knows(s.o, rg.id)) {
            player(s.o).disc[rg.id] = 1
            GV.ownDirty = true
            found = rg
        }
    }
    if (found && GV.S.t > (GV.revealToast || 0)) {
        GV.revealToast = GV.S.t + 20
        note(
            'Your soldiers march into unknown land to the ' +
                compass(found.sx - me().kx, found.sy - me().ky) +
                '. It is now on your map.'
        )
    }
}
/** The village of human P: settlers, meals and tavern takings. */
function villageTick(P: Player, dt: number, se: number) {
    if ((P.growCd -= dt) <= 0) {
        P.growCd =
            (GV.S.b.some((b?) => b.t === 'chapel' && b.o === P.id) ? 3.5 : 6) *
            (se === 3 ? 1.6 : 1) *
            (P.boon === 'hands' ? 0.75 : 1) *
            growMul(P.id)
        if (pop(P.id) < cap(P.id) && stores(P.id) >= 20) {
            spawnVillager(P.id, false)
        }
    }
    if ((P.eatCd -= dt) <= 0) {
        P.eatCd = 8
        const need = pop(P.id)
        // The royal court of a Great keep doubles the tax.
        const K = ownKeep(P.id)
        resOf(K.o).gold += Math.floor(villOf(P.id) / 10) * (K.lvl >= 3 ? 2 : 1)
        const mines = GV.regs.reduce(
            (n?, rg?) => n + (rg.owner === K.o && rg.poi === 'mine' ? 1 : 0),
            0
        )
        if (mines) {
            gain(
                K.o,
                'gold',
                4 * mines,
                player(K.o).kx + 0.5,
                player(K.o).ky + 0.5
            )
        }
        if (eat(P.id, need)) {
            P.hungry = 0
        } else {
            if (++P.hungry >= 2 && villOf(P.id) > 1) {
                const mine = GV.S.vill.filter((u?) => u.o === P.id)
                const u = mine.find((u?) => !u.job) || mine[mine.length - 1]
                GV.S.vill.splice(GV.S.vill.indexOf(u), 1)
                P.hungry = 0
                if (P.id === GV.me) {
                    toast(
                        'The stores are empty. A villager has left.' +
                            (se === 3
                                ? ' Winter is hard without food.'
                                : ' Build more farms.'),
                        { key: 'food' }
                    )
                }
            } else if (P.hungry === 1 && P.id === GV.me) {
                toast(
                    'Food has run out. Villagers will leave unless they are fed.',
                    { key: 'food' }
                )
            }
        }
    }
    if ((P.tavCd -= dt) <= 0) {
        P.tavCd = 10
        tavernTick(P.id)
    }
}
