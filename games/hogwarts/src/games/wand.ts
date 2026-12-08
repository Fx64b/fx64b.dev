/* Wandwork (Charms, Defence, Flying): trace a wand movement through its
   numbered points. Score from how close the trail keeps to the path, how
   many points are reached and how fast. */
import type { Game, GameDef, Kit } from './index'
import { clamp, dist, lerp, paper, rgba, shuffle, sparkle, text } from './index'

interface Shape {
    name: string
    min: number
    subj: string[]
    lin?: boolean
    pts?: number[]
    gen?: () => number[]
}
interface Pt {
    x: number
    y: number
}

const SHAPES: Shape[] = [
    {
        name: 'Swish and flick',
        min: 1,
        subj: ['charms'],
        pts: [-0.95, -0.55, -0.72, 0.22, -0.3, 0.6, 0.15, 0.5, 0.42, 0.12, 0.3, -0.18, 0.1, 0.02, 0.28, 0.24, 0.62, -0.18, 0.95, -0.72],
    },
    {
        name: 'The gentle wave',
        min: 1,
        subj: ['charms'],
        gen: () => {
            const a: number[] = []
            for (let i = 0; i <= 10; i++) a.push(-0.95 + i * 0.19, 0.55 * Math.sin((i / 10) * Math.PI * 3))
            return a
        },
    },
    {
        name: 'The inward spiral',
        min: 2,
        subj: ['charms', 'defence'],
        gen: () => {
            const a: number[] = []
            for (let i = 0; i <= 26; i++) {
                const t = i / 26
                const ang = -Math.PI / 2 + t * Math.PI * 4.1
                const r = 1 - t * 0.78
                a.push(Math.cos(ang) * r * 0.75, Math.sin(ang) * r)
            }
            return a
        },
    },
    {
        name: 'The five-pointed star',
        min: 3,
        subj: ['charms', 'defence'],
        lin: true,
        gen: () => {
            const v = [0, 1, 2, 3, 4].map((k) => {
                const a = -Math.PI / 2 + (k * Math.PI * 2) / 5
                return [Math.cos(a) * 0.72, Math.sin(a) * 0.98 + 0.1]
            })
            const o = [0, 2, 4, 1, 3]
            const a: number[] = []
            for (const i of o) a.push(v[i][0], v[i][1])
            a.push(lerp(v[3][0], v[0][0], 0.82), lerp(v[3][1], v[0][1], 0.82))
            return a
        },
    },
    {
        name: 'The looping curl',
        min: 4,
        subj: ['charms'],
        pts: [-0.95, 0.55, -0.35, 0.45, 0.1, 0.0, 0.12, -0.55, -0.22, -0.72, -0.42, -0.35, -0.12, 0.08, 0.4, 0.4, 0.95, 0.15],
    },
    {
        name: 'The shield arc',
        min: 1,
        subj: ['defence'],
        pts: [-0.95, 0.6, -0.75, -0.2, -0.3, -0.72, 0.3, -0.72, 0.75, -0.2, 0.95, 0.6],
    },
    {
        name: 'The lightning zigzag',
        min: 1,
        subj: ['defence'],
        lin: true,
        pts: [-0.95, -0.55, -0.55, 0.5, -0.15, -0.5, 0.25, 0.55, 0.62, -0.5, 0.95, 0.4],
    },
    {
        name: 'Circle and jab',
        min: 2,
        subj: ['defence'],
        pts: [0, -0.82, 0.55, -0.55, 0.72, 0.08, 0.42, 0.6, -0.15, 0.72, -0.6, 0.38, -0.66, -0.2, -0.35, -0.55, -0.05, -0.3, 0.45, 0.12, 0.95, 0.6],
    },
    {
        name: 'Dive and climb',
        min: 1,
        subj: ['flying'],
        pts: [-0.95, -0.7, -0.6, -0.15, -0.22, 0.55, 0.15, 0.62, 0.5, 0.05, 0.95, -0.65],
    },
    {
        name: 'The slalom',
        min: 1,
        subj: ['flying'],
        gen: () => {
            const a: number[] = []
            for (let i = 0; i <= 8; i++) a.push(-0.95 + i * 0.2375, i % 2 ? 0.55 : -0.55)
            return a
        },
    },
    {
        name: 'Loop-the-loop',
        min: 1,
        subj: ['flying'],
        pts: [-0.95, 0.55, -0.42, 0.42, 0.05, 0.0, 0.1, -0.55, -0.25, -0.72, -0.42, -0.35, -0.12, 0.08, 0.4, 0.38, 0.95, 0.2],
    },
    {
        name: 'The corkscrew',
        min: 3,
        subj: ['flying'],
        gen: () => {
            const a: number[] = []
            for (let i = 0; i <= 24; i++) {
                const t = i / 24
                const ang = t * Math.PI * 5
                a.push(-0.9 + t * 1.8 + Math.sin(ang) * 0.18, Math.cos(ang) * 0.55)
            }
            return a
        },
    },
]

