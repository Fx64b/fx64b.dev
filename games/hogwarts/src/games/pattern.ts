/* Pattern (Transfiguration, Ancient Runes): watch a sequence of symbols
   light up, then repeat it. It grows by one each round. The object in the
   middle changes a step with each round. Score from the longest correct
   sequence against a target for the year. */
import type { Game, GameDef, Kit } from './index'
import { clamp, lerp, mix, pick, rand, rgba, rr, shuffle, sparkle, text } from './index'

/* A glyph in a unit box: polylines (l), arcs (c: cx, cy, r, a0, a1) and dots (d). */
type Glyph = { l?: number[][]; c?: number[][]; d?: number[][] }
const ALCH: Glyph[] = [
    { c: [[0.5, 0.5, 0.36, 0, 6.29]], d: [[0.5, 0.5]] },
    {
        c: [
            [0.5, 0.5, 0.38, Math.PI * 0.6, Math.PI * 1.4],
            [0.68, 0.5, 0.3, Math.PI * 0.62, Math.PI * 1.38],
        ],
    },
    { l: [[0.5, 0.12, 0.85, 0.8, 0.15, 0.8, 0.5, 0.12], [0.26, 0.56, 0.74, 0.56]] },
    { l: [[0.15, 0.2, 0.85, 0.2, 0.5, 0.88, 0.15, 0.2]] },
    { c: [[0.5, 0.33, 0.22, 0, 6.29]], l: [[0.5, 0.55, 0.5, 0.92], [0.32, 0.74, 0.68, 0.74]] },
    {
        l: [
            (() => {
                const a: number[] = []
                for (let i = 0; i <= 30; i++) {
                    const t = i / 30
                    const ang = t * Math.PI * 4.2
                    const r = 0.04 + t * 0.36
                    a.push(0.5 + Math.cos(ang) * r, 0.5 + Math.sin(ang) * r)
                }
                return a
            })(),
        ],
    },
]

const RUNES: Glyph[] = [
    { l: [[0.35, 0.08, 0.35, 0.92], [0.35, 0.38, 0.7, 0.12], [0.35, 0.62, 0.7, 0.36]] },
    { l: [[0.3, 0.92, 0.3, 0.08, 0.7, 0.34, 0.7, 0.92]] },
    { l: [[0.35, 0.08, 0.35, 0.92], [0.35, 0.28, 0.7, 0.5, 0.35, 0.72]] },
    { l: [[0.35, 0.08, 0.35, 0.92], [0.35, 0.1, 0.7, 0.32], [0.35, 0.36, 0.7, 0.58]] },
    { l: [[0.35, 0.92, 0.35, 0.08, 0.7, 0.28, 0.35, 0.5, 0.7, 0.92]] },
    { l: [[0.68, 0.15, 0.32, 0.5, 0.68, 0.85]] },
    { l: [[0.5, 0.92, 0.5, 0.08], [0.22, 0.12, 0.5, 0.45, 0.78, 0.12]] },
    { l: [[0.2, 0.92, 0.72, 0.34, 0.5, 0.08, 0.28, 0.34, 0.8, 0.92]] },
    { l: [[0.66, 0.08, 0.34, 0.4, 0.66, 0.6, 0.34, 0.92]] },
    { l: [[0.5, 0.08, 0.5, 0.92], [0.2, 0.4, 0.5, 0.08, 0.8, 0.4]] },
]
const COLS = ['#3d6fb0', '#b0453d', '#3d8a52', '#a8801e', '#7a4aa0', '#2a8a8a']

function glyph(g: CanvasRenderingContext2D, gl: Glyph, x: number, y: number, s: number, col: string, w: number) {
    g.strokeStyle = col
    g.fillStyle = col
    g.lineWidth = w
    g.lineCap = 'square'
    g.lineJoin = 'miter'
    for (const l of gl.l || []) {
        g.beginPath()
        for (let i = 0; i < l.length; i += 2) {
            const px = x + (l[i] - 0.5) * s
            const py = y + (l[i + 1] - 0.5) * s
            i ? g.lineTo(px, py) : g.moveTo(px, py)
        }
        g.stroke()
    }
    for (const c of gl.c || []) {
        g.beginPath()
        g.arc(x + (c[0] - 0.5) * s, y + (c[1] - 0.5) * s, c[2] * s, c[3], c[4])
        g.stroke()
    }
    for (const d of gl.d || []) {
        g.fillRect(x + (d[0] - 0.5) * s - w, y + (d[1] - 0.5) * s - w, w * 2, w * 2)
    }
}

