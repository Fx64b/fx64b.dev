import { describe, expect, it } from 'vitest'

import {
    PRIORITY,
    type Prompt,
    SWITCH_MARGIN,
    createInteractions,
} from '../../../games/resort/src/game/interact'

function prompt(id: string, priority: number, distance: number): Prompt {
    return { id, title: id, action: 'Go', priority, distance, run() {} }
}

const at = { x: 0, y: 0, z: 0, yaw: 0, riding: null }

describe('interactions', () => {
    it('shows no prompt with no providers or no candidates', () => {
        const it2 = createInteractions()
        expect(it2.update(at)).toBeNull()
        it2.register(() => null)
        expect(it2.update(at)).toBeNull()
        expect(it2.current()).toBeNull()
        expect(it2.version).toBe(0)
    })

    it('picks the highest priority, then the nearest', () => {
        const ia = createInteractions()
        const talk = prompt('talk', PRIORITY.talk, 2.5)
        const cart = prompt('cart', PRIORITY.vehicle, 0.5)
        const sign = prompt('sign', PRIORITY.low, 0.1)
        const bike = prompt('bike', PRIORITY.vehicle, 1.5)
        ia.register(() => sign)
        ia.register(() => cart)
        ia.register(() => talk)
        ia.register(() => bike)
        expect(ia.update(at)).toBe(talk)
        talk.priority = PRIORITY.low
        // Two vehicles: the nearest one.
        expect(ia.update(at)).toBe(cart)
        expect(PRIORITY.tee).toBeGreaterThan(PRIORITY.talk)
        expect(PRIORITY.talk).toBeGreaterThan(PRIORITY.vehicle)
        expect(PRIORITY.vehicle).toBeGreaterThan(PRIORITY.teeEdge)
    })

    it('keeps the prompt on show against a near rival (hysteresis)', () => {
        const ia = createInteractions()
        const a = prompt('a', 20, 1)
        const b = prompt('b', 20, 2)
        ia.register(() => a)
        ia.register(() => b)
        expect(ia.update(at)).toBe(a)
        // b is a little nearer now: a stays.
        b.distance = 1 - SWITCH_MARGIN * 0.5
        expect(ia.update(at)).toBe(a)
        // b is nearer by more than the margin: b wins.
        b.distance = 1 - SWITCH_MARGIN * 1.5
        expect(ia.update(at)).toBe(b)
        // And now b keeps its place the same way, in both orders.
        a.distance = b.distance - SWITCH_MARGIN * 0.5
        expect(ia.update(at)).toBe(b)
        a.distance = b.distance - SWITCH_MARGIN * 1.5
        expect(ia.update(at)).toBe(a)
        // A higher priority always wins at once.
        b.priority = 30
        b.distance = 50
        expect(ia.update(at)).toBe(b)
    })

    it('tells a provider which prompt is on show, for a wider leave range', () => {
        const ia = createInteractions()
        const p = prompt('door', 20, 0)
        let d = 3
        ia.register((ctx) => {
            if (d > (ctx.isCurrent('door') ? 3.2 : 2.6)) {
                return null
            }
            p.distance = d
            return p
        })
        expect(ia.update(at)).toBeNull()
        d = 2.5
        expect(ia.update(at)).toBe(p)
        d = 3
        expect(ia.update(at)).toBe(p)
        d = 3.3
        expect(ia.update(at)).toBeNull()
        d = 3
        expect(ia.update(at)).toBeNull()
    })

    it('counts the changes, for the HUD', () => {
        const ia = createInteractions()
        const a = prompt('a', 20, 1)
        let on = true
        ia.register(() => (on ? a : null))
        ia.update(at)
        const v = ia.version
        ia.update(at)
        ia.update(at)
        expect(ia.version).toBe(v)
        on = false
        ia.update(at)
        expect(ia.version).toBe(v + 1)
        on = true
        ia.update(at)
        expect(ia.version).toBe(v + 2)
        // A new id of the same object is a new offer.
        a.id = 'a2'
        ia.update(at)
        expect(ia.version).toBe(v + 3)
        ia.refresh()
        expect(ia.version).toBe(v + 4)
        ia.reset()
        expect(ia.current()).toBeNull()
        expect(ia.version).toBe(v + 5)
    })

    it('gives a rider only the prompts that are made for riders', () => {
        const ia = createInteractions()
        const talk = prompt('talk', 22, 1)
        const tee = { ...prompt('tee', 30, 1), riding: true }
        let seen: string | null = 'x'
        ia.register((ctx) => {
            seen = ctx.riding
            return talk
        })
        const off = ia.register(() => tee)
        expect(ia.update({ ...at, riding: 'cart' })).toBe(tee)
        expect(seen).toBe('cart')
        off()
        expect(ia.update({ ...at, riding: 'cart' })).toBeNull()
        expect(ia.update(at)).toBe(talk)
        expect(seen).toBeNull()
    })
})
