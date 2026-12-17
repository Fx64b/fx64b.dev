import { logMsg } from './alerts'
import { eachNear } from './combat'
import { $, DEF, KEEP_CAP, N } from './config'
import { hyp } from './detmath'
import { evO, ownKeep, resOf } from './player'
import { rnd } from './rng'
import {
    bmap,
    clampN,
    inMap,
    reduceMotion,
    seenAt,
    terrain,
    wx,
    wy,
} from './state'
import { GV } from './vars'

export const near = (b?, t?, rad?) =>
    GV.S.b.some(
        (o?) => o.t === t && o.o === b.o && hyp(o.cx - b.cx, o.cy - b.cy) <= rad
    )
/** The places for people in the village of human o. */
export const cap = (o: number) =>
    KEEP_CAP[ownKeep(o).lvl - 1] +
    3 *
        GV.regs.reduce(
            (n?, rg?) => n + (rg.owner === o && rg.poi === 'hamlet' ? 1 : 0),
            0
        ) +
    GV.S.b.reduce(
        (n?, b?) =>
            n +
            (b.o !== o
                ? 0
                : b.t === 'house'
                  ? 4 + (near(b, 'well', 3.2) ? 2 : 0)
                  : b.t === 'shouse'
                    ? 5 + (near(b, 'well', 3.2) ? 2 : 0)
                    : 0),
        0
    )
/** The villagers of human o. */
export const villOf = (o: number) => {
    let n = 0
    for (const u of GV.S.vill) {
        if (u.o === o) {
            n++
        }
    }
    return n
}
/** The last villager of human o leaves. */
export function dropVillager(o: number) {
    for (let i = GV.S.vill.length - 1; i >= 0; i--) {
        if (GV.S.vill[i].o === o) {
            GV.S.vill.splice(i, 1)
            return
        }
    }
}
/** The soldiers of human o. */
export const soldOf = (o: number) => {
    let n = 0
    for (const s of GV.S.sold) {
        if (s.o === o) {
            n++
        }
    }
    return n
}
/** The people of human o: villagers and soldiers. */
export const pop = (o: number) => villOf(o) + soldOf(o)
export const garr = (b?) =>
    GV.S.sold.reduce(
        (n?, s?) => n + (s.home === b && s.kind !== 'captain' ? 1 : 0),
        0
    )
/** True when the player `o` has the stores for this cost. */
export const afford = (o: number, cost: Record<string, number>) => {
    const R = resOf(o)
    return Object.entries<any>(cost).every(([r, n]) => R[r] >= n)
}
/** The player `o` pays this cost from the stores. */
export const pay = (o: number, cost: Record<string, number>) => {
    const R = resOf(o)
    for (const [r, n] of Object.entries<any>(cost)) {
        R[r] -= n
    }
}
export const isWater = (x?, y?) => inMap(x, y) && terrain[x + y * N] === 3
export const wet = (x?, y?) => {
    const i = x + y * N,
        b = bmap[i]
    return terrain[i] === 3 && !(b && b.t === 'bridge' && !b.up)
}
export const adjWater = (x?, y?) =>
    isWater(x + 1, y) ||
    isWater(x - 1, y) ||
    isWater(x, y + 1) ||
    isWater(x, y - 1)
