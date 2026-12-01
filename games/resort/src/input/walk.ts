// Walking input for explore mode.
//
// Desktop: W/S or Up/Down walk, A/D strafe, Left/Right turn, Shift runs.
// A click on the view locks the pointer for mouse look (Escape releases
// it). Without pointer lock, a drag on the view turns and looks.
//
// Touch: a virtual joystick on the left part of the view (it appears where
// the finger lands), a drag on the right part turns and looks, and a run
// toggle in the HUD (toggleRun).
//
// In a golf cart (readDrive): W/S or Up/Down are the throttle and the brake
// (then reverse), A/D or Left/Right steer, Space is the handbrake, and the
// look input turns the view of the driver. On touch the joystick steers and
// drives, and the HUD has a brake button (setBrake).
//
// On a bike and a jetski the controls are the same as in a cart
// (readVehicle). In the seaplane W/S move the throttle lever, the arrow
// keys and the mouse are the stick (up = climb, sideways = roll; the mouse
// stick goes back to the centre when the mouse stops), A/D are the rudder
// on the water and also roll, Space closes the throttle. On touch the
// joystick is the stick; the HUD has a throttle slider.
//
// Blur, a hidden page, a lost pointer lock, pointercancel and setEnabled
// (false) release every key, stick and drag, so no input can get stuck.
import type { DriveIntent, VehicleIntent } from '../game/vehicles/types'
import type { WalkIntent } from '../game/walk'
import { isEditable } from './index'

/** Look speed, rad per CSS pixel. */
export const LOOK_MOUSE_LOCKED = 0.0023
export const LOOK_MOUSE_DRAG = 0.0042
export const LOOK_TOUCH = 0.0058
/** Turn speed with the Left and Right keys, rad/s. */
export const KEY_TURN_SPEED = 1.9
/** The joystick zone is this part of the view width, from the left. */
export const STICK_ZONE = 0.42
/** Joystick radius in CSS px, and the dead zone as a part of it. */
export const STICK_RADIUS = 56
export const STICK_DEAD = 0.12
/** The mouse stick of the seaplane: full deflection after this many CSS
 *  px, the wait before it goes back to the centre and the time constant
 *  of the way back, in s. */
export const FLIGHT_MOUSE_PX = 170
export const FLIGHT_HOLD_S = 0.12
export const FLIGHT_RETURN_TAU = 0.35

export interface StickState {
    active: boolean
    /** Where the finger landed, in CSS px. */
    baseX: number
    baseY: number
    /** Knob offset as a part of the radius, -1..1 (y down). */
    x: number
    y: number
}

export interface WalkInput {
    /** Fill the intent for this frame. It takes the look change since the
     *  last call. Does not allocate. */
    read(intent: WalkIntent, dt: number): void
    /** Fill the intent of a cart driver for this frame. It takes the look
     *  change since the last call. Does not allocate. */
    readDrive(intent: DriveIntent): void
    /** Fill the intent of the rider of a vehicle of this kind. For the
     *  seaplane ('plane') the mouse is the stick; for the other kinds it
     *  is readDrive. Does not allocate. */
    readVehicle(intent: VehicleIntent, kind: string, dt: number): void
    /** The mouse is the stick of the seaplane (true) or the look (false). */
    setFlight(on: boolean): void
    /** The touch brake button: held or not. Every release clears it. */
    setBrake(held: boolean): void
    /** Off while a menu shows or in golf mode. Off releases everything. */
    setEnabled(v: boolean): void
    isEnabled(): boolean
    /** Run with the toggle or Shift. */
    running(): boolean
    /** The touch run toggle. Returns the new state. */
    toggleRun(): boolean
    setRunToggle(v: boolean): void
    runToggle(): boolean
    readonly stick: StickState
    pointerLocked(): boolean
    /** True for a short time after the pointer lock ended (the Escape that
     *  ended it must not also open the pause menu). */
    justUnlocked(): boolean
    /** Release the pointer lock, if any. */
    unlock(): void
    /** Stick, run or lock state changed (for the HUD). */
    onChange(cb: () => void): () => void
    /** Release all keys, the stick and the drags. */
    reset(): void
    dispose(): void
}

