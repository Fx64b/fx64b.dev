// The archery HUD and cards: the end and arrow counter, the score of each
// arrow and the total, the wind, the sight mark, the draw meter and pad,
// short messages, the skip button, and the start, pause and result cards.
// Plain DOM; the game calls the setters, the HUD never reads game state.
import { ringColour } from '../game/archery/scoring'
import { msToKmh } from '../physics/units'
import { ensureArcheryStyles } from './archeryStyle'
import { ICONS, h, prefersTouch, svg } from './dom'
import { formatKmhValue } from './format'

export interface ArcheryInfo {
    mode: 'round' | 'practice'
    /** End number (1 first) and the number of ends (0 in practice). */
    end: number
    ends: number
    /** Arrow in the end (1 first) and arrows per end. */
    arrow: number
    perEnd: number
    /** Distance to the target, m. */
    distance: number
}

export interface ChipData {
    /** 'X', '10' .. '1', 'M', or '' for an arrow not yet shot. */
    label: string
    score: number
    /** Leave a small gap before this chip (a new end). */
    gap?: boolean
    /** The next arrow. */
    next?: boolean
}

export interface CardButton {
    label: string
    kind?: 'primary' | 'secondary' | 'quiet'
    onClick: () => void
}

export interface StartCardData {
    /** Best round total and Xs, or null. */
    best: { total: number; xs: number } | null
    /** Distances of the targets for practice, m (in range order). */
    practice: { label: string; onClick: () => void }[]
    onRound: () => void
    onLeave: () => void
}

export interface ResultArrow {
    /** Place on the face as a part of the face radius (-1..1). */
    u: number
    v: number
    score: number
    x: boolean
}

export interface ResultEnd {
    distance: number
    labels: string[]
    total: number
}

export interface ResultCardData {
    total: number
    max: number
    xs: number
    tens: number
    arrows: ResultArrow[]
    ends: ResultEnd[]
    best: { total: number; xs: number } | null
    newBest: boolean
    onAgain: () => void
    onPractice: () => void
    onLeave: () => void
}

export interface ArcheryHud {
    el: HTMLElement
    /** The draw pad. Pass it to createArcheryInput. */
    pad: HTMLElement
    setInfo(info: ArcheryInfo): void
    /** Score chips and the total; `max` null in practice. */
    setScores(chips: ChipData[], total: number, max: number | null): void
    /** Wind speed in m/s and its direction relative to the aim (0 = toward
     *  the target, +pi/2 = toward the archer's right). */
    setWind(speedMs: number, relativeAngleRad: number): void
    /** Draw 0..1 and whether the archer holds it. */
    setDraw(draw: number, drawing: boolean): void
    /** 'aim' shows the pad, the meter and the sight; 'flight' shows the
     *  skip button. */
    setPhase(phase: 'aim' | 'flight'): void
    toast(text: string, tone?: 'neutral' | 'accent', ms?: number): void
    showHint(v: boolean, text?: string): void
    setVisible(v: boolean): void
    onMenu(cb: () => void): () => void
    onSkip(cb: () => void): () => void
    onHintDismiss(cb: () => void): () => void
    showStart(data: StartCardData): void
    showPause(sub: string, buttons: CardButton[]): void
    showResult(data: ResultCardData): void
    hideCard(): void
    cardOpen(): boolean
    dispose(): void
}

export const ARCHERY_HINT =
    'Hold Space or the mouse to draw, release to shoot. Click the view to aim with the mouse. Esc lets down.'
export const ARCHERY_HINT_TOUCH =
    'Drag to aim. Hold the pad to draw, release to shoot. Slide away to let down.'

function wrapPi(a: number): number {
    const t = 2 * Math.PI
    return ((((a + Math.PI) % t) + t) % t) - Math.PI
}

/** A small target face with the arrows on it, as SVG markup. */
export function faceSvg(arrows: readonly ResultArrow[]): string {
    const colours = ['#f3f1ea', '#2a2a2a', '#3a9fd6', '#d94a3c', '#f2d44a']
    const parts: string[] = []
    for (let ring = 1; ring <= 10; ring++) {
        const r = (50 * (11 - ring)) / 10
        const zone = Math.floor((ring - 1) / 2)
        const line =
            zone === 1 ? 'rgba(240,236,226,0.8)' : 'rgba(30,30,30,0.45)'
        parts.push(
            `<circle cx="50" cy="50" r="${r - 0.2}" fill="${colours[zone]}" stroke="${line}" stroke-width="0.35"/>`
        )
    }
    parts.push(
        '<circle cx="50" cy="50" r="2.5" fill="none" stroke="rgba(30,30,30,0.45)" stroke-width="0.3"/>'
    )
    for (const a of arrows) {
        if (a.score <= 0) {
            continue
        }
        const x = 50 + Math.max(-1.05, Math.min(1.05, a.u)) * 50
        const y = 50 - Math.max(-1.05, Math.min(1.05, a.v)) * 50
        parts.push(
            `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.4" fill="#fffdf6" stroke="#2b2822" stroke-width="1"/>`
        )
    }
    return `<svg viewBox="-2 -2 104 104" class="ar-face" role="img" aria-label="Target with the arrows">${parts.join('')}</svg>`
}

