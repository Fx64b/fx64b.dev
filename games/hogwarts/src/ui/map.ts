/* The parchment map of the castle and grounds. It shows the places and the
   people you know, with little moving footprints, like a certain famous map. */
import { placements } from '../core/routine'
import { G } from '../core/state'
import { COMMON_AT, PLACES, type Place } from '../data/places'
import { personById } from '../data/people'
import { hsh } from '../gfx/noise'
import { placeOpen } from './places'

let paper: HTMLCanvasElement | null = null
let paperKey = ''
let tf = { ox: 0, oy: 0, s: 1 }

function frame(w: number, h: number, pad: { l: number; r: number; t: number; b: number }, dpr: number) {
    const aw = w - (pad.l + pad.r) * dpr,
        ah = h - (pad.t + pad.b) * dpr
    const s = Math.min(aw / 104, ah / 74)
    tf = { s, ox: pad.l * dpr + (aw - 100 * s) / 2, oy: pad.t * dpr + (ah - 70 * s) / 2 }
    return tf
}
export const mapPos = (p: Place): [number, number] => (p.id === 'common' || p.id === 'dorm' ? COMMON_AT[G.house] : p.map)

function makePaper(w: number, h: number) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    g.fillStyle = '#e9ddba'
    g.fillRect(0, 0, w, h)
    // stains and fibres
    for (let i = 0; i < 260; i++) {
        const x = hsh(i, 1, 3) * w,
            y = hsh(i, 2, 3) * h,
            r = 4 + hsh(i, 3, 3) * 60
        g.fillStyle = `rgba(${150 + hsh(i, 4, 3) * 40}, ${120 + hsh(i, 5, 3) * 30}, 70, ${0.025 + hsh(i, 6, 3) * 0.04})`
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
    }
    const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75)
    grd.addColorStop(0, 'rgba(0,0,0,0)')
    grd.addColorStop(1, 'rgba(90,60,20,0.35)')
    g.fillStyle = grd
    g.fillRect(0, 0, w, h)
    return c
}

