/*
 * The lobby of a shared game, and what a shared game shows on the screen
 * (MULTIPLAYER.md, phase 2 step 6). The network itself is in net.ts.
 *
 * Names come from other players: they go on the page as text only, never as
 * HTML.
 */
import { $, DIFFS } from './config'
import { toast } from './helpers'
import { centreCam, clampCam } from './input'
import {
    type NetEvent,
    behind,
    connect,
    disconnect,
    endGame,
    loadSeat,
    onNet,
    room,
    saveSeat,
    send,
} from './net'
import { me } from './player'
import { showBoons } from './realm'
import { closeTour } from './tour'
import { bindDiff, buildCards, hud, showHelp, showNew } from './ui'
import { GV } from './vars'

const NAME_KEY = 'thornwick.name'
GV.lobbyOpen = false
let ping = -1
let lost = false
let boonLater = false

function el<T extends HTMLElement = HTMLElement>(id: string) {
    return $('#' + id) as T
}
function status(msg: string) {
    el('lobbyStatus').textContent = msg
}
function myName() {
    const v = (el<HTMLInputElement>('lobbyName').value || '').trim()
    try {
        localStorage.setItem(NAME_KEY, v)
    } catch {
        // storage can be blocked; the name is then asked again next time
    }
    return v || 'Lord'
}
function li(text: string, cls?: string) {
    const x = document.createElement('li')
    const s = document.createElement('span')
    s.textContent = text
    if (cls) {
        s.className = cls
    }
    x.append(s)
    return x
}

/** Opens the lobby. With a code (an invite link), the code is filled in. */
export function openLobby(code?: string) {
    closeTour()
    showHelp(false)
    $('#over').hidden = true
    GV.overOpen = false
    GV.lobbyOpen = true
    el('lobby').hidden = false
    try {
        el<HTMLInputElement>('lobbyName').value =
            localStorage.getItem(NAME_KEY) || ''
    } catch {
        // no stored name
    }
    if (code) {
        el<HTMLInputElement>('lobbyCode').value = code.toUpperCase()
    }
    show()
    status('Connecting…')
    connect(() => {
        status('')
        send({ t: 'list' })
    })
    ;(code ? el('lobbyJoin') : el('lobbyName')).focus()
}
function closeLobby() {
    GV.lobbyOpen = false
    el('lobby').hidden = true
    if (!GV.net) {
        disconnect()
    }
}
/** Shows the home view or the room view. */
function show() {
    const r = room
    el('lobbyHome').hidden = !!r
    el('lobbyRoom').hidden = !r
    if (!r) {
        el('lobbyRoomCode').textContent = ''
        return
    }
    el('lobbyRoomCode').textContent = r.code
    const ul = el('lobbyPlayers')
    ul.replaceChildren(
        ...r.players.map((p) =>
            li(
                p.name +
                    (p.seat === r.seat ? ' (you)' : '') +
                    (p.host ? ' · host' : ''),
                p.on ? '' : 'off'
            )
        )
    )
    const d = el<HTMLInputElement>('lobbyDiff')
    d.value = String(r.diff)
    ;(d as any)._show()
    d.disabled = !r.host
    el<HTMLInputElement>('lobbyRoomPub').checked = r.pub
    el<HTMLInputElement>('lobbyRoomPub').disabled = !r.host
    el('lobbyStart').hidden = !r.host
    const n = r.players.length
    ;(el('lobbyStart') as HTMLButtonElement).disabled = n < 2
    el('lobbyWait').textContent = r.host
        ? n < 2
            ? 'Send the code or the invite link to a friend. The game can start with two players.'
            : 'Start when all are here. The rival lords take the free places.'
        : 'The host starts the game.'
}
function showRooms(rooms: any[]) {
    const ul = el('lobbyRooms')
    if (!rooms.length) {
        ul.replaceChildren(li('No open rooms now. Open one!', 'off'))
        return
    }
    ul.replaceChildren(
        ...rooms.map((r) => {
            const x = li(
                String(r.host) +
                    ' · ' +
                    r.n +
                    '/' +
                    r.max +
                    ' · ' +
                    (DIFFS[r.diff]?.name || '')
            )
            const b = document.createElement('button')
            b.className = 'btn'
            b.textContent = 'Join'
            b.addEventListener('click', () =>
                send({ t: 'join', code: String(r.code), name: myName() })
            )
            x.append(b)
            return x
        })
    )
}

