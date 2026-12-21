import { describe, expect, it, vi } from 'vitest'

import {
    COURSE_HOLES,
    CURRENT_VERSION,
    LEGACY_LINK_VERSION,
    planCourse,
} from '../../../games/fairway/src/course'
import type {
    RoundController,
    RoundLabel,
} from '../../../games/fairway/src/game/controller'
import {
    createMenus,
    linkVersion,
    seedQuery,
} from '../../../games/fairway/src/game/menus'
import type { Round } from '../../../games/fairway/src/game/round'
import { createStorage } from '../../../games/fairway/src/game/storage'
import type { HoleData } from '../../../games/fairway/src/shared/hole'
import type { Hud, Screens } from '../../../games/fairway/src/ui'

describe('seed and course links', () => {
    it('reads the generator version of a link', () => {
        expect(linkVersion(null, LEGACY_LINK_VERSION)).toBe(1)
        expect(linkVersion('1', LEGACY_LINK_VERSION)).toBe(1)
        expect(linkVersion('2', LEGACY_LINK_VERSION)).toBe(2)
        expect(linkVersion('99', LEGACY_LINK_VERSION)).toBe(CURRENT_VERSION)
        expect(linkVersion('two', LEGACY_LINK_VERSION)).toBe(CURRENT_VERSION)
        expect(linkVersion('1.5', LEGACY_LINK_VERSION)).toBe(CURRENT_VERSION)
        expect(linkVersion(null, CURRENT_VERSION)).toBe(CURRENT_VERSION)
    })

    it('writes the version and the challenge option into a link', () => {
        expect(
            seedQuery('seed', { seed: 'a b', version: 2, challenge: false })
        ).toBe('?seed=a%20b&v=2')
        expect(
            seedQuery('course', { seed: 'maple', version: 2, challenge: true })
        ).toBe('?course=maple&v=2&hard=1')
    })
})

describe('course flow', () => {
    function setup() {
        const map = new Map<string, string>()
        const storage = createStorage({
            getItem: (k: string) => map.get(k) ?? null,
            setItem: (k: string, v: string) => void map.set(k, v),
        })
        let finish: ((r: Round) => void) | null = null
        const cbs: Record<string, (...a: unknown[]) => void> = {}
        const on =
            (name: string) =>
            (cb: (...a: unknown[]) => void): (() => void) => {
                cbs[name] = cb
                return () => {}
            }
        const started: { hole: HoleData; label?: RoundLabel }[] = []
        const behind: HoleData[] = []
        const controller = {
            showMenu: vi.fn((h: HoleData) => behind.push(h)),
            startRound: vi.fn((hole: HoleData, label?: RoundLabel) =>
                started.push({ hole, label })
            ),
            onFinish: (cb: (r: Round) => void) => {
                finish = cb
            },
        }
        const screens = {
            showTitle: vi.fn(),
            showArchive: vi.fn(),
            showResult: vi.fn(),
            showCourseCard: vi.fn(),
            showCourseResult: vi.fn(),
            hide: vi.fn(),
            onPlayDaily: on('daily'),
            onPlayDate: on('date'),
            onPlayRandom: on('random'),
            onPlayCourse: on('course'),
            onPlaySeed: on('seed'),
            onChallengeToggle: on('challenge'),
            onOpenArchive: on('archive'),
            onBack: on('back'),
            onNextHole: on('next'),
            onPlayAgain: on('again'),
        }
        const hud = { onHintDismiss: () => () => {}, showHint: vi.fn() }
        const menus = createMenus({
            screens: screens as unknown as Screens,
            hud: hud as unknown as Hud,
            storage,
            controller: controller as unknown as RoundController,
        })
        /** End the hole in play with a score. */
        function play(strokes: number): void {
            const hole = started[started.length - 1].hole
            finish!({
                hole,
                holed: true,
                stats: { strokes, putts: 2, penalties: 0, bunkers: 0 },
            } as Round)
        }
        return {
            menus,
            screens,
            controller,
            storage,
            cbs,
            started,
            behind,
            play,
        }
    }

    it('plays nine holes with a card between them and a result', () => {
        const t = setup()
        t.storage.setChallengeOn(true)
        t.menus.playCourse('maple')
        const plan = planCourse('maple', {
            version: CURRENT_VERSION,
            challenge: true,
        })
        expect(t.started[0].label).toEqual({
            title: 'Hole 1 of 9',
            note: undefined,
        })
        for (let i = 0; i < COURSE_HOLES; i++) {
            expect(t.started[i].hole.par).toBe(plan.holes[i].par)
            expect(t.started[i].hole.seed).toBe(plan.holes[i].seed)
            t.play(plan.holes[i].par + (i === 0 ? 1 : 0))
            if (i < COURSE_HOLES - 1) {
                const card = t.screens.showCourseCard.mock.lastCall![0]
                expect(card.played).toBe(i)
                expect(card.challenge).toBe(true)
                expect(card.next.par).toBe(plan.holes[i + 1].par)
                // The next hole shows behind the card, and is the one played.
                expect(t.behind[t.behind.length - 1].seed).toBe(
                    plan.holes[i + 1].seed
                )
                t.cbs.next()
                expect(t.started[i + 1].hole).toBe(
                    t.behind[t.behind.length - 1]
                )
                expect(t.started[i + 1].label).toEqual({
                    title: `Hole ${i + 2} of 9`,
                    note: '+1',
                })
            }
        }
        expect(t.screens.showCourseCard).toHaveBeenCalledTimes(8)
        const result = t.screens.showCourseResult.mock.lastCall![0]
        expect(result.holes.map((x: { strokes: number }) => x.strokes)).toEqual(
            plan.holes.map((x, i) => x.par + (i === 0 ? 1 : 0))
        )
        expect(result.url).toContain(
            `?course=maple&v=${CURRENT_VERSION}&hard=1`
        )

        // Play again: the same course from hole 1.
        t.cbs.again()
        expect(t.started[COURSE_HOLES].hole.seed).toBe(plan.holes[0].seed)
        expect(t.started[COURSE_HOLES].label?.title).toBe('Hole 1 of 9')
    })

    it('quits a course from the card', () => {
        const t = setup()
        t.menus.playCourse('oak', { challenge: false })
        t.play(5)
        t.cbs.back('course')
        expect(t.screens.showTitle).toHaveBeenCalled()
        expect(t.screens.showTitle.mock.lastCall![0].challenge).toBe(false)
        // A late "next" does nothing after the course ended.
        const count = t.started.length
        t.cbs.next()
        expect(t.started.length).toBe(count)
    })

    it('starts seeds and courses from links', () => {
        const t = setup()
        t.menus.start(new URLSearchParams('seed=alpha'))
        expect(t.started[0].hole.version).toBe(LEGACY_LINK_VERSION)
        t.menus.start(new URLSearchParams('seed=alpha&v=2&hard=1'))
        expect(t.started[1].hole.version).toBe(2)
        t.play(4)
        expect(t.screens.showResult.mock.lastCall![0].url).toContain(
            '?seed=alpha&v=2&hard=1'
        )
        // Courses need version 2 or later.
        t.menus.start(new URLSearchParams('course=alpha&v=1'))
        expect(t.started[2].hole.version).toBe(CURRENT_VERSION)
        expect(t.started[2].label?.title).toBe('Hole 1 of 9')
    })
})
