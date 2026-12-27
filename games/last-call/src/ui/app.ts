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
    GuestState,
    IngredientId,
    PerkId,
    RecipeDef,
    RunState,
    SavedRecords,
    ServeBreakdown,
} from '../sim/types'
import { icon, offerIcon, perkIcon } from './icons'
import {
    BOTTLE_PLATE_NAMES,
    type GuestMood,
    guestMood,
    renderBottleSvg,
    renderGuestPortraitSvg,
    renderHeroGlassSvg,
    renderToolSvg,
} from './portraits'

const BOTTLE_ORDER: IngredientId[] = [
    'whiskey',
    'gin',
    'citrus',
    'soda',
    'vermouth',
    'cassis',
]

function formatClock(seconds: number): string {
    const s = Math.ceil(Math.max(0, seconds))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${String(r).padStart(2, '0')}`
}

function recipeGlyphs(recipe: RecipeDef): string {
    const out: string[] = []
    if (recipe.ice) {
        out.push(`<span class="glyph" title="On ice">${icon('ice')}</span>`)
    }
    if (recipe.mix === 'shake') {
        out.push(`<span class="glyph" title="Shaken">${icon('shaker')}</span>`)
    } else if (recipe.mix === 'stir') {
        out.push(`<span class="glyph" title="Stirred">${icon('spoon')}</span>`)
    }
    if (recipe.garnish !== 'none') {
        const g = recipe.garnish === 'cherry' ? icon('cherry') : icon('citrus')
        out.push(
            `<span class="glyph g-${recipe.garnish}" title="${recipe.garnish} garnish">${g}</span>`
        )
    }
    return out.join('')
}

function recipeSteps(recipe: RecipeDef): string {
    const parts: string[] = []
    if (recipe.ice) {
        parts.push('ice')
    }
    if (recipe.mix !== 'none') {
        parts.push(recipe.mix === 'shake' ? 'shaken' : 'stirred')
    }
    if (recipe.garnish !== 'none') {
        parts.push(recipe.garnish)
    }
    return parts.join(' · ')
}

function miniGlass(recipe: RecipeDef): string {
    const entries = Object.entries(recipe.ingredients) as [
        IngredientId,
        number,
    ][]
    const segs = entries
        .map(([id, amt]) => {
            const b = BOTTLE_BY_ID[id]
            return `<i style="flex:${amt};background:linear-gradient(90deg,${b.darkColor},${b.color} 35%,${b.lightColor} 50%,${b.color} 70%,${b.darkColor})" title="${b.name} ${Math.round(amt * 100)}%"></i>`
        })
        .join('')
    return `<span class="mini-glass" aria-hidden="true"><span class="mini-liquid">${segs}</span></span>`
}

const JAR_SVG = `<svg viewBox="0 0 30 36" class="jar-svg" aria-hidden="true">
    <defs>
        <clipPath id="jar-clip"><path d="M7 9 H23 V11 Q27 13 27 18 V31 Q27 34 24 34 H6 Q3 34 3 31 V18 Q3 13 7 11 Z"/></clipPath>
        <linearGradient id="jar-coins" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#f6d98a"/>
            <stop offset="1" stop-color="#a87a26"/>
        </linearGradient>
    </defs>
    <g clip-path="url(#jar-clip)">
        <rect id="hud-jar-fill" x="0" y="34" width="30" height="30" fill="url(#jar-coins)"/>
    </g>
    <path d="M7 9 H23 V11 Q27 13 27 18 V31 Q27 34 24 34 H6 Q3 34 3 31 V18 Q3 13 7 11 Z" fill="rgba(255,250,240,.08)" stroke="rgba(255,250,240,.6)" stroke-width="1.1"/>
    <rect x="6" y="5" width="18" height="4.5" rx="1.2" fill="#b8892f"/>
    <path d="M6.5 17 V29" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".5"/>
</svg>`

type DepartMood = Extract<GuestMood, 'cheer' | 'angry'>

export class LastCallApp {
    private root: HTMLElement
    private sound = new SoundEngine()
    private renderer: MatRenderer | null = null
    private state: RunState | null = null
    private records: SavedRecords = loadRecords()
    private activePour: IngredientId | null = null
    private activePourPointerId: number | null = null
    private bookOpen = false
    private bookHighlight: string | null = null
    private paused = false
    private lastBreakdown: ServeBreakdown | null = null
    private breakdownTimer = 0
    private receiptCopied = false
    private rafId: number | null = null
    private lastFrameTime = 0
    private seatFingerprints: string[] = []
    private seatGuests: (GuestState | null)[] = []
    private departMoods = new Map<number, DepartMood>()
    private lastBanterFingerprint = ''
    private lastToolFingerprint = ''
    private lastHudKey = ''
    private resizeObserver: ResizeObserver | null = null

    // Gesture tracking on the counter canvas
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

    /* ============================================================ */
    /*  Run lifecycle                                               */
    /* ============================================================ */

    private startRun(mode: GameMode): void {
        this.sound.unlock()
        const dateStr = mode === 'daily' ? utcDateString() : null
        const seed =
            mode === 'daily' && dateStr
                ? dailySeedForDate(dateStr)
                : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
        this.state = createRun(mode, seed, dateStr)
        this.bookOpen = false
        this.paused = false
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
        if (!state || state.phase !== 'playing' || this.paused) {
            return
        }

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
                    this.renderer?.addFloat('Saved', 'Forgiving rim', '#a8d8a0')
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
                            'Charmed',
                            'Tip & vibe up',
                            '#f3cf7a'
                        )
                    }
                    break
                case 'walkout':
                    this.sound.playWalkout()
                    this.departMoods.set(ev.seatIndex, 'angry')
                    this.renderer?.addFloat(
                        'Walked out',
                        ev.guestName,
                        '#ff8a7a'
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

        this.renderer?.render(state, dt)
        this.syncPlayHud()
    }

    private handleServeSeat(seatIndex: number): void {
        const state = this.state
        if (!state || state.phase !== 'playing' || this.paused) {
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
        if (!state || state.phase !== 'playing' || this.paused) {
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
        this.renderer?.noteServeAttempt()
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
        if (breakdown.grade !== 'rejected') {
            this.departMoods.set(seatIndex, 'cheer')
            this.flyCoins(breakdown.grade === 'crisp' ? 6 : 4)
        }
        this.lastBreakdown = breakdown
        this.breakdownTimer = 2.8
        this.syncBreakdownStrip()
        this.syncPlayHud()
    }

    /* ============================================================ */
    /*  Title                                                       */
    /* ============================================================ */

    private renderTitleScreen(): void {
        this.stopLoop()
        this.renderer = null
        this.resizeObserver?.disconnect()
        this.records = loadRecords()
        const today = utcDateString()
        const todayBest = this.records.dailyCompleted[today]

        this.root.innerHTML = `
            <main class="shell screen-title">
                <div class="title-wall" aria-hidden="true">
                    <div class="title-shelf">${this.renderShelfBottles('ts')}</div>
                </div>
                <div class="title-content">
                    <p class="title-kicker">Speakeasy · Est. 1926</p>
                    <h1 class="neon-title" aria-label="Last Call"><span aria-hidden="true">LAST C<span class="flicker">A</span>LL</span></h1>
                    <p class="title-tagline">Pour true. Charm the room.<br/>Make quota before the lights come up.</p>
                    <div class="title-actions">
                        <button id="btn-start-standard" class="btn btn-primary" type="button">
                            <span>Open the bar</span>
                        </button>
                        <button id="btn-start-daily" class="btn btn-secondary" type="button">
                            ${icon('calendar')}
                            <span class="btn-text">
                                <span>Daily shift</span>
                                <small>${todayBest ? `Today's best · Night ${todayBest.night} · $${todayBest.totalCash}` : 'Same crowd for everyone today'}</small>
                            </span>
                        </button>
                    </div>
                    ${
                        this.records.bestCash > 0
                            ? `<div class="records-row">
                                <div><strong>$${this.records.bestCash.toLocaleString()}</strong><span>BEST TAB</span></div>
                                <div><strong>${this.records.bestNight}</strong><span>NIGHTS</span></div>
                                <div><strong>${this.records.bestStreak}×</strong><span>STREAK</span></div>
                            </div>`
                            : ''
                    }
                    <button id="btn-howto" class="link-btn" type="button">How to play</button>
                </div>
                <div class="title-counter" aria-hidden="true">${renderHeroGlassSvg()}</div>
                <div id="howto-modal" class="modal hidden" role="dialog" aria-label="How to play">
                    <div class="sheet sheet-paper">
                        <div class="sheet-head">
                            <h2>How to tend</h2>
                            <button id="btn-close-howto" class="icon-btn" type="button" aria-label="Close">${icon('close')}</button>
                        </div>
                        <ol class="howto-list">
                            <li>${icon('bottle')}<div><strong>Pour</strong><span>Hold a bottle. Match the ratio on the ticket.</span></div></li>
                            <li>${icon('shaker')}<div><strong>Finish</strong><span>Tap ice &amp; garnish. Rub the counter to shake or stir.</span></div></li>
                            <li>${icon('chevronUp')}<div><strong>Serve</strong><span>Tap the guest or swipe up. Accuracy and streaks pay.</span></div></li>
                            <li>${icon('speech')}<div><strong>Charm</strong><span>Answer banter to lift tips and the room's vibe.</span></div></li>
                        </ol>
                        <p class="howto-foot">Beat each night's quota. Three walkouts and you're done. Extra tips buy upgrades.</p>
                    </div>
                </div>
            </main>
        `

        this.root
            .querySelector('#btn-start-standard')
            ?.addEventListener('click', () => this.startRun('standard'))
        this.root
            .querySelector('#btn-start-daily')
            ?.addEventListener('click', () => this.startRun('daily'))
        const howto = this.root.querySelector('#howto-modal')
        this.root.querySelector('#btn-howto')?.addEventListener('click', () => {
            howto?.classList.remove('hidden')
        })
        this.root
            .querySelector('#btn-close-howto')
            ?.addEventListener('click', () => {
                howto?.classList.add('hidden')
            })
        howto?.addEventListener('click', (e) => {
            if (e.target === howto) {
                howto.classList.add('hidden')
            }
        })
    }

    private renderShelfBottles(
        prefix: string,
        ids: IngredientId[] = BOTTLE_ORDER
    ): string {
        return ids
            .map(
                (id, i) =>
                    `<span class="shelf-bottle" style="--i:${i}">${renderBottleSvg(BOTTLE_BY_ID[id], `${prefix}${i}`)}</span>`
            )
            .join('')
    }

    /* ============================================================ */
    /*  Play screen                                                 */
    /* ============================================================ */

    private mountPlayScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        this.seatFingerprints = []
        this.seatGuests = []
        this.departMoods.clear()
        this.lastBanterFingerprint = ''
        this.lastToolFingerprint = ''
        this.lastHudKey = ''
        this.paused = false

        const bottleButtons = state.unlockedBottles
            .map((id) => {
                const b = BOTTLE_BY_ID[id]
                return `
                    <button type="button" class="bottle-pad" data-bottle="${b.id}" aria-label="Hold to pour ${b.name}">
                        <span class="bottle-glass">${renderBottleSvg(b)}</span>
                        <span class="bottle-plate">${BOTTLE_PLATE_NAMES[b.id]}<kbd>${b.keyHint}</kbd></span>
                    </button>`
            })
            .join('')

        const seats = Array.from(
            { length: state.maxSeats },
            (_, i) => `<div class="guest-seat empty" data-slot="${i}"></div>`
        ).join('')

        const nightLabel = state.mode === 'daily' ? 'DAILY' : 'NIGHT'

        this.root.innerHTML = `
            <main class="shell screen-play" data-vibe="${state.vibeTier}">
                <div class="upper">
                    <div class="backbar" aria-hidden="true">
                        <div class="bb-shelf bb-top">${this.renderShelfBottles('bt', ['gin', 'vermouth', 'whiskey', 'cassis', 'soda', 'whiskey', 'gin'])}</div>
                        <div class="bb-shelf bb-low">${this.renderShelfBottles('bl', ['whiskey', 'cassis', 'citrus', 'gin', 'vermouth', 'whiskey'])}</div>
                    </div>
                    <header class="hud">
                        <div class="hud-left">
                            <div class="hud-night">${nightLabel} <strong id="hud-night-num">${state.night}</strong></div>
                            <div class="hud-sub">
                                <span id="hud-vibe-label" class="vibe-label">Quiet</span>
                                <span id="hud-strikes" class="strikes" title="Walkouts left"></span>
                            </div>
                        </div>
                        <div class="hud-clock" id="hud-clock">${formatClock(state.timeLeft)}</div>
                        <div class="hud-right">
                            <div class="tipjar" id="hud-jar">
                                ${JAR_SVG}
                                <span id="hud-streak" class="streak" hidden>${icon('flame')}<b></b></span>
                            </div>
                            <div class="hud-tips">
                                <strong id="hud-tips">$0</strong>
                                <span id="hud-quota">of $${state.quota}</span>
                            </div>
                            <button id="btn-book" class="hud-btn" type="button" title="Recipe book (B)" aria-label="Recipe book">${icon('book')}</button>
                            <button id="btn-menu" class="hud-btn" type="button" title="Pause (Esc)" aria-label="Pause menu">${icon('pause')}</button>
                        </div>
                    </header>
                    <section class="bar-zone">
                        <div class="guests-row seats-${state.maxSeats}" id="guests-grid">${seats}</div>
                        <div class="bar-lip" aria-hidden="true"></div>
                    </section>
                </div>

                <section class="mat-zone">
                    <canvas id="mat-canvas" aria-label="Bar counter — rub to mix, swipe up to serve"></canvas>
                    <div class="banter-slot" id="banter-slot"></div>
                    <button id="btn-ice" class="tool tool-l1" type="button" title="Add ice (I)">${renderToolSvg('ice')}<span class="tool-label">Ice</span></button>
                    <button id="btn-garnish" class="tool tool-l2" type="button" title="Garnish (G)">${renderToolSvg('garnish')}<span class="tool-label">Garnish</span></button>
                    <button id="btn-mix" class="tool tool-r1" type="button" title="Shake or stir (Space)">${renderToolSvg('mix')}<span class="tool-label" id="btn-mix-label">Mix</span></button>
                    <button id="btn-dump" class="tool tool-r2" type="button" title="Dump glass (Backspace)">${renderToolSvg('drain')}<span class="tool-label">Drain</span></button>
                    <button id="btn-quick-serve" class="serve-chevron" type="button" aria-label="Serve best matching guest">${icon('chevronUp')}${icon('chevronUp')}</button>
                    <div class="breakdown-strip" id="breakdown-strip" aria-live="polite"></div>
                </section>

                <section class="rail-zone">
                    <div class="bottles-row cols-${state.unlockedBottles.length}" id="bottles-row">${bottleButtons}</div>
                </section>

                <div id="book-modal" class="modal hidden" role="dialog" aria-label="Cocktail recipe book"></div>
                <div id="menu-modal" class="modal hidden" role="dialog" aria-label="Paused">
                    <div class="sheet sheet-menu">
                        <p class="sheet-kicker">${nightLabel} ${state.night}</p>
                        <h2>Paused</h2>
                        <div class="menu-toggles">
                            <button id="btn-sfx" class="toggle" type="button" aria-pressed="${!this.sound.isSfxMuted()}">${this.sound.isSfxMuted() ? icon('soundOff') : icon('soundOn')}<span>Sound</span></button>
                            <button id="btn-music" class="toggle" type="button" aria-pressed="${!this.sound.isMusicMuted()}">${this.sound.isMusicMuted() ? icon('musicOff') : icon('musicOn')}<span>Music</span></button>
                        </div>
                        <button id="btn-resume" class="btn btn-primary" type="button"><span>Back to the bar</span></button>
                        <button id="btn-quit" class="btn btn-ghost" type="button">${icon('home')}<span>Leave shift</span></button>
                    </div>
                </div>
            </main>
        `

        const canvas = this.root.querySelector(
            '#mat-canvas'
        ) as HTMLCanvasElement
        this.renderer = new MatRenderer(canvas)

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

    private toggleBook(open: boolean, highlight: string | null = null): void {
        this.bookOpen = open
        this.bookHighlight = open ? highlight : null
        this.renderRecipeBookModal()
    }

    private setPaused(paused: boolean): void {
        if (!this.state || this.state.phase !== 'playing') {
            return
        }
        this.paused = paused
        if (paused) {
            this.clearActivePour()
            this.sound.stopPour()
            if (this.bookOpen) {
                this.toggleBook(false)
            }
        }
        this.root
            .querySelector('#menu-modal')
            ?.classList.toggle('hidden', !paused)
        this.root
            .querySelector('.screen-play')
            ?.classList.toggle('is-paused', paused)
        if (!paused) {
            this.lastFrameTime = performance.now()
        }
    }

    private syncSoundToggles(): void {
        const sfx = this.root.querySelector('#btn-sfx')
        if (sfx) {
            const muted = this.sound.isSfxMuted()
            sfx.setAttribute('aria-pressed', String(!muted))
            sfx.innerHTML = `${muted ? icon('soundOff') : icon('soundOn')}<span>Sound</span>`
        }
        const music = this.root.querySelector('#btn-music')
        if (music) {
            const muted = this.sound.isMusicMuted()
            music.setAttribute('aria-pressed', String(!muted))
            music.innerHTML = `${muted ? icon('musicOff') : icon('musicOn')}<span>Music</span>`
        }
    }

    private bindPlayControls(canvas: HTMLCanvasElement): void {
        const q = (sel: string) => this.root.querySelector(sel)

        q('#btn-book')?.addEventListener('click', () => {
            this.sound.unlock()
            this.toggleBook(!this.bookOpen)
        })
        q('#btn-menu')?.addEventListener('click', () => {
            this.sound.unlock()
            this.setPaused(true)
        })
        q('#btn-resume')?.addEventListener('click', () => this.setPaused(false))
        q('#btn-quit')?.addEventListener('click', () => {
            this.paused = false
            this.state = null
            this.sound.setMusicActive(false, 'quiet')
            this.renderTitleScreen()
        })
        const menu = q('#menu-modal')
        menu?.addEventListener('click', (e) => {
            if (e.target === menu) {
                this.setPaused(false)
            }
        })
        q('#btn-sfx')?.addEventListener('click', () => {
            this.sound.unlock()
            this.sound.toggleSfx()
            this.syncSoundToggles()
        })
        q('#btn-music')?.addEventListener('click', () => {
            this.sound.unlock()
            this.sound.toggleMusic()
            this.syncSoundToggles()
        })

        // Counter tools
        q('#btn-ice')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state && !this.paused) {
                addIce(this.state)
            }
        })
        q('#btn-garnish')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state && !this.paused) {
                addGarnish(this.state)
            }
        })
        q('#btn-mix')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state && !this.paused) {
                applyMixGesture(this.state, 0.34)
            }
        })
        q('#btn-dump')?.addEventListener('click', () => {
            this.sound.unlock()
            if (this.state && !this.paused) {
                dumpGlass(this.state)
            }
        })
        q('#btn-quick-serve')?.addEventListener('click', () =>
            this.handleServeBest()
        )

        // Hold-to-pour bottles (pointer capture so fingers never stick)
        this.root
            .querySelectorAll<HTMLButtonElement>('.bottle-pad')
            .forEach((pad) => {
                const bottleId = pad.dataset.bottle as IngredientId
                pad.addEventListener('pointerdown', (e) => {
                    e.preventDefault()
                    if (this.paused) {
                        return
                    }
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

        // Counter gestures: tap the other glass to swap, rub to mix, swipe up to serve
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
            if (
                this.matDragPointerId !== e.pointerId ||
                !this.state ||
                this.paused
            ) {
                return
            }
            const rect = canvas.getBoundingClientRect()
            const x = e.clientX - rect.left
            const y = e.clientY - rect.top
            const totalDy = this.matDragStartY - y
            const totalDx = Math.abs(x - this.matDragStartX)
            const stepDx = Math.abs(x - this.matLastX)
            this.matLastX = x

            if (
                !this.matServedSwipe &&
                totalDy > 54 &&
                totalDy > totalDx * 1.15
            ) {
                this.matServedSwipe = true
                this.handleServeBest()
                return
            }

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

        // Delegated: serve by tapping guest / ticket, or open the book for by-name orders
        q('#guests-grid')?.addEventListener('click', (e) => {
            const target = e.target as HTMLElement
            const help = target.closest<HTMLElement>('[data-book-recipe]')
            if (help) {
                this.sound.unlock()
                this.toggleBook(true, help.dataset.bookRecipe ?? null)
                return
            }
            const card = target.closest<HTMLElement>('[data-seat]')
            if (!card) {
                return
            }
            const seat = Number(card.dataset.seat)
            if (!Number.isNaN(seat)) {
                this.handleServeSeat(seat)
            }
        })

        q('#banter-slot')?.addEventListener('click', (e) => {
            const btn = (e.target as HTMLElement).closest<HTMLElement>(
                '[data-banter-seat]'
            )
            if (!btn || !this.state || this.paused) {
                return
            }
            this.sound.unlock()
            const seat = Number(btn.dataset.banterSeat)
            const choice = Number(btn.dataset.banterChoice) as 0 | 1
            answerBanter(this.state, seat, choice)
            this.syncPlayHud()
        })
    }

    /* ============================================================ */
    /*  Per-frame DOM sync                                          */
    /* ============================================================ */

    private syncPlayHud(): void {
        const state = this.state
        if (!state || state.phase !== 'playing') {
            return
        }
        const shell = this.root.querySelector<HTMLElement>('.screen-play')
        if (!shell) {
            return
        }

        const left = Math.max(0, state.maxWalkouts - state.walkouts)
        const metQuota = state.tipsEarned >= state.quota
        const clockText = formatClock(state.timeLeft)
        const hudKey = `${clockText}|${state.tipsEarned}|${state.quota}|${state.vibeTier}|${state.streak}|${state.walkouts}`
        if (hudKey !== this.lastHudKey) {
            this.lastHudKey = hudKey
            shell.setAttribute('data-vibe', state.vibeTier)

            const clockEl = this.root.querySelector('#hud-clock')
            if (clockEl) {
                clockEl.textContent = clockText
                clockEl.classList.toggle('urgent', state.timeLeft <= 12)
            }
            const tipsEl = this.root.querySelector('#hud-tips')
            if (tipsEl) {
                tipsEl.textContent = `$${state.tipsEarned}`
                tipsEl.classList.toggle('met', metQuota)
            }
            const quotaEl = this.root.querySelector('#hud-quota')
            if (quotaEl) {
                quotaEl.textContent = metQuota
                    ? 'quota met'
                    : `of $${state.quota}`
            }
            const jarFill = this.root.querySelector('#hud-jar-fill')
            if (jarFill) {
                const pct = Math.min(
                    1,
                    state.tipsEarned / Math.max(1, state.quota)
                )
                jarFill.setAttribute('y', String(34 - 23 * pct))
            }
            this.root
                .querySelector('#hud-jar')
                ?.classList.toggle('met', metQuota)

            const vibeLabel = this.root.querySelector('#hud-vibe-label')
            if (vibeLabel) {
                const mult = getVibeMultiplier(state.vibeTier)
                vibeLabel.textContent =
                    mult > 1
                        ? `${getVibeLabel(state.vibeTier)} ×${mult.toFixed(2)}`
                        : getVibeLabel(state.vibeTier)
            }

            const streakEl = this.root.querySelector<HTMLElement>('#hud-streak')
            if (streakEl) {
                streakEl.hidden = state.streak < 2
                const b = streakEl.querySelector('b')
                if (b) {
                    b.textContent = String(state.streak)
                }
                streakEl.classList.toggle('hot', state.streak >= 4)
            }

            const strikesEl = this.root.querySelector('#hud-strikes')
            if (strikesEl) {
                let html = ''
                for (let i = 0; i < state.maxWalkouts; i++) {
                    html += icon('glass', i < left ? 'strike' : 'strike lost')
                }
                strikesEl.innerHTML = html
                strikesEl.classList.toggle('danger', left === 1)
            }
        }
        shell.style.setProperty('--vibe', (state.vibe / 100).toFixed(3))

        // Counter tool states
        const glass = getActiveGlass(state)
        const ready = glass.totalFill > 0.08 && !glass.spilled
        const toolFp = `${glass.hasIce}|${glass.hasGarnish}|${glass.mixDone}|${glass.spilled}|${ready}`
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
            this.root
                .querySelector('#btn-quick-serve')
                ?.classList.toggle('ready', ready)
        }

        this.syncSeats(state)
        this.syncBanter(state)

        const zones = this.renderer?.getHitZones()
        const chevron = this.root.querySelector<HTMLElement>('#btn-quick-serve')
        if (zones && chevron) {
            chevron.style.left = `${Math.round(zones.glassCenterX)}px`
            chevron.style.top = `${Math.round(Math.max(4, zones.glassCenterY - zones.glassRadius * 1.15 - 30))}px`
        }
        shell.classList.toggle(
            'banter-on',
            this.lastBanterFingerprint !== 'none' &&
                this.lastBanterFingerprint !== ''
        )
    }

    private syncSeats(state: RunState): void {
        const grid = this.root.querySelector('#guests-grid')
        if (!grid) {
            return
        }
        for (let i = 0; i < state.guests.length; i++) {
            const g = state.guests[i]
            const seatEl = grid.querySelector<HTMLElement>(`[data-slot="${i}"]`)
            if (!seatEl) {
                continue
            }
            const fp = g
                ? `${g.id}:${guestMood(g)}:${g.charmed}:${g.banter ? 1 : 0}:${g.replyText}:${g.byName}`
                : 'empty'
            if (fp !== this.seatFingerprints[i]) {
                const prev = this.seatGuests[i] ?? null
                const isNewGuest = Boolean(g) && prev?.id !== g?.id
                this.seatFingerprints[i] = fp
                this.seatGuests[i] = g
                seatEl.className = `guest-seat ${g ? 'occupied' : 'empty'}${g?.charmed ? ' charmed' : ''}${g?.banter ? ' talking' : ''}${isNewGuest ? ' arriving' : ''}`
                seatEl.innerHTML = g
                    ? this.renderSeat(g, i)
                    : this.renderEmptySeat()
                if (prev && prev.id !== g?.id) {
                    this.spawnDepartGhost(seatEl, prev, this.departMoods.get(i))
                }
                this.departMoods.delete(i)
            }

            if (g) {
                const fill = seatEl.querySelector<HTMLElement>(
                    `[data-patience-seat="${i}"]`
                )
                if (fill) {
                    const ratio = Math.max(
                        0,
                        Math.min(1, g.patience / g.maxPatience)
                    )
                    fill.style.transform = `scaleX(${ratio.toFixed(3)})`
                    fill.dataset.level =
                        ratio > 0.5 ? 'high' : ratio > 0.25 ? 'mid' : 'low'
                }
            }
        }
    }

    private renderEmptySeat(): string {
        return `<div class="stool" aria-hidden="true">
            <svg viewBox="0 0 60 40"><ellipse cx="30" cy="30" rx="22" ry="7" fill="#2a1a10"/><ellipse cx="30" cy="27" rx="22" ry="7" fill="url(#stool-top)"/><defs><linearGradient id="stool-top" x1="0" x2="1"><stop offset="0" stop-color="#3a1f14"/><stop offset=".45" stop-color="#7a3b28"/><stop offset="1" stop-color="#2a150d"/></linearGradient></defs></svg>
        </div>`
    }

    private renderSeat(g: GuestState, idx: number): string {
        const rec = RECIPE_BY_ID[g.recipeId]
        const meta = ARCHETYPES[g.archetype]
        let slot: string
        if (g.replyText) {
            slot = `<div class="reply-bubble">${g.replyText}</div>`
        } else if (g.byName) {
            slot = `<button type="button" class="ticket by-name" data-seat="${idx}" aria-label="Serve ${g.name} a ${rec.name}">
                    <span class="ticket-kicker">By name · +40%</span>
                    <strong class="drink-name">${rec.shortName}</strong>
                    <span class="patience"><i data-patience-seat="${idx}"></i></span>
                </button>
                <button type="button" class="ticket-help" data-book-recipe="${rec.id}" aria-label="Look up ${rec.name}">${icon('question')}</button>`
        } else {
            slot = `<button type="button" class="ticket" data-seat="${idx}" aria-label="Serve ${g.name} a ${rec.name}">
                    <span class="ticket-row">
                        ${miniGlass(rec)}
                        <span class="ticket-text">
                            <strong class="drink-name">${rec.shortName}</strong>
                            <span class="glyphs">${recipeGlyphs(rec)}</span>
                        </span>
                    </span>
                    <span class="patience"><i data-patience-seat="${idx}"></i></span>
                </button>`
        }
        return `
            <div class="ticket-slot">${slot}</div>
            <button type="button" class="guest-btn" data-seat="${idx}" aria-label="Serve ${g.name} (${meta.label})" style="--d:${(idx * 0.7) % 2}s">
                <span class="guest-figure">${renderGuestPortraitSvg(g)}</span>
                ${g.charmed ? `<span class="charm-star">${icon('star')}</span>` : ''}
                ${g.banter ? '<span class="talk-dots"><i></i><i></i><i></i></span>' : ''}
            </button>
            <span class="guest-name">${g.name}${g.archetype === 'vip' ? ' <em>VIP</em>' : g.archetype === 'critic' ? ' <em>Critic</em>' : ''}</span>
        `
    }

    private spawnDepartGhost(
        seatEl: HTMLElement,
        guest: GuestState,
        mood: DepartMood | undefined
    ): void {
        const ghost = document.createElement('div')
        ghost.className = `guest-ghost leave-${mood ?? 'neutral'}`
        ghost.setAttribute('aria-hidden', 'true')
        ghost.innerHTML = renderGuestPortraitSvg(guest, mood ?? 'neutral', 'x')
        seatEl.appendChild(ghost)
        globalThis.setTimeout(() => ghost.remove(), 900)
    }

    private syncBanter(state: RunState): void {
        const talkingGuest =
            state.guests.find((g) => g !== null && g.banter !== null) ?? null
        const banterFp = talkingGuest
            ? `${talkingGuest.id}:${talkingGuest.banter?.id}:${Boolean(state.perks.smooth_listener)}`
            : 'none'
        const banterSlot = this.root.querySelector('#banter-slot')
        if (!banterSlot || banterFp === this.lastBanterFingerprint) {
            return
        }
        this.lastBanterFingerprint = banterFp
        if (!talkingGuest || !talkingGuest.banter) {
            banterSlot.innerHTML = ''
            banterSlot.classList.remove('active')
            return
        }
        const b = talkingGuest.banter
        const showHint = Boolean(state.perks.smooth_listener)
        banterSlot.classList.add('active')
        banterSlot.innerHTML = `
            <div class="banter-card" style="--seat:${talkingGuest.seatIndex};--seats:${state.maxSeats}">
                <p class="banter-line"><span class="banter-who">${talkingGuest.name}</span>“${b.line.replace(/^["“]+|["”]+$/g, '')}”</p>
                <div class="banter-choices">
                    ${b.choices
                        .map(
                            (c, ci) =>
                                `<button type="button" class="banter-btn${showHint && ci === b.bestIndex ? ' hinted' : ''}" data-banter-seat="${talkingGuest.seatIndex}" data-banter-choice="${ci}">${c.label}</button>`
                        )
                        .join('')}
                </div>
            </div>`
    }

    private syncBreakdownStrip(): void {
        const el = this.root.querySelector('#breakdown-strip')
        if (!el) {
            return
        }
        const b = this.lastBreakdown
        if (!b) {
            el.classList.remove('show')
            return
        }
        el.classList.remove('show')
        void (el as HTMLElement).offsetWidth
        el.classList.add('show')
        if (b.grade === 'rejected') {
            el.innerHTML = `<span class="bd-bad">Sent back · ${b.reason}</span>`
            return
        }
        const parts: string[] = [
            `<b>${b.grade.toUpperCase()}</b> ×${b.accuracyMult.toFixed(2)}`,
        ]
        if (b.streakMult + b.perkMult > 1.01) {
            parts.push(`STREAK ×${(b.streakMult + b.perkMult).toFixed(2)}`)
        }
        if (b.charmMult > 1) {
            parts.push(`CHARM ×${b.charmMult.toFixed(2)}`)
        }
        if (b.vibeMult > 1) {
            parts.push(`VIBE ×${b.vibeMult.toFixed(2)}`)
        }
        if (b.memoryMult > 1) {
            parts.push('BY NAME ×1.40')
        }
        if (b.vipMult > 1) {
            parts.push(`VIP ×${b.vipMult.toFixed(2)}`)
        }
        el.innerHTML = parts.map((p) => `<span>${p}</span>`).join('<i>·</i>')
    }

    private flyCoins(count: number): void {
        const shell = this.root.querySelector<HTMLElement>('.screen-play')
        const jar = this.root.querySelector<HTMLElement>('#hud-jar')
        const canvas = this.root.querySelector<HTMLElement>('#mat-canvas')
        if (!shell || !jar || !canvas || !this.renderer) {
            return
        }
        const s = shell.getBoundingClientRect()
        const j = jar.getBoundingClientRect()
        const c = canvas.getBoundingClientRect()
        const z = this.renderer.getHitZones()
        const sx = c.left - s.left + z.glassCenterX
        const sy = c.top - s.top + z.glassCenterY - z.glassRadius * 0.4
        const tx = j.left - s.left + j.width / 2
        const ty = j.top - s.top + j.height / 2
        for (let i = 0; i < count; i++) {
            const coin = document.createElement('span')
            coin.className = 'coin-fly'
            const jitter = (i - count / 2) * 9
            coin.style.left = `${sx + jitter}px`
            coin.style.top = `${sy}px`
            coin.style.setProperty('--dx', `${tx - sx - jitter}px`)
            coin.style.setProperty('--dy', `${ty - sy}px`)
            coin.style.animationDelay = `${i * 55}ms`
            shell.appendChild(coin)
            globalThis.setTimeout(() => coin.remove(), 1100 + i * 55)
        }
        globalThis.setTimeout(() => {
            jar.classList.remove('bump')
            void jar.offsetWidth
            jar.classList.add('bump')
        }, 650)
    }

    /* ============================================================ */
    /*  Recipe book                                                 */
    /* ============================================================ */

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
            <div class="sheet sheet-paper book-sheet">
                <div class="sheet-head">
                    <div>
                        <p class="sheet-kicker">House menu</p>
                        <h2>Cocktails</h2>
                    </div>
                    <button id="btn-close-book" class="icon-btn" type="button" aria-label="Close recipe book">${icon('close')}</button>
                </div>
                <div class="book-list">
                    ${recipes
                        .map((r) => {
                            const ing = (
                                Object.entries(r.ingredients) as [
                                    IngredientId,
                                    number,
                                ][]
                            )
                                .map(
                                    ([id, amt]) =>
                                        `${Math.round(amt * 100)}% ${BOTTLE_PLATE_NAMES[id].toLowerCase()}`
                                )
                                .join(' · ')
                            const steps = recipeSteps(r)
                            return `
                                <div class="book-row${r.id === this.bookHighlight ? ' highlight' : ''}" data-recipe="${r.id}">
                                    ${miniGlass(r)}
                                    <div class="book-info">
                                        <div class="book-title"><strong>${r.name}</strong><span class="book-dots"></span><span class="book-price">$${r.basePrice}</span></div>
                                        <div class="book-ing">${ing}</div>
                                        ${steps ? `<div class="book-steps">${steps}</div>` : ''}
                                    </div>
                                </div>`
                        })
                        .join('')}
                </div>
            </div>
        `

        modal
            .querySelector('#btn-close-book')
            ?.addEventListener('click', () => this.toggleBook(false))
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.toggleBook(false)
            }
        })
        if (this.bookHighlight) {
            const row = modal.querySelector<HTMLElement>('.book-row.highlight')
            row?.scrollIntoView?.({ block: 'center' })
        }
    }

    /* ============================================================ */
    /*  Shop                                                        */
    /* ============================================================ */

    private renderShopScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        this.resizeObserver?.disconnect()
        const summary = state.nightHistory[state.nightHistory.length - 1]
        const owned = (Object.entries(state.perks) as [PerkId, number][])
            .filter(([, count]) => count > 0)
            .map(([id, count]) => {
                const def = PERK_BY_ID[id]
                return `<span class="owned-perk" title="${def.title}${count > 1 ? ` ×${count}` : ''}">${icon(perkIcon(id))}${count > 1 ? `<b>${count}</b>` : ''}</span>`
            })
            .join('')

        this.root.innerHTML = `
            <main class="shell screen-shop">
                <div class="shop-wrap">
                    <header class="shop-header">
                        <div>
                            <p class="shop-kicker">Night ${summary.night} cleared</p>
                            <h1 class="shop-title">After-Hours Supply</h1>
                        </div>
                        <div class="wallet">${icon('coin')}<strong>$${state.wallet}</strong></div>
                    </header>
                    <p class="tally">Earned <b>$${summary.earned}</b> on a <b>$${summary.quota}</b> quota · <span class="pos">+$${summary.surplus + 18}</span> to spend</p>

                    <div class="shop-offers">
                        ${state.shopOffers
                            .map((o, idx) => {
                                const canAfford =
                                    !o.purchased && state.wallet >= o.price
                                return `
                                    <button type="button" class="offer-card ${o.purchased ? 'sold' : canAfford ? 'affordable' : 'locked'}" data-offer="${idx}" ${o.purchased || !canAfford ? 'disabled' : ''}>
                                        <span class="offer-icon">${icon(offerIcon(o))}</span>
                                        <span class="offer-body">
                                            <span class="offer-tag">${o.tag}</span>
                                            <strong>${o.title}</strong>
                                            <span class="offer-sub">${o.subtitle}</span>
                                        </span>
                                        <span class="offer-price">${o.purchased ? icon('check') : `$${o.price}`}</span>
                                    </button>`
                            })
                            .join('')}
                    </div>

                    ${owned ? `<div class="owned-strip"><span>On the shelf</span>${owned}</div>` : ''}

                    <div class="shop-footer">
                        <button id="btn-reroll" type="button" class="btn btn-ghost" ${state.wallet < state.rerollCost ? 'disabled' : ''}>${icon('refresh')}<span>Reroll $${state.rerollCost}</span></button>
                        <button id="btn-next-night" type="button" class="btn btn-primary"><span>Open night ${state.night + 1}</span>${icon('arrowRight')}</button>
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

    /* ============================================================ */
    /*  Game over receipt                                           */
    /* ============================================================ */

    private renderGameOverScreen(): void {
        const state = this.state
        if (!state) {
            return
        }
        this.resizeObserver?.disconnect()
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
                            <span>${state.mode === 'daily' && state.dateStr ? `DAILY SHIFT · ${state.dateStr}` : 'SPEAKEASY BAR TAB'}</span>
                            <p class="over-reason">${reasonLabel}</p>
                        </div>
                        <div class="receipt-rule"></div>
                        <div class="receipt-lines">
                            <div><span>NIGHTS CLEARED</span><strong>${survived}</strong></div>
                            <div><span>DRINKS SERVED</span><strong>${state.drinksServed} (${state.crispCount} CRISP)</strong></div>
                            <div><span>BANTER WINS</span><strong>${state.banterWins}</strong></div>
                            <div><span>PEAK ROOM VIBE</span><strong>${getVibeLabel(peakTier).toUpperCase()}</strong></div>
                            <div><span>BEST STREAK</span><strong>${state.bestStreak}×</strong></div>
                            ${state.bestDrinkTip > 0 ? `<div><span>TOP POUR</span><strong>${state.bestDrinkName} ($${state.bestDrinkTip})</strong></div>` : ''}
                        </div>
                        <div class="receipt-rule"></div>
                        <div class="receipt-nights">
                            ${state.nightHistory
                                .map(
                                    (n) =>
                                        `<div class="rn-row"><span>Night ${n.night}</span><span>$${n.earned} / $${n.quota}</span><span>${n.cleared ? 'PAID' : 'SHORT'}</span></div>`
                                )
                                .join('')}
                        </div>
                        <div class="receipt-total"><span>TOTAL TIPS</span><strong>$${state.totalCash.toLocaleString()}</strong></div>
                        <p class="receipt-thanks">Thank you — come again</p>
                    </div>

                    <div class="over-actions">
                        <button id="btn-retry" type="button" class="btn btn-primary"><span>Another shift</span></button>
                        <div class="over-row">
                            <button id="btn-copy-receipt" type="button" class="btn btn-secondary">${this.receiptCopied ? 'Copied Bar-Tab' : 'Share bar-tab'}</button>
                            <button id="btn-back-title" type="button" class="btn btn-ghost">${icon('home')}<span>Title</span></button>
                        </div>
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
                        btn.textContent = 'Copied Bar-Tab'
                    }
                } catch {
                    // Clipboard unavailable — fail quietly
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

    /* ============================================================ */
    /*  Keyboard                                                    */
    /* ============================================================ */

    private bindKeyboard(): void {
        globalThis.addEventListener('keydown', (e) => {
            const state = this.state
            if (!state) {
                return
            }
            const key = e.key.toLowerCase()
            if (key === 'm') {
                this.sound.toggleSfx()
                this.syncSoundToggles()
                return
            }
            if (key === 'n') {
                this.sound.toggleMusic()
                this.syncSoundToggles()
                return
            }

            if (state.phase !== 'playing') {
                return
            }

            if (key === 'escape' || key === 'p') {
                if (this.bookOpen) {
                    this.toggleBook(false)
                } else {
                    this.setPaused(!this.paused)
                }
                return
            }
            if (this.paused) {
                return
            }
            if (key === 'b') {
                this.toggleBook(!this.bookOpen)
                return
            }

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
