import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RECIPE_BY_ID } from '../../../games/last-call/src/sim/catalog'
import { getActiveGlass } from '../../../games/last-call/src/sim/engine'
import type {
    IngredientId,
    RunState,
} from '../../../games/last-call/src/sim/types'
import { LastCallApp } from '../../../games/last-call/src/ui/app'

function createMockCanvasContext(): CanvasRenderingContext2D {
    const grad = { addColorStop: vi.fn() }
    return new Proxy(
        {
            save: vi.fn(),
            restore: vi.fn(),
            scale: vi.fn(),
            translate: vi.fn(),
            rotate: vi.fn(),
            beginPath: vi.fn(),
            closePath: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            quadraticCurveTo: vi.fn(),
            bezierCurveTo: vi.fn(),
            arc: vi.fn(),
            ellipse: vi.fn(),
            roundRect: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            clip: vi.fn(),
            fillRect: vi.fn(),
            fillText: vi.fn(),
            createLinearGradient: vi.fn(() => grad),
            createRadialGradient: vi.fn(() => grad),
            drawImage: vi.fn(),
            setTransform: vi.fn(),
            setLineDash: vi.fn(),
            measureText: vi.fn(() => ({ width: 10 })),
        },
        {
            get(target, prop) {
                if (prop in target) {
                    return target[prop as keyof typeof target]
                }
                return ''
            },
            set() {
                return true
            },
        }
    ) as unknown as CanvasRenderingContext2D
}

function getAppState(app: LastCallApp): RunState {
    return (app as unknown as { state: RunState }).state
}

function stepApp(app: LastCallApp, totalSeconds: number, stepDt = 0.05): void {
    const tick = (app as unknown as { tick: (dt: number) => void }).tick.bind(
        app
    )
    const steps = Math.ceil(totalSeconds / stepDt)
    for (let i = 0; i < steps; i++) {
        tick(Math.min(stepDt, totalSeconds - i * stepDt))
    }
}

