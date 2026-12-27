import { BOTTLE_BY_ID } from '../sim/catalog'
import type {
    GlassState,
    IngredientId,
    RunState,
    ServeGrade,
} from '../sim/types'

interface Particle {
    x: number
    y: number
    vx: number
    vy: number
    radius: number
    color: string
    alpha: number
    life: number
    maxLife: number
    kind: 'drop' | 'spark' | 'ring' | 'ice'
}

interface FloatingText {
    x: number
    y: number
    vy: number
    text: string
    subtext?: string
    color: string
    life: number
    maxLife: number
    big: boolean
}

interface SlideGhost {
    glass: GlassState
    targetSeatRatio: number
    progress: number
}

export interface MatHitZones {
    glassCenterX: number
    glassCenterY: number
    glassRadius: number
    secondaryCoaster: { x: number; y: number; r: number } | null
}

interface GlassGeom {
    cx: number
    baseY: number
    gw: number
    gh: number
}

const SERIF = "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif"
const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"

function hexToRgb(hex: string): [number, number, number] {
    const num = parseInt(hex.replace('#', ''), 16)
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function rgba(hex: string, a: number): string {
    const [r, g, b] = hexToRgb(hex)
    return `rgba(${r}, ${g}, ${b}, ${a})`
}

function blendLayersHex(glass: GlassState): string {
    if (glass.layers.length === 0) {
        return '#c26a17'
    }
    let r = 0
    let g = 0
    let b = 0
    let total = 0
    for (const layer of glass.layers) {
        const [lr, lg, lb] = hexToRgb(BOTTLE_BY_ID[layer.ingredient].color)
        r += lr * layer.amount
        g += lg * layer.amount
        b += lb * layer.amount
        total += layer.amount
    }
    if (total <= 0) {
        return '#c26a17'
    }
    const hx = (v: number) =>
        Math.round(v / total)
            .toString(16)
            .padStart(2, '0')
    return `#${hx(r)}${hx(g)}${hx(b)}`
}

function lighten(hex: string, amt: number): string {
    const [r, g, b] = hexToRgb(hex)
    const m = (c: number) =>
        Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))
    return `rgb(${m(r)}, ${m(g)}, ${m(b)})`
}

function pickGarnishVisual(glass: GlassState): 'lemon' | 'lime' | 'cherry' {
    const has = (id: IngredientId) =>
        glass.layers.some((l) => l.ingredient === id)
    if (has('whiskey') || has('cassis') || has('vermouth')) {
        return 'cherry'
    }
    if (has('gin')) {
        return 'lime'
    }
    return 'lemon'
}

// Deterministic condensation droplet layout (relative coords)
const DROPLETS: [number, number, number][] = Array.from(
    { length: 22 },
    (_, i) => {
        const a = Math.sin(i * 12.9898) * 43758.5453
        const b = Math.sin(i * 78.233) * 12345.6789
        return [
            a - Math.floor(a),
            b - Math.floor(b),
            0.6 + ((i * 7) % 5) * 0.22,
        ]
    }
)

export class MatRenderer {
    private canvas: HTMLCanvasElement
    private ctx: CanvasRenderingContext2D
    private width = 320
    private height = 220
    private dpr = 1
    private time = 0
    private sloshPhase = 0
    private sloshAmp = 0
    private particles: Particle[] = []
    private floats: FloatingText[] = []
    private slideGhosts: SlideGhost[] = []
    private wood: HTMLCanvasElement | null = null
    private woodKey = ''
    private hasPoured = false
    private hasServed = false

