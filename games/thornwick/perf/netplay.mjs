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
 * commands; then B stalls for 4 s, then B reloads and takes its seat back.
 * After each part the hashes that both pages sent for the same ticks must be
 * equal. At the end B leaves, and A must win.
 */
/* global console, process, window, document, setTimeout */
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
    await A.evaluate(() => window.__thornwick.openLobby())
    await A.fill('#lobbyName', 'Ann <b>')
    await A.click('#lobbyCreate')
    await A.waitForFunction(
        () => document.querySelector('#lobbyRoomCode').textContent.length === 6
    )
    const code = await A.textContent('#lobbyRoomCode')
    console.log('room', code)
    await B.goto(URL + '?room=' + code)
    await B.waitForSelector('#lobby:not([hidden])')
    await B.fill('#lobbyName', 'Bo')
    await B.click('#lobbyJoin')
    await A.waitForFunction(
        () => document.querySelectorAll('#lobbyPlayers li').length === 2
    )
    console.log(
        'players on A:',
        await A.$$eval('#lobbyPlayers li', (l) => l.map((x) => x.textContent))
    )
    await A.click('#lobbyStart')
    const live = (p) =>
        p.waitForFunction(
            () => window.__thornwick.GV.net && window.__thornwick.S.tn > 60,
            null,
            { timeout: 20000 }
        )
    await Promise.all([live(A), live(B)])
    const info = (p) =>
        p.evaluate(() => {
            const T = window.__thornwick,
                G = T.GV
            return {
                seed: T.S.seed,
                me: G.me,
                tn: T.S.tn,
                last: G.net.last,
                desync: G.net.desync,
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

    // B reloads the page: it takes its seat back and replays the game.
    await B.reload()
    await B.waitForFunction(
        () =>
            window.__thornwick &&
            window.__thornwick.GV.net &&
            window.__thornwick.GV.net.last - window.__thornwick.S.tn / 3 < 5,
        null,
        { timeout: 60000 }
    )
    await sleep(8000)
    await compare('after a reload', t)

    // B leaves: its realm falls, and A is the last keep standing.
    await B.evaluate(() => window.__thornwick.GV.netLeave())
    await A.waitForFunction(() => window.__thornwick.S.winner >= 0, null, {
        timeout: 10000,
    })
    a = await info(A)
    console.log('winner', a.winner, 'out', a.out)
    if (a.winner !== 0 || !a.out[1]) fail('resign did not end the game')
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