export interface WalkInputOptions {
    canvas: HTMLCanvasElement
    keyTarget?: Window | HTMLElement
    now?: () => number
}

const FORWARD = ['KeyW', 'ArrowUp']
const BACK = ['KeyS', 'ArrowDown']
const LEFT = ['KeyA']
const RIGHT = ['KeyD']
const TURN_LEFT = ['ArrowLeft']
const TURN_RIGHT = ['ArrowRight']
const SHIFT = ['ShiftLeft', 'ShiftRight']
const HANDBRAKE = ['Space']
const WALK_KEYS = new Set([
    ...FORWARD,
    ...BACK,
    ...LEFT,
    ...RIGHT,
    ...TURN_LEFT,
    ...TURN_RIGHT,
    ...HANDBRAKE,
])
/** After the lock ends, Escape is ignored for this long, in ms. */
const UNLOCK_GRACE_MS = 400

function codeOf(e: KeyboardEvent): string {
    if (e.code) {
        return e.code
    }
    if (e.key === 'Shift') {
        return 'ShiftLeft'
    }
    if (e.key === ' ') {
        return 'Space'
    }
    if (/^[a-z]$/i.test(e.key)) {
        return `Key${e.key.toUpperCase()}`
    }
    return e.key
}

export function createWalkInput(opts: WalkInputOptions): WalkInput {
    const { canvas } = opts
    const keyTarget: Window | HTMLElement = opts.keyTarget ?? window
    const now = opts.now ?? (() => performance.now())

    let enabled = false
    const held = new Set<string>()
    let runToggle = false
    let touchBrake = false
    let lookYaw = 0
    let lookPitch = 0
    /** The mouse stick of the seaplane, -1..1 (x right, y up). */
    let flight = false
    let flyX = 0
    let flyY = 0
    let flyIdle = 0
    let locked = false
    let unlockedAt = -Infinity
    /** A drag that turns the view: pointer id and last position. */
    let look: { id: number; x: number; y: number; k: number } | null = null
    let stickId = -1
    const stick: StickState = { active: false, baseX: 0, baseY: 0, x: 0, y: 0 }
    const changeCbs = new Set<() => void>()

    function changed(): void {
        for (const cb of [...changeCbs]) {
            cb()
        }
    }

    function lockElement(): Element | null {
        return typeof document !== 'undefined'
            ? (document.pointerLockElement ?? null)
            : null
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

    function releaseStick(): void {
        if (stickId !== -1 || stick.active) {
            stickId = -1
            stick.active = false
            stick.x = 0
            stick.y = 0
            changed()
        }
    }

    function reset(): void {
        held.clear()
        look = null
        touchBrake = false
        releaseStick()
        lookYaw = 0
        lookPitch = 0
        flyX = 0
        flyY = 0
    }

    /** A mouse move: the look, or the stick of the seaplane. */
    function mouseLook(dx: number, dy: number, k: number): void {
        if (flight) {
            const c = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v)
            flyX = c(flyX + dx / FLIGHT_MOUSE_PX)
            flyY = c(flyY - dy / FLIGHT_MOUSE_PX)
            flyIdle = 0
        } else {
            lookYaw += dx * k
            lookPitch -= dy * k
        }
    }

    // --- Keys --------------------------------------------------------------

    function onKeyDown(ev: Event): void {
        const e = ev as KeyboardEvent
        if (!enabled || isEditable(e.target)) {
            return
        }
        const code = codeOf(e)
        if (SHIFT.includes(code)) {
            held.add(code)
            return
        }
        if (e.ctrlKey || e.metaKey || e.altKey) {
            return
        }
        if (WALK_KEYS.has(code)) {
            e.preventDefault()
            held.add(code)
        }
    }

    function onKeyUp(ev: Event): void {
        held.delete(codeOf(ev as KeyboardEvent))
    }

    // --- Pointer -----------------------------------------------------------

    function capture(id: number): void {
        try {
            canvas.setPointerCapture?.(id)
        } catch {
            // The pointer may be gone.
        }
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
            // No lock: the drag still turns the view.
        }
    }

    function onDown(ev: Event): void {
        const e = ev as PointerEvent
        if (!enabled || e.button > 0) {
            return
        }
        e.preventDefault()
        canvas.focus?.({ preventScroll: true })
        if (e.pointerType === 'mouse') {
            if (locked) {
                return
            }
            // Ask for the lock; the drag works until (and if not) it comes.
            requestLock()
            look = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                k: LOOK_MOUSE_DRAG,
            }
            capture(e.pointerId)
            return
        }
        const w = canvas.clientWidth || window.innerWidth || 1
        const rect = canvas.getBoundingClientRect?.()
        const left = rect ? rect.left : 0
        if (stickId === -1 && e.clientX - left < w * STICK_ZONE) {
            stickId = e.pointerId
            stick.active = true
            stick.baseX = e.clientX
            stick.baseY = e.clientY
            stick.x = 0
            stick.y = 0
            capture(e.pointerId)
            changed()
            return
        }
        if (!look) {
            look = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                k: LOOK_TOUCH,
            }
            capture(e.pointerId)
        }
    }

    function onMove(ev: Event): void {
        const e = ev as PointerEvent
        if (!enabled) {
            return
        }
        if (e.pointerId === stickId) {
            let dx = (e.clientX - stick.baseX) / STICK_RADIUS
            let dy = (e.clientY - stick.baseY) / STICK_RADIUS
            const m = Math.hypot(dx, dy)
            if (m > 1) {
                dx /= m
                dy /= m
            }
            stick.x = dx
            stick.y = dy
            changed()
            return
        }
        if (look && look.id === e.pointerId && !locked) {
            const dx = e.clientX - look.x
            const dy = e.clientY - look.y
            look.x = e.clientX
            look.y = e.clientY
            if (look.k === LOOK_MOUSE_DRAG) {
                mouseLook(dx, dy, look.k)
            } else {
                lookYaw += dx * look.k
                lookPitch -= dy * look.k
            }
        }
    }

    function onMouseMove(ev: Event): void {
        const e = ev as MouseEvent
        if (!enabled || !locked) {
            return
        }
        mouseLook(e.movementX || 0, e.movementY || 0, LOOK_MOUSE_LOCKED)
    }

    function onUp(ev: Event): void {
        const e = ev as PointerEvent
        if (e.pointerId === stickId) {
            releaseStick()
        }
        if (look && look.id === e.pointerId) {
            look = null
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
            // Keys held while the lock ends could stay down: release them.
            held.clear()
        }
        look = null
        changed()
    }

    function onBlur(): void {
        reset()
    }

    function onVisibility(): void {
        if (document.visibilityState === 'hidden') {
            reset()
        }
    }

    // iOS: no double-tap zoom or callout while walking.
    function onTouchStart(e: Event): void {
        if (enabled) {
            e.preventDefault()
        }
    }

    const bindings: [
        EventTarget,
        string,
        (e: Event) => void,
        AddEventListenerOptions?,
    ][] = [
        [keyTarget, 'keydown', onKeyDown],
        [keyTarget, 'keyup', onKeyUp],
        [canvas, 'pointerdown', onDown],
        [window, 'pointermove', onMove],
        [window, 'pointerup', onUp],
        [window, 'pointercancel', onUp],
        [canvas, 'lostpointercapture', onUp],
        [document, 'mousemove', onMouseMove],
        [document, 'pointerlockchange', onLockChange],
        [canvas, 'touchstart', onTouchStart, { passive: false }],
        [window, 'blur', onBlur],
        [document, 'visibilitychange', onVisibility],
    ]
    for (const [t, type, fn, o] of bindings) {
        t.addEventListener(type, fn, o)
    }

    function has(codes: readonly string[]): boolean {
        for (let i = 0; i < codes.length; i++) {
            if (held.has(codes[i])) {
                return true
            }
        }
        return false
    }

    const api: WalkInput = {
        stick,
        read(intent, dt) {
            let f = 0
            let r = 0
            let turn = 0
            if (enabled) {
                f = (has(FORWARD) ? 1 : 0) - (has(BACK) ? 1 : 0)
                r = (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0)
                turn = (has(TURN_RIGHT) ? 1 : 0) - (has(TURN_LEFT) ? 1 : 0)
                if (stick.active) {
                    const m = Math.hypot(stick.x, stick.y)
                    if (m > STICK_DEAD) {
                        // Rescale past the dead zone, so a small push walks
                        // slowly and the edge walks at full speed.
                        const k = (m - STICK_DEAD) / (1 - STICK_DEAD) / m
                        f -= stick.y * k
                        r += stick.x * k
                    }
                }
            }
            intent.forward = f
            intent.right = r
            intent.run = runToggle || has(SHIFT)
            intent.yaw = lookYaw + turn * KEY_TURN_SPEED * Math.max(0, dt)
            intent.pitch = lookPitch
            lookYaw = 0
            lookPitch = 0
        },
        readDrive(intent) {
            let t = 0
            let s = 0
            if (enabled) {
                t = (has(FORWARD) ? 1 : 0) - (has(BACK) ? 1 : 0)
                s =
                    (has(RIGHT) || has(TURN_RIGHT) ? 1 : 0) -
                    (has(LEFT) || has(TURN_LEFT) ? 1 : 0)
                if (stick.active) {
                    const m = Math.hypot(stick.x, stick.y)
                    if (m > STICK_DEAD) {
                        const k = (m - STICK_DEAD) / (1 - STICK_DEAD) / m
                        t -= stick.y * k
                        s += stick.x * k
                    }
                }
            }
            intent.throttle = t < -1 ? -1 : t > 1 ? 1 : t
            intent.steer = s < -1 ? -1 : s > 1 ? 1 : s
            intent.brake = enabled && (touchBrake || has(HANDBRAKE))
            intent.yaw = lookYaw
            intent.pitch = lookPitch
            lookYaw = 0
            lookPitch = 0
        },
        readVehicle(intent, kind, dt) {
            if (kind !== 'plane') {
                api.readDrive(intent)
                intent.elevator = 0
                return
            }
            let t = 0
            let s = 0
            let p = 0
            if (enabled) {
                t = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0)
                s =
                    (has(RIGHT) || has(TURN_RIGHT) ? 1 : 0) -
                    (has(LEFT) || has(TURN_LEFT) ? 1 : 0)
                p =
                    (held.has('ArrowUp') ? 1 : 0) -
                    (held.has('ArrowDown') ? 1 : 0)
                if (stick.active) {
                    const m = Math.hypot(stick.x, stick.y)
                    if (m > STICK_DEAD) {
                        const k = (m - STICK_DEAD) / (1 - STICK_DEAD) / m
                        p -= stick.y * k
                        s += stick.x * k
                    }
                }
                s += flyX
                p += flyY
            }
            // The mouse stick goes back to the centre when the mouse stops.
            flyIdle += Math.max(0, dt)
            if (flyIdle > FLIGHT_HOLD_S) {
                const k = Math.exp(-Math.max(0, dt) / FLIGHT_RETURN_TAU)
                flyX *= k
                flyY *= k
            }
            intent.throttle = t
            intent.steer = s < -1 ? -1 : s > 1 ? 1 : s
            intent.elevator = p < -1 ? -1 : p > 1 ? 1 : p
            intent.brake = enabled && (touchBrake || has(HANDBRAKE))
            intent.yaw = lookYaw
            intent.pitch = lookPitch
            lookYaw = 0
            lookPitch = 0
        },
        setFlight(v) {
            if (flight !== v) {
                flight = v
                flyX = 0
                flyY = 0
            }
        },
        setBrake(v) {
            touchBrake = enabled && v
        },
        setEnabled(v) {
            if (enabled === v) {
                return
            }
            enabled = v
            if (!v) {
                reset()
                unlock()
            }
        },
        isEnabled: () => enabled,
        running: () => runToggle || has(SHIFT),
        toggleRun() {
            runToggle = !runToggle
            changed()
            return runToggle
        },
        setRunToggle(v) {
            if (runToggle !== v) {
                runToggle = v
                changed()
            }
        },
        runToggle: () => runToggle,
        pointerLocked: () => locked,
        justUnlocked: () => now() - unlockedAt < UNLOCK_GRACE_MS,
        unlock,
        onChange(cb) {
            changeCbs.add(cb)
            return () => {
                changeCbs.delete(cb)
            }
        },
        reset,
        dispose() {
            for (const [t, type, fn, o] of bindings) {
                t.removeEventListener(type, fn, o)
            }
            unlock()
            changeCbs.clear()
        },
    }
    return api
}
