import { SoundEngine } from '../audio/synth'
import { MatRenderer } from '../render/matCanvas'
import {
    ARCHETYPES,
    BOTTLE_BY_ID,
    PERK_BY_ID,
    RECIPE_BY_ID,
} from '../sim/catalog'
import {
    addGarnish,
    addIce,
    answerBanter,
    applyMixGesture,
    buyShopOffer,
    createRun,
    drainEvents,
    dumpGlass,
    getActiveGlass,
    getAvailableRecipes,
    proceedNextNight,
    rerollShop,
    serveBestMatchingGuest,
    serveGuest,
    switchCoaster,
    tickRun,
} from '../sim/engine'
import { dailySeedForDate, utcDateString } from '../sim/prng'
import {
    formatReceiptText,
    getVibeLabel,
    getVibeMultiplier,
    getVibeTier,
} from '../sim/scoring'
import { loadRecords, saveRunRecord } from '../sim/storage'
import type {
    GameMode,
    IngredientId,
    PerkId,
    RecipeDef,
    RunState,
    SavedRecords,
    ServeBreakdown,
} from '../sim/types'
import { renderBottleSvg, renderGuestPortraitSvg } from './portraits'

function formatClock(seconds: number): string {
    const s = Math.ceil(Math.max(0, seconds))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${String(r).padStart(2, '0')}`
}

function renderRecipeSteps(recipe: RecipeDef): string {
    const badges: string[] = []
    if (recipe.ice) {
        badges.push('<span class="step-pill">ICE</span>')
    }
    if (recipe.mix === 'shake') {
        badges.push('<span class="step-pill step-mix">SHAKE</span>')
    } else if (recipe.mix === 'stir') {
        badges.push('<span class="step-pill step-mix">STIR</span>')
    }
    if (recipe.garnish !== 'none') {
        badges.push('<span class="step-pill step-garnish">GARN</span>')
    }
    return badges.join('')
}

function renderRecipeLayersBar(recipe: RecipeDef): string {
    const entries = Object.entries(recipe.ingredients) as [
        IngredientId,
        number,
    ][]
    // Render bottom-to-top in a miniature glass column
    const segs = entries
        .map(([id, amt]) => {
            const b = BOTTLE_BY_ID[id]
            const pct = Math.round(amt * 100)
            return `<div class="layer-seg" style="height:${pct}%;background:${b.color};color:#17100c" title="${b.name} ${pct}%">
                <span>${b.shortCode}</span>
            </div>`
        })
        .join('')
    return `<div class="mini-glass" aria-label="Target pour layers">${segs}</div>`
}

export class LastCallApp {
    private root: HTMLElement
    private sound = new SoundEngine()
    private renderer: MatRenderer | null = null
    private state: RunState | null = null
    private records: SavedRecords = loadRecords()
    private activePour: IngredientId | null = null
    private activePourPointerId: number | null = null
    private bookOpen = false
    private lastBreakdown: ServeBreakdown | null = null
    private breakdownTimer = 0
    private receiptCopied = false
    private rafId: number | null = null
    private lastFrameTime = 0
    private lastGuestFingerprint = ''
    private lastBanterFingerprint = ''
    private lastToolFingerprint = ''
    private resizeObserver: ResizeObserver | null = null

    // Gesture tracking on mixing mat canvas
    private matDragPointerId: number | null = null
    private matDragStartX = 0
    private matDragStartY = 0
    private matLastX = 0
    private matAccumHoriz = 0
    private matServedSwipe = false

    constructor(root: HTMLElement) {
        this.root = root
        this.bindKeyboard()
        this.renderTitleScreen()
    }

    private startRun(mode: GameMode): void {
        this.sound.unlock()
        const dateStr = mode === 'daily' ? utcDateString() : null
        const seed =
            mode === 'daily' && dateStr
                ? dailySeedForDate(dateStr)
                : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
        this.state = createRun(mode, seed, dateStr)
        this.bookOpen = false
        this.lastBreakdown = null
        this.breakdownTimer = 0
        this.activePour = null
        this.receiptCopied = false
        this.mountPlayScreen()
        this.sound.setMusicActive(true, this.state.vibeTier)
        this.startLoop()
    }

    private startLoop(): void {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId)
        }
        this.lastFrameTime = performance.now()
        const step = (now: number) => {
            const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000)
            this.lastFrameTime = now
            this.tick(dt)
            this.rafId = requestAnimationFrame(step)
        }
        this.rafId = requestAnimationFrame(step)
    }

    private stopLoop(): void {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId)
            this.rafId = null
        }
        this.sound.stopPour()
    }

    private tick(dt: number): void {
        const state = this.state
        if (!state || state.phase !== 'playing') {
            return
        }

        // Snapshot glass before tick in case serve/spill happens
        tickRun(state, dt, this.activePour)

        const activeGlass = getActiveGlass(state)
        this.sound.updatePour(
            Boolean(activeGlass.pourStreamIngredient),
            activeGlass.totalFill
        )
        this.sound.setMusicActive(true, state.vibeTier)

        if (this.breakdownTimer > 0) {
            this.breakdownTimer = Math.max(0, this.breakdownTimer - dt)
            if (this.breakdownTimer === 0) {
                this.lastBreakdown = null
                this.syncBreakdownStrip()
            }
        }

        // Process simulation events for audio + canvas particles
        const events = drainEvents(state)
        for (const ev of events) {
            switch (ev.type) {
                case 'pour':
                    if (Math.random() < 0.35) {
                        this.renderer?.triggerPourSplash(ev.ingredient)
                    }
                    break
                case 'spill':
                    this.clearActivePour()
                    this.sound.playSpill()
                    this.renderer?.triggerSpill()
                    break
                case 'forgiving_rim':
                    this.clearActivePour()
                    this.sound.playGarnish()
                    this.renderer?.addFloat(
                        'SAVED!',
                        'Forgiving Rim',
                        '#86efac'
                    )
                    break
                case 'ice':
                    this.sound.playIce()
                    this.renderer?.triggerIce()
                    break
                case 'garnish':
                    this.sound.playGarnish()
                    this.renderer?.triggerGarnish()
                    break
                case 'mix_tick':
                    this.sound.playMixTick(ev.method)
                    break
                case 'mix_complete':
                    this.sound.playMixComplete()
                    this.renderer?.triggerMixBurst()
                    break
                case 'dump':
                    this.sound.playDump()
                    break
                case 'banter_result':
                    this.sound.playBanterResult(ev.success)
                    if (ev.success) {
                        this.renderer?.addFloat(
                            'CHARMED!',
                            '+1.25× Tip & Vibe',
                            '#f6c96b'
                        )
                    }
                    break
                case 'walkout':
                    this.sound.playWalkout()
                    this.renderer?.addFloat(
                        'WALKOUT!',
                        `${ev.guestName} left`,
                        '#fb7185'
                    )
                    break
                case 'night_clear':
                    this.activePour = null
                    this.sound.stopPour()
                    this.sound.setMusicActive(false, state.vibeTier)
                    this.sound.playNightClear()
                    this.stopLoop()
                    this.renderShopScreen()
                    return
                case 'run_over':
                    this.activePour = null
                    this.sound.stopPour()
                    this.sound.setMusicActive(false, state.vibeTier)
                    this.sound.playRunOver()
                    this.records = saveRunRecord(state)
                    this.stopLoop()
                    this.renderGameOverScreen()
                    return
            }
        }

        // Update canvas & lightweight DOM HUD
        this.renderer?.render(state, dt)
        this.syncPlayHud()
    }

    private handleServeSeat(seatIndex: number): void {
        const state = this.state
        if (!state || state.phase !== 'playing') {
            return
        }
        this.sound.unlock()
        const snapshot = { ...getActiveGlass(state) }
        const breakdown = serveGuest(state, seatIndex)
        if (!breakdown) {
            return
        }
        this.onServeComplete(seatIndex, snapshot, breakdown)
    }

    private handleServeBest(): void {
        const state = this.state
        if (!state || state.phase !== 'playing') {
            return
        }
        this.sound.unlock()
        const snapshot = { ...getActiveGlass(state) }
        const res = serveBestMatchingGuest(state)
        if (!res) {
            return
        }
        this.onServeComplete(res.seatIndex, snapshot, res.breakdown)
    }

    private onServeComplete(
        seatIndex: number,
        glassSnapshot: ReturnType<typeof getActiveGlass>,
        breakdown: ServeBreakdown
    ): void {
        const state = this.state
        if (!state) {
            return
        }
        this.sound.playServe(breakdown.grade, state.streak)
        this.renderer?.triggerServe(
            glassSnapshot,
            seatIndex,
            state.maxSeats,
            breakdown.grade,
            breakdown.tip,
            breakdown.reason
        )
        this.lastBreakdown = breakdown
        this.breakdownTimer = 2.8
        this.syncBreakdownStrip()
        this.syncPlayHud()
    }

    private renderTitleScreen(): void {
        this.stopLoop()
        this.renderer = null
        this.records = loadRecords()
        const today = utcDateString()
        const todayBest = this.records.dailyCompleted[today]

        this.root.innerHTML = `
            <main class="shell screen-title">
                <div class="title-card">
                    <div class="neon-sign">
                        <span class="neon-sub">SPEAKEASY BARKEEPER</span>
                        <h1 class="neon-title">LAST CALL</h1>
                    </div>
                    <p class="title-tagline">
                        Pour to exact ratios, read the room with quick banter, and turn excess tips into bar upgrades across endless nights.
                    </p>

                    <div class="how-strip">
                        <div class="how-item">
                            <strong>1. Pour &amp; Mix</strong>
                            <span>Hold bottles to match layers. Tap Ice/Garnish, rub glass to shake or stir.</span>
                        </div>
                        <div class="how-item">
                            <strong>2. Work the Room</strong>
                            <span>Tap 1-line guest banter to match their mood — boost patience, tips &amp; Room Vibe.</span>
                        </div>
                        <div class="how-item">
                            <strong>3. Beat the Quota</strong>
                            <span>Excess tips become shop cash for new bottles, a 2nd coaster, and combo perks.</span>
                        </div>
                    </div>

                    <div class="title-actions">
                        <button id="btn-start-standard" class="btn btn-primary" type="button">
                            <span>Open the Bar</span>
                            <small>Endless Night Shift</small>
                        </button>
                        <button id="btn-start-daily" class="btn btn-secondary" type="button">
                            <span>Daily Shift · ${today}</span>
                            <small>${
                                todayBest
                                    ? `Today's Best: Night ${todayBest.night} · $${todayBest.totalCash}`
                                    : 'Same seeded crowd for everyone today'
                            }</small>
                        </button>
                    </div>

                    ${
                        this.records.bestCash > 0
                            ? `<div class="records-row">
                                <div><span>BEST TAB</span><strong>$${this.records.bestCash.toLocaleString()}</strong></div>
                                <div><span>NIGHTS</span><strong>${this.records.bestNight}</strong></div>
                                <div><span>STREAK</span><strong>${this.records.bestStreak}×</strong></div>
                            </div>`
                            : ''
                    }
                </div>
            </main>
        `

        this.root
            .querySelector('#btn-start-standard')
            ?.addEventListener('click', () => this.startRun('standard'))
        this.root
            .querySelector('#btn-start-daily')
            ?.addEventListener('click', () => this.startRun('daily'))
    }

    private mountPlayScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        this.lastGuestFingerprint = ''
        this.lastBanterFingerprint = ''
        this.lastToolFingerprint = ''

        const bottleButtons = state.unlockedBottles
            .map((id) => {
                const b = BOTTLE_BY_ID[id]
                return `
                    <button
                        type="button"
                        class="bottle-pad"
                        data-bottle="${b.id}"
                        aria-label="Hold to pour ${b.name}"
                        style="--bottle-color:${b.color};--bottle-light:${b.lightColor}"
                    >
                        ${renderBottleSvg(b)}
                        <span class="bottle-name">${b.shortCode}</span>
                        <span class="key-hint">${b.keyHint}</span>
                    </button>
                `
            })
            .join('')

        this.root.innerHTML = `
            <main class="shell screen-play" data-vibe="${state.vibeTier}">
                <header class="hud-top">
                    <div class="hud-row">
                        <div class="hud-pill hud-night">
                            <span class="hud-label">${state.mode === 'daily' ? 'DAILY' : 'NIGHT'}</span>
                            <strong id="hud-night-num">${state.night}</strong>
                        </div>
                        <div class="hud-pill hud-clock">
                            <span class="hud-label">TIME</span>
                            <strong id="hud-clock">${formatClock(state.timeLeft)}</strong>
                        </div>
                        <div class="hud-pill hud-quota">
                            <div class="quota-top">
                                <span class="hud-label">TIPS</span>
                                <strong id="hud-tips">$0 / $${state.quota}</strong>
                            </div>
                            <div class="quota-bar"><div id="hud-quota-fill" class="quota-fill"></div></div>
                        </div>
                        <div class="hud-icons">
                            <button id="btn-book" class="icon-btn" type="button" title="Recipe Book (B)" aria-label="Recipe Book">📖</button>
                            <button id="btn-sfx" class="icon-btn" type="button" title="Toggle Sound (M)" aria-label="Toggle Sound">${this.sound.isSfxMuted() ? '🔇' : '🔊'}</button>
                            <button id="btn-music" class="icon-btn" type="button" title="Toggle Bar Music (N)" aria-label="Toggle Bar Music">${this.sound.isMusicMuted() ? '🎵' : '🎷'}</button>
                        </div>
                    </div>
                    <div class="hud-subrow">
                        <div class="vibe-chip" id="hud-vibe-chip">
                            <span id="hud-vibe-label">Quiet ×1.00</span>
                            <div class="vibe-track"><div id="hud-vibe-fill" class="vibe-fill"></div></div>
                        </div>
                        <div class="streak-chip" id="hud-streak">Streak 0</div>
                        <div class="strikes-chip" id="hud-strikes" title="Walkout strikes remaining">🍸🍸🍸</div>
                    </div>
                </header>

                <section class="bar-zone">
                    <div class="guests-grid seats-${state.maxSeats}" id="guests-grid"></div>
                    <div class="banter-slot" id="banter-slot"></div>
                    <div class="breakdown-strip" id="breakdown-strip"></div>
                </section>

                <section class="mat-zone">
                    <canvas id="mat-canvas" aria-label="Cocktail mixing mat"></canvas>
                    <div class="mat-overlay-btns">
                        <button id="btn-quick-serve" class="mat-float-btn" type="button" title="Slide drink to matching guest">Serve ↑</button>
                    </div>
                </section>

                <section class="rail-zone">
                    <div class="prep-row">
                        <button id="btn-ice" class="prep-btn" type="button" title="Add Ice (I)">
                            <span>🧊</span><span>Ice</span>
                        </button>
                        <button id="btn-mix" class="prep-btn" type="button" title="Shake or Stir (Space)">
                            <span>🍸</span><span id="btn-mix-label">Mix</span>
                        </button>
                        <button id="btn-garnish" class="prep-btn" type="button" title="Add Garnish (G)">
                            <span>🍋</span><span>Garnish</span>
                        </button>
                        <button id="btn-dump" class="prep-btn prep-dump" type="button" title="Dump Glass (Backspace)">
                            <span>🚰</span><span>Dump</span>
                        </button>
                    </div>
                    <div class="bottles-row cols-${state.unlockedBottles.length}" id="bottles-row">
                        ${bottleButtons}
                    </div>
                </section>

                <div id="book-modal" class="modal hidden" role="dialog" aria-label="Cocktail Recipe Book"></div>
            </main>
        `

        const canvas = this.root.querySelector(
            '#mat-canvas'
        ) as HTMLCanvasElement
        this.renderer = new MatRenderer(canvas)

        // Resize observer for crisp mobile canvas sizing
        this.resizeObserver?.disconnect()
        this.resizeObserver = new ResizeObserver(() => this.renderer?.resize())
        this.resizeObserver.observe(canvas)

        this.bindPlayControls(canvas)
        this.syncPlayHud()
    }

    private clearActivePour(): void {
        this.activePour = null
        this.activePourPointerId = null
        this.root
            .querySelectorAll('.bottle-pad.pouring')
            .forEach((el) => el.classList.remove('pouring'))
    }

    private bindPlayControls(canvas: HTMLCanvasElement): void {
        // HUD icon buttons
        this.root.querySelector('#btn-book')?.addEventListener('click', () => {
            this.sound.unlock()
            this.bookOpen = !this.bookOpen
            this.renderRecipeBookModal()
        })
        this.root.querySelector('#btn-sfx')?.addEventListener('click', (e) => {
            this.sound.unlock()
            const muted = this.sound.toggleSfx()
            ;(e.currentTarget as HTMLElement).textContent = muted ? '🔇' : '🔊'
        })
        this.root
            .querySelector('#btn-music')
            ?.addEventListener('click', (e) => {
                this.sound.unlock()
                const muted = this.sound.toggleMusic()
                ;(e.currentTarget as HTMLElement).textContent = muted
                    ? '🎵'
                    : '🎷'
            })

        // Prep buttons
        this.root.querySelector('#btn-ice')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state) {
                addIce(this.state)
            }
        })
        this.root
            .querySelector('#btn-garnish')
            ?.addEventListener('click', () => {
                this.sound.unlock()
                if (this.state) {
                    addGarnish(this.state)
                }
            })
        this.root.querySelector('#btn-mix')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state) {
                applyMixGesture(this.state, 0.34)
            }
        })
        this.root.querySelector('#btn-dump')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state) {
                dumpGlass(this.state)
            }
        })
        this.root
            .querySelector('#btn-quick-serve')
            ?.addEventListener('click', () => this.handleServeBest())

        // Hold-to-pour bottle pads (Pointer Events with capture so fingers never stick)
        const bottlePads =
            this.root.querySelectorAll<HTMLButtonElement>('.bottle-pad')
        bottlePads.forEach((pad) => {
            const bottleId = pad.dataset.bottle as IngredientId
            pad.addEventListener('pointerdown', (e) => {
                e.preventDefault()
                this.sound.unlock()
                this.activePour = bottleId
                this.activePourPointerId = e.pointerId
                pad.classList.add('pouring')
                try {
                    pad.setPointerCapture(e.pointerId)
                } catch {
                    // Ignore synthetic events in tests
                }
            })
            const stop = (e: PointerEvent) => {
                if (this.activePourPointerId === e.pointerId) {
                    this.activePour = null
                    this.activePourPointerId = null
                    pad.classList.remove('pouring')
                }
            }
            pad.addEventListener('pointerup', stop)
            pad.addEventListener('pointercancel', stop)
            pad.addEventListener('lostpointercapture', stop)
        })

        // Direct touch gestures on the mixing mat canvas:
        // - Tap 2nd coaster to swap
        // - Scrub horizontally to Shake/Stir
        // - Swipe UP to Slide & Serve!
        canvas.addEventListener('pointerdown', (e) => {
            e.preventDefault()
            this.sound.unlock()
            const rect = canvas.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top

            const zones = this.renderer?.getHitZones()
            if (
                zones?.secondaryCoaster &&
                this.state &&
                this.state.coasterCount > 1
            ) {
                const dx = x - zones.secondaryCoaster.x
                const dy = y - zones.secondaryCoaster.y
                if (Math.hypot(dx, dy) <= zones.secondaryCoaster.r + 14) {
                    switchCoaster(
                        this.state,
                        this.state.activeCoaster === 0 ? 1 : 0
                    )
                    this.sound.playIce()
                    return
                }
            }

            this.matDragPointerId = e.pointerId
            this.matDragStartX = x
            this.matDragStartY = y
            this.matLastX = x
            this.matAccumHoriz = 0
            this.matServedSwipe = false
            try {
                canvas.setPointerCapture(e.pointerId)
            } catch {
                // Ignore
            }
        })

        canvas.addEventListener('pointermove', (e) => {
            if (this.matDragPointerId !== e.pointerId || !this.state) {
                return
            }
            const rect = canvas.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top

            const totalDy = this.matDragStartY - y
            const totalDx = Math.abs(x - this.matDragStartX)
            const stepDx = Math.abs(x - this.matLastX)
            this.matLastX = x

            // Upward flick to serve
            if (
                !this.matServedSwipe &&
                totalDy > 54 &&
                totalDy > totalDx * 1.15
            ) {
                this.matServedSwipe = true
                this.handleServeBest()
                return
            }

            // Horizontal scrub to shake / stir
            this.matAccumHoriz += stepDx
            if (this.matAccumHoriz >= 24) {
                this.matAccumHoriz = 0
                applyMixGesture(this.state, 0.22)
            }
        })

        const endMatDrag = (e: PointerEvent) => {
            if (this.matDragPointerId === e.pointerId) {
                this.matDragPointerId = null
            }
        }
        canvas.addEventListener('pointerup', endMatDrag)
        canvas.addEventListener('pointercancel', endMatDrag)

        // Event delegation on guests grid & banter slot so clicks work reliably across updates
        this.root
            .querySelector('#guests-grid')
            ?.addEventListener('click', (e) => {
                const card = (e.target as HTMLElement).closest<HTMLElement>(
                    '[data-seat]'
                )
                if (!card) {
                    return
                }
                const seat = Number(card.dataset.seat)
                if (!Number.isNaN(seat)) {
                    this.handleServeSeat(seat)
                }
            })

        this.root
            .querySelector('#banter-slot')
            ?.addEventListener('click', (e) => {
                const btn = (e.target as HTMLElement).closest<HTMLElement>(
                    '[data-banter-seat]'
                )
                if (!btn || !this.state) {
                    return
                }
                this.sound.unlock()
                const seat = Number(btn.dataset.banterSeat)
                const choice = Number(btn.dataset.banterChoice) as 0 | 1
                answerBanter(this.state, seat, choice)
                this.syncPlayHud()
            })
    }

    private syncPlayHud(): void {
        const state = this.state
        if (!state || state.phase !== 'playing') {
            return
        }

        const shell = this.root.querySelector('.screen-play')
        if (shell) {
            shell.setAttribute('data-vibe', state.vibeTier)
        }

        const clockEl = this.root.querySelector('#hud-clock')
        if (clockEl) {
            clockEl.textContent = formatClock(state.timeLeft)
            clockEl.classList.toggle('urgent', state.timeLeft <= 12)
        }

        const tipsEl = this.root.querySelector('#hud-tips')
        if (tipsEl) {
            tipsEl.textContent = `$${state.tipsEarned} / $${state.quota}`
            tipsEl.classList.toggle('met', state.tipsEarned >= state.quota)
        }

        const quotaFill =
            this.root.querySelector<HTMLElement>('#hud-quota-fill')
        if (quotaFill) {
            const pct = Math.min(100, (state.tipsEarned / state.quota) * 100)
            quotaFill.style.width = `${pct}%`
            quotaFill.classList.toggle('met', state.tipsEarned >= state.quota)
        }

        const vibeLabel = this.root.querySelector('#hud-vibe-label')
        if (vibeLabel) {
            const mult = getVibeMultiplier(state.vibeTier).toFixed(2)
            vibeLabel.textContent = `${getVibeLabel(state.vibeTier)} ×${mult}`
        }
        const vibeFill = this.root.querySelector<HTMLElement>('#hud-vibe-fill')
        if (vibeFill) {
            vibeFill.style.width = `${Math.round(state.vibe)}%`
        }

        const streakEl = this.root.querySelector('#hud-streak')
        if (streakEl) {
            streakEl.textContent =
                state.streak > 0 ? `🔥 ${state.streak}× Streak` : 'No Streak'
            streakEl.classList.toggle('hot', state.streak >= 3)
        }

        const strikesEl = this.root.querySelector('#hud-strikes')
        if (strikesEl) {
            const left = Math.max(0, state.maxWalkouts - state.walkouts)
            strikesEl.textContent =
                '🍸'.repeat(left) + '✖'.repeat(state.walkouts)
            strikesEl.classList.toggle('danger', left === 1)
        }

        // Prep button visual states
        const glass = getActiveGlass(state)
        const toolFp = `${glass.hasIce}|${glass.hasGarnish}|${glass.mixDone}|${glass.spilled}|${glass.totalFill > 0.08}`
        if (toolFp !== this.lastToolFingerprint) {
            this.lastToolFingerprint = toolFp
            this.root
                .querySelector('#btn-ice')
                ?.classList.toggle('done', glass.hasIce)
            this.root
                .querySelector('#btn-garnish')
                ?.classList.toggle('done', glass.hasGarnish)
            this.root
                .querySelector('#btn-mix')
                ?.classList.toggle('done', glass.mixDone)
            this.root
                .querySelector('#btn-dump')
                ?.classList.toggle('urgent', glass.spilled)
            const serveBtn =
                this.root.querySelector<HTMLButtonElement>('#btn-quick-serve')
            if (serveBtn) {
                serveBtn.classList.toggle(
                    'ready',
                    glass.totalFill > 0.08 && !glass.spilled
                )
            }
        }

        // Guests DOM (rebuild only when structure/status changes, update patience bars smoothly every frame)
        const guestFp = state.guests
            .map((g) =>
                g
                    ? `${g.id}:${g.charmed}:${g.banter?.id ?? ''}:${g.replyText}:${g.byName}`
                    : 'empty'
            )
            .join('|')

        const grid = this.root.querySelector('#guests-grid')
        if (grid && guestFp !== this.lastGuestFingerprint) {
            this.lastGuestFingerprint = guestFp
            grid.innerHTML = state.guests
                .map((g, idx) => {
                    if (!g) {
                        return `<div class="guest-seat empty"><span>Open Stool</span></div>`
                    }
                    const rec = RECIPE_BY_ID[g.recipeId]
                    const meta = ARCHETYPES[g.archetype]
                    const ticketHtml = g.byName
                        ? `<div class="order-ticket by-name">
                                <span class="mem-tag">+40% MEM</span>
                                <strong class="drink-name">${rec.shortName}</strong>
                                <span class="drink-hint">Check 📖</span>
                           </div>`
                        : `<div class="order-ticket">
                                ${renderRecipeLayersBar(rec)}
                                <div class="ticket-meta">
                                    <strong class="drink-name">${rec.shortName}</strong>
                                    <div class="ticket-steps">${renderRecipeSteps(rec)}</div>
                                </div>
                           </div>`

                    return `
                        <button
                            type="button"
                            class="guest-seat occupied ${g.charmed ? 'charmed' : ''} ${g.banter ? 'talking' : ''}"
                            data-seat="${idx}"
                            aria-label="Serve ${g.name} ordering ${rec.name}"
                        >
                            <div class="guest-head">
                                ${renderGuestPortraitSvg(g)}
                                <div class="guest-id">
                                    <span class="guest-name">${g.name}</span>
                                    <span class="arch-badge" style="background:${meta.accentColor}">${meta.shortBadge}</span>
                                </div>
                            </div>
                            ${ticketHtml}
                            ${
                                g.replyText
                                    ? `<div class="guest-reply">${g.replyText}</div>`
                                    : ''
                            }
                            <div class="patience-track">
                                <div class="patience-fill" data-patience-seat="${idx}"></div>
                            </div>
                        </button>
                    `
                })
                .join('')
        }

        // Smooth patience bar updates without DOM churn
        for (let i = 0; i < state.guests.length; i++) {
            const g = state.guests[i]
            if (!g) {
                continue
            }
            const fill = this.root.querySelector<HTMLElement>(
                `[data-patience-seat="${i}"]`
            )
            if (fill) {
                const ratio = Math.max(
                    0,
                    Math.min(1, g.patience / g.maxPatience)
                )
                fill.style.width = `${Math.round(ratio * 100)}%`
                fill.dataset.level =
                    ratio > 0.5 ? 'high' : ratio > 0.25 ? 'mid' : 'low'
            }
        }

        // Active 1-tap Banter Bubble strip (at most 1 active at a time)
        const talkingGuest = state.guests.find((g) => g && g.banter !== null)
        const banterFp = talkingGuest
            ? `${talkingGuest.id}:${talkingGuest.banter?.id}:${Boolean(state.perks.smooth_listener)}`
            : 'none'
        const banterSlot = this.root.querySelector('#banter-slot')
        if (banterSlot && banterFp !== this.lastBanterFingerprint) {
            this.lastBanterFingerprint = banterFp
            if (!talkingGuest || !talkingGuest.banter) {
                banterSlot.innerHTML = ''
                banterSlot.classList.remove('active')
            } else {
                const b = talkingGuest.banter
                const meta = ARCHETYPES[talkingGuest.archetype]
                const showHint = Boolean(state.perks.smooth_listener)
                banterSlot.classList.add('active')
                banterSlot.innerHTML = `
                    <div class="banter-card">
                        <div class="banter-header">
                            <strong>${talkingGuest.name}</strong>
                            <span class="arch-badge" style="background:${meta.accentColor}">${meta.shortBadge}</span>
                            <span class="banter-line">${b.line}</span>
                        </div>
                        <div class="banter-choices">
                            ${b.choices
                                .map(
                                    (c, ci) => `
                                    <button
                                        type="button"
                                        class="banter-btn ${showHint && ci === b.bestIndex ? 'hinted' : ''}"
                                        data-banter-seat="${talkingGuest.seatIndex}"
                                        data-banter-choice="${ci}"
                                    >${c.label}</button>
                                `
                                )
                                .join('')}
                        </div>
                    </div>
                `
            }
        }
    }

    private syncBreakdownStrip(): void {
        const el = this.root.querySelector('#breakdown-strip')
        if (!el) {
            return
        }
        const b = this.lastBreakdown
        if (!b) {
            el.innerHTML = ''
            el.classList.remove('show')
            return
        }
        el.classList.add('show')
        if (b.grade === 'rejected') {
            el.innerHTML = `<span class="chip chip-bad">REJECTED · ${b.reason}</span>`
            return
        }
        const chips: string[] = [
            `<span class="chip chip-base">$${b.base + b.spiritBonus}</span>`,
            `<span class="chip chip-grade">${b.grade.toUpperCase()} ×${b.accuracyMult.toFixed(2)}</span>`,
        ]
        if (b.streakMult + b.perkMult > 1.01) {
            chips.push(
                `<span class="chip chip-mult">×${(b.streakMult + b.perkMult).toFixed(2)}</span>`
            )
        }
        if (b.vibeMult > 1) {
            chips.push(
                `<span class="chip chip-vibe">VIBE ×${b.vibeMult.toFixed(2)}</span>`
            )
        }
        if (b.charmMult > 1) {
            chips.push(
                `<span class="chip chip-charm">CHARM ×${b.charmMult.toFixed(2)}</span>`
            )
        }
        if (b.memoryMult > 1) {
            chips.push(`<span class="chip chip-mem">MEM ×1.4</span>`)
        }
        if (b.vipMult > 1) {
            chips.push(
                `<span class="chip chip-vip">VIP ×${b.vipMult.toFixed(2)}</span>`
            )
        }
        chips.push(`<span class="chip chip-total">= +$${b.tip}</span>`)
        el.innerHTML = chips.join('')
    }

    private renderRecipeBookModal(): void {
        const modal = this.root.querySelector('#book-modal')
        const state = this.state
        if (!modal || !state) {
            return
        }
        if (!this.bookOpen) {
            modal.classList.add('hidden')
            modal.innerHTML = ''
            return
        }

        const recipes = getAvailableRecipes(state)
        modal.classList.remove('hidden')
        modal.innerHTML = `
            <div class="modal-sheet">
                <div class="modal-head">
                    <h2>House Cocktail Book</h2>
                    <button id="btn-close-book" class="icon-btn" type="button" aria-label="Close Recipe Book">✕</button>
                </div>
                <div class="book-list">
                    ${recipes
                        .map((r) => {
                            const ingText = (
                                Object.entries(r.ingredients) as [
                                    IngredientId,
                                    number,
                                ][]
                            )
                                .map(
                                    ([id, amt]) =>
                                        `${Math.round(amt * 100)}% ${BOTTLE_BY_ID[id].name}`
                                )
                                .join(' + ')
                            return `
                                <div class="book-row">
                                    ${renderRecipeLayersBar(r)}
                                    <div class="book-info">
                                        <div class="book-title">
                                            <strong>${r.name}</strong>
                                            <span class="book-price">$${r.basePrice}</span>
                                        </div>
                                        <div class="book-ing">${ingText}</div>
                                        <div class="ticket-steps">${renderRecipeSteps(r)}</div>
                                    </div>
                                </div>
                            `
                        })
                        .join('')}
                </div>
            </div>
        `

        modal
            .querySelector('#btn-close-book')
            ?.addEventListener('click', () => {
                this.bookOpen = false
                this.renderRecipeBookModal()
            })
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.bookOpen = false
                this.renderRecipeBookModal()
            }
        })
    }

    private renderShopScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        const summary = state.nightHistory[state.nightHistory.length - 1]
        const ownedPerkChips = (
            Object.entries(state.perks) as [PerkId, number][]
        )
            .filter(([, count]) => count > 0)
            .map(([id, count]) => {
                const def = PERK_BY_ID[id]
                return `<span class="owned-chip">${def.icon} ${def.title}${count > 1 ? ` ×${count}` : ''}</span>`
            })
            .join('')

        this.root.innerHTML = `
            <main class="shell screen-shop">
                <div class="shop-card">
                    <header class="shop-header">
                        <div>
                            <span class="shop-kicker">NIGHT ${summary.night} CLEARED</span>
                            <h1 class="shop-title">After-Hours Supply</h1>
                        </div>
                        <div class="wallet-badge">
                            <span>CASH</span>
                            <strong>$${state.wallet}</strong>
                        </div>
                    </header>

                    <div class="tally-box">
                        <div><span>Tips Earned</span><strong>$${summary.earned}</strong></div>
                        <div><span>Night Quota</span><strong>-$${summary.quota}</strong></div>
                        <div><span>Excess + Stipend</span><strong class="pos">+$${summary.surplus + 18}</strong></div>
                    </div>

                    <div class="shop-offers">
                        ${state.shopOffers
                            .map((o, idx) => {
                                const canAfford =
                                    !o.purchased && state.wallet >= o.price
                                return `
                                    <button
                                        type="button"
                                        class="offer-card ${o.purchased ? 'sold' : canAfford ? 'affordable' : 'locked'}"
                                        data-offer="${idx}"
                                        ${o.purchased || !canAfford ? 'disabled' : ''}
                                    >
                                        <div class="offer-icon">${o.icon}</div>
                                        <div class="offer-body">
                                            <div class="offer-top">
                                                <span class="offer-tag tag-${o.tag.toLowerCase()}">${o.tag}</span>
                                                <span class="offer-price">${o.purchased ? 'OWNED' : `$${o.price}`}</span>
                                            </div>
                                            <strong>${o.title}</strong>
                                            <p>${o.subtitle}</p>
                                        </div>
                                    </button>
                                `
                            })
                            .join('')}
                    </div>

                    ${
                        ownedPerkChips
                            ? `<div class="owned-strip">${ownedPerkChips}</div>`
                            : ''
                    }

                    <div class="shop-footer">
                        <button
                            id="btn-reroll"
                            type="button"
                            class="btn btn-secondary"
                            ${state.wallet < state.rerollCost ? 'disabled' : ''}
                        >
                            Reroll ($${state.rerollCost})
                        </button>
                        <button id="btn-next-night" type="button" class="btn btn-primary">
                            Open Night ${state.night + 1} →
                        </button>
                    </div>
                </div>
            </main>
        `

        this.root
            .querySelectorAll<HTMLButtonElement>('[data-offer]')
            .forEach((btn) => {
                btn.addEventListener('click', () => {
                    this.sound.unlock()
                    const idx = Number(btn.dataset.offer)
                    if (buyShopOffer(state, idx)) {
                        this.sound.playShopBuy()
                        this.renderShopScreen()
                    }
                })
            })

        this.root
            .querySelector('#btn-reroll')
            ?.addEventListener('click', () => {
                this.sound.unlock()
                if (rerollShop(state)) {
                    this.sound.playGarnish()
                    this.renderShopScreen()
                }
            })

        this.root
            .querySelector('#btn-next-night')
            ?.addEventListener('click', () => {
                this.sound.unlock()
                proceedNextNight(state)
                this.mountPlayScreen()
                this.sound.setMusicActive(true, state.vibeTier)
                this.startLoop()
            })
    }

    private renderGameOverScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        const reasonLabel =
            state.gameOverReason === 'walkouts'
                ? 'Three guests walked out!'
                : `Missed Night ${state.night} quota ($${state.tipsEarned} / $${state.quota})`
        const peakTier = getVibeTier(state.peakVibe)
        const survived = state.nightHistory.filter((n) => n.cleared).length
        const receiptText = formatReceiptText(state)

        this.root.innerHTML = `
            <main class="shell screen-over">
                <div class="receipt-wrap">
                    <div class="receipt-paper">
                        <div class="receipt-head">
                            <h1>LAST CALL</h1>
                            <span>${
                                state.mode === 'daily' && state.dateStr
                                    ? `DAILY SHIFT · ${state.dateStr}`
                                    : 'SPEAKEASY BAR TAB'
                            }</span>
                            <p class="over-reason">${reasonLabel}</p>
                        </div>

                        <div class="receipt-rule"></div>

                        <div class="receipt-lines">
                            <div><span>NIGHTS CLEARED</span><strong>${survived}</strong></div>
                            <div><span>TOTAL TIPS</span><strong>$${state.totalCash.toLocaleString()}</strong></div>
                            <div><span>DRINKS SERVED</span><strong>${state.drinksServed} (${state.crispCount} CRISP)</strong></div>
                            <div><span>BANTER WINS</span><strong>${state.banterWins}</strong></div>
                            <div><span>PEAK ROOM VIBE</span><strong>${getVibeLabel(peakTier).toUpperCase()}</strong></div>
                            <div><span>BEST STREAK</span><strong>${state.bestStreak}×</strong></div>
                            ${
                                state.bestDrinkTip > 0
                                    ? `<div><span>TOP POUR</span><strong>${state.bestDrinkName} ($${state.bestDrinkTip})</strong></div>`
                                    : ''
                            }
                        </div>

                        <div class="receipt-rule"></div>

                        <div class="receipt-nights">
                            ${state.nightHistory
                                .map(
                                    (n) =>
                                        `<div class="rn-row"><span>Night ${n.night}</span><span>$${n.earned} / $${n.quota}</span><span>${n.cleared ? '✓' : '✕'}</span></div>`
                                )
                                .join('')}
                        </div>
                    </div>

                    <div class="over-actions">
                        <button id="btn-copy-receipt" type="button" class="btn btn-secondary">
                            ${this.receiptCopied ? 'Copied Bar-Tab ✓' : 'Copy Shareable Bar-Tab'}
                        </button>
                        <button id="btn-retry" type="button" class="btn btn-primary">
                            Run Another Shift
                        </button>
                        <button id="btn-back-title" type="button" class="btn btn-ghost">
                            Title Screen
                        </button>
                    </div>
                </div>
            </main>
        `

        this.root
            .querySelector('#btn-copy-receipt')
            ?.addEventListener('click', async () => {
                try {
                    await globalThis.navigator.clipboard.writeText(receiptText)
                    this.receiptCopied = true
                    const btn = this.root.querySelector('#btn-copy-receipt')
                    if (btn) {
                        btn.textContent = 'Copied Bar-Tab ✓'
                    }
                } catch {
                    // Fallback: copy failed cleanly
                }
            })

        this.root.querySelector('#btn-retry')?.addEventListener('click', () => {
            this.startRun(state.mode)
        })
        this.root
            .querySelector('#btn-back-title')
            ?.addEventListener('click', () => {
                this.renderTitleScreen()
            })
    }

    private bindKeyboard(): void {
        globalThis.addEventListener('keydown', (e) => {
            const state = this.state
            if (!state) {
                return
            }
            const key = e.key.toLowerCase()
            if (key === 'm') {
                const muted = this.sound.toggleSfx()
                const el = this.root.querySelector('#btn-sfx')
                if (el) {
                    el.textContent = muted ? '🔇' : '🔊'
                }
                return
            }
            if (key === 'n') {
                const muted = this.sound.toggleMusic()
                const el = this.root.querySelector('#btn-music')
                if (el) {
                    el.textContent = muted ? '🎵' : '🎷'
                }
                return
            }

            if (state.phase !== 'playing') {
                return
            }

            if (key === 'b') {
                this.bookOpen = !this.bookOpen
                this.renderRecipeBookModal()
                return
            }
            if (key === 'escape' && this.bookOpen) {
                this.bookOpen = false
                this.renderRecipeBookModal()
                return
            }

            // Bottle hold keys 1–6
            const idx = Number(key) - 1
            if (idx >= 0 && idx < state.unlockedBottles.length) {
                this.sound.unlock()
                this.activePour = state.unlockedBottles[idx]
                return
            }

            if (e.repeat) {
                return
            }

            if (key === 'i') {
                this.sound.unlock()
                addIce(state)
            } else if (key === 'g') {
                this.sound.unlock()
                addGarnish(state)
            } else if (key === ' ') {
                e.preventDefault()
                this.sound.unlock()
                applyMixGesture(state, 0.34)
            } else if (key === 'backspace') {
                this.sound.unlock()
                dumpGlass(state)
            } else if (key === 'tab' && state.coasterCount > 1) {
                e.preventDefault()
                switchCoaster(state, state.activeCoaster === 0 ? 1 : 0)
            } else if (key === 'q') {
                this.handleServeSeat(0)
            } else if (key === 'w') {
                this.handleServeSeat(1)
            } else if (key === 'e') {
                this.handleServeSeat(2)
            } else if (key === 'r') {
                this.handleServeSeat(3)
            } else if (key === 'enter') {
                this.handleServeBest()
            }
        })

        globalThis.addEventListener('keyup', (e) => {
            const state = this.state
            if (!state) {
                return
            }
            const idx = Number(e.key) - 1
            if (
                idx >= 0 &&
                idx < state.unlockedBottles.length &&
                this.activePour === state.unlockedBottles[idx]
            ) {
                this.clearActivePour()
            }
        })

        globalThis.addEventListener('blur', () => {
            this.clearActivePour()
            this.sound.stopPour()
        })
    }
}
