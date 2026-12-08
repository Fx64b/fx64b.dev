/* Lesson minigames. Each game shows a short intro card, then plays on a
   canvas (with a few HTML buttons below it) and resolves with a score
   0..100. The caller shows the grade.

   The games share the small kit below: the frame loop, the timer bar,
   pointer and key input, sparkles and a parchment background. The game
   modules import it back from this file, so they only use it inside
   functions (never at their own top level). */
import './games.css'
import type { Subject } from '../core/state'
import { el, layer, closeLayer } from '../ui/dom'
import { WAND } from './wand'
import { BREW } from './brew'
import { PATTERN } from './pattern'
import { GARDEN } from './garden'
import { STARS } from './stars'
import { QUIZ } from './quiz'

export type MiniKind = 'wand' | 'brew' | 'pattern' | 'garden' | 'stars' | 'quiz'
export interface MiniOpts {
    title: string // e.g. "Charms: the Levitation charm"
    subj: Subject
    level: number // the player's skill 1..10 in this subject (higher = easier)
    year: number // school year 1..7 (higher = harder content)
    tired: boolean // low energy: a little harder
    exam?: boolean // an exam: a bit longer and no second chances
    teacher?: string // a line of the teacher at the start
}

/** Which game a subject uses. */
export const MINI_FOR: Record<Subject, MiniKind> = {
    charms: 'wand',
    defence: 'wand',
    flying: 'wand',
    transfig: 'pattern',
    runes: 'pattern',
    potions: 'brew',
    herbology: 'garden',
    creatures: 'garden',
    astronomy: 'stars',
    divination: 'stars',
    history: 'quiz',
}

/* ---------- the kit the games use ---------- */

/** What a game gets from the shell. */
export interface Kit {
    o: MiniOpts
    /** 0..1, higher is easier: skill against year, a little less when tired. */
    ease: number
    /** 0..1 from the school year: the content gets harder. */
    hard: number
    W: number
    H: number
    /** A tall screen (a phone held upright): the game may lay out for it. */
    portrait: boolean
    /** The HTML area under the canvas, for buttons. */
    tools: HTMLElement
    fx: Fx
    /** The short line in the top bar, e.g. "Movement 2 of 3". */
    status(s: string): void
    /** Ends the game with a score 0..100 and a short word on screen. */
    end(score: number, word?: string): void
    /** A button for the tools area that gives the focus back to the game. */
    btn(label: any, fn: () => void, cls?: string, title?: string): HTMLButtonElement
    /** Seconds since the game started. */
    now(): number
}
/** What a game gives back to the shell. */
export interface Game {
    update(dt: number): void
    draw(g: CanvasRenderingContext2D): void
    /** Time left and total, in seconds, for the bar in the top bar. */
    hud(): { left: number; total: number } | null
    down?(x: number, y: number): void
    move?(x: number, y: number, pressed: boolean): void
    up?(x: number, y: number): void
    /** Return true if the key was used. */
    key?(e: KeyboardEvent): boolean
    keyup?(e: KeyboardEvent): void
    peek?(): any // TEMP-PEEK
}
export interface GameDef {
    name: string
    teacher(o: MiniOpts): string
    how(o: MiniOpts): string
    keys: string
    /** The canvas size in game units; portrait is true on tall screens. */
    size(o: MiniOpts, portrait: boolean): [number, number]
    make(k: Kit): Game
}

