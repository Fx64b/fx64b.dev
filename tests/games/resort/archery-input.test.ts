import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
    AIM_KEY_SPEED,
    AIM_TOUCH,
    type ArcheryInput,
    CANCEL_DRAG_PX,
    DRAW_TIME_S,
    createArcheryInput,
    drawForHold,
} from '../../../games/resort/src/input/archery'

function key(type: 'keydown' | 'keyup', code: string, repeat = false) {
    const e = new KeyboardEvent(type, {
        code,
        key: code === 'Space' ? ' ' : code,
        bubbles: true,
        cancelable: true,
        repeat,
    })
    window.dispatchEvent(e)
    return e
}

function pointer(
    target: EventTarget,
    type: string,
    init: {
        pointerId?: number
        clientX?: number
        clientY?: number
        button?: number
        pointerType?: string
    } = {}
) {
    const e = new PointerEvent(type, {
        pointerId: 1,
        button: 0,
        bubbles: true,
        cancelable: true,
        pointerType: 'touch',
        ...init,
    })
    target.dispatchEvent(e)
    return e
}

describe('drawForHold', () => {
    it('reaches full draw at DRAW_TIME_S, quickly at first', () => {
        expect(DRAW_TIME_S).toBeCloseTo(1.2, 5)
        expect(drawForHold(0)).toBe(0)
        expect(drawForHold(-1)).toBe(0)
        expect(drawForHold(DRAW_TIME_S / 2)).toBeGreaterThan(0.5)
        expect(drawForHold(DRAW_TIME_S - 0.01)).toBeLessThan(1)
        expect(drawForHold(DRAW_TIME_S)).toBe(1)
        expect(drawForHold(10)).toBe(1)
    })
})

describe('archery input', () => {
    let canvas: HTMLCanvasElement
    let pad: HTMLElement
    let input: ArcheryInput
    let t = 0
    const events: string[] = []
    let released: [number, number] | null = null

    beforeEach(() => {
        canvas = document.createElement('canvas')
        pad = document.createElement('div')
        document.body.append(canvas, pad)
        t = 1000
        events.length = 0
        released = null
        input = createArcheryInput({ canvas, pad, now: () => t })
        input.on('drawStart', () => events.push('start'))
        input.on('release', (d, full) => {
            events.push('release')
            released = [d, full]
        })
        input.on('cancel', () => events.push('cancel'))
        input.on('skip', () => events.push('skip'))
        input.on('menu', () => events.push('menu'))
        input.on('cancelArmed', (v) => events.push(`armed:${v}`))
        input.setEnabled(true)
    })

    afterEach(() => {
        input.dispose()
        canvas.remove()
        pad.remove()
    })

    it('draws with Space and shoots on release', () => {
        key('keydown', 'Space')
        expect(input.drawing()).toBe(true)
        t += 600
        expect(input.draw()).toBeCloseTo(drawForHold(0.6), 6)
        t += 2400
        expect(input.draw()).toBe(1)
        expect(input.fullHold()).toBeCloseTo(3 - DRAW_TIME_S, 6)
        key('keyup', 'Space')
        expect(events).toEqual(['start', 'release'])
        expect(released![0]).toBe(1)
        expect(released![1]).toBeCloseTo(1.8, 6)
        expect(input.drawing()).toBe(false)
    })

    it('an early release gives a part draw', () => {
        key('keydown', 'Space')
        t += 300
        key('keyup', 'Space')
        expect(released![0]).toBeCloseTo(drawForHold(0.3), 6)
        expect(released![0]).toBeLessThan(1)
    })

    it('Escape lets the draw down and does not reach other listeners', () => {
        const other = vi.fn()
        window.addEventListener('keydown', other)
        key('keydown', 'Space')
        t += 900
        key('keydown', 'Escape')
        key('keyup', 'Space')
        expect(events).toEqual(['start', 'cancel'])
        expect(other).not.toHaveBeenCalledWith(
            expect.objectContaining({ code: 'Escape' })
        )
        window.removeEventListener('keydown', other)
    })

    it('Escape with no draw opens the menu (when asked to)', () => {
        key('keydown', 'Escape')
        expect(events).toEqual(['menu'])
        const quiet = createArcheryInput({
            canvas,
            pad,
            now: () => t,
            escapeMenu: false,
        })
        const menu = vi.fn()
        quiet.on('menu', menu)
        quiet.setEnabled(true)
        key('keydown', 'Escape')
        expect(menu).not.toHaveBeenCalled()
        quiet.dispose()
    })

    it('the pad draws; a drag far away and a release there cancels', () => {
        pointer(pad, 'pointerdown', { clientX: 300, clientY: 500 })
        expect(input.drawing()).toBe(true)
        t += 1500
        pointer(window, 'pointermove', {
            clientX: 300 + CANCEL_DRAG_PX + 5,
            clientY: 500,
        })
        expect(input.isCancelArmed()).toBe(true)
        // Back onto the pad: a release would shoot again.
        pointer(window, 'pointermove', { clientX: 310, clientY: 500 })
        expect(input.isCancelArmed()).toBe(false)
        pointer(window, 'pointermove', { clientX: 300, clientY: 300 })
        pointer(window, 'pointerup', { clientX: 300, clientY: 300 })
        expect(events).toEqual([
            'start',
            'armed:true',
            'armed:false',
            'armed:true',
            'armed:false',
            'cancel',
        ])
        // A normal pad release shoots.
        pointer(pad, 'pointerdown', {
            pointerId: 2,
            clientX: 300,
            clientY: 500,
        })
        t += 1300
        pointer(window, 'pointerup', {
            pointerId: 2,
            clientX: 302,
            clientY: 500,
        })
        expect(events.at(-1)).toBe('release')
        expect(released![0]).toBe(1)
    })

    it('pointercancel, blur and setEnabled(false) let down, never shoot', () => {
        pointer(pad, 'pointerdown')
        pointer(pad, 'pointercancel')
        key('keydown', 'Space')
        window.dispatchEvent(new Event('blur'))
        key('keydown', 'Space')
        input.setEnabled(false)
        expect(events).toEqual([
            'start',
            'cancel',
            'start',
            'cancel',
            'start',
            'cancel',
        ])
        // Disabled: no draw.
        key('keyup', 'Space')
        key('keydown', 'Space')
        expect(input.drawing()).toBe(false)
    })

    it('a finger drag aims slowly, keys aim slowly', () => {
        const aim = { yaw: 0, pitch: 0 }
        pointer(canvas, 'pointerdown', { clientX: 100, clientY: 100 })
        pointer(window, 'pointermove', { clientX: 150, clientY: 80 })
        pointer(window, 'pointerup', { clientX: 150, clientY: 80 })
        input.readAim(aim)
        expect(aim.yaw).toBeCloseTo(50 * AIM_TOUCH, 9)
        expect(aim.pitch).toBeCloseTo(20 * AIM_TOUCH, 9)
        input.readAim(aim)
        expect(aim.yaw).toBe(0)
        key('keydown', 'ArrowRight')
        input.update(0.5)
        key('keyup', 'ArrowRight')
        input.readAim(aim)
        expect(aim.yaw).toBeCloseTo(AIM_KEY_SPEED * 0.1, 9)
    })

    it('skips with Enter, Space and a tap while skippable', () => {
        input.setEnabled(false)
        input.setSkippable(true)
        key('keydown', 'Enter')
        key('keydown', 'Space')
        pointer(canvas, 'pointerdown')
        expect(events).toEqual(['skip', 'skip', 'skip'])
        expect(input.drawing()).toBe(false)
    })
})
