// The explore HUD: the place name and heading, a compass strip, the map
// and menu buttons, the tee prompt, the first-time hint and the touch
// controls (joystick and run toggle). For the golf carts it has the cart
// prompt ("Golf cart - Drive"), and for the driver the speed, the key hints
// and the touch buttons (brake, view, exit). Plain DOM; the game calls the
// setters, the HUD never reads game state.
//
// One generic prompt (showPrompt) serves every interaction of the game
// (game/interact.ts): a tee box, a vehicle, a person, the archery range.
// It has two looks: 'tee' (the tee card with its two buttons) and 'card'
// (the small card of the cart prompt). The rider HUD (setRide) serves every
// vehicle: the speed, and for the seaplane the altitude and the throttle
// (a slider on touch screens).
import { ICONS, h, svg } from './dom'
import { formatYards } from './format'

export interface TeePrompt {
    number: number
    name: string
    par: number
    /** Playing length in m. */
    lengthM: number
    /** Show "Start 9-hole round" too (on the first tee). */
    round: boolean
    /** The key of "Play hole". Default 'E'; in a cart E is the exit, so the
     *  game gives 'Enter'. */
    key?: string
}

/** What the generic prompt card shows (a Prompt of game/interact.ts). */
export interface PromptView {
    /** The same id = the same card: it is not drawn again. */
    id: string
    /** 'tee': the tee card. Default 'card': the small card. */
    look?: 'card' | 'tee'
    /** Small line above the title. Default: 'Resort' ('Tee box'). */
    eyebrow?: string
    title: string
    subtitle?: string
    /** The label of the main button and its key (default 'E'). */
    action: string
    key?: string
    /** A second button. */
    secondary?: { label: string; key: string }
}

/** The vehicle of the rider HUD. */
export type RideKind = 'cart' | 'bike' | 'jetski' | 'plane'

/** The joystick for the HUD (a copy of the walk input state). */
export interface StickView {
    active: boolean
    baseX: number
    baseY: number
    x: number
    y: number
}

export interface ExploreHud {
    el: HTMLElement
    setVisible(v: boolean): void
    setPlace(name: string): void
    /** View heading atan2(dz, dx), in rad. */
    setHeading(yaw: number): void
    /** The tee prompt, or null to hide it. */
    showTee(info: TeePrompt | null): void
    setStick(s: StickView): void
    setRun(on: boolean): void
    /** Show the touch controls (joystick ring and run toggle). */
    setTouch(on: boolean): void
    /** The pointer is locked (mouse look on). */
    setLocked(on: boolean): void
    showHint(v: boolean, text?: string): void
    /** The cart prompt ("Golf cart - Drive"), for a walker near a cart. */
    showCart(v: boolean): void
    /** The generic prompt card, or null to hide it. It takes the place of
     *  showTee and showCart. */
    showPrompt(view: PromptView | null): void
    /** A button of the prompt card was used. */
    onPrompt(cb: (button: 'primary' | 'secondary') => void): () => void
    /** The rider HUD for a vehicle of this kind, or null on foot: the
     *  speed, the key hints and the touch buttons. */
    setRide(kind: RideKind | null): void
    /** Height above the sea in m, or NaN to hide it. */
    setAltitude(m: number): void
    /** Throttle lever 0..1 (the readout and the touch slider), or NaN to
     *  hide it. */
    setThrottle(v: number): void
    /** The player moved the touch throttle slider: 0..1. */
    onThrottle(cb: (v: number) => void): () => void
    /** A short message under the compass. It goes away by itself. */
    notice(text: string): void
    /** The driver HUD: the speed, the key hints and the touch buttons. The
     *  run toggle and the walk hint hide while it shows. */
    setDriving(on: boolean): void
    /** Speed of the cart, in km/h (shown as a whole number). */
    setSpeed(kmh: number): void
    /** The view button shows the view that is on: chase or seated. */
    setChase(on: boolean): void
    onDrive(cb: () => void): () => void
    onExit(cb: () => void): () => void
    onView(cb: () => void): () => void
    /** The touch brake button goes down (true) or up (false). */
    onBrake(cb: (held: boolean) => void): () => void
    onPlay(cb: () => void): () => void
    onStartRound(cb: () => void): () => void
    onMap(cb: () => void): () => void
    onMenu(cb: () => void): () => void
    onRun(cb: () => void): () => void
    onHintDismiss(cb: () => void): () => void
    dispose(): void
}

