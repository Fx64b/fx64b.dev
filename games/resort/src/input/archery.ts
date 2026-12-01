// Keyboard, mouse and touch input for archery.
//
// - Draw: hold Space, the mouse button (with the pointer lock) or the draw
//   pad. Release to shoot. The draw takes DRAW_TIME_S to reach full.
// - Aim: the mouse with the pointer lock (a click on the view locks it),
//   or a drag on the view (mouse without the lock, or a finger). The arrow
//   keys and W A S D aim slowly; Shift aims more slowly.
// - Cancel (let down): Escape, the right mouse button, a drag of the pad
//   pointer more than CANCEL_DRAG_PX away with the release there, a lost
//   pointer lock, a blur, a hidden page or a pointercancel. It never shoots.
// - Skip: while skippable, Enter, Space or a click or tap on the view.
// - Menu: Escape when no draw is held.
import { CANCEL_DRAG_PX, isEditable } from './index'

export { CANCEL_DRAG_PX }

/** Time from the start of the draw to full draw, in s. */
export const DRAW_TIME_S = 1.2
/** A release below this draw is a let down: no shot. */
export const MIN_RELEASE_DRAW = 0.12
/** Aim, rad per CSS pixel: mouse with the lock, mouse drag, finger drag. */
export const AIM_MOUSE_LOCKED = 0.0005
export const AIM_MOUSE_DRAG = 0.0009
export const AIM_TOUCH = 0.0011
/** Key aim speed in rad/s, and the factor with Shift. */
export const AIM_KEY_SPEED = 0.07
export const AIM_KEY_FINE = 0.3
/** After the lock ends, Escape does not open the menu for this long, ms. */
const UNLOCK_GRACE_MS = 400

/** Draw 0..1 for a hold time in s: quick at first, slower near full. */
export function drawForHold(seconds: number): number {
    if (!(seconds > 0)) {
        return 0
    }
    const t = seconds / DRAW_TIME_S
    if (t >= 1) {
        return 1
    }
    return 1 - (1 - t) * (1 - t)
}

export interface ArcheryInputEvents {
    drawStart: () => void
    /** The archer let go. `draw` 0..1; `fullHoldS` the time at full draw. */
    release: (draw: number, fullHoldS: number) => void
    /** The draw was let down without a shot. */
    cancel: () => void
    /** A pad draw was dragged far from the pad: a release now cancels. */
    cancelArmed: (armed: boolean) => void
    skip: () => void
    /** Escape with no draw held: open the menu. */
    menu: () => void
}

export type ArcheryInputEvent = keyof ArcheryInputEvents

export interface ArcheryInput {
    on<K extends ArcheryInputEvent>(
        event: K,
        cb: ArcheryInputEvents[K]
    ): () => void
    /** Current draw 0..1, else 0. */
    draw(): number
    /** Time held at full draw, in s. */
    fullHold(): number
    drawing(): boolean
    isCancelArmed(): boolean
    /** Take the aim change since the last call, in rad (yaw to the right,
     *  pitch up). */
    readAim(out: { yaw: number; pitch: number }): void
    /** Draw and aim on or off. Off lets down a draw and ends the drags. */
    setEnabled(v: boolean): void
    isEnabled(): boolean
    /** While true, Enter, Space and a click or tap emit 'skip'. */
    setSkippable(v: boolean): void
    /** Let down a draw in progress (emits 'cancel'). */
    cancelDraw(): void
    pointerLocked(): boolean
    /** Release the pointer lock, if any. */
    unlock(): void
    /** Call every frame with the frame time in s (key aim). */
    update(dt: number): void
    dispose(): void
}

export interface ArcheryInputOptions {
    canvas: HTMLCanvasElement
    /** The draw pad (touch and mouse). */
    pad: HTMLElement
    keyTarget?: Window | HTMLElement
    /** Clock in ms. Default: performance.now. */
    now?: () => number
    /** Escape with no draw emits 'menu'. Default true. Set it to false
     *  when the game flow opens its own pause menu on Escape. */
    escapeMenu?: boolean
}

type DrawSource =
    { kind: 'key' } | { kind: 'pointer'; id: number; pad: boolean }