/** The game started (or this screen came back to it). */
function begin(rejoin: boolean, fresh: boolean) {
    GV.lobbyOpen = false
    el('lobby').hidden = true
    showHelp(false)
    closeTour()
    showNew(false)
    $('#over').hidden = true
    GV.overOpen = false
    document.body.classList.add('net')
    if (fresh) {
        buildCards()
        centreCam()
        clampCam()
    }
    // After a rejoin the boon may be in the turns still to run: offer it
    // when the game here has caught up (badge()).
    if (rejoin) {
        boonLater = true
    } else {
        showBoons()
    }
    hud()
    toast(
        rejoin
            ? 'Back in the shared game.'
            : 'The game begins. Your realm is ' + me().name + '.',
        { tone: 'good' }
    )
}
function nameOf(seat: number) {
    return GV.net?.names?.[seat] || 'A player'
}

function onEvent(e: NetEvent) {
    switch (e.t) {
        case 'rooms':
            showRooms(e.rooms)
            break
        case 'room':
            if (!GV.net) {
                show()
                status('')
            }
            break
        case 'start':
            lost = false
            begin(e.rejoin, e.fresh)
            break
        case 'err':
            if (GV.lobbyOpen) {
                status(e.msg)
            } else if (GV.net) {
                toast(e.msg, { tone: 'warn' })
            }
            break
        case 'desync':
            toast(
                e.fix
                    ? 'The screens of the players no longer match (tick ' +
                          e.n +
                          '). The game puts them back in step.'
                    : 'This screen is out of step with the other players (tick ' +
                          e.n +
                          '). The game here no longer matches theirs: start a new shared game.',
                { tone: 'warn' }
            )
            break
        case 'synced':
            if (e.fresh) {
                // Back after a reload: the realm is the loaded one.
                buildCards()
                centreCam()
                clampCam()
                hud()
            } else {
                toast('The screens of the players match again.', {
                    tone: 'good',
                })
            }
            break
        case 'snapfail':
            if (e.repair) {
                toast(
                    'The game could not be put back in step: start a new shared game.',
                    { tone: 'warn' }
                )
            }
            break
        case 'left':
            if (GV.net) {
                toast(
                    nameOf(e.seat) +
                        (e.lost
                            ? ' lost the connection. Their realm waits for them.'
                            : ' left the game.'),
                    { tone: 'warn' }
                )
            }
            break
        case 'back':
            if (GV.net && e.seat !== GV.net.seat) {
                toast(nameOf(e.seat) + ' is back.')
            }
            break
        case 'closed':
            if (GV.net) {
                lost = true
                if (!e.again) {
                    toast(
                        'The connection to the game server is lost. The game cannot go on.',
                        { tone: 'warn' }
                    )
                }
            } else if (GV.lobbyOpen) {
                status('The connection to the game server is lost.')
            }
            break
        case 'open':
            lost = false
            break
        case 'pong':
            ping = e.ms
            break
        case 'ended':
            toast(
                (e.msg ? e.msg + ' ' : '') +
                    'The shared game has ended on this screen. Found a new kingdom to play on.',
                { tone: 'warn' }
            )
            break
    }
    badge()
}
onNet(onEvent)

