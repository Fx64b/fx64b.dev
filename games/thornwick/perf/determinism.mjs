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
/* global console, process, window, document, setTimeout */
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
function installScript(T, log) {
    const GV = T.GV
    const N = 315,
        KX = 157,
        KY = 157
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
    const plan = {
        20: () => {
            const R = GV.S.res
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
        420: () => placeNear('house', 6),
        900: () => T.upgradeKeep(),
        // Research needs a scriptorium (tier 2). The test raises the keep
        // itself when the village is too small to do it the normal way.
        1000: () => {
            GV.keep.lvl = Math.max(GV.keep.lvl, 2)
            placeNear('scriptorium', 6)
        },
        1100: () => T.eco.startResearch('crop'),
        4000: () =>
            T.eco.startResearch('tools2') || T.eco.startResearch('crop'),
        1500: () => {
            for (const b of GV.S.b) {
                if (b.o === 0 && (b.t === 'barracks' || b.t === 'range')) {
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
        3600: () => T.launch(GV.S.riv[0], 0),
        4800: () => T.warCry(),
        6000: () => T.launch(GV.S.riv[1] || GV.S.riv[0], 0),
    }
    GV.onTick = (tn) => {
        if (tn % log.every === 0) {
            if (log.rngOk && !log.rngOk() && !log.rngBad) {
                log.rngBad = tn
            }
            log.hashes.push([tn, T.simHash()])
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

async function run(kind, drawsFrom, drawsTo) {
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
            GV.nextDiff = 2
            T.newGame(SEED)
            // Draws made while the realm is set up are the same on all peers.
            GV.rnOut = 0
            const log = {
                every: CHECK,
                hashes: [],
                draws: [],
                drawsFrom,
                drawsTo,
            }
            // The generator state is a counter: seed + draws * step. A module
            // that wrote the same field (as eco.ts once did with rs) breaks it.
            log.rngOk = () =>
                ((SEED + Math.imul(GV.S.rngN, 0x6d2b79f5)) | 0) === GV.S.rngS
            if (!log.rngOk()) {
                throw new Error('something else wrote the random state')
            }
            new Function('return ' + script)()(T, log)
            if (kind === 'B' && SABOTAGE > 0) {
                const on = GV.onTick
                GV.onTick = (tn) => {
                    if (tn === SABOTAGE) {
                        GV.S.rngS ^= 1
                    }
                    on(tn)
                }
            }
            if (kind === 'A') {
                while (GV.S.tn < TICKS && !GV.S.over) {
                    T.tick(1 / 30)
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
                }
            }
            return {
                tn: GV.S.tn,
                rn: GV.S.rngN,
                rnOut: GV.rnOut,
                rngBad: log.rngBad || 0,
                tech: Object.keys(GV.S.tech || {}).length,
                study: GV.S.rs ? GV.S.rs.id : '',
                over: GV.S.over,
                pop: GV.S.vill.length,
                soldiers: GV.S.sold.length,
                enemies: GV.S.en.length,
                buildings: GV.S.b.filter((b) => b.o === 0).length,
                hashes: log.hashes,
                draws: log.draws,
            }
        },
        {
            kind,
            SEED,
            TICKS,
            CHECK,
            SABOTAGE,
            drawsFrom,
            drawsTo,
            script: installScript.toString(),
        }
    )
    await page.close()
    return res
}

const t0 = Date.now()
const [A, B] = await Promise.all([run('A', -1, -1), run('B', -1, -1)])
const info = (r) =>
    `tick ${r.tn}, ${r.rn} draws, ${r.buildings} buildings, ${r.pop} villagers, ${r.soldiers} soldiers, ${r.enemies} enemies, ${r.tech} studies done${r.study ? ', studying ' + r.study : ''}${r.over ? ', game over' : ''}`
console.log(`A (${ENGINES.A}):`, info(A))
console.log(`B (${ENGINES.B}):`, info(B))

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
let bad = -1
const n = Math.min(A.hashes.length, B.hashes.length)
for (let i = 0; i < n; i++) {
    if (A.hashes[i][1].all !== B.hashes[i][1].all) {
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
    process.exit(0)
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
const [A2, B2] = await Promise.all([run('A', from, tn), run('B', from, tn)])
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
