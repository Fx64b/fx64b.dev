// Menus and cards over the scene: the title, the hole list for practice,
// the pause menu, the island map, a confirm card, the card between holes of
// a round, the round result, the practice card and the daily result. Plain
// DOM. The screens only show data and report choices; the game owns the
// state and the navigation.
import { ICONS, h, musicButton, soundButton, svg } from './dom'
import {
    dailyShareText,
    formatDate,
    formatToPar,
    formatYards,
    plural,
    roundShareText,
    scoreName,
} from './format'
import type { IslandMapView, MapTarget } from './islandMap'

export interface PlayedScore {
    strokes: number
    par: number
}

export interface HoleSummary {
    number: number
    name: string
    par: number
    /** Playing length in m. */
    lengthM: number
}

export interface TitleData {
    /** Today's date, YYYY-MM-DD (UTC). */
    date: string
    /** Today's daily challenge hole. */
    daily: HoleSummary
    /** The official daily result of today, or null. */
    dailyResult: PlayedScore | null
    /** The best 9-hole round, or null. */
    best: PlayedScore | null
}

/** A scorecard for the screens. */
export interface CardView {
    holes: readonly { number: number; par: number }[]
    strokes: readonly (number | null)[]
    /** Index of the hole to mark (the one just played). */
    current?: number
}

export type PauseMode = 'explore' | 'round' | 'practice' | 'daily'

export interface PauseData {
    mode: PauseMode
    /** The hole in golf modes, for the title. */
    hole?: HoleSummary
    /** The card of a round. */
    card?: CardView
}

export interface HoleDoneData {
    hole: HoleSummary
    strokes: number
    holed: boolean
    card: CardView
    next: HoleSummary
}

export interface RoundResultData {
    card: CardView
    /** A new best round. */
    best: boolean
    /** The best before this round, or null. */
    previousBest: number | null
}

export interface PracticeDoneData {
    hole: HoleSummary
    strokes: number
    holed: boolean
    putts: number
    penalties: number
}

export interface DailyResultData {
    date: string
    /** Day number of the challenge. */
    day: number
    hole: HoleSummary
    strokes: number
    putts: number
    penalties: number
    bunkers: number
    /** True for the first full play of the day. */
    official: boolean
    holed: boolean
}

export interface ConfirmData {
    title: string
    text: string
    confirm: string
    cancel: string
}

export type ScreenName =
    | 'title'
    | 'holes'
    | 'pause'
    | 'map'
    | 'confirm'
    | 'holeDone'
    | 'roundResult'
    | 'practiceDone'
    | 'dailyResult'

/** The choices that the screens report. */
export interface ScreenEvents {
    explore: () => void
    playRound: () => void
    playDaily: () => void
    openHoles: () => void
    /** Practice a hole (index into the island holes). */
    practice: (index: number) => void
    /** Back from the hole list or the map (button or Escape). */
    back: (from: ScreenName) => void
    resume: () => void
    openMap: () => void
    /** Leave golf (or a result card) and walk on the island. */
    toIsland: () => void
    toTitle: () => void
    pickUp: () => void
    nextHole: () => void
    playAgain: () => void
    travel: (target: MapTarget) => void
    sound: () => void
    music: () => void
}

export type ScreenEvent = keyof ScreenEvents

export interface Screens {
    el: HTMLElement
    showTitle(data: TitleData): void
    showHoles(holes: readonly HoleSummary[]): void
    showPause(data: PauseData): void
    /** The map, with travel on or off (view only in golf). */
    showMap(map: IslandMapView, travel: boolean): void
    showConfirm(data: ConfirmData, onYes: () => void, onNo: () => void): void
    showHoleDone(data: HoleDoneData): void
    showRoundResult(data: RoundResultData): void
    showPracticeDone(data: PracticeDoneData): void
    showDailyResult(data: DailyResultData): void
    hide(): void
    /** The screen on show, or null. */
    current(): ScreenName | null
    on<K extends ScreenEvent>(event: K, cb: ScreenEvents[K]): () => void
    setSound(on: boolean): void
    setMusic(on: boolean): void
    dispose(): void
}

async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text)
            return true
        }
    } catch {
        // Fall through to the old way.
    }
    try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.append(ta)
        ta.select()
        const ok = document.execCommand('copy')
        ta.remove()
        return ok
    } catch {
        return false
    }
}

