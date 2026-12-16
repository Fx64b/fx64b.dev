/*
 * The network layer of a shared game (MULTIPLAYER.md, phase 2 step 6).
 *
 * The game runs in lockstep. The relay (games/thornwick/relay) sends a turn
 * every 100 ms: the commands that the players sent in that time, each with the
 * owner id of its sender. Turn n runs at tick n*k+1 on every peer (k ticks a
 * turn), so all peers run the same commands at the same tick and stay alike.
 *
 * A peer may run tick tn only when the turn of that tick has come. It runs at
 * the pace of the relay clock, and faster when it is behind (a slow frame, a
 * hidden tab, a rejoin): then it runs as many ticks as fit in a time budget.
 *
 * Every HASH_EVERY ticks each peer sends the hash of its state; the relay
 * tells all peers when two hashes differ.
 *
 * This file has no DOM: the lobby (lobby.ts) shows what it reports.
 */
import { type Cmd, runCmd } from './cmd'
import { STEP } from './config'
import { tick } from './sim'
import { simHash } from './simhash'
import { newGame } from './state'
import { GV } from './vars'

const env = (import.meta as any).env || {}
/** The relay. Set VITE_THORNWICK_RELAY to use another one. */
export const RELAY: string =
    env.VITE_THORNWICK_RELAY || 'wss://thornwick-relay.fly.dev/ws'
const HASH_EVERY = 150
/** Time for ticks in one frame (ms) when the peer is behind. */
const BUDGET = 12
/** Time for ticks in one timer call while the tab is hidden (ms). */
const HIDDEN_BUDGET = 250
const PING_MS = 20000
const SAVE_KEY = 'thornwick.net'

export type Player = {
    seat: number
    name: string
    on: boolean
    left: boolean
    host: boolean
}
export type RoomInfo = {
    code: string
    pub: boolean
    diff: number
    seat: number
    host: boolean
    token: string
    started: boolean
    players: Player[]
}
/** What the lobby hears. */
export type NetEvent =
    | { t: 'open' }
    | { t: 'closed'; again: boolean }
    | { t: 'rooms'; rooms: any[] }
    | { t: 'room'; room: RoomInfo }
    | { t: 'start'; rejoin: boolean; fresh: boolean }
    | { t: 'err'; msg: string }
    | { t: 'desync'; n: number }
    | { t: 'left'; seat: number; lost: boolean }
    | { t: 'back'; seat: number }
    | { t: 'pong'; ms: number }
    | { t: 'ended'; msg: string }

/** The shared game on this screen (GV.net while one runs). */
export type Game = {
    code: string
    seed: number
    seat: number
    names: string[]
    ids: number[]
    k: number
    /** Turns that came and have not run yet, by number. */
    turns: Map<number, { o: number; c: Cmd }[]>
    /** The newest turn that came. */
    last: number
    /** Real time owed to the simulation (s). */
    acc: number
    desync: number
    /** Why the shared game ended on this screen (the relay lost it). */
    ended?: string
    /** The last hash reports: [tick, hash]. */
    hashes: [number, number][]
    send(c: Cmd): void
}

let ws: WebSocket | null = null
let listeners: ((e: NetEvent) => void)[] = []
let pingT: any = 0
let hiddenT: any = 0
let retry = 0
let retryT: any = 0
let wantOpen = false
/** Messages sent while the connection was opening. */
let queue: string[] = []
/** The difficulty the player chose alone, kept while the room's is used. */
let ownDiff: number | null = null
/** A rejoin was sent and has no answer yet. */
let rejoining = false
/** The room this screen is in, from the last room message. */
export let room: RoomInfo | null = null

export function onNet(fn: (e: NetEvent) => void) {
    listeners.push(fn)
    return () => {
        listeners = listeners.filter((f) => f !== fn)
    }
}
function emit(e: NetEvent) {
    for (const fn of listeners.slice()) {
        try {
            fn(e)
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error(err)
        }
    }
}

/* ---------- the connection ---------- */

