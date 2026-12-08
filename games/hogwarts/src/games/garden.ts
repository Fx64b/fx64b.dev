/* Garden (Herbology, Care of Magical Creatures): each plant or creature
   shows what it needs. Pick the matching tool, then click it before its
   timer runs out. Cared-for plants grow; neglected ones wilt. Score from
   the share of needs met in time. */
import type { Game, GameDef, Kit } from './index'
import { el } from '../ui/dom'
import { clamp, lerp, mix, rand, rgba, rr, shuffle, sparkle, text } from './index'

const PLANTS = [
    { name: 'Mandrake', head: 'face', leaf: '#4f8a3a', col: '#c9a27a' },
    { name: 'Puffapod', head: 'pods', leaf: '#5d9a48', col: '#e48fb0' },
    { name: 'Fanged geranium', head: 'fangs', leaf: '#3f7a3a', col: '#d0453a' },
    { name: 'Flitterbloom', head: 'bells', leaf: '#6aa84a', col: '#b89ae0' },
    { name: 'Bubotuber', head: 'bulb', leaf: '#3a4a2a', col: '#5a6a34' },
    { name: 'Shrivelfig', head: 'figs', leaf: '#6a8a3a', col: '#7a4a8a' },
    { name: 'Moonlace', head: 'bells', leaf: '#5a9a7a', col: '#d6e0ff' },
    { name: 'Snapping peony', head: 'fangs', leaf: '#4a8a4a', col: '#e07a3a' },
    { name: 'Dittany', head: 'leaves', leaf: '#7ab04a', col: '#9ac85a' },
]
const BEASTS = [
    { name: 'Puffskein', type: 'puff', col: '#e8c060' },
    { name: 'Kneazle', type: 'cat', col: '#9a7a5a' },
    { name: 'Flobberworm', type: 'worm', col: '#cbb57a' },
    { name: 'Niffler', type: 'niffler', col: '#3a3232' },
    { name: 'Bowtruckle', type: 'twig', col: '#6a8a3a' },
    { name: 'Fire crab', type: 'crab', col: '#c8602a' },
    { name: 'Mooncalf', type: 'calf', col: '#b8c0d8' },
    { name: 'Crup', type: 'dog', col: '#d8c8a8' },
    { name: 'Knarl', type: 'puff', col: '#8a6a4a' },
]
const TOOLS_H = ['Water', 'Dragon dung', 'Prune', 'Calming song', 'Pluck pest']
const TOOLS_C = ['Water', 'Food', 'Brush', 'Soothing song', 'Remove fleas']