/** The prompt card of a tee box. */
export function teePromptView(info: TeePrompt): PromptView {
    return {
        id: `tee:${info.number}`,
        look: 'tee',
        title: `Hole ${info.number} - ${info.name}`,
        subtitle: `Par ${info.par} - ${formatYards(info.lengthM)}`,
        action: 'Play hole',
        key: info.key ?? 'E',
        secondary: info.round
            ? { label: 'Start 9-hole round', key: 'R' }
            : undefined,
    }
}

export const WALK_HINT =
    'W A S D to walk, Shift to run. Click the view to look with the mouse, Esc to stop. Walk onto a tee to play a hole.'
export const WALK_HINT_TOUCH =
    'Left thumb to walk, drag on the right to look. Walk onto a tee to play a hole.'

export const DRIVE_HINT = 'W S drive, A D steer, Space brake, C view, E exit'
export const RIDE_HINTS: Record<RideKind, string> = {
    cart: DRIVE_HINT,
    bike: 'W pedal, S brake, A D steer, C view, E get off',
    jetski: 'W throttle, S reverse, A D steer, C view, E get off',
    plane: 'W S throttle, mouse or arrows: climb and roll, A D rudder, C view, E exit',
}
export const RIDE_HINTS_TOUCH: Record<RideKind, string> = {
    cart: '',
    bike: '',
    jetski: '',
    plane: 'Slider: throttle. Left thumb: up to climb, sideways to turn.',
}
const RIDE_EXIT: Record<RideKind, string> = {
    cart: 'Exit the cart',
    bike: 'Get off the bike',
    jetski: 'Get off the jetski',
    plane: 'Leave the seaplane',
}
const RIDE_ICONS: Record<RideKind, string> = {
    cart: ICONS.cart,
    bike: '<circle cx="6" cy="16" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="18" cy="16" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 16l4-7h6l2 7M10 9l3.5 7M9 7h3M15.5 6.5H18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    jetski: '<path d="M3 14.5h12.5l4.5-3.2-5.2-.6-2.3-3H9.8l1.2 3H6.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 18.5c1.5-1 3-1 4.500 0s3 1 4.500 0 3-1 4.500 0 3 1 4.500 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    plane: '<path d="M2.500 12.500l7-1.500 3-6h2l-1.500 6 5-.8 1.500-2h1.500l-.8 3.800.8 3.800H19.500l-1.500-2-5-.8 1.500 6h-2l-3-6-7-1.500z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
}
/** A notice stays this long, in ms. */
const NOTICE_MS = 3200

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
/** How far the joystick knob moves at full push, in CSS px. */
const KNOB_TRAVEL = 36
/** Compass strip: pixels per degree. */
const STRIP_PX = 2.2

function kbd(text: string): HTMLElement {
    return h('kbd', { class: 'rs-kbd', 'aria-hidden': 'true' }, text)
}

