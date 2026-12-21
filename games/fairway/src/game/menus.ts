// The menu flow (SPEC 9): title, archive and result screens, the game modes
// (a daily hole, a seed or a course of nine holes), official results and
// the start links.
import {
    COURSE_MIN_VERSION,
    CURRENT_VERSION,
    type CoursePlan,
    GENERATORS,
    LEGACY_LINK_VERSION,
    archiveDates,
    generateHole,
    holeLength,
    holeNumberFor,
    parseDateSeed,
    planCourse,
    randomSeed,
} from '../course'
import type { HoleData } from '../shared/hole'
import {
    type ArchiveEntry,
    type Hud,
    SEED_MAX_LENGTH,
    type ScorecardHole,
    type Screens,
    formatToPar,
    todayUtc,
} from '../ui'
import type { RoundController, RoundLabel } from './controller'
import type { Round } from './round'
import type { Storage } from './storage'

/** A seed hole: the version and the challenge option go with the seed. */
interface SeedSpec {
    seed: string
    version: number
    challenge: boolean
}

type Mode =
    | { kind: 'daily'; date: string; official: boolean }
    | ({ kind: 'seed' } & SeedSpec)
    | {
          kind: 'course'
          plan: CoursePlan
          /** Index of the hole in play, or of the hole just played. */
          index: number
          /** Strokes on the holes played so far. */
          scores: number[]
          /** The next hole, made while the card shows. */
          next: HoleData | null
      }

export interface MenuDeps {
    screens: Screens
    hud: Hud
    storage: Storage
    controller: RoundController
}

export interface Menus {
    showTitle(): void
    /** Play the daily hole of a date. The first full play is official. */
    playDaily(date: string): void
    /**
     * Play a seed. Default: the current generator version and the
     * challenge setting of the player.
     */
    playSeed(seed: string, opts?: Partial<Omit<SeedSpec, 'seed'>>): void
    /** Play a course of nine holes. Defaults as for playSeed. */
    playCourse(seed: string, opts?: Partial<Omit<SeedSpec, 'seed'>>): void
    /**
     * The start page: the title, then the round a link asks for.
     * ?date=YYYY-MM-DD plays a daily hole (not a future one),
     * ?seed=<text> plays a seed and ?course=<text> a course. With a seed or
     * a course, v=<n> sets the generator version and hard=1 turns on the
     * challenge holes.
     */
    start(params: URLSearchParams): void
}

/**
 * The generator version of a seed link. A link without v is older than
 * the versions in links, and its holes came from LEGACY_LINK_VERSION. An
 * unknown version (from a newer game, or edited by hand) falls back to the
 * current one.
 */
export function linkVersion(v: string | null, legacy: number): number {
    if (v === null) {
        return legacy
    }
    const n = Number(v)
    return Number.isInteger(n) && GENERATORS[n] ? n : CURRENT_VERSION
}

/** The query string of a seed or course link. */
export function seedQuery(key: 'seed' | 'course', spec: SeedSpec): string {
    let q = `?${key}=${encodeURIComponent(spec.seed)}&v=${spec.version}`
    if (spec.challenge) {
        q += '&hard=1'
    }
    return q
}