export function connected() {
    return !!ws && ws.readyState === WebSocket.OPEN
}
/** Opens the connection to the relay; then calls then(). */
export function connect(then?: () => void) {
    wantOpen = true
    if (ws && ws.readyState <= WebSocket.OPEN) {
        if (then) {
            if (ws.readyState === WebSocket.OPEN) {
                then()
            } else {
                ws.addEventListener('open', () => then(), { once: true })
            }
        }
        return
    }
    let s: WebSocket
    try {
        s = new WebSocket(RELAY)
    } catch {
        emit({ t: 'err', msg: 'Cannot reach the game server.' })
        return
    }
    ws = s
    queue = []
    s.addEventListener('open', () => {
        retry = 0
        for (const q of queue.splice(0)) {
            s.send(q)
        }
        emit({ t: 'open' })
        clearInterval(pingT)
        pingT = setInterval(ping, PING_MS)
        // A screen that lost its connection in a game takes its seat back.
        const g = GV.net as Game | null
        const saved = loadSeat()
        if (g && saved && saved.code === g.code) {
            rejoining = true
            send({ t: 'rejoin', code: saved.code, token: saved.token })
        }
        if (then) {
            then()
        }
    })
    s.addEventListener('message', (ev) => {
        let m: any
        try {
            m = JSON.parse(ev.data)
        } catch {
            return
        }
        onMsg(m)
    })
    s.addEventListener('close', () => {
        if (ws !== s) {
            return
        }
        ws = null
        clearInterval(pingT)
        // In a game, try again for a while: the seat waits.
        const again = wantOpen && !!GV.net && !GV.net.ended && retry < 30
        if (GV.net && !again) {
            GV.net.ended = 'lost'
        }
        emit({ t: 'closed', again })
        if (again) {
            retry++
            clearTimeout(retryT)
            retryT = setTimeout(() => connect(), Math.min(5000, 500 * retry))
        }
    })
}
export function send(m: any) {
    if (connected()) {
        ws!.send(JSON.stringify(m))
    } else if (ws && ws.readyState === WebSocket.CONNECTING) {
        // Sent when the connection opens: a click in the lobby may come first.
        queue.push(JSON.stringify(m))
    }
}
function ping() {
    send({ t: 'ping', n: Math.round(performance.now()) })
}
/** Leaves the room (and resigns, in a game) and closes the connection. */
export function disconnect() {
    wantOpen = false
    clearTimeout(retryT)
    if (connected()) {
        send({ t: 'leave' })
    }
    const s = ws
    ws = null
    clearInterval(pingT)
    if (s) {
        // Let the leave message go out first.
        setTimeout(() => s.close(), 50)
    }
    room = null
    saveSeat(null)
    endGame()
}

/* ---------- the seat, kept for a reload ---------- */

export function saveSeat(v: { code: string; token: string } | null) {
    try {
        if (v) {
            sessionStorage.setItem(SAVE_KEY, JSON.stringify(v))
        } else {
            sessionStorage.removeItem(SAVE_KEY)
        }
    } catch {
        // storage can be blocked; a reload then loses the seat
    }
}
export function loadSeat(): { code: string; token: string } | null {
    try {
        const v = JSON.parse(sessionStorage.getItem(SAVE_KEY) || 'null')
        return v && typeof v.code === 'string' && typeof v.token === 'string'
            ? v
            : null
    } catch {
        return null
    }
}

/* ---------- messages from the relay ---------- */

function onMsg(m: any) {
    switch (m.t) {
        case 'rooms':
            emit({ t: 'rooms', rooms: Array.isArray(m.rooms) ? m.rooms : [] })
            break
        case 'room':
            room = m as RoomInfo
            saveSeat({ code: m.code, token: m.token })
            emit({ t: 'room', room })
            break
        case 'start':
            startMsg(m)
            break
        case 'turn':
            onTurn(m.n, m.c)
            break
        case 'err':
            if (rejoining && GV.net) {
                // The seat cannot come back (the game ended, or the relay
                // started again): the shared game is over on this screen.
                rejoining = false
                wantOpen = false
                saveSeat(null)
                GV.net.ended = String(m.msg || 'gone')
                emit({ t: 'ended', msg: String(m.msg || '') })
                break
            }
            emit({ t: 'err', msg: String(m.msg || 'Error') })
            break
        case 'desync':
            if (GV.net) {
                GV.net.desync = m.n
            }
            emit({ t: 'desync', n: m.n })
            break
        case 'left':
            emit({ t: 'left', seat: m.seat, lost: !!m.lost })
            break
        case 'back':
            emit({ t: 'back', seat: m.seat })
            break
        case 'pong':
            emit({ t: 'pong', ms: Math.round(performance.now() - m.n) })
            break
    }
}

/** Builds the shared game from the start message: the same world on every
    peer. A rejoin also brings the turns with commands so far. */
