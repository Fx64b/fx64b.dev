/*
 * The tour: a short introduction of about two minutes, shown when the game
 * opens. Each card shows one idea with the game's own pictures, and few words:
 * a good, the buildings that make it and what they need next to them; then how
 * to defend the keep, how war banners gather the army, and how to attack. The
 * last card chooses the difficulty and starts the realm.
 *
 * The cards go on by themselves. Skip jumps to the last card. Someone who has
 * seen the tour once starts on the last card. The full guide stays under
 * "How to play".
 */
import { BCOL } from './army'
import { $, DEF, DF, ICON } from './config'
import { GOOD } from './goods'
import { HI, compact } from './hudui'
import { me } from './player'
import { showBoons } from './realm'
import { drawBanner } from './render'
import { R, propSprite, sprite, unitSprite } from './sprites'
import { reduceMotion } from './state'
import { bindDiff, drawFit, iconFor, pickStartDiff, showHelp } from './ui'
import { GV } from './vars'

const SEEN_KEY = 'thornwick-tour-seen'
GV.tourOpen = false

/* ---------- pictures for the cards ---------- */

/** A canvas with a sprite drawn to fit it. */
function pic(draw: (g: CanvasRenderingContext2D) => void, w = 96, h = 88) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.setAttribute('aria-hidden', 'true')
    draw(c.getContext('2d'))
    return c
}
function waterTile(g: CanvasRenderingContext2D) {
    g.fillStyle = '#3f86b0'
    g.beginPath()
    g.moveTo(48, 30)
    g.lineTo(90, 54)
    g.lineTo(48, 78)
    g.lineTo(6, 54)
    g.closePath()
    g.fill()
    g.fillStyle = '#9fd0de'
    g.fillRect(30, 50, 14, 3)
    g.fillRect(52, 60, 14, 3)
    g.fillRect(44, 42, 8, 3)
}
const PROP = {
    tree: (g) => {
        // A small wood: three trees.
        const a = propSprite(1, 0, 1).parts[0].cv,
            b = propSprite(1, 2, 1).parts[0].cv
        const c1 = document.createElement('canvas')
        c1.width = a.width * 2
        c1.height = a.height
        const x = c1.getContext('2d')
        x.drawImage(a, 0, 0)
        x.drawImage(b, a.width * 0.55, 6)
        x.drawImage(a, a.width, 2)
        drawFit(g, c1)
    },
    rock: (g) => {
        const a = propSprite(2, 0, 1).parts[0].cv,
            b = propSprite(2, 2, 1).parts[0].cv
        const c1 = document.createElement('canvas')
        c1.width = a.width * 1.7
        c1.height = a.height
        const x = c1.getContext('2d')
        x.drawImage(a, 0, 0)
        x.drawImage(b, a.width * 0.7, 4)
        drawFit(g, c1)
    },
    water: waterTile,
}
const PROP_NAME = { tree: 'Trees', rock: 'Rocks', water: 'Water' }

/*
 * A row of tokens, read left to right:
 *   b:farm   a building (caption: its name)    p:tree  trees, rocks or water
 *   i:food   a good                            I:iron  a good with its name
 *   u:idle   a villager                        t:x1.5  a small tag
 *   +        "and"                             >       "makes"
 * "|text" after a token gives it its own caption.
 */
function token(s: string) {
    if (s === '+') {
        return '<span class="tr-op" aria-hidden="true">+</span>'
    }
    if (s === '>') {
        return '<span class="tr-ar" aria-hidden="true"><i></i><i></i><i></i></span>'
    }
    const [head, cap0] = s.split('|')
    const k = head[0],
        v = head.slice(2)
    if (k === 't') {
        return '<span class="tr-tag">' + v + '</span>'
    }
    if (k === 'i' || k === 'I') {
        const cap = cap0 || (k === 'I' ? GOOD[v]?.name || v : '')
        return (
            '<figure class="tr-g' +
            (cap ? '' : ' bare') +
            '"><span class="tr-ic">' +
            ICON[v] +
            '</span>' +
            (cap ? '<figcaption>' + cap + '</figcaption>' : '') +
            '</figure>'
        )
    }
    const cap =
        cap0 ||
        (k === 'b' ? DEF[v].name : k === 'p' ? PROP_NAME[v] : 'Villager')
    return (
        '<figure class="tr-b" data-' +
        k +
        '="' +
        v +
        '"><span class="tr-cv"></span><figcaption>' +
        cap +
        '</figcaption></figure>'
    )
}
/* Fill the empty picture slots that token() left. */
function fillPics(el: HTMLElement) {
    el.querySelectorAll<HTMLElement>('.tr-b').forEach((f) => {
        const slot = f.querySelector('.tr-cv')
        let c: HTMLCanvasElement
        if (f.dataset.b) {
            c = pic((g) => iconFor(f.dataset.b, g))
        } else if (f.dataset.p) {
            c = pic(PROP[f.dataset.p])
        } else {
            c = pic((g) => drawFit(g, unitSprite(f.dataset.u, 0, false)))
        }
        slot.appendChild(c)
    })
}