export function clamp(v: number, a = 0, b = 1) {
    return v < a ? a : v > b ? b : v
}
export function lerp(a: number, b: number, t: number) {
    return a + (b - a) * t
}
export function rand(a: number, b: number) {
    return a + Math.random() * (b - a)
}
export function pick<T>(a: readonly T[]): T {
    return a[Math.floor(Math.random() * a.length)]
}
export function shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const t = a[i]
        a[i] = a[j]
        a[j] = t
    }
    return a
}
export function dist(ax: number, ay: number, bx: number, by: number) {
    return Math.hypot(ax - bx, ay - by)
}
function hex(c: string): number[] {
    const h = c.replace('#', '')
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
/** Mixes two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
    const A = hex(a)
    const B = hex(b)
    const c = A.map((v, i) => Math.round(lerp(v, B[i], clamp(t))))
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
}
/** #rrggbb with an alpha. */
export function rgba(c: string, a: number) {
    const [r, g, b] = hex(c)
    return `rgba(${r},${g},${b},${a})`
}
export function ease(o: MiniOpts) {
    return clamp(0.4 + (o.level - o.year * 1.2) * 0.06 - (o.tired ? 0.1 : 0))
}

export function font(size: number, weight = '') {
    return `${weight} ${size}px 'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif`
}
/** Draws text centred (or aligned) on its middle line. */
export function text(
    g: CanvasRenderingContext2D,
    s: string,
    x: number,
    y: number,
    size = 14,
    col = '#2b2118',
    align: CanvasTextAlign = 'center',
    weight = '',
    halo = ''
) {
    g.font = font(size, weight)
    g.textAlign = align
    g.textBaseline = 'middle'
    if (halo) {
        g.lineWidth = Math.max(2, size / 5)
        g.lineJoin = 'round'
        g.strokeStyle = halo
        g.strokeText(s, x, y)
    }
    g.fillStyle = col
    g.fillText(s, x, y)
}
/** Splits text into lines no wider than w. */
export function wrap(g: CanvasRenderingContext2D, s: string, w: number, size: number, weight = '') {
    g.font = font(size, weight)
    const out: string[] = []
    let line = ''
    for (const word of s.split(' ')) {
        const t = line ? line + ' ' + word : word
        if (g.measureText(t).width > w && line) {
            out.push(line)
            line = word
        } else {
            line = t
        }
    }
    if (line) out.push(line)
    return out
}
export function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    g.beginPath()
    g.moveTo(x + r, y)
    g.arcTo(x + w, y, x + w, y + h, r)
    g.arcTo(x + w, y + h, x, y + h, r)
    g.arcTo(x, y + h, x, y, r)
    g.arcTo(x, y, x + w, y, r)
    g.closePath()
}
/** A four-pointed pixel sparkle. */
export function sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) {
    g.fillStyle = col
    const a = Math.max(1, Math.round(s))
    g.fillRect(x - a / 2, y - a * 2, a, a * 4)
    g.fillRect(x - a * 2, y - a / 2, a * 4, a)
}

const paperCache = new Map<string, HTMLCanvasElement>()
/** A parchment page with pixel grain, drawn crisp. */
export function paper(g: CanvasRenderingContext2D, W: number, H: number, base = '#eadfc0') {
    const key = W + 'x' + H + base
    let c = paperCache.get(key)
    if (!c) {
        c = document.createElement('canvas')
        c.width = W
        c.height = H
        const p = c.getContext('2d')
        p.fillStyle = base
        p.fillRect(0, 0, W, H)
        for (let i = 0; i < 9; i++) {
            const x = rand(0, W)
            const y = rand(0, H)
            const r = rand(40, 140)
            const gr = p.createRadialGradient(x, y, 0, x, y, r)
            gr.addColorStop(0, 'rgba(160,115,50,0.10)')
            gr.addColorStop(1, 'rgba(160,115,50,0)')
            p.fillStyle = gr
            p.fillRect(x - r, y - r, r * 2, r * 2)
        }
        for (let i = 0; i < (W * H) / 40; i++) {
            const x = Math.floor(rand(0, W) / 2) * 2
            const y = Math.floor(rand(0, H) / 2) * 2
            p.fillStyle = Math.random() < 0.55 ? 'rgba(110,80,30,0.08)' : 'rgba(255,252,236,0.18)'
            p.fillRect(x, y, 2, 2)
        }
        const v = p.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72)
        v.addColorStop(0, 'rgba(90,60,20,0)')
        v.addColorStop(1, 'rgba(90,60,20,0.32)')
        p.fillStyle = v
        p.fillRect(0, 0, W, H)
        p.strokeStyle = 'rgba(60,40,20,0.35)'
        p.lineWidth = 2
        p.strokeRect(6, 6, W - 12, H - 12)
        p.lineWidth = 1
        p.strokeRect(10, 10, W - 20, H - 20)
        paperCache.set(key, c)
    }
    const sm = g.imageSmoothingEnabled
    g.imageSmoothingEnabled = false
    g.drawImage(c, 0, 0, W, H)
    g.imageSmoothingEnabled = sm
}

