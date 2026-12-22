/*
 * Determinism test for multiplayer lockstep. Two pages start the same realm
 * from the same seed and get the same scripted commands at the same ticks.
 * Everything local is different:
 *   page A: runs tick() only, no render, small window;
 *   page B: runs step() with uneven frame times and game speeds, renders,
 *           pans and zooms the camera in a large window.
 * Each page records a hash of the simulation state (simhash.ts) every
 * CHECK ticks. When the hashes differ, the test runs both pages again with a
 * log of each random draw up to the first bad checkpoint, and prints the
 * first draw that differs and the parts of the state that differ.
 *
 * With one engine (the default), this shows that the simulation does not
 * depend on the frame rate, the camera or the render. With --engine-b firefox
 * or webkit, page B runs in that engine, so the test also shows that the two
 * engines agree (CI: .github/workflows/thornwick-determinism.yml).
 *
 * Run the game, then the test:
 *   pnpm dev:game
 *   node games/thornwick/perf/determinism.mjs [--ticks 9000] [--seed 12345]
 *       [--engine-a chromium] [--engine-b firefox] [--url ...]
 * Exits with 1 when the hashes differ.
 */
/* global console, process, window, document, setTimeout, performance */
import * as pw from 'playwright'

const args = process.argv.slice(2)
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const url = opt('--url', 'http://localhost:5174/games/thornwick/')
const TICKS = +opt('--ticks', 9000)
const SEED = +opt('--seed', 12345)
const CHECK = 150
const ENGINES = {
    A: opt('--engine-a', 'chromium'),
    B: opt('--engine-b', 'chromium'),
}
// Negative control: page B changes one bit of the random state at this tick,
// so the test must report a difference.
const SABOTAGE = +opt('--sabotage', -1)
// town: a small village that grows, studies and is raided (the default).
// war: a large realm with walls and an army that besieges a rival.
const SCENARIO = opt('--scenario', 'town')
// A golden trace: the behaviour at each checkpoint, recorded once and then
// compared, so that a refactor that must not change the game can prove it.
// The file is written when it does not exist.
const GOLDEN = opt('--golden', '')
// The owner id of the human player. A run with another id than 0 (for example
// --human 10) must match the same golden trace: the fingerprint writes the
// human's id as 0, so each difference is code that still means "owner 0".
const HID = +opt('--human', 0)
// More human players (phase 2): --humans 2 adds a second human, owner 10.
// Page B then views the game as that human, so the test also shows that what
// a player sees does not change the simulation. The script builds a small
// village for the second human; the commands still act for the first.
const HUMANS = +opt('--humans', 1)
// Snapshot test: page B saves the game at this tick (snapshot.ts), plays
// another realm for a while, then loads the save and goes on. Page A goes on
// without a save. From this tick on, the checkpoints also compare a hash of
// the whole snapshot, which covers more than simHash.
const SNAP = +opt('--snap', -1)
// With --snap-fresh, page A saves at tick SNAP and a new page B (in its own
// engine, as another human with --humans) loads A's save and goes on.
const FRESH = args.includes('--snap-fresh')
// Each human picks a choice of their event card (the golden traces do not).
const PICK = args.includes('--pick-events')
// With --snap: the run fails when no event card is picked after the save.
const NEED_PICKS = args.includes('--need-picks')
if (FRESH && SNAP < 0) {
    throw new Error('--snap-fresh needs --snap')
}
if ((FRESH || PICK) && GOLDEN) {
    throw new Error(
        'the golden traces are for runs without --snap-fresh and --pick-events'
    )
}
if (HUMANS > 1 && GOLDEN) {
    throw new Error('the golden traces are for one human')
}

for (const e of Object.values(ENGINES)) {
    if (!['chromium', 'firefox', 'webkit'].includes(e)) {
        throw new Error('unknown engine: ' + e)
    }
}
const browsers = { A: await pw[ENGINES.A].launch() }
browsers.B = ENGINES.B === ENGINES.A ? browsers.A : await pw[ENGINES.B].launch()
const closeAll = () =>
    Promise.all([...new Set(Object.values(browsers))].map((b) => b.close()))

/* The commands of the "player", the same on both pages. Each runs at the start
   of its tick, before the simulation moves, as lockstep will run them. */