export function createMenus(deps: MenuDeps): Menus {
    const { screens, hud, storage, controller } = deps
    let mode: Mode | null = null

    function showTitle(): void {
        const today = todayUtc()
        const hole = generateHole(today)
        controller.showMenu(hole)
        const done = storage.result(today)
        screens.showTitle({
            date: today,
            number: hole.number,
            par: hole.par,
            lengthM: holeLength(hole),
            result: done ? { strokes: done.strokes, par: done.par } : null,
            challenge: storage.challengeOn(),
        })
    }

    function archiveEntries(): ArchiveEntry[] {
        const results = storage.results()
        return archiveDates(todayUtc()).map((date) => {
            const r = results[date]
            const d = parseDateSeed(date)
            return {
                date,
                number: d ? holeNumberFor(d) : 0,
                par: r?.par ?? null,
                strokes: r?.strokes ?? null,
            }
        })
    }

    function play(hole: HoleData, label?: RoundLabel): void {
        screens.hide()
        controller.startRound(hole, label)
        if (!storage.hintDismissed()) {
            hud.showHint(true)
        }
    }

    function link(query: string): string {
        return `${location.origin}${location.pathname}${query}`
    }

    function newSeed(): string {
        const entropy = new Uint32Array(2)
        crypto.getRandomValues(entropy)
        return randomSeed(entropy)
    }

    function seedSpec(
        seed: string,
        opts: Partial<Omit<SeedSpec, 'seed'>> = {}
    ): SeedSpec {
        return {
            seed,
            version: opts.version ?? CURRENT_VERSION,
            challenge: opts.challenge ?? storage.challengeOn(),
        }
    }

    // --- Daily and seed ------------------------------------------------------

    function playDaily(date: string): void {
        const official = storage.result(date) === null && date <= todayUtc()
        mode = { kind: 'daily', date, official }
        play(generateHole(date))
    }

    function playSeed(
        seed: string,
        opts?: Partial<Omit<SeedSpec, 'seed'>>
    ): void {
        const spec = seedSpec(seed, opts)
        mode = { kind: 'seed', ...spec }
        play(
            generateHole(spec.seed, {
                version: spec.version,
                challenge: spec.challenge,
            })
        )
    }

    // --- Course --------------------------------------------------------------

    function courseHole(plan: CoursePlan, index: number): HoleData {
        const spec = plan.holes[index]
        return generateHole(spec.seed, {
            version: plan.version,
            par: spec.par,
            challenge: spec.challenge,
        })
    }

    /** The scorecard of a course: played holes have strokes. */
    function scorecard(plan: CoursePlan, scores: number[]): ScorecardHole[] {
        return plan.holes.map((x, i) => ({
            par: x.par,
            strokes: i < scores.length ? scores[i] : null,
        }))
    }

    function playCourse(
        seed: string,
        opts?: Partial<Omit<SeedSpec, 'seed'>>
    ): void {
        const spec = seedSpec(seed, opts)
        if (spec.version < COURSE_MIN_VERSION) {
            spec.version = CURRENT_VERSION
        }
        const plan = planCourse(spec.seed, spec)
        mode = { kind: 'course', plan, index: 0, scores: [], next: null }
        playCourseHole(courseHole(plan, 0))
    }

    function playCourseHole(hole: HoleData): void {
        const m = mode
        if (m?.kind !== 'course') {
            return
        }
        let note: string | undefined
        if (m.scores.length > 0) {
            let diff = 0
            m.scores.forEach((s, i) => (diff += s - m.plan.holes[i].par))
            note = formatToPar(diff)
        }
        play(hole, {
            title: `Hole ${m.index + 1} of ${m.plan.holes.length}`,
            note,
        })
    }

    function nextCourseHole(): void {
        const m = mode
        if (m?.kind !== 'course' || m.index + 1 >= m.plan.holes.length) {
            return
        }
        m.index++
        const hole = m.next ?? courseHole(m.plan, m.index)
        m.next = null
        playCourseHole(hole)
    }

    function finishCourseHole(r: Round): void {
        const m = mode
        if (m?.kind !== 'course') {
            return
        }
        m.scores[m.index] = r.stats.strokes
        const holes = scorecard(m.plan, m.scores)
        const spec: SeedSpec = {
            seed: m.plan.seed,
            version: m.plan.version,
            challenge: m.plan.challenge,
        }
        if (m.index + 1 >= m.plan.holes.length) {
            screens.showCourseResult({
                ...spec,
                holes,
                url: link(seedQuery('course', spec)),
            })
            return
        }
        // The next hole behind the card: the player sees it first.
        const next = courseHole(m.plan, m.index + 1)
        m.next = next
        controller.showMenu(next)
        screens.showCourseCard({
            seed: spec.seed,
            challenge: spec.challenge,
            holes,
            played: m.index,
            next: {
                par: next.par,
                lengthM: holeLength(next),
                feature: next.feature,
            },
        })
    }

    // --- Finish --------------------------------------------------------------

    /** Save an official result and show the result screen. */
    function finish(r: Round): void {
        const m = mode!
        if (m.kind === 'course') {
            finishCourseHole(r)
            return
        }
        let official = false
        if (m.kind === 'daily' && m.official && r.holed) {
            official = storage.saveResult(m.date, {
                strokes: r.stats.strokes,
                par: r.hole.par,
                putts: r.stats.putts,
                penalties: r.stats.penalties,
                bunkers: r.stats.bunkers,
                version: r.hole.version,
            })
            m.official = false
        }
        screens.showResult({
            number: r.hole.number,
            seed: r.hole.seed,
            par: r.hole.par,
            strokes: r.stats.strokes,
            putts: r.stats.putts,
            penalties: r.stats.penalties,
            bunkers: r.stats.bunkers,
            official,
            date: m.kind === 'daily' ? m.date : undefined,
            url: m.kind === 'seed' ? link(seedQuery('seed', m)) : undefined,
        })
    }

    controller.onFinish(finish)
    hud.onHintDismiss(() => storage.dismissHint())
    screens.onPlayDaily(() => playDaily(todayUtc()))
    screens.onPlayDate((date) => playDaily(date))
    screens.onPlayRandom(() => playSeed(newSeed()))
    screens.onPlayCourse(() => playCourse(newSeed()))
    screens.onPlaySeed((seed) => {
        const s = seed.trim()
        if (s) {
            if (parseDateSeed(s)) {
                playDaily(s)
            } else {
                playSeed(s)
            }
        }
    })
    screens.onChallengeToggle((on) => storage.setChallengeOn(on))
    screens.onOpenArchive(() => screens.showArchive(archiveEntries()))
    screens.onBack(() => {
        if (mode?.kind === 'course') {
            mode = null
        }
        showTitle()
    })
    screens.onNextHole(nextCourseHole)
    screens.onPlayAgain(() => {
        if (!mode) {
            return
        }
        if (mode.kind === 'daily') {
            playDaily(mode.date)
        } else if (mode.kind === 'seed') {
            playSeed(mode.seed, mode)
        } else {
            playCourse(mode.plan.seed, mode.plan)
        }
    })

    return {
        showTitle,
        playDaily,
        playSeed,
        playCourse,
        start(params) {
            const date = params.get('date')
            const seed = params.get('seed')
            const course = params.get('course')
            const challenge = params.get('hard') === '1'
            showTitle()
            if (date && parseDateSeed(date) && date <= todayUtc()) {
                playDaily(date)
            } else if (seed) {
                playSeed(seed.slice(0, SEED_MAX_LENGTH), {
                    version: linkVersion(params.get('v'), LEGACY_LINK_VERSION),
                    challenge,
                })
            } else if (course) {
                playCourse(course.slice(0, SEED_MAX_LENGTH), {
                    version: linkVersion(params.get('v'), CURRENT_VERSION),
                    challenge,
                })
            }
        },
    }
}