const AIM_KEYS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
    KeyA: [-1, 0],
    KeyD: [1, 0],
    KeyW: [0, 1],
    KeyS: [0, -1],
}

function codeOf(e: KeyboardEvent): string {
    if (e.code) {
        return e.code
    }
    if (e.key === ' ' || e.key === 'Spacebar') {
        return 'Space'
    }
    if (/^[a-z]$/i.test(e.key)) {
        return `Key${e.key.toUpperCase()}`
    }
    return e.key
}

export function createArcheryInput(opts: ArcheryInputOptions): ArcheryInput {
    const { canvas, pad } = opts
    const keyTarget: Window | HTMLElement = opts.keyTarget ?? window
    const now = opts.now ?? (() => performance.now())
    const escapeMenu = opts.escapeMenu ?? true

    const listeners: { [K in ArcheryInputEvent]: Set<ArcheryInputEvents[K]> } =
        {
            drawStart: new Set(),
            release: new Set(),
            cancel: new Set(),
            cancelArmed: new Set(),
            skip: new Set(),
            menu: new Set(),
        }

    function emit<K extends ArcheryInputEvent>(
        event: K,
        ...args: Parameters<ArcheryInputEvents[K]>
    ): void {
        for (const cb of [...listeners[event]]) {
            ;(cb as (...a: Parameters<ArcheryInputEvents[K]>) => void)(...args)
        }
    }

    let enabled = false
    let skippable = false
    let source: DrawSource | null = null
    let drawStartMs = 0
    let padStart = { x: 0, y: 0 }
    let cancelArmed = false
    let locked = false
    let unlockedAt = -Infinity
    let aimYaw = 0
    let aimPitch = 0
    let shift = false
    const held = new Set<string>()
    let look: { id: number; x: number; y: number; k: number } | null = null

    function holdSeconds(): number {
        return source ? Math.max(0, (now() - drawStartMs) / 1000) : 0
    }

    function draw(): number {
        return drawForHold(holdSeconds())
    }

    function fullHold(): number {
        return Math.max(0, holdSeconds() - DRAW_TIME_S)
    }

    function setCancelArmed(v: boolean): void {
        if (v === cancelArmed) {
            return
        }
        cancelArmed = v
        pad.toggleAttribute('data-cancel-armed', v)
        emit('cancelArmed', v)
    }

    function startDraw(src: DrawSource): void {
        if (source || !enabled) {
            return
        }
        source = src
        drawStartMs = now()
        pad.setAttribute('data-charging', '')
        emit('drawStart')
    }

    function endDraw(): void {
        source = null
        setCancelArmed(false)
        pad.removeAttribute('data-charging')
    }

    function releaseDraw(): void {
        if (!source) {
            return
        }
        if (cancelArmed) {
            cancelDraw()
            return
        }
        const d = draw()
        const full = fullHold()
        endDraw()
        emit('release', d, full)
    }

    function cancelDraw(): void {
        if (!source) {
            return
        }
        endDraw()
        emit('cancel')
    }

    function lockElement(): Element | null {
        return typeof document !== 'undefined'
            ? (document.pointerLockElement ?? null)
            : null
    }

    function requestLock(): void {
        const req = canvas.requestPointerLock as
            ((this: HTMLCanvasElement) => Promise<void> | void) | undefined
        if (!req) {
            return
        }
        try {
            const p = req.call(canvas)
            if (p && typeof p.catch === 'function') {
                p.catch(() => {})
            }
        } catch {
            // No lock: the drag still aims.
        }
    }

    function unlock(): void {
        if (lockElement() === canvas) {
            try {
                document.exitPointerLock?.()
            } catch {
                // Ignore.
            }
        }
    }

    function capture(el: Element, id: number): void {
        try {
            el.setPointerCapture?.(id)
        } catch {
            // The pointer may be gone.
        }
    }

    function endLook(): void {
        if (!look) {
            return
        }
        try {
            if (canvas.hasPointerCapture?.(look.id)) {
                canvas.releasePointerCapture(look.id)
            }
        } catch {
            // Ignore.
        }
        look = null
    }

    function resetAll(): void {
        cancelDraw()
        endLook()
        held.clear()
        shift = false
        aimYaw = 0
        aimPitch = 0
    }

    // --- Keys --------------------------------------------------------------

    function onKeyDown(ev: Event): void {
        const e = ev as KeyboardEvent
        if (isEditable(e.target)) {
            return
        }
        const code = codeOf(e)
        if (e.key === 'Shift') {
            shift = true
        }
        if (e.ctrlKey || e.metaKey || e.altKey) {
            return
        }
        if (code === 'Escape') {
            // A let down or a skip uses the Escape: no other listener
            // (the pause menu of the game flow) gets it.
            if (source) {
                e.preventDefault()
                e.stopImmediatePropagation()
                cancelDraw()
                return
            }
            if (skippable) {
                e.preventDefault()
                e.stopImmediatePropagation()
                emit('skip')
                return
            }
            if (
                escapeMenu &&
                enabled &&
                now() - unlockedAt >= UNLOCK_GRACE_MS
            ) {
                emit('menu')
            }
            return
        }
        if (skippable) {
            if (
                !e.repeat &&
                (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')
            ) {
                e.preventDefault()
                emit('skip')
            }
            return
        }
        if (!enabled) {
            return
        }
        if (code === 'Space') {
            e.preventDefault()
            const active = document.activeElement
            if (active instanceof HTMLElement && active.tagName === 'BUTTON') {
                active.blur()
            }
            if (!e.repeat) {
                startDraw({ kind: 'key' })
            }
            return
        }
        if (AIM_KEYS[code]) {
            e.preventDefault()
            held.add(code)
        }
    }

    function onKeyUp(ev: Event): void {
        const e = ev as KeyboardEvent
        if (e.key === 'Shift') {
            shift = false
        }
        const code = codeOf(e)
        held.delete(code)
        if (code === 'Space' && source?.kind === 'key') {
            e.preventDefault()
            releaseDraw()
        }
    }

    // --- Pointer -----------------------------------------------------------

    function onCanvasDown(ev: Event): void {
        const e = ev as PointerEvent
        if (skippable && e.button <= 0) {
            e.preventDefault()
            emit('skip')
            return
        }
        if (!enabled) {
            return
        }
        if (e.button === 2) {
            e.preventDefault()
            cancelDraw()
            return
        }
        if (e.button > 0) {
            return
        }
        e.preventDefault()
        canvas.focus?.({ preventScroll: true })
        if (e.pointerType === 'mouse') {
            if (locked) {
                startDraw({ kind: 'pointer', id: e.pointerId, pad: false })
                return
            }
            requestLock()
            if (!look) {
                look = {
                    id: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    k: AIM_MOUSE_DRAG,
                }
                capture(canvas, e.pointerId)
            }
            return
        }
        if (!look) {
            look = { id: e.pointerId, x: e.clientX, y: e.clientY, k: AIM_TOUCH }
            capture(canvas, e.pointerId)
        }
    }

    function onPadDown(ev: Event): void {
        const e = ev as PointerEvent
        if (e.button > 0) {
            return
        }
        e.preventDefault()
        e.stopPropagation()
        if (!enabled || source) {
            return
        }
        capture(pad, e.pointerId)
        padStart = { x: e.clientX, y: e.clientY }
        startDraw({ kind: 'pointer', id: e.pointerId, pad: true })
    }

    function onMove(ev: Event): void {
        const e = ev as PointerEvent
        if (
            source?.kind === 'pointer' &&
            source.pad &&
            source.id === e.pointerId
        ) {
            const d = Math.hypot(e.clientX - padStart.x, e.clientY - padStart.y)
            setCancelArmed(d > CANCEL_DRAG_PX)
            return
        }
        if (!look || look.id !== e.pointerId || !enabled) {
            return
        }
        if (locked && e.pointerType === 'mouse') {
            // The mouse move with the lock aims (onMouseMove).
            look.x = e.clientX
            look.y = e.clientY
            return
        }
        const dx = e.clientX - look.x
        const dy = e.clientY - look.y
        look.x = e.clientX
        look.y = e.clientY
        aimYaw += dx * look.k
        aimPitch -= dy * look.k
    }

    function onMouseMove(ev: Event): void {
        const e = ev as MouseEvent
        if (!enabled || !locked) {
            return
        }
        aimYaw += (e.movementX || 0) * AIM_MOUSE_LOCKED
        aimPitch -= (e.movementY || 0) * AIM_MOUSE_LOCKED
    }

    function onUp(ev: Event): void {
        const e = ev as PointerEvent
        if (source?.kind === 'pointer' && source.id === e.pointerId) {
            releaseDraw()
        }
        if (look && look.id === e.pointerId) {
            endLook()
        }
    }

    function onCancel(ev: Event): void {
        const e = ev as PointerEvent
        if (source?.kind === 'pointer' && source.id === e.pointerId) {
            cancelDraw()
        }
        if (look && look.id === e.pointerId) {
            endLook()
        }
    }

    function onLockChange(): void {
        const now2 = lockElement() === canvas
        if (now2 === locked) {
            return
        }
        locked = now2
        if (!locked) {
            unlockedAt = now()
            // The Escape that ended the lock also lets the draw down.
            if (source && !(source.kind === 'pointer' && source.pad)) {
                cancelDraw()
            }
            held.clear()
        }
    }

    function onBlur(): void {
        resetAll()
    }

    function onVisibility(): void {
        if (document.visibilityState === 'hidden') {
            resetAll()
        }
    }

    function prevent(e: Event): void {
        e.preventDefault()
    }

    function onTouchStart(e: Event): void {
        if (enabled || skippable) {
            e.preventDefault()
        }
    }

    const bindings: [
        EventTarget,
        string,
        (e: Event) => void,
        AddEventListenerOptions?,
    ][] = [
        // Capture: the archery keys come before the keys of the flow.
        [keyTarget, 'keydown', onKeyDown, { capture: true }],
        [keyTarget, 'keyup', onKeyUp],
        [canvas, 'pointerdown', onCanvasDown],
        [pad, 'pointerdown', onPadDown],
        [window, 'pointermove', onMove],
        [window, 'pointerup', onUp],
        [window, 'pointercancel', onCancel],
        [pad, 'pointercancel', onCancel],
        [canvas, 'pointercancel', onCancel],
        [canvas, 'lostpointercapture', onUp],
        [document, 'mousemove', onMouseMove],
        [document, 'pointerlockchange', onLockChange],
        [pad, 'contextmenu', prevent],
        [canvas, 'contextmenu', prevent],
        [pad, 'touchstart', prevent, { passive: false }],
        [pad, 'touchend', prevent, { passive: false }],
        [canvas, 'touchstart', onTouchStart, { passive: false }],
        [window, 'blur', onBlur],
        [document, 'visibilitychange', onVisibility],
    ]
    for (const [t, type, fn, o] of bindings) {
        t.addEventListener(type, fn, o)
    }

    return {
        on(event, cb) {
            const set = listeners[event] as Set<typeof cb>
            set.add(cb)
            return () => {
                set.delete(cb)
            }
        },
        draw,
        fullHold,
        drawing: () => source !== null,
        isCancelArmed: () => cancelArmed,
        readAim(out) {
            out.yaw = aimYaw
            out.pitch = aimPitch
            aimYaw = 0
            aimPitch = 0
        },
        setEnabled(v) {
            if (enabled === v) {
                return
            }
            enabled = v
            if (!v) {
                resetAll()
            }
        },
        isEnabled: () => enabled,
        setSkippable(v) {
            skippable = v
        },
        cancelDraw,
        pointerLocked: () => locked,
        unlock,
        update(dt) {
            if (!enabled || held.size === 0) {
                return
            }
            const d = Math.min(Math.max(dt, 0), 0.1)
            let x = 0
            let y = 0
            for (const c of held) {
                const k = AIM_KEYS[c]
                if (k) {
                    x += k[0]
                    y += k[1]
                }
            }
            const speed = AIM_KEY_SPEED * (shift ? AIM_KEY_FINE : 1) * d
            aimYaw += Math.sign(x) * speed
            aimPitch += Math.sign(y) * speed
        },
        dispose() {
            for (const [t, type, fn, o] of bindings) {
                t.removeEventListener(type, fn, o)
            }
            source = null
            pad.removeAttribute('data-charging')
            for (const set of Object.values(listeners)) {
                set.clear()
            }
        },
    }
}
