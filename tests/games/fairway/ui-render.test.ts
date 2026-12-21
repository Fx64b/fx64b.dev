import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type Hud, createHud } from '../../../games/fairway/src/ui/hud'
import {
    type Screens,
    createScreens,
} from '../../../games/fairway/src/ui/screens'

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

        expect(text(root, '.fw-hole-title')).toBe('Hole #12')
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

    it('shows a seed title and calm wind', () => {
        hud.setHoleInfo({ number: 0, par: 3, title: 'Seed maple' })
        hud.setWind(0.05, 1)
        expect(text(root, '.fw-hole-title')).toBe('Seed maple')
        expect(text(root, '.fw-wind .fw-num')).toBe('Calm')
        expect(
            root.querySelector<HTMLElement>('.fw-wind .fw-unit')?.hidden
        ).toBe(true)
        hud.setClub(7, null)
        expect(text(root, '.fw-shot')).toContain('Putter')
    })

    it('shows a course note and the height to the pin', () => {
        hud.setHoleInfo({ number: 0, par: 4, title: 'Hole 3 of 9', note: '+2' })
        expect(text(root, '.fw-hole-title')).toBe('Hole 3 of 9+2')
        expect(root.querySelector<HTMLElement>('.fw-hole-note')?.hidden).toBe(
            false
        )
        hud.setHoleInfo({ number: 0, par: 4, title: 'Hole 1 of 9' })
        expect(root.querySelector<HTMLElement>('.fw-hole-note')?.hidden).toBe(
            true
        )

        hud.setDistance(137.16, -11)
        expect(text(root, '.fw-shot .fw-label')).toBe('To pin12 yd down')
        hud.setDistance(137.16, 0.5)
        expect(root.querySelector<HTMLElement>('.fw-elev')?.hidden).toBe(true)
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
        const daily = vi.fn()
        const random = vi.fn()
        const archive = vi.fn()
        const seed = vi.fn()
        screens.onPlayDaily(daily)
        screens.onPlayRandom(random)
        screens.onOpenArchive(archive)
        screens.onPlaySeed(seed)

        screens.showTitle({
            date: '2026-11-27',
            number: 1,
            par: 4,
            lengthM: 376.7328,
            result: null,
        })
        expect(screens.current()).toBe('title')
        expect(screens.el.hasAttribute('data-hidden')).toBe(false)
        expect(text(root, '.fw-wordmark')).toBe('Fairway')
        expect(text(root, '.fw-today')).toContain('Hole #1')
        expect(text(root, '.fw-today')).toContain('Par 4')
        expect(text(root, '.fw-today')).toContain('412 yd')

        const buttons = [...root.querySelectorAll('button')]
        buttons.find((b) => b.textContent === 'Play')?.click()
        buttons.find((b) => b.textContent?.includes('Random'))?.click()
        buttons.find((b) => b.textContent?.includes('Archive'))?.click()
        expect(daily).toHaveBeenCalledTimes(1)
        expect(random).toHaveBeenCalledTimes(1)
        expect(archive).toHaveBeenCalledTimes(1)

        const input = root.querySelector('.fw-seed input') as HTMLInputElement
        input.value = '  maple  '
        input.dispatchEvent(new Event('input'))
        ;(root.querySelector('.fw-seed') as HTMLFormElement).dispatchEvent(
            new Event('submit', { cancelable: true })
        )
        expect(seed).toHaveBeenCalledWith('maple')
    })

    it('has 9 holes and a challenge toggle on the title', () => {
        const course = vi.fn()
        const toggle = vi.fn()
        screens.onPlayCourse(course)
        screens.onChallengeToggle(toggle)
        screens.showTitle({
            date: '2026-11-27',
            number: 1,
            par: 4,
            lengthM: 380,
            result: null,
            challenge: false,
        })
        const buttons = [...root.querySelectorAll('button')]
        buttons.find((b) => b.textContent === '9 holes')?.click()
        expect(course).toHaveBeenCalledTimes(1)

        const challenge = root.querySelector('.fw-challenge') as HTMLElement
        const note = root.querySelector('.fw-challenge-note') as HTMLElement
        expect(challenge.getAttribute('aria-pressed')).toBe('false')
        expect(text(challenge, '.fw-toggle-state')).toBe('Off')
        expect(note.hidden).toBe(true)
        challenge.click()
        expect(toggle).toHaveBeenLastCalledWith(true)
        expect(challenge.getAttribute('aria-pressed')).toBe('true')
        expect(text(challenge, '.fw-toggle-state')).toBe('On')
        expect(note.hidden).toBe(false)
        challenge.click()
        expect(toggle).toHaveBeenLastCalledWith(false)

        screens.showTitle({
            date: '2026-11-27',
            number: 1,
            par: 4,
            lengthM: 380,
            challenge: true,
        })
        expect(
            root.querySelector('.fw-challenge')?.getAttribute('aria-pressed')
        ).toBe('true')
    })

    it('shows the card between the holes of a course', () => {
        const next = vi.fn()
        const back = vi.fn()
        screens.onNextHole(next)
        screens.onBack(back)
        screens.showCourseCard({
            seed: 'maple',
            challenge: true,
            holes: [
                { par: 4, strokes: 5 },
                { par: 3, strokes: 2 },
                { par: 5, strokes: null },
                { par: 4, strokes: null },
            ],
            played: 1,
            next: { par: 5, lengthM: 450, feature: 'cape' },
        })
        expect(screens.current()).toBe('course')
        expect(text(root, '.fw-card-title')).toBe('Hole 2 of 4')
        expect(text(root, '.fw-result-sub')).toBe('Course "maple"Challenge')
        expect(text(root, '.fw-course-just')).toBe('2Birdie\u22121')
        const cells = [...root.querySelectorAll('.fw-sc-score')].map(
            (c) => c.textContent
        )
        expect(cells).toEqual(['5', '2', '', ''])
        expect(
            [...root.querySelectorAll('.fw-sc-score')].map((c) =>
                c.getAttribute('data-score')
            )
        ).toEqual(['over', 'under', null, null])
        expect(text(root, '.fw-sc-caption')).toBe('E after 2 holes')
        expect(text(root, '.fw-course-next')).toBe('NextPar 5492 ydLake corner')

        // Escape must not end the course.
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(back).not.toHaveBeenCalled()

        const buttons = [...root.querySelectorAll('button')]
        buttons.find((b) => b.textContent === 'Hole 3')?.click()
        expect(next).toHaveBeenCalledTimes(1)
        buttons.find((b) => b.textContent === 'Quit course')?.click()
        expect(back).toHaveBeenCalledWith('course')
    })

    it('shows the result of a course', () => {
        const again = vi.fn()
        const back = vi.fn()
        screens.onPlayAgain(again)
        screens.onBack(back)
        screens.showCourseResult({
            seed: 'maple',
            challenge: false,
            holes: [
                { par: 4, strokes: 5 },
                { par: 3, strokes: 3 },
                { par: 5, strokes: 6 },
            ],
            url: 'https://x.test/?course=maple&v=2',
        })
        expect(screens.current()).toBe('courseResult')
        expect(text(root, '.fw-card-title')).toBe('3 holes')
        expect(text(root, '.fw-result-strokes')).toBe('14')
        expect(text(root, '.fw-result-score')).toBe('+2')
        expect(text(root, '.fw-result-sub')).toBe('Course "maple"')
        expect(root.querySelector('.fw-share-text')?.textContent).toBe(
            'Fairway 3 holes "maple" - 14 (par 12, +2)\n5 3 6\nhttps://x.test/?course=maple&v=2'
        )
        const buttons = [...root.querySelectorAll('button')]
        buttons.find((b) => b.textContent === 'Play again')?.click()
        expect(again).toHaveBeenCalledTimes(1)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(back).toHaveBeenCalledWith('courseResult')
    })

    it('shows the result of a played day on the title', () => {
        screens.showTitle({
            date: '2026-11-27',
            number: 1,
            par: 4,
            lengthM: 380,
            result: { strokes: 5, par: 4 },
        })
        expect(text(root, '.fw-today-result')).toContain('5 Bogey')
        expect(text(root, '.fw-today')).toContain('Play again (practice)')
    })

    it('renders the archive with played and unplayed days', () => {
        const date = vi.fn()
        const back = vi.fn()
        screens.onPlayDate(date)
        screens.onBack(back)
        screens.showArchive([
            { date: '2026-11-27', number: 1, par: 4, strokes: null },
            { date: '2026-11-29', number: 3, par: 3, strokes: 2 },
            { date: '2026-11-28', number: 2, par: 5, strokes: 6 },
        ])
        const rows = [...root.querySelectorAll<HTMLElement>('.fw-archive-row')]
        expect(rows.map((r) => r.dataset.date)).toEqual([
            '2026-11-29',
            '2026-11-28',
            '2026-11-27',
        ])
        expect(rows.map((r) => r.dataset.played)).toEqual([
            'true',
            'true',
            'false',
        ])
        expect(text(rows[0], '.fw-archive-score')).toBe('2 par 3\u22121')
        expect(text(root, '.fw-archive-sub')).toBe('2 of 3 holes played')
        rows[2].click()
        expect(date).toHaveBeenCalledWith('2026-11-27')

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(back).toHaveBeenCalledWith('archive')
    })

    it('renders the result, copies the share text and navigates', async () => {
        const again = vi.fn()
        const back = vi.fn()
        screens.onPlayAgain(again)
        screens.onBack(back)
        screens.showResult({
            number: 12,
            seed: '2026-12-08',
            par: 4,
            strokes: 3,
            putts: 1,
            penalties: 0,
            bunkers: 1,
            official: false,
        })
        expect(screens.current()).toBe('result')
        expect(text(root, '.fw-result-score')).toBe('Birdie')
        expect(text(root, '.fw-result-sub')).toContain('Practice')
        const share =
            'Fairway #12 - 3 (par 4)\nBirdie - 1 putt, no penalties, 1 bunker'
        expect(root.querySelector('.fw-share-text')?.textContent).toBe(share)

        const write = vi.mocked(navigator.clipboard.writeText)
        write.mockClear()
        ;(root.querySelector('.fw-copy') as HTMLElement).click()
        await Promise.resolve()
        await Promise.resolve()
        expect(write).toHaveBeenCalledWith(share)
        expect(text(root, '.fw-copy')).toBe('Copied')

        const buttons = [...root.querySelectorAll('button')]
        buttons.find((b) => b.textContent === 'Play again (practice)')?.click()
        buttons.find((b) => b.textContent === 'Back to title')?.click()
        expect(again).toHaveBeenCalledTimes(1)
        expect(back).toHaveBeenCalledWith('result')

        screens.hide()
        expect(screens.current()).toBe(null)
        expect(screens.el.hasAttribute('data-hidden')).toBe(true)
    })
})