const TRAIL: Record<string, string> = { charms: '#e0a92e', defence: '#d2523c', flying: '#3d93c9' }

function catmull(P: Pt[], steps: number): Pt[] {
    const out: Pt[] = []
    for (let i = 0; i < P.length - 1; i++) {
        const p0 = P[Math.max(0, i - 1)]
        const p1 = P[i]
        const p2 = P[i + 1]
        const p3 = P[Math.min(P.length - 1, i + 2)]
        for (let s = 0; s < steps; s++) {
            const t = s / steps
            const t2 = t * t
            const t3 = t2 * t
            const f = (a: number, b: number, c: number, d: number) =>
                0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) })
        }
    }
    out.push(P[P.length - 1])
    return out
}
function segDist(p: Pt, a: Pt, b: Pt) {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const l = dx * dx + dy * dy
    const t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l) : 0
    return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

interface Move {
    sh: Shape
    dense: Pt[]
    way: Pt[]
    wi: number[]
    next: number
    el: number
    limit: number
    tracing: boolean
    q: number
    qw: number
    lifts: number
    score: number
}

function build(sh: Shape, N: number, cx: number, cy: number, sx: number, sy: number) {
    const raw = sh.gen ? sh.gen() : sh.pts
    const P: Pt[] = []
    for (let i = 0; i < raw.length; i += 2) P.push({ x: cx + raw[i] * sx, y: cy + raw[i + 1] * sy })
    let way: Pt[]
    let dense: Pt[]
    if (sh.lin) {
        way = P.slice()
        while (way.length < N) {
            let bi = 0
            let bl = 0
            for (let i = 0; i < way.length - 1; i++) {
                const l = dist(way[i].x, way[i].y, way[i + 1].x, way[i + 1].y)
                if (l > bl) {
                    bl = l
                    bi = i
                }
            }
            way.splice(bi + 1, 0, { x: (way[bi].x + way[bi + 1].x) / 2, y: (way[bi].y + way[bi + 1].y) / 2 })
        }
        dense = []
        for (let i = 0; i < way.length - 1; i++) {
            const a = way[i]
            const b = way[i + 1]
            const n = Math.max(2, Math.ceil(dist(a.x, a.y, b.x, b.y) / 6))
            for (let s = 0; s < n; s++) dense.push({ x: lerp(a.x, b.x, s / n), y: lerp(a.y, b.y, s / n) })
        }
        dense.push(way[way.length - 1])
    } else {
        dense = catmull(P, 14)
        const cum = [0]
        for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i].x, dense[i].y, dense[i - 1].x, dense[i - 1].y))
        const total = cum[cum.length - 1]
        way = []
        let j = 0
        for (let k = 0; k < N; k++) {
            const target = (k / (N - 1)) * total
            while (j < cum.length - 2 && cum[j + 1] < target) j++
            const f = clamp((target - cum[j]) / Math.max(0.001, cum[j + 1] - cum[j]))
            way.push({ x: lerp(dense[j].x, dense[j + 1].x, f), y: lerp(dense[j].y, dense[j + 1].y, f) })
        }
    }
    const wi: number[] = []
    let from = 0
    for (const w of way) {
        let best = from
        let bd = Infinity
        for (let i = from; i < dense.length; i++) {
            const d = dist(w.x, w.y, dense[i].x, dense[i].y)
            if (d < bd) {
                bd = d
                best = i
            }
            if (d > bd + 60) break
        }
        wi.push(best)
        from = best
    }
    return { dense, way, wi }
}