const INK = '#3b2a1c'
export function drawMap(
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    pad: { l: number; r: number; t: number; b: number },
    dpr: number,
    t: number
) {
    const k = w + 'x' + h
    if (!paper || paperKey !== k) {
        paper = makePaper(w, h)
        paperKey = k
    }
    g.drawImage(paper, 0, 0)
    const { s, ox, oy } = frame(w, h, pad, dpr)
    const X = (x: number) => ox + x * s,
        Y = (y: number) => oy + y * s
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = INK
    g.fillStyle = INK
    const lw = Math.max(1, s * 0.22)
    // ---- the lake
    g.lineWidth = lw
    g.fillStyle = 'rgba(70, 90, 110, 0.18)'
    g.beginPath()
    for (let a = 0; a <= 64; a++) {
        const an = (a / 64) * Math.PI * 2
        const r = 1 + 0.12 * Math.sin(an * 3) + 0.06 * Math.sin(an * 7)
        const x = 24 + Math.cos(an) * 17 * r,
            y = 60 + Math.sin(an) * 8 * r
        a ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))
    }
    g.closePath()
    g.fill()
    g.stroke()
    g.lineWidth = lw * 0.6
    for (let i = 0; i < 9; i++) {
        const x = 14 + (i % 3) * 8 + hsh(i, 1, 9) * 3,
            y = 56 + Math.floor(i / 3) * 3.5
        g.beginPath()
        for (let j = 0; j <= 8; j++) {
            const xx = x + j * 0.6,
                yy = y + Math.sin(j + t * 1.5 + i) * 0.3
            j ? g.lineTo(X(xx), Y(yy)) : g.moveTo(X(xx), Y(yy))
        }
        g.stroke()
    }
    // ---- the forest
    for (let i = 0; i < 70; i++) {
        const x = 74 + hsh(i, 1, 4) * 26,
            y = 18 + hsh(i, 2, 4) * 32
        if (Math.hypot(x - 83, y - 34) < 3) {
            continue
        }
        const sz = 1.2 + hsh(i, 3, 4)
        g.beginPath()
        g.moveTo(X(x), Y(y - sz * 1.4))
        g.lineTo(X(x - sz * 0.7), Y(y))
        g.lineTo(X(x + sz * 0.7), Y(y))
        g.closePath()
        g.fillStyle = 'rgba(50, 70, 40, 0.35)'
        g.fill()
        g.lineWidth = lw * 0.6
        g.stroke()
    }
    // ---- paths
    g.setLineDash([s * 0.8, s * 0.8])
    g.lineWidth = lw * 0.8
    const path = (pts: [number, number][]) => {
        g.beginPath()
        pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))))
        g.stroke()
    }
    path([[50, 40], [50, 46], [42, 50], [33, 50]])
    path([[50, 46], [62, 44]])
    path([[50, 46], [62, 50], [70, 50]])
    path([[42, 36], [30, 36], [17, 36]])
    path([[70, 50], [78, 42], [83, 34]])
    path([[62, 50], [72, 56], [80, 58], [88, 58]])
    g.setLineDash([])
    // ---- the castle
    g.lineWidth = lw * 1.4
    g.fillStyle = 'rgba(120, 110, 95, 0.16)'
    const rect = (x0: number, y0: number, x1: number, y1: number) => {
        g.beginPath()
        g.rect(X(x0), Y(y0), (x1 - x0) * s, (y1 - y0) * s)
        g.fill()
        g.stroke()
    }
    rect(34, 16, 68, 36)
    rect(40, 36, 58, 42)
    rect(30, 22, 36, 30)
    g.lineWidth = lw
    for (const [x, y, r] of [
        [34, 16, 2.4],
        [68, 16, 2.4],
        [68, 36, 2.4],
        [34, 36, 2.4],
        [60, 14, 2],
        [37, 12, 2],
        [52, 7, 2.2],
        [28, 15, 1.8],
    ] as const) {
        g.beginPath()
        g.arc(X(x), Y(y), r * s, 0, Math.PI * 2)
        g.fillStyle = 'rgba(120, 110, 95, 0.22)'
        g.fill()
        g.stroke()
    }
    g.setLineDash([s * 0.5, s * 0.5])
    rect(42, 43, 60, 53)
    g.setLineDash([])
    // greenhouses and pitch
    rect(58, 41, 66, 46)
    g.beginPath()
    g.ellipse(X(17), Y(36), 9 * s, 5 * s, 0, 0, Math.PI * 2)
    g.stroke()
    // Hogsmeade houses
    for (let i = 0; i < 16; i++) {
        const x = 79 + hsh(i, 1, 6) * 18,
            y = 51 + hsh(i, 2, 6) * 15
        g.beginPath()
        g.rect(X(x), Y(y), 2 * s, 1.4 * s)
        g.moveTo(X(x - 0.2), Y(y))
        g.lineTo(X(x + 1), Y(y - 1.2))
        g.lineTo(X(x + 2.2), Y(y))
        g.fillStyle = 'rgba(120, 100, 80, 0.25)'
        g.fill()
        g.stroke()
    }
    // titles
    g.fillStyle = INK
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `italic ${Math.round(s * 2.6)}px Georgia, "Times New Roman", serif`
    g.fillText('Hogwarts Castle and Grounds', X(50), Y(1.5))
    g.font = `italic ${Math.round(s * 1.5)}px Georgia, serif`
    g.fillText('The Black Lake', X(24), Y(67))
    g.fillText('The Forbidden Forest', X(88), Y(17))
    g.fillText('Hogsmeade', X(89), Y(69))
    g.fillText('Dungeons', X(51), Y(54.5))
    // ---- places
    const here = G.place
    const pm = placements(G)
    const at = new Map<string, string[]>()
    for (const [id, pl] of pm) {
        const key = pl.startsWith('common:') ? (+pl.slice(7) === G.house ? 'common' : '') : pl
        if (!key) {
            continue
        }
        const p = personById(id)
        if (!p) {
            continue
        }
        const known = p.staff || G.rel[id]?.met
        if (!known) {
            continue
        }
        if (id === 'grubb' && G.part === 3 && !G.flags.wanderMap) {
            continue
        }
        if (!at.has(key)) {
            at.set(key, [])
        }
        at.get(key).push(p.short.replace(/^Professor /, 'Prof. '))
    }
    for (const p of PLACES) {
        if (p.secret && !G.flags[p.secret]) {
            continue
        }
        if (p.id === 'dorm') {
            continue
        }
        const [mx, my] = mapPos(p)
        const why = placeOpen(p)
        const x = X(mx),
            y = Y(my)
        g.beginPath()
        g.arc(x, y, s * 0.9, 0, Math.PI * 2)
        g.fillStyle = why ? 'rgba(59, 42, 28, 0.25)' : p.id === here ? '#a3342c' : INK
        g.fill()
        if (p.id === here) {
            g.beginPath()
            g.arc(x, y, s * (1.6 + 0.2 * Math.sin(t * 4)), 0, Math.PI * 2)
            g.strokeStyle = '#a3342c'
            g.lineWidth = lw
            g.stroke()
            g.strokeStyle = INK
        }
        g.font = `${Math.round(s * 1.25)}px Georgia, serif`
        g.fillStyle = why ? 'rgba(59, 42, 28, 0.45)' : INK
        g.textAlign = 'center'
        p.id === 'common' ? g.fillText('Common room', x, y + s * 2.8) : g.fillText(p.name, x, y - s * 1.9)
        // people here, with footprints
        const names = at.get(p.id) || []
        g.font = `italic ${Math.round(s * 1.05)}px Georgia, serif`
        g.textAlign = 'left'
        names.slice(0, 4).forEach((n, i) => {
            const ny = y + s * (1.9 + i * 1.35)
            const step = Math.floor(t * 2 + i) % 2
            g.fillStyle = INK
            g.beginPath()
            g.ellipse(x - s * 1.1, ny + (step ? -s * 0.2 : s * 0.2), s * 0.22, s * 0.35, 0, 0, Math.PI * 2)
            g.ellipse(x - s * 0.6, ny + (step ? s * 0.2 : -s * 0.2), s * 0.22, s * 0.35, 0, 0, Math.PI * 2)
            g.fill()
            g.fillText(n, x - s * 0.1, ny)
        })
        if (names.length > 4) {
            g.fillText(`and ${names.length - 4} more`, x - s * 0.1, y + s * (1.9 + 4 * 1.35))
        }
    }
}

export function mapHit(
    px: number,
    py: number,
    w: number,
    h: number,
    pad: { l: number; r: number; t: number; b: number },
    dpr: number
): string | null {
    const { s, ox, oy } = frame(w, h, pad, dpr)
    let best: string | null = null,
        bd = 1e9
    for (const p of PLACES) {
        if ((p.secret && !G.flags[p.secret]) || p.id === 'dorm') {
            continue
        }
        const [mx, my] = mapPos(p)
        const d = Math.hypot(px - (ox + mx * s), py - (oy + my * s))
        if (d < s * 3 && d < bd) {
            bd = d
            best = p.id
        }
    }
    return best
}
