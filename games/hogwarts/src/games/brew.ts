/* Brewing (Potions): follow the recipe card. Add the right ingredient from
   six jars, stir the right way the right number of times, and stop the
   heat needle in the green. Mistakes cloud the potion and cost points. */
import type { Game, GameDef, Kit } from './index'
import { el } from '../ui/dom'
import { clamp, mix, pick, rand, rgba, rr, shuffle, sparkle, text, wrap } from './index'

interface Ing {
    name: string
    col: string
}
const INGS: Ing[] = [
    { name: 'Powdered moonstone', col: '#d6dcea' },
    { name: 'Lacewing flies', col: '#7f9a3e' },
    { name: 'Porcupine quills', col: '#e3d3ae' },
    { name: 'Shredded boomslang skin', col: '#4d7a3a' },
    { name: 'Dried nettles', col: '#5e7f2b' },
    { name: 'Horned slugs', col: '#8a6a48' },
    { name: 'Ashwinder eggs', col: '#e0542c' },
    { name: 'Glowcap spores', col: '#cfe35a' },
    { name: 'Bottled mermaid sigh', col: '#62c0d8' },
    { name: 'Silver fern fronds', col: '#a9cbb9' },
    { name: 'Thunder-root shavings', col: '#c39340' },
    { name: 'Ground griffin feather', col: '#e7c98d' },
    { name: 'Starlit dew', col: '#b3b8ff' },
    { name: 'Owl-down fluff', col: '#efe7d6' },
    { name: 'Bitter wormwood', col: '#8d9b6e' },
    { name: 'Salamander ash', col: '#6b5c5c' },
    { name: 'Crushed snail shells', col: '#b9a27e' },
    { name: 'Pickled bat spleen', col: '#7a3a4a' },
]
const POTIONS = [
    { name: 'Cure for Boils', col: '#e07aa8', min: 1 },
    { name: 'Draught of Quiet Hiccups', col: '#8fd6c4', min: 1 },
    { name: 'Forgetfulness Potion', col: '#a3bce6', min: 1 },
    { name: 'Fizzing Wit Tonic', col: '#ecc543', min: 2 },
    { name: 'Swelling Solution', col: '#86b84d', min: 2 },
    { name: 'Calming Draught', col: '#b6a3e6', min: 3 },
    { name: 'Elixir of Moonlit Sleep', col: '#5a6ad0', min: 4 },
    { name: 'Wit-Sharpening Potion', col: '#d08a38', min: 4 },
    { name: 'Draught of Peace', col: '#dbe9f3', min: 5 },
    { name: 'Strengthening Solution', col: '#3aa58f', min: 5 },
    { name: 'Draught of the Steady Hand', col: '#e9a07a', min: 6 },
    { name: 'Felix Felicis', col: '#f2cc2e', min: 6 },
]
type Step =
    | { t: 'add'; ing: Ing; q: number; wrong: number; done: boolean }
    | { t: 'stir'; n: number; dir: 1 | -1; got: number; q: number; wrong: number; done: boolean }
    | { t: 'heat'; zone: number; w: number; q: number; tries: number; first: number; done: boolean }

const WATER = '#5d8ea6'
const MURK = '#5b5732'