export const WAND: GameDef = {
    name: 'Wandwork',
    teacher: (o) =>
        o.subj === 'flying'
            ? 'Grip the broom firmly, and follow the hoops. Do not look down.'
            : o.subj === 'defence'
              ? 'A spell is only as good as the movement behind it. Again, and sharper!'
              : 'Swish and flick! Mind the wrist, and do not rush.',
    how: (o) =>
        o.subj === 'flying'
            ? 'Fly through the numbered hoops in order: press on hoop 1 and drag through the others without letting go.'
            : 'Trace the wand movement: press on point 1 and drag through the numbered points in order, close to the line.',
    keys: 'Mouse or touch: drag. Keyboard: hold the arrow keys to move the wand from point 1.',
    size: (_o, portrait) => (portrait ? [440, 520] : [640, 420]),
    make(k: Kit): Game {
        const { o, W, H, fx } = k
        const subj = o.subj === 'flying' || o.subj === 'defence' ? o.subj : 'charms'
        const count = o.year >= 3 || o.exam ? 3 : 2
        const pool = shuffle(SHAPES.filter((s) => s.subj.includes(subj) && s.min <= o.year))
        const list: Shape[] = []
        for (let i = 0; i < count; i++) list.push(pool[i % pool.length])
        const N = clamp(5 + Math.round(o.year * 0.8) + (o.exam ? 1 : 0), 6, 12)
        const R = 19 + 12 * k.ease
        const tol = 7 + 12 * k.ease
        const wobA = o.tired ? 5 + 3 * k.hard : 0
        const col = TRAIL[subj]
        const guideA = lerp(0.5, 0.2, k.hard)

        const scores: number[] = []
        let mi = 0
        let cur: Move
        let phase: 'trace' | 'gap' = 'trace'
        let gapT = 0
        let trail: { x: number; y: number; t: number; b: boolean }[] = []
        let tip: Pt | null = null
        let lastP: Pt | null = null
        let hint = 0
        const keys = new Set<string>()

        function start(i: number) {
            const sh = list[i]
            const b = k.portrait ? build(sh, N, W / 2, H / 2 + 10, W * 0.42, H * 0.3) : build(sh, N, W / 2, H / 2 + 14, W * 0.36, H * 0.34)
            const n = b.way.length
            cur = {
                sh,
                ...b,
                next: 0,
                el: 0,
                limit: (n * (0.8 + 0.8 * k.ease) + 2) * (o.exam ? 1.15 : 1),
                tracing: false,
                q: 0,
                qw: 0,
                lifts: 0,
                score: 0,
            }
            trail = []
            lastP = null
            phase = 'trace'
            k.status(`Movement ${i + 1} of ${count}: ${sh.name}`)
        }
        function wob(): Pt {
            if (!wobA) return { x: 0, y: 0 }
            const t = k.now()
            return {
                x: (Math.sin(t * 7.3) + 0.6 * Math.sin(t * 13.1 + 1.7)) * wobA * 0.7,
                y: (Math.cos(t * 6.1 + 0.4) + 0.6 * Math.sin(t * 11.7)) * wobA * 0.7,
            }
        }
        function light(j: number) {
            const w = cur.way[j]
            fx.burst(w.x, w.y, col, 12, 90)
            cur.next = j + 1
            if (cur.next >= cur.way.length) finish()
        }
        function finish() {
            const n = cur.way.length
            const c = cur.next / n
            const a = cur.qw > 0 ? cur.q / cur.qw : 0
            const sp = clamp((1 - cur.el / cur.limit) * 1.25)
            cur.score = clamp(100 * c * (0.62 * a + 0.38 * sp) - cur.lifts * 3, 0, 100)
            scores.push(cur.score)
            cur.tracing = false
            phase = 'gap'
            gapT = 1.2
            const s = cur.score
            const w = s >= 85 ? 'Perfect!' : s >= 70 ? 'Well done!' : s >= 50 ? 'Not bad' : c < 1 ? 'Too slow...' : 'Wobbly...'
            fx.pop(W / 2, 46, w, '#2b2118', 24)
            if (c >= 1) for (const p of cur.way) fx.burst(p.x, p.y, col, 5, 60)
        }
        function press(x: number, y: number) {
            if (phase !== 'trace' || cur.tracing) return
            const n = cur.next
            const near = (j: number) => j >= 0 && j < cur.way.length && dist(x, y, cur.way[j].x, cur.way[j].y) <= R * 1.4
            if (near(n === 0 ? 0 : n - 1) || (n > 0 && near(n))) {
                cur.tracing = true
                lastP = null
                trail.push({ x, y, t: k.now(), b: true })
                if (n === 0) light(0)
            } else {
                hint = 1.2
            }
        }
        function moveTo(x: number, y: number) {
            tip = { x, y }
            if (phase !== 'trace' || !cur.tracing) return
            const w = wob()
            const p = { x: x + w.x, y: y + w.y }
            trail.push({ x: p.x, y: p.y, t: k.now(), b: false })
            const a = Math.max(0, cur.wi[Math.max(0, cur.next - 1)] - 4)
            const b = Math.min(cur.dense.length - 1, cur.wi[Math.min(cur.way.length - 1, cur.next)] + 4)
            let d = Infinity
            for (let i = a; i < b; i++) d = Math.min(d, segDist(p, cur.dense[i], cur.dense[i + 1]))
            if (!isFinite(d)) d = dist(p.x, p.y, cur.way[cur.next].x, cur.way[cur.next].y)
            const q = d <= tol ? 1 : Math.max(0, 1 - (d - tol) / (tol * 1.2))
            const len = lastP ? Math.min(40, dist(p.x, p.y, lastP.x, lastP.y)) : 0
            lastP = p
            cur.q += q * len
            cur.qw += len
            const nw = cur.way[cur.next]
            if (nw && dist(p.x, p.y, nw.x, nw.y) <= R) light(cur.next)
        }
        function release() {
            if (phase === 'trace' && cur.tracing) {
                cur.tracing = false
                if (cur.next > 0 && cur.next < cur.way.length) cur.lifts++
            }
        }

        start(0)

        const dirKey = (key: string) =>
            ({ ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, a: 1, d: 1, w: 1, s: 1 })[key] ? key : ''

        return {
            update(dt) {
                hint = Math.max(0, hint - dt)
                if (phase === 'gap') {
                    gapT -= dt
                    if (gapT <= 0) {
                        mi++
                        if (mi >= count) {
                            const avg = scores.reduce((s, v) => s + v, 0) / scores.length
                            k.end(avg, avg >= 80 ? 'Beautifully cast!' : avg >= 55 ? 'Well done!' : 'Done')
                        } else start(mi)
                    }
                    return
                }
                cur.el += dt
                if (keys.size) {
                    let dx = 0
                    let dy = 0
                    if (keys.has('ArrowLeft') || keys.has('a')) dx--
                    if (keys.has('ArrowRight') || keys.has('d')) dx++
                    if (keys.has('ArrowUp') || keys.has('w')) dy--
                    if (keys.has('ArrowDown') || keys.has('s')) dy++
                    if (dx || dy) {
                        if (!cur.tracing) {
                            const from = cur.way[Math.max(0, cur.next - 1)]
                            press(from.x, from.y)
                            tip = { x: from.x, y: from.y }
                        }
                        const l = Math.hypot(dx, dy)
                        const sp = 210
                        const t = tip || cur.way[0]
                        moveTo(clamp(t.x + (dx / l) * sp * dt, 0, W), clamp(t.y + (dy / l) * sp * dt, 0, H))
                    }
                }
                if (cur.el >= cur.limit) finish()
            },
            draw(g) {
                paper(g, W, H)
                text(g, cur.sh.name, W / 2, 30, 17, 'rgba(43,33,24,0.75)', 'center', 'italic')
                const n = cur.way.length
                const done = phase === 'gap'
                // the guide path
                g.lineCap = 'round'
                g.lineJoin = 'round'
                g.strokeStyle = `rgba(43,33,24,${guideA})`
                g.lineWidth = 3
                g.setLineDash([1, 7])
                g.beginPath()
                cur.dense.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
                g.stroke()
                g.setLineDash([])
                // the part already traced
                const upto = done && cur.next >= n ? cur.dense.length - 1 : cur.wi[Math.max(0, cur.next - 1)]
                if (cur.next > 1 || done) {
                    g.strokeStyle = rgba(col, 0.55)
                    g.lineWidth = 4
                    g.beginPath()
                    for (let i = 0; i <= upto; i++) i ? g.lineTo(cur.dense[i].x, cur.dense[i].y) : g.moveTo(cur.dense[0].x, cur.dense[0].y)
                    g.stroke()
                }
                // the trail
                const now = k.now()
                trail = trail.filter((p) => now - p.t < 1.3)
                for (let i = 1; i < trail.length; i++) {
                    const p = trail[i]
                    if (p.b) continue
                    const q = trail[i - 1]
                    const a = clamp(1 - (now - p.t) / 1.3)
                    g.strokeStyle = rgba(col, 0.25 * a)
                    g.lineWidth = 11
                    g.beginPath()
                    g.moveTo(q.x, q.y)
                    g.lineTo(p.x, p.y)
                    g.stroke()
                    g.strokeStyle = `rgba(255,246,214,${0.9 * a})`
                    g.lineWidth = 3
                    g.stroke()
                }
                // the points
                const pulse = Math.sin(now * 6) * 0.5 + 0.5
                for (let j = n - 1; j >= 0; j--) {
                    const p = cur.way[j]
                    const lit = j < cur.next
                    const nx = j === cur.next && !done
                    if (o.subj === 'flying') {
                        g.lineWidth = 4
                        g.strokeStyle = lit ? col : nx ? '#b8860b' : 'rgba(43,33,24,0.7)'
                        g.beginPath()
                        g.ellipse(p.x, p.y, 13 + (nx ? pulse * 2 : 0), 17 + (nx ? pulse * 2 : 0), 0, 0, Math.PI * 2)
                        g.stroke()
                        if (lit) {
                            g.fillStyle = rgba(col, 0.25)
                            g.fill()
                        }
                    } else {
                        if (nx) {
                            g.strokeStyle = `rgba(201,150,30,${0.5 + pulse * 0.5})`
                            g.lineWidth = 3
                            g.beginPath()
                            g.arc(p.x, p.y, 15 + pulse * 3, 0, Math.PI * 2)
                            g.stroke()
                        }
                        g.fillStyle = lit ? '#f0c64a' : '#f6efd9'
                        g.strokeStyle = '#2b2118'
                        g.lineWidth = 2
                        g.beginPath()
                        g.arc(p.x, p.y, 11, 0, Math.PI * 2)
                        g.fill()
                        g.stroke()
                    }
                    text(g, String(j + 1), p.x, p.y + 1, 13, '#2b2118', 'center', 'bold')
                    if (lit && !done) sparkle(g, p.x + 9, p.y - 10, 1.4, '#c9961e')
                }
                // hint
                if (!cur.tracing && !done) {
                    const s = cur.next === 0 ? 0 : cur.next - 1
                    const p = cur.way[s]
                    const a = hint > 0 ? 1 : cur.next === 0 && cur.el > 0.6 ? 0.55 + pulse * 0.45 : 0
                    if (a) {
                        g.globalAlpha = a
                        text(g, cur.next === 0 ? 'Start here' : 'Go on from ' + (s + 1), p.x, p.y - 28, 14, '#8a2a20', 'center', 'bold', 'rgba(250,244,226,0.9)')
                        g.globalAlpha = 1
                    }
                }
                // the wand
                if (tip && !done) {
                    const w = cur.tracing ? wob() : { x: 0, y: 0 }
                    const x = tip.x + w.x
                    const y = tip.y + w.y
                    if (o.subj === 'flying') {
                        g.strokeStyle = '#6b4423'
                        g.lineWidth = 4
                        g.beginPath()
                        g.moveTo(x - 4, y - 3)
                        g.lineTo(x + 26, y + 18)
                        g.stroke()
                        g.fillStyle = '#c9a04a'
                        g.beginPath()
                        g.moveTo(x + 24, y + 14)
                        g.lineTo(x + 42, y + 18)
                        g.lineTo(x + 36, y + 30)
                        g.closePath()
                        g.fill()
                    } else {
                        g.strokeStyle = '#3b2414'
                        g.lineWidth = 5
                        g.beginPath()
                        g.moveTo(x + 20, y + 26)
                        g.lineTo(x + 36, y + 46)
                        g.stroke()
                        g.strokeStyle = '#7a4a26'
                        g.lineWidth = 3
                        g.beginPath()
                        g.moveTo(x, y)
                        g.lineTo(x + 22, y + 28)
                        g.stroke()
                    }
                    if (cur.tracing) sparkle(g, x, y, 2, '#fff2c0')
                }
                // the motif: a feather rises as you go (charms)
                const prog = cur.next / n
                if (o.subj === 'charms') {
                    const fy = lerp(H - 40, H - 120, prog) + Math.sin(now * 2) * 4
                    const fxp = W - 60 + Math.sin(now * 1.3) * 6
                    g.save()
                    g.translate(fxp, fy)
                    g.rotate(-0.6 + Math.sin(now * 1.7) * 0.15)
                    g.fillStyle = '#f7f2e4'
                    g.strokeStyle = '#2b2118'
                    g.lineWidth = 1.5
                    g.beginPath()
                    g.ellipse(0, 0, 26, 7, 0, 0, Math.PI * 2)
                    g.fill()
                    g.stroke()
                    g.beginPath()
                    g.moveTo(-30, 0)
                    g.lineTo(24, 0)
                    g.stroke()
                    g.restore()
                } else if (o.subj === 'defence') {
                    g.globalAlpha = 0.3 + prog * 0.7
                    g.fillStyle = rgba('#5a88c8', 0.35 + prog * 0.4)
                    g.strokeStyle = '#2b2118'
                    g.lineWidth = 2
                    g.beginPath()
                    g.moveTo(W - 60, H - 110)
                    g.lineTo(W - 30, H - 98)
                    g.quadraticCurveTo(W - 32, H - 52, W - 60, H - 36)
                    g.quadraticCurveTo(W - 88, H - 52, W - 90, H - 98)
                    g.closePath()
                    g.fill()
                    g.stroke()
                    g.globalAlpha = 1
                }
            },
            peek: () => ({ way: cur.way, next: cur.next, phase, tracing: cur.tracing }), // TEMP-PEEK
            hud: () => ({ left: Math.max(0, cur.limit - cur.el), total: cur.limit }),
            down: (x, y) => {
                tip = { x, y }
                press(x, y)
                if (cur.tracing) moveTo(x, y)
            },
            move: (x, y, pressed) => {
                if (pressed || !cur.tracing) tip = { x, y }
                if (pressed) moveTo(x, y)
            },
            up: () => release(),
            key: (e) => {
                const d = dirKey(e.key.length === 1 ? e.key.toLowerCase() : e.key)
                if (!d) return false
                keys.add(d)
                return true
            },
            keyup: (e) => {
                const d = dirKey(e.key.length === 1 ? e.key.toLowerCase() : e.key)
                if (d) keys.delete(d)
            },
        }
    },
}
