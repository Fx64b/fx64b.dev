/* Stars (Astronomy, Divination): the chart in the corner shows a
   constellation. Find it in the night sky among the other stars and click
   its stars in the numbered order. Score from right and wrong clicks and
   the time left. */
import type { Game, GameDef, Kit } from './index'
import { clamp, dist, rand, rr, shuffle, sparkle, text } from './index'

interface Con {
    name: string
    min: number
    pts: number[][] // x, y in 0..1
    lines: number[][]
}
const CONS: Con[] = [
    {
        name: 'Cassiopeia',
        min: 1,
        pts: [
            [0, 0.3],
            [0.24, 0.78],
            [0.48, 0.42],
            [0.73, 0.88],
            [1, 0.22],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
        ],
    },
    {
        name: 'The Plough',
        min: 1,
        pts: [
            [0, 0.12],
            [0.18, 0.02],
            [0.34, 0.14],
            [0.5, 0.26],
            [0.53, 0.62],
            [0.92, 0.68],
            [0.97, 0.28],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 5],
            [5, 6],
            [6, 3],
        ],
    },
    {
        name: 'Lyra',
        min: 1,
        pts: [
            [0.2, 0],
            [0.36, 0.34],
            [0.86, 0.44],
            [0.78, 1],
            [0.28, 0.9],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 1],
        ],
    },
    {
        name: 'Orion',
        min: 1,
        pts: [
            [0.1, 0.04],
            [0.82, 0.14],
            [0.64, 0.46],
            [0.5, 0.52],
            [0.36, 0.58],
            [0.22, 0.96],
            [0.9, 0.9],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 0],
            [4, 5],
            [2, 6],
        ],
    },
    {
        name: 'Cygnus',
        min: 2,
        pts: [
            [0.5, 0],
            [0.5, 0.38],
            [0.5, 0.68],
            [0.52, 1],
            [0.08, 0.26],
            [0.92, 0.3],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [4, 1],
            [1, 5],
        ],
    },
    {
        name: 'Leo',
        min: 2,
        pts: [
            [0.1, 0.02],
            [0.27, 0.06],
            [0.3, 0.32],
            [0.16, 0.5],
            [0.24, 0.78],
            [0.62, 0.72],
            [1, 0.8],
            [0.64, 0.42],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 5],
            [5, 6],
            [6, 7],
            [7, 2],
        ],
    },
    {
        name: 'The Little Bear',
        min: 2,
        pts: [
            [0, 0.05],
            [0.22, 0.16],
            [0.4, 0.3],
            [0.56, 0.5],
            [0.94, 0.42],
            [1, 0.78],
            [0.62, 0.84],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [4, 5],
            [5, 6],
            [6, 3],
        ],
    },
    {
        name: 'Draco',
        min: 3,
        pts: [
            [0.04, 0.24],
            [0.16, 0.08],
            [0.24, 0.26],
            [0.12, 0.4],
            [0.36, 0.56],
            [0.52, 0.4],
            [0.64, 0.64],
            [0.8, 0.56],
            [0.9, 0.3],
            [1, 0.06],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
            [2, 4],
            [4, 5],
            [5, 6],
            [6, 7],
            [7, 8],
            [8, 9],
        ],
    },
    {
        name: 'Pegasus',
        min: 3,
        pts: [
            [0.36, 0.24],
            [0.82, 0.2],
            [0.84, 0.64],
            [0.4, 0.68],
            [0.2, 0.86],
            [0, 0.76],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
            [3, 4],
            [4, 5],
        ],
    },
    {
        name: 'Scorpius',
        min: 4,
        pts: [
            [0, 0],
            [0.14, 0.2],
            [0.04, 0.42],
            [0.3, 0.34],
            [0.44, 0.5],
            [0.5, 0.7],
            [0.56, 0.9],
            [0.72, 1],
            [0.9, 0.92],
            [0.98, 0.72],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [1, 3],
            [3, 4],
            [4, 5],
            [5, 6],
            [6, 7],
            [7, 8],
            [8, 9],
        ],
    },
    {
        name: 'Perseus',
        min: 4,
        pts: [
            [0.2, 0],
            [0.36, 0.22],
            [0.5, 0.4],
            [0.36, 0.62],
            [0.2, 0.86],
            [0.7, 0.56],
            [0.92, 0.8],
        ],
        lines: [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 4],
            [2, 5],
            [5, 6],
        ],
    },
]

interface Star {
    x: number
    y: number
    r: number
    tw: number
    con: number // index in the constellation, or -1
    bad: number
}