/* ---------- sparkles and floating words ---------- */
interface Part {
    x: number
    y: number
    vx: number
    vy: number
    life: number
    max: number
    col: string
    s: number
    star: boolean
    grav: number
}
interface Word {
    x: number
    y: number
    s: string
    col: string
    halo: string
    size: number
    life: number
}
export class Fx {
    constructor(public W = 640) {}
    ps: Part[] = []
    ws: Word[] = []
    /** A burst of sparkles. */
    burst(x: number, y: number, col = '#f3d36b', n = 14, sp = 110) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2
            const v = sp * rand(0.25, 1)
            const life = rand(0.35, 0.85)
            this.ps.push({
                x,
                y,
                vx: Math.cos(a) * v,
                vy: Math.sin(a) * v - 20,
                life,
                max: life,
                col: Math.random() < 0.25 ? '#fff6d0' : col,
                s: rand(1.5, 3),
                star: Math.random() < 0.4,
                grav: 80,
            })
        }
    }
    /** Grey puffs that rise: a mistake. */
    smoke(x: number, y: number, n = 8, col = '#6a6660') {
        for (let i = 0; i < n; i++) {
            const life = rand(0.6, 1.2)
            this.ps.push({
                x: x + rand(-12, 12),
                y: y + rand(-6, 6),
                vx: rand(-15, 15),
                vy: rand(-55, -25),
                life,
                max: life,
                col,
                s: rand(4, 8),
                star: false,
                grav: 0,
            })
        }
    }
    /** A word that floats up and fades. */
    pop(x: number, y: number, s: string, col = '#2b2118', size = 18, halo = 'rgba(250,244,226,0.9)') {
        // stack words that would cover each other
        const near = this.ws.filter((w) => w.life > 0.5 && Math.abs(w.x - x) < 120 && Math.abs(w.y - y) < size * 1.2).length
        const half = Math.min(this.W / 2, s.length * size * 0.27 + 8)
        x = clamp(x, half, this.W - half)
        this.ws.push({ x, y: y - near * size * 1.2, s, col, halo, size, life: 1.1 })
    }
    update(dt: number) {
        for (const p of this.ps) {
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.vy += p.grav * dt
            p.vx *= 1 - 1.5 * dt
            p.life -= dt
        }
        this.ps = this.ps.filter((p) => p.life > 0)
        for (const w of this.ws) {
            w.y -= 28 * dt
            w.life -= dt
        }
        this.ws = this.ws.filter((w) => w.life > 0)
    }
    draw(g: CanvasRenderingContext2D) {
        for (const p of this.ps) {
            g.globalAlpha = clamp(p.life / p.max)
            if (p.star) {
                sparkle(g, p.x, p.y, p.s * 0.8, p.col)
            } else {
                g.fillStyle = p.col
                g.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s)
            }
        }
        for (const w of this.ws) {
            g.globalAlpha = clamp(w.life * 2)
            text(g, w.s, w.x, w.y, w.size, w.col, 'center', 'bold', w.halo)
        }
        g.globalAlpha = 1
    }
}

/* ---------- the shell ---------- */
const SUBJ: Record<Subject, string> = {
    charms: 'Charms',
    transfig: 'Transfiguration',
    potions: 'Potions',
    defence: 'Defence Against the Dark Arts',
    herbology: 'Herbology',
    astronomy: 'Astronomy',
    history: 'History of Magic',
    flying: 'Flying',
    creatures: 'Care of Magical Creatures',
    divination: 'Divination',
    runes: 'Ancient Runes',
}