function startMsg(m: any) {
    rejoining = false
    const g = GV.net as Game | null
    const log: { n: number; c: any[] }[] = Array.isArray(m.log) ? m.log : []
    if (g && g.seed === m.seed && g.code === m.code) {
        // The same game, after a lost connection: only the missing turns.
        for (const tu of log) {
            if (tu.n > g.last) {
                g.turns.set(tu.n, tu.c)
            }
        }
        g.last = Math.max(g.last, (m.turn ?? 0) - 1)
        emit({ t: 'start', rejoin: true, fresh: false })
        return
    }
    const k = Math.max(1, m.k | 0)
    const game: Game = {
        code: String(m.code || ''),
        seed: m.seed,
        seat: m.seat,
        names: Array.isArray(m.names) ? m.names.map(String) : [],
        ids: m.ids,
        k,
        turns: new Map(),
        last: -1,
        acc: 0,
        desync: -1,
        hashes: [],
        send(c: Cmd) {
            send({ t: 'cmd', c })
        },
    }
    for (const tu of log) {
        if (tu.c && tu.c.length) {
            game.turns.set(tu.n, tu.c)
        }
    }
    if (m.turn !== undefined) {
        game.last = (m.turn | 0) - 1
    }
    // The difficulty is read while the world is built; the choice of the room
    // is not remembered as the player's own choice.
    if (ownDiff === null) {
        ownDiff = GV.nextDiff
    }
    GV.nextDiff = Math.max(0, Math.min(4, m.diff | 0))
    GV.net = null
    newGame(m.seed, m.ids, m.me)
    GV.speed = 1
    GV.net = game
    GV.onTick = onTick
    emit({ t: 'start', rejoin: !!log.length || game.last >= 0, fresh: true })
}

function onTurn(n: number, c: any[]) {
    const g = GV.net as Game | null
    if (!g || typeof n !== 'number') {
        return
    }
    if (Array.isArray(c) && c.length) {
        g.turns.set(n, c)
    }
    g.last = Math.max(g.last, n)
}

/** The game is over for this screen: back to a game alone. */
export function endGame() {
    if (GV.net) {
        GV.net = null
        GV.onTick = null
    }
    if (ownDiff !== null) {
        GV.nextDiff = ownDiff
        ownDiff = null
    }
}

/* ---------- the ticks ---------- */

/** Runs at the start of each tick (sim.ts): the hash report, then the
    commands of the turn that starts at this tick. */
function onTick(tn: number) {
    const g = GV.net as Game | null
    if (!g) {
        return
    }
    // Only a peer near the newest turn reports: a peer that catches up would
    // send many reports at once.
    if (tn % HASH_EVERY === 0 && (g.last + 1) * g.k - tn < HASH_EVERY) {
        const h = simHash().all
        send({ t: 'hash', n: tn, h })
        // The last reports, for a look in the console or a test.
        g.hashes.push([tn, h])
        if (g.hashes.length > 40) {
            g.hashes.shift()
        }
    }
    if ((tn - 1) % g.k !== 0) {
        return
    }
    const n = (tn - 1) / g.k,
        cs = g.turns.get(n)
    if (!cs) {
        return
    }
    g.turns.delete(n)
    for (const x of cs) {
        // The relay checks only that a command is JSON: check the shape, and
        // keep a bad command from stopping the game.
        if (
            !x ||
            typeof x.o !== 'number' ||
            !x.c ||
            typeof x.c !== 'object' ||
            typeof x.c.k !== 'string'
        ) {
            continue
        }
        try {
            runCmd(x.o, x.c)
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error('command failed', x, err)
        }
    }
}

/** The ticks this screen may run now: up to the end of the newest turn. */
export function behind() {
    const g = GV.net as Game | null
    return g && GV.S ? (g.last + 1) * g.k - GV.S.tn : 0
}

/** Runs the ticks of one frame in a shared game: at the pace of the relay,
    faster when behind, never past the newest turn. */
export function netStep(real: number, budget = BUDGET) {
    const g = GV.net as Game | null
    if (!g || !GV.S || GV.S.over || g.ended) {
        return
    }
    let gap = behind()
    if (gap <= 0) {
        // Wait for the next turn; do not save time for later.
        g.acc = 0
        return
    }
    // A little behind: a little faster. Far behind: as fast as the budget lets.
    g.acc += real * (gap > 4 * g.k ? 1.5 : 1)
    const far = gap > 30,
        t0 = performance.now()
    while (gap > 0 && (far || g.acc >= STEP) && !GV.S.over) {
        tick(STEP)
        g.acc = Math.max(0, g.acc - STEP)
        gap--
        if (performance.now() - t0 > budget) {
            break
        }
    }
    if (gap <= 0) {
        g.acc = Math.min(g.acc, STEP)
    }
}

// A hidden tab gets no animation frames: a timer keeps its game going, so it
// does not fall far behind.
if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        clearInterval(hiddenT)
        if (document.hidden) {
            hiddenT = setInterval(() => {
                if (GV.net && GV.S) {
                    netStep(1, HIDDEN_BUDGET)
                }
            }, 1000)
        }
    })
}

/** Closes the connection as a network fault would (for the tests). */
export function dropConnection() {
    ws?.close()
}