function installScript(T, log, scenario, HID) {
    const GV = T.GV
    // Owner ids as the golden trace knows them: the human is 0.
    const gid = (v) => (v === HID ? 0 : v)
    // The first human's keep: the middle when alone, a spot on the ring when
    // more humans play (world.ts genWorld).
    const N = 315,
        KX = GV.S.pl[0].kx,
        KY = GV.S.pl[0].ky
    // A field of the human player: in the player record when it has moved
    // there (S.pl[0]), else in GV.S. The golden trace must not depend on where
    // a field lives, so that a refactor that moves it keeps the same trace.
    const pv = (k) => {
        const P = GV.S.pl && GV.S.pl[0]
        return P && k in P ? P[k] : GV.S[k]
    }
    const keep = () => pv('keep') || (GV.keeps ? GV.keeps[HID] : GV.keep)
    log.pv = pv
    /* The behaviour at a checkpoint, as plain numbers. */
    const fp = () => {
        const S = GV.S,
            o = {}
        const f64 = new Float64Array(1),
            u32 = new Uint32Array(f64.buffer)
        const H = () => {
            let h = 0x811c9dc5 | 0
            return {
                n(v) {
                    f64[0] = +v || 0
                    h = Math.imul(h ^ u32[0], 16777619)
                    h = Math.imul(h ^ u32[1], 16777619)
                },
                s(v) {
                    v = String(v)
                    for (let i = 0; i < v.length; i++) {
                        h = Math.imul(h ^ v.charCodeAt(i), 16777619)
                    }
                },
                get v() {
                    return h >>> 0
                },
            }
        }
        const list = (name, arr, nums, strs = []) => {
            const h = H()
            for (const u of arr) {
                for (const f of nums) {
                    h.n(f === 'o' || f === 'owner' ? gid(u[f]) : u[f])
                }
                for (const f of strs) {
                    h.s(u[f])
                }
            }
            o[name + '.n'] = arr.length
            o[name + '.h'] = h.v
        }
        o.tn = S.tn
        o.t = S.t
        o.rngN = S.rngN
        o.rngS = S.rngS
        const res = pv('res')
        for (const k of Object.keys(res).sort()) {
            o['res.' + k] = res[k]
        }
        list('b', S.b, ['x', 'y', 'hp', 'o', 'lvl', 'fire'], ['t'])
        list('vill', S.vill, ['x', 'y'], ['state'])
        list('sold', S.sold, ['x', 'y', 'hp', 'mor'], ['kind'])
        list('en', S.en, ['x', 'y', 'hp', 'fac'], ['type', 'mode'])
        list('shots', S.shots, ['x', 'y'])
        list('banners', pv('banners'), ['x', 'y', 'id'])
        // The fog of the first human (not rg.disc, the fog of the viewer:
        // page B may view the game as another human).
        const disc = pv('disc') || {}
        list(
            'regs',
            GV.regs.map((rg) => ({ owner: rg.owner, disc: !!disc[rg.id] })),
            ['owner', 'disc']
        )
        list('riv', S.riv, ['wealth', 'tier', 'dead', 'atkIn', 'pi'])
        for (const k of ['capLvl', 'capXp', 'wave', 'cry', 'cryCd']) {
            o[k] = pv(k)
        }
        o.over = S.over ? 1 : 0
        o.won = S.won ? 1 : 0
        o.keepHp = keep().hp
        o.keepLvl = keep().lvl
        const cap = GV.caps ? GV.caps[HID] : GV.capU
        o.capHp = cap ? cap.hp : -1
        o.tech = Object.keys(pv('tech') || {}).length
        o.study = pv('rs') ? pv('rs').p : -1
        o.disc = Object.keys(pv('disc') || {}).length
        return o
    }
    const placeNear = (t, r0) => {
        const size = T.DEF[t].size || 1
        for (let r = r0; r < r0 + 14; r++) {
            for (let y = KY - r; y <= KY + r; y++) {
                for (let x = KX - r; x <= KX + r; x++) {
                    if (Math.max(Math.abs(x - KX), Math.abs(y - KY)) !== r) {
                        continue
                    }
                    if (x % 4 === 0 || y % 4 === 0 || x + size >= N) {
                        continue
                    }
                    if (T.tryPlace(t, x, y, false)) {
                        return true
                    }
                }
            }
        }
        return false
    }
    const town = {
        10: () => T.applyBoon('merchants'),
        20: () => {
            const R = pv('res')
            for (const k of Object.keys(R)) {
                R[k] += 600
            }
        },
        40: () => placeNear('house', 4),
        60: () => placeNear('house', 4),
        80: () => placeNear('farm', 6),
        100: () => placeNear('lumber', 6),
        120: () => placeNear('quarry', 6),
        140: () => placeNear('house', 5),
        160: () => placeNear('well', 5),
        200: () => placeNear('barracks', 6),
        240: () => placeNear('range', 6),
        300: () => placeNear('market', 7),
        400: () => placeNear('house', 6),
        500: () => {
            // The fog of the first human, not rg.disc (the fog of the viewer).
            const disc = pv('disc') || {}
            const rg = GV.regs.find(
                (r) => !disc[r.id] && r.adj.some((a) => disc[GV.regs[a].id])
            )
            log.cover.scout = rg ? T.sendScout(rg.id) : false
        },
        700: () => {
            for (const rv of GV.S.riv) {
                if (T.eco.openRoute(rv.id)) {
                    log.cover.route = rv.id
                    break
                }
            }
        },
        420: () => placeNear('house', 6),
        900: () => T.upgradeKeep(),
        // Research needs a scriptorium (tier 2). The test raises the keep
        // itself when the village is too small to do it the normal way.
        1000: () => {
            keep().lvl = Math.max(keep().lvl, 2)
            placeNear('scriptorium', 6)
        },
        1100: () => T.eco.startResearch('crop'),
        4000: () =>
            T.eco.startResearch('tools2') || T.eco.startResearch('crop'),
        1500: () => {
            for (const b of GV.S.b) {
                if (b.o === HID && (b.t === 'barracks' || b.t === 'range')) {
                    for (let i = 0; i < 4; i++) {
                        T.train(b, false)
                    }
                }
            }
        },
        2400: () => {
            const rv = GV.S.riv[0]
            T.plantBanner(
                Math.round((KX + rv.kx) / 2),
                Math.round((KY + rv.ky) / 2)
            )
            T.assignSquads()
        },
        3600: () => T.launch(GV.S.riv[0], HID),
        4800: () => T.warCry(),
        6000: () => T.launch(GV.S.riv[1] || GV.S.riv[0], HID),
    }
    /* A late-game realm that survives and fights: many buildings, a wall
       ring, a large army, banners, a siege of a rival keep and raids. */
    const free = (x, y, sz) => {
        for (let j = 0; j < sz; j++) {
            for (let i = 0; i < sz; i++) {
                const k = x + i + (y + j) * N
                if (x + i >= N - 1 || y + j >= N - 1 || T.bmap[k]) {
                    return false
                }
                if (T.terrain[k] === 3 || T.terrain[k] >= 4) {
                    return false
                }
                if (GV.regs[T.reg[k]].owner !== HID) {
                    return false
                }
            }
        }
        return true
    }
    const riv = (i) => GV.S.riv[i % GV.S.riv.length]
    const war = {
        1: () => T.applyBoon('warriors'),
        2: () => {
            const R = pv('res')
            for (const k of Object.keys(R)) {
                R[k] = 1e5
            }
            for (const rg of GV.regs) {
                const dx = rg.sx - KX,
                    dy = rg.sy - KY
                if (dx * dx + dy * dy < 45 * 45 && rg.owner === -1) {
                    pv('conq')[rg.id] = 1
                }
            }
            GV.ownDirty = true
            keep().lvl = 3
        },
        3: () => {
            const types =
                'house house shouse farm farm lumber quarry well market mill bakery brewery tavern chapel barracks range stables workshop smith tower watch scriptorium'.split(
                    ' '
                )
            let placed = 0
            for (let r = 3; r < 26 && placed < 140; r++) {
                for (let y = KY - r; y <= KY + r && placed < 140; y++) {
                    for (let x = KX - r; x <= KX + r && placed < 140; x++) {
                        if (
                            Math.max(Math.abs(x - KX), Math.abs(y - KY)) !==
                                r ||
                            x % 3 === 0 ||
                            y % 3 === 0
                        ) {
                            continue
                        }
                        const t = types[(x * 7 + y * 13) % types.length]
                        if (free(x, y, T.DEF[t].size || 1)) {
                            T.addB(t, x, y, true, HID)
                            placed++
                        }
                    }
                }
            }
            // A square wall ring with a tower every 6 tiles and a gap (gate
            // way) in the middle of each side.
            const W = 29
            for (let i = -W; i <= W; i++) {
                if (Math.abs(i) <= 1) {
                    continue
                }
                for (const [x, y] of [
                    [KX + i, KY - W],
                    [KX + i, KY + W],
                    [KX - W, KY + i],
                    [KX + W, KY + i],
                ]) {
                    if (free(x, y, 1)) {
                        T.addB(i % 6 === 0 ? 'tower' : 'wall', x, y, true, HID)
                    }
                }
            }
            for (let i = 0; i < 80; i++) {
                // An older build takes no owner.
                if (T.spawnVillager.length > 1) {
                    T.spawnVillager(HID, false)
                } else {
                    T.spawnVillager(false)
                }
            }
            const kinds =
                'sword sword pike archer archer knight shield xbow pram pcat eng'.split(
                    ' '
                )
            for (let i = 0; i < 90; i++) {
                T.addSoldier(
                    keep(),
                    KX - 10 + (i % 20) + 0.5,
                    KY + 4 + ((i / 20) | 0) + 0.5,
                    kinds[i % kinds.length]
                )
            }
            GV.ownDirty = GV.pathsDirty = true
        },
        300: () => {
            const rv = riv(0)
            T.plantBanner(
                Math.round((KX + rv.kx) / 2),
                Math.round((KY + rv.ky) / 2)
            )
            T.assignSquads()
        },
        600: () => T.launch(riv(0), HID),
        900: () => T.launch(riv(3), HID),
        1200: () => T.eco.startResearch('crop'),
        1500: () => T.launch(riv(1), HID),
        2100: () => T.launch(riv(4), HID),
        2400: () => {
            // A siege of a strong lord's keep.
            const rv = riv(5)
            T.plantBanner(rv.kx + 3, rv.ky + 3)
            T.assignSquads()
        },
        3000: () => T.warCry(),
        3300: () => T.fireArrows(),
        3600: () => T.launch(riv(2), HID),
        4200: () => T.launch(riv(3), HID),
        4500: () => {
            const rv = riv(1)
            T.plantBanner(
                Math.round((KX + rv.kx) / 2),
                Math.round((KY + rv.ky) / 2)
            )
            T.assignSquads()
        },
    }
    /* Two or more humans at war (phase 2 step 1c): the first builds the town,
       and the last sends a large host under a banner against the first keep. */
    const pvpPlan = {
        ...town,
        // The lords keep out of it, so all fighting at the first keep is
        // between humans.
        2: () => {
            for (const rv of GV.S.riv) {
                rv.truce = 1e9
                rv.atkIn = 1e9
            }
        },
        1190: () => {
            for (const b of GV.S.b) {
                if (b.t === 'camp') {
                    b.cd = 1e9
                }
            }
            // A small garrison at the first keep so the battle always inflicts
            // casualties on the attacking host while still falling to it.
            for (let i = 0; i < 3; i++) {
                T.addSoldier(keep(), KX + i, KY + 3.5, 'archer')
            }
        },
        3600: null,
        6000: null,
        1200: () => {
            const P = GV.S.pl[GV.S.pl.length - 1]
            if (P === GV.S.pl[0]) {
                throw new Error('the pvp scenario needs --humans 2 or more')
            }
            const kinds = 'sword sword sword archer archer shield sword pram'
            for (const k of kinds.split(' ')) {
                for (let i = 0; i < 2; i++) {
                    T.addSoldier(GV.keeps[P.id], P.kx + 0.5, P.ky + 3.5, k)
                }
            }
            P.banners.push({
                id: 1,
                x: KX + 1,
                y: KY + 4,
                n: null,
                st: 'charge',
                eng: 'tower',
            })
            GV.sqCd = 0
        },
    }
    const plan = { war, town, pvp: pvpPlan }[scenario]
    if (!plan) {
        throw new Error('unknown scenario: ' + scenario)
    }
    /* A village for each other human, built with the commands of that human
       (cmd.ts runCmd), as a peer runs them. Each result must belong to that
       human: a command that still acts for the first human shows here. */
    const others = GV.S.pl.slice(1)
    if (others.length) {
        const first = plan[1]
        plan[1] = () => {
            if (first) {
                first()
            }
            for (const P of others) {
                for (const k of Object.keys(P.res)) {
                    P.res[k] = 2000
                }
                const types =
                    'farm lumber quarry house house house well barracks tower farm house'.split(
                        ' '
                    )
                let n = 0
                for (let r = 4; r < 11 && n < types.length; r++) {
                    for (let dy = -r; dy <= r && n < types.length; dy++) {
                        for (let dx = -r; dx <= r && n < types.length; dx++) {
                            if (
                                Math.max(Math.abs(dx), Math.abs(dy)) !== r ||
                                (dx + dy) % 3
                            ) {
                                continue
                            }
                            const t = types[n],
                                x = P.kx + dx,
                                y = P.ky + dy
                            if (
                                T.runCmd(P.id, {
                                    k: 'place',
                                    a: { t, x, y, loud: false },
                                })
                            ) {
                                const b = T.bmap[x + y * N]
                                if (!b || b.o !== P.id) {
                                    log.cover.leak = (log.cover.leak || 0) + 1
                                }
                                n++
                            }
                        }
                    }
                }
                for (let i = 0; i < 8; i++) {
                    T.spawnVillager(P.id, false)
                }
                // More commands of this human, each checked for its owner.
                const rb = P.res.gold
                T.runCmd(P.id, { k: 'boon', a: { id: 'iron' } })
                T.runCmd(P.id, { k: 'rs', a: { id: 'crop' } })
                T.runCmd(P.id, { k: 'stance', a: { st: 'hold' } })
                const bk = GV.S.b.find(
                    (b) => b.o === P.id && b.t === 'barracks'
                )
                const s0 = GV.S.sold.filter((s) => s.o === P.id).length
                if (bk) {
                    T.runCmd(P.id, { k: 'train', a: { x: bk.x, y: bk.y } })
                }
                const ok =
                    P.boon === 'iron' &&
                    P.rs &&
                    P.rs.id === 'crop' &&
                    P.stance === 'hold' &&
                    (!bk ||
                        GV.S.sold.filter((s) => s.o === P.id).length > s0) &&
                    P.res.gold < rb
                if (!ok) {
                    log.cover.leak = (log.cover.leak || 0) + 1
                }
                log.cover.cmds = (log.cover.cmds || 0) + 1
                for (let i = 0; i < 6; i++) {
                    T.addSoldier(
                        GV.keeps[P.id],
                        P.kx + 0.5 + (i % 3),
                        P.ky + 3.5,
                        i % 2 ? 'archer' : 'sword'
                    )
                }
            }
            GV.ownDirty = GV.pathsDirty = true
        }
    }
    GV.onTick = (tn) => {
        // A choice of each event card: the acts come from cardOf(), also
        // for a card that a snapshot brought.
        if (log.pick && tn % 40 === 0) {
            for (const P of GV.S.pl) {
                if (P.ev && !P.out) {
                    const i = (tn / 40) % P.ev.opts.length
                    T.runCmd(P.id, { k: 'event', a: { i } })
                    if (!P.ev) {
                        log.cover.picks = (log.cover.picks || 0) + 1
                        if (log.snapAt >= 0 && tn > log.snapAt) {
                            log.cover.picksAfterSnap =
                                (log.cover.picksAfterSnap || 0) + 1
                        }
                    }
                }
            }
        }
        if (tn % log.every === 0) {
            if (log.rngOk && !log.rngOk() && !log.rngBad) {
                log.rngBad = tn
            }
            const h = T.simHash()
            if (log.snapAt >= 0 && tn >= log.snapAt) {
                h.snap = log.digest(T.takeSnapshot())
            }
            log.hashes.push([tn, h])
            log.fps.push([tn, fp()])
            const n = GV.S.sold.length
            if (log.lastSold !== undefined && n < log.lastSold) {
                log.cover.soldLost =
                    (log.cover.soldLost || 0) + log.lastSold - n
            }
            log.lastSold = n
            // Combat between humans: buildings of the first hurt, soldiers of
            // the others lost.
            if (GV.S.pl.length > 1) {
                const o = GV.S.pl[0].id
                const K = GV.keeps[o]
                log.cover.pvpHurt = Math.max(
                    log.cover.pvpHurt || 0,
                    K ? Math.round(K.max - Math.max(0, K.hp)) : 0
                )
                log.lastOther = log.lastOther || {}
                for (const P of GV.S.pl) {
                    if (P.id === o) {
                        continue
                    }
                    const m = GV.S.sold.filter((s) => s.o === P.id).length
                    if (
                        log.lastOther[P.id] !== undefined &&
                        m < log.lastOther[P.id]
                    ) {
                        log.cover.pvpLost =
                            (log.cover.pvpLost || 0) + log.lastOther[P.id] - m
                    }
                    log.lastOther[P.id] = m
                }
            }
            log.cover.trade = Math.max(
                log.cover.trade || 0,
                (pv('trade') || []).length
            )
        }
        if (log.drawsFrom >= 0 && tn > log.drawsFrom && !GV.rndLog) {
            GV.rndLog = (n, v) => {
                const site = (new Error().stack || '')
                    .split('\n')
                    .slice(2, 5)
                    .map((s) =>
                        s
                            .trim()
                            .replace(/^at /, '')
                            .replace(/^Object\./, '')
                    )
                    .join(' < ')
                log.draws.push([GV.S.tn, n, site, v])
            }
        }
        if (log.drawsTo >= 0 && tn > log.drawsTo) {
            GV.rndLog = null
        }
        const c = plan[tn]
        if (c) {
            c()
        }
    }
}