function scoreChip(strokes: number, par: number): HTMLElement {
    const diff = strokes - par
    return h(
        'span',
        {
            class: 'fw-chip',
            'data-score': diff < 0 ? 'under' : diff === 0 ? 'par' : 'over',
        },
        formatToPar(diff)
    )
}

function holeFacts(hole: HoleSummary): string {
    return `Par ${hole.par} - ${formatYards(hole.lengthM)}`
}

/** Score mark class: birdie and better in circles, bogey and worse in
 *  squares, as on a paper card. */
function markOf(strokes: number, par: number): string {
    const d = strokes - par
    return d <= -2
        ? 'eagle'
        : d === -1
          ? 'birdie'
          : d === 0
            ? 'par'
            : d === 1
              ? 'bogey'
              : 'double'
}

/** The scorecard table: hole, par, score and +/- per hole, and totals. */
export function scorecardTable(card: CardView): HTMLElement {
    let strokes = 0
    let par = 0
    let parAll = 0
    const head = h('tr', {}, h('th', { scope: 'row' }, 'Hole'))
    const pars = h('tr', {}, h('th', { scope: 'row' }, 'Par'))
    const score = h(
        'tr',
        { class: 'rs-card-score' },
        h('th', { scope: 'row' }, 'Score')
    )
    const diff = h(
        'tr',
        { class: 'rs-card-diff' },
        h('th', { scope: 'row' }, '+/-')
    )
    card.holes.forEach((hole, i) => {
        const s = card.strokes[i]
        const cur = card.current === i ? 'true' : null
        parAll += hole.par
        head.append(
            h('th', { scope: 'col', 'data-current': cur }, String(hole.number))
        )
        pars.append(h('td', { 'data-current': cur }, String(hole.par)))
        if (s === null || s === undefined) {
            score.append(
                h(
                    'td',
                    { 'data-current': cur, 'aria-label': 'not played' },
                    '-'
                )
            )
            diff.append(h('td', { 'data-current': cur }, ''))
            return
        }
        strokes += s
        par += hole.par
        score.append(
            h(
                'td',
                { 'data-current': cur },
                h(
                    'span',
                    { class: 'rs-mark', 'data-mark': markOf(s, hole.par) },
                    String(s)
                )
            )
        )
        diff.append(h('td', { 'data-current': cur }, formatToPar(s - hole.par)))
    })
    const played = par > 0
    head.append(h('th', { scope: 'col', class: 'rs-card-total' }, 'Tot'))
    pars.append(h('td', { class: 'rs-card-total' }, String(parAll)))
    score.append(
        h('td', { class: 'rs-card-total' }, played ? String(strokes) : '-')
    )
    diff.append(
        h(
            'td',
            { class: 'rs-card-total' },
            played ? formatToPar(strokes - par) : ''
        )
    )
    return h(
        'div',
        { class: 'rs-card-wrap' },
        h(
            'table',
            { class: 'rs-card', 'aria-label': 'Scorecard' },
            h('thead', {}, head),
            h('tbody', {}, pars, score, diff)
        )
    )
}