/** The icon of a tool or need, centred at x, y in a box about 22 * s wide. */
function icon(g: CanvasRenderingContext2D, i: number, x: number, y: number, s: number, beasts: boolean) {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = '#2b2118'
    g.lineWidth = 1.4
    if (i === 0) {
        g.fillStyle = '#3d8fd0'
        g.beginPath()
        g.moveTo(0, -10)
        g.bezierCurveTo(6, -2, 8, 2, 8, 4)
        g.arc(0, 4, 8, 0, Math.PI)
        g.bezierCurveTo(-8, 2, -6, -2, 0, -10)
        g.fill()
        g.stroke()
        g.fillStyle = '#bfe2ff'
        g.fillRect(-4, 2, 2, 4)
    } else if (i === 1 && !beasts) {
        g.fillStyle = '#6b4a2a'
        for (const [w, yy] of [
            [9, 6],
            [7, 1],
            [4, -4],
        ]) {
            g.beginPath()
            g.ellipse(0, yy, w, 4, 0, 0, Math.PI * 2)
            g.fill()
            g.stroke()
        }
        g.strokeStyle = '#8a7a6a'
        g.beginPath()
        g.moveTo(-4, -8)
        g.quadraticCurveTo(-7, -11, -4, -13)
        g.moveTo(3, -8)
        g.quadraticCurveTo(6, -11, 3, -13)
        g.stroke()
    } else if (i === 1) {
        g.fillStyle = '#c87a3a'
        for (const [px, py] of [
            [-4, -2],
            [1, -4],
            [5, -1],
            [-1, 0],
        ]) {
            g.beginPath()
            g.arc(px, py, 2.4, 0, Math.PI * 2)
            g.fill()
        }
        g.fillStyle = '#a0522d'
        g.beginPath()
        g.moveTo(-10, 0)
        g.lineTo(10, 0)
        g.quadraticCurveTo(9, 9, 0, 9)
        g.quadraticCurveTo(-9, 9, -10, 0)
        g.fill()
        g.stroke()
    } else if (i === 2 && !beasts) {
        g.strokeStyle = '#6a6e78'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(-8, -10)
        g.lineTo(4, 3)
        g.moveTo(8, -10)
        g.lineTo(-4, 3)
        g.stroke()
        g.strokeStyle = '#b8322a'
        g.lineWidth = 2.2
        g.beginPath()
        g.arc(-6, 7, 3.5, 0, Math.PI * 2)
        g.moveTo(9.5, 7)
        g.arc(6, 7, 3.5, 0, Math.PI * 2)
        g.stroke()
    } else if (i === 2) {
        g.fillStyle = '#a8763a'
        rr(g, -9, -9, 18, 7, 2)
        g.fill()
        g.stroke()
        g.strokeStyle = '#3a2a1a'
        g.lineWidth = 1.6
        g.beginPath()
        for (let k = -7; k <= 7; k += 3.5) {
            g.moveTo(k, -2)
            g.lineTo(k, 6)
        }
        g.stroke()
        g.fillStyle = '#7a4a26'
        g.fillRect(8, -8, 5, 3)
    } else if (i === 3) {
        g.fillStyle = '#2b2118'
        g.beginPath()
        g.ellipse(-4, 6, 4.5, 3.4, -0.4, 0, Math.PI * 2)
        g.fill()
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(0, 5)
        g.lineTo(0, -10)
        g.quadraticCurveTo(6, -6, 7, -1)
        g.stroke()
        g.fillStyle = '#7a3a8a'
        g.beginPath()
        g.ellipse(8, 7, 2.5, 2, -0.4, 0, Math.PI * 2)
        g.fill()
    } else {
        g.strokeStyle = '#2b2118'
        g.lineWidth = 1.4
        g.beginPath()
        for (const sd of [-1, 1])
            for (const yy of [-3, 1, 5]) {
                g.moveTo(0, yy)
                g.lineTo(sd * 9, yy + (yy - 1) * 0.6)
            }
        g.moveTo(-2, -7)
        g.lineTo(-5, -11)
        g.moveTo(2, -7)
        g.lineTo(5, -11)
        g.stroke()
        g.fillStyle = beasts ? '#5a3a2a' : '#8a2a2a'
        g.beginPath()
        g.ellipse(0, 2, 5, 7, 0, 0, Math.PI * 2)
        g.fill()
        g.stroke()
        g.beginPath()
        g.arc(0, -6, 3, 0, Math.PI * 2)
        g.fill()
    }
    g.restore()
}

interface Pot {
    i: number
    x: number
    y: number
    w: number
    h: number
    s: number
    kind: any
    growth: number
    health: number
    need: number
    needT: number
    needMax: number
    next: number
    wob: number
    glow: number
}