/* ---------- small animated scenes ---------- */

/* The scene is drawn at the game's own pixel size: one world unit is R pixels. */
const SW = 320,
    SH = 164,
    OX = 160,
    OY = 60
const P = (x: number, y: number) => [OX + (x - y) * 16, OY + (x + y) * 8]
const half = (v: number) => Math.round(v * R) / R
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/* 0 to 1 over [a, b]. */
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
/* Put an element over a tile of a scene, nudged by dx, dy screen pixels. */
function place(
    el: HTMLElement,
    scene: string,
    x: number,
    y: number,
    dx = 0,
    dy = 0
) {
    const [vx, vy, vw, vh] = viewOf(SCENES[scene]),
        [sx, sy] = P(x, y)
    el.style.left = 'calc(' + ((sx - vx) / vw) * 100 + '% + ' + dx + 'px)'
    el.style.top = 'calc(' + ((sy - vy) / vh) * 100 + '% + ' + dy + 'px)'
}
/*
 * The part of a scene to show, as left, top, width and height in world units.
 * A narrow screen shows a taller, closer piece round the same middle, so the
 * people are not too small to see.
 */
function viewOf(sc: Scene) {
    const [vx, vy, vw] = sc.view,
        narrow = compact(),
        w = narrow ? vw * 0.8 : vw,
        h = w / (narrow ? 1.45 : SW / SH),
        cx = vx + vw / 2,
        cy = vy + (vw * SH) / SW / 2
    return [cx - w / 2, cy - h / 2, w, h]
}
const GRASS = ['#4a7f35', '#548a3a', '#5e9540', '#699f47'],
    GM = 60