export function createScreens(root: HTMLElement): Screens {
    const el = h('div', {
        class: 'fw-screens',
        'data-hidden': true,
        inert: true,
    })
    root.append(el)

    type Listeners = { [K in ScreenEvent]: Set<ScreenEvents[K]> }
    const listeners: Listeners = {
        explore: new Set(),
        playRound: new Set(),
        playDaily: new Set(),
        openHoles: new Set(),
        practice: new Set(),
        back: new Set(),
        resume: new Set(),
        openMap: new Set(),
        toIsland: new Set(),
        toTitle: new Set(),
        pickUp: new Set(),
        nextHole: new Set(),
        playAgain: new Set(),
        travel: new Set(),
        sound: new Set(),
        music: new Set(),
    }
    function emit<K extends ScreenEvent>(
        event: K,
        ...args: Parameters<ScreenEvents[K]>
    ): void {
        for (const cb of [...listeners[event]]) {
            ;(cb as (...a: Parameters<ScreenEvents[K]>) => void)(...args)
        }
    }

    let current: ScreenName | null = null
    let soundOn = true
    let musicOn = true
    let confirmNo: (() => void) | null = null
    let mapOff: (() => void) | null = null
    // One pair of toggles for every title screen: they keep their state.
    const sound = soundButton('fw-title-sound')
    sound.el.addEventListener('click', () => emit('sound'))
    const music = musicButton('fw-title-music')
    music.el.addEventListener('click', () => emit('music'))
    let copyTimer: ReturnType<typeof setTimeout> | null = null
    // The settings switches of the pause menu.
    const switches = { sound: [] as HTMLElement[], music: [] as HTMLElement[] }

    function mount(name: ScreenName, card: HTMLElement, focus?: HTMLElement) {
        if (mapOff && name !== 'map') {
            mapOff()
            mapOff = null
        }
        current = name
        confirmNo = null
        el.dataset.screen = name
        el.replaceChildren(card)
        el.removeAttribute('data-hidden')
        el.removeAttribute('inert')
        el.setAttribute('aria-hidden', 'false')
        if (focus) {
            try {
                // Focus for Enter/Space, without a ring for pointer users.
                focus.focus({
                    preventScroll: true,
                    focusVisible: false,
                } as FocusOptions)
            } catch {
                // Ignore.
            }
        }
    }

    function button(
        label: string | (Node | null)[],
        cls: string,
        onClick: () => void,
        attrs: Record<string, string> = {}
    ): HTMLButtonElement {
        const b = h('button', {
            type: 'button',
            class: `fw-btn ${cls}`,
            ...attrs,
        })
        if (typeof label === 'string') {
            b.textContent = label
        } else {
            for (const n of label) {
                if (n) {
                    b.append(n)
                }
            }
        }
        b.addEventListener('click', onClick)
        return b
    }

    function header(title: string, onBack: () => void, label = 'Back') {
        return h(
            'header',
            { class: 'fw-card-head' },
            button(
                [svg(ICONS.back), h('span', {}, label)],
                'fw-btn-quiet fw-back',
                onBack
            ),
            h('h2', { class: 'fw-card-title' }, title),
            h('span', { class: 'fw-head-spacer', 'aria-hidden': 'true' })
        )
    }

    function settingSwitch(kind: 'sound' | 'music'): HTMLElement {
        const state = h('span', { class: 'rs-switch-state' })
        const b = button(
            [
                svg(kind === 'sound' ? ICONS.soundOn : ICONS.musicOn),
                h(
                    'span',
                    { class: 'rs-switch-label' },
                    kind === 'sound' ? 'Sound' : 'Music'
                ),
                state,
            ],
            'fw-btn-secondary rs-switch',
            () => emit(kind)
        )
        b.dataset.kind = kind
        switches[kind].push(b)
        paintSwitch(b, kind === 'sound' ? soundOn : musicOn)
        return b
    }

    function paintSwitch(b: HTMLElement, on: boolean): void {
        b.setAttribute('aria-pressed', String(on))
        const state = b.querySelector('.rs-switch-state')
        if (state) {
            state.textContent = on ? 'On' : 'Off'
        }
    }

    function shareBox(text: string): HTMLElement {
        const copyLabel = h('span', {}, 'Copy')
        const copyIcon = h('span', { class: 'fw-copy-icon' }, svg(ICONS.copy))
        const copy = button(
            [copyIcon, copyLabel],
            'fw-btn-secondary fw-copy',
            () => {
                void copyText(text).then((ok) => {
                    copyLabel.textContent = ok ? 'Copied' : 'Copy failed'
                    copyIcon.replaceChildren(svg(ok ? ICONS.check : ICONS.copy))
                    copy.toggleAttribute('data-done', ok)
                    if (copyTimer) {
                        clearTimeout(copyTimer)
                    }
                    copyTimer = setTimeout(() => {
                        copyLabel.textContent = 'Copy'
                        copyIcon.replaceChildren(svg(ICONS.copy))
                        copy.removeAttribute('data-done')
                    }, 1800)
                })
            }
        )
        return h(
            'div',
            { class: 'fw-share' },
            h(
                'div',
                { class: 'fw-share-head' },
                h('span', { class: 'fw-eyebrow' }, 'Share'),
                copy
            ),
            h(
                'pre',
                { class: 'fw-share-text', 'aria-label': 'Share text' },
                text
            )
        )
    }

    function bigScore(strokes: number, par: number, holed: boolean) {
        return h(
            'div',
            { class: 'fw-result-main' },
            h('span', { class: 'fw-result-strokes fw-num' }, String(strokes)),
            h(
                'div',
                { class: 'fw-result-name' },
                h(
                    'span',
                    { class: 'fw-result-score' },
                    holed ? scoreName(strokes, par) : 'Picked up'
                ),
                h(
                    'span',
                    { class: 'fw-muted' },
                    `${plural(strokes, 'stroke')}, par ${par} `,
                    scoreChip(strokes, par)
                )
            )
        )
    }

    // --- Title -------------------------------------------------------------

    function showTitle(d: TitleData): void {
        const explore = button(
            [svg(ICONS.island), h('span', {}, 'Explore the island')],
            'fw-btn-primary fw-btn-block',
            () => emit('explore')
        )
        const played = d.dailyResult
        const daily = h(
            'section',
            { class: 'fw-today', 'aria-label': 'Daily challenge' },
            h(
                'div',
                { class: 'fw-today-head' },
                h('span', { class: 'fw-eyebrow' }, 'Daily challenge'),
                h('span', { class: 'fw-muted' }, formatDate(d.date))
            ),
            h(
                'div',
                { class: 'fw-today-hole' },
                h(
                    'span',
                    { class: 'fw-today-num' },
                    `Hole ${d.daily.number} - ${d.daily.name}`
                ),
                h('span', { class: 'fw-today-facts' }, holeFacts(d.daily))
            ),
            played
                ? h(
                      'div',
                      { class: 'fw-today-result' },
                      h('span', { class: 'fw-muted' }, 'Your score'),
                      h(
                          'span',
                          { class: 'fw-today-score' },
                          h(
                              'strong',
                              { class: 'fw-num' },
                              String(played.strokes)
                          ),
                          ` ${scoreName(played.strokes, played.par)}`,
                          scoreChip(played.strokes, played.par)
                      )
                  )
                : null,
            button(
                played ? 'Play again (practice)' : 'Play the daily hole',
                'fw-btn-secondary fw-btn-block',
                () => emit('playDaily')
            )
        )
        const best = d.best
        const round = button(
            [
                svg(ICONS.card),
                h('span', {}, 'Play 9 holes'),
                best
                    ? h(
                          'span',
                          { class: 'rs-btn-note fw-num' },
                          `Best ${best.strokes} (${formatToPar(best.strokes - best.par)})`
                      )
                    : null,
            ],
            'fw-btn-secondary rs-btn-wide',
            () => emit('playRound')
        )
        const practice = button(
            [svg(ICONS.flag), h('span', {}, 'Practice a hole')],
            'fw-btn-secondary rs-btn-wide',
            () => emit('openHoles')
        )
        const how = h(
            'details',
            { class: 'fw-how' },
            h('summary', {}, 'How to play'),
            h(
                'ul',
                {},
                h(
                    'li',
                    {},
                    'Walk with W A S D or the arrow keys, Shift to run. Click the view to look with the mouse.'
                ),
                h(
                    'li',
                    {},
                    'On a phone: left thumb to walk, drag on the right to look.'
                ),
                h(
                    'li',
                    {},
                    'Walk onto a tee box to play that hole. M opens the island map.'
                ),
                h(
                    'li',
                    {},
                    'Aim with A and D or a drag. Pick a club with Q and E or 1 to 8.'
                ),
                h(
                    'li',
                    {},
                    'Hold Space or the swing pad, release to hit. Esc cancels a swing.'
                ),
                h(
                    'li',
                    {},
                    'One daily hole, the first full round counts. N turns the music on and off.'
                )
            )
        )
        const card = h(
            'div',
            { class: 'fw-card fw-title-card' },
            h(
                'div',
                { class: 'fw-brand' },
                h('h1', { class: 'fw-wordmark' }, svg(ICONS.flag), 'Resort'),
                h(
                    'p',
                    { class: 'fw-tagline' },
                    'An island golf resort. Nine holes by the sea.'
                ),
                music.el,
                sound.el
            ),
            explore,
            h('div', { class: 'rs-title-row' }, round, practice),
            daily,
            how
        )
        mount('title', card, explore)
    }

    // --- Holes ----------------------------------------------------------------

    function showHoles(holes: readonly HoleSummary[]): void {
        const list = h('ul', { class: 'fw-archive rs-holes', role: 'list' })
        holes.forEach((hole, i) => {
            const row = h(
                'button',
                {
                    type: 'button',
                    class: 'fw-archive-row',
                    'data-hole': hole.number,
                    'aria-label': `Hole ${hole.number}, ${hole.name}, par ${hole.par}, ${formatYards(hole.lengthM)}`,
                },
                h(
                    'span',
                    { class: 'fw-archive-num fw-num' },
                    String(hole.number)
                ),
                h('span', { class: 'fw-archive-date' }, hole.name),
                h(
                    'span',
                    { class: 'fw-archive-score fw-muted fw-num' },
                    holeFacts(hole),
                    svg(ICONS.chevron)
                )
            )
            row.addEventListener('click', () => emit('practice', i))
            list.append(h('li', {}, row))
        })
        const card = h(
            'div',
            { class: 'fw-card fw-archive-card' },
            header('Practice a hole', () => emit('back', 'holes')),
            h(
                'p',
                { class: 'fw-muted fw-archive-sub' },
                'Pick a hole. Practice scores are not saved.'
            ),
            list
        )
        mount(
            'holes',
            card,
            list.querySelector<HTMLElement>('button') ?? undefined
        )
    }

    // --- Pause ---------------------------------------------------------------

    function showPause(d: PauseData): void {
        switches.sound = []
        switches.music = []
        const resume = button('Resume', 'fw-btn-primary fw-btn-block', () =>
            emit('resume')
        )
        const items: (HTMLElement | null)[] = [
            resume,
            button(
                [svg(ICONS.map), h('span', {}, 'Island map')],
                'fw-btn-secondary fw-btn-block',
                () => emit('openMap')
            ),
        ]
        if (d.mode === 'explore') {
            items.push(
                button(
                    [svg(ICONS.flag), h('span', {}, 'Main menu')],
                    'fw-btn-secondary fw-btn-block',
                    () => emit('toTitle')
                )
            )
        } else {
            if (d.mode === 'practice') {
                items.push(
                    button('Pick up', 'fw-btn-secondary fw-btn-block', () =>
                        emit('pickUp')
                    )
                )
            }
            items.push(
                button(
                    [svg(ICONS.island), h('span', {}, 'Back to the island')],
                    'fw-btn-secondary fw-btn-block',
                    () => emit('toIsland')
                )
            )
        }
        const title =
            d.mode === 'explore'
                ? 'Paused'
                : d.hole
                  ? `Hole ${d.hole.number} - ${d.hole.name}`
                  : 'Paused'
        const sub =
            d.mode === 'round'
                ? '9-hole round'
                : d.mode === 'daily'
                  ? 'Daily challenge'
                  : d.mode === 'practice'
                    ? 'Practice'
                    : 'Resort island'
        const card = h(
            'div',
            { class: 'fw-card rs-pause-card' },
            h(
                'div',
                { class: 'rs-pause-head' },
                h('span', { class: 'fw-eyebrow' }, sub),
                h('h2', { class: 'fw-card-title' }, title)
            ),
            d.card ? scorecardTable(d.card) : null,
            h('div', { class: 'rs-menu' }, ...items),
            h(
                'div',
                {
                    class: 'rs-settings',
                    role: 'group',
                    'aria-label': 'Sound and music',
                },
                settingSwitch('sound'),
                settingSwitch('music')
            )
        )
        mount('pause', card, resume)
    }

    // --- Map ----------------------------------------------------------------------

    function showMap(map: IslandMapView, travel: boolean): void {
        if (mapOff) {
            mapOff()
            mapOff = null
        }
        map.setTravel(travel)
        const card = h(
            'div',
            { class: 'fw-card rs-map-card' },
            header('Island map', () => emit('back', 'map'), 'Close'),
            map.el,
            h(
                'p',
                { class: 'fw-muted rs-map-note' },
                travel
                    ? 'Pick a hole or a place to travel there.'
                    : 'Finish or leave the hole to travel.'
            )
        )
        mount('map', card)
        mapOff = map.onTravel((t) => emit('travel', t))
        map.render()
        const first = card.querySelector<HTMLElement>('.fw-back')
        first?.focus({
            preventScroll: true,
            focusVisible: false,
        } as FocusOptions)
    }

    // --- Confirm -------------------------------------------------------------------

    function showConfirm(d: ConfirmData, onYes: () => void, onNo: () => void) {
        const no = button(d.cancel, 'fw-btn-secondary', () => onNo())
        const yes = button(d.confirm, 'fw-btn-primary', () => onYes())
        const card = h(
            'div',
            {
                class: 'fw-card rs-confirm-card',
                role: 'alertdialog',
                'aria-label': d.title,
            },
            h('h2', { class: 'fw-card-title' }, d.title),
            h('p', { class: 'fw-muted' }, d.text),
            h('div', { class: 'fw-row-2' }, no, yes)
        )
        mount('confirm', card, no)
        confirmNo = onNo
    }

    // --- Between holes ----------------------------------------------------------

    function showHoleDone(d: HoleDoneData): void {
        const next = button(
            [h('span', {}, `Next: hole ${d.next.number}`), svg(ICONS.chevron)],
            'fw-btn-primary',
            () => emit('nextHole')
        )
        const card = h(
            'div',
            { class: 'fw-card rs-hole-done-card' },
            h(
                'div',
                { class: 'rs-pause-head' },
                h(
                    'span',
                    { class: 'fw-eyebrow' },
                    `Hole ${d.hole.number} - ${d.hole.name}`
                ),
                bigScore(d.strokes, d.hole.par, d.holed)
            ),
            scorecardTable(d.card),
            h(
                'p',
                { class: 'rs-next-hole' },
                h('span', { class: 'fw-muted' }, 'Next'),
                h('strong', {}, ` Hole ${d.next.number} - ${d.next.name}`),
                h(
                    'span',
                    { class: 'fw-muted fw-num' },
                    `, ${holeFacts(d.next)}`
                )
            ),
            h(
                'div',
                { class: 'fw-row-2' },
                button('Quit round', 'fw-btn-secondary', () =>
                    emit('toIsland')
                ),
                next
            )
        )
        mount('holeDone', card, next)
    }

    // --- Round result ---------------------------------------------------------------

    function showRoundResult(d: RoundResultData): void {
        const strokes = d.card.strokes.map((s) => s ?? 0)
        const pars = d.card.holes.map((x) => x.par)
        const total = strokes.reduce((a, b) => a + b, 0)
        const par = pars.reduce((a, b) => a + b, 0)
        const again = button('Play again', 'fw-btn-secondary', () =>
            emit('playAgain')
        )
        const island = button(
            [svg(ICONS.island), h('span', {}, 'Back to the island')],
            'fw-btn-primary',
            () => emit('toIsland')
        )
        const note = d.best
            ? d.previousBest === null
                ? 'Your first full round.'
                : `New best round. Old best ${d.previousBest}.`
            : d.previousBest !== null
              ? `Best round ${d.previousBest}.`
              : null
        const card = h(
            'div',
            { class: 'fw-card fw-result-card rs-round-card' },
            h(
                'div',
                { class: 'rs-pause-head' },
                h('span', { class: 'fw-eyebrow' }, '9-hole round'),
                h(
                    'div',
                    { class: 'fw-result-main' },
                    h(
                        'span',
                        { class: 'fw-result-strokes fw-num' },
                        String(total)
                    ),
                    h(
                        'div',
                        { class: 'fw-result-name' },
                        h(
                            'span',
                            { class: 'fw-result-score' },
                            `${formatToPar(total - par)} for the round`
                        ),
                        h(
                            'span',
                            { class: 'fw-muted' },
                            `Par ${par} `,
                            d.best
                                ? h('span', { class: 'fw-tag' }, 'Best')
                                : null
                        )
                    )
                )
            ),
            scorecardTable(d.card),
            note ? h('p', { class: 'fw-muted rs-round-note' }, note) : null,
            shareBox(roundShareText(strokes, pars)),
            h('div', { class: 'fw-row-2' }, again, island)
        )
        mount('roundResult', card, island)
    }

    // --- Practice -----------------------------------------------------------------

    function showPracticeDone(d: PracticeDoneData): void {
        const again = button('Play again', 'fw-btn-primary', () =>
            emit('playAgain')
        )
        const card = h(
            'div',
            { class: 'fw-card fw-result-card' },
            h(
                'div',
                { class: 'rs-pause-head' },
                h('span', { class: 'fw-eyebrow' }, 'Practice'),
                h(
                    'h2',
                    { class: 'fw-card-title' },
                    `Hole ${d.hole.number} - ${d.hole.name}`
                )
            ),
            bigScore(d.strokes, d.hole.par, d.holed),
            h(
                'div',
                { class: 'fw-result-stats' },
                stat(d.putts === 1 ? 'Putt' : 'Putts', d.putts),
                stat(d.penalties === 1 ? 'Penalty' : 'Penalties', d.penalties)
            ),
            h(
                'div',
                { class: 'fw-row-2' },
                button(
                    [svg(ICONS.island), h('span', {}, 'Back to the island')],
                    'fw-btn-secondary',
                    () => emit('toIsland')
                ),
                again
            )
        )
        mount('practiceDone', card, again)
    }

    function stat(label: string, value: number): HTMLElement {
        return h(
            'div',
            { class: 'fw-result-stat' },
            h('span', { class: 'fw-result-stat-v fw-num' }, String(value)),
            h('span', { class: 'fw-label' }, label)
        )
    }

    // --- Daily result ---------------------------------------------------------------

    function showDailyResult(d: DailyResultData): void {
        const text = dailyShareText({
            day: d.day,
            hole: d.hole.number,
            strokes: d.strokes,
            par: d.hole.par,
            putts: d.putts,
            penalties: d.penalties,
            bunkers: d.bunkers,
        })
        const island = button(
            [svg(ICONS.island), h('span', {}, 'Back to the island')],
            'fw-btn-primary',
            () => emit('toIsland')
        )
        const card = h(
            'div',
            { class: 'fw-card fw-result-card' },
            h(
                'div',
                { class: 'rs-pause-head' },
                h('span', { class: 'fw-eyebrow' }, `Daily challenge #${d.day}`),
                h(
                    'h2',
                    { class: 'fw-card-title' },
                    `Hole ${d.hole.number} - ${d.hole.name}`
                ),
                h(
                    'p',
                    { class: 'fw-result-sub' },
                    h('span', { class: 'fw-muted' }, formatDate(d.date)),
                    d.official
                        ? null
                        : h('span', { class: 'fw-tag' }, 'Practice')
                )
            ),
            bigScore(d.strokes, d.hole.par, d.holed),
            h(
                'div',
                { class: 'fw-result-stats' },
                stat(d.putts === 1 ? 'Putt' : 'Putts', d.putts),
                stat(d.penalties === 1 ? 'Penalty' : 'Penalties', d.penalties),
                stat(d.bunkers === 1 ? 'Bunker' : 'Bunkers', d.bunkers)
            ),
            d.holed ? shareBox(text) : null,
            h(
                'div',
                { class: 'fw-row-2' },
                button('Play again (practice)', 'fw-btn-secondary', () =>
                    emit('playAgain')
                ),
                island
            )
        )
        mount('dailyResult', card, island)
    }

    // --- Keys -----------------------------------------------------------------------

    function onKey(e: KeyboardEvent): void {
        if (e.key !== 'Escape' || current === null || e.defaultPrevented) {
            return
        }
        switch (current) {
            case 'holes':
            case 'map':
                e.preventDefault()
                emit('back', current)
                break
            case 'pause':
                e.preventDefault()
                emit('resume')
                break
            case 'confirm':
                e.preventDefault()
                confirmNo?.()
                break
        }
    }
    document.addEventListener('keydown', onKey)

    return {
        el,
        showTitle,
        showHoles,
        showPause,
        showMap,
        showConfirm,
        showHoleDone,
        showRoundResult,
        showPracticeDone,
        showDailyResult,
        hide() {
            if (mapOff) {
                mapOff()
                mapOff = null
            }
            current = null
            confirmNo = null
            el.setAttribute('data-hidden', '')
            el.setAttribute('inert', '')
            el.setAttribute('aria-hidden', 'true')
            const active = document.activeElement
            if (active instanceof HTMLElement && el.contains(active)) {
                active.blur()
            }
        },
        current: () => current,
        on(event, cb) {
            const set = listeners[event] as Set<typeof cb>
            set.add(cb)
            return () => {
                set.delete(cb)
            }
        },
        setSound(v) {
            soundOn = v
            sound.set(v)
            for (const b of switches.sound) {
                paintSwitch(b, v)
            }
        },
        setMusic(v) {
            musicOn = v
            music.set(v)
            for (const b of switches.music) {
                paintSwitch(b, v)
            }
        },
        dispose() {
            document.removeEventListener('keydown', onKey)
            if (copyTimer) {
                clearTimeout(copyTimer)
            }
            mapOff?.()
            for (const s of Object.values(listeners)) {
                s.clear()
            }
            el.remove()
        },
    }
}