export const flam = (b?) => DEF[b.t].flam && !(b.t === 'keep' && b.lvl > 1)
/** The player `o` gains `amt` of a good, made or brought at x, y. */
export function gain(o: number, res: string, amt: number, x?, y?) {
    resOf(o)[res] += amt
    if (seenAt(x, y)) {
        GV.S.floats.push({ x, y, t: 0, txt: '+' + amt, res })
    }
}
export function nearest(list?, x?, y?, maxD?) {
    let best = null,
        bd = maxD
    for (const o of list) {
        if (o.dead) {
            continue
        }
        const d = hyp(o.x - x, o.y - y)
        if (d < bd) {
            bd = d
            best = o
        }
    }
    return best
}
export function nearestSold(x?, y?, maxD?, incWall?) {
    let best = null,
        bd = maxD * maxD
    // The grid of fighting units (combat.ts) holds every soldier, once a tick.
    eachNear(x, y, maxD, (o?) => {
        if (o.side || (o.onWall && !incWall)) {
            return
        }
        const d = (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y)
        if (d < bd) {
            bd = d
            best = o
        }
    })
    return best
}
export function freeNear(cx?, cy?, rad?) {
    for (let i = 0; i < 14; i++) {
        const x = Math.round(cx + (rnd() * 2 - 1) * rad),
            y = Math.round(cy + (rnd() * 2 - 1) * rad)
        if (inMap(x, y) && !bmap[x + y * N] && !terrain[x + y * N]) {
            return [x, y]
        }
    }
    return [clampN(cx), clampN(cy + 2)]
}
export function puff(x?, y?, n?, col?) {
    if (!seenAt(x, y)) {
        return
    }
    for (let i = 0; i < n; i++) {
        GV.parts.push({
            x: wx(x, y) + (Math.random() - 0.5) * 22,
            y: wy(x, y) + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 14,
            vy: -6 - Math.random() * 10,
            t: 0,
            life: 0.5 + Math.random() * 0.5,
            c: col || '#d9cdb0',
            s: 1,
        })
    }
}
/*
 * Messages. They stack like a deck of cards, newest on top: the cards behind
 * show only as edges, and the stack opens into a list on hover, on focus, or
 * when the "+N" button is pressed. No message is longer than 3 lines (the CSS
 * cuts it there; the full text stays in the message log).
 *
 * - toast(msg, opts) shows a card and writes it to the log.
 * - note(msg) writes to the log only, for news that needs no action.
 * - A repeated message counts up instead of stacking.
 * - opts.key: a new message with the same key replaces the old card
 *   (e.g. one "not enough" card at a time, one weather card).
 * - opts.go (with opts.label) adds a button that runs it, e.g. to show where
 *   something is.
 * - opts.tone ('warn' | 'good') sets the colour; otherwise the words choose it.
 * - opts.log: a longer text for the log, when the card shows a short one.
 *
 * Cards stay long enough to read, pause while the pointer is on the stack,
 * and close on click.
 */
export const MSG_MAX = 3
export const MSG_WARN =
    /fire|burn|fallen|marches on thornwick|destroyed|consumed|lost|leave|left|run out|empty|ladders|fever|bandits|anger|sooner|turn on|spying|lose heart|wolves|wolf|revenge/i
export const MSG_GOOD =
    /gold|beaten back|joins|harvest|are yours|is yours|renown|breaks|agrees|flees|siege tower|bring down|waver|mastered|deed done|peace|won/i
const tone = (msg?, t?) =>
    t || (MSG_WARN.test(msg) ? 'warn' : MSG_GOOD.test(msg) ? 'good' : '')