/** The status pill in the top bar while a shared game runs. */
function badge() {
    const b = el('netBadge'),
        g = GV.net
    if (!g) {
        b.hidden = true
        return
    }
    const gap = behind()
    if (boonLater && gap < 10) {
        boonLater = false
        showBoons()
    }
    let txt = 'Room ' + g.code
    if (g.ended) {
        txt += ' · ended'
    } else if (g.wait || g.fixing) {
        txt += ' · loading the realm…'
    } else if (g.desync >= 0) {
        txt += ' · out of step'
    } else if (lost) {
        txt += ' · connecting…'
    } else if (gap > 60) {
        txt += ' · catching up'
    } else if (ping >= 0) {
        txt += ' · ' + ping + ' ms'
    }
    if (b.textContent !== txt) {
        b.textContent = txt
    }
    b.classList.toggle('bad', (g.desync >= 0 && !g.fixing) || lost || !!g.ended)
    b.title = g.names
        .map((n, k) => n + ': ' + (GV.S.pl[k]?.name || ''))
        .join(', ')
    b.hidden = false
}
setInterval(badge, 500)

/** Leaves the shared game (and gives up the realm) for a game alone. */
GV.netLeave = () => {
    disconnect()
    endGame()
    document.body.classList.remove('net')
    badge()
}

/* ---------- the buttons ---------- */

bindDiff(el('lobbyDiff'), (d: number) => send({ t: 'diff', diff: d }))
el('lobbyRoomPub').addEventListener('change', () =>
    send({ t: 'pub', pub: el<HTMLInputElement>('lobbyRoomPub').checked })
)
el('lobbyCreate').addEventListener('click', () => {
    status('Opening a room…')
    send({
        t: 'create',
        name: myName(),
        pub: el<HTMLInputElement>('lobbyPub').checked,
        diff: GV.nextDiff ?? 2,
    })
})
function join() {
    const code = el<HTMLInputElement>('lobbyCode').value.trim().toUpperCase()
    if (code.length !== 6) {
        status('A room code has six letters and digits.')
        return
    }
    status('Joining…')
    send({ t: 'join', code, name: myName() })
}
el('lobbyJoin').addEventListener('click', join)
el('lobbyCode').addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') {
        join()
    }
})
el('lobbyRefresh').addEventListener('click', () => send({ t: 'list' }))
el('lobbyStart').addEventListener('click', () => send({ t: 'start' }))
el('lobbyLeave').addEventListener('click', () => {
    if (GV.net) {
        GV.netLeave()
    } else {
        disconnect()
    }
    connect(() => send({ t: 'list' }))
    show()
})
el('lobbyCopy').addEventListener('click', () => {
    if (!room) {
        return
    }
    const url = new URL(location.href)
    url.search = '?room=' + room.code
    url.hash = ''
    navigator.clipboard?.writeText(url.toString()).then(
        () => status('The invite link is copied.'),
        () => status('Invite link: ' + url.toString())
    )
})
el('lobbyClose').addEventListener('click', closeLobby)
el('newkMp').addEventListener('click', () => {
    showNew(false)
    // A new shared game: leave the one before (its realm falls).
    if (GV.net) {
        GV.netLeave()
    }
    openLobby()
})
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && GV.lobbyOpen) {
        closeLobby()
    }
})

/** At boot: an invite link opens the lobby; a seat kept from before a reload
    goes back into its game. */
export function lobbyBoot() {
    const code = new URLSearchParams(location.search).get('room')
    const seat = loadSeat()
    if (seat) {
        const stop = onNet((e) => {
            if (e.t === 'err') {
                // The game is over, or the seat is gone.
                saveSeat(null)
                stop()
                disconnect()
                if (code) {
                    openLobby(code)
                }
            } else if (e.t === 'start') {
                stop()
            }
        })
        // This screen has no state of the game: it asks for a snapshot.
        connect(() =>
            send({
                t: 'rejoin',
                code: seat.code,
                token: seat.token,
                fresh: true,
            })
        )
    } else if (code && /^[A-Za-z0-9]{6}$/.test(code)) {
        openLobby(code)
    }
}
