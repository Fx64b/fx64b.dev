import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type Hud, createHud } from '../../../games/resort/src/ui/hud'
import {
    type Screens,
    createScreens,
} from '../../../games/resort/src/ui/screens'

function text(root: ParentNode, sel: string): string {
    return (
        root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    )
}

describe('HUD', () => {
    let root: HTMLElement
    let hud: Hud

    beforeEach(() => {
        vi.useFakeTimers()
        root = document.createElement('div')
        document.body.append(root)
        hud = createHud(root)
    })

    afterEach(() => {
        hud.dispose()
        root.remove()
        vi.useRealTimers()
    })

    it('renders and updates', () => {
        hud.setHoleInfo({ number: 12, par: 4 })
        hud.setStrokes(2)
        hud.setLie('firstCut')
        hud.setDistance(137.16)
        hud.setClub(3, 145)
        hud.setWind(3.9, Math.PI / 2)

        expect(text(root, '.fw-hole-title')).toBe('Hole 12')
        expect(text(root, '.fw-hole-meta')).toBe('Par 4Strokes 2')
        expect(text(root, '.fw-lie')).toBe('First cut')
        expect(
            root.querySelector('.fw-lie-dot')?.getAttribute('data-lie')
        ).toBe('firstCut')
        expect(text(root, '.fw-shot')).toBe('150ydTo pin159yd7 Iron')
        expect(text(root, '.fw-wind .fw-big')).toBe('14km/h')
        expect(
            (root.querySelector('.fw-wind-arrow') as SVGElement).style.transform
        ).toBe('rotate(90.00deg)')

        const pressed = root.querySelectorAll('.fw-club[aria-pressed="true"]')
        expect(pressed).toHaveLength(1)
        expect(pressed[0].getAttribute('data-index')).toBe('3')
    })

    it('shows the hole name, the mode and calm wind', () => {
        hud.setHoleInfo({
            number: 4,
            par: 3,
            name: 'Island Green',
            context: 'Practice',
        })
        hud.setWind(0.05, 1)
        expect(text(root, '.fw-hole-title')).toBe('Hole 4')
        expect(text(root, '.fw-hole-name')).toBe('Island Green')
        expect(text(root, '.fw-hole-ctx')).toBe('Practice')
        hud.setHoleInfo({ number: 5, par: 4 })
        expect(root.querySelector<HTMLElement>('.fw-hole-name')?.hidden).toBe(
            true
        )
        expect(text(root, '.fw-wind .fw-num')).toBe('Calm')
        expect(
            root.querySelector<HTMLElement>('.fw-wind .fw-unit')?.hidden
        ).toBe(true)
        hud.setClub(7, null)
        expect(text(root, '.fw-shot')).toContain('Putter')
    })

    it('reports the menu button', () => {
        const menu = vi.fn()
        hud.onMenu(menu)
        ;(root.querySelector('.fw-hole-menu') as HTMLElement).click()
        expect(menu).toHaveBeenCalledTimes(1)
    })

    it('turns the wind arrow the short way', () => {
        const arrow = root.querySelector('.fw-wind-arrow') as SVGElement
        hud.setWind(5, (170 * Math.PI) / 180)
        hud.setWind(5, (-170 * Math.PI) / 180)
        expect(arrow.style.transform).toBe('rotate(190.00deg)')
    })

    it('reports club clicks', () => {
        const cb = vi.fn()
        hud.onClubSelect(cb)
        ;(root.querySelector('.fw-club[data-index="5"]') as HTMLElement).click()
        expect(cb).toHaveBeenCalledWith(5)
    })

    it('fills the power meter and lingers after release', () => {
        const fill = root.querySelector('.fw-meter-fill') as HTMLElement
        const meter = root.querySelector('.fw-meter') as HTMLElement
        hud.setPower(0.5)
        expect(fill.style.transform).toBe('scaleY(0.5)')
        expect(hud.swingPad.hasAttribute('data-active')).toBe(true)
        hud.setPower(1.4)
        expect(fill.style.transform).toBe('scaleY(1)')
        expect(meter.getAttribute('aria-valuenow')).toBe('100')
        hud.setPower(0)
        expect(hud.swingPad.hasAttribute('data-active')).toBe(false)
        expect(fill.style.transform).toBe('scaleY(1)')
        vi.advanceTimersByTime(1000)
        expect(fill.style.transform).toBe('scaleY(0)')
    })

    it('shows toasts, skip and the hint', () => {
        const toast = root.querySelector('.fw-toast') as HTMLElement
        hud.toast('In the water. +1 stroke')
        expect(toast.textContent).toBe('In the water. +1 stroke')
        expect(toast.hasAttribute('data-show')).toBe(true)
        vi.advanceTimersByTime(2300)
        expect(toast.hasAttribute('data-show')).toBe(false)

        const skip = vi.fn()
        hud.onSkip(skip)
        hud.showSkip(true)
        expect(hud.el.dataset.mode).toBe('flight')
        ;(root.querySelector('.fw-skip') as HTMLElement).click()
        expect(skip).toHaveBeenCalledTimes(1)
        hud.showSkip(false)
        expect(hud.el.dataset.mode).toBe('aim')

        const dismissed = vi.fn()
        hud.onHintDismiss(dismissed)
        hud.showHint(true)
        const hint = root.querySelector('.fw-hint') as HTMLElement
        expect(hint.hidden).toBe(false)
        expect(hint.textContent).toContain('release to hit')
        ;(hint.querySelector('button') as HTMLElement).click()
        expect(hint.hidden).toBe(true)
        expect(dismissed).toHaveBeenCalledTimes(1)
    })

    it('shows the lie detail and the last shot in yards', () => {
        hud.setLie('rough', 'sitting up')
        expect(root.textContent).toContain('Rough, sitting up')
        const last = root.querySelector('.fw-last') as HTMLElement
        expect(last.hidden).toBe(true)
        // 137.16 m = 150 yd, 146.304 m = 160 yd.
        hud.setLastShot({ carryM: 137.16, totalM: 146.304 })
        expect(last.hidden).toBe(false)
        expect(last.textContent).toBe('Last shot 150 carry, 160 yd total')
        hud.setLastShot({ carryM: null, totalM: 3.6576 })
        expect(last.textContent).toBe('Last putt 4.0 yd')
        hud.setLastShot(null)
        expect(last.hidden).toBe(true)
    })

    it('contains no emoji', () => {
        hud.toast('In the hole!')
        expect(root.textContent).not.toMatch(/\p{Extended_Pictographic}/u)
    })
})