async function run(kind, drawsFrom, drawsTo, snapIn = '') {
    const page = await browsers[kind].newPage({
        viewport:
            kind === 'A'
                ? { width: 800, height: 600 }
                : { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
    })
    if (kind === 'B') {
        await page.emulateMedia({ reducedMotion: 'reduce' })
    }
    // The test drives the frames itself.
    await page.addInitScript(() => {
        window.requestAnimationFrame = () => 0
    })
    page.on('pageerror', (e) => console.log(kind, 'page error:', e.message))
    await page.goto(url)
    await page.waitForFunction(
        () =>
            window.__thornwick?.S && document.querySelector('#loading').hidden,
        null,
        // Poll by timer: the test turned off requestAnimationFrame.
        { timeout: 60000, polling: 100 }
    )
    const res = await page.evaluate(
        async ({
            kind,
            SEED,
            TICKS,
            CHECK,
            SABOTAGE,
            SCENARIO,
            HID,
            HUMANS,
            SNAP,
            FRESH,
            PICK,
            snapIn,
            drawsFrom,
            drawsTo,
            script,
        }) => {
            const T = window.__thornwick,
                GV = T.GV
            for (const k of [
                'tourOpen',
                'helpOpen',
                'overOpen',
                'newOpen',
                'realmOpen',
                'boonOpen',
            ]) {
                GV[k] = false
            }
            // The war scenario plays on the hardest difficulty, so the army
            // takes losses.
            GV.nextDiff = SCENARIO === 'war' ? 4 : 2
            T.newGame(
                SEED,
                HUMANS > 1
                    ? [HID, ...[10, 11, 12].filter((id) => id !== HID)].slice(
                          0,
                          HUMANS
                      )
                    : HID
                      ? [HID]
                      : undefined
            )
            // Page B views the game as the last human.
            if (kind === 'B' && HUMANS > 1) {
                GV.me = GV.S.pl[GV.S.pl.length - 1].id
            }
            // Draws made while the realm is set up are the same on all peers.
            GV.rnOut = 0
            const log = {
                every: CHECK,
                hashes: [],
                fps: [],
                cover: {},
                draws: [],
                drawsFrom,
                drawsTo,
                snapAt: SNAP,
                pick: PICK,
                digest: (s) => {
                    let h = 0x811c9dc5 | 0
                    for (let i = 0; i < s.length; i++) {
                        h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
                    }
                    return h >>> 0
                },
            }
            // The generator state is a counter: seed + draws * step. A module
            // that wrote the same field (as eco.ts once did with rs) breaks it.
            log.rngOk = () =>
                ((SEED + Math.imul(GV.S.rngN, 0x6d2b79f5)) | 0) === GV.S.rngS
            if (!log.rngOk()) {
                throw new Error('something else wrote the random state')
            }
            new Function('return ' + script)()(T, log, SCENARIO, HID)
            if (kind === 'B' && SABOTAGE > 0) {
                const on = GV.onTick
                GV.onTick = (tn) => {
                    if (tn === SABOTAGE) {
                        GV.S.rngS ^= 1
                    }
                    on(tn)
                }
            }
            /* Save the game, play another realm, load the save. The load must
               give back the same snapshot. */
            const snapTest = async () => {
                const me = GV.me,
                    out = { tn: GV.S.tn },
                    t0 = performance.now()
                const s = T.takeSnapshot()
                out.takeMs = Math.round(performance.now() - t0)
                out.bytes = s.length
                const p = await T.packSnapshot(s)
                out.packed = p.length
                const on = GV.onTick,
                    rnOut = GV.rnOut
                GV.onTick = null
                T.newGame(SEED + 99, [me])
                for (let i = 0; i < 300; i++) {
                    T.tick(1 / 30)
                }
                const t1 = performance.now()
                T.loadSnapshot(await T.unpackSnapshot(p), me)
                out.loadMs = Math.round(performance.now() - t1)
                GV.onTick = on
                GV.rnOut = rnOut
                out.same = T.takeSnapshot() === s
                return out
            }
            // A new page that goes on from the save of page A.
            if (snapIn) {
                // The way of a rejoin: unpack (gzip in this engine), load.
                const t1 = performance.now(),
                    s = await T.unpackSnapshot(snapIn)
                T.loadSnapshot(s, GV.me)
                log.snap = {
                    tn: GV.S.tn,
                    bytes: s.length,
                    packed: snapIn.length,
                    takeMs: 0,
                    loadMs: Math.round(performance.now() - t1),
                    same: T.takeSnapshot() === s,
                }
                GV.rnOut = 0
            }
            if (kind === 'A') {
                while (GV.S.tn < TICKS && !GV.S.over) {
                    T.tick(1 / 30)
                    if (FRESH && !log.snapOut && GV.S.tn >= SNAP) {
                        log.snapOut = T.takeSnapshot()
                    }
                }
                if (log.snapOut) {
                    log.snapOut = await T.packSnapshot(log.snapOut)
                }
            } else {
                // Uneven frames, three speeds, a moving camera and a render.
                let r = 7,
                    f = 0
                const rand = () => {
                    r = (r * 1103515245 + 12345) & 0x7fffffff
                    return r / 0x7fffffff
                }
                T.setK(1.5)
                while (GV.S.tn < TICKS && !GV.S.over) {
                    GV.speed = [1, 1, 2, 3][(f >> 6) & 3]
                    T.cam.x += (rand() - 0.5) * 40
                    T.cam.y += (rand() - 0.5) * 40
                    if (f % 200 === 0) {
                        T.setK([1, 1.5, 2, 0.75][(f / 200) & 3])
                    }
                    T.step(0.004 + rand() * 0.09)
                    if (f % 7 === 0) {
                        T.render()
                    }
                    if (f % 8 === 0) {
                        T.hud()
                    }
                    // Let timers, workers and observers run between frames.
                    if (f % 5 === 0) {
                        await new Promise((r) => setTimeout(r, 0))
                    }
                    f++
                    if (SNAP >= 0 && !log.snap && GV.S.tn >= SNAP) {
                        log.snap = await snapTest()
                    }
                }
            }
            return {
                tn: GV.S.tn,
                rn: GV.S.rngN,
                rnOut: GV.rnOut,
                rngBad: log.rngBad || 0,
                tech: Object.keys(log.pv('tech') || {}).length,
                study: log.pv('rs') ? log.pv('rs').id : '',
                over: GV.S.over,
                pop: GV.S.vill.length,
                soldiers: GV.S.sold.length,
                enemies: GV.S.en.length,
                buildings: GV.S.b.filter((b) => b.o === HID).length,
                others: GV.S.pl.slice(1).map((P) => ({
                    id: P.id,
                    buildings: GV.S.b.filter((b) => b.o === P.id).length,
                    villagers: GV.S.vill.filter((u) => u.o === P.id).length,
                    working: GV.S.vill.filter((u) => u.o === P.id && u.job)
                        .length,
                    soldiers: GV.S.sold.filter((s) => s.o === P.id).length,
                    keep:
                        GV.keeps[P.id] &&
                        !GV.keeps[P.id].dead &&
                        GV.keeps[P.id].hp > 0,
                })),
                hashes: log.hashes,
                fps: log.fps,
                cover: { ...log.cover, boon: log.pv('boon') || '' },
                draws: log.draws,
                snap: log.snap,
                snapOut: log.snapOut,
            }
        },
        {
            kind,
            SEED,
            TICKS,
            CHECK,
            SABOTAGE,
            SCENARIO,
            HID,
            HUMANS,
            SNAP,
            FRESH,
            PICK,
            snapIn,
            drawsFrom,
            drawsTo,
            script: installScript.toString(),
        }
    )
    await page.close()
    return res
}

const t0 = Date.now()
let A, B
if (FRESH) {
    // Page B starts from the save of page A: compare from there on.
    A = await run('A', -1, -1)
    if (!A.snapOut) {
        throw new Error('page A took no snapshot')
    }
    B = await run('B', -1, -1, A.snapOut)
    A.hashes = A.hashes.filter(([tn]) => tn > B.snap.tn)
} else {
    ;[A, B] = await Promise.all([run('A', -1, -1), run('B', -1, -1)])
}
// The scenario must reach the code it is meant to test.
console.log('coverage:', JSON.stringify(A.cover))
let goldenBad = false
const coverBad =
    (SCENARIO === 'war' && !A.cover.soldLost) ||
    (SCENARIO === 'pvp' && (!A.cover.pvpHurt || !A.cover.pvpLost)) ||
    A.cover.leak ||
    (HUMANS > 1 && !A.cover.cmds) ||
    (SCENARIO === 'town' &&
        TICKS >= 1000 &&
        (!A.cover.boon || !A.cover.scout || !A.cover.trade))
if (coverBad) {
    console.log('the scenario did not reach the code it is meant to test')
    goldenBad = true
}
if (GOLDEN) {
    const fs = await import('node:fs')
    if (!fs.existsSync(GOLDEN)) {
        fs.writeFileSync(
            GOLDEN,
            JSON.stringify({ SCENARIO, SEED, TICKS, fps: A.fps })
        )
        console.log(
            `golden trace written: ${GOLDEN} (${A.fps.length} checkpoints)`
        )
    } else {
        const G = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'))
        if (G.SCENARIO !== SCENARIO || G.SEED !== SEED) {
            throw new Error('the golden trace is for another scenario or seed')
        }
        for (const [who, R] of [
            ['A', A],
            ['B', B],
        ]) {
            const n = Math.min(G.fps.length, R.fps.length)
            for (let i = 0; i < n; i++) {
                const [tn, g] = G.fps[i],
                    r = R.fps[i][1]
                const keys = [
                    ...new Set([...Object.keys(g), ...Object.keys(r)]),
                ]
                const diff = keys.filter((k) => g[k] !== r[k])
                if (diff.length) {
                    console.log(
                        `${who} differs from the golden trace at tick ${tn}: ` +
                            diff
                                .slice(0, 12)
                                .map((k) => `${k} ${g[k]} -> ${r[k]}`)
                                .join(', ')
                    )
                    goldenBad = true
                    break
                }
            }
            if (!goldenBad && R.fps.length < G.fps.length) {
                console.log(
                    `${who} has fewer checkpoints than the golden trace`
                )
                goldenBad = true
            }
        }
        if (!goldenBad) {
            console.log(
                `same behaviour as the golden trace at all ${G.fps.length} checkpoints`
            )
        }
    }
}
const info = (r) =>
    `tick ${r.tn}, ${r.rn} draws, ${r.buildings} buildings, ${r.pop} villagers, ${r.soldiers} soldiers, ${r.enemies} enemies, ${r.tech} studies done${r.study ? ', studying ' + r.study : ''}${r.over ? ', game over' : ''}`
console.log(`A (${ENGINES.A}):`, info(A))
console.log(`B (${ENGINES.B}):`, info(B))
for (const Q of A.others) {
    console.log(
        `human ${Q.id}: ${Q.buildings} buildings, ${Q.villagers} villagers (${Q.working} at work), ${Q.soldiers} soldiers, keep ${Q.keep ? 'stands' : 'fell'}`
    )
}

if (A.rnOut || B.rnOut) {
    console.log(
        `random draws outside a tick: A ${A.rnOut}, B ${B.rnOut} (each is a desync in lockstep)`
    )
}
if (A.rngBad || B.rngBad) {
    console.log(
        `something else wrote the random state: A at tick ${A.rngBad}, B at tick ${B.rngBad}`
    )
}
if (SNAP >= 0) {
    const sn = B.snap
    if (!sn || !sn.same) {
        console.log(
            sn
                ? `the loaded snapshot differs from the saved one (tick ${sn.tn})`
                : `page B took no snapshot (tick ${SNAP})`
        )
        goldenBad = true
    } else {
        console.log(
            `snapshot at tick ${sn.tn}: ${(sn.bytes / 1e6).toFixed(2)} MB` +
                (FRESH
                    ? `, packed ${(sn.packed / 1e3).toFixed(0)} KB, unpacked and loaded on a new page in ${sn.loadMs} ms`
                    : `, packed ${(sn.packed / 1e3).toFixed(0)} KB, take ${sn.takeMs} ms, load ${sn.loadMs} ms`)
        )
    }
}
if (PICK && SNAP >= 0) {
    const k = B.cover.picksAfterSnap || 0
    console.log(`event cards picked on page B after the save: ${k}`)
    if (NEED_PICKS && !k) {
        console.log('no event card was picked after the save')
        goldenBad = true
    }
}
let bad = -1
const n = Math.min(A.hashes.length, B.hashes.length)
for (let i = 0; i < n; i++) {
    if (
        A.hashes[i][1].all !== B.hashes[i][1].all ||
        A.hashes[i][1].snap !== B.hashes[i][1].snap
    ) {
        bad = i
        break
    }
}
// Page B runs whole frames, so it can stop a few ticks after page A.
if (
    bad < 0 &&
    A.hashes.length === n &&
    n > 0 &&
    !A.rnOut &&
    !B.rnOut &&
    !A.rngBad &&
    !B.rngBad
) {
    console.log(
        `same state at all ${n} checkpoints (every ${CHECK} ticks) in ${((Date.now() - t0) / 1000).toFixed(0)} s`
    )
    await closeAll()
    process.exit(goldenBad ? 1 : 0)
}
if (bad < 0) {
    console.log('page B has fewer checkpoints than page A')
    await closeAll()
    process.exit(1)
}
const [tn, ha] = A.hashes[bad],
    hb = B.hashes[bad][1]
console.log(`first different checkpoint: tick ${tn}`)
console.log(
    'parts that differ:',
    Object.keys(ha)
        .filter((k) => k !== 'all' && ha[k] !== hb[k])
        .join(', ')
)
// Again, with a log of each draw since the last good checkpoint.
const from = bad > 0 ? A.hashes[bad - 1][0] - 1 : 0
const [A2, B2] = await Promise.all([
    run('A', from, tn),
    run('B', from, tn, FRESH ? A.snapOut : ''),
])
const m = Math.max(A2.draws.length, B2.draws.length)
for (let i = 0; i < m; i++) {
    const a = A2.draws[i],
        b = B2.draws[i]
    // Call sites are written differently by each engine, so compare the tick,
    // the draw number and the value; print the sites to help.
    if (!a || !b || a[0] !== b[0] || a[1] !== b[1] || a[3] !== b[3]) {
        console.log('first different draw:')
        console.log(
            '  A:',
            a ? `tick ${a[0]} #${a[1]} = ${a[3]} ${a[2]}` : 'none'
        )
        console.log(
            '  B:',
            b ? `tick ${b[0]} #${b[1]} = ${b[3]} ${b[2]}` : 'none'
        )
        break
    }
    if (i === m - 1) {
        console.log(
            'the draws are the same: the state differs without a random draw'
        )
    }
}
await closeAll()
process.exit(1)