export function createExploreHud(root: HTMLElement): ExploreHud {
    // --- Place (top left) --------------------------------------------------
    const placeName = h('span', { class: 'rs-place-name' }, 'Resort island')
    const headingText = h('span', { class: 'rs-place-heading fw-num' }, 'N')
    const menuBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-icon-btn rs-hud-btn',
            'aria-label': 'Menu',
            title: 'Menu (Esc)',
        },
        svg(ICONS.menu)
    )
    const place = h(
        'section',
        { class: 'fw-panel rs-place', 'aria-label': 'Where you are' },
        h(
            'div',
            { class: 'rs-place-text' },
            placeName,
            h(
                'span',
                { class: 'rs-place-sub' },
                svg(ICONS.walk, 'rs-place-icon'),
                headingText
            )
        ),
        menuBtn
    )

    // --- Compass (top centre) -------------------------------------------------
    const strip = h('div', { class: 'rs-compass-strip' })
    // Three turns of marks, so the strip never runs out.
    for (let turn = -1; turn <= 1; turn++) {
        for (let d = 0; d < 360; d += 15) {
            const x = (turn * 360 + d) * STRIP_PX
            const major = d % 45 === 0
            strip.append(
                h(
                    'span',
                    {
                        class: major ? 'rs-compass-pt' : 'rs-compass-tick',
                        style: `left:${x}px`,
                        'data-cardinal': d % 90 === 0 ? 'true' : null,
                    },
                    major ? POINTS[d / 45] : ''
                )
            )
        }
    }
    const compass = h(
        'div',
        { class: 'fw-panel rs-compass', 'aria-hidden': 'true' },
        strip,
        h('span', { class: 'rs-compass-mark' })
    )

    // --- Map button (top right) -----------------------------------------------
    const mapBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-map-btn',
            'aria-label': 'Island map',
            title: 'Island map (M)',
        },
        svg(ICONS.map),
        h('span', {}, 'Map'),
        kbd('M')
    )

    // --- Tee prompt (bottom centre) -------------------------------------------
    const teeTitle = h('h2', { class: 'rs-tee-title' })
    const teeFacts = h('p', { class: 'rs-tee-facts fw-num' })
    const playBtn = h(
        'button',
        { type: 'button', class: 'fw-btn fw-btn-primary rs-tee-play' },
        h('span', {}, 'Play hole'),
        kbd('E')
    )
    const roundBtn = h(
        'button',
        { type: 'button', class: 'fw-btn fw-btn-secondary rs-tee-round' },
        h('span', {}, 'Start 9-hole round'),
        kbd('R')
    )
    const tee = h(
        'section',
        {
            class: 'fw-panel rs-tee',
            'aria-label': 'Tee',
            'aria-live': 'polite',
            hidden: true,
        },
        h('span', { class: 'fw-eyebrow' }, 'Tee box'),
        teeTitle,
        teeFacts,
        h('div', { class: 'rs-tee-actions' }, playBtn, roundBtn)
    )

    // --- Cart prompt (bottom centre) -----------------------------------------
    // It is also the generic prompt card of every other interaction.
    const driveLabel = h('span', {}, 'Drive')
    const driveKey = kbd('E')
    const driveBtn = h(
        'button',
        { type: 'button', class: 'fw-btn fw-btn-primary rs-cart-drive' },
        driveLabel,
        driveKey
    )
    const cardSecondLabel = h('span', {}, '')
    const cardSecondKey = kbd('')
    const cardSecondBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-btn fw-btn-secondary rs-prompt-second',
            hidden: true,
        },
        cardSecondLabel,
        cardSecondKey
    )
    const cardEyebrow = h('span', { class: 'fw-eyebrow' }, 'Resort')
    const cardTitle = h('h2', { class: 'rs-tee-title' }, 'Golf cart')
    const cardFacts = h('p', { class: 'rs-tee-facts', hidden: true })
    const cartPrompt = h(
        'section',
        {
            class: 'fw-panel rs-tee rs-cart-prompt rs-prompt',
            'aria-label': 'Golf cart',
            'aria-live': 'polite',
            hidden: true,
        },
        cardEyebrow,
        cardTitle,
        cardFacts,
        h('div', { class: 'rs-tee-actions' }, driveBtn, cardSecondBtn)
    )

    // --- Driver HUD ---------------------------------------------------------------
    const speedValue = h('span', { class: 'rs-speed-value fw-num' }, '0')
    const speedIcon = h('span', { class: 'rs-speed-icon-box' })
    speedIcon.append(svg(ICONS.cart, 'rs-speed-icon'))
    const altValue = h('span', { class: 'rs-speed-value fw-num' }, '0')
    const alt = h(
        'span',
        { class: 'rs-speed-extra rs-alt', hidden: true },
        altValue,
        h('span', { class: 'rs-speed-unit' }, 'm')
    )
    const thrValue = h('span', { class: 'rs-speed-value fw-num' }, '0')
    const thr = h(
        'span',
        { class: 'rs-speed-extra rs-thr', hidden: true },
        thrValue,
        h('span', { class: 'rs-speed-unit' }, '% power')
    )
    const speed = h(
        'div',
        {
            class: 'fw-panel rs-speed',
            role: 'img',
            'aria-label': 'Speed 0 km/h',
            hidden: true,
        },
        speedIcon,
        speedValue,
        h('span', { class: 'rs-speed-unit' }, 'km/h')
    )
    // The seaplane: altitude and power, in a second pill under the speed.
    const flightRead = h(
        'div',
        { class: 'fw-panel rs-speed rs-flight', hidden: true },
        alt,
        thr
    )
    const noticeEl = h('div', {
        class: 'fw-panel rs-notice',
        role: 'status',
        'aria-live': 'polite',
        hidden: true,
    })
    // The touch throttle of the seaplane: a slider at the right edge.
    const throttleFill = h('span', { class: 'rs-throttle-fill' })
    const throttleKnob = h('span', { class: 'rs-throttle-knob' })
    const throttle = h(
        'div',
        {
            class: 'fw-panel rs-throttle',
            role: 'slider',
            'aria-label': 'Throttle',
            'aria-orientation': 'vertical',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': 0,
            hidden: true,
        },
        h('span', { class: 'rs-throttle-track' }, throttleFill, throttleKnob),
        h('span', { class: 'rs-throttle-label' }, 'Power')
    )
    const driveHint = h(
        'div',
        { class: 'fw-panel rs-drive-hint', hidden: true },
        DRIVE_HINT
    )
    const brakeBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-run rs-brake',
            'aria-label': 'Brake',
        },
        svg(ICONS.brake),
        h('span', {}, 'Brake')
    )
    const exitBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-drive-btn rs-exit',
            'aria-label': 'Exit the cart',
            title: 'Exit the cart (E)',
        },
        svg(ICONS.exit),
        h('span', {}, 'Exit')
    )
    const viewBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-drive-btn rs-view',
            'aria-pressed': 'false',
            'aria-label': 'Chase view',
            title: 'Change the view (C)',
        },
        svg(ICONS.view),
        h('span', {}, 'View')
    )
    const driveBtns = h(
        'div',
        { class: 'rs-drive-btns', hidden: true },
        viewBtn,
        exitBtn
    )

    // --- Hint ------------------------------------------------------------------
    const hintText = h('span', { class: 'fw-hint-text' }, WALK_HINT)
    const hintClose = h(
        'button',
        { type: 'button', class: 'fw-icon-btn', 'aria-label': 'Dismiss hint' },
        svg(ICONS.close)
    )
    const hint = h(
        'div',
        { class: 'fw-panel fw-hint rs-walk-hint', hidden: true },
        hintText,
        hintClose
    )

    // --- Touch controls ---------------------------------------------------------
    const knob = h('span', { class: 'rs-stick-knob' })
    const stickEl = h('div', { class: 'rs-stick', 'aria-hidden': 'true' }, knob)
    const runBtn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-run',
            'aria-pressed': 'false',
            'aria-label': 'Run',
        },
        svg(ICONS.run),
        h('span', {}, 'Run')
    )

    const el = h(
        'div',
        { class: 'rs-explore', 'data-hidden': true, inert: true },
        place,
        compass,
        mapBtn,
        hint,
        tee,
        cartPrompt,
        speed,
        flightRead,
        noticeEl,
        driveHint,
        throttle,
        stickEl,
        runBtn,
        brakeBtn,
        driveBtns
    )
    root.append(el)

    // --- Behaviour ----------------------------------------------------------------
    type Cb = () => void
    const cbs = {
        play: new Set<Cb>(),
        round: new Set<Cb>(),
        map: new Set<Cb>(),
        menu: new Set<Cb>(),
        run: new Set<Cb>(),
        hint: new Set<Cb>(),
        drive: new Set<Cb>(),
        exit: new Set<Cb>(),
        view: new Set<Cb>(),
    }
    const promptCbs = new Set<(button: 'primary' | 'secondary') => void>()
    const firePrompt = (button: 'primary' | 'secondary') => {
        for (const cb of [...promptCbs]) {
            cb(button)
        }
    }
    const throttleCbs = new Set<(v: number) => void>()
    const brakeCbs = new Set<(held: boolean) => void>()
    const fireBrake = (held: boolean) => {
        for (const cb of [...brakeCbs]) {
            cb(held)
        }
    }
    const fire = (set: Set<Cb>) => {
        for (const cb of [...set]) {
            cb()
        }
    }
    const on = (set: Set<Cb>, cb: Cb) => {
        set.add(cb)
        return () => {
            set.delete(cb)
        }
    }
    // Buttons on the HUD keep the focus on the view (keys keep walking).
    for (const b of [
        menuBtn,
        mapBtn,
        playBtn,
        roundBtn,
        runBtn,
        driveBtn,
        cardSecondBtn,
        exitBtn,
        viewBtn,
    ]) {
        b.addEventListener('pointerdown', (e) => e.preventDefault())
    }
    driveBtn.addEventListener('click', () => {
        fire(cbs.drive)
        firePrompt('primary')
    })
    cardSecondBtn.addEventListener('click', () => firePrompt('secondary'))
    // The throttle slider: the pointer sets the lever while it is down.
    let throttleId = -1
    const throttleAt = (e: PointerEvent) => {
        const track = throttle.firstElementChild as HTMLElement
        const r = track.getBoundingClientRect()
        const span = r.height || 1
        const v = 1 - (e.clientY - r.top) / span
        const c = v < 0 ? 0 : v > 1 ? 1 : v
        for (const cb of [...throttleCbs]) {
            cb(c)
        }
    }
    throttle.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        throttleId = e.pointerId
        try {
            throttle.setPointerCapture?.(e.pointerId)
        } catch {
            // The pointer may be gone.
        }
        throttleAt(e)
    })
    throttle.addEventListener('pointermove', (e) => {
        if (e.pointerId === throttleId) {
            throttleAt(e)
        }
    })
    const throttleUp = (e: Event) => {
        if ((e as PointerEvent).pointerId === throttleId) {
            throttleId = -1
        }
    }
    throttle.addEventListener('pointerup', throttleUp)
    throttle.addEventListener('pointercancel', throttleUp)
    throttle.addEventListener('lostpointercapture', throttleUp)
    throttle.addEventListener('contextmenu', (e) => e.preventDefault())
    exitBtn.addEventListener('click', () => fire(cbs.exit))
    viewBtn.addEventListener('click', () => fire(cbs.view))
    // The brake holds while the pointer is down on it.
    let brakeId = -1
    brakeBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        brakeId = e.pointerId
        try {
            brakeBtn.setPointerCapture?.(e.pointerId)
        } catch {
            // The pointer may be gone.
        }
        brakeBtn.setAttribute('data-held', '')
        fireBrake(true)
    })
    const brakeUp = (e: Event) => {
        if (brakeId !== -1 && (e as PointerEvent).pointerId === brakeId) {
            brakeId = -1
            brakeBtn.removeAttribute('data-held')
            fireBrake(false)
        }
    }
    brakeBtn.addEventListener('pointerup', brakeUp)
    brakeBtn.addEventListener('pointercancel', brakeUp)
    brakeBtn.addEventListener('lostpointercapture', brakeUp)
    brakeBtn.addEventListener('contextmenu', (e) => e.preventDefault())
    playBtn.addEventListener('click', () => {
        fire(cbs.play)
        firePrompt('primary')
    })
    roundBtn.addEventListener('click', () => {
        fire(cbs.round)
        firePrompt('secondary')
    })
    mapBtn.addEventListener('click', () => fire(cbs.map))
    menuBtn.addEventListener('click', () => fire(cbs.menu))
    runBtn.addEventListener('click', () => fire(cbs.run))
    hintClose.addEventListener('click', () => {
        hint.hidden = true
        fire(cbs.hint)
    })

    let shownBearing = NaN
    let teeKey = ''
    let touch = false
    let ride: RideKind | null = null
    let shownSpeed = -1
    let shownAlt = -1
    let shownThr = -1
    let cardKey = ''
    let noticeTimer: ReturnType<typeof setTimeout> | null = null

    function setTee(view: PromptView | null): void {
        if (!view) {
            teeKey = ''
            tee.hidden = true
            el.removeAttribute('data-tee')
            return
        }
        const key = `${view.id}:${view.title}:${view.subtitle ?? ''}:${view.key ?? 'E'}:${view.secondary?.label ?? ''}`
        if (key === teeKey) {
            return
        }
        teeKey = key
        teeTitle.textContent = view.title
        teeFacts.textContent = view.subtitle ?? ''
        teeFacts.hidden = !view.subtitle
        playBtn.firstElementChild!.textContent = view.action
        playBtn.querySelector('.rs-kbd')!.textContent = view.key ?? 'E'
        roundBtn.hidden = !view.secondary
        if (view.secondary) {
            roundBtn.firstElementChild!.textContent = view.secondary.label
            roundBtn.querySelector('.rs-kbd')!.textContent = view.secondary.key
        }
        tee.hidden = false
        el.setAttribute('data-tee', '')
    }

    function setCard(view: PromptView | null): void {
        if (!view) {
            cardKey = ''
            cartPrompt.hidden = true
            el.removeAttribute('data-cart')
            return
        }
        const key = `${view.id}:${view.title}:${view.subtitle ?? ''}:${view.action}:${view.key ?? 'E'}:${view.secondary?.label ?? ''}`
        if (key === cardKey) {
            return
        }
        cardKey = key
        cardEyebrow.textContent = view.eyebrow ?? 'Resort'
        cardTitle.textContent = view.title
        cartPrompt.setAttribute('aria-label', view.title)
        cardFacts.textContent = view.subtitle ?? ''
        cardFacts.hidden = !view.subtitle
        driveLabel.textContent = view.action
        driveKey.textContent = view.key ?? 'E'
        cardSecondBtn.hidden = !view.secondary
        if (view.secondary) {
            cardSecondLabel.textContent = view.secondary.label
            cardSecondKey.textContent = view.secondary.key
        }
        cartPrompt.hidden = false
        el.setAttribute('data-cart', '')
    }

    function setRide(kind: RideKind | null): void {
        if (ride === kind) {
            return
        }
        ride = kind
        const v = kind !== null
        el.toggleAttribute('data-driving', v)
        if (kind) {
            el.setAttribute('data-ride', kind)
            speedIcon.replaceChildren(svg(RIDE_ICONS[kind], 'rs-speed-icon'))
            driveHint.textContent =
                touch && RIDE_HINTS_TOUCH[kind]
                    ? RIDE_HINTS_TOUCH[kind]
                    : RIDE_HINTS[kind]
            exitBtn.setAttribute('aria-label', RIDE_EXIT[kind])
            exitBtn.title = `${RIDE_EXIT[kind]} (E)`
        } else {
            el.removeAttribute('data-ride')
            alt.hidden = true
            thr.hidden = true
            flightRead.hidden = true
            throttle.hidden = true
            shownAlt = -1
            shownThr = -1
            throttleId = -1
        }
        speed.hidden = !v
        driveHint.hidden = !v
        driveBtns.hidden = !v
        if (!v && brakeId !== -1) {
            brakeId = -1
            brakeBtn.removeAttribute('data-held')
            fireBrake(false)
        }
    }

    return {
        el,
        setVisible(v) {
            el.toggleAttribute('data-hidden', !v)
            el.toggleAttribute('inert', !v)
        },
        setPlace(name) {
            if (placeName.textContent !== name) {
                placeName.textContent = name
            }
        },
        setHeading(yaw) {
            const deg =
                (((((yaw + Math.PI / 2) * 180) / Math.PI) % 360) + 360) % 360
            if (Math.abs(deg - shownBearing) < 0.3) {
                return
            }
            shownBearing = deg
            strip.style.transform = `translateX(${(-deg * STRIP_PX).toFixed(1)}px)`
            const point = POINTS[Math.round(deg / 45) % 8]
            const text = `${point} ${Math.round(deg) % 360}°`
            if (headingText.textContent !== text) {
                headingText.textContent = text
            }
        },
        showTee(info) {
            setTee(info ? teePromptView(info) : null)
        },
        showPrompt(view) {
            if (view && view.look === 'tee') {
                setCard(null)
                setTee(view)
            } else {
                setTee(null)
                setCard(view)
            }
        },
        onPrompt(cb) {
            promptCbs.add(cb)
            return () => {
                promptCbs.delete(cb)
            }
        },
        setRide,
        setAltitude(m) {
            const show = Number.isFinite(m)
            if (alt.hidden === show) {
                alt.hidden = !show
                flightRead.hidden = alt.hidden && thr.hidden
            }
            if (!show) {
                return
            }
            const n = Math.round(m)
            if (n !== shownAlt) {
                shownAlt = n
                altValue.textContent = String(n)
            }
        },
        setThrottle(v) {
            const show = Number.isFinite(v)
            if (thr.hidden === show) {
                thr.hidden = !show
                throttle.hidden = !show
                flightRead.hidden = alt.hidden && thr.hidden
            }
            if (!show) {
                return
            }
            const n = Math.round(v * 100)
            if (n !== shownThr) {
                shownThr = n
                thrValue.textContent = String(n)
                throttle.setAttribute('aria-valuenow', String(n))
                throttleFill.style.height = `${n}%`
                throttleKnob.style.bottom = `${n}%`
            }
        },
        onThrottle(cb) {
            throttleCbs.add(cb)
            return () => {
                throttleCbs.delete(cb)
            }
        },
        notice(text) {
            noticeEl.textContent = text
            noticeEl.hidden = false
            if (noticeTimer !== null) {
                clearTimeout(noticeTimer)
            }
            noticeTimer = setTimeout(() => {
                noticeTimer = null
                noticeEl.hidden = true
            }, NOTICE_MS)
        },
        setStick(s) {
            stickEl.toggleAttribute('data-active', s.active)
            if (s.active) {
                stickEl.style.left = `${s.baseX}px`
                stickEl.style.top = `${s.baseY}px`
                knob.style.transform = `translate(${(s.x * KNOB_TRAVEL).toFixed(1)}px, ${(s.y * KNOB_TRAVEL).toFixed(1)}px)`
            } else {
                stickEl.style.left = ''
                stickEl.style.top = ''
                knob.style.transform = ''
            }
        },
        setRun(v) {
            runBtn.setAttribute('aria-pressed', String(v))
        },
        setTouch(v) {
            touch = v
            el.toggleAttribute('data-touch', v)
            hintText.textContent = v ? WALK_HINT_TOUCH : WALK_HINT
        },
        setLocked(v) {
            el.toggleAttribute('data-locked', v)
        },
        showHint(v, text) {
            hintText.textContent = text ?? (touch ? WALK_HINT_TOUCH : WALK_HINT)
            hint.hidden = !v
        },
        showCart(v) {
            setCard(
                v ? { id: 'cart', title: 'Golf cart', action: 'Drive' } : null
            )
        },
        setDriving(v) {
            setRide(v ? 'cart' : null)
        },
        setSpeed(kmh) {
            const n = Math.round(Math.abs(kmh))
            if (n !== shownSpeed) {
                shownSpeed = n
                speedValue.textContent = String(n)
                speed.setAttribute('aria-label', `Speed ${n} km/h`)
            }
        },
        setChase(v) {
            viewBtn.setAttribute('aria-pressed', String(v))
        },
        onDrive: (cb) => on(cbs.drive, cb),
        onExit: (cb) => on(cbs.exit, cb),
        onView: (cb) => on(cbs.view, cb),
        onBrake(cb) {
            brakeCbs.add(cb)
            return () => {
                brakeCbs.delete(cb)
            }
        },
        onPlay: (cb) => on(cbs.play, cb),
        onStartRound: (cb) => on(cbs.round, cb),
        onMap: (cb) => on(cbs.map, cb),
        onMenu: (cb) => on(cbs.menu, cb),
        onRun: (cb) => on(cbs.run, cb),
        onHintDismiss: (cb) => on(cbs.hint, cb),
        dispose() {
            for (const s of Object.values(cbs)) {
                s.clear()
            }
            brakeCbs.clear()
            promptCbs.clear()
            throttleCbs.clear()
            if (noticeTimer !== null) {
                clearTimeout(noticeTimer)
            }
            el.remove()
        },
    }
}
