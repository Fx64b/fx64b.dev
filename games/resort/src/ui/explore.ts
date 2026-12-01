// The explore HUD: the place name and heading, a compass strip, the map
// and menu buttons, the tee prompt, the first-time hint and the touch
// controls (joystick and run toggle). For the golf carts it has the cart
// prompt ("Golf cart - Drive"), and for the driver the speed, the key hints
// and the touch buttons (brake, view, exit). Plain DOM; the game calls the
// setters, the HUD never reads game state.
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

export const WALK_HINT =
    'W A S D to walk, Shift to run. Click the view to look with the mouse, Esc to stop. Walk onto a tee to play a hole.'
export const WALK_HINT_TOUCH =
    'Left thumb to walk, drag on the right to look. Walk onto a tee to play a hole.'

export const DRIVE_HINT = 'W S drive, A D steer, Space brake, C view, E exit'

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
    const driveBtn = h(
        'button',
        { type: 'button', class: 'fw-btn fw-btn-primary rs-cart-drive' },
        h('span', {}, 'Drive'),
        kbd('E')
    )
    const cartPrompt = h(
        'section',
        {
            class: 'fw-panel rs-tee rs-cart-prompt',
            'aria-label': 'Golf cart',
            'aria-live': 'polite',
            hidden: true,
        },
        h('span', { class: 'fw-eyebrow' }, 'Resort'),
        h('h2', { class: 'rs-tee-title' }, 'Golf cart'),
        h('div', { class: 'rs-tee-actions' }, driveBtn)
    )

    // --- Driver HUD ---------------------------------------------------------------
    const speedValue = h('span', { class: 'rs-speed-value fw-num' }, '0')
    const speed = h(
        'div',
        {
            class: 'fw-panel rs-speed',
            role: 'img',
            'aria-label': 'Speed 0 km/h',
            hidden: true,
        },
        svg(ICONS.cart, 'rs-speed-icon'),
        speedValue,
        h('span', { class: 'rs-speed-unit' }, 'km/h')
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
        driveHint,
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
        exitBtn,
        viewBtn,
    ]) {
        b.addEventListener('pointerdown', (e) => e.preventDefault())
    }
    driveBtn.addEventListener('click', () => fire(cbs.drive))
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
    playBtn.addEventListener('click', () => fire(cbs.play))
    roundBtn.addEventListener('click', () => fire(cbs.round))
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
    let driving = false
    let shownSpeed = -1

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
            if (!info) {
                teeKey = ''
                tee.hidden = true
                el.removeAttribute('data-tee')
                return
            }
            const key = `${info.number}:${info.round}:${info.key ?? 'E'}`
            if (key === teeKey) {
                return
            }
            teeKey = key
            teeTitle.textContent = `Hole ${info.number} - ${info.name}`
            teeFacts.textContent = `Par ${info.par} - ${formatYards(info.lengthM)}`
            roundBtn.hidden = !info.round
            playBtn.querySelector('.rs-kbd')!.textContent = info.key ?? 'E'
            tee.hidden = false
            el.setAttribute('data-tee', '')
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
            cartPrompt.hidden = !v
            el.toggleAttribute('data-cart', v)
        },
        setDriving(v) {
            if (driving === v) {
                return
            }
            driving = v
            el.toggleAttribute('data-driving', v)
            speed.hidden = !v
            driveHint.hidden = !v
            driveBtns.hidden = !v
            if (!v && brakeId !== -1) {
                brakeId = -1
                brakeBtn.removeAttribute('data-held')
                fireBrake(false)
            }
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
            el.remove()
        },
    }
}