function hash(x: number, y: number) {
    let h = (x * 374761393 + y * 668265263) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
let groundCv: HTMLCanvasElement = null
function ground() {
    if (groundCv) {
        return groundCv
    }
    groundCv = document.createElement('canvas')
    groundCv.width = (SW + 2 * GM) * R
    groundCv.height = (SH + 2 * GM) * R
    const g = groundCv.getContext('2d')
    g.setTransform(R, 0, 0, R, GM * R, GM * R)
    g.fillStyle = GRASS[1]
    g.fillRect(-GM, -GM, SW + 2 * GM, SH + 2 * GM)
    for (let y = -18; y <= 18; y++) {
        for (let x = -18; x <= 18; x++) {
            const [sx, sy] = P(x, y)
            if (
                sx < -GM - 20 ||
                sx > SW + GM + 20 ||
                sy < -GM - 12 ||
                sy > SH + GM + 12
            ) {
                continue
            }
            const h = hash(x, y)
            g.fillStyle = GRASS[(h * 4) | 0]
            g.beginPath()
            g.moveTo(sx, sy)
            g.lineTo(sx + 16, sy + 8)
            g.lineTo(sx, sy + 16)
            g.lineTo(sx - 16, sy + 8)
            g.closePath()
            g.fill()
            // A few blades of grass.
            g.fillStyle = 'rgba(30,60,20,.35)'
            for (let k = 0; k < 4; k++) {
                const u = hash(x * 7 + k, y * 3 - k),
                    w = hash(x - k, y * 5 + k)
                g.fillRect(
                    half(sx - 8 + u * 16),
                    half(sy + 4 + w * 8),
                    0.5,
                    1.5
                )
            }
        }
    }
    return groundCv
}
type Draw = { d: number; f: (c: CanvasRenderingContext2D) => void }
function bld(
    list: Draw[],
    t: string,
    x: number,
    y: number,
    o: any = {},
    a = 1
) {
    const sp = sprite(t, o),
        img = sp.full || sp.parts[0].cv,
        [sx, sy] = P(x, y)
    list.push({
        d: x + y + (sp.full ? 1 : 0),
        f: (c) => {
            c.globalAlpha = a
            c.drawImage(
                img,
                sx - sp.ox / R,
                sy - sp.oy / R,
                img.width / R,
                img.height / R
            )
            c.globalAlpha = 1
        },
    })
}
function prop(list: Draw[], k: number, v: number, x: number, y: number) {
    const sp = propSprite(k, v, 1),
        img = sp.parts[0].cv,
        [sx, sy] = P(x, y)
    list.push({
        d: x + y,
        f: (c) =>
            c.drawImage(
                img,
                sx - sp.ox / R,
                sy - sp.oy / R,
                img.width / R,
                img.height / R
            ),
    })
}
/* A person on the map. walk: the walk cycle runs. a: how solid (fades out when slain). */
function man(
    list: Draw[],
    role: string,
    x: number,
    y: number,
    o: { walk?: number; flip?: boolean; fac?: number; a?: number } = {}
) {
    const fr = o.walk ? ((o.walk * 7) | 0) % 2 : 0,
        img = unitSprite(role, fr, !!o.flip, o.fac || 0, 0),
        iw = img.width / R,
        ih = img.height / R,
        [sx, sy] = P(x, y),
        a = o.a === undefined ? 1 : o.a
    if (a <= 0) {
        return
    }
    list.push({
        d: x + y + 0.05,
        f: (c) => {
            c.globalAlpha = a * 0.25
            c.fillStyle = '#10200c'
            c.beginPath()
            c.ellipse(half(sx), half(sy + 0.5), 4, 1.6, 0, 0, Math.PI * 2)
            c.fill()
            c.globalAlpha = a
            c.drawImage(
                img,
                half(sx - iw / 2),
                half(sy - ih + 1 + (1 - a) * 3),
                iw,
                ih
            )
            c.globalAlpha = 1
        },
    })
}
function banner(list: Draw[], x: number, y: number, id: number, k: number) {
    if (k <= 0) {
        return
    }
    const [sx, sy] = P(x, y),
        drop = (1 - k) * (1 - k) * 40
    list.push({
        d: x + y + 0.1,
        f: (c) => drawBanner(c, half(sx), half(sy - drop), BCOL[id - 1], id),
    })
}
/* An arrow in flight from a to b, k from 0 to 1. */
function arrow(list: Draw[], a: number[], b: number[], k: number, lift = 0) {
    if (k <= 0 || k >= 1) {
        return
    }
    const [x0, y0] = a,
        [x1, y1] = b,
        x = lerp(x0, x1, k),
        y = lerp(y0, y1, k) - Math.sin(k * Math.PI) * (8 + lift),
        dx = x1 - x0,
        dy = y1 - y0 - Math.cos(k * Math.PI) * (8 + lift) * Math.PI,
        n = Math.hypot(dx, dy) || 1
    list.push({
        d: 99,
        f: (c) => {
            c.strokeStyle = '#2a1e14'
            c.lineWidth = 0.75
            c.beginPath()
            c.moveTo(x - (dx / n) * 4, y - (dy / n) * 4)
            c.lineTo(x, y)
            c.stroke()
        },
    })
}
/* A hit point bar over a spot on the screen. */
function hpBar(list: Draw[], sx: number, sy: number, f: number) {
    list.push({
        d: 100,
        f: (c) => {
            c.fillStyle = '#1b1b1b'
            c.fillRect(sx - 12, sy, 24, 3)
            c.fillStyle = f > 0.4 ? '#7fbf4a' : '#d4573a'
            c.fillRect(sx - 11.5, sy + 0.5, 23 * f, 2)
        },
    })
}
/* Back and forth between a and b, once every p seconds, with a rest at each end. */
function pingPong(t: number, p: number, a: number[], b: number[]) {
    const ph = (t % p) / p,
        k =
            ph < 0.1
                ? 0
                : ph < 0.5
                  ? (ph - 0.1) / 0.4
                  : ph < 0.6
                    ? 1
                    : 1 - (ph - 0.6) / 0.4
    const moving = (ph > 0.1 && ph < 0.5) || ph > 0.6
    return {
        x: lerp(a[0], b[0], k),
        y: lerp(a[1], b[1], k),
        walk: moving ? t : 0,
        // Facing: toward b on the way there, toward a on the way back.
        flip:
            (ph < 0.55
                ? b[0] - b[1] - (a[0] - a[1])
                : a[0] - a[1] - (b[0] - b[1])) < 0,
    }
}
type Scene = {
    /* The part of the scene to show: left, top and width, in world units. */
    view: number[]
    len: number
    still: number
    draw: (list: Draw[], t: number) => void
    over?: string
    ui?: (t: number, el: HTMLElement) => void
}
/* The palisade ring round the keep in the defence scene. */
const RING: number[][] = []
for (let y = -3; y <= 4; y++) {
    for (let x = -3; x <= 4; x++) {
        if (x === -3 || x === 4 || y === -3 || y === 4) {
            RING.push([x, y])
        }
    }
}
const inRing = (x: number, y: number) =>
    RING.some((r) => r[0] === x && r[1] === y)
const GATE = [4, 1]
function palisades(list: Draw[], gateOpen: boolean) {
    for (const [x, y] of RING) {
        const m =
            (inRing(x + 1, y) ? 1 : 0) |
            (inRing(x - 1, y) ? 2 : 0) |
            (inRing(x, y + 1) ? 4 : 0) |
            (inRing(x, y - 1) ? 8 : 0)
        if (x === GATE[0] && y === GATE[1]) {
            bld(list, 'gate', x, y, { sw: 1, op: gateOpen ? 1 : 0 })
        } else {
            bld(list, 'palisade', x, y, { m })
        }
    }
}
const animF = (t: number, n = 2, sp = 3) =>
    reduceMotion ? 0 : ((t * sp) | 0) % n

const SCENES: Record<string, Scene> = {
    /* The village at work. */
    village: {
        view: [40, 0, 272],
        len: 12,
        still: 3,
        draw(L, t) {
            bld(L, 'keep', 0, 0, { tier: 0, f: animF(t) })
            bld(L, 'house', -3, 0, { v: 0 })
            bld(L, 'house', -3, 2, { v: 1 })
            bld(L, 'house', -1, 3, { v: 2 })
            bld(L, 'well', -2, 4)
            bld(L, 'farm', 3, -3, { st: Math.min(2, ((t / 4) | 0) % 3) })
            bld(L, 'lumber', -2, -4)
            for (const [x, y, v] of [
                [-4, -6, 0],
                [-3, -7, 1],
                [-5, -5, 2],
                [-1, -7, 0],
                [-5, -3, 1],
                [-6, -6, 2],
            ]) {
                prop(L, 1, v, x, y)
            }
            bld(L, 'quarry', 4, 2)
            prop(L, 2, 0, 6, 2)
            prop(L, 2, 1, 6, 4)
            bld(L, 'market', 2, 4)
            const f = pingPong(t, 6, [2, 1], [4, -1.5])
            man(L, 'farmer', f.x, f.y, f)
            const w = pingPong(t + 1, 7, [-1, -2.5], [-3.5, -5.5])
            man(L, 'woodcutter', w.x, w.y, w)
            const m = pingPong(t + 3, 6, [4.2, 3], [5.5, 3.2])
            man(L, 'mason', m.x, m.y, m)
            const v = pingPong(t + 2, 8, [-1.5, 1.5], [-2, 3.2])
            man(L, 'idle', v.x, v.y, v)
            const g = pingPong(t + 4, 9, [2.2, 2.5], [3, 3.5])
            man(L, 'merchant', g.x, g.y, g)
        },
    },
    /* Raiders come; the towers, the keep and the wall stop them. */
    defend: {
        view: [36, 2, 256],
        len: 13,
        still: 7.6,
        over: '<div class="tr-pen"><span>Lord Grimsby</span><b>0:05</b><span>from the east</span></div>',
        ui(t, el) {
            const pen = el.querySelector('.tr-pen'),
                left = Math.max(0, Math.ceil(3.5 - t))
            pen.classList.toggle('soon', true)
            pen.querySelector('b').textContent =
                left > 0 ? '0:0' + left : 'Attack'
            pen.querySelectorAll('span')[1].textContent =
                left > 0
                    ? 'from the east'
                    : t < 10.5
                      ? 'raiders at the gate'
                      : 'beaten back'
        },
        draw(L, t) {
            bld(L, 'keep', 0, 0, { tier: 0, f: animF(t) })
            bld(L, 'house', -2, 1, { v: 1 })
            bld(L, 'house', -1, -2, { v: 0 })
            bld(L, 'well', -2, 3)
            palisades(L, t < 3.2 || t > 11.5)
            const towers = [
                [3, -2],
                [3, 3],
            ]
            for (const [x, y] of towers) {
                bld(L, 'watch', x, y)
            }
            const deaths = [5.4, 6.3, 7.2, 8.2, 9.3]
            const starts = [
                [11, -0.6],
                [12, 1.4],
                [12.6, 0.2],
                [13.4, 2.2],
                [14.4, 0.9],
            ]
            for (let i = 0; i < 5; i++) {
                const [x0, y1] = starts[i],
                    stopX = 5.3 + (i % 2) * 0.5,
                    d = Math.max(0, x0 - stopX - Math.max(0, t - 2.4) * 1.5),
                    x = stopX + d,
                    y0 = y1 - d * 0.8,
                    die = deaths[i],
                    a = 1 - span(t, die, die + 0.5)
                const role = i === 2 ? 'brute' : 'raider'
                man(L, role, x, y0, {
                    walk: d > 0 ? t : 0,
                    flip: true,
                    fac: 1,
                    a,
                })
                // Two arrows for each raider, from the nearest tower.
                const tw = y1 > 1 ? towers[1] : towers[0],
                    [tx, ty] = P(tw[0], tw[1]),
                    [ex, ey] = P(x, y0)
                for (const lag of [1, 0.45]) {
                    arrow(
                        L,
                        [tx, ty - 26],
                        [ex, ey - 8],
                        span(t, die - lag, die - lag + 0.4)
                    )
                }
            }
        },
    },
    /* A war banner goes down, and the soldiers gather at it and hold the line. */
    banner: {
        view: [26, -16, 262],
        len: 13,
        still: 8,
        over:
            '<button class="fab tr-fab" tabindex="-1" aria-hidden="true">' +
            HI.banner +
            '<span class="lb">Banner</span></button><span class="tr-tapdot"></span>',
        ui(t, el) {
            const tap = t > 0.4 && t < 1.2,
                dot = t > 1.2 && t < 1.8
            el.querySelector('.tr-fab').classList.toggle('tap', tap)
            el.querySelector('.tr-fab').classList.toggle(
                'on',
                t > 0.6 && t < 1.8
            )
            const td = el.querySelector<HTMLElement>('.tr-tapdot')
            td.classList.toggle('tap', dot)
            place(td, 'banner', 3.5, 0.5, 0, -6)
        },
        draw(L, t) {
            bld(L, 'keep', -3, 0, { tier: 0, f: animF(t) })
            bld(L, 'barracks', -4, 3, { f: animF(t) })
            bld(L, 'house', -5, -1, { v: 2 })
            bld(L, 'watch', -1, -3)
            const BX = 3.5,
                BY = 0.5
            banner(L, BX, BY, 1, span(t, 1.3, 1.7))
            const squad = [
                ['shield', 0.6, -1.4],
                ['shield', 0.6, -0.2],
                ['sword', 0.6, 1.0],
                ['sword', 0.6, 2.2],
                ['archer', -0.6, -0.8],
                ['archer', -0.6, 0.8],
            ]
            const k = span(t, 1.9, 4.8)
            squad.forEach(([role, dx, dy], i) => {
                const hx = -1 + (i % 2) * 0.8,
                    hy = 1.6 + ((i / 2) | 0) * 0.7,
                    x = lerp(hx, BX + (dx as number), k),
                    y = lerp(hy, BY + (dy as number) - 0.4, k),
                    fighting = t > 7.6 && t < 10.6 && role !== 'archer'
                man(L, role as string, x, y, {
                    walk: (k > 0 && k < 1) || fighting ? t : 0,
                })
            })
            const deaths = [8.2, 8.9, 9.6, 10.4]
            for (let i = 0; i < 4; i++) {
                const stopX = BX + 1.6,
                    d = Math.max(0, 7 + i * 0.6 - Math.max(0, t - 4.6) * 1.4),
                    x = stopX + d,
                    y = BY - 1.4 + i * 1.2 - d * 0.8,
                    die = deaths[i],
                    a = 1 - span(t, die, die + 0.5)
                man(L, i === 1 ? 'brute' : 'raider', x, y, {
                    walk: d > 0 || t < die ? t : 0,
                    flip: true,
                    fac: 1,
                    a,
                })
                const [ax, ay] = P(BX - 0.6, BY + (i < 2 ? -1.2 : 0.4)),
                    [ex, ey] = P(x, y)
                arrow(
                    L,
                    [ax, ay - 12],
                    [ex, ey - 8],
                    span(t, die - 1.6, die - 1.2),
                    -4
                )
                arrow(
                    L,
                    [ax, ay - 12],
                    [ex, ey - 8],
                    span(t, die - 0.8, die - 0.4),
                    -4
                )
            }
        },
    },
    /* A banner at a rival keep: the army marches, beats its guards and takes it. */
    siege: {
        view: [72, -14, 240],
        len: 14,
        still: 9,
        over: '<span class="tr-pop">Lay siege</span><span class="tr-won">Keep taken</span>',
        ui(t, el) {
            place(el.querySelector('.tr-pop'), 'siege', 3.5, -2.5, -30, -70)
            el.querySelector('.tr-pop').classList.toggle(
                'on',
                t > 0.3 && t < 1.5
            )
            el.querySelector('.tr-pop').classList.toggle(
                'tap',
                t > 0.9 && t < 1.5
            )
            el.querySelector('.tr-won').classList.toggle('on', t > 10.6)
        },
        draw(L, t) {
            const taken = t > 10.4
            const KXp = 3,
                KYp = -3
            const hit = t > 8.2 && t < 10.4
            bld(
                L,
                'keep',
                KXp,
                KYp,
                { tier: 2, f: animF(t), c: taken ? 0 : 1 },
                hit && animF(t, 2, 6) ? 0.75 : 1
            )
            if (t > 7.6 && t < 10.6) {
                const [sx, sy] = P(KXp + 1, KYp + 1)
                hpBar(L, sx, sy - 52, 1 - span(t, 8.2, 10.4))
            }
            bld(L, 'house', 6, -2, { v: 1, c: 1 })
            bld(L, 'house', 1, -6, { v: 2, c: 1 })
            for (const [x, y, v] of [
                [-4, -5, 0],
                [-5, -3, 1],
                [-3, -7, 2],
                [5, 1, 0],
                [6, 0, 1],
            ]) {
                prop(L, 1, v, x, y)
            }
            const BX = 1,
                BY = 1
            banner(L, BX, BY, 2, span(t, 1.5, 1.9))
            // The rival's guards.
            const guards = [
                [2.2, 0.6, 6.6],
                [3.4, 0.2, 7.3],
            ]
            for (const [gx, gy, die] of guards) {
                man(L, 'sword', gx, gy, {
                    fac: 1,
                    flip: true,
                    walk: t > 5.4 && t < die ? t : 0,
                    a: 1 - span(t, die, die + 0.5),
                })
            }
            // Your army: from the bottom left to the banner, then to the keep.
            const army = [
                ['sword', 0, 0],
                ['sword', 0.7, 0.4],
                ['pike', -0.5, 0.8],
                ['sword', 0.2, 1.2],
                ['archer', -1.2, 0.2],
                ['archer', -1, 1.3],
            ]
            const k1 = span(t, 2, 5.4),
                k2 = span(t, 7.4, 8.4)
            army.forEach(([role, dx, dy], i) => {
                const ox = dx as number,
                    oy = dy as number,
                    x0 = -6 + ox,
                    y0 = 6 + oy,
                    x1 = BX + ox,
                    y1 = BY + oy - 0.4,
                    // The swordsmen and pikemen go up to the keep; archers stay.
                    near = role !== 'archer',
                    x2 = near ? KXp + 1.6 + (i % 2) * 0.6 : x1,
                    y2 = near ? KYp + 2.4 + i * 0.35 : y1
                const x = k2 > 0 ? lerp(x1, x2, k2) : lerp(x0, x1, k1),
                    y = k2 > 0 ? lerp(y1, y2, k2) : lerp(y0, y1, k1)
                const moving = (k1 > 0 && k1 < 1) || (k2 > 0 && k2 < 1),
                    fighting = (t > 5.6 && t < 7.4) || (near && hit)
                man(L, role as string, x, y, {
                    walk: moving || fighting ? t : 0,
                })
                if (role === 'archer') {
                    const [ax, ay] = P(x, y),
                        [kx, ky] = P(KXp + 1, KYp + 1)
                    for (const s of [8.6, 9.4, 10.1]) {
                        arrow(
                            L,
                            [ax, ay - 10],
                            [kx + i * 2, ky - 18],
                            span(t, s + i * 0.1, s + i * 0.1 + 0.4),
                            6
                        )
                    }
                }
            })
            if (taken) {
                banner(L, KXp + 1.5, KYp + 2.6, 2, 1)
            }
        },
    },
}

/* ---------- the cards ---------- */

type Card = {
    title: string
    text: string
    dur: number
    hero?: string[]
    rows?: string[][]
    one?: boolean
    scene?: string
}
const CARDS: Card[] = [
    {
        title: 'Welcome to Thornwick',
        text: 'Grow a village round your keep, hold it against the rival lords, and take the realm.',
        dur: 9,
        scene: 'village',
    },
    {
        title: 'Food',
        text: 'Everyone eats, soldiers too. Farms give nothing in winter, so fill the stores in autumn.',
        dur: 13,
        hero: ['food', 'meat'],
        rows: [
            ['b:farm', '>', 'i:food'],
            ['b:farm', '+', 'b:mill|Windmill near', '>', 'i:food', 't:+50%'],
            ["b:fisher|Fisher's hut", '+', 'p:water', '>', 'i:food'],
            ['b:lodge', '+', 'p:tree|Forest', '>', 'i:meat'],
        ],
    },
    {
        title: 'Wood and stone',
        text: 'Build next to trees and rocks. They run out in time, so claim new land.',
        dur: 10,
        hero: ['wood', 'stone'],
        rows: [
            ['b:lumber', '+', 'p:tree', '>', 'i:wood'],
            ['b:quarry', '+', 'p:rock', '>', 'i:stone'],
        ],
    },
    {
        title: 'People',
        text: 'Settlers come when a home has room and food is in store. They take free jobs by themselves.',
        dur: 11,
        hero: ['people'],
        rows: [
            ['b:house', '+', 'i:food|20 food', '>', 'u:idle|Settler'],
            ['b:house', '+', 'b:well|Well near', '>', 't:+2 room'],
        ],
    },
    {
        title: 'Gold',
        text: 'Gold pays for soldiers, a stronger keep and new land.',
        dur: 11,
        hero: ['gold'],
        rows: [
            ['b:market', '+', 'i:wood|Spare goods', '>', 'i:gold'],
            ['b:tavern', '+', 'I:ale', '>', 'i:gold'],
            ['u:idle|10 people', '>', 'i:gold|Tax'],
        ],
    },
    {
        title: 'Crafts',
        text: 'Weapons arm your soldiers and tools speed up work. Bread, ale and cloth make people happy.',
        dur: 14,
        one: true,
        rows: [
            [
                'b:ironmine',
                '>',
                'I:iron',
                '>',
                'b:smith',
                '>',
                'I:weapons',
                'I:tools',
            ],
            ['b:mill', '>', 'I:flour', '>', 'b:bakery', '>', 'I:bread'],
            ['b:sheep', '>', 'I:wool', '>', 'b:weaver', '>', 'I:cloth'],
            [
                'i:food|Spare food',
                '>',
                'b:brewery',
                '>',
                'I:ale',
                '>',
                'b:tavern',
            ],
        ],
    },
    {
        title: 'Defend the keep',
        text: 'The pennant at the top counts down to the next attack. Before then, build towers and a wall with a gatehouse.',
        dur: 13,
        scene: 'defend',
    },
    {
        title: 'War banners',
        text: 'Tap Banner, then the map. Your soldiers gather at the banner and hold it. Up to four can fly.',
        dur: 13,
        scene: 'banner',
    },
    {
        title: 'Attack',
        text: 'Tap a rival keep and choose Lay siege. Take every rival keep to win the realm.',
        dur: 14,
        scene: 'siege',
    },
    {
        title: 'Your realm awaits',
        text: 'Choose how hard the lords fight. The full guide is under How to play.',
        dur: 0,
    },
]
const LAST = CARDS.length - 1

/* ---------- state ---------- */

const veil = $('#tour'),
    stage = $('#tourStage'),
    prog = $('#tourProg'),
    pauseBtn = $('#tourPause'),
    nextBtn = $('#tourNext'),
    backBtn = $('#tourBack')
let at = 0,
    cardT = 0,
    sceneT = 0,
    playing = true,
    last = 0,
    raf = 0,
    scv: HTMLCanvasElement = null,
    sceneEl: HTMLElement = null
const built: HTMLElement[] = []

/* Is the realm still at its first moment, so its difficulty can change? */
const fresh = () => !!GV.S && GV.S.t < 1

function buildCard(i: number) {
    if (built[i]) {
        return built[i]
    }
    const c = CARDS[i],
        el = document.createElement('div')
    el.className = 'tr-card'
    if (c.scene) {
        const sc = SCENES[c.scene]
        el.innerHTML = '<div class="tr-scene">' + (sc.over || '') + '</div>'
    } else if (c.rows) {
        el.innerHTML =
            (c.hero
                ? '<div class="tr-hero">' +
                  c.hero
                      .map(
                          (r) =>
                              '<span class="tr-big"><span class="tr-ic">' +
                              ICON[r] +
                              '</span><b>' +
                              (GOOD[r]?.name || 'People') +
                              '</b></span>'
                      )
                      .join('') +
                  '</div>'
                : '') +
            '<div class="tr-rows' +
            (c.one ? ' one' : '') +
            '">' +
            c.rows
                .map(
                    (r, k) =>
                        '<div class="tr-row" style="--d:' +
                        (0.5 + k * 0.7).toFixed(1) +
                        's">' +
                        r.map(token).join('') +
                        '</div>'
                )
                .join('') +
            '</div>'
        fillPics(el)
    } else {
        el.classList.add('tr-final')
        el.appendChild(
            pic((g) => drawFit(g, sprite('keep', { tier: 3 }).full), 152, 120)
        )
    }
    built[i] = el
    return el
}
function sceneCanvas() {
    if (!scv) {
        scv = document.createElement('canvas')
        scv.width = SW * R
        scv.height = SH * R
        scv.className = 'tr-cv'
        scv.setAttribute('aria-hidden', 'true')
    }
    return scv
}
function drawScene(name: string, t: number) {
    const sc = SCENES[name]
    const cv = sceneCanvas(),
        [vx, vy, vw, vh] = viewOf(sc),
        z = (SW / vw) * R,
        ch = Math.round((SW * R * vh) / vw)
    if (cv.height !== ch) {
        cv.height = ch
    }
    const c = cv.getContext('2d')
    c.setTransform(z, 0, 0, z, -vx * z, -vy * z)
    c.imageSmoothingEnabled = false
    c.drawImage(ground(), -GM, -GM, SW + 2 * GM, SH + 2 * GM)
    const list: Draw[] = []
    sc.draw(list, t)
    list.sort((a, b) => a.d - b.d)
    for (const d of list) {
        d.f(c)
    }
    if (sc.ui && sceneEl) {
        sc.ui(t, sceneEl)
    }
}

function show(i: number) {
    at = Math.max(0, Math.min(LAST, i))
    cardT = 0
    sceneT = 0
    const c = CARDS[at]
    const el = buildCard(at)
    stage.replaceChildren(el)
    stage.dataset.kind = c.scene ? 'scene' : c.rows ? 'rows' : 'final'
    sceneEl = null
    if (c.scene) {
        sceneEl = el.querySelector('.tr-scene')
        sceneEl.prepend(sceneCanvas())
        drawScene(c.scene, reduceMotion ? SCENES[c.scene].still : 0)
    }
    $('#tourTitle').textContent = c.title
    $('#tourText').textContent = c.text
    const end = at === LAST
    $('#tourStart').hidden = !end
    $('#tourAgain').hidden = !end
    $('#tourGuide').hidden = !end
    backBtn.hidden = at === 0 || end
    pauseBtn.hidden = end
    $('#tourSkip').hidden = end
    prog.hidden = end
    nextBtn.textContent = end
        ? fresh()
            ? 'Start building'
            : 'Back to the game'
        : 'Next'
    if (end) {
        markSeen()
        const f = fresh()
        $('#tourDiff').hidden = !f
        $('#tourDiffNow').hidden = f
        if (f) {
            $('#tourDiffIn').value = GV.S.diff
            $('#tourDiffIn')._show()
        } else {
            $('#tourDiffNow').textContent =
                'Difficulty: ' +
                DF().name +
                '. You can choose another when you found a new kingdom.'
        }
    }
    prog.querySelectorAll('button').forEach((b: HTMLElement, k: number) => {
        b.classList.toggle('done', k < at)
        b.classList.toggle('now', k === at)
        b.setAttribute('aria-current', k === at ? 'step' : 'false')
        ;(b.firstElementChild as HTMLElement).style.width =
            k < at ? '100%' : '0%'
    })
}
function markSeen() {
    try {
        localStorage.setItem(SEEN_KEY, '1')
    } catch {
        // storage can be blocked (private mode); the tour then shows each time
    }
}
function seen() {
    try {
        return localStorage.getItem(SEEN_KEY) === '1'
    } catch {
        return false
    }
}
function setPlaying(on: boolean) {
    playing = on
    pauseBtn.innerHTML = on ? HI.pause : HI.play
    pauseBtn.setAttribute('aria-label', on ? 'Pause the tour' : 'Play the tour')
    pauseBtn.setAttribute('aria-pressed', String(!on))
}
function loop(now: number) {
    if (!GV.tourOpen) {
        raf = 0
        return
    }
    const dt = Math.min(0.1, (now - last) / 1000 || 0)
    last = now
    const c = CARDS[at]
    if (c.scene && !reduceMotion) {
        const sc = SCENES[c.scene]
        sceneT = (sceneT + dt) % sc.len
        drawScene(c.scene, sceneT)
    }
    if (playing && at < LAST) {
        cardT += dt
        const bar = prog.children[at]?.firstElementChild as HTMLElement
        if (bar) {
            bar.style.width = Math.min(100, (cardT / c.dur) * 100) + '%'
        }
        if (cardT >= c.dur) {
            show(at + 1)
        }
    }
    raf = requestAnimationFrame(loop)
}

/** Open the tour. With no card given, someone who has seen it starts on the last card. */
export function openTour(card?: number) {
    if (card === undefined) {
        card = seen() && fresh() ? LAST : 0
    }
    GV.tourOpen = true
    veil.hidden = false
    // Without motion the cards wait for Next.
    setPlaying(!reduceMotion)
    show(card)
    nextBtn.focus()
    if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(loop)
    }
}
export function closeTour() {
    GV.tourOpen = false
    veil.hidden = true
    stage.replaceChildren()
}
function finish() {
    closeTour()
    // A new realm starts with the choice of a boon.
    if (GV.S && !me().boon) {
        showBoons()
    }
}