export function note(msg?, t?) {
    // A command of another player runs here too, without its messages (cmd.ts).
    if (GV.mute) {
        return
    }
    logMsg(msg, tone(msg, t))
}
export function msgTimer(el?: any, ms?) {
    clearTimeout(el._t)
    el._left = ms
    el._at = Date.now()
    if (!GV.msgHold) {
        el._t = setTimeout(() => dismissMsg(el), ms)
    }
}
const liveMsgs = (box?) => [...box.children].filter((e?: any) => !e._gone)
export function dismissMsg(el?) {
    if (el._gone) {
        return
    }
    el._gone = true
    clearTimeout(el._t)
    el.classList.add('out')
    setTimeout(
        () => {
            el.remove()
            stackMsgs()
        },
        reduceMotion ? 0 : 260
    )
    stackMsgs()
}
/* Give each card its place in the deck: 0 is the front. */
export function stackMsgs() {
    const box = $('#toasts')
    const live = liveMsgs(box)
    live.forEach((el?: any, i?) => {
        el.style.setProperty('--i', String(i))
        el.classList.toggle('back', i > 0)
        const more = el.querySelector('.more')
        more.hidden = i > 0 || live.length < 2
        more.textContent = '+' + (live.length - 1)
        more.setAttribute(
            'aria-label',
            (box.classList.contains('open') ? 'Fold' : 'Show') +
                ' ' +
                (live.length - 1) +
                ' more message' +
                (live.length > 2 ? 's' : '')
        )
    })
    if (live.length < 2) {
        box.classList.remove('open')
    }
    box.style.setProperty(
        '--h0',
        live.length ? live[0].offsetHeight + 'px' : '0px'
    )
}
function holdMsgs(on?) {
    GV.msgHold = on
    for (const el of liveMsgs($('#toasts')) as any[]) {
        if (on) {
            clearTimeout(el._t)
            el._left -= Date.now() - el._at
        } else {
            msgTimer(el, Math.max(1500, el._left))
        }
    }
}
function msgBox() {
    const box = $('#toasts')
    if (!box._ready) {
        box._ready = true
        box.addEventListener('mouseenter', () => holdMsgs(true))
        box.addEventListener('mouseleave', () => holdMsgs(false))
    }
    return box
}
/** A message of an event or tale: only its own player sees it. */
export function tell(msg?, opts?) {
    if (evO() === GV.me) {
        toast(msg, opts)
    }
}
export function tellNote(msg?, t?) {
    if (evO() === GV.me) {
        note(msg, t)
    }
}
export function toast(msg?, opts?) {
    if (GV.mute) {
        return
    }
    opts = opts || {}
    const cls = tone(msg, opts.tone)
    logMsg(opts.log || msg, cls)
    const box = msgBox()
    const ms = Math.min(12000, 5000 + msg.length * 50)
    for (const el of liveMsgs(box) as any[]) {
        if (el._msg === msg) {
            el._n++
            el.querySelector('.n').textContent = '×' + el._n
            el.classList.toggle('again')
            box.prepend(el)
            msgTimer(el, el._ms)
            stackMsgs()
            return
        }
        if (opts.key && el._key === opts.key) {
            dismissMsg(el)
        }
    }
    const el: any = document.createElement('div')
    el.className = 'msg' + (cls ? ' ' + cls : '')
    el.style.setProperty('--d', ms + 'ms')
    el.innerHTML =
        '<p><span class="t"></span><span class="n"></span></p>' +
        '<button class="btn more" type="button" hidden></button>' +
        '<button class="btn x" type="button" aria-label="Close message">✕</button>'
    el.querySelector('.t').textContent = msg
    el.title = opts.log || msg
    if (opts.go) {
        const go = document.createElement('button')
        go.className = 'btn go'
        go.type = 'button'
        go.textContent = opts.label || 'Show me'
        go.addEventListener('click', (ev) => {
            ev.stopPropagation()
            opts.go()
            dismissMsg(el)
        })
        el.querySelector('p').after(go)
    }
    el.querySelector('.more').addEventListener('click', (ev?) => {
        ev.stopPropagation()
        box.classList.toggle('open')
        stackMsgs()
    })
    el._msg = msg
    el._key = opts.key
    el._n = 1
    el._ms = ms
    el.addEventListener('click', () => dismissMsg(el))
    box.prepend(el)
    msgTimer(el, ms)
    const live = liveMsgs(box)
    for (let i = MSG_MAX; i < live.length; i++) {
        dismissMsg(live[i])
    }
    stackMsgs()
    if ((import.meta as any).env?.DEV) {
        const p = el.querySelector('p')
        if (p.scrollHeight > p.clientHeight + 1) {
            // eslint-disable-next-line no-console
            console.warn('Message is longer than 3 lines:', msg)
        }
    }
}
export function compass(dx?, dy?) {
    const a = Math.atan2(dx + dy, dx - dy),
        k = ((Math.round(a / 0.7854) % 8) + 8) % 8
    return [
        'east',
        'south-east',
        'south',
        'south-west',
        'west',
        'north-west',
        'north',
        'north-east',
    ][k]
}
/** A short "you cannot do that" answer. Only one such card shows at a time. */
export const nope = (msg?) => toast(msg, { key: 'no' })