export const STARS: GameDef = {
    name: 'Star chart',
    teacher: (o) =>
        o.subj === 'divination'
            ? 'The heavens whisper to those who look... closely, my dears. Find the shape, and it will speak.'
            : 'Telescopes aside for a moment. Find each constellation with your own eyes.',
    how: () => 'The chart in the corner shows a constellation. Find the same shape in the sky and click its stars in the numbered order.',
    keys: 'Mouse or touch: click the stars. Keys: arrows move between stars, Space picks one.',
    size: (_o, portrait) => (portrait ? [420, 600] : [640, 420]),
    make(k: Kit): Game {
        const { o, W, H, fx } = k
        const div = o.subj === 'divination'
        const count = o.year >= 3 || o.exam ? 3 : 2
        let pool = shuffle(CONS.filter((c) => c.min <= o.year))
        // first-years get the friendlier ones first
        if (o.year <= 2) pool = pool.sort((a, b) => a.pts.length - b.pts.length).slice(0, 4)
        const list = shuffle(pool).slice(0, count)
        const chart = k.portrait ? { x: W - 160, y: 10, w: 150, h: 132 } : { x: W - 176, y: 10, w: 166, h: 142 }
        const total = count * (9 + 5 * k.ease) * (o.exam ? 1.15 : 1)
        const hitR = 18 + 8 * k.ease
        let left = total
        let ci = 0
        let stars: Star[] = []
        let next = 0
        let right = 0
        let wrong = 0
        let gap = 0
        let cursor = -1
        let fade = 1

        const inChart = (x: number, y: number, m: number) =>
            x > chart.x - m && x < chart.x + chart.w + m && y > chart.y - m && y < chart.y + chart.h + m

        function sky(c: Con) {
            const pts: Star[] = []
            const nTotal = 25 + Math.round(k.hard * 12) + (o.exam ? 3 : 0)
            // the constellation: random size, place and a small turn in later years
            const minX = Math.min(...c.pts.map((p) => p[0]))
            const maxX = Math.max(...c.pts.map((p) => p[0]))
            const minY = Math.min(...c.pts.map((p) => p[1]))
            const maxY = Math.max(...c.pts.map((p) => p[1]))
            const sz = rand(190, 235) * (k.portrait ? 0.92 : 1)
            const rot = o.year >= 4 ? rand(-0.25, 0.25) : 0
            for (let tries = 0; tries < 200; tries++) {
                const ox = rand(24, W - 24 - sz * (maxX - minX))
                const oy = rand(24, H - 60 - sz * (maxY - minY))
                const ccx = ox + (sz * (maxX - minX)) / 2
                const ccy = oy + (sz * (maxY - minY)) / 2
                const cand = c.pts.map((p) => {
                    const x0 = (p[0] - minX - (maxX - minX) / 2) * sz
                    const y0 = (p[1] - minY - (maxY - minY) / 2) * sz
                    return {
                        x: ccx + x0 * Math.cos(rot) - y0 * Math.sin(rot),
                        y: ccy + x0 * Math.sin(rot) + y0 * Math.cos(rot),
                    }
                })
                if (cand.every((p) => !inChart(p.x, p.y, 16) && p.x > 16 && p.x < W - 16 && p.y > 16 && p.y < H - 50) || tries === 199) {
                    cand.forEach((p, i) => pts.push({ x: p.x, y: p.y, r: rand(1.8, 3.2), tw: rand(0, 6), con: i, bad: 0 }))
                    break
                }
            }
            // a few decoys close to the shape in later years
            const near = Math.round(k.hard * 4)
            const ok = (x: number, y: number, m: number) =>
                x > 14 && x < W - 14 && y > 14 && y < H - 48 && !inChart(x, y, 10) && pts.every((p) => dist(p.x, p.y, x, y) >= m)
            for (let i = 0; i < near; i++) {
                const b = pts[Math.floor(Math.random() * c.pts.length)]
                for (let tries = 0; tries < 30; tries++) {
                    const a = rand(0, Math.PI * 2)
                    const d = rand(32, 48)
                    const x = b.x + Math.cos(a) * d
                    const y = b.y + Math.sin(a) * d
                    if (ok(x, y, 30)) {
                        pts.push({ x, y, r: rand(1.5, 3), tw: rand(0, 6), con: -1, bad: 0 })
                        break
                    }
                }
            }
            for (let tries = 0; pts.length < nTotal && tries < 3000; tries++) {
                const x = rand(14, W - 14)
                const y = rand(14, H - 48)
                if (ok(x, y, 34)) pts.push({ x, y, r: rand(1.2, 3.2), tw: rand(0, 6), con: -1, bad: 0 })
            }
            return pts
        }
        function start(i: number) {
            stars = sky(list[i])
            next = 0
            cursor = -1
            fade = 0
            k.status(`${list[i].name} · ${i + 1} of ${count}`)
        }
        start(0)

        function score() {
            const comp = right / list.reduce((a, c) => a + c.pts.length, 0)
            const acc = right + wrong ? right / (right + wrong) : 0
            const sp = clamp(left / total / 0.5)
            return 100 * comp * (0.4 + 0.4 * acc + 0.2 * sp)
        }
        function click(s: Star | null) {
            if (!s || gap > 0) return
            if (s.con === next) {
                right++
                next++
                fx.burst(s.x, s.y, '#f3d36b', 10, 80)
                const c = list[ci]
                if (next >= c.pts.length) {
                    fx.pop(W / 2, H / 2 - 40, c.name + '!', '#f3d36b', 26, 'rgba(10,14,30,0.9)')
                    for (const st of stars) if (st.con >= 0) fx.burst(st.x, st.y, '#fff6d0', 6, 60)
                    gap = 1.3
                }
            } else if (s.con >= 0 && s.con < next) {
                // already joined: nothing
            } else {
                wrong++
                s.bad = 1
                fx.pop(s.x, s.y - 14, 'Not that one', '#ff9a8a', 13, 'rgba(10,14,30,0.9)')
            }
        }
        function nearest(x: number, y: number, r: number) {
            let best: Star | null = null
            let bd = r
            for (const s of stars) {
                const d = dist(s.x, s.y, x, y)
                if (d < bd) {
                    bd = d
                    best = s
                }
            }
            return best
        }
        const bg = (() => {
            const c = document.createElement('canvas')
            c.width = W
            c.height = H
            const g = c.getContext('2d')
            const gr = g.createLinearGradient(0, 0, 0, H)
            gr.addColorStop(0, div ? '#1a1030' : '#0a1228')
            gr.addColorStop(1, div ? '#3a2450' : '#1e2c56')
            g.fillStyle = gr
            g.fillRect(0, 0, W, H)
            // the milky way: faint pixel dust in a band
            for (let i = 0; i < 900; i++) {
                const t = Math.random()
                const x = t * W
                const y = H * 0.8 - t * H * 0.6 + (Math.random() - 0.5) * 120 * Math.random()
                g.fillStyle = `rgba(200,210,255,${rand(0.03, 0.12)})`
                g.fillRect(Math.floor(x), Math.floor(y), 2, 2)
            }
            for (let i = 0; i < 160; i++) {
                g.fillStyle = `rgba(220,225,255,${rand(0.08, 0.25)})`
                g.fillRect(Math.floor(rand(0, W)), Math.floor(rand(0, H - 40)), 1, 1)
            }
            // the parapet of the tower
            g.fillStyle = '#0a0a12'
            g.fillRect(0, H - 30, W, 30)
            for (let x = 0; x < W; x += 48) g.fillRect(x, H - 44, 28, 14)
            // a telescope
            g.strokeStyle = '#0a0a12'
            g.lineWidth = 9
            g.beginPath()
            g.moveTo(70, H - 34)
            g.lineTo(120, H - 96)
            g.stroke()
            g.lineWidth = 3
            g.beginPath()
            g.moveTo(90, H - 30)
            g.lineTo(96, H - 64)
            g.lineTo(104, H - 30)
            g.stroke()
            return c
        })()

        return {
            update(dt) {
                left -= dt
                fade = Math.min(1, fade + dt * 2.5)
                for (const s of stars) s.bad = Math.max(0, s.bad - dt * 1.5)
                if (gap > 0) {
                    gap -= dt
                    if (gap <= 0) {
                        ci++
                        if (ci >= count) {
                            ci = count - 1
                            const sc = score()
                            k.end(sc, sc >= 80 ? 'The heavens are clear to you!' : sc >= 55 ? 'Well charted' : 'Cloudy tonight...')
                            return
                        }
                        start(ci)
                    }
                }
                if (left <= 0) {
                    left = 0
                    k.end(score(), 'Dawn is coming!')
                }
            },
            draw(g) {
                const t = k.now()
                g.drawImage(bg, 0, 0, W, H)
                const c = list[ci]
                g.globalAlpha = fade
                // the lines joined so far
                const joined = (i: number) => i < next
                g.strokeStyle = 'rgba(243,211,107,0.85)'
                g.lineWidth = 2
                g.lineCap = 'round'
                const byCon: Star[] = []
                for (const s of stars) if (s.con >= 0) byCon[s.con] = s
                for (const [a, b] of c.lines) {
                    if (joined(a) && joined(b)) {
                        g.beginPath()
                        g.moveTo(byCon[a].x, byCon[a].y)
                        g.lineTo(byCon[b].x, byCon[b].y)
                        g.stroke()
                    }
                }
                // the stars
                for (let i = 0; i < stars.length; i++) {
                    const s = stars[i]
                    const tw = 0.75 + 0.25 * Math.sin(t * 2.2 + s.tw)
                    const lit = s.con >= 0 && s.con < next
                    const r = s.r * (lit ? 1.4 : 1)
                    g.fillStyle = lit ? '#ffe7a0' : `rgba(235,238,255,${tw})`
                    g.fillRect(Math.round(s.x - r / 2), Math.round(s.y - r / 2), Math.ceil(r), Math.ceil(r))
                    if (r > 2.4 || lit) sparkle(g, s.x, s.y, lit ? 1.6 : 0.9, lit ? 'rgba(255,231,160,0.8)' : `rgba(235,238,255,${0.5 * tw})`)
                    if (s.bad > 0) {
                        g.strokeStyle = `rgba(255,110,90,${s.bad})`
                        g.lineWidth = 2
                        g.beginPath()
                        g.arc(s.x, s.y, 10, 0, Math.PI * 2)
                        g.stroke()
                    }
                    if (i === cursor) {
                        g.strokeStyle = 'rgba(243,211,107,0.9)'
                        g.lineWidth = 2
                        g.setLineDash([3, 3])
                        g.beginPath()
                        g.arc(s.x, s.y, 12, 0, Math.PI * 2)
                        g.stroke()
                        g.setLineDash([])
                    }
                }
                g.globalAlpha = 1
                // the chart in the corner
                g.fillStyle = 'rgba(234,223,192,0.94)'
                rr(g, chart.x, chart.y, chart.w, chart.h, 8)
                g.fill()
                g.strokeStyle = '#8a6d3a'
                g.lineWidth = 2
                g.stroke()
                text(g, c.name, chart.x + chart.w / 2, chart.y + 15, 14, '#2b2118', 'center', 'bold')
                const minX = Math.min(...c.pts.map((p) => p[0]))
                const maxX = Math.max(...c.pts.map((p) => p[0]))
                const minY = Math.min(...c.pts.map((p) => p[1]))
                const maxY = Math.max(...c.pts.map((p) => p[1]))
                const bw = chart.w - 34
                const bh = chart.h - 58
                const s = Math.min(bw / Math.max(0.01, maxX - minX), bh / Math.max(0.01, maxY - minY))
                const ox = chart.x + chart.w / 2 - ((maxX - minX) * s) / 2
                const oy = chart.y + 30 + bh / 2 - ((maxY - minY) * s) / 2 + 4
                const P = c.pts.map((p) => ({ x: ox + (p[0] - minX) * s, y: oy + (p[1] - minY) * s }))
                g.strokeStyle = 'rgba(43,33,24,0.6)'
                g.lineWidth = 1.5
                for (const [a, b] of c.lines) {
                    g.beginPath()
                    g.moveTo(P[a].x, P[a].y)
                    g.lineTo(P[b].x, P[b].y)
                    g.stroke()
                }
                P.forEach((p, i) => {
                    const done = i < next
                    g.fillStyle = done ? '#c9961e' : i === next ? '#a3342c' : '#2b2118'
                    g.beginPath()
                    g.arc(p.x, p.y, i === next ? 4 : 3, 0, Math.PI * 2)
                    g.fill()
                    text(g, String(i + 1), p.x + 8, p.y - 7, 10, done ? '#8a6d3a' : '#2b2118', 'center', 'bold', 'rgba(234,223,192,0.9)')
                })
                text(g, `next: star ${Math.min(next + 1, c.pts.length)}`, chart.x + chart.w / 2, chart.y + chart.h - 10, 11, '#6a4a2a', 'center', 'italic')
                // tally
                text(g, `✓ ${right}   ✗ ${wrong}`, 16, H - 14, 14, '#e8dcc0', 'left', 'bold')
            },
            peek: () => ({ stars, next, gap }), // TEMP-PEEK
            hud: () => ({ left: Math.max(0, left), total }),
            down(x, y) {
                const s = nearest(x, y, hitR)
                cursor = s ? stars.indexOf(s) : cursor
                click(s)
            },
            key(e) {
                const dirs: Record<string, number[]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
                const d = dirs[e.key]
                if (d) {
                    if (cursor < 0) {
                        cursor = stars.reduce((bi, s, i) => (dist(s.x, s.y, W / 2, H / 2) < dist(stars[bi].x, stars[bi].y, W / 2, H / 2) ? i : bi), 0)
                        return true
                    }
                    const c = stars[cursor]
                    let best = -1
                    let bs = Infinity
                    stars.forEach((s, i) => {
                        if (i === cursor) return
                        const dx = s.x - c.x
                        const dy = s.y - c.y
                        const along = dx * d[0] + dy * d[1]
                        if (along <= 2) return
                        const side = Math.abs(dx * d[1] - dy * d[0])
                        const sc = along + side * 2.2
                        if (sc < bs) {
                            bs = sc
                            best = i
                        }
                    })
                    if (best >= 0) cursor = best
                    return true
                }
                if (e.key === ' ' || e.key === 'Enter') {
                    if (!e.repeat && cursor >= 0) click(stars[cursor])
                    return true
                }
                return false
            },
        }
    },
}