    /** Called by the UI on any serve (accepted or sent back). */
    noteServeAttempt(): void {
        this.hasServed = true
    }
    private hitZones: MatHitZones = {
        glassCenterX: 160,
        glassCenterY: 115,
        glassRadius: 70,
        secondaryCoaster: null,
    }

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas
        const ctx = canvas.getContext('2d')
        if (!ctx) {
            throw new Error('Could not initialize 2D canvas context')
        }
        this.ctx = ctx
        this.resize()
    }

    resize(): void {
        const rect = this.canvas.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) {
            return
        }
        this.dpr = Math.min(2, globalThis.devicePixelRatio || 1)
        this.width = rect.width
        this.height = rect.height
        this.canvas.width = Math.round(rect.width * this.dpr)
        this.canvas.height = Math.round(rect.height * this.dpr)
    }

    getHitZones(): MatHitZones {
        return this.hitZones
    }

    /* ------------------------------------------------------------ */
    /*  Effect triggers                                             */
    /* ------------------------------------------------------------ */

    triggerPourSplash(ingredient: IngredientId): void {
        const def = BOTTLE_BY_ID[ingredient]
        this.sloshAmp = Math.min(1, this.sloshAmp + 0.12)
        if (this.particles.length > 80) {
            return
        }
        this.particles.push({
            x: this.hitZones.glassCenterX + (Math.random() - 0.5) * 10,
            y: this.surfaceY,
            vx: (Math.random() - 0.5) * 50,
            vy: -30 - Math.random() * 40,
            radius: 1.2 + Math.random() * 1.6,
            color: def.lightColor,
            alpha: 0.85,
            life: 0,
            maxLife: 0.3 + Math.random() * 0.2,
            kind: 'drop',
        })
    }

    triggerSpill(): void {
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY - this.hitZones.glassRadius * 0.6
        for (let i = 0; i < 18; i++) {
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
            const speed = 50 + Math.random() * 90
            this.particles.push({
                x: cx + (Math.random() - 0.5) * 30,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: 1.8 + Math.random() * 2.6,
                color: '#d9a441',
                alpha: 0.9,
                life: 0,
                maxLife: 0.6 + Math.random() * 0.25,
                kind: 'drop',
            })
        }
        this.addFloat('Overflow!', 'Tap the drain', '#ff8a7a')
    }

    triggerIce(): void {
        this.sloshAmp = Math.min(1, this.sloshAmp + 0.55)
        const cx = this.hitZones.glassCenterX
        for (let i = 0; i < 7; i++) {
            this.particles.push({
                x: cx + (Math.random() - 0.5) * 30,
                y: this.surfaceY,
                vx: (Math.random() - 0.5) * 70,
                vy: -50 - Math.random() * 50,
                radius: 1.2 + Math.random() * 1.4,
                color: '#e8f6ff',
                alpha: 0.9,
                life: 0,
                maxLife: 0.4,
                kind: 'drop',
            })
        }
    }

    triggerGarnish(): void {
        const cx = this.hitZones.glassCenterX + this.hitZones.glassRadius * 0.45
        const cy = this.hitZones.glassCenterY - this.hitZones.glassRadius * 0.85
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2
            this.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(a) * 40,
                vy: Math.sin(a) * 40,
                radius: 1.6,
                color: '#f3cf7a',
                alpha: 1,
                life: 0,
                maxLife: 0.45,
                kind: 'spark',
            })
        }
    }

    triggerMixBurst(): void {
        this.particles.push({
            x: this.hitZones.glassCenterX,
            y: this.hitZones.glassCenterY,
            vx: 0,
            vy: 0,
            radius: this.hitZones.glassRadius * 0.9,
            color: '#f3cf7a',
            alpha: 0.8,
            life: 0,
            maxLife: 0.5,
            kind: 'ring',
        })
        this.addFloat('Mixed', undefined, '#f3cf7a', false)
    }

    triggerServe(
        glassSnapshot: GlassState,
        seatIndex: number,
        maxSeats: number,
        grade: ServeGrade,
        tip: number,
        reason: string
    ): void {
        const targetSeatRatio =
            maxSeats <= 1 ? 0.5 : (seatIndex + 0.5) / maxSeats
        if (grade === 'rejected') {
            this.addFloat('Sent back', reason, '#ff8a7a')
            return
        }
        this.slideGhosts.push({
            glass: {
                ...glassSnapshot,
                layers: glassSnapshot.layers.map((l) => ({ ...l })),
                pourStreamIngredient: null,
            },
            targetSeatRatio,
            progress: 0,
        })
        const color =
            grade === 'crisp'
                ? '#f3cf7a'
                : grade === 'good'
                  ? '#e9dcc0'
                  : '#d8a97c'
        this.addFloat(`+$${tip}`, reason, color, true)
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY - this.hitZones.glassRadius * 0.5
        const count = grade === 'crisp' ? 16 : 8
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2
            const spd = 40 + Math.random() * 90
            this.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd - 40,
                radius: 1.4 + Math.random() * 1.6,
                color,
                alpha: 1,
                life: 0,
                maxLife: 0.5 + Math.random() * 0.3,
                kind: 'spark',
            })
        }
    }

    addFloat(
        text: string,
        subtext: string | undefined,
        color: string,
        big = false
    ): void {
        // Stack below any pop that is still young so simultaneous pops
        // (e.g. "Mixed" + "Charmed") never print on top of each other.
        const young = this.floats.filter((f) => f.life < 0.6).length
        this.floats.push({
            x: this.hitZones.glassCenterX,
            y:
                this.hitZones.glassCenterY -
                this.hitZones.glassRadius * 0.9 +
                young * 44,
            vy: -38,
            text,
            subtext,
            color,
            life: 0,
            maxLife: big ? 1.3 : 1.05,
            big,
        })
    }

    private surfaceY = 100

    /* ------------------------------------------------------------ */
    /*  Frame                                                       */
    /* ------------------------------------------------------------ */

    render(state: RunState, dt: number): void {
        const ctx = this.ctx
        const w = this.width
        const h = this.height
        this.time += dt
        this.sloshPhase += dt * (4 + this.sloshAmp * 9)
        this.sloshAmp = Math.max(0, this.sloshAmp - dt * 1.3)

        const activeGlass = state.glasses[state.activeCoaster]
        if (activeGlass.shakeEnergy > 0.1) {
            this.sloshAmp = Math.max(
                this.sloshAmp,
                activeGlass.shakeEnergy * 0.9
            )
        }
        if (activeGlass.pourStreamIngredient) {
            this.hasPoured = true
        }

        ctx.save()
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

        this.drawCounter(ctx, w, h, state.vibe)

        // Geometry
        const gh = Math.max(70, Math.min(h * 0.46, 150))
        const gw = gh * 0.82
        const baseY = h * 0.56 + gh * 0.5
        const dual = state.coasterCount > 1
        const cx = dual ? w * 0.5 + gw * 0.36 : w * 0.5
        const main: GlassGeom = { cx, baseY, gw, gh }

        let secondary: GlassGeom | null = null
        if (dual) {
            const s = 0.66
            secondary = {
                cx: w * 0.5 - gw * 0.66,
                baseY,
                gw: gw * s,
                gh: gh * s,
            }
        }

        this.hitZones = {
            glassCenterX: cx,
            glassCenterY: baseY - gh * 0.5,
            glassRadius: Math.max(gw, gh) * 0.6,
            secondaryCoaster: secondary
                ? {
                      x: secondary.cx,
                      y: secondary.baseY - secondary.gh * 0.5,
                      r: secondary.gh * 0.5,
                  }
                : null,
        }

        // Inactive glass on its coaster
        if (secondary) {
            const otherGlass = state.glasses[state.activeCoaster === 0 ? 1 : 0]
            this.drawCoaster(
                ctx,
                secondary.cx,
                secondary.baseY,
                secondary.gw * 0.72
            )
            ctx.save()
            ctx.globalAlpha = 0.82
            this.drawGlass(ctx, otherGlass, secondary, true)
            ctx.restore()
        }

        // Main coaster + spill puddle
        this.drawCoaster(ctx, cx, baseY, gw * 0.74)
        if (activeGlass.spilled) {
            this.drawSpillPuddle(ctx, cx, baseY, gw)
        }

        // Mix progress as brass arc etched into the coaster
        if (activeGlass.mixProgress > 0 && !activeGlass.mixDone) {
            ctx.save()
            ctx.beginPath()
            ctx.ellipse(
                cx,
                baseY + 1,
                gw * 0.68,
                gw * 0.68 * 0.26,
                0,
                Math.PI * 0.5,
                Math.PI * 0.5 + Math.PI * 2 * activeGlass.mixProgress
            )
            ctx.strokeStyle = '#f3cf7a'
            ctx.lineWidth = 2.5
            ctx.lineCap = 'round'
            ctx.shadowColor = 'rgba(243, 207, 122, 0.6)'
            ctx.shadowBlur = 8
            ctx.stroke()
            ctx.restore()
        }

        // Served glasses sliding away up the bar
        for (let i = this.slideGhosts.length - 1; i >= 0; i--) {
            const g = this.slideGhosts[i]
            g.progress += dt * 2.6
            if (g.progress >= 1) {
                this.slideGhosts.splice(i, 1)
                continue
            }
            const ease = 1 - Math.pow(1 - g.progress, 3)
            const scale = 1 - ease * 0.45
            ctx.save()
            ctx.globalAlpha = 1 - ease
            this.drawGlass(
                ctx,
                g.glass,
                {
                    cx: cx + (g.targetSeatRatio * w - cx) * ease,
                    baseY: baseY - ease * h * 0.62,
                    gw: gw * scale,
                    gh: gh * scale,
                },
                true
            )
            ctx.restore()
        }

        // Active glass with shake / dump motion
        let ox = 0
        let oy = 0
        let rot = 0
        if (activeGlass.shakeEnergy > 0.02) {
            const amp = activeGlass.shakeEnergy * 7
            ox = Math.sin(this.time * 46) * amp
            oy = Math.cos(this.time * 34) * amp * 0.35
            rot = Math.sin(this.time * 46) * 0.07 * activeGlass.shakeEnergy
        }
        if (activeGlass.dumpTimer > 0) {
            const p = 1 - activeGlass.dumpTimer / 0.28
            rot = -p * 1.1
            ox -= p * 26
            oy -= p * 8
        }
        ctx.save()
        ctx.translate(cx + ox, baseY + oy)
        ctx.rotate(rot)
        this.drawGlass(ctx, activeGlass, { cx: 0, baseY: 0, gw, gh }, false)
        ctx.restore()
        // drawGlass recorded the liquid surface in glass-local space
        this.surfaceY += baseY + oy

        if (activeGlass.pourStreamIngredient) {
            this.drawPour(ctx, activeGlass.pourStreamIngredient, main, w)
        }

        this.drawHints(ctx, state, activeGlass, main)
        this.updateAndDrawParticles(ctx, dt)
        this.updateAndDrawFloats(ctx, dt)

        ctx.restore()
    }

    /* ------------------------------------------------------------ */
    /*  Counter surface                                             */
    /* ------------------------------------------------------------ */

    private buildWood(w: number, h: number): HTMLCanvasElement {
        const off = document.createElement('canvas')
        off.width = Math.max(1, Math.round(w * this.dpr))
        off.height = Math.max(1, Math.round(h * this.dpr))
        const c = off.getContext('2d')
        if (!c) {
            return off
        }
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

        const base = c.createLinearGradient(0, 0, 0, h)
        base.addColorStop(0, '#2c1a10')
        base.addColorStop(0.35, '#4a2c19')
        base.addColorStop(1, '#3a2213')
        c.fillStyle = base
        c.fillRect(0, 0, w, h)

        // Long planks with grain
        let seed = 7
        const rnd = () => {
            seed = (seed * 16807) % 2147483647
            return seed / 2147483647
        }
        const plank = Math.max(46, h / 4.2)
        for (let py = 0; py < h; py += plank) {
            const tone = rnd()
            c.fillStyle =
                tone > 0.5
                    ? 'rgba(255, 200, 150, 0.035)'
                    : 'rgba(0, 0, 0, 0.08)'
            c.fillRect(0, py, w, plank)
            for (let i = 0; i < 16; i++) {
                const y0 = py + rnd() * plank
                const amp = 1 + rnd() * 3.5
                const freq = 0.006 + rnd() * 0.012
                const ph = rnd() * 10
                c.beginPath()
                c.moveTo(0, y0)
                for (let x = 0; x <= w; x += 8) {
                    c.lineTo(
                        x,
                        y0 +
                            Math.sin(x * freq + ph) * amp +
                            Math.sin(x * 0.05 + ph) * 0.6
                    )
                }
                const dark = rnd() > 0.45
                c.strokeStyle = dark
                    ? `rgba(20, 10, 4, ${0.12 + rnd() * 0.2})`
                    : `rgba(255, 196, 140, ${0.03 + rnd() * 0.05})`
                c.lineWidth = 0.6 + rnd() * 1.4
                c.stroke()
            }
            // seam
            c.fillStyle = 'rgba(10, 5, 2, 0.55)'
            c.fillRect(0, py + plank - 1, w, 1)
            c.fillStyle = 'rgba(255, 210, 160, 0.06)'
            c.fillRect(0, py + plank, w, 1)
        }

        // Varnish sheen
        const sheen = c.createLinearGradient(0, h * 0.15, w, h * 0.85)
        sheen.addColorStop(0, 'rgba(255, 230, 190, 0)')
        sheen.addColorStop(0.45, 'rgba(255, 230, 190, 0.07)')
        sheen.addColorStop(0.55, 'rgba(255, 230, 190, 0.02)')
        sheen.addColorStop(1, 'rgba(255, 230, 190, 0)')
        c.fillStyle = sheen
        c.fillRect(0, 0, w, h)

        // Far edge shadow under the bar lip + vignette
        const far = c.createLinearGradient(0, 0, 0, 34)
        far.addColorStop(0, 'rgba(0, 0, 0, 0.7)')
        far.addColorStop(1, 'rgba(0, 0, 0, 0)')
        c.fillStyle = far
        c.fillRect(0, 0, w, 34)
        const vig = c.createRadialGradient(
            w / 2,
            h * 0.55,
            h * 0.2,
            w / 2,
            h * 0.55,
            Math.max(w, h) * 0.85
        )
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
        vig.addColorStop(1, 'rgba(0, 0, 0, 0.55)')
        c.fillStyle = vig
        c.fillRect(0, 0, w, h)
        return off
    }

    private drawCounter(
        ctx: CanvasRenderingContext2D,
        w: number,
        h: number,
        vibe: number
    ): void {
        const key = `${Math.round(w)}x${Math.round(h)}@${this.dpr}`
        if (this.woodKey !== key) {
            this.wood = this.buildWood(w, h)
            this.woodKey = key
        }
        if (this.wood && this.wood.width > 1) {
            ctx.drawImage(this.wood, 0, 0, w, h)
        } else {
            ctx.fillStyle = '#3a2213'
            ctx.fillRect(0, 0, w, h)
        }

        // Warm pendant-lamp pool, brighter as the room heats up
        const intensity = 0.1 + (vibe / 100) * 0.16
        const pool = ctx.createRadialGradient(
            w * 0.5,
            h * 0.5,
            4,
            w * 0.5,
            h * 0.55,
            Math.max(w, h) * 0.6
        )
        pool.addColorStop(0, `rgba(255, 196, 120, ${intensity})`)
        pool.addColorStop(1, 'rgba(255, 196, 120, 0)')
        ctx.fillStyle = pool
        ctx.fillRect(0, 0, w, h)
    }

    private drawCoaster(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        rx: number
    ): void {
        const ry = rx * 0.27
        ctx.save()
        // contact shadow
        const sh = ctx.createRadialGradient(
            x,
            y + 4,
            rx * 0.3,
            x,
            y + 4,
            rx * 1.25
        )
        sh.addColorStop(0, 'rgba(0, 0, 0, 0.45)')
        sh.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = sh
        ctx.beginPath()
        ctx.ellipse(x, y + 4, rx * 1.25, ry * 1.6, 0, 0, Math.PI * 2)
        ctx.fill()
        // thickness
        ctx.beginPath()
        ctx.ellipse(x, y + 2.5, rx, ry, 0, 0, Math.PI * 2)
        ctx.fillStyle = '#1c110b'
        ctx.fill()
        // leather top
        const top = ctx.createLinearGradient(x - rx, y - ry, x + rx, y + ry)
        top.addColorStop(0, '#5a3a26')
        top.addColorStop(1, '#2e1c12')
        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
        ctx.fillStyle = top
        ctx.fill()
        // stitching
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.ellipse(x, y, rx * 0.86, ry * 0.8, 0, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(217, 164, 65, 0.4)'
        ctx.lineWidth = 0.9
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
    }

    private drawSpillPuddle(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        gw: number
    ): void {
        const pulse = 1 + Math.sin(this.time * 6) * 0.03
        ctx.save()
        ctx.beginPath()
        ctx.ellipse(
            x + gw * 0.1,
            y + 4,
            gw * 1.05 * pulse,
            gw * 0.24 * pulse,
            0,
            0,
            Math.PI * 2
        )
        const g = ctx.createRadialGradient(x, y, 2, x, y, gw)
        g.addColorStop(0, 'rgba(217, 140, 50, 0.55)')
        g.addColorStop(1, 'rgba(217, 140, 50, 0.12)')
        ctx.fillStyle = g
        ctx.fill()
        ctx.beginPath()
        ctx.ellipse(
            x - gw * 0.3,
            y + 1,
            gw * 0.25,
            gw * 0.05,
            0,
            0,
            Math.PI * 2
        )
        ctx.fillStyle = 'rgba(255, 240, 210, 0.35)'
        ctx.fill()
        ctx.restore()
    }

    /* ------------------------------------------------------------ */
    /*  The tumbler                                                 */
    /* ------------------------------------------------------------ */

    private drawGlass(
        ctx: CanvasRenderingContext2D,
        glass: GlassState,
        geom: GlassGeom,
        mini: boolean
    ): void {
        const { cx, baseY, gw, gh } = geom
        const topHalf = gw * 0.5
        const botHalf = gw * 0.43
        const rimRy = topHalf * 0.2
        const topY = baseY - gh
        const wall = Math.max(2, gw * 0.045)
        const baseThick = gh * 0.15
        const innerBot = baseY - baseThick
        const innerTop = topY + rimRy * 0.6
        const innerH = innerBot - innerTop
        const halfAt = (y: number) =>
            topHalf + (botHalf - topHalf) * ((y - topY) / gh)

        const outerPath = () => {
            ctx.beginPath()
            ctx.moveTo(cx - topHalf, topY)
            ctx.lineTo(cx - botHalf, baseY - rimRy * 0.4)
            ctx.quadraticCurveTo(
                cx,
                baseY + rimRy * 0.9,
                cx + botHalf,
                baseY - rimRy * 0.4
            )
            ctx.lineTo(cx + topHalf, topY)
            ctx.ellipse(cx, topY, topHalf, rimRy, 0, 0, Math.PI, true)
            ctx.closePath()
        }
        const innerPath = () => {
            const ih = halfAt(innerBot) - wall
            ctx.beginPath()
            ctx.moveTo(cx - topHalf + wall, topY)
            ctx.lineTo(cx - ih, innerBot)
            ctx.quadraticCurveTo(cx, innerBot + rimRy * 0.7, cx + ih, innerBot)
            ctx.lineTo(cx + topHalf - wall, topY)
            ctx.closePath()
        }

        const fill = Math.min(1.04, glass.totalFill)
        const liquidTop = innerBot - innerH * Math.min(1, fill)
        if (!mini) {
            this.surfaceY = liquidTop
        }
        const blended = glass.layers.length > 0 ? blendLayersHex(glass) : null
        const surfaceColor = glass.mixDone
            ? blended
            : glass.layers.length > 0
              ? BOTTLE_BY_ID[glass.layers[glass.layers.length - 1].ingredient]
                    .color
              : null

        ctx.save()

        // Shadow + coloured caustic on the wood
        const shadow = ctx.createRadialGradient(
            cx + gw * 0.12,
            baseY + 2,
            2,
            cx + gw * 0.12,
            baseY + 2,
            gw * 0.75
        )
        shadow.addColorStop(0, 'rgba(0, 0, 0, 0.5)')
        shadow.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = shadow
        ctx.beginPath()
        ctx.ellipse(
            cx + gw * 0.12,
            baseY + 2,
            gw * 0.75,
            rimRy * 1.5,
            0,
            0,
            Math.PI * 2
        )
        ctx.fill()
        if (blended && fill > 0.05) {
            const caustic = ctx.createRadialGradient(
                cx - gw * 0.05,
                baseY + rimRy * 0.6,
                1,
                cx - gw * 0.05,
                baseY + rimRy * 0.6,
                gw * 0.5
            )
            caustic.addColorStop(0, rgba(blended, 0.4))
            caustic.addColorStop(1, rgba(blended, 0))
            ctx.fillStyle = caustic
            ctx.beginPath()
            ctx.ellipse(
                cx - gw * 0.05,
                baseY + rimRy * 0.6,
                gw * 0.5,
                rimRy * 1.1,
                0,
                0,
                Math.PI * 2
            )
            ctx.fill()
        }

        // Glass body tint
        outerPath()
        const body = ctx.createLinearGradient(cx - topHalf, 0, cx + topHalf, 0)
        body.addColorStop(0, 'rgba(255, 250, 240, 0.16)')
        body.addColorStop(0.25, 'rgba(255, 250, 240, 0.04)')
        body.addColorStop(0.75, 'rgba(255, 250, 240, 0.03)')
        body.addColorStop(1, 'rgba(255, 250, 240, 0.14)')
        ctx.fillStyle = body
        ctx.fill()

        // Back rim arc (seen through the glass)
        ctx.beginPath()
        ctx.ellipse(
            cx,
            topY,
            topHalf - wall * 0.5,
            rimRy * 0.85,
            0,
            Math.PI,
            Math.PI * 2
        )
        ctx.strokeStyle = 'rgba(255, 250, 240, 0.25)'
        ctx.lineWidth = 1
        ctx.stroke()

        // ---- liquid ----
        ctx.save()
        innerPath()
        ctx.clip()
        if (fill > 0.005) {
            const iw = topHalf + 2
            const band = (y0: number, y1: number, color: string) => {
                const g = ctx.createLinearGradient(cx - iw, 0, cx + iw, 0)
                g.addColorStop(0, lighten(color, -0.45))
                g.addColorStop(0.28, color)
                g.addColorStop(0.42, lighten(color, 0.25))
                g.addColorStop(0.7, color)
                g.addColorStop(1, lighten(color, -0.5))
                ctx.fillStyle = g
                ctx.globalAlpha = 0.9
                ctx.fillRect(cx - iw, y0, iw * 2, y1 - y0)
                ctx.globalAlpha = 1
            }
            if (glass.mixDone && blended) {
                band(liquidTop, innerBot + rimRy * 2, blended)
            } else {
                let accum = 0
                for (let i = 0; i < glass.layers.length; i++) {
                    const layer = glass.layers[i]
                    const def = BOTTLE_BY_ID[layer.ingredient]
                    const y1 =
                        innerBot -
                        innerH * Math.min(1, accum) +
                        (i === 0 ? rimRy * 2 : 0.5)
                    accum += layer.amount
                    const y0 = innerBot - innerH * Math.min(1.03, accum)
                    band(y0, y1, def.color)
                    if (i > 0) {
                        ctx.fillStyle = rgba(def.lightColor, 0.35)
                        ctx.fillRect(cx - iw, y1 - 1, iw * 2, 1)
                    }
                    if (def.fizzy && !mini) {
                        this.drawFizz(ctx, cx, halfAt(y1) * 0.75, y0, y1)
                    }
                }
            }

            // depth darkening toward the bottom & refraction in the thick base
            const depth = ctx.createLinearGradient(0, liquidTop, 0, innerBot)
            depth.addColorStop(0, 'rgba(0, 0, 0, 0)')
            depth.addColorStop(1, 'rgba(0, 0, 0, 0.22)')
            ctx.fillStyle = depth
            ctx.fillRect(
                cx - topHalf,
                liquidTop,
                topHalf * 2,
                innerBot - liquidTop + rimRy
            )
        }

        // Ice cubes
        if (glass.hasIce) {
            const s = gw * (mini ? 0.26 : 0.27)
            const floatY =
                fill > 0.18 ? liquidTop + s * 0.15 : innerBot - s * 0.55
            const cubes: [number, number, number][] = [
                [-0.2, 0, -0.25],
                [0.17, -0.12, 0.2],
                [0.0, 0.35, 0.05],
            ]
            for (let i = 0; i < cubes.length; i++) {
                const [fx, fy, ang] = cubes[i]
                const bob = Math.sin(this.time * 2.6 + i * 2.1) * 1.4
                this.drawIceCube(
                    ctx,
                    cx + fx * gw,
                    floatY + fy * s + bob,
                    s,
                    ang + Math.sin(this.sloshPhase + i) * this.sloshAmp * 0.22,
                    i === 2 ? 0.75 : 1
                )
            }
        }

        // Liquid surface (meniscus) with slosh
        if (fill > 0.02 && surfaceColor) {
            const sw = halfAt(liquidTop) - wall
            const tilt = Math.sin(this.sloshPhase) * this.sloshAmp * 0.08
            ctx.save()
            ctx.translate(cx, liquidTop)
            ctx.rotate(tilt)
            ctx.beginPath()
            ctx.ellipse(0, 0, sw, rimRy * 0.85, 0, 0, Math.PI * 2)
            const sg = ctx.createLinearGradient(-sw, 0, sw, 0)
            sg.addColorStop(0, lighten(surfaceColor, 0.05))
            sg.addColorStop(0.4, lighten(surfaceColor, 0.38))
            sg.addColorStop(1, lighten(surfaceColor, -0.1))
            ctx.fillStyle = sg
            ctx.globalAlpha = 0.92
            ctx.fill()
            ctx.globalAlpha = 1
            ctx.strokeStyle = 'rgba(255, 250, 235, 0.35)'
            ctx.lineWidth = 0.8
            ctx.stroke()
            if (glass.mixDone && glass.mixType === 'shake') {
                // silky foam head
                ctx.beginPath()
                ctx.ellipse(0, 0, sw * 0.96, rimRy * 0.75, 0, 0, Math.PI * 2)
                ctx.fillStyle = 'rgba(255, 246, 228, 0.78)'
                ctx.fill()
                ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
                for (let i = 0; i < 6; i++) {
                    ctx.beginPath()
                    ctx.arc(
                        Math.sin(i * 2.3) * sw * 0.6,
                        Math.cos(i * 1.7) * rimRy * 0.35,
                        1.2,
                        0,
                        Math.PI * 2
                    )
                    ctx.fill()
                }
            }
            ctx.restore()
        }

        ctx.restore()

        // Bar spoon while stirring
        if (
            !mini &&
            glass.mixType === 'stir' &&
            glass.mixProgress > 0 &&
            !glass.mixDone
        ) {
            const sx = cx + Math.sin(this.time * 12) * topHalf * 0.35
            ctx.save()
            const g = ctx.createLinearGradient(sx - 2, 0, sx + 2, 0)
            g.addColorStop(0, '#9aa0a6')
            g.addColorStop(0.5, '#f4f5f6')
            g.addColorStop(1, '#7c8187')
            ctx.strokeStyle = g
            ctx.lineWidth = 2.2
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(sx + topHalf * 0.5, topY - gh * 0.35)
            ctx.lineTo(sx, innerBot - 6)
            ctx.stroke()
            ctx.restore()
        }

        // Thick refracting base
        const ih = halfAt(innerBot)
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(cx - ih, innerBot)
        ctx.quadraticCurveTo(cx, innerBot + rimRy * 0.7, cx + ih, innerBot)
        ctx.lineTo(cx + botHalf, baseY - rimRy * 0.4)
        ctx.quadraticCurveTo(
            cx,
            baseY + rimRy * 0.9,
            cx - botHalf,
            baseY - rimRy * 0.4
        )
        ctx.closePath()
        const bg = ctx.createLinearGradient(cx - botHalf, 0, cx + botHalf, 0)
        bg.addColorStop(0, 'rgba(255, 250, 240, 0.28)')
        bg.addColorStop(
            0.5,
            blended && fill > 0.05
                ? rgba(blended, 0.3)
                : 'rgba(255, 250, 240, 0.08)'
        )
        bg.addColorStop(1, 'rgba(255, 250, 240, 0.22)')
        ctx.fillStyle = bg
        ctx.fill()
        ctx.restore()

        // Walls
        ctx.save()
        outerPath()
        ctx.clip()
        const wl = ctx.createLinearGradient(
            cx - topHalf,
            0,
            cx - topHalf + wall * 2.2,
            0
        )
        wl.addColorStop(0, 'rgba(255, 252, 245, 0.42)')
        wl.addColorStop(1, 'rgba(255, 252, 245, 0)')
        ctx.fillStyle = wl
        ctx.fillRect(cx - topHalf, topY, wall * 2.2, gh)
        const wr = ctx.createLinearGradient(
            cx + topHalf,
            0,
            cx + topHalf - wall * 2.2,
            0
        )
        wr.addColorStop(0, 'rgba(255, 252, 245, 0.32)')
        wr.addColorStop(1, 'rgba(255, 252, 245, 0)')
        ctx.fillStyle = wr
        ctx.fillRect(cx + topHalf - wall * 2.2, topY, wall * 2.2, gh)

        // Specular highlights
        const hx = cx - topHalf * 0.62
        const hl = ctx.createLinearGradient(hx - 3, 0, hx + 5, 0)
        hl.addColorStop(0, 'rgba(255, 255, 255, 0)')
        hl.addColorStop(0.5, 'rgba(255, 255, 255, 0.5)')
        hl.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = hl
        ctx.fillRect(hx - 3, topY + gh * 0.14, 8, gh * 0.62)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
        ctx.fillRect(cx + topHalf * 0.6, topY + gh * 0.2, 2, gh * 0.45)

        // Etched jigger marks (quarter lines) on the right wall
        if (!mini) {
            ctx.strokeStyle = 'rgba(255, 250, 240, 0.32)'
            ctx.lineWidth = 1
            for (const mark of [0.25, 0.5, 0.75, 1]) {
                const y = innerBot - innerH * mark
                const hw = halfAt(y)
                ctx.beginPath()
                ctx.moveTo(
                    cx + hw - wall - (mark === 0.5 || mark === 1 ? 9 : 5),
                    y
                )
                ctx.lineTo(cx + hw - wall - 1, y)
                ctx.stroke()
            }
        }

        // Condensation when iced
        if (glass.hasIce && !mini) {
            for (const [rx, ry, r] of DROPLETS) {
                const y = topY + gh * (0.25 + ry * 0.62)
                if (fill > 0.05 && y < liquidTop) {
                    continue
                }
                const x = cx + (rx * 2 - 1) * halfAt(y) * 0.85
                ctx.beginPath()
                ctx.arc(x, y, r, 0, Math.PI * 2)
                ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
                ctx.fill()
                ctx.beginPath()
                ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, Math.PI * 2)
                ctx.fillStyle = 'rgba(255, 255, 255, 0.6)'
                ctx.fill()
            }
        }
        ctx.restore()

        // Outline
        outerPath()
        ctx.strokeStyle = glass.spilled
            ? 'rgba(255, 138, 122, 0.85)'
            : 'rgba(255, 250, 240, 0.22)'
        ctx.lineWidth = glass.spilled ? 1.6 : 1
        ctx.stroke()

        // Front rim
        ctx.beginPath()
        ctx.ellipse(cx, topY, topHalf, rimRy, 0, 0, Math.PI)
        ctx.strokeStyle = 'rgba(255, 252, 245, 0.6)'
        ctx.lineWidth = mini ? 1.2 : 1.8
        ctx.stroke()
        ctx.beginPath()
        ctx.ellipse(cx, topY, topHalf, rimRy, 0, Math.PI * 1.05, Math.PI * 1.35)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.lineWidth = mini ? 1.2 : 2
        ctx.stroke()

        if (glass.hasGarnish) {
            this.drawGarnish(
                ctx,
                cx + topHalf * 0.72,
                topY + 1,
                pickGarnishVisual(glass),
                gw / 110
            )
        }

        ctx.restore()
    }

    private drawIceCube(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        s: number,
        ang: number,
        alpha: number
    ): void {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(ang)
        ctx.globalAlpha = alpha
        const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2)
        g.addColorStop(0, 'rgba(255, 255, 255, 0.62)')
        g.addColorStop(0.5, 'rgba(225, 242, 250, 0.22)')
        g.addColorStop(1, 'rgba(200, 228, 240, 0.4)')
        ctx.beginPath()
        ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.22)
        ctx.fillStyle = g
        ctx.fill()
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
        ctx.lineWidth = 0.9
        ctx.stroke()
        // inner facet
        ctx.beginPath()
        ctx.roundRect(-s * 0.28, -s * 0.3, s * 0.5, s * 0.46, s * 0.12)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(-s * 0.36, -s * 0.2)
        ctx.lineTo(-s * 0.36, s * 0.15)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
        ctx.lineWidth = 1.2
        ctx.lineCap = 'round'
        ctx.stroke()
        ctx.restore()
    }

    private drawFizz(
        ctx: CanvasRenderingContext2D,
        cx: number,
        spread: number,
        topY: number,
        botY: number
    ): void {
        const span = Math.max(8, botY - topY)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
        for (let i = 0; i < 12; i++) {
            const cycle = (this.time * (0.7 + (i % 4) * 0.25) + i * 0.19) % 1
            const y = botY - cycle * span
            const x = cx + Math.sin(i * 4.3 + this.time * 1.5) * spread
            ctx.beginPath()
            ctx.arc(x, y, 0.7 + (i % 3) * 0.45, 0, Math.PI * 2)
            ctx.fill()
        }
    }

    private drawGarnish(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        kind: 'lemon' | 'lime' | 'cherry',
        scale: number
    ): void {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(scale, scale)
        if (kind === 'cherry') {
            // silver pick
            ctx.strokeStyle = '#d8dce0'
            ctx.lineWidth = 1.6
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(-16, 22)
            ctx.lineTo(8, -16)
            ctx.stroke()
            ctx.fillStyle = '#d8dce0'
            ctx.beginPath()
            ctx.arc(8, -16, 2, 0, Math.PI * 2)
            ctx.fill()
            // cherry
            const g = ctx.createRadialGradient(-6, -2, 1, -3, 1, 10)
            g.addColorStop(0, '#ff5b6e')
            g.addColorStop(0.5, '#a3122b')
            g.addColorStop(1, '#4d0612')
            ctx.beginPath()
            ctx.arc(-3, 1, 8.5, 0, Math.PI * 2)
            ctx.fillStyle = g
            ctx.fill()
            ctx.beginPath()
            ctx.ellipse(-6, -3, 2.6, 1.6, -0.6, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
            ctx.fill()
            // stem
            ctx.strokeStyle = '#5b3a1a'
            ctx.lineWidth = 1.4
            ctx.beginPath()
            ctx.moveTo(-3, -7)
            ctx.quadraticCurveTo(2, -16, 10, -20)
            ctx.stroke()
        } else {
            const rind = kind === 'lime' ? '#4f8a2b' : '#e2b32a'
            const pith = kind === 'lime' ? '#e4f2c8' : '#fbf2cf'
            const pulp = kind === 'lime' ? '#a9cf5c' : '#f6d65a'
            ctx.rotate(-0.35)
            // wheel standing on the rim
            ctx.beginPath()
            ctx.arc(0, -4, 13, 0, Math.PI * 2)
            ctx.fillStyle = rind
            ctx.fill()
            ctx.beginPath()
            ctx.arc(0, -4, 11.2, 0, Math.PI * 2)
            ctx.fillStyle = pith
            ctx.fill()
            for (let i = 0; i < 8; i++) {
                const a0 = (i / 8) * Math.PI * 2 + 0.06
                const a1 = ((i + 1) / 8) * Math.PI * 2 - 0.06
                ctx.beginPath()
                ctx.moveTo(0, -4)
                ctx.arc(0, -4, 9.6, a0, a1)
                ctx.closePath()
                ctx.fillStyle = pulp
                ctx.fill()
            }
            ctx.beginPath()
            ctx.arc(-3.5, -8, 3, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
            ctx.fill()
            // slit notch onto the rim
            ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
            ctx.fillRect(-0.8, 3, 1.6, 6)
        }
        ctx.restore()
    }

    /* ------------------------------------------------------------ */
    /*  Pour                                                        */
    /* ------------------------------------------------------------ */

    private drawPour(
        ctx: CanvasRenderingContext2D,
        ingredient: IngredientId,
        geom: GlassGeom,
        w: number
    ): void {
        const def = BOTTLE_BY_ID[ingredient]
        const spoutX = Math.min(w - 40, geom.cx + geom.gw * 0.42)
        const spoutY = Math.max(10, geom.baseY - geom.gh - 46)
        const targetX = geom.cx + geom.gw * 0.04
        const targetY = this.surfaceY
        const tilt = 2.35

        // Tilted bottle, neck down toward the glass, body off to the upper right
        ctx.save()
        ctx.translate(spoutX, spoutY)
        ctx.rotate(tilt)
        const bg = ctx.createLinearGradient(0, -14, 0, 14)
        bg.addColorStop(0, def.darkColor)
        bg.addColorStop(0.4, def.color)
        bg.addColorStop(0.55, def.lightColor)
        bg.addColorStop(1, def.darkColor)
        ctx.fillStyle = bg
        ctx.beginPath()
        ctx.moveTo(-6, -5)
        ctx.lineTo(-30, -6)
        ctx.quadraticCurveTo(-46, -16, -66, -17)
        ctx.lineTo(-110, -17)
        ctx.lineTo(-110, 17)
        ctx.lineTo(-66, 17)
        ctx.quadraticCurveTo(-46, 16, -30, 6)
        ctx.lineTo(-6, 5)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
        ctx.fillRect(-100, -11, 60, 2.5)
        // chrome speed pourer
        const mg = ctx.createLinearGradient(0, -4, 0, 4)
        mg.addColorStop(0, '#80868d')
        mg.addColorStop(0.5, '#f2f4f6')
        mg.addColorStop(1, '#6c7178')
        ctx.fillStyle = '#2a211c'
        ctx.fillRect(-12, -5.5, 7, 11)
        ctx.fillStyle = mg
        ctx.beginPath()
        ctx.moveTo(-5, -3)
        ctx.lineTo(8, -1.8)
        ctx.lineTo(8, 1.8)
        ctx.lineTo(-5, 3)
        ctx.closePath()
        ctx.fill()
        ctx.restore()

        // spout tip position after rotation
        const tipX = spoutX + Math.cos(tilt) * 8
        const tipY = spoutY + Math.sin(tilt) * 8
        const wob = Math.sin(this.time * 30) * 0.8

        ctx.save()
        const sg = ctx.createLinearGradient(targetX - 3, 0, targetX + 3, 0)
        sg.addColorStop(0, rgba(def.color, 0.75))
        sg.addColorStop(0.45, rgba(def.lightColor, 0.95))
        sg.addColorStop(1, rgba(def.color, 0.75))
        ctx.fillStyle = sg
        ctx.beginPath()
        ctx.moveTo(tipX - 1.8, tipY)
        ctx.quadraticCurveTo(
            targetX + 8,
            tipY + 8,
            targetX - 1.4 + wob,
            targetY
        )
        ctx.lineTo(targetX + 1.6 + wob, targetY)
        ctx.quadraticCurveTo(targetX + 11, tipY + 6, tipX + 1.8, tipY)
        ctx.closePath()
        ctx.fill()
        // splash ring
        ctx.beginPath()
        ctx.ellipse(
            targetX + wob,
            targetY,
            6 + Math.sin(this.time * 20) * 1.5,
            1.8,
            0,
            0,
            Math.PI * 2
        )
        ctx.strokeStyle = rgba(def.lightColor, 0.7)
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.restore()
    }

    /* ------------------------------------------------------------ */
    /*  Hints, particles, floats                                    */
    /* ------------------------------------------------------------ */

    private drawHints(
        ctx: CanvasRenderingContext2D,
        state: RunState,
        glass: GlassState,
        geom: GlassGeom
    ): void {
        const y = Math.min(this.height - 12, geom.baseY + geom.gw * 0.3 + 16)
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        let hint = ''
        let color = 'rgba(243, 233, 214, 0.7)'
        if (glass.spilled) {
            hint = 'Overflow — tap the drain'
            color = '#ff8a7a'
        } else if (
            !this.hasPoured &&
            glass.totalFill === 0 &&
            state.drinksServed === 0
        ) {
            hint = 'Hold a bottle to pour'
        } else if (
            !this.hasServed &&
            state.drinksServed === 0 &&
            glass.totalFill > 0.1 &&
            !glass.pourStreamIngredient
        ) {
            hint = 'Tap a guest or swipe up to serve'
        }
        if (hint) {
            ctx.font = `italic 13px ${SERIF}`
            ctx.globalAlpha = 0.65 + Math.sin(this.time * 3) * 0.2
            ctx.fillStyle = color
            ctx.fillText(hint, geom.cx, y)
            ctx.globalAlpha = 1
        }

        if (glass.pourStreamIngredient && !glass.spilled) {
            const pct = Math.round(Math.min(100, glass.totalFill * 100))
            ctx.font = `600 15px ${SERIF}`
            if (this.hitZones.secondaryCoaster) {
                // Two coasters: the left side is taken, float above the rim
                const tx = geom.cx - geom.gw * 0.12
                const ty = geom.baseY - geom.gh - geom.gw * 0.16
                ctx.textAlign = 'center'
                ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
                ctx.fillText(`${pct}%`, tx + 1, ty + 1)
                ctx.fillStyle = '#f3e9d6'
                ctx.fillText(`${pct}%`, tx, ty)
                ctx.restore()
                return
            }
            ctx.textAlign = 'right'
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
            const tx = geom.cx - geom.gw * 0.62
            const ty = this.surfaceY
            ctx.fillText(`${pct}%`, tx + 1, ty + 1)
            ctx.fillStyle = '#f3e9d6'
            ctx.fillText(`${pct}%`, tx, ty)
            ctx.beginPath()
            ctx.moveTo(tx + 4, ty)
            ctx.lineTo(geom.cx - geom.gw * 0.5, ty)
            ctx.strokeStyle = 'rgba(243, 233, 214, 0.5)'
            ctx.lineWidth = 1
            ctx.stroke()
        }
        ctx.restore()
    }

    private updateAndDrawParticles(
        ctx: CanvasRenderingContext2D,
        dt: number
    ): void {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i]
            p.life += dt
            if (p.life >= p.maxLife) {
                this.particles.splice(i, 1)
                continue
            }
            const t = p.life / p.maxLife
            ctx.save()
            ctx.globalAlpha = p.alpha * (1 - t)
            if (p.kind === 'ring') {
                ctx.beginPath()
                ctx.ellipse(
                    p.x,
                    p.y,
                    p.radius * (1 + t * 0.6),
                    p.radius * 0.5 * (1 + t * 0.6),
                    0,
                    0,
                    Math.PI * 2
                )
                ctx.strokeStyle = p.color
                ctx.lineWidth = 2 * (1 - t)
                ctx.stroke()
            } else {
                p.x += p.vx * dt
                p.y += p.vy * dt
                p.vy += 260 * dt
                ctx.beginPath()
                ctx.arc(p.x, p.y, p.radius * (1 - t * 0.4), 0, Math.PI * 2)
                ctx.fillStyle = p.color
                if (p.kind === 'spark') {
                    ctx.shadowColor = p.color
                    ctx.shadowBlur = 6
                }
                ctx.fill()
            }
            ctx.restore()
        }
    }

    private updateAndDrawFloats(
        ctx: CanvasRenderingContext2D,
        dt: number
    ): void {
        for (let i = this.floats.length - 1; i >= 0; i--) {
            const f = this.floats[i]
            f.life += dt
            if (f.life >= f.maxLife) {
                this.floats.splice(i, 1)
                continue
            }
            f.y += f.vy * dt
            f.vy *= 0.94
            const t = f.life / f.maxLife
            const alpha = t < 0.7 ? 1 : (1 - t) / 0.3
            const pop = t < 0.12 ? 0.7 + (t / 0.12) * 0.3 : 1

            ctx.save()
            ctx.globalAlpha = Math.max(0, alpha)
            ctx.translate(f.x, f.y)
            ctx.scale(pop, pop)
            ctx.textAlign = 'center'
            ctx.textBaseline = 'alphabetic'
            ctx.font = f.big ? `700 30px ${SERIF}` : `italic 600 19px ${SERIF}`
            ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'
            ctx.shadowBlur = 8
            ctx.shadowOffsetY = 2
            ctx.fillStyle = f.color
            ctx.fillText(f.text, 0, 0)
            if (f.subtext) {
                ctx.font = `600 10px ${SANS}`
                ctx.fillStyle = 'rgba(243, 233, 214, 0.9)'
                ctx.fillText(f.subtext.toUpperCase(), 0, 15)
            }
            ctx.restore()
        }
    }
}