/* ---------- the transforming objects (p = 0 .. 1) ---------- */
function matchToNeedle(g: CanvasRenderingContext2D, x: number, y: number, p: number) {
    const len = 230
    const th = lerp(12, 4, p)
    const col = mix('#c8964a', '#c9ced8', p)
    const tip = lerp(0, 46, p)
    g.save()
    g.translate(x, y)
    g.rotate(-0.12)
    g.fillStyle = col
    g.strokeStyle = '#2b2118'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(-len / 2, -th / 2)
    g.lineTo(len / 2 - tip, -th / 2)
    g.lineTo(len / 2, 0)
    g.lineTo(len / 2 - tip, th / 2)
    g.lineTo(-len / 2, th / 2)
    g.closePath()
    g.fill()
    g.stroke()
    // the match head shrinks; the eye of the needle opens
    const hr = lerp(13, 0, clamp(p * 1.4))
    if (hr > 0.5) {
        g.fillStyle = '#b8322a'
        g.beginPath()
        g.ellipse(-len / 2, 0, hr * 1.25, hr, 0, 0, Math.PI * 2)
        g.fill()
        g.stroke()
    }
    if (p > 0.4) {
        g.globalAlpha = clamp((p - 0.4) * 2)
        g.fillStyle = '#eadfc0'
        g.beginPath()
        g.ellipse(-len / 2 + 16, 0, 7, 1.6, 0, 0, Math.PI * 2)
        g.fill()
        g.stroke()
        g.globalAlpha = 1
    }
    if (p > 0.6) {
        g.strokeStyle = rgba('#ffffff', (p - 0.6) * 2)
        g.lineWidth = 1.5
        g.beginPath()
        g.moveTo(-len / 2 + 30, -th / 4)
        g.lineTo(len / 2 - tip, -th / 4)
        g.stroke()
    }
    g.restore()
}
function beetleToButton(g: CanvasRenderingContext2D, x: number, y: number, p: number) {
    const rx = lerp(42, 52, p)
    const ry = lerp(56, 52, p)
    const col = mix('#3b2a18', '#efe4cf', p)
    g.strokeStyle = '#2b2118'
    g.lineWidth = 2.5
    // legs and feelers fade
    const leg = 1 - p
    if (leg > 0.02) {
        g.lineWidth = 3
        for (let i = 0; i < 3; i++) {
            const yy = y - 20 + i * 20
            for (const sd of [-1, 1]) {
                g.beginPath()
                g.moveTo(x + sd * rx * 0.8, yy)
                g.lineTo(x + sd * (rx + 22 * leg), yy - 8 + i * 8)
                g.lineTo(x + sd * (rx + 30 * leg), yy + 6 + i * 4)
                g.stroke()
            }
        }
        g.beginPath()
        g.moveTo(x - 10, y - ry + 6)
        g.quadraticCurveTo(x - 20, y - ry - 20 * leg, x - 30 * leg - 8, y - ry - 26 * leg)
        g.moveTo(x + 10, y - ry + 6)
        g.quadraticCurveTo(x + 20, y - ry - 20 * leg, x + 30 * leg + 8, y - ry - 26 * leg)
        g.stroke()
    }
    g.lineWidth = 2.5
    g.fillStyle = col
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    // the wing split fades; the rim and the holes appear
    if (p < 0.9) {
        g.strokeStyle = rgba('#120c06', 1 - p)
        g.beginPath()
        g.moveTo(x, y - ry + 14)
        g.lineTo(x, y + ry)
        g.stroke()
        g.fillStyle = rgba('#7a9a5a', 0.6 * (1 - p))
        g.fillRect(x - 18, y - 20, 6, 6)
        g.fillRect(x + 12, y - 4, 6, 6)
    }
    if (p > 0.3) {
        const a = clamp((p - 0.3) * 1.6)
        g.strokeStyle = rgba('#8a7a60', a)
        g.beginPath()
        g.arc(x, y, rx * 0.72, 0, Math.PI * 2)
        g.stroke()
        g.fillStyle = rgba('#5a4a36', a)
        for (const [dx, dy] of [
            [-10, -10],
            [10, -10],
            [-10, 10],
            [10, 10],
        ]) {
            g.beginPath()
            g.arc(x + dx, y + dy, 5, 0, Math.PI * 2)
            g.fill()
        }
    }
}
function hogToCushion(g: CanvasRenderingContext2D, x: number, y: number, p: number) {
    const col = mix('#7a5a3a', '#b2303a', p)
    g.lineWidth = 2.5
    // spikes turn into pins
    for (let i = 0; i < 15; i++) {
        const a = Math.PI + (i / 14) * Math.PI
        const bx = x + Math.cos(a) * 62
        const by = y + 24 + Math.sin(a) * 50
        const l = lerp(28, 22, p)
        const ex = bx + Math.cos(a + lerp(0.5, 0, p)) * l
        const ey = by + Math.sin(a + lerp(0.5, 0, p)) * l
        g.strokeStyle = mix('#4a3420', '#b9bec8', p)
        g.beginPath()
        g.moveTo(bx, by)
        g.lineTo(ex, ey)
        g.stroke()
        if (p > 0.35) {
            g.fillStyle = rgba(COLS[i % COLS.length], clamp((p - 0.35) * 2))
            g.beginPath()
            g.arc(ex, ey, 4, 0, Math.PI * 2)
            g.fill()
        }
    }
    g.fillStyle = col
    g.strokeStyle = '#2b2118'
    g.beginPath()
    g.ellipse(x, y + 24, 68, 52, 0, Math.PI, Math.PI * 2)
    g.lineTo(x + 68, y + 30)
    g.lineTo(x - 68, y + 30)
    g.closePath()
    g.fill()
    g.stroke()
    // the face fades
    if (p < 0.9) {
        const a = 1 - p
        g.fillStyle = rgba('#c9a07a', a)
        g.beginPath()
        g.ellipse(x + 66, y + 14, 16, 12, -0.3, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = rgba('#120c06', a)
        g.fillRect(x + 62, y + 6, 4, 4)
        g.fillRect(x + 79, y + 12, 5, 5)
    }
    // the cushion base appears
    g.fillStyle = mix('#5a4028', '#c8a040', p)
    g.fillRect(x - 74, y + 30, 148, lerp(6, 14, p))
    g.strokeRect(x - 74, y + 30, 148, lerp(6, 14, p))
}
function runeStone(g: CanvasRenderingContext2D, x: number, y: number, p: number, gl: Glyph[]) {
    g.fillStyle = '#7d7a72'
    g.strokeStyle = '#2b2118'
    g.lineWidth = 2.5
    g.beginPath()
    g.moveTo(x - 70, y + 70)
    g.lineTo(x - 78, y - 40)
    g.quadraticCurveTo(x, y - 86, x + 78, y - 40)
    g.lineTo(x + 70, y + 70)
    g.closePath()
    g.fill()
    g.stroke()
    const total = 12
    const lit = Math.floor(p * total + 0.001)
    for (let i = 0; i < total; i++) {
        const r = Math.floor(i / 4)
        const c = i % 4
        const gx = x - 45 + c * 30
        const gy = y - 30 + r * 34
        const on = i < lit
        glyph(g, gl[(i * 7 + 3) % gl.length], gx, gy, 24, on ? '#f3c94a' : 'rgba(40,36,30,0.55)', on ? 2.5 : 2)
    }
}

export const PATTERN: GameDef = {
    name: 'Pattern',
    teacher: (o) =>
        o.subj === 'runes'
            ? 'Runes must be read in their true order, or they say nothing at all.'
            : 'Transfiguration is precise work. Watch carefully, then repeat it exactly.',
    how: () => 'Watch the symbols light up one by one, then repeat the same order. One more symbol is added each round.',
    keys: 'Mouse or touch: click the symbols. Keys: 1-6.',
    size: (_o, portrait) => (portrait ? [420, 560] : [640, 420]),
    make(k: Kit): Game {
        const { o, W, H, fx } = k
        const runes = o.subj === 'runes'
        const glyphs = runes ? shuffle(RUNES.slice()).slice(0, 6) : shuffle(ALCH.slice())
        const cols = shuffle(COLS.slice())
        const target = Math.round(clamp(6.5 + (o.year - 1) * 0.45 - (k.ease - 0.4) * 3, 4, 10))
        const total = o.exam ? 48 : 40
        const on = clamp(0.62 - k.hard * 0.22 + k.ease * 0.12, 0.35, 0.75)
        const gap = on * 0.4
        const morphs = ['needle', 'button', 'cushion'].filter((_, i) => o.year >= [1, 2, 3][i])
        const morph = runes ? 'stone' : morphs[Math.min(morphs.length - 1, Math.floor(Math.random() * morphs.length))]
        const names: Record<string, string> = {
            needle: 'a matchstick into a needle',
            button: 'a beetle into a button',
            cushion: 'a hedgehog into a pincushion',
            stone: 'waking the runestone',
        }

        const seq: number[] = []
        const addOne = () => {
            let r: number
            do r = Math.floor(Math.random() * 6)
            while (seq.length >= 2 && seq[seq.length - 1] === r && seq[seq.length - 2] === r)
            seq.push(r)
        }
        for (let i = 0; i < 2 + (o.year >= 4 ? 1 : 0); i++) addOne()

        let state: 'pause' | 'show' | 'input' | 'over' = 'pause'
        let st = 1.0
        let idx = 0
        let inIdx = 0
        let best = 0
        let lives = o.exam ? 1 : 2
        let left = total
        let shake = 0
        let shown = 0 // the morph as drawn (eases towards best / target)
        const flash = [0, 0, 0, 0, 0, 0]
        const wrongF = [0, 0, 0, 0, 0, 0]

        const tc = k.portrait ? 2 : 3
        const tileW = k.portrait ? 170 : 150
        const tileH = k.portrait ? 96 : 84
        const tiles = [0, 1, 2, 3, 4, 5].map((i) => ({
            x: (W - (tileW * tc + 14 * (tc - 1))) / 2 + (i % tc) * (tileW + 14),
            y: 228 + Math.floor(i / tc) * (tileH + 10),
        }))
        const status = () =>
            k.status(
                state === 'show'
                    ? `Watch... (${seq.length} symbols)`
                    : state === 'input'
                      ? `Your turn: ${inIdx} of ${seq.length}`
                      : `Best ${best} of ${target}` + (o.exam ? '' : lives > 1 ? '' : ' · last chance')
            )

        function finish(word?: string) {
            if (state === 'over') return
            state = 'over'
            const score = 100 * clamp(best / target)
            setTimeout(() => k.end(score, word || (score >= 100 ? 'Transformed!' : score >= 60 ? 'Nearly there' : 'Not quite')), 500)
        }
        function press(i: number) {
            if (state !== 'input' || i < 0 || i > 5) return
            const t = tiles[i]
            if (seq[inIdx] === i) {
                flash[i] = 1
                inIdx++
                best = Math.max(best, inIdx)
                fx.burst(t.x + tileW / 2, t.y + tileH / 2, cols[i], 8, 70)
                if (inIdx >= seq.length) {
                    fx.burst(W / 2, 110, '#f3d36b', 24, 140)
                    fx.pop(W / 2, 200, pick(['Well done!', 'Exactly!', 'Good!']), '#2b5a2a', 18)
                    if (best >= target) {
                        finish('Transformed!')
                        return
                    }
                    addOne()
                    state = 'pause'
                    st = 1.0
                }
            } else {
                wrongF[i] = 1
                shake = 0.4
                lives--
                fx.pop(t.x + tileW / 2, t.y + 10, 'Wrong!', '#8a2a20', 18)
                fx.smoke(W / 2, 140, 8, '#8a8070')
                if (lives <= 0) {
                    finish()
                    return
                }
                fx.pop(W / 2, 200, 'Watch again...', '#2b2118', 16)
                state = 'pause'
                st = 1.3
            }
            status()
        }

        return {
            update(dt) {
                left -= dt
                shake = Math.max(0, shake - dt)
                for (let i = 0; i < 6; i++) {
                    flash[i] = Math.max(0, flash[i] - dt * 3)
                    wrongF[i] = Math.max(0, wrongF[i] - dt * 2)
                }
                const goal = clamp(best / target)
                if (shown < goal) {
                    shown = Math.min(goal, shown + dt * 0.6)
                    if (Math.random() < dt * 30) fx.burst(W / 2 + rand(-90, 90), 110 + rand(-40, 40), '#f3d36b', 1, 30)
                }
                if (left <= 0) {
                    left = 0
                    finish('Time!')
                    return
                }
                if (state === 'pause') {
                    st -= dt
                    if (st <= 0) {
                        state = 'show'
                        idx = 0
                        st = -0.15
                        status()
                    }
                } else if (state === 'show') {
                    const prev = st
                    st += dt
                    if (prev < 0 && st >= 0) flash[seq[idx]] = 1.6
                    if (st >= on + gap) {
                        idx++
                        st = 0
                        if (idx >= seq.length) {
                            state = 'input'
                            inIdx = 0
                            status()
                        } else flash[seq[idx]] = 1.6
                    }
                }
            },
            draw(g) {
                const t = k.now()
                g.fillStyle = runes ? '#2f2c30' : '#e7dab4'
                g.fillRect(0, 0, W, H)
                if (!runes) {
                    // a desk of parchment
                    g.fillStyle = '#d8c79a'
                    g.fillRect(0, 210, W, H - 210)
                    g.fillStyle = 'rgba(80,55,20,0.12)'
                    for (let i = 0; i < 60; i++) g.fillRect((i * 97) % W, 214 + ((i * 53) % 200), 2, 2)
                } else {
                    g.fillStyle = 'rgba(255,255,255,0.03)'
                    for (let i = 0; i < 80; i++) g.fillRect((i * 97) % W, (i * 61) % H, 3, 3)
                }
                // the object in the middle
                const sx = shake > 0 ? Math.sin(t * 70) * shake * 10 : 0
                const glow = g.createRadialGradient(W / 2, 110, 10, W / 2, 110, 150)
                glow.addColorStop(0, rgba('#f3d36b', 0.15 + shown * 0.3))
                glow.addColorStop(1, rgba('#f3d36b', 0))
                g.fillStyle = glow
                g.fillRect(W / 2 - 160, 0, 320, 220)
                g.save()
                g.translate(sx, 0)
                const bob = Math.sin(t * 2) * 3
                if (morph === 'needle') matchToNeedle(g, W / 2, 110 + bob, shown)
                else if (morph === 'button') beetleToButton(g, W / 2, 112 + bob, shown)
                else if (morph === 'cushion') hogToCushion(g, W / 2, 100 + bob, shown)
                else runeStone(g, W / 2, 112, shown, glyphs)
                g.restore()
                text(g, names[morph], W / 2, 18, 13, runes ? '#cfc6b0' : 'rgba(43,33,24,0.7)', 'center', 'italic')
                // progress dots towards the target
                for (let i = 0; i < target; i++) {
                    const x = W / 2 - ((target - 1) * 14) / 2 + i * 14
                    g.fillStyle = i < best ? '#d9a82e' : runes ? '#56524c' : 'rgba(43,33,24,0.25)'
                    g.fillRect(x - 4, 196, 8, 8)
                }
                // the tiles
                for (let i = 0; i < 6; i++) {
                    const p = tiles[i]
                    const f = clamp(flash[i])
                    const wf = wrongF[i]
                    const base = runes ? '#4a463f' : '#f3ead0'
                    g.fillStyle = wf > 0 ? mix(base, '#c0483a', wf) : mix(base, cols[i], f * 0.85)
                    rr(g, p.x, p.y, tileW, tileH, 8)
                    g.fill()
                    g.strokeStyle = f > 0.1 ? '#f3d36b' : runes ? '#24221f' : '#8a6d3a'
                    g.lineWidth = f > 0.1 ? 4 : 2
                    g.stroke()
                    const gc = f > 0.3 ? '#fff6d8' : runes ? '#d8cfb8' : cols[i]
                    glyph(g, glyphs[i], p.x + tileW / 2, p.y + tileH / 2, 54, gc, 4)
                    text(g, String(i + 1), p.x + 12, p.y + 13, 12, runes ? '#a8a090' : 'rgba(43,33,24,0.55)', 'center', 'bold')
                    if (f > 0.3) {
                        sparkle(g, p.x + tileW - 18, p.y + 16, 2, '#fff6d0')
                        sparkle(g, p.x + 22, p.y + tileH - 14, 1.5, '#fff6d0')
                    }
                }
                // what to do
                const msg = state === 'show' ? 'Watch...' : state === 'input' ? 'Your turn!' : ''
                if (msg) text(g, msg, W - 22, 18, 15, runes ? '#f3d36b' : '#7a3a20', 'right', 'bold')
                for (let i = 0; i < (o.exam ? 1 : 2); i++) {
                    g.fillStyle = i < lives ? '#c0483a' : runes ? '#56524c' : 'rgba(43,33,24,0.2)'
                    g.beginPath()
                    const hx = 24 + i * 22
                    g.arc(hx - 4, 16, 5, Math.PI, 0)
                    g.arc(hx + 4, 16, 5, Math.PI, 0)
                    g.lineTo(hx, 28)
                    g.closePath()
                    g.fill()
                }
            },
            peek: () => ({ state, seq, inIdx, best, target }), // TEMP-PEEK
            hud: () => ({ left: Math.max(0, left), total }),
            down(x, y) {
                for (let i = 0; i < 6; i++) {
                    const p = tiles[i]
                    if (x >= p.x && x <= p.x + tileW && y >= p.y && y <= p.y + tileH) press(i)
                }
            },
            key(e) {
                if (/^[1-6]$/.test(e.key)) {
                    if (!e.repeat) press(+e.key - 1)
                    return true
                }
                return false
            },
        }
    },
}