/* ---------- controls ---------- */

prog.innerHTML = CARDS.slice(0, LAST)
    .map(
        (c, k) =>
            '<button type="button" aria-label="' +
            (k + 1) +
            ': ' +
            c.title +
            '"><i></i></button>'
    )
    .join('')
prog.addEventListener('click', (e: Event) => {
    const b = (e.target as HTMLElement).closest('button')
    if (b) {
        show([...prog.children].indexOf(b))
    }
})
nextBtn.addEventListener('click', () => (at === LAST ? finish() : show(at + 1)))
backBtn.addEventListener('click', () => show(at - 1))
$('#tourSkip').addEventListener('click', () => {
    show(LAST)
    nextBtn.focus()
})
pauseBtn.addEventListener('click', () => setPlaying(!playing))
$('#tourAgain').addEventListener('click', () => {
    setPlaying(!reduceMotion)
    show(0)
    nextBtn.focus()
})
$('#tourGuide').addEventListener('click', () => {
    closeTour()
    showHelp(true)
})
$('#tourBtn').addEventListener('click', () => {
    showHelp(false)
    openTour(0)
})
bindDiff($('#tourDiffIn'), pickStartDiff)
veil.addEventListener('keydown', (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' && e.key !== 'Escape') {
        return
    }
    if (e.key === 'ArrowRight') {
        if (at < LAST) {
            show(at + 1)
        }
    } else if (e.key === 'ArrowLeft') {
        if (at > 0 && at < LAST) {
            show(at - 1)
        }
    } else if (e.key === 'Escape') {
        if (at < LAST) {
            show(LAST)
            nextBtn.focus()
        } else if (!fresh()) {
            closeTour()
        }
    } else {
        return
    }
    e.preventDefault()
})