const HOLE = { number: 4, name: 'Island Green', par: 3, lengthM: 139 }
const NEXT = { number: 5, name: 'Palm Walk', par: 4, lengthM: 340 }

function card(played: number, current?: number) {
    const pars = [4, 3, 5, 4, 3, 4, 4, 5, 4]
    const scores = [3, 2, 6, 4, 5, 4, 4, 5, 4]
    return {
        holes: pars.map((par, i) => ({ number: i + 1, par })),
        strokes: pars.map((_, i) => (i < played ? scores[i] : null)),
        current,
    }
}

function buttonByText(root: ParentNode, label: string): HTMLElement {
    const b = [...root.querySelectorAll<HTMLElement>('button')].find((x) =>
        x.textContent?.replace(/\s+/g, ' ').trim().startsWith(label)
    )
    if (!b) {
        throw new Error(`No button "${label}"`)
    }
    return b
}

describe('Screens', () => {
    let root: HTMLElement
    let screens: Screens

    beforeEach(() => {
        root = document.createElement('div')
        document.body.append(root)
        screens = createScreens(root)
    })

    afterEach(() => {
        screens.dispose()
        root.remove()
    })

    it('starts hidden', () => {
        expect(screens.current()).toBe(null)
        expect(screens.el.hasAttribute('data-hidden')).toBe(true)
    })

    it('renders the title and reports choices', () => {
        const calls: string[] = []
        for (const ev of [
            'explore',
            'playRound',
            'playDaily',
            'openHoles',
        ] as const) {
            screens.on(ev, () => calls.push(ev))
        }
        screens.showTitle({
            date: '2026-12-01',
            daily: HOLE,
            dailyResult: null,
            best: null,
        })
        expect(screens.current()).toBe('title')
        expect(text(root, '.fw-wordmark')).toBe('Resort')
        expect(text(root, '.fw-today')).toContain('Hole 4 - Island Green')
        expect(text(root, '.fw-today')).toContain('Par 3 - 152 yd')
        // The first button has the focus: Enter starts the walk.
        expect(document.activeElement?.textContent).toContain(
            'Explore the island'
        )
        buttonByText(root, 'Explore the island').click()
        buttonByText(root, 'Play 9 holes').click()
        buttonByText(root, 'Play the daily hole').click()
        buttonByText(root, 'Practice a hole').click()
        expect(calls).toEqual([
            'explore',
            'playRound',
            'playDaily',
            'openHoles',
        ])
        // No Fairway seed, random or archive controls are left.
        expect(root.querySelector('input')).toBe(null)
        expect(root.textContent).not.toMatch(/Archive|Random|seed/i)
    })

    it('shows the daily result and the best round on the title', () => {
        screens.showTitle({
            date: '2026-12-01',
            daily: HOLE,
            dailyResult: { strokes: 4, par: 3 },
            best: { strokes: 38, par: 36 },
        })
        expect(text(root, '.fw-today-result')).toContain('4 Bogey')
        expect(text(root, '.fw-today')).toContain('Play again (practice)')
        expect(text(root, '.rs-btn-note')).toBe('Best 38 (+2)')
    })

    it('lists the holes for practice', () => {
        const practice = vi.fn()
        const back = vi.fn()
        screens.on('practice', practice)
        screens.on('back', back)
        screens.showHoles([HOLE, NEXT])
        const rows = root.querySelectorAll<HTMLElement>('.fw-archive-row')
        expect(rows).toHaveLength(2)
        expect(rows[1].getAttribute('aria-label')).toBe(
            'Hole 5, Palm Walk, par 4, 372 yd'
        )
        rows[1].click()
        expect(practice).toHaveBeenCalledWith(1)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(back).toHaveBeenCalledWith('holes')
    })

    it('shows the pause menu for a walk and for a round', () => {
        const calls: string[] = []
        for (const ev of [
            'resume',
            'openMap',
            'toTitle',
            'toIsland',
            'pickUp',
            'sound',
            'music',
        ] as const) {
            screens.on(ev, () => calls.push(ev))
        }
        screens.showPause({ mode: 'explore' })
        expect(screens.current()).toBe('pause')
        buttonByText(root, 'Island map').click()
        buttonByText(root, 'Main menu').click()
        buttonByText(root, 'Sound').click()
        buttonByText(root, 'Music').click()
        expect(() => buttonByText(root, 'Back to the island')).toThrow()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(calls).toEqual([
            'openMap',
            'toTitle',
            'sound',
            'music',
            'resume',
        ])

        screens.setSound(false)
        expect(
            root.querySelector('.rs-switch[data-kind="sound"]')?.textContent
        ).toContain('Off')

        calls.length = 0
        screens.showPause({ mode: 'round', hole: HOLE, card: card(3, 3) })
        expect(text(root, '.fw-card-title')).toBe('Hole 4 - Island Green')
        expect(root.querySelector('.rs-card')).not.toBe(null)
        expect(() => buttonByText(root, 'Pick up')).toThrow()
        buttonByText(root, 'Back to the island').click()
        expect(calls).toEqual(['toIsland'])

        screens.showPause({ mode: 'practice', hole: HOLE })
        buttonByText(root, 'Pick up').click()
        expect(calls).toEqual(['toIsland', 'pickUp'])
    })

    it('asks before an action and cancels with Escape', () => {
        const yes = vi.fn()
        const no = vi.fn()
        screens.showConfirm(
            {
                title: 'Leave?',
                text: 'Sure?',
                confirm: 'Leave',
                cancel: 'Stay',
            },
            yes,
            no
        )
        expect(screens.current()).toBe('confirm')
        // The safe choice has the focus.
        expect(document.activeElement?.textContent).toBe('Stay')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(no).toHaveBeenCalledTimes(1)
        buttonByText(root, 'Leave').click()
        expect(yes).toHaveBeenCalledTimes(1)
    })

    it('draws the scorecard with birdie and bogey marks', () => {
        const next = vi.fn()
        screens.on('nextHole', next)
        screens.showHoleDone({
            hole: { ...HOLE, number: 3, par: 5 },
            strokes: 6,
            holed: true,
            card: card(3, 2),
            next: NEXT,
        })
        expect(screens.current()).toBe('holeDone')
        const marks = [...root.querySelectorAll<HTMLElement>('.rs-mark')].map(
            (m) => `${m.textContent}:${m.dataset.mark}`
        )
        expect(marks).toEqual(['3:birdie', '2:birdie', '6:bogey'])
        const total = [...root.querySelectorAll('.rs-card-total')].map(
            (c) => c.textContent
        )
        expect(total).toEqual(['Tot', '36', '11', '−1'])
        expect(
            root.querySelectorAll('.rs-card thead th[data-current]')
        ).toHaveLength(1)
        expect(text(root, '.fw-result-score')).toBe('Bogey')
        buttonByText(root, 'Next: hole 5').click()
        expect(next).toHaveBeenCalledTimes(1)
    })

    it('shows the round result with a share text', () => {
        const again = vi.fn()
        const island = vi.fn()
        screens.on('playAgain', again)
        screens.on('toIsland', island)
        screens.showRoundResult({ card: card(9), best: true, previousBest: 39 })
        expect(screens.current()).toBe('roundResult')
        expect(text(root, '.fw-result-strokes')).toBe('37')
        expect(text(root, '.rs-round-note')).toBe(
            'New best round. Old best 39.'
        )
        expect(root.querySelector('.fw-share-text')?.textContent).toBe(
            'Resort 9 holes - 37 (par 36, +1)\n3 2 6 4 5 4 4 5 4'
        )
        buttonByText(root, 'Play again').click()
        buttonByText(root, 'Back to the island').click()
        expect(again).toHaveBeenCalledTimes(1)
        expect(island).toHaveBeenCalledTimes(1)
    })

    it('offers play again or the island after practice', () => {
        const again = vi.fn()
        const island = vi.fn()
        screens.on('playAgain', again)
        screens.on('toIsland', island)
        screens.showPracticeDone({
            hole: HOLE,
            strokes: 12,
            holed: false,
            putts: 3,
            penalties: 2,
        })
        expect(text(root, '.fw-result-score')).toBe('Picked up')
        expect(document.activeElement?.textContent).toBe('Play again')
        buttonByText(root, 'Play again').click()
        buttonByText(root, 'Back to the island').click()
        expect(again).toHaveBeenCalledTimes(1)
        expect(island).toHaveBeenCalledTimes(1)
    })

    it('shows the daily result and copies the share text', async () => {
        screens.showDailyResult({
            date: '2026-12-08',
            day: 8,
            hole: HOLE,
            strokes: 2,
            putts: 1,
            penalties: 0,
            bunkers: 1,
            official: false,
            holed: true,
        })
        expect(screens.current()).toBe('dailyResult')
        expect(text(root, '.fw-result-score')).toBe('Birdie')
        expect(text(root, '.fw-result-sub')).toContain('Practice')
        const share =
            'Resort #8, hole 4 - 2 (par 3)\nBirdie - 1 putt, no penalties, 1 bunker'
        expect(root.querySelector('.fw-share-text')?.textContent).toBe(share)
        const write = vi.mocked(navigator.clipboard.writeText)
        write.mockClear()
        ;(root.querySelector('.fw-copy') as HTMLElement).click()
        await Promise.resolve()
        await Promise.resolve()
        expect(write).toHaveBeenCalledWith(share)
        expect(text(root, '.fw-copy')).toBe('Copied')

        screens.hide()
        expect(screens.current()).toBe(null)
        expect(screens.el.hasAttribute('data-hidden')).toBe(true)
    })

    it('contains no emoji on any screen', () => {
        screens.showTitle({
            date: '2026-12-01',
            daily: HOLE,
            dailyResult: { strokes: 2, par: 3 },
            best: { strokes: 36, par: 36 },
        })
        const title = root.textContent
        screens.showRoundResult({
            card: card(9),
            best: false,
            previousBest: 30,
        })
        expect(`${title}${root.textContent}`).not.toMatch(
            /\p{Extended_Pictographic}/u
        )
    })
})