export const BREW: GameDef = {
    name: 'Brewing',
    teacher: () => 'There will be no foolish wand-waving here. Read the recipe. Then read it again.',
    how: () => 'Follow the recipe card: add the right ingredient, stir the way it says, and stop the heat needle in the green.',
    keys: 'Mouse or touch: click the jars and buttons, or drag circles in the cauldron. Keys: 1-6 jars, ← → stir, Space heat.',
    size: (_o, portrait) => (portrait ? [420, 640] : [640, 420]),
    make(k: Kit): Game {
        const { o, W, H, fx, tools } = k
        const can = POTIONS.filter((p) => p.min <= o.year)
        const near = can.filter((p) => p.min >= o.year - 2)
        const potion = pick(near.length ? near : can)
        const n = clamp(4 + Math.floor((o.year - 1) / 2) + (o.exam ? 1 : 0), 4, 7)
        // step types: start with an ingredient, at least one stir and one heat, no heat twice in a row
        const types: ('add' | 'stir' | 'heat')[] = ['add']
        while (types.length < n) {
            const last = types[types.length - 1]
            const adds = types.filter((t) => t === 'add').length
            const opts: ('add' | 'stir' | 'heat')[] = []
            if (adds < 4 && last !== 'add') opts.push('add', 'add')
            if (last !== 'stir') opts.push('stir')
            if (last !== 'heat') opts.push('heat')
            types.push(pick(opts.length ? opts : ['stir']))
        }
        if (!types.includes('stir')) types[types.lastIndexOf('add') > 0 ? types.lastIndexOf('add') : 1] = 'stir'
        if (!types.includes('heat')) types[types.length - 1] = types[types.length - 2] === 'heat' ? 'stir' : 'heat'
        if (!types.includes('heat')) types[types.length - 1] = 'heat'
        const pool = shuffle(INGS.slice())
        let pi = 0
        const steps: Step[] = types.map((t) => {
            if (t === 'add') return { t, ing: pool[pi++], q: 1, wrong: 0, done: false }
            if (t === 'stir')
                return { t, n: 2 + Math.floor(Math.random() * (o.year >= 4 ? 4 : 3)), dir: Math.random() < 0.5 ? 1 : -1, got: 0, q: 1, wrong: 0, done: false }
            return { t, zone: rand(0.25, 0.75), w: 0.12 + 0.12 * k.ease, q: 0, tries: 0, first: -1, done: false }
        })
        const jars = shuffle(pool.slice(0, 6))
        const total = (n * (5.2 + 3 * k.ease) + 3) * (o.exam ? 1.15 : 1)
        const period = 2.2 - k.hard * 0.9 + k.ease * 0.6

        let si = 0
        let left = total
        let wait = 0
        let murk = 0
        let needle = 0.5
        let phase = Math.random() * 6
        let stopped = -1
        let spoon = 0
        let spoonV = 0
        let stirring = false
        let lastAng = 0
        let acc = 0
        let shake = 0
        const drops: { x: number; y: number; vy: number; col: string }[] = []
        const bubbles: { x: number; y: number; r: number; life: number }[] = []

        const P = k.portrait
        const cx = P ? W / 2 : 440
        const rimY = P ? 410 : 228
        const fireY = rimY + 176
        const card = P ? { x: 10, y: 10, w: W - 20, h: 236 } : { x: 14, y: 14, w: 204, h: 392 }
        const gauge = P ? { x: 40, y: 278, w: W - 80 } : { x: 278, y: 40, w: 330 }
        const bg = makeBg(W, H)

        const label = (s: Step) =>
            s.t === 'add'
                ? 'Add ' + s.ing.name.toLowerCase()
                : s.t === 'stir'
                  ? `Stir ${s.n} times ${s.dir > 0 ? 'clockwise' : 'anticlockwise'}`
                  : 'Keep the heat steady'
        const doneQ = () => steps.filter((s) => s.done).length
        const liquid = () => {
            const prog = doneQ() / n
            return mix(mix(WATER, potion.col, prog * 0.95), MURK, clamp(murk * 0.24))
        }

        function mistake(word: string, amount = 1) {
            murk += amount
            shake = 0.35
            fx.smoke(cx + rand(-40, 40), rimY - 10, 10)
            fx.pop(cx, rimY - 40, word, '#8a2a20', 18)
        }
        function good(word: string) {
            fx.burst(cx, rimY - 4, potion.col, 18, 120)
            fx.pop(cx, rimY - 40, word, '#2b5a2a', 18)
        }
        function nextStep() {
            steps[si].done = true
            si++
            stopped = -1
            if (si >= n) {
                const q = steps.reduce((a, s) => a + s.q, 0) / n
                const tf = clamp(left / total / 0.6)
                const score = 100 * q * (0.72 + 0.28 * tf)
                k.end(score, score >= 80 ? 'A perfect brew!' : score >= 55 ? 'It will do nicely' : 'A murky brew...')
                return
            }
            setTools()
        }
        function addJar(i: number) {
            const s = steps[si]
            if (wait > 0 || !s || s.t !== 'add') return
            const j = jars[i]
            drops.push({ x: cx + rand(-30, 30), y: rimY - 158, vy: 0, col: j.col })
            if (j === s.ing) {
                wait = 0.35
                good(s.wrong ? 'That is the one' : 'Good!')
                nextStep()
            } else {
                s.wrong++
                mistake('Wrong jar!')
                if (o.exam) {
                    s.q = 0
                    nextStep()
                } else {
                    s.q = Math.max(0.15, 1 - 0.4 * s.wrong)
                }
            }
        }
        function stir(dir: 1 | -1, fromDrag = false) {
            const s = steps[si]
            if (!fromDrag) spoonV += dir * Math.PI * 2 * 3
            if (wait > 0 || !s || s.t !== 'stir') return
            if (dir === s.dir) {
                s.got++
                fx.burst(cx + rand(-40, 40), rimY + rand(-4, 4), '#ffffff', 5, 50)
                if (s.got >= s.n) {
                    good('Smooth!')
                    nextStep()
                }
            } else {
                s.wrong++
                mistake('Other way!')
                if (o.exam) {
                    s.q = 0
                    nextStep()
                } else {
                    s.q = Math.max(0, 1 - 0.3 * s.wrong)
                }
            }
        }
        function heat() {
            const s = steps[si]
            if (wait > 0 || stopped >= 0 || !s || s.t !== 'heat') return
            const d = Math.abs(needle - s.zone)
            const q = d <= s.w / 2 ? 1 : clamp(1 - (d - s.w / 2) / 0.22)
            s.tries++
            stopped = needle
            if (q >= 1) good('Just right!')
            else mistake(needle > s.zone ? 'Too hot!' : 'Too cool!', 1 - q)
            if (q < 0.5 && s.tries === 1 && !o.exam) {
                s.first = q
                wait = 0.6
                fx.pop(cx, rimY - 66, 'Once more', '#2b2118', 15)
                return
            }
            s.q = s.first >= 0 ? (s.first + q) / 2 : q
            wait = 0.6
        }

        function setTools() {
            const s = steps[si]
            const hint = (t: string) => el('div', { class: 'mg-hint' }, t)
            if (s.t === 'add') {
                tools.replaceChildren(
                    el(
                        'div',
                        { class: 'mg-jars' },
                        jars.map((j, i) =>
                            k.btn([el('i', { class: 'mg-sw', style: { background: j.col } }), el('span', null, j.name), el('kbd', null, String(i + 1))], () => addJar(i))
                        )
                    )
                )
            } else if (s.t === 'stir') {
                tools.replaceChildren(
                    k.btn([el('kbd', null, '←'), ' ↺ Anticlockwise'], () => stir(-1)),
                    k.btn(['Clockwise ↻ ', el('kbd', null, '→')], () => stir(1)),
                    hint('or stir with your finger: draw circles inside the cauldron')
                )
            } else {
                tools.replaceChildren(k.btn(['Steady the flame! ', el('kbd', null, 'Space')], () => heat(), 'primary big'))
            }
            k.status(`Step ${si + 1} of ${n}: ${label(s)}`)
        }
        tools.style.minHeight = '86px'
        tools.style.alignContent = 'center'
        setTools()

        function drawCauldron(g: CanvasRenderingContext2D) {
            const sx = shake > 0 ? Math.sin(k.now() * 60) * shake * 8 : 0
            g.save()
            g.translate(sx, 0)
            // fire
            const t = k.now()
            for (let i = 0; i < 9; i++) {
                const x = cx - 64 + i * 16
                const h = 22 + Math.sin(t * 9 + i * 1.7) * 7 + (si < n && steps[si].t === 'heat' ? 10 : 0)
                g.fillStyle = i % 2 ? '#e8662a' : '#f1a83a'
                g.beginPath()
                g.moveTo(x - 9, fireY)
                g.quadraticCurveTo(x - 4, fireY - h * 0.6, x, fireY - h)
                g.quadraticCurveTo(x + 4, fireY - h * 0.6, x + 9, fireY)
                g.fill()
            }
            g.fillStyle = '#4a3424'
            g.fillRect(cx - 80, fireY - 2, 160, 10)
            // body
            g.fillStyle = '#141418'
            g.fillRect(cx - 74, rimY + 120, 14, 32)
            g.fillRect(cx + 60, rimY + 120, 14, 32)
            const body = g.createRadialGradient(cx - 45, rimY + 50, 10, cx, rimY + 40, 150)
            body.addColorStop(0, '#55555e')
            body.addColorStop(1, '#141418')
            g.fillStyle = body
            g.beginPath()
            g.ellipse(cx, rimY, 110, 146, 0, 0, Math.PI)
            g.fill()
            g.strokeStyle = 'rgba(255,255,255,0.08)'
            g.lineWidth = 3
            g.beginPath()
            g.ellipse(cx, rimY, 96, 128, 0, Math.PI * 0.62, Math.PI * 0.85)
            g.stroke()
            // rim and potion
            g.fillStyle = '#26262c'
            g.beginPath()
            g.ellipse(cx, rimY, 104, 24, 0, 0, Math.PI * 2)
            g.fill()
            const lc = liquid()
            g.fillStyle = lc
            g.beginPath()
            g.ellipse(cx, rimY + 2, 92, 17, 0, 0, Math.PI * 2)
            g.fill()
            g.fillStyle = rgba('#ffffff', 0.18)
            g.beginPath()
            g.ellipse(cx - 28, rimY - 2, 34, 5, 0, 0, Math.PI * 2)
            g.fill()
            g.strokeStyle = '#5a5a64'
            g.lineWidth = 3
            g.beginPath()
            g.ellipse(cx, rimY, 104, 24, 0, 0, Math.PI * 2)
            g.stroke()
            // bubbles
            for (const b of bubbles) {
                g.strokeStyle = rgba(mix(lc, '#ffffff', 0.5), clamp(b.life))
                g.lineWidth = 1.5
                g.beginPath()
                g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
                g.stroke()
            }
            // spoon
            const sxp = cx + Math.cos(spoon) * 58
            const syp = rimY + 2 + Math.sin(spoon) * 11
            g.strokeStyle = '#7a5230'
            g.lineWidth = 6
            g.lineCap = 'round'
            g.beginPath()
            g.moveTo(sxp, syp)
            g.lineTo(sxp + 22, syp - 92)
            g.stroke()
            g.strokeStyle = '#a7774a'
            g.lineWidth = 2
            g.beginPath()
            g.moveTo(sxp + 2, syp - 6)
            g.lineTo(sxp + 22, syp - 90)
            g.stroke()
            g.restore()
        }

        function drawRecipe(g: CanvasRenderingContext2D) {
            const { x, y, w, h } = card
            g.fillStyle = '#e9dcb6'
            rr(g, x, y, w, h, 6)
            g.fill()
            g.strokeStyle = '#8a6d3a'
            g.lineWidth = 2
            g.stroke()
            text(g, 'RECIPE', x + w / 2, y + 18, 11, '#7a5a2a', 'center', 'bold')
            const tl = wrap(g, potion.name, w - 20, 17, 'bold')
            tl.forEach((l, i) => text(g, l, x + w / 2, y + 40 + i * 20, 17, '#2b2118', 'center', 'bold'))
            let yy = y + 52 + tl.length * 20
            g.fillStyle = potion.col
            g.fillRect(x + 40, yy - 8, w - 80, 3)
            const sp = Math.min(54, (h - (yy - y) - 10) / n)
            steps.forEach((s, i) => {
                const cy0 = yy + 8 + i * sp
                const cur = i === si
                if (cur) {
                    g.fillStyle = 'rgba(224,178,58,0.32)'
                    rr(g, x + 6, cy0 - 3, w - 12, sp - 2, 5)
                    g.fill()
                }
                const one = sp < 36
                const ty = one ? cy0 - 3 + (sp - 2) / 2 : cy0 + 9
                const lines = wrap(g, label(s), w - 46, 13.5, cur ? 'bold' : '')
                const col = s.done ? 'rgba(43,33,24,0.5)' : '#2b2118'
                text(g, i + 1 + '.', x + 20, ty, 14, col, 'center', 'bold')
                lines.slice(0, one ? 1 : 2).forEach((l, j) => text(g, l, x + 32, ty + j * 16, 13.5, col, 'left', cur ? 'bold' : ''))
                if (s.t === 'stir' && cur) {
                    if (one) text(g, `${s.got} of ${s.n}`, x + w - 26, ty, 12, '#7a5a2a', 'right', 'bold')
                    else text(g, `${s.got} of ${s.n} done`, x + 32, ty + 18, 12, '#7a5a2a', 'left', 'italic')
                }
                if (s.done) {
                    const m = s.q >= 0.75 ? ['\u2713', '#2f6b3a'] : s.q >= 0.4 ? ['~', '#a8760a'] : ['\u2717', '#a3342c']
                    text(g, m[0], x + w - 14, ty, 16, m[1], 'center', 'bold')
                }
                if (s.t === 'add' && !s.done && !one) {
                    g.fillStyle = s.ing.col
                    g.strokeStyle = '#2b2118'
                    g.lineWidth = 1
                    g.fillRect(x + 12, cy0 + 20, 6, 6)
                    g.strokeRect(x + 12, cy0 + 20, 6, 6)
                }
            })
        }

        function drawGauge(g: CanvasRenderingContext2D) {
            const gx = gauge.x
            const gy = gauge.y
            const gw = gauge.w
            const gh = 20
            const s = steps[si]
            const active = s && s.t === 'heat'
            g.globalAlpha = active ? 1 : 0.45
            text(g, 'HEAT', gx + gw / 2, gy - 14, 12, '#e8dcc0', 'center', 'bold')
            const gr = g.createLinearGradient(gx, 0, gx + gw, 0)
            gr.addColorStop(0, '#3a6aa8')
            gr.addColorStop(0.5, '#d8a040')
            gr.addColorStop(1, '#c8402a')
            g.fillStyle = gr
            rr(g, gx, gy, gw, gh, 4)
            g.fill()
            if (active) {
                g.fillStyle = '#5fc46a'
                g.fillRect(gx + (s.zone - s.w / 2) * gw, gy - 3, s.w * gw, gh + 6)
                g.strokeStyle = '#1d4a22'
                g.lineWidth = 2
                g.strokeRect(gx + (s.zone - s.w / 2) * gw, gy - 3, s.w * gw, gh + 6)
            }
            g.strokeStyle = '#e8dcc0'
            g.lineWidth = 2
            rr(g, gx, gy, gw, gh, 4)
            g.stroke()
            const v = stopped >= 0 ? stopped : needle
            const nx = gx + v * gw
            g.fillStyle = '#f6efd9'
            g.strokeStyle = '#1a1410'
            g.beginPath()
            g.moveTo(nx, gy + gh + 2)
            g.lineTo(nx - 8, gy + gh + 16)
            g.lineTo(nx + 8, gy + gh + 16)
            g.closePath()
            g.fill()
            g.stroke()
            g.fillRect(nx - 1.5, gy - 4, 3, gh + 8)
            g.globalAlpha = 1
        }

        return {
            update(dt) {
                left -= dt
                wait = Math.max(0, wait - dt)
                shake = Math.max(0, shake - dt)
                const s = steps[si]
                if (s && s.t === 'heat' && stopped < 0) {
                    phase += (dt * Math.PI * 2) / period
                    needle = 0.5 + 0.5 * Math.sin(phase) * (o.year >= 5 ? 0.9 + 0.1 * Math.sin(phase * 2.3) : 1)
                } else if (stopped < 0) {
                    phase += dt * 0.6
                    needle = 0.5 + 0.12 * Math.sin(phase)
                }
                if (s && s.t === 'heat' && stopped >= 0 && wait <= 0) {
                    if (s.tries === 1 && s.first >= 0) stopped = -1
                    else nextStep()
                }
                if (!stirring) {
                    const d = clamp(spoonV, -14, 14) * dt
                    spoon += d
                    spoonV *= 1 - 3 * dt
                    spoon += dt * 0.4
                }
                for (const d of drops) {
                    d.vy += 700 * dt
                    d.y += d.vy * dt
                    if (d.y >= rimY) {
                        fx.burst(d.x, rimY, d.col, 10, 80)
                        d.y = 9999
                    }
                }
                for (let i = drops.length - 1; i >= 0; i--) if (drops[i].y > 9000) drops.splice(i, 1)
                if (Math.random() < dt * (3 + murk)) bubbles.push({ x: cx + rand(-70, 70), y: rimY + rand(-6, 8), r: rand(2, 5), life: 1 })
                for (const b of bubbles) {
                    b.life -= dt * 1.4
                    b.y -= dt * 6
                    b.r += dt * 2
                }
                for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].life <= 0) bubbles.splice(i, 1)
                if (left <= 0) {
                    left = 0
                    for (let i = si; i < n; i++) steps[i].q = 0
                    const q = steps.reduce((a, st) => a + (st.done ? st.q : 0), 0) / n
                    k.end(100 * q * 0.72, 'Out of time!')
                }
            },
            draw(g) {
                g.drawImage(bg, 0, 0, W, H)
                // the glow of the fire
                const glow = g.createRadialGradient(cx, fireY, 10, cx, fireY, 220)
                glow.addColorStop(0, 'rgba(240,140,50,0.35)')
                glow.addColorStop(1, 'rgba(240,140,50,0)')
                g.fillStyle = glow
                g.fillRect(cx - 230, fireY - 230, 460, 250)
                drawGauge(g)
                drawCauldron(g)
                // steam
                const lc = liquid()
                const t = k.now()
                for (let i = 0; i < 5; i++) {
                    const p = (t * 0.35 + i / 5) % 1
                    g.fillStyle = rgba(mix(lc, '#ffffff', 0.6), 0.25 * (1 - p))
                    g.beginPath()
                    g.arc(cx - 50 + i * 25 + Math.sin(t * 2 + i) * 8, rimY - 10 - p * 90, 8 + p * 14, 0, Math.PI * 2)
                    g.fill()
                }
                for (const d of drops) {
                    g.fillStyle = d.col
                    g.fillRect(d.x - 3, d.y - 3, 6, 6)
                    g.fillRect(d.x + 5, d.y - 9, 4, 4)
                    g.fillRect(d.x - 8, d.y - 14, 4, 4)
                }
                drawRecipe(g)
                // a twinkle on a good brew
                if (murk < 1 && doneQ() > 0) sparkle(g, cx + 60 + Math.sin(t * 3) * 10, rimY - 6, 1.6, '#fff6d0')
                // stir arrows during a stir step
                const s = steps[si]
                if (s && s.t === 'stir') {
                    g.strokeStyle = 'rgba(243,211,107,0.8)'
                    g.lineWidth = 3
                    g.beginPath()
                    const a0 = t * 2 * s.dir
                    g.ellipse(cx, rimY + 2, 120, 34, 0, a0, a0 + Math.PI * 1.2 * 1, false)
                    g.stroke()
                    // an arrowhead on the leading end
                    const ae = s.dir > 0 ? a0 + Math.PI * 1.2 : a0
                    const ax = cx + Math.cos(ae) * 120
                    const ay = rimY + 2 + Math.sin(ae) * 34
                    const tx = -Math.sin(ae) * 120 * s.dir
                    const ty = Math.cos(ae) * 34 * s.dir
                    const tl = Math.hypot(tx, ty) || 1
                    const ux = tx / tl
                    const uy = ty / tl
                    g.fillStyle = '#f3d36b'
                    g.beginPath()
                    g.moveTo(ax + ux * 10, ay + uy * 10)
                    g.lineTo(ax - ux * 4 - uy * 7, ay - uy * 4 + ux * 7)
                    g.lineTo(ax - ux * 4 + uy * 7, ay - uy * 4 - ux * 7)
                    g.closePath()
                    g.fill()
                    text(g, s.dir > 0 ? 'clockwise' : 'anticlockwise', cx, rimY + 52, 13, '#f3d36b', 'center', 'bold', 'rgba(20,14,8,0.8)')
                }
            },
            hud: () => ({ left: Math.max(0, left), total }),
            down(x, y) {
                if (Math.hypot(x - cx, (y - rimY) * 2.2) < 150) {
                    stirring = true
                    lastAng = Math.atan2((y - rimY) * 2.5, x - cx)
                    acc = 0
                }
            },
            move(x, y, pressed) {
                if (!pressed || !stirring) return
                const a = Math.atan2((y - rimY) * 2.5, x - cx)
                let d = a - lastAng
                while (d > Math.PI) d -= Math.PI * 2
                while (d < -Math.PI) d += Math.PI * 2
                lastAng = a
                acc += d
                spoon += d
                if (acc >= Math.PI * 2 * 0.85) {
                    acc = 0
                    stir(1, true)
                } else if (acc <= -Math.PI * 2 * 0.85) {
                    acc = 0
                    stir(-1, true)
                }
            },
            up() {
                stirring = false
            },
            key(e) {
                const s = steps[si]
                if (!s) return false
                if (/^[1-6]$/.test(e.key)) {
                    addJar(+e.key - 1)
                    return true
                }
                if (e.key === 'ArrowLeft' || e.key === 'a') {
                    stir(-1)
                    return true
                }
                if (e.key === 'ArrowRight' || e.key === 'd') {
                    stir(1)
                    return true
                }
                if (e.key === ' ' || e.key === 'Enter') {
                    if (!e.repeat) heat()
                    return true
                }
                return false
            },
        }
    },
}