export const GARDEN: GameDef = {
    name: 'Garden',
    teacher: (o) =>
        o.subj === 'creatures'
            ? 'Gently now. Every creature tells you what it needs, if you watch.'
            : 'Earmuffs on, everyone! Look at each plant, and give it what it asks for.',
    how: (o) =>
        o.subj === 'creatures'
            ? 'Each creature shows what it needs in a bubble. Pick the matching tool, then click the creature before its timer runs out.'
            : 'Each plant shows what it needs in a bubble. Pick the matching tool, then click the plant before its timer runs out.',
    keys: 'Mouse or touch: tool, then plant. Keys: 1-5 pick a tool, arrows move between pots, Space gives it.',
    size: (o, portrait) => (portrait ? [420, o.year <= 2 ? 540 : 600] : [640, o.year <= 2 ? 400 : 420]),
    make(k: Kit): Game {
        const { o, W, H, fx, tools } = k
        const beasts = o.subj === 'creatures'
        const names = beasts ? TOOLS_C : TOOLS_H
        const n = o.year <= 2 ? 6 : o.year <= 4 ? 8 : 9
        const cols = k.portrait ? (n === 9 ? 3 : 2) : n === 8 ? 4 : 3
        const rows = Math.ceil(n / cols)
        const kinds: any[] = shuffle<any>((beasts ? BEASTS : PLANTS).slice())
        const top = 28
        const cw = (W - 40) / cols
        const ch = (H - top - 12) / rows
        const pots: Pot[] = []
        for (let i = 0; i < n; i++) {
            pots.push({
                i,
                x: 20 + (i % cols) * cw,
                y: top + Math.floor(i / cols) * ch,
                w: cw,
                h: ch,
                s: Math.min(cw / 150, ch / 150),
                kind: kinds[i % kinds.length],
                growth: rand(0.2, 0.4),
                health: 1,
                need: -1,
                needT: 0,
                needMax: 1,
                next: rand(0.3, 3.2),
                wob: 0,
                glow: 0,
            })
        }
        const maxActive = clamp(Math.round(3 + k.hard * 1.5 - k.ease), 2, 5)
        const win = clamp(5.5 - k.hard * 2 + k.ease * 1.5, 3, 7.5)
        const total = o.exam ? 42 : 34
        let left = total
        let tool = -1
        let cursor = -1
        let met = 0
        let metQ = 0
        let missed = 0
        let wrong = 0

        const btns = names.map((nm, i) => {
            const c = el('canvas', { class: 'mg-ico', width: 52, height: 52 })
            const cg = c.getContext('2d')
            cg.fillStyle = '#efe6cf'
            cg.beginPath()
            cg.arc(26, 26, 25, 0, Math.PI * 2)
            cg.fill()
            icon(cg, i, 26, 27, 1.75, beasts)
            return k.btn([c, nm, el('kbd', null, String(i + 1))], () => choose(i), 'mg-tool')
        })
        tools.replaceChildren(...btns)
        function choose(i: number) {
            tool = i
            btns.forEach((b, j) => b.classList.toggle('on', j === i))
        }
        const status = () => k.status(`Needs met ${met}` + (missed ? ` · missed ${missed}` : '') + (tool >= 0 ? ` · tool: ${names[tool]}` : ''))
        status()

        function give(p: Pot) {
            const cx = p.x + p.w / 2
            const cy = p.y + p.h * 0.45
            if (tool < 0) {
                fx.pop(cx, cy, 'Pick a tool first', '#2b2118', 14)
                return
            }
            if (p.need < 0) {
                wrong += 0.5
                p.wob = 0.3
                fx.pop(cx, cy, 'Not now', '#6a5a4a', 14)
            } else if (p.need === tool) {
                met++
                metQ += 0.8 + 0.2 * clamp(p.needT / p.needMax)
                p.need = -1
                p.growth = Math.min(1, p.growth + 0.14)
                p.health = Math.min(1, p.health + 0.25)
                p.next = rand(0.8, 2.6) * (1 - 0.3 * k.hard)
                p.glow = 1
                fx.burst(cx, cy, beasts ? '#f3d36b' : '#9be07a', 16, 110)
                fx.pop(cx, cy - 20, beasts ? 'Happy!' : 'Thriving!', '#2b5a2a', 15)
            } else {
                wrong++
                p.wob = 0.4
                fx.pop(cx, cy, 'Wrong tool!', '#8a2a20', 15)
            }
            status()
        }
        function finish(word?: string) {
            const all = met + missed
            const score = all ? (100 * metQ) / all - wrong * 3 : 50
            k.end(score, word || (score >= 80 ? beasts ? 'Happy creatures!' : 'A blooming greenhouse!' : score >= 55 ? 'Well tended' : 'Rather wilted...'))
        }

        function drawPlant(g: CanvasRenderingContext2D, p: Pot, t: number) {
            const s = p.s
            const bx = p.x + p.w / 2
            const by = p.y + p.h - 10 * s
            const pk = p.kind
            const wilt = 1 - p.health
            // the pot
            g.fillStyle = '#b8643a'
            g.strokeStyle = '#2b2118'
            g.lineWidth = 2
            g.beginPath()
            g.moveTo(bx - 32 * s, by - 36 * s)
            g.lineTo(bx + 32 * s, by - 36 * s)
            g.lineTo(bx + 23 * s, by)
            g.lineTo(bx - 23 * s, by)
            g.closePath()
            g.fill()
            g.stroke()
            g.fillStyle = '#c87a4a'
            g.fillRect(bx - 35 * s, by - 42 * s, 70 * s, 9 * s)
            g.strokeRect(bx - 35 * s, by - 42 * s, 70 * s, 9 * s)
            g.fillStyle = '#4a3020'
            g.fillRect(bx - 30 * s, by - 44 * s, 60 * s, 3 * s)
            const py = by - 44 * s
            const hgt = (40 + 52 * p.growth) * s
            const lean = (wilt * 24 + Math.sin(t * 1.5 + p.i) * 2) * s
            const leaf = mix(pk.leaf, '#9a8a4a', wilt * 0.85)
            const tx = bx + lean
            const ty = py - hgt + wilt * 18 * s
            const sw = p.wob > 0 ? Math.sin(t * 50) * p.wob * 8 : 0
            g.save()
            g.translate(sw, 0)
            if (pk.head !== 'bulb' && pk.head !== 'face') {
                g.strokeStyle = leaf
                g.lineWidth = 4 * s
                g.beginPath()
                g.moveTo(bx, py)
                g.quadraticCurveTo(bx, py - hgt * 0.6, tx, ty)
                g.stroke()
                // leaves
                const pairs = 2 + Math.round(p.growth * 2)
                for (let j = 0; j < pairs; j++) {
                    const f = (j + 1) / (pairs + 1)
                    const lx = lerp(bx, tx, f * f)
                    const ly = lerp(py, ty, f)
                    for (const sd of [-1, 1]) {
                        g.fillStyle = leaf
                        g.beginPath()
                        g.ellipse(lx + sd * 12 * s, ly + wilt * 6 * s, 13 * s, 5 * s, sd * (0.5 + wilt * 0.8), 0, Math.PI * 2)
                        g.fill()
                    }
                }
                if (p.need === 2) {
                    g.strokeStyle = mix(leaf, '#3a2a1a', 0.3)
                    g.lineWidth = 2 * s
                    g.beginPath()
                    for (let j = 0; j < 6; j++) {
                        const a = -Math.PI / 2 + (j - 2.5) * 0.45
                        g.moveTo(tx, ty + 10 * s)
                        g.lineTo(tx + Math.cos(a) * 36 * s, ty + 10 * s + Math.sin(a) * 30 * s)
                    }
                    g.stroke()
                }
            }
            const hc = mix(pk.col, '#8a7a5a', wilt * 0.7)
            if (pk.head === 'face') {
                for (let j = 0; j < 5; j++) {
                    const a = -Math.PI / 2 + (j - 2) * 0.35
                    g.fillStyle = leaf
                    g.beginPath()
                    g.ellipse(bx + Math.cos(a) * 22 * s, py - 18 * s - hgt * 0.3 + Math.sin(a) * 18 * s + wilt * 10 * s, 6 * s, 20 * s + p.growth * 8 * s, a + Math.PI / 2 + wilt * 0.6, 0, Math.PI * 2)
                    g.fill()
                }
                g.fillStyle = hc
                g.beginPath()
                g.ellipse(bx, py - 6 * s, 20 * s, 14 * s, 0, Math.PI, 0)
                g.fill()
                g.fillStyle = '#2b2118'
                g.fillRect(bx - 9 * s, py - 13 * s, 4 * s, 4 * s)
                g.fillRect(bx + 5 * s, py - 13 * s, 4 * s, 4 * s)
                if (p.need === 3) {
                    g.beginPath()
                    g.ellipse(bx, py - 4 * s, 5 * s, 4 * s, 0, 0, Math.PI * 2)
                    g.fill()
                }
            } else if (pk.head === 'bulb') {
                g.fillStyle = hc
                g.strokeStyle = '#2b2118'
                g.lineWidth = 2
                g.beginPath()
                g.ellipse(bx, py - 22 * s - p.growth * 10 * s, (18 + p.growth * 10) * s, (24 + p.growth * 14) * s, wilt * 0.4, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.fillStyle = '#d8d070'
                for (let j = 0; j < 5; j++) {
                    g.beginPath()
                    g.arc(bx + Math.cos(j * 2.4) * 10 * s, py - 26 * s + Math.sin(j * 2.4) * 14 * s - p.growth * 10 * s, 3.5 * s, 0, Math.PI * 2)
                    g.fill()
                }
            } else if (pk.head === 'pods' || pk.head === 'figs') {
                for (let j = 0; j < 3; j++) {
                    g.fillStyle = hc
                    g.strokeStyle = '#2b2118'
                    g.lineWidth = 1.5
                    g.beginPath()
                    g.ellipse(tx + (j - 1) * 14 * s, ty + 8 * s + Math.abs(j - 1) * 6 * s, 7 * s, pk.head === 'pods' ? 11 * s : 8 * s, 0, 0, Math.PI * 2)
                    g.fill()
                    g.stroke()
                }
            } else if (pk.head === 'fangs') {
                g.fillStyle = hc
                g.strokeStyle = '#2b2118'
                g.lineWidth = 2
                g.beginPath()
                g.arc(tx, ty, 16 * s, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.fillStyle = '#2b1010'
                g.beginPath()
                g.arc(tx, ty, 8 * s, 0, Math.PI * 2)
                g.fill()
                g.fillStyle = '#f6efd9'
                for (let j = 0; j < 6; j++) {
                    const a = (j / 6) * Math.PI * 2 + t * (p.need === 3 ? 6 : 0.4)
                    g.beginPath()
                    g.moveTo(tx + Math.cos(a) * 8 * s, ty + Math.sin(a) * 8 * s)
                    g.lineTo(tx + Math.cos(a + 0.3) * 8 * s, ty + Math.sin(a + 0.3) * 8 * s)
                    g.lineTo(tx + Math.cos(a + 0.15) * 3 * s, ty + Math.sin(a + 0.15) * 3 * s)
                    g.fill()
                }
            } else if (pk.head === 'bells') {
                for (let j = 0; j < 3; j++) {
                    const bxj = tx + (j - 1) * 15 * s
                    const byj = ty + 4 * s + Math.abs(j - 1) * 8 * s
                    g.fillStyle = hc
                    g.strokeStyle = '#2b2118'
                    g.lineWidth = 1.5
                    g.beginPath()
                    g.moveTo(bxj - 7 * s, byj + 8 * s)
                    g.quadraticCurveTo(bxj - 6 * s, byj - 8 * s, bxj, byj - 8 * s)
                    g.quadraticCurveTo(bxj + 6 * s, byj - 8 * s, bxj + 7 * s, byj + 8 * s)
                    g.closePath()
                    g.fill()
                    g.stroke()
                }
            } else {
                g.fillStyle = hc
                for (let j = 0; j < 5; j++) {
                    g.beginPath()
                    g.ellipse(tx + (j - 2) * 8 * s, ty + Math.abs(j - 2) * 5 * s, 6 * s, 10 * s, (j - 2) * 0.4, 0, Math.PI * 2)
                    g.fill()
                }
            }
            if (p.need === 3) {
                g.strokeStyle = 'rgba(160,40,30,0.7)'
                g.lineWidth = 2
                for (let j = 1; j <= 3; j++) {
                    const r = (j * 10 + ((t * 30) % 10)) * s
                    g.beginPath()
                    g.arc(pk.head === 'face' ? bx : tx, pk.head === 'face' ? py - 6 * s : ty, r + 10 * s, -0.6, 0.6)
                    g.stroke()
                }
            }
            if (p.need === 4) {
                const a = t * 2 + p.i
                icon(g, 4, lerp(bx, tx, 0.6) + Math.cos(a) * 8 * s, lerp(py, ty, 0.6) + Math.sin(a) * 4 * s, 0.55 * s * 1.4, false)
            }
            g.restore()
            return { x: tx, y: Math.min(ty, py - 40 * s) }
        }

        function drawBeast(g: CanvasRenderingContext2D, p: Pot, t: number) {
            const s = p.s
            const bx = p.x + p.w / 2
            const by = p.y + p.h - 14 * s
            const b = p.kind
            const sad = 1 - p.health
            // the nest
            g.fillStyle = '#b8924a'
            g.strokeStyle = '#2b2118'
            g.lineWidth = 2
            g.beginPath()
            g.ellipse(bx, by - 6 * s, 52 * s, 14 * s, 0, 0, Math.PI * 2)
            g.fill()
            g.stroke()
            g.strokeStyle = 'rgba(90,60,20,0.6)'
            g.lineWidth = 1
            for (let j = -4; j <= 4; j++) {
                g.beginPath()
                g.moveTo(bx + j * 10 * s, by - 16 * s)
                g.lineTo(bx + j * 10 * s + 6 * s, by + 4 * s)
                g.stroke()
            }
            const sz = (0.75 + p.growth * 0.45) * s
            const jit = p.need === 3 ? Math.sin(t * 40) * 3 * s : 0
            const bob = Math.abs(Math.sin(t * 2.5 + p.i)) * 4 * s * (1 - sad)
            const x = bx + jit + (p.wob > 0 ? Math.sin(t * 50) * p.wob * 8 : 0)
            const y = by - 22 * s - bob + sad * 6 * s
            const col = mix(b.col, '#8a8a8a', sad * 0.5)
            g.fillStyle = col
            g.strokeStyle = '#2b2118'
            g.lineWidth = 2
            const eye = (ex: number, ey: number, r = 3) => {
                g.fillStyle = '#fff'
                g.beginPath()
                g.arc(ex, ey, r * sz * 1.3, 0, Math.PI * 2)
                g.fill()
                g.fillStyle = '#1a1410'
                g.fillRect(ex - r * sz * 0.5, ey - r * sz * 0.5 + (sad > 0.4 ? r * sz * 0.5 : 0), r * sz, r * sz)
            }
            if (b.type === 'puff') {
                g.beginPath()
                for (let j = 0; j < 18; j++) {
                    const a = (j / 18) * Math.PI * 2
                    const r = (24 + (j % 2) * 5) * sz
                    j ? g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
                }
                g.closePath()
                g.fill()
                g.stroke()
                eye(x - 8 * sz, y - 4 * sz)
                eye(x + 8 * sz, y - 4 * sz)
                g.fillStyle = '#c05a6a'
                g.fillRect(x - 3 * sz, y + 8 * sz, 6 * sz, 3 * sz)
            } else if (b.type === 'cat' || b.type === 'dog') {
                g.beginPath()
                g.ellipse(x + 6 * sz, y + 6 * sz, 26 * sz, 14 * sz, 0, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.beginPath()
                g.arc(x - 18 * sz, y - 6 * sz, 14 * sz, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.beginPath()
                if (b.type === 'cat') {
                    g.moveTo(x - 30 * sz, y - 12 * sz)
                    g.lineTo(x - 28 * sz, y - 28 * sz)
                    g.lineTo(x - 20 * sz, y - 18 * sz)
                    g.moveTo(x - 14 * sz, y - 18 * sz)
                    g.lineTo(x - 6 * sz, y - 28 * sz)
                    g.lineTo(x - 6 * sz, y - 12 * sz)
                } else {
                    g.ellipse(x - 30 * sz, y - 4 * sz, 5 * sz, 10 * sz, 0.4, 0, Math.PI * 2)
                }
                g.fill()
                g.stroke()
                g.beginPath()
                g.moveTo(x + 30 * sz, y + 2 * sz)
                g.quadraticCurveTo(x + 44 * sz, y - 10 * sz, x + 40 * sz, y - 22 * sz)
                if (b.type === 'dog') {
                    g.moveTo(x + 40 * sz, y - 22 * sz)
                    g.lineTo(x + 34 * sz, y - 30 * sz)
                    g.moveTo(x + 40 * sz, y - 22 * sz)
                    g.lineTo(x + 46 * sz, y - 30 * sz)
                }
                g.lineWidth = 4 * sz
                g.strokeStyle = col
                g.stroke()
                eye(x - 22 * sz, y - 8 * sz, 2.4)
                eye(x - 12 * sz, y - 8 * sz, 2.4)
            } else if (b.type === 'worm') {
                for (let j = 5; j >= 0; j--) {
                    g.fillStyle = mix(col, '#ffffff', (j % 2) * 0.12)
                    g.beginPath()
                    g.arc(x - 25 * sz + j * 10 * sz, y + 6 * sz + Math.sin(t * 3 + j) * 3 * sz, 9 * sz, 0, Math.PI * 2)
                    g.fill()
                    g.stroke()
                }
            } else if (b.type === 'niffler') {
                g.beginPath()
                g.ellipse(x, y, 24 * sz, 20 * sz, 0, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.fillStyle = '#c8a070'
                g.beginPath()
                g.ellipse(x - 22 * sz, y + 2 * sz, 12 * sz, 6 * sz, 0, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                eye(x - 10 * sz, y - 8 * sz, 2.4)
                sparkle(g, x + 16 * sz, y - 16 * sz, 1.5, '#f3d36b')
            } else if (b.type === 'twig') {
                g.strokeStyle = col
                g.lineWidth = 4 * sz
                g.beginPath()
                g.moveTo(x, y + 18 * sz)
                g.lineTo(x, y - 18 * sz)
                g.moveTo(x, y - 4 * sz)
                g.lineTo(x - 14 * sz, y - 14 * sz)
                g.moveTo(x, y - 4 * sz)
                g.lineTo(x + 14 * sz, y - 12 * sz)
                g.moveTo(x, y + 18 * sz)
                g.lineTo(x - 8 * sz, y + 26 * sz)
                g.moveTo(x, y + 18 * sz)
                g.lineTo(x + 8 * sz, y + 26 * sz)
                g.stroke()
                g.fillStyle = '#7ab04a'
                g.beginPath()
                g.ellipse(x, y - 24 * sz, 6 * sz, 9 * sz, 0, 0, Math.PI * 2)
                g.fill()
                g.fillStyle = '#2b2118'
                g.fillRect(x - 4 * sz, y - 14 * sz, 3 * sz, 3 * sz)
                g.fillRect(x + 2 * sz, y - 14 * sz, 3 * sz, 3 * sz)
            } else if (b.type === 'crab') {
                g.strokeStyle = '#2b2118'
                g.lineWidth = 2.5
                for (const sd of [-1, 1])
                    for (let j = 0; j < 3; j++) {
                        g.beginPath()
                        g.moveTo(x + sd * 14 * sz, y + 4 * sz + j * 5 * sz)
                        g.lineTo(x + sd * 32 * sz, y + 12 * sz + j * 6 * sz)
                        g.stroke()
                    }
                g.fillStyle = col
                g.beginPath()
                g.ellipse(x, y, 26 * sz, 17 * sz, 0, Math.PI, Math.PI * 2)
                g.lineTo(x + 26 * sz, y + 8 * sz)
                g.lineTo(x - 26 * sz, y + 8 * sz)
                g.closePath()
                g.fill()
                g.stroke()
                g.fillStyle = '#f3d36b'
                for (let j = 0; j < 3; j++) g.fillRect(x - 12 * sz + j * 10 * sz, y - 10 * sz, 4 * sz, 4 * sz)
                eye(x - 8 * sz, y + 2 * sz, 2)
                eye(x + 8 * sz, y + 2 * sz, 2)
            } else {
                g.beginPath()
                g.ellipse(x + 4 * sz, y + 6 * sz, 26 * sz, 14 * sz, 0, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                g.beginPath()
                g.ellipse(x - 20 * sz, y - 10 * sz, 11 * sz, 14 * sz, -0.3, 0, Math.PI * 2)
                g.fill()
                g.stroke()
                eye(x - 24 * sz, y - 12 * sz, 3.6)
                eye(x - 14 * sz, y - 13 * sz, 3.6)
            }
            if (p.need === 2) {
                g.strokeStyle = mix(col, '#2b2118', 0.4)
                g.lineWidth = 1.5
                g.beginPath()
                for (let j = 0; j < 7; j++) {
                    const a = -Math.PI * 0.9 + j * 0.3
                    g.moveTo(x + Math.cos(a) * 18 * sz, y + Math.sin(a) * 16 * sz)
                    g.lineTo(x + Math.cos(a + 0.3) * 30 * sz, y + Math.sin(a + 0.3) * 26 * sz)
                }
                g.stroke()
            }
            if (p.need === 3) {
                g.strokeStyle = '#a3342c'
                g.lineWidth = 2
                g.beginPath()
                g.moveTo(x - 30 * sz, y - 34 * sz)
                g.lineTo(x - 24 * sz, y - 40 * sz)
                g.lineTo(x - 18 * sz, y - 34 * sz)
                g.lineTo(x - 12 * sz, y - 40 * sz)
                g.stroke()
            }
            if (p.need === 4) {
                g.fillStyle = '#2b2118'
                for (let j = 0; j < 5; j++) {
                    const a = t * 3 + j * 1.3
                    g.fillRect(x + Math.cos(a * 1.7) * 22 * sz, y - 10 * sz + Math.sin(a * 2.3) * 14 * sz - Math.abs(Math.sin(a * 4)) * 8 * sz, 2.5, 2.5)
                }
            }
            return { x: x + 6 * sz, y: y - 30 * sz }
        }

        const bg = (() => {
            const c = document.createElement('canvas')
            c.width = W
            c.height = H
            const g = c.getContext('2d')
            const sky = g.createLinearGradient(0, 0, 0, H)
            sky.addColorStop(0, beasts ? '#cfe0c8' : '#d7ead9')
            sky.addColorStop(1, beasts ? '#a8c28a' : '#b8d2b0')
            g.fillStyle = sky
            g.fillRect(0, 0, W, H)
            if (!beasts) {
                g.strokeStyle = 'rgba(60,70,50,0.45)'
                g.lineWidth = 3
                for (let x = 0; x <= W; x += 80) {
                    g.beginPath()
                    g.moveTo(x, 0)
                    g.lineTo(x, H)
                    g.stroke()
                }
                for (let y = 0; y <= H; y += 70) {
                    g.beginPath()
                    g.moveTo(0, y)
                    g.lineTo(W, y)
                    g.stroke()
                }
                g.fillStyle = 'rgba(255,255,255,0.18)'
                for (let x = 0; x < W; x += 80) g.fillRect(x + 10, 6, 12, 50)
            } else {
                g.fillStyle = '#6a8a4a'
                for (let i = 0; i < 300; i++) g.fillRect(rand(0, W), rand(0, H), 2, 4)
            }
            for (let r = 0; r < rows; r++) {
                const y = top + (r + 1) * ch - 10
                g.fillStyle = beasts ? 'rgba(90,70,30,0.25)' : '#8a6038'
                g.fillRect(10, y - 2, W - 20, beasts ? 6 : 10)
                if (!beasts) {
                    g.fillStyle = '#6a4628'
                    g.fillRect(10, y + 8, W - 20, 3)
                }
            }
            return c
        })()

        return {
            update(dt) {
                left -= dt
                if (left <= 0) {
                    left = 0
                    finish('Time!')
                    return
                }
                let active = pots.filter((p) => p.need >= 0).length
                for (const p of pots) {
                    p.wob = Math.max(0, p.wob - dt)
                    p.glow = Math.max(0, p.glow - dt * 1.5)
                    if (p.need >= 0) {
                        p.needT -= dt
                        if (p.needT <= 0) {
                            missed++
                            p.need = -1
                            p.health = Math.max(0.1, p.health - 0.35)
                            p.growth = Math.max(0.1, p.growth - 0.06)
                            p.next = rand(0.8, 2.6)
                            const cx = p.x + p.w / 2
                            fx.smoke(cx, p.y + p.h * 0.5, 8, '#8a7a5a')
                            fx.pop(cx, p.y + p.h * 0.4, beasts ? 'Sulking...' : 'Wilting...', '#8a2a20', 14)
                            status()
                            active--
                        }
                    } else {
                        p.next -= dt
                        if (p.next <= 0 && active < maxActive && left > 2.5) {
                            p.need = Math.floor(Math.random() * 5)
                            p.needMax = win * rand(0.9, 1.15)
                            p.needT = p.needMax
                            active++
                        } else if (p.next <= 0) p.next = rand(0.2, 0.8)
                        p.health = Math.min(1, p.health + dt * 0.02)
                    }
                }
            },
            draw(g) {
                g.drawImage(bg, 0, 0, W, H)
                const t = k.now()
                for (const p of pots) {
                    if (p.glow > 0) {
                        const gr = g.createRadialGradient(p.x + p.w / 2, p.y + p.h / 2, 5, p.x + p.w / 2, p.y + p.h / 2, p.w / 2)
                        gr.addColorStop(0, rgba('#fff6c0', 0.6 * p.glow))
                        gr.addColorStop(1, rgba('#fff6c0', 0))
                        g.fillStyle = gr
                        g.fillRect(p.x, p.y, p.w, p.h)
                    }
                    if (p.i === cursor) {
                        g.strokeStyle = '#c9961e'
                        g.lineWidth = 3
                        g.setLineDash([6, 4])
                        rr(g, p.x + 4, p.y + 2, p.w - 8, p.h - 4, 8)
                        g.stroke()
                        g.setLineDash([])
                    }
                    const head = beasts ? drawBeast(g, p, t) : drawPlant(g, p, t)
                    text(g, p.kind.name, p.x + p.w / 2, p.y + p.h - 2 * p.s - 2, Math.max(10, 12 * p.s), '#2b2118', 'center', 'bold', 'rgba(240,236,220,0.75)')
                    if (p.need >= 0) {
                        const r = 19 * Math.max(0.8, p.s)
                        const bx = Math.min(p.x + p.w - r - 6, head.x + 34 * p.s)
                        const by = Math.max(p.y + r + 6, head.y - 6 * p.s)
                        const f = clamp(p.needT / p.needMax)
                        const pulse = f < 0.35 ? Math.sin(t * 14) * 2 : 0
                        g.fillStyle = '#fbf6e6'
                        g.strokeStyle = '#2b2118'
                        g.lineWidth = 2
                        g.beginPath()
                        g.arc(bx, by, r + pulse, 0, Math.PI * 2)
                        g.fill()
                        g.stroke()
                        g.beginPath()
                        g.moveTo(bx - r * 0.6, by + r * 0.7)
                        g.lineTo(bx - r * 1.1, by + r * 1.4)
                        g.lineTo(bx - r * 0.1, by + r * 0.95)
                        g.fill()
                        g.strokeStyle = f > 0.5 ? '#3e8a3a' : f > 0.25 ? '#d0a020' : '#c0392b'
                        g.lineWidth = 4
                        g.beginPath()
                        g.arc(bx, by, r + 5, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2)
                        g.stroke()
                        icon(g, p.need, bx, by, (r / 13) * 0.9, beasts)
                    }
                }
                if (tool < 0 && t < 4) {
                    text(g, 'Pick a tool below (or press 1-5)', W / 2, 14, 13, '#2b2118', 'center', 'bold', 'rgba(240,236,220,0.85)')
                }
            },
            peek: () => ({ pots: pots.map((p) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2, need: p.need })), tool, met, missed }), // TEMP-PEEK
            hud: () => ({ left: Math.max(0, left), total }),
            down(x, y) {
                for (const p of pots) if (x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h) give(p)
            },
            key(e) {
                if (/^[1-5]$/.test(e.key)) {
                    choose(+e.key - 1)
                    status()
                    return true
                }
                const mv: Record<string, number[]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
                if (mv[e.key]) {
                    if (cursor < 0) cursor = 0
                    else {
                        const c = (cursor % cols) + mv[e.key][0]
                        const r = Math.floor(cursor / cols) + mv[e.key][1]
                        if (c >= 0 && c < cols && r >= 0 && r < rows && r * cols + c < n) cursor = r * cols + c
                    }
                    return true
                }
                if (e.key === ' ' || e.key === 'Enter') {
                    if (cursor < 0) cursor = 0
                    else if (!e.repeat) give(pots[cursor])
                    return true
                }
                return false
            },
        }
    },
}