describe('Last Call full UI end-to-end scenarios', () => {
    let root: HTMLDivElement
    let origGetContext: typeof HTMLCanvasElement.prototype.getContext
    let origResizeObserver: typeof globalThis.ResizeObserver
    let origRaf: typeof globalThis.requestAnimationFrame
    let origCaf: typeof globalThis.cancelAnimationFrame

    beforeEach(() => {
        localStorage.clear()
        root = document.createElement('div')
        root.id = 'app'
        document.body.appendChild(root)

        origGetContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = vi.fn(() =>
            createMockCanvasContext()
        ) as unknown as typeof HTMLCanvasElement.prototype.getContext

        origResizeObserver = globalThis.ResizeObserver
        globalThis.ResizeObserver = class {
            observe() {}
            unobserve() {}
            disconnect() {}
        } as unknown as typeof ResizeObserver

        origRaf = globalThis.requestAnimationFrame
        origCaf = globalThis.cancelAnimationFrame
        globalThis.requestAnimationFrame = vi.fn(() => 1)
        globalThis.cancelAnimationFrame = vi.fn()
    })

    afterEach(() => {
        root.remove()
        HTMLCanvasElement.prototype.getContext = origGetContext
        globalThis.ResizeObserver = origResizeObserver
        globalThis.requestAnimationFrame = origRaf
        globalThis.cancelAnimationFrame = origCaf
        vi.restoreAllMocks()
    })

    it('plays through Title -> Pour/Mix/Ice/Garnish/Serve -> Banter -> Shop -> Night 2 -> Walkout Receipt', () => {
        const app = new LastCallApp(root)

        // 1. Title screen renders both modes
        expect(root.querySelector('.neon-title')?.textContent).toBe('LAST CALL')
        expect(root.querySelector('#btn-start-standard')).toBeTruthy()
        expect(root.querySelector('#btn-start-daily')).toBeTruthy()

        // 2. Start Standard Run
        ;(
            root.querySelector('#btn-start-standard') as HTMLButtonElement
        ).click()
        const state = getAppState(app)
        expect(state.phase).toBe('playing')
        expect(state.night).toBe(1)
        expect(root.querySelectorAll('.bottle-pad').length).toBe(4)

        // 3. Recipe book modal opens and closes cleanly
        ;(root.querySelector('#btn-book') as HTMLButtonElement).click()
        expect(
            root.querySelector('#book-modal')?.classList.contains('hidden')
        ).toBe(false)
        expect(
            root.querySelectorAll('.book-row').length
        ).toBeGreaterThanOrEqual(4)
        ;(root.querySelector('#btn-close-book') as HTMLButtonElement).click()
        expect(
            root.querySelector('#book-modal')?.classList.contains('hidden')
        ).toBe(true)

        // 4. Test overflow spill + dump recovery via pointer hold on bottle pad
        const whsPad = root.querySelector(
            '[data-bottle="whiskey"]'
        ) as HTMLButtonElement
        whsPad.dispatchEvent(
            new PointerEvent('pointerdown', { pointerId: 1, bubbles: true })
        )
        stepApp(app, 2.7)
        whsPad.dispatchEvent(
            new PointerEvent('pointerup', { pointerId: 1, bubbles: true })
        )
        expect(getActiveGlass(state).spilled).toBe(true)
        expect(
            root.querySelector('#btn-dump')?.classList.contains('urgent')
        ).toBe(true)

        ;(root.querySelector('#btn-dump') as HTMLButtonElement).click()
        stepApp(app, 0.4)
        expect(getActiveGlass(state).spilled).toBe(false)
        expect(getActiveGlass(state).totalFill).toBe(0)

        // 5. Wait for a guest banter bubble to pop and answer it
        stepApp(app, 7.5)
        const banterBtns =
            root.querySelectorAll<HTMLButtonElement>('.banter-btn')
        expect(banterBtns.length).toBe(2)
        const talkingGuest = state.guests.find(
            (g) => g !== null && g.banter !== null
        )!
        const bestIdx = talkingGuest.banter!.bestIndex
        banterBtns[bestIdx].click()
        expect(talkingGuest.charmed).toBe(true)
        expect(state.banterWins).toBe(1)

        // 6. Craft an exact drink for that charmed guest using real buttons & serve by clicking guest card
        const rec = RECIPE_BY_ID[talkingGuest.recipeId]
        for (const [ing, targetAmt] of Object.entries(rec.ingredients) as [
            IngredientId,
            number,
        ][]) {
            const pad = root.querySelector(
                `[data-bottle="${ing}"]`
            ) as HTMLButtonElement
            pad.dispatchEvent(
                new PointerEvent('pointerdown', { pointerId: 2, bubbles: true })
            )
            stepApp(app, targetAmt / 0.42, 0.02)
            pad.dispatchEvent(
                new PointerEvent('pointerup', { pointerId: 2, bubbles: true })
            )
        }
        if (rec.ice) {
            ;(root.querySelector('#btn-ice') as HTMLButtonElement).click()
        }
        if (rec.garnish !== 'none') {
            ;(root.querySelector('#btn-garnish') as HTMLButtonElement).click()
        }
        if (rec.mix !== 'none') {
            const mixBtn = root.querySelector('#btn-mix') as HTMLButtonElement
            mixBtn.click()
            mixBtn.click()
            mixBtn.click()
        }

        const seatBtn = root.querySelector(
            `[data-seat="${talkingGuest.seatIndex}"]`
        ) as HTMLButtonElement
        seatBtn.click()
        expect(state.drinksServed).toBe(1)
        expect(state.tipsEarned).toBeGreaterThan(0)
        expect(root.querySelector('#breakdown-strip')?.textContent).toContain(
            'CHARM'
        )

        // 7. Clear Night 1 with generous surplus -> After-Hours Shop
        state.tipsEarned = state.quota + 95
        state.totalCash = state.tipsEarned
        state.timeLeft = 0.04
        stepApp(app, 0.1)

        expect(state.phase).toBe('shop')
        expect(root.querySelector('.shop-title')?.textContent).toBe(
            'After-Hours Supply'
        )
        const offers = root.querySelectorAll<HTMLButtonElement>('[data-offer]')
        expect(offers.length).toBe(3)

        // Buy first offer & reroll shop
        offers[0].click()
        expect(state.shopOffers[0].purchased).toBe(true)
        const rerollBtn = root.querySelector('#btn-reroll') as HTMLButtonElement
        if (!rerollBtn.disabled) {
            rerollBtn.click()
            expect(root.querySelectorAll('[data-offer]').length).toBe(3)
        }

        // Proceed to Night 2 -> 4 seats rendered!
        ;(root.querySelector('#btn-next-night') as HTMLButtonElement).click()
        expect(state.phase).toBe('playing')
        expect(state.night).toBe(2)
        expect(root.querySelectorAll('.guest-seat').length).toBe(4)

        // 8. Trigger 3 walkouts -> Bar-Tab Receipt & localStorage record persistence
        state.walkouts = 2
        const seated = state.guests.find((g) => g !== null)!
        seated.patience = 0.02
        stepApp(app, 0.1)

        expect(state.phase).toBe('gameover')
        expect(root.querySelector('.receipt-paper')).toBeTruthy()
        expect(root.querySelector('.over-reason')?.textContent).toContain(
            'Three guests walked out'
        )

        // Return to Title screen and verify persisted high score displays
        ;(root.querySelector('#btn-back-title') as HTMLButtonElement).click()
        expect(root.querySelector('.records-row')).toBeTruthy()
        expect(root.querySelector('.records-row')?.textContent).toContain(
            'BEST TAB'
        )
    })

    it('handles Daily Shift, keyboard controls, swipe-up serve, and missed-quota Game Over', () => {
        const app = new LastCallApp(root)
        ;(root.querySelector('#btn-start-daily') as HTMLButtonElement).click()
        const state = getAppState(app)
        expect(state.mode).toBe('daily')
        expect(root.querySelector('.hud-night')?.textContent).toContain('DAILY')

        // Keyboard pour + ice + garnish + mix + mute toggles
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))
        stepApp(app, 0.5)
        window.dispatchEvent(new KeyboardEvent('keyup', { key: '1' }))
        expect(getActiveGlass(state).totalFill).toBeGreaterThan(0.15)

        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i' }))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
        expect(getActiveGlass(state).hasIce).toBe(true)
        expect(getActiveGlass(state).hasGarnish).toBe(true)

        // Sound/music toggles via keyboard
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }))
        expect(
            root.querySelector('#btn-sfx')?.getAttribute('aria-pressed')
        ).toBe('false')
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }))
        expect(
            root.querySelector('#btn-music')?.getAttribute('aria-pressed')
        ).toBe('false')

        // Pause menu freezes the shift clock and resumes cleanly
        ;(root.querySelector('#btn-menu') as HTMLButtonElement).click()
        expect(
            root.querySelector('#menu-modal')?.classList.contains('hidden')
        ).toBe(false)
        const frozen = state.timeLeft
        stepApp(app, 1)
        expect(state.timeLeft).toBe(frozen)
        ;(root.querySelector('#btn-resume') as HTMLButtonElement).click()
        stepApp(app, 0.5)
        expect(state.timeLeft).toBeLessThan(frozen)

        // Missed quota Game Over when shift timer expires under quota
        state.tipsEarned = 20
        state.timeLeft = 0.02
        stepApp(app, 0.1)
        expect(state.phase).toBe('gameover')
        expect(state.gameOverReason).toBe('quota')
        expect(root.querySelector('.over-reason')?.textContent).toContain(
            'Missed Night 1 quota'
        )

        // Retry button launches a fresh Daily Shift cleanly
        ;(root.querySelector('#btn-retry') as HTMLButtonElement).click()
        expect(getAppState(app).phase).toBe('playing')
        expect(getAppState(app).mode).toBe('daily')
    })

    it('supports wrong banter, 2nd prep coaster staging, canvas rub/swipe gestures, 6 bottles, and receipt copy', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        })

        const app = new LastCallApp(root)
        ;(
            root.querySelector('#btn-start-standard') as HTMLButtonElement
        ).click()
        const state = getAppState(app)

        // Unlock both extra bottles + 2nd coaster and transition into Night 2 via shop
        state.unlockedBottles = [
            'whiskey',
            'gin',
            'citrus',
            'soda',
            'vermouth',
            'cassis',
        ]
        state.coasterCount = 2
        state.tipsEarned = state.quota + 40
        state.timeLeft = 0.02
        stepApp(app, 0.1)
        expect(state.phase).toBe('shop')

        ;(root.querySelector('#btn-next-night') as HTMLButtonElement).click()
        expect(state.night).toBe(2)
        expect(root.querySelectorAll('.bottle-pad').length).toBe(6)
        expect(root.querySelectorAll('.guest-seat').length).toBe(4)

        // Stage Whiskey on Coaster 0, switch via Tab to Coaster 1, stage Gin, switch back
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))
        stepApp(app, 1.0)
        window.dispatchEvent(new KeyboardEvent('keyup', { key: '1' }))
        const fill0 = getActiveGlass(state).totalFill
        expect(fill0).toBeGreaterThan(0.3)

        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
        expect(state.activeCoaster).toBe(1)
        expect(getActiveGlass(state).totalFill).toBe(0)

        window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))
        stepApp(app, 0.8)
        window.dispatchEvent(new KeyboardEvent('keyup', { key: '2' }))
        expect(getActiveGlass(state).totalFill).toBeGreaterThan(0.25)

        // Switch back to Coaster 0 and confirm its Whiskey remained intact
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
        expect(state.activeCoaster).toBe(0)
        expect(getActiveGlass(state).totalFill).toBeCloseTo(fill0, 2)

        // Test horizontal rub on canvas to mix, then upward swipe on canvas to serve
        const canvas = root.querySelector('#mat-canvas') as HTMLCanvasElement
        const seat = state.guests.findIndex((g) => g !== null)
        state.guests[seat]!.recipeId = 'whiskey_rocks'
        ;(root.querySelector('#btn-ice') as HTMLButtonElement).click()

        canvas.dispatchEvent(
            new PointerEvent('pointerdown', {
                pointerId: 9,
                clientX: 120,
                clientY: 200,
                bubbles: true,
            })
        )
        for (let step = 0; step < 5; step++) {
            canvas.dispatchEvent(
                new PointerEvent('pointermove', {
                    pointerId: 9,
                    clientX: step % 2 === 0 ? 170 : 120,
                    clientY: 200,
                    bubbles: true,
                })
            )
        }
        expect(getActiveGlass(state).mixDone).toBe(true)

        // Upward swipe to serve best matching guest
        canvas.dispatchEvent(
            new PointerEvent('pointermove', {
                pointerId: 9,
                clientX: 140,
                clientY: 110,
                bubbles: true,
            })
        )
        canvas.dispatchEvent(
            new PointerEvent('pointerup', {
                pointerId: 9,
                clientX: 140,
                clientY: 110,
                bubbles: true,
            })
        )
        expect(state.drinksServed).toBe(1)
        // Coaster 1 still holds its staged Gin!
        expect(state.glasses[1].totalFill).toBeGreaterThan(0.25)

        // Test WRONG banter choice
        stepApp(app, 7.5)
        const talking = state.guests.find(
            (g) => g !== null && g.banter !== null
        )!
        const wrongIdx: 0 | 1 = talking.banter!.bestIndex === 0 ? 1 : 0
        const beforePatience = talking.patience
        const btns = root.querySelectorAll<HTMLButtonElement>('.banter-btn')
        btns[wrongIdx].click()
        expect(talking.charmed).toBe(false)
        expect(talking.patience).toBeLessThan(beforePatience)

        // End run and click Copy Shareable Bar-Tab
        state.tipsEarned = 0
        state.timeLeft = 0.02
        stepApp(app, 0.1)
        expect(state.phase).toBe('gameover')

        const copyBtn = root.querySelector(
            '#btn-copy-receipt'
        ) as HTMLButtonElement
        copyBtn.click()
        await Promise.resolve()
        expect(writeText).toHaveBeenCalledTimes(1)
        expect(writeText.mock.calls[0][0]).toContain('LAST CALL')
        expect(copyBtn.textContent).toContain('Copied Bar-Tab')
    })
})