/* The dungeon wall behind the cauldron, drawn once in pixel bricks. */
function makeBg(W: number, H: number) {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')
    g.fillStyle = '#24222a'
    g.fillRect(0, 0, W, H)
    const bh = 22
    for (let row = 0; row * bh < H; row++) {
        const off = row % 2 ? 0 : 24
        for (let x = -off; x < W; x += 48) {
            const v = 34 + Math.floor(Math.random() * 12)
            g.fillStyle = `rgb(${v},${v - 2},${v + 6})`
            g.fillRect(x + 1, row * bh + 1, 46, bh - 2)
            g.fillStyle = 'rgba(255,255,255,0.04)'
            g.fillRect(x + 1, row * bh + 1, 46, 2)
        }
    }
    g.fillStyle = '#1a1816'
    g.fillRect(0, H - 18, W, 18)
    const v = g.createRadialGradient(W * 0.68, H * 0.7, 60, W / 2, H / 2, W * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,0.55)')
    g.fillStyle = v
    g.fillRect(0, 0, W, H)
    // a shelf of bottles up on the wall
    for (let i = 0; i < 6; i++) {
        const x = 250 + i * 18
        g.fillStyle = ['#6a3a8a', '#3a7a5a', '#a8603a', '#3a5aa8', '#8a8a3a', '#a83a4a'][i]
        g.fillRect(x, 100, 10, 16)
        g.fillRect(x + 3, 95, 4, 5)
    }
    g.fillStyle = '#4a3424'
    g.fillRect(244, 116, 116, 5)
    return c
}
