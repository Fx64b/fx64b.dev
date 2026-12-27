import { BOTTLE_BY_ID } from '../sim/catalog'
import type {
    GlassState,
    IngredientId,
    RunState,
    ServeGrade,
    VibeTier,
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
    kind: 'drop' | 'spark' | 'bubble' | 'ring'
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

function hexToRgb(hex: string): [number, number, number] {
    const clean = hex.replace('#', '')
    const num = parseInt(clean, 16)
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function blendLayersColor(glass: GlassState): string {
    if (glass.layers.length === 0) {
        return '#d97706'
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
        return '#d97706'
    }
    return `rgb(${Math.round(r / total)}, ${Math.round(g / total)}, ${Math.round(b / total)})`
}

function pickGarnishVisual(glass: GlassState): 'lemon' | 'lime' | 'cherry' {
    const hasGin = glass.layers.some((l) => l.ingredient === 'gin')
    const hasWhiskey = glass.layers.some((l) => l.ingredient === 'whiskey')
    const hasCassis = glass.layers.some((l) => l.ingredient === 'cassis')
    const hasVermouth = glass.layers.some((l) => l.ingredient === 'vermouth')
    if (hasWhiskey || hasCassis || hasVermouth) {
        return 'cherry'
    }
    if (hasGin) {
        return 'lime'
    }
    return 'lemon'
}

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

    triggerPourSplash(ingredient: IngredientId): void {
        const def = BOTTLE_BY_ID[ingredient]
        this.sloshAmp = Math.min(1, this.sloshAmp + 0.14)
        if (this.particles.length > 90) {
            return
        }
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY
        this.particles.push({
            x: cx + (Math.random() - 0.5) * 18,
            y: cy - 8,
            vx: (Math.random() - 0.5) * 65,
            vy: -35 - Math.random() * 55,
            radius: 2 + Math.random() * 2.5,
            color: def.lightColor,
            alpha: 0.9,
            life: 0,
            maxLife: 0.35 + Math.random() * 0.2,
            kind: 'drop',
        })
    }

    triggerSpill(): void {
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY - 26
        for (let i = 0; i < 20; i++) {
            const angle = Math.random() * Math.PI * 2
            const speed = 40 + Math.random() * 110
            this.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 35,
                radius: 3 + Math.random() * 4,
                color: '#f59e0b',
                alpha: 0.95,
                life: 0,
                maxLife: 0.55 + Math.random() * 0.25,
                kind: 'drop',
            })
        }
        this.addFloat('OVERFLOW!', 'Tap Dump', '#fb7185')
    }

    triggerIce(): void {
        this.sloshAmp = Math.min(1, this.sloshAmp + 0.5)
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY - 12
        for (let i = 0; i < 8; i++) {
            this.particles.push({
                x: cx + (Math.random() - 0.5) * 28,
                y: cy,
                vx: (Math.random() - 0.5) * 70,
                vy: -40 - Math.random() * 45,
                radius: 2 + Math.random() * 2,
                color: '#e0f2fe',
                alpha: 0.9,
                life: 0,
                maxLife: 0.4,
                kind: 'spark',
            })
        }
    }

    triggerGarnish(): void {
        const cx = this.hitZones.glassCenterX + 34
        const cy = this.hitZones.glassCenterY - 52
        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2
            this.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(a) * 48,
                vy: Math.sin(a) * 48,
                radius: 2.2,
                color: '#fde047',
                alpha: 1,
                life: 0,
                maxLife: 0.42,
                kind: 'spark',
            })
        }
    }

    triggerMixBurst(): void {
        const cx = this.hitZones.glassCenterX
        const cy = this.hitZones.glassCenterY
        this.particles.push({
            x: cx,
            y: cy,
            vx: 0,
            vy: 0,
            radius: 42,
            color: '#f6c96b',
            alpha: 0.9,
            life: 0,
            maxLife: 0.45,
            kind: 'ring',
        })
        this.addFloat('MIXED!', undefined, '#f6c96b')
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

        if (grade !== 'rejected') {
            this.slideGhosts.push({
                glass: {
                    ...glassSnapshot,
                    layers: glassSnapshot.layers.map((l) => ({ ...l })),
                },
                targetSeatRatio,
                progress: 0,
            })
            const color =
                grade === 'crisp'
                    ? '#fde047'
                    : grade === 'good'
                      ? '#86efac'
                      : '#fdba74'
            this.addFloat(`+$${tip}`, reason, color)
            const cx = this.hitZones.glassCenterX
            const cy = this.hitZones.glassCenterY - 24
            const count = grade === 'crisp' ? 18 : 10
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2
                const spd = 55 + Math.random() * 110
                this.particles.push({
                    x: cx,
                    y: cy,
                    vx: Math.cos(a) * spd,
                    vy: Math.sin(a) * spd - 45,
                    radius: 2.4 + Math.random() * 2.2,
                    color,
                    alpha: 1,
                    life: 0,
                    maxLife: 0.55 + Math.random() * 0.25,
                    kind: 'spark',
                })
            }
        } else {
            this.addFloat('REJECTED', reason, '#fb7185')
        }
    }

    addFloat(text: string, subtext: string | undefined, color: string): void {
        this.floats.push({
            x: this.hitZones.glassCenterX,
            y: this.hitZones.glassCenterY - 38,
            vy: -42,
            text,
            subtext,
            color,
            life: 0,
            maxLife: 1.15,
        })
    }

    render(state: RunState, dt: number): void {
        const ctx = this.ctx
        const w = this.width
        const h = this.height
        this.time += dt
        this.sloshPhase += dt * (4.5 + this.sloshAmp * 9)
        this.sloshAmp = Math.max(0, this.sloshAmp - dt * 1.4)

        const activeGlass = state.glasses[state.activeCoaster]
        if (activeGlass.shakeEnergy > 0.1) {
            this.sloshAmp = Math.max(
                this.sloshAmp,
                activeGlass.shakeEnergy * 0.9
            )
        }

        ctx.save()
        ctx.scale(this.dpr, this.dpr)

        // 1. Warm mahogany wood counter backdrop
        this.drawBarSurface(ctx, w, h, state.vibeTier, state.vibe)

        // Compute centered mixing glass geometry responsive to canvas height
        const glassH = Math.min(h * 0.66, 146)
        const glassW = glassH * 0.72
        const centerX = state.coasterCount > 1 ? w * 0.55 : w * 0.5
        const centerY = h * 0.54

        this.hitZones = {
            glassCenterX: centerX,
            glassCenterY: centerY,
            glassRadius: Math.max(glassW, glassH) * 0.62,
            secondaryCoaster:
                state.coasterCount > 1
                    ? {
                          x: Math.max(54, w * 0.17),
                          y: centerY + 12,
                          r: 36,
                      }
                    : null,
        }

        // 2. Coaster leather mat under main glass
        this.drawCoaster(
            ctx,
            centerX,
            centerY + glassH * 0.44,
            glassW * 0.72,
            true
        )

        // 3. Secondary prep coaster (if unlocked)
        if (state.coasterCount > 1 && this.hitZones.secondaryCoaster) {
            const otherIdx = state.activeCoaster === 0 ? 1 : 0
            const otherGlass = state.glasses[otherIdx]
            const sc = this.hitZones.secondaryCoaster
            this.drawCoaster(ctx, sc.x, sc.y + 24, 30, false)
            this.drawGlass(ctx, otherGlass, sc.x, sc.y, 44, 58, true)
            ctx.fillStyle = 'rgba(245, 235, 214, 0.72)'
            ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.fillText('SWAP', sc.x, sc.y + 42)
        }

        // 4. Sliding served ghost glasses
        for (let i = this.slideGhosts.length - 1; i >= 0; i--) {
            const g = this.slideGhosts[i]
            g.progress += dt * 3.1
            if (g.progress >= 1) {
                this.slideGhosts.splice(i, 1)
                continue
            }
            const ease = 1 - Math.pow(1 - g.progress, 3)
            const gx = centerX + (g.targetSeatRatio * w - centerX) * ease
            const gy = centerY - ease * (h * 0.65)
            const scale = 1 - ease * 0.52
            ctx.save()
            ctx.globalAlpha = 1 - ease * 0.85
            this.drawGlass(
                ctx,
                g.glass,
                gx,
                gy,
                glassW * scale,
                glassH * scale,
                true
            )
            ctx.restore()
        }

        // 5. Main active cocktail glass with shake/dump motion
        let drawX = centerX
        let drawY = centerY
        let rot = 0
        if (activeGlass.shakeEnergy > 0.02) {
            const amp = activeGlass.shakeEnergy * 8
            drawX += Math.sin(this.time * 48) * amp
            drawY += Math.cos(this.time * 36) * amp * 0.4
            rot = Math.sin(this.time * 48) * 0.09 * activeGlass.shakeEnergy
        }
        if (activeGlass.dumpTimer > 0) {
            const p = 1 - activeGlass.dumpTimer / 0.28
            rot = -p * 1.15
            drawX -= p * 28
            drawY += p * 12
        }

        // Spill puddle under glass
        if (activeGlass.spilled) {
            this.drawSpillPuddle(ctx, centerX, centerY + glassH * 0.44, glassW)
        }

        ctx.save()
        ctx.translate(drawX, drawY)
        ctx.rotate(rot)
        this.drawGlass(ctx, activeGlass, 0, 0, glassW, glassH, false)
        ctx.restore()

        // 6. Active pour stream from tilted bottle neck
        if (activeGlass.pourStreamIngredient) {
            this.drawPourStream(
                ctx,
                activeGlass.pourStreamIngredient,
                centerX,
                centerY,
                glassW,
                glassH,
                activeGlass.totalFill
            )
        }

        // 7. Subtle swipe/mix guidance badge right next to the glass when helpful
        this.drawMatHints(
            ctx,
            state,
            activeGlass,
            centerX,
            centerY,
            glassW,
            glassH
        )

        // 8. Particles & floating score pops
        this.updateAndDrawParticles(ctx, dt)
        this.updateAndDrawFloats(ctx, dt)

        ctx.restore()
    }

    private drawBarSurface(
        ctx: CanvasRenderingContext2D,
        w: number,
        h: number,
        vibeTier: VibeTier,
        vibe: number
    ): void {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h)
        bgGrad.addColorStop(0, '#1e120c')
        bgGrad.addColorStop(0.45, '#2b1810')
        bgGrad.addColorStop(1, '#1a0f0a')
        ctx.fillStyle = bgGrad
        ctx.fillRect(0, 0, w, h)

        // Subtle horizontal mahogany wood grain
        ctx.strokeStyle = 'rgba(255, 214, 165, 0.035)'
        ctx.lineWidth = 1
        for (let y = 12; y < h; y += 16) {
            ctx.beginPath()
            ctx.moveTo(0, y)
            ctx.bezierCurveTo(
                w * 0.33,
                y + Math.sin(y * 0.1) * 3,
                w * 0.66,
                y - Math.cos(y * 0.08) * 3,
                w,
                y
            )
            ctx.stroke()
        }

        // Warm neon ambience glow scaling with Room Vibe
        const vibeAlpha = 0.08 + (vibe / 100) * 0.24
        const glowColor =
            vibeTier === 'electric'
                ? `rgba(251, 191, 36, ${vibeAlpha})`
                : vibeTier === 'buzzing'
                  ? `rgba(242, 107, 78, ${vibeAlpha})`
                  : vibeTier === 'cozy'
                    ? `rgba(230, 169, 70, ${vibeAlpha * 0.85})`
                    : `rgba(180, 120, 70, ${vibeAlpha * 0.55})`

        const radial = ctx.createRadialGradient(
            w * 0.5,
            h * 0.25,
            10,
            w * 0.5,
            h * 0.45,
            Math.max(w, h) * 0.72
        )
        radial.addColorStop(0, glowColor)
        radial.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = radial
        ctx.fillRect(0, 0, w, h)

        // Brass bar rail accent at top edge of mat
        const railGrad = ctx.createLinearGradient(0, 0, w, 0)
        railGrad.addColorStop(0, 'rgba(180, 128, 56, 0.15)')
        railGrad.addColorStop(0.5, 'rgba(246, 201, 107, 0.55)')
        railGrad.addColorStop(1, 'rgba(180, 128, 56, 0.15)')
        ctx.fillStyle = railGrad
        ctx.fillRect(0, 0, w, 2)
    }

    private drawCoaster(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        rx: number,
        primary: boolean
    ): void {
        const ry = rx * 0.28
        ctx.save()
        ctx.beginPath()
        ctx.ellipse(x, y + 3, rx * 1.04, ry * 1.1, 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
        ctx.fill()

        ctx.beginPath()
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
        ctx.fillStyle = primary ? '#3a2216' : '#2d1a11'
        ctx.fill()
        ctx.lineWidth = primary ? 1.5 : 1
        ctx.strokeStyle = primary
            ? 'rgba(230, 169, 70, 0.48)'
            : 'rgba(230, 169, 70, 0.26)'
        ctx.stroke()
        ctx.restore()
    }

    private drawSpillPuddle(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        glassW: number
    ): void {
        const pulse = 1 + Math.sin(this.time * 8) * 0.04
        ctx.save()
        ctx.beginPath()
        ctx.ellipse(
            x,
            y + 2,
            glassW * 0.98 * pulse,
            glassW * 0.28 * pulse,
            0,
            0,
            Math.PI * 2
        )
        ctx.fillStyle = 'rgba(245, 158, 11, 0.38)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.restore()
    }

    private drawGlass(
        ctx: CanvasRenderingContext2D,
        glass: GlassState,
        cx: number,
        cy: number,
        gw: number,
        gh: number,
        mini: boolean
    ): void {
        const topHalf = gw * 0.52
        const botHalf = gw * 0.39
        const topY = cy - gh * 0.5
        const botY = cy + gh * 0.46
        const innerBotY = botY - gh * 0.09
        const innerH = innerBotY - (topY + gh * 0.08)

        const glassPath = () => {
            ctx.beginPath()
            ctx.moveTo(cx - topHalf, topY)
            ctx.lineTo(cx + topHalf, topY)
            ctx.lineTo(cx + botHalf, botY)
            ctx.quadraticCurveTo(cx, botY + gh * 0.05, cx - botHalf, botY)
            ctx.closePath()
        }

        // Back glass tint
        ctx.save()
        glassPath()
        ctx.fillStyle = 'rgba(255, 248, 235, 0.07)'
        ctx.fill()

        // Clip interior for liquid + ice + fizz
        ctx.clip()

        const clampedFill = Math.min(1.04, glass.totalFill)
        if (clampedFill > 0.005) {
            if (glass.mixDone) {
                const blended = blendLayersColor(glass)
                const liquidTopY = innerBotY - innerH * Math.min(1, clampedFill)
                this.drawLiquidBand(
                    ctx,
                    cx,
                    topHalf + 4,
                    liquidTopY,
                    innerBotY + 8,
                    blended,
                    blended,
                    !mini
                )
                // Shaken frothy foam crown
                if (glass.mixType === 'shake') {
                    ctx.fillStyle = 'rgba(255, 250, 240, 0.72)'
                    ctx.fillRect(
                        cx - topHalf,
                        liquidTopY - 3,
                        topHalf * 2,
                        mini ? 4 : 7
                    )
                }
            } else {
                let accum = 0
                for (let i = 0; i < glass.layers.length; i++) {
                    const layer = glass.layers[i]
                    const def = BOTTLE_BY_ID[layer.ingredient]
                    const startY = innerBotY - innerH * Math.min(1, accum)
                    accum += layer.amount
                    const endY = innerBotY - innerH * Math.min(1.03, accum)
                    const isTop = i === glass.layers.length - 1
                    this.drawLiquidBand(
                        ctx,
                        cx,
                        topHalf + 4,
                        endY,
                        startY + 2,
                        def.color,
                        def.lightColor,
                        isTop && !mini
                    )
                    if (def.fizzy && !mini) {
                        this.drawFizzBubbles(
                            ctx,
                            cx,
                            botHalf * 0.8,
                            endY,
                            startY
                        )
                    }
                }
            }
        }

        // Floating ice cubes
        if (glass.hasIce) {
            const surfaceY =
                clampedFill > 0.1
                    ? innerBotY - innerH * Math.min(0.92, clampedFill) + 12
                    : innerBotY - 14
            const cubeSize = mini ? 10 : 18
            const offsets = mini
                ? [
                      [-8, 0, -0.2],
                      [7, -3, 0.25],
                  ]
                : [
                      [-18, 2, -0.22],
                      [2, -6, 0.18],
                      [18, 5, -0.14],
                  ]
            for (let i = 0; i < offsets.length; i++) {
                const [ox, oy, ang] = offsets[i]
                const bob = Math.sin(this.time * 3 + i * 2.1) * 1.8
                ctx.save()
                ctx.translate(cx + ox, surfaceY + oy + bob)
                ctx.rotate(
                    ang + Math.sin(this.sloshPhase + i) * this.sloshAmp * 0.25
                )
                ctx.fillStyle = 'rgba(224, 242, 254, 0.36)'
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)'
                ctx.lineWidth = mini ? 1 : 1.3
                ctx.beginPath()
                ctx.roundRect(
                    -cubeSize / 2,
                    -cubeSize / 2,
                    cubeSize,
                    cubeSize,
                    4
                )
                ctx.fill()
                ctx.stroke()
                ctx.restore()
            }
        }

        // Stir barspoon animation while actively stirring
        if (
            !mini &&
            glass.mixType === 'stir' &&
            glass.mixProgress > 0 &&
            !glass.mixDone
        ) {
            const spoonX = cx + Math.sin(this.time * 14) * (botHalf * 0.55)
            ctx.strokeStyle = '#f6c96b'
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.moveTo(spoonX, topY - 14)
            ctx.lineTo(spoonX * 0.4 + cx * 0.6, innerBotY - 8)
            ctx.stroke()
        }

        // Heavy glass bottom base
        ctx.fillStyle = 'rgba(255, 248, 235, 0.16)'
        ctx.fillRect(cx - topHalf, innerBotY, topHalf * 2, botY - innerBotY + 6)

        ctx.restore()

        // Measurement ticks on main glass (25%, 50%, 75%, 100%)
        if (!mini) {
            ctx.save()
            ctx.strokeStyle = 'rgba(245, 235, 214, 0.32)'
            ctx.fillStyle = 'rgba(245, 235, 214, 0.42)'
            ctx.lineWidth = 1
            ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace'
            ctx.textAlign = 'right'
            for (const mark of [0.25, 0.5, 0.75, 1.0]) {
                const y = innerBotY - innerH * mark
                const t = (y - topY) / (botY - topY)
                const half = topHalf + (botHalf - topHalf) * t
                ctx.beginPath()
                ctx.moveTo(cx + half - 10, y)
                ctx.lineTo(cx + half - 2, y)
                ctx.stroke()
                if (mark === 0.5 || mark === 1.0) {
                    ctx.fillText(
                        mark === 1.0 ? 'MAX' : '50%',
                        cx + half - 13,
                        y + 3
                    )
                }
            }
            ctx.restore()
        }

        // Glass outline & crisp specular reflections
        ctx.save()
        glassPath()
        ctx.strokeStyle = glass.spilled
            ? 'rgba(251, 113, 133, 0.88)'
            : 'rgba(245, 235, 214, 0.56)'
        ctx.lineWidth = mini ? 1.4 : 2.2
        ctx.stroke()

        // Left vertical highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
        ctx.lineWidth = mini ? 1.5 : 3
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(cx - topHalf + (mini ? 4 : 8), topY + 10)
        ctx.lineTo(cx - botHalf + (mini ? 4 : 8), botY - 12)
        ctx.stroke()

        // Rim ellipse
        ctx.beginPath()
        ctx.ellipse(cx, topY, topHalf, mini ? 2.5 : 4.5, 0, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(255, 248, 235, 0.48)'
        ctx.lineWidth = mini ? 1 : 1.5
        ctx.stroke()

        // Garnish perched on rim
        if (glass.hasGarnish) {
            this.drawGarnish(
                ctx,
                cx + topHalf - (mini ? 2 : 5),
                topY + (mini ? 1 : 2),
                pickGarnishVisual(glass),
                mini ? 0.55 : 1
            )
        }

        // Mix progress arc around glass
        if (!mini && glass.mixProgress > 0 && !glass.mixDone) {
            ctx.beginPath()
            ctx.arc(
                cx,
                cy,
                gw * 0.72,
                -Math.PI / 2,
                -Math.PI / 2 + Math.PI * 2 * glass.mixProgress
            )
            ctx.strokeStyle = '#f6c96b'
            ctx.lineWidth = 3.5
            ctx.lineCap = 'round'
            ctx.stroke()
        }

        ctx.restore()
    }

    private drawLiquidBand(
        ctx: CanvasRenderingContext2D,
        cx: number,
        halfW: number,
        topY: number,
        botY: number,
        color: string,
        lightColor: string,
        wavyTop: boolean
    ): void {
        const grad = ctx.createLinearGradient(
            cx - halfW,
            topY,
            cx + halfW,
            topY
        )
        grad.addColorStop(0, color)
        grad.addColorStop(0.35, lightColor)
        grad.addColorStop(0.7, color)
        grad.addColorStop(1, color)

        ctx.beginPath()
        if (wavyTop) {
            const wave = 2.5 + this.sloshAmp * 7
            ctx.moveTo(cx - halfW, topY)
            ctx.quadraticCurveTo(
                cx - halfW * 0.4,
                topY + Math.sin(this.sloshPhase) * wave,
                cx,
                topY
            )
            ctx.quadraticCurveTo(
                cx + halfW * 0.4,
                topY - Math.sin(this.sloshPhase) * wave,
                cx + halfW,
                topY
            )
        } else {
            ctx.moveTo(cx - halfW, topY)
            ctx.lineTo(cx + halfW, topY)
        }
        ctx.lineTo(cx + halfW, botY)
        ctx.lineTo(cx - halfW, botY)
        ctx.closePath()
        ctx.fillStyle = grad
        ctx.globalAlpha = 0.88
        ctx.fill()
        ctx.globalAlpha = 1
    }

    private drawFizzBubbles(
        ctx: CanvasRenderingContext2D,
        cx: number,
        spread: number,
        topY: number,
        botY: number
    ): void {
        const span = Math.max(8, botY - topY)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.58)'
        for (let i = 0; i < 8; i++) {
            const cycle = (this.time * (0.9 + (i % 3) * 0.3) + i * 0.27) % 1
            const y = botY - cycle * span
            const x = cx + Math.sin(i * 4.3 + this.time * 2) * spread
            ctx.beginPath()
            ctx.arc(x, y, 1.3 + (i % 2) * 0.7, 0, Math.PI * 2)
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
            // Brass cocktail pick + glossy ruby cherry
            ctx.strokeStyle = '#f6c96b'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(-12, 12)
            ctx.lineTo(10, -14)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(-2, 0, 8, 0, Math.PI * 2)
            ctx.fillStyle = '#be123c'
            ctx.fill()
            ctx.beginPath()
            ctx.arc(-5, -3, 2.5, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(255,255,255,0.6)'
            ctx.fill()
        } else {
            const rind = kind === 'lime' ? '#16a34a' : '#eab308'
            const pulp = kind === 'lime' ? '#bbf7d0' : '#fef08a'
            ctx.rotate(0.35)
            ctx.beginPath()
            ctx.arc(0, 0, 12, Math.PI, Math.PI * 2)
            ctx.closePath()
            ctx.fillStyle = rind
            ctx.fill()
            ctx.beginPath()
            ctx.arc(0, 0, 9.5, Math.PI, Math.PI * 2)
            ctx.closePath()
            ctx.fillStyle = pulp
            ctx.fill()
        }
        ctx.restore()
    }

    private drawPourStream(
        ctx: CanvasRenderingContext2D,
        ingredient: IngredientId,
        cx: number,
        cy: number,
        gw: number,
        gh: number,
        fill: number
    ): void {
        const def = BOTTLE_BY_ID[ingredient]
        const spoutX = cx + gw * 0.78
        const spoutY = Math.max(14, cy - gh * 0.72)
        const targetY = cy + gh * 0.37 - gh * 0.76 * Math.min(1, fill)

        ctx.save()
        // Tilted bottle neck silhouette
        ctx.translate(spoutX, spoutY)
        ctx.rotate(-0.62)
        ctx.fillStyle = def.darkColor
        ctx.strokeStyle = def.lightColor
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.roundRect(0, -10, 42, 20, 6)
        ctx.fill()
        ctx.stroke()
        // Brass speed pourer tip
        ctx.fillStyle = '#f6c96b'
        ctx.beginPath()
        ctx.roundRect(-10, -4, 12, 8, 2)
        ctx.fill()
        ctx.restore()

        // Arcing liquid stream
        ctx.save()
        ctx.strokeStyle = def.lightColor
        ctx.lineWidth = 5.5
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(spoutX - 6, spoutY + 4)
        ctx.quadraticCurveTo(cx + 6, spoutY + 12, cx, targetY)
        ctx.stroke()

        ctx.strokeStyle = def.color
        ctx.lineWidth = 3
        ctx.stroke()
        ctx.restore()
    }

    private drawMatHints(
        ctx: CanvasRenderingContext2D,
        state: RunState,
        glass: GlassState,
        cx: number,
        cy: number,
        gw: number,
        gh: number
    ): void {
        ctx.save()
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'

        if (glass.spilled) {
            ctx.fillStyle = '#fb7185'
            ctx.fillText('OVERFLOW — TAP DUMP', cx, cy + gh * 0.62)
        } else if (glass.totalFill >= 0.12 && !glass.pourStreamIngredient) {
            const pct = Math.round(Math.min(100, glass.totalFill * 100))
            ctx.fillStyle = 'rgba(245, 235, 214, 0.78)'
            const mixLabel = glass.mixDone
                ? `• ${glass.mixType === 'stir' ? 'STIRRED' : 'SHAKEN'}`
                : '• RUB TO MIX'
            ctx.fillText(
                `${pct}% FULL ${mixLabel} • SWIPE ↑ OR TAP GUEST`,
                cx,
                Math.min(this.height - 8, cy + gh * 0.62)
            )
        } else if (glass.totalFill === 0 && state.drinksServed === 0) {
            ctx.fillStyle = 'rgba(246, 201, 107, 0.85)'
            ctx.fillText(
                'HOLD A BOTTLE BELOW TO POUR',
                cx,
                Math.min(this.height - 8, cy + gh * 0.62)
            )
        }

        // Fill percentage pill beside glass during pour
        if (glass.pourStreamIngredient && !glass.spilled) {
            const pct = Math.round(Math.min(100, glass.totalFill * 100))
            const pillX = cx - gw * 0.88
            const pillY = cy - 6
            ctx.fillStyle = 'rgba(20, 13, 10, 0.84)'
            ctx.strokeStyle = 'rgba(246, 201, 107, 0.65)'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.roundRect(pillX - 24, pillY - 12, 48, 22, 11)
            ctx.fill()
            ctx.stroke()
            ctx.fillStyle = '#f6c96b'
            ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace'
            ctx.fillText(`${pct}%`, pillX, pillY + 3)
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
                ctx.arc(p.x, p.y, p.radius * (1 + t * 0.7), 0, Math.PI * 2)
                ctx.strokeStyle = p.color
                ctx.lineWidth = 3 * (1 - t)
                ctx.stroke()
            } else {
                p.x += p.vx * dt
                p.y += p.vy * dt
                p.vy += 240 * dt
                ctx.beginPath()
                ctx.arc(p.x, p.y, p.radius * (1 - t * 0.4), 0, Math.PI * 2)
                ctx.fillStyle = p.color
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

            ctx.save()
            ctx.globalAlpha = Math.max(0, alpha)
            ctx.textAlign = 'center'
            ctx.font = '800 20px ui-sans-serif, system-ui, sans-serif'
            ctx.fillStyle = 'rgba(15, 9, 6, 0.75)'
            ctx.fillText(f.text, f.x + 1, f.y + 1)
            ctx.fillStyle = f.color
            ctx.fillText(f.text, f.x, f.y)
            if (f.subtext) {
                ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif'
                ctx.fillStyle = '#f5ebd6'
                ctx.fillText(f.subtext, f.x, f.y + 15)
            }
            ctx.restore()
        }
    }
}
