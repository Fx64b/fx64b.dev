import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { WalkIntent } from '../../../games/resort/src/game/walk'
import {
    KEY_TURN_SPEED,
    LOOK_TOUCH,
    STICK_RADIUS,
    type WalkInput,
    createWalkInput,
} from '../../../games/resort/src/input/walk'

function key(code: string, type: 'keydown' | 'keyup' = 'keydown') {
    window.dispatchEvent(
        new KeyboardEvent(type, { code, key: code, cancelable: true })
    )
}

function pointer(
    target: EventTarget,
    type: string,
    x: number,
    y: number,
    id = 1,
    pointerType = 'touch'
) {
    const e = new MouseEvent(type, {
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
    })
    Object.defineProperty(e, 'pointerId', { value: id })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    target.dispatchEvent(e)
}

describe('walk input', () => {
    let canvas: HTMLCanvasElement
    let input: WalkInput
    const intent: WalkIntent = {
        forward: 0,
        right: 0,
        run: false,
        yaw: 0,
        pitch: 0,
    }

    beforeEach(() => {
        canvas = document.createElement('canvas')
        Object.defineProperty(canvas, 'clientWidth', { value: 1000 })
        document.body.append(canvas)
        input = createWalkInput({ canvas })
        input.setEnabled(true)
    })

    afterEach(() => {
        input.dispose()
        canvas.remove()
    })

    it('walks, strafes, turns and runs with the keys', () => {
        key('KeyW')
        key('KeyD')
        key('ArrowLeft')
        input.read(intent, 0.5)
        expect(intent.forward).toBe(1)
        expect(intent.right).toBe(1)
        expect(intent.yaw).toBeCloseTo(-KEY_TURN_SPEED * 0.5, 6)
        expect(intent.run).toBe(false)
        key('ShiftLeft')
        input.read(intent, 0.1)
        expect(intent.run).toBe(true)
        key('ShiftLeft', 'keyup')
        key('KeyW', 'keyup')
        key('KeyS')
        input.read(intent, 0.1)
        expect(intent.forward).toBe(-1)
    })

    it('releases every key on blur and when it is turned off', () => {
        key('KeyW')
        window.dispatchEvent(new Event('blur'))
        input.read(intent, 0.1)
        expect(intent.forward).toBe(0)
        key('KeyA')
        input.setEnabled(false)
        input.setEnabled(true)
        input.read(intent, 0.1)
        expect(intent.right).toBe(0)
        // Keys do nothing while it is off.
        input.setEnabled(false)
        key('KeyW')
        input.read(intent, 0.1)
        expect(intent.forward).toBe(0)
    })

    it('has a run toggle for touch', () => {
        expect(input.toggleRun()).toBe(true)
        input.read(intent, 0.1)
        expect(intent.run).toBe(true)
        input.setRunToggle(false)
        expect(input.running()).toBe(false)
    })

    it('walks with a joystick on the left and looks on the right', () => {
        let changes = 0
        input.onChange(() => changes++)
        // The stick: a finger down on the left part of the view.
        pointer(canvas, 'pointerdown', 100, 500, 1)
        expect(input.stick.active).toBe(true)
        pointer(window, 'pointermove', 100, 500 - STICK_RADIUS * 2, 1)
        expect(input.stick.y).toBe(-1)
        // A second finger on the right turns the view.
        pointer(canvas, 'pointerdown', 800, 400, 2)
        pointer(window, 'pointermove', 850, 380, 2)
        input.read(intent, 1 / 60)
        expect(intent.forward).toBeCloseTo(1, 6)
        expect(intent.right).toBeCloseTo(0, 6)
        expect(intent.yaw).toBeCloseTo(50 * LOOK_TOUCH, 6)
        expect(intent.pitch).toBeCloseTo(20 * LOOK_TOUCH, 6)
        // The look change is used once.
        input.read(intent, 1 / 60)
        expect(intent.yaw).toBe(0)

        pointer(window, 'pointerup', 100, 400, 1)
        expect(input.stick.active).toBe(false)
        input.read(intent, 1 / 60)
        expect(intent.forward).toBe(0)
        expect(changes).toBeGreaterThan(1)
    })

    it('has a dead zone in the middle of the stick', () => {
        pointer(canvas, 'pointerdown', 100, 500, 3)
        pointer(window, 'pointermove', 104, 500, 3)
        input.read(intent, 1 / 60)
        expect(intent.right).toBe(0)
        pointer(window, 'pointercancel', 104, 500, 3)
        expect(input.stick.active).toBe(false)
    })

    it('turns with a mouse drag without pointer lock', () => {
        pointer(canvas, 'pointerdown', 500, 300, 7, 'mouse')
        pointer(window, 'pointermove', 520, 300, 7, 'mouse')
        input.read(intent, 1 / 60)
        expect(intent.yaw).toBeGreaterThan(0)
        pointer(window, 'pointerup', 520, 300, 7, 'mouse')
        pointer(window, 'pointermove', 560, 300, 7, 'mouse')
        input.read(intent, 1 / 60)
        expect(intent.yaw).toBe(0)
    })
})