/** Shows the game full screen, resolves with a score 0..100 when it ends, and closes itself. */
export function minigame(kind: MiniKind, o: MiniOpts): Promise<number> {
    const defs: Record<MiniKind, GameDef> = {
        wand: WAND,
        brew: BREW,
        pattern: PATTERN,
        garden: GARDEN,
        stars: STARS,
        quiz: QUIZ,
    }
    const def = defs[kind] || defs[MINI_FOR[o.subj]] || QUIZ
    o = {
        ...o,
        year: clamp(Math.round(o.year || 1), 1, 7),
        level: clamp(o.level || 1, 0, 10),
    }
    return new Promise((resolve) => {
        const root = el('div', { class: 'mg' })
        const start = el('button', { class: 'btn primary big', type: 'button', onclick: () => run() }, 'Start')
        root.append(
            el(
                'div',
                { class: 'card mg-intro', role: 'dialog', 'aria-label': o.title },
                el('p', { class: 'kicker' }, (SUBJ[o.subj] || def.name) + (o.exam ? ' · Exam' : ' · ' + def.name)),
                el('h2', null, o.title),
                el('blockquote', { class: 'mg-teacher' }, '“' + (o.teacher || def.teacher(o)) + '”'),
                el('p', null, def.how(o)),
                el('p', { class: 'mg-keys' }, def.keys),
                (o.tired || o.exam) &&
                    el(
                        'p',
                        { class: 'mg-note' },
                        [o.exam && 'Exam: a little longer, and no second chances.', o.tired && 'You are tired: your hands are not quite steady.']
                            .filter(Boolean)
                            .join(' ')
                    ),
                el('div', { class: 'row end' }, start)
            )
        )
        layer(root, 'full')
        start.focus()

        function run() {
            const portrait = root.clientHeight > root.clientWidth * 1.15
            const [W, H] = def.size(o, portrait)
            const cv = el('canvas', { class: 'mg-cv' })
            const g = cv.getContext('2d')
            const stage = el('div', { class: 'mg-stage' }, cv)
            const status = el('span', { class: 'mg-status' })
            const barI = el('i')
            const bar = el('div', { class: 'mg-bar' }, barI)
            const secs = el('span', { class: 'mg-secs' })
            const tools = el('div', { class: 'mg-tools' })
            root.replaceChildren(
                el('div', { class: 'mg-top' }, el('span', { class: 'mg-name' }, def.name), status, el('div', { class: 'mg-clock' }, bar, secs)),
                stage,
                tools
            )
            root.tabIndex = -1
            root.classList.add('on')
            root.focus({ preventScroll: true })

            const fx = new Fx(W)
            let ending = false
            let endT = 0
            let final = 0
            let word = ''
            let t = 0
            const kit: Kit = {
                o,
                ease: ease(o),
                hard: (o.year - 1) / 6,
                W,
                H,
                portrait,
                tools,
                fx,
                status: (s) => {
                    if (status.textContent !== s) status.textContent = s
                },
                end: (score, w) => {
                    if (ending) return
                    ending = true
                    final = Math.round(clamp(isFinite(score) ? score : 0, 0, 100))
                    word = w || 'Finished!'
                    tools.querySelectorAll('button').forEach((b) => (b.disabled = true))
                },
                btn: (label, fn, cls = '', title?: string) =>
                    el(
                        'button',
                        {
                            class: 'btn ' + cls,
                            type: 'button',
                            title,
                            onclick: () => {
                                if (ending) return
                                fn()
                                root.focus({ preventScroll: true })
                            },
                        },
                        label
                    ),
                now: () => t,
            }
            const game = def.make(kit)
            ;(window as any).__mg = game // TEMP-PEEK
            ;(window as any).__mgWH = [W, H] // TEMP-PEEK

            let scale = 1
            let dpr = 1
            const top = root.firstElementChild as HTMLElement
            const fit = () => {
                // the canvas takes what the top bar and the buttons leave
                const aw = root.clientWidth
                const ah = root.clientHeight - top.offsetHeight - (tools.childElementCount ? tools.offsetHeight + 8 : 0) - 10
                scale = Math.max(0.1, Math.min(aw / W, ah / H))
                dpr = Math.min(2, window.devicePixelRatio || 1)
                cv.style.width = Math.floor(W * scale) + 'px'
                cv.style.height = Math.floor(H * scale) + 'px'
                cv.width = Math.round(W * scale * dpr)
                cv.height = Math.round(H * scale * dpr)
                stage.style.height = Math.floor(H * scale) + 2 + 'px'
            }
            const ro = new ResizeObserver(fit)
            ro.observe(root)
            ro.observe(tools)
            fit()

            const pos = (e: PointerEvent) => {
                const r = cv.getBoundingClientRect()
                return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]
            }
            let pressed = false
            cv.addEventListener('pointerdown', (e) => {
                if (ending) return
                e.preventDefault()
                try {
                    cv.setPointerCapture(e.pointerId)
                } catch {
                    /* a synthetic event */
                }
                pressed = true
                root.focus({ preventScroll: true })
                const [x, y] = pos(e)
                game.down?.(x, y)
            })
            cv.addEventListener('pointermove', (e) => {
                if (ending) return
                const [x, y] = pos(e)
                game.move?.(x, y, pressed)
            })
            const up = (e: PointerEvent) => {
                if (!pressed) return
                pressed = false
                if (ending) return
                const [x, y] = pos(e)
                game.up?.(x, y)
            }
            cv.addEventListener('pointerup', up)
            cv.addEventListener('pointercancel', up)
            cv.addEventListener('contextmenu', (e) => e.preventDefault())

            const onKey = (e: KeyboardEvent) => {
                if (ending || e.ctrlKey || e.metaKey || e.altKey) return
                const tg = e.target as HTMLElement
                if (tg && tg.tagName === 'BUTTON' && tg !== root && (e.key === ' ' || e.key === 'Enter')) return
                if (game.key?.(e)) {
                    e.preventDefault()
                    e.stopPropagation()
                }
            }
            const onKeyUp = (e: KeyboardEvent) => game.keyup?.(e)
            window.addEventListener('keydown', onKey, true)
            window.addEventListener('keyup', onKeyUp, true)

            let raf = 0
            let last = performance.now()
            let done = false
            const finish = (close: boolean) => {
                if (done) return
                done = true
                cancelAnimationFrame(raf)
                ro.disconnect()
                window.removeEventListener('keydown', onKey, true)
                window.removeEventListener('keyup', onKeyUp, true)
                if (close) closeLayer()
                resolve(final)
            }
            let lastBar = -1
            const frame = (now: number) => {
                if (!root.isConnected) {
                    finish(false)
                    return
                }
                const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
                last = now
                if (!ending) {
                    t += dt
                    game.update(dt)
                } else {
                    endT += dt
                }
                fx.update(dt)
                g.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0)
                g.clearRect(0, 0, W, H)
                g.save()
                game.draw(g)
                g.restore()
                fx.draw(g)
                if (ending) {
                    const a = clamp(endT * 2.5)
                    g.fillStyle = `rgba(20,14,8,${0.45 * a})`
                    g.fillRect(0, 0, W, H)
                    g.globalAlpha = a
                    text(g, word, W / 2, H / 2, 34, '#f3d36b', 'center', 'bold', 'rgba(30,20,10,0.9)')
                    g.globalAlpha = 1
                }
                const h = game.hud()
                if (h) {
                    const f = clamp(h.left / Math.max(0.1, h.total))
                    const w = Math.round(f * 1000) / 10
                    if (w !== lastBar) {
                        lastBar = w
                        barI.style.width = w + '%'
                        bar.classList.toggle('low', h.left < 5)
                        secs.textContent = Math.ceil(Math.max(0, h.left)) + 's'
                    }
                }
                if (ending && endT > 1.1) {
                    finish(true)
                    return
                }
                raf = requestAnimationFrame(frame)
            }
            raf = requestAnimationFrame(frame)
        }
    })
}
