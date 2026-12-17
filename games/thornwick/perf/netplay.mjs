/*
 * A shared game end to end: two browsers, the relay and one room
 * (MULTIPLAYER.md, phase 2 step 6).
 *
 * Start the relay and the game with that relay first:
 *
 *     (cd games/thornwick/relay && PORT=8090 go run .)
 *     VITE_THORNWICK_RELAY=ws://localhost:8090/ws pnpm dev:game
 *     node games/thornwick/perf/netplay.mjs
 *
 * Page A opens a room, page B joins with the invite link, A starts. Both send
 * commands; then B stalls for 4 s, then B reloads and takes its seat back
 * (with a snapshot of A's state), then B loses its connection. Then B's state
 * is broken on purpose: the relay finds the desync, and B loads A's state.
 * After each part the hashes that both pages sent for the same ticks must be
 * equal. At the end B leaves, and A must win.
 */
/* global console, process, window, document, setTimeout, Event */
import * as pw from 'playwright'

const args = process.argv.slice(2)
const opt = (k, d) => {
    const i = args.indexOf(k)
    return i >= 0 ? args[i + 1] : d
}
const URL = opt('--url', 'http://localhost:5174/games/thornwick/')
const SHOT = opt('--shot', '')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function fail(msg) {
    console.log('FAIL', msg)
    process.exitCode = 1
}
;(async () => {
    const browser = await pw.chromium.launch()
    const errs = []
    const mk = async (tag) => {
        const ctx = await browser.newContext({
            viewport: { width: 1280, height: 800 },
        })
        const p = await ctx.newPage()
        p.on('pageerror', (e) => errs.push(tag + ': ' + e.message))
        p.on('console', (m) => {
            if (m.type() === 'error') errs.push(tag + ' console: ' + m.text())
        })
        return p
    }
    const A = await mk('A'),
        B = await mk('B')
    await A.goto(URL)
    await A.waitForFunction(() => window.__thornwick && window.__thornwick.S)
    // The host plays alone first: a shared game must not keep anything of
    // the game before (cooldowns, caches, dirty flags outside GV.S).
    await A.evaluate(() => {
        const T = window.__thornwick,
            P = T.S.pl[0]
        T.issue('place', { t: 'farm', x: P.kx + 5, y: P.ky + 1 })
        T.issue('place', { t: 'lumber', x: P.kx - 5, y: P.ky + 2 })
        for (let i = 0; i < 3000; i++) {
            T.tick(1 / 30)
        }
    })
    // Page A opens a room; page B joins with the code (an invite link the
    // first time, the lobby field later); A starts.
    const openRoom = async (link, diff) => {
        if (await A.$eval('#lobby', (el) => el.hidden)) {
            await A.evaluate(() => window.__thornwick.openLobby())
        }
        await A.fill('#lobbyName', 'Ann <b>')
        await A.click('#lobbyCreate')
        await A.waitForFunction(
            () =>
                document.querySelector('#lobbyRoomCode').textContent.length ===
                6
        )
        const code = await A.textContent('#lobbyRoomCode')
        console.log('room', code)
        if (link) {
            await B.goto(URL + '?room=' + code)
            await B.waitForSelector('#lobby:not([hidden])')
        } else {
            await B.evaluate(() => window.__thornwick.openLobby())
            await B.fill('#lobbyCode', code.toLowerCase())
        }
        await B.fill('#lobbyName', 'Bo')
        await B.click('#lobbyJoin')
        await A.waitForFunction(
            () => document.querySelectorAll('#lobbyPlayers li').length === 2
        )
        console.log(
            'players on A:',
            await A.$$eval('#lobbyPlayers li', (l) =>
                l.map((x) => x.textContent)
            )
        )
        if (diff !== undefined) {
            await A.$eval(
                '#lobbyDiff',
                (el, d) => {
                    el.value = String(d)
                    el.dispatchEvent(new Event('input'))
                },
                diff
            )
            await B.waitForFunction(
                (d) => document.querySelector('#lobbyDiff').value === String(d),
                diff
            )
        }
        await A.click('#lobbyStart')
        const live = (p) =>
            p.waitForFunction(
                () => window.__thornwick.GV.net && window.__thornwick.S.tn > 60,
                null,
                { timeout: 20000 }
            )
        await Promise.all([live(A), live(B)])
    }
    await openRoom(true)
    const info = (p) =>
        p.evaluate(() => {
            const T = window.__thornwick,
                G = T.GV
            return {
                seed: T.S.seed,
                me: G.me,
                tn: T.S.tn,
                diff: T.S.diff,
                last: G.net.last,
                desync: G.net.desync,
                floor: G.net.floor,
                wait: !!G.net.wait,
                ended: G.net.ended || '',
                hashes: G.net.hashes,
                speed: G.speed,
                badge: document.querySelector('#netBadge').textContent,
                houses: T.S.b
                    .filter((b) => b.t === 'house')
                    .map((b) => b.o + ':' + b.x + ',' + b.y)
                    .sort()
                    .join(' '),
                boon: T.S.pl.map((P) => P.boon || ''),
                winner: T.S.winner,
                out: T.S.pl.map((P) => !!P.out),
            }
        })
    let a = await info(A),
        b = await info(B)
    console.log('start', a.seed === b.seed, 'me', a.me, b.me, 'tn', a.tn, b.tn)
    if (a.seed !== b.seed || a.me !== 0 || b.me !== 10) fail('bad start')

    // UI and commands from both seats.
    for (const p of [A, B]) {
        // The boon panel is open: pick the first boon.
        const boon = await p.$('#boonCards button')
        if (boon) await boon.click()
        // The speed buttons do nothing in a shared game.
        await p.evaluate(() => {
            const T = window.__thornwick,
                P = T.S.pl.find((Q) => Q.id === T.GV.me)
            for (const [dx, dy] of [
                [4, 0],
                [-4, 0],
                [0, 4],
                [0, -4],
                [4, 4],
                [-4, -4],
            ]) {
                T.issue('place', { t: 'house', x: P.kx + dx, y: P.ky + dy })
            }
            T.issue('stance', {})
        })
        await p.keyboard.press(' ')
    }
    const compare = async (label, since = 0) => {
        a = await info(A)
        b = await info(B)
        const hb = new Map(b.hashes)
        const common = a.hashes.filter(([n]) => n > since && hb.has(n))
        const bad = common.filter(([n, h]) => hb.get(n) !== h)
        console.log(
            label,
            'tn',
            a.tn,
            b.tn,
            'common hash ticks',
            common.map((x) => x[0]).join(','),
            'bad',
            bad.length,
            'desync',
            a.desync,
            b.desync,
            'badge',
            JSON.stringify(a.badge),
            JSON.stringify(b.badge)
        )
        if (!common.length) fail(label + ': no common hash ticks')
        if (bad.length || a.desync >= 0 || b.desync >= 0)
            fail(label + ': desync')
        return Math.max(a.tn, b.tn)
    }
    await sleep(12000)
    let t = await compare('after commands')
    console.log('speed', a.speed, b.speed, 'boon', a.boon, b.boon)
    console.log('houses A', a.houses)
    console.log('houses B', b.houses)
    if (a.speed !== 1 || b.speed !== 1) fail('speed changed')
    if (a.houses !== b.houses || !a.houses) fail('houses differ or none')

    // B stalls for 4 s (a slow frame), then catches up.
    await B.evaluate(() => {
        const t = Date.now()
        while (Date.now() - t < 4000);
    })
    await sleep(7000)
    t = await compare('after a stall', t)

    // B reloads the page: it takes its seat back and loads a snapshot of A.
    await B.reload()
    const t0 = Date.now()
    await B.waitForFunction(
        () =>
            window.__thornwick &&
            window.__thornwick.GV.net &&
            window.__thornwick.GV.net.last - window.__thornwick.S.tn / 3 < 5,
        null,
        { timeout: 60000 }
    )
    console.log('B in step after the reload in', Date.now() - t0, 'ms')
    await sleep(8000)
    t = await compare('after a reload', t)
    console.log('B loaded the state before turn', b.floor)
    if (!(b.floor > 0)) fail('the reload did not load a snapshot')

    // B loses the connection without a reload: it connects again, takes its
    // seat back and gets only the turns it missed.
    await B.evaluate(() => window.__thornwick.netDrop())
    await sleep(9000)
    await compare('after a lost connection', t)
    if (b.badge.includes('connecting')) fail('no reconnect')

    // B's state breaks (as a bug would): the relay sees the hashes differ,
    // A sends its state, and B loads it. B also loses its connection while
    // it waits: it must get the snapshot after it connects again.
    const floor0 = b.floor
    await B.evaluate(() => {
        window.__thornwick.S.rngS ^= 1
    })
    await B.waitForFunction(() => !!window.__thornwick.GV.net.wait, null, {
        timeout: 30000,
    })
    await B.evaluate(() => window.__thornwick.netDrop())
    await B.waitForFunction(
        (f) => window.__thornwick.GV.net.floor > f,
        floor0,
        { timeout: 30000 }
    )
    await sleep(8000)
    b = await info(B)
    console.log('B repaired: state before turn', b.floor)
    await compare('after a repair', b.floor * 3)

    // The largest order: a copied wall of 600 pieces fits in one command.
    const big = await A.evaluate(() => {
        const T = window.__thornwick,
            pieces = []
        for (let i = 0; i < 600; i++) {
            pieces.push([(i % 40) - 20, -12 - Math.floor(i / 40), 'stonewall'])
        }
        const a = { x: 100, y: 100, ...T.living.packPieces(pieces) }
        return JSON.stringify({ k: 'pieces', a }).length
    })
    console.log('600 wall pieces:', big, 'bytes')
    if (big > 8192) fail('a copied wall is too large for the relay')

    // B leaves: its realm falls, and A is the last keep standing.
    await B.evaluate(() => window.__thornwick.GV.netLeave())
    await A.waitForFunction(() => window.__thornwick.S.winner >= 0, null, {
        timeout: 10000,
    })
    a = await info(A)
    console.log('winner', a.winner, 'out', a.out)
    if (a.winner !== 0 || !a.out[1]) fail('resign did not end the game')

    // A second shared game on the same pages, both of which played before
    // (B alone after it left), at the hardest difficulty.
    // A goes the way of a player: the end panel, New kingdom, Play with others.
    await A.click('#overGo')
    await A.click('#newkMp')
    await B.evaluate(() => {
        for (let i = 0; i < 600; i++) {
            window.__thornwick.tick(1 / 30)
        }
    })
    await openRoom(false, 4)
    a = await info(A)
    b = await info(B)
    if (a.seed !== b.seed || a.diff !== 4 || b.diff !== 4)
        fail('bad second start')
    await sleep(12000)
    await compare('second game', 0)
    await B.evaluate(() => window.__thornwick.GV.netLeave())
    const own = await B.evaluate(() => window.__thornwick.GV.nextDiff)
    if (own !== 2) fail('the difficulty of the room stayed: ' + own)
    if (SHOT) {
        await A.screenshot({ path: SHOT })
    }
    console.log('errors', errs.length ? errs : 'none')
    if (errs.length) fail('page errors')
    await browser.close()
    if (!process.exitCode) console.log('netplay: ok')
})().catch((e) => {
    console.log('FAIL', e)
    process.exit(1)
})