export function createArcheryHud(root: HTMLElement): ArcheryHud {
    ensureArcheryStyles()
    const touch = prefersTouch()

    // --- Score panel, top left.
    const modeEl = h('span', { class: 'ar-mode' }, 'Round')
    const whereEl = h('div', { class: 'ar-where' }, '')
    const chipsEl = h('div', {
        class: 'ar-chips',
        'aria-label': 'Arrow scores',
    })
    const totalValue = h('span', { class: 'fw-num' }, '0')
    const totalMax = h('span', { class: 'ar-max' }, '/ 90')
    const menuBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-icon-btn ar-menu',
            'aria-label': 'Menu',
            title: 'Menu (Esc)',
        },
        svg(ICONS.menu)
    )
    const scorePanel = h(
        'section',
        { class: 'fw-panel ar-score', 'aria-label': 'Archery' },
        h('div', { class: 'ar-title' }, 'Archery', modeEl),
        whereEl,
        chipsEl,
        h('div', { class: 'ar-total' }, 'Total', totalValue, totalMax),
        menuBtn
    )

    // --- Wind, top right (the golf wind panel).
    const windArrow = svg(
        '<g><path d="M12 19.5V6.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M7.6 10.2L12 5.2l4.4 5z" fill="currentColor"/></g>',
        'fw-wind-arrow'
    )
    const windValue = h('span', { class: 'fw-num' }, '0')
    const windUnit = h('span', { class: 'fw-unit' }, 'km/h')
    const windPanel = h(
        'section',
        { class: 'fw-panel fw-wind', 'aria-label': 'Wind' },
        h(
            'div',
            { class: 'fw-wind-dial', 'aria-hidden': 'true' },
            h('span', { class: 'fw-wind-aim' }),
            windArrow
        ),
        h(
            'div',
            { class: 'fw-stat' },
            h('span', { class: 'fw-big' }, windValue, windUnit),
            h('span', { class: 'fw-label' }, 'Wind')
        )
    )

    // --- Sight mark, draw meter and pad.
    const sight = h('div', { class: 'ar-sight', 'aria-hidden': 'true' })
    const meterFill = h('span', { class: 'fw-meter-fill' })
    const meter = h(
        'div',
        {
            class: 'fw-meter',
            role: 'meter',
            'aria-label': 'Draw',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': 0,
        },
        meterFill
    )
    const pad = h(
        'div',
        {
            class: 'fw-pad',
            role: 'button',
            'aria-label': 'Draw. Hold to draw, release to shoot.',
        },
        h('span', { class: 'fw-pad-ring', 'aria-hidden': 'true' }),
        h('span', { class: 'fw-pad-label' }, 'Draw')
    )
    const drawGroup = h('div', { class: 'fw-swing' }, meter, pad)

    const hintText = h('span', { class: 'fw-hint-text' }, '')
    const hintClose = h(
        'button',
        { type: 'button', class: 'fw-icon-btn', 'aria-label': 'Dismiss hint' },
        svg(ICONS.close)
    )
    const hint = h(
        'div',
        { class: 'fw-panel fw-hint', hidden: true },
        hintText,
        hintClose
    )
    const toastEl = h('div', {
        class: 'fw-panel fw-toast',
        role: 'status',
        'aria-live': 'polite',
    })
    const skipBtn = h(
        'button',
        { type: 'button', class: 'fw-panel fw-skip', tabindex: -1 },
        h('span', {}, 'Skip'),
        svg(ICONS.forward)
    )

    const el = h(
        'div',
        { class: 'fw-hud ar-hud', 'data-mode': 'aim' },
        sight,
        scorePanel,
        windPanel,
        toastEl,
        hint,
        drawGroup,
        skipBtn
    )

    // --- Cards.
    const screens = h('div', {
        class: 'fw-screens ar-screens',
        'data-hidden': '',
        inert: '',
    })
    root.append(el, screens)

    const menuCbs = new Set<() => void>()
    const skipCbs = new Set<() => void>()
    const hintCbs = new Set<() => void>()
    const call = (set: Set<() => void>) => {
        for (const cb of [...set]) {
            cb()
        }
    }
    const keep = (e: Event) => e.preventDefault()
    menuBtn.addEventListener('pointerdown', keep)
    menuBtn.addEventListener('click', () => call(menuCbs))
    skipBtn.addEventListener('pointerdown', keep)
    skipBtn.addEventListener('click', () => call(skipCbs))
    hintClose.addEventListener('click', () => {
        hint.hidden = true
        call(hintCbs)
    })

    let windDeg = 0
    let toastTimer: ReturnType<typeof setTimeout> | null = null
    let open = false

    function button(b: CardButton): HTMLButtonElement {
        const kind = b.kind ?? 'secondary'
        const btn = h(
            'button',
            {
                type: 'button',
                class: `fw-btn fw-btn-${kind}${kind === 'quiet' ? '' : ' fw-btn-block'}`,
            },
            b.label
        )
        btn.addEventListener('click', () => b.onClick())
        return btn
    }

    function showCard(card: HTMLElement): void {
        screens.replaceChildren(card)
        screens.removeAttribute('data-hidden')
        screens.removeAttribute('inert')
        open = true
        el.setAttribute('data-hidden', '')
        const first = card.querySelector<HTMLButtonElement>('button')
        first?.focus({ preventScroll: true })
    }

    function on(set: Set<() => void>, cb: () => void): () => void {
        set.add(cb)
        return () => {
            set.delete(cb)
        }
    }

    function bestLine(best: { total: number; xs: number } | null): string {
        if (!best) {
            return 'No best round yet.'
        }
        return `Best round: ${best.total} of 90${best.xs ? `, ${best.xs} X` : ''}.`
    }

    const hud: ArcheryHud = {
        el,
        pad,
        setInfo(info) {
            modeEl.textContent = info.mode === 'round' ? 'Round' : 'Practice'
            const parts: string[] = []
            if (info.mode === 'round') {
                parts.push(`End ${info.end} of ${info.ends}`)
            } else {
                parts.push(`End ${info.end}`)
            }
            parts.push(`Arrow ${info.arrow} of ${info.perEnd}`)
            parts.push(`${Math.round(info.distance)} m`)
            whereEl.textContent = parts.join(' · ')
        },
        setScores(chips, total, max) {
            chipsEl.replaceChildren(
                ...chips.map((c) =>
                    h(
                        'span',
                        {
                            class: 'ar-chip',
                            'data-ring': c.label ? ringColour(c.score) : null,
                            'data-gap': c.gap ? '' : null,
                            'data-next': c.next ? '' : null,
                        },
                        c.label
                    )
                )
            )
            totalValue.textContent = String(total)
            totalMax.textContent = max === null ? '' : `/ ${max}`
        },
        setWind(speedMs, rel) {
            const calm = msToKmh(speedMs) < 0.5
            windPanel.toggleAttribute('data-calm', calm)
            windValue.textContent = calm ? 'Calm' : formatKmhValue(speedMs)
            windUnit.hidden = calm
            const target = (rel * 180) / Math.PI
            windDeg +=
                (wrapPi(((target - windDeg) * Math.PI) / 180) * 180) / Math.PI
            windArrow.style.transform = `rotate(${windDeg.toFixed(2)}deg)`
        },
        setDraw(draw, drawing) {
            const v = Math.max(0, Math.min(1, draw))
            meterFill.style.transform = `scaleY(${v.toFixed(3)})`
            meter.setAttribute('aria-valuenow', String(Math.round(v * 100)))
            meter.toggleAttribute('data-charging', drawing)
            meter.toggleAttribute('data-full', v >= 1)
            pad.toggleAttribute('data-active', drawing)
        },
        setPhase(phase) {
            el.dataset.mode = phase
            skipBtn.tabIndex = phase === 'flight' ? 0 : -1
        },
        toast(text, tone = 'neutral', ms = 2000) {
            toastEl.textContent = text
            toastEl.dataset.tone = tone
            toastEl.removeAttribute('data-show')
            void toastEl.offsetWidth
            toastEl.setAttribute('data-show', '')
            if (toastTimer) {
                clearTimeout(toastTimer)
            }
            toastTimer = setTimeout(() => {
                toastEl.removeAttribute('data-show')
            }, ms)
        },
        showHint(v, text) {
            hintText.textContent =
                text ?? (touch ? ARCHERY_HINT_TOUCH : ARCHERY_HINT)
            hint.hidden = !v
        },
        setVisible(v) {
            el.toggleAttribute('data-hidden', !v)
            el.toggleAttribute('inert', !v)
        },
        onMenu: (cb) => on(menuCbs, cb),
        onSkip: (cb) => on(skipCbs, cb),
        onHintDismiss: (cb) => on(hintCbs, cb),
        showStart(data) {
            const practice = h(
                'div',
                { class: 'ar-practice' },
                ...data.practice.map((p) =>
                    button({ label: p.label, onClick: p.onClick })
                )
            )
            showCard(
                h(
                    'div',
                    { class: 'fw-card ar-start' },
                    h(
                        'div',
                        { class: 'ar-head' },
                        h('span', { class: 'fw-eyebrow' }, 'Archery range'),
                        h('h2', { class: 'fw-card-title' }, 'Shoot a round')
                    ),
                    h(
                        'p',
                        { class: 'ar-lead' },
                        '9 arrows: 3 at 20 m, 3 at 40 m and 3 at 60 m. ',
                        bestLine(data.best)
                    ),
                    button({
                        label: 'Shoot a round',
                        kind: 'primary',
                        onClick: data.onRound,
                    }),
                    h('span', { class: 'fw-eyebrow ar-head' }, 'Practice'),
                    practice,
                    button({
                        label: 'Leave the range',
                        kind: 'quiet',
                        onClick: data.onLeave,
                    })
                )
            )
        },
        showPause(sub, buttons) {
            showCard(
                h(
                    'div',
                    { class: 'fw-card rs-pause-card' },
                    h(
                        'div',
                        { class: 'ar-head' },
                        h('span', { class: 'fw-eyebrow' }, sub),
                        h('h2', { class: 'fw-card-title' }, 'Paused')
                    ),
                    h('div', { class: 'ar-buttons' }, ...buttons.map(button))
                )
            )
        },
        showResult(data) {
            const face = h('div', {})
            face.innerHTML = faceSvg(data.arrows)
            const facts = h(
                'div',
                { class: 'ar-facts' },
                h(
                    'span',
                    {},
                    `${data.xs} X, ${data.tens} ${data.tens === 1 ? 'ten' : 'tens'}`
                ),
                data.newBest
                    ? h('span', { class: 'ar-best' }, 'New best round')
                    : h('span', {}, bestLine(data.best))
            )
            const table = h(
                'table',
                { class: 'ar-ends' },
                h(
                    'tbody',
                    {},
                    ...data.ends.map((e) =>
                        h(
                            'tr',
                            {},
                            h('th', { scope: 'row' }, `${e.distance} m`),
                            ...e.labels.map((l) => h('td', {}, l)),
                            h('td', {}, String(e.total))
                        )
                    )
                )
            )
            showCard(
                h(
                    'div',
                    { class: 'fw-card ar-result-card' },
                    h(
                        'div',
                        { class: 'ar-head' },
                        h('span', { class: 'fw-eyebrow' }, 'Archery round'),
                        h('h2', { class: 'fw-card-title' }, 'Result')
                    ),
                    h(
                        'div',
                        { class: 'ar-result' },
                        face.firstElementChild ?? face,
                        h(
                            'div',
                            {},
                            h(
                                'div',
                                { class: 'ar-big' },
                                h(
                                    'span',
                                    { class: 'fw-num' },
                                    String(data.total)
                                ),
                                h(
                                    'span',
                                    { class: 'fw-muted' },
                                    `/ ${data.max}`
                                )
                            ),
                            facts
                        )
                    ),
                    table,
                    h(
                        'div',
                        { class: 'ar-buttons' },
                        button({
                            label: 'Shoot again',
                            kind: 'primary',
                            onClick: data.onAgain,
                        }),
                        h(
                            'div',
                            { class: 'fw-row-2' },
                            button({
                                label: 'Practice',
                                onClick: data.onPractice,
                            }),
                            button({ label: 'Leave', onClick: data.onLeave })
                        )
                    )
                )
            )
        },
        hideCard() {
            if (!open) {
                return
            }
            open = false
            const active = document.activeElement
            if (active instanceof HTMLElement && screens.contains(active)) {
                active.blur()
            }
            screens.setAttribute('data-hidden', '')
            screens.setAttribute('inert', '')
            screens.replaceChildren()
            el.removeAttribute('data-hidden')
        },
        cardOpen: () => open,
        dispose() {
            if (toastTimer) {
                clearTimeout(toastTimer)
            }
            menuCbs.clear()
            skipCbs.clear()
            hintCbs.clear()
            el.remove()
            screens.remove()
        },
    }
    hud.setWind(0, 0)
    hud.setDraw(0, false)
    return hud
}
