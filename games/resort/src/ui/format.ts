// Display formatting for the UI. The game passes SI units (metres, m/s);
// everything shown to the player is converted here: yards and km/h.
import { mToYd, msToKmh } from '../physics/units'
import type { SurfaceId } from '../shared/hole'

/** Yards as a number string: whole yards, one decimal below 10 yd. */
export function formatYardsValue(m: number): string {
    if (!Number.isFinite(m)) {
        return '-'
    }
    const yd = mToYd(Math.max(0, m))
    if (yd < 9.95) {
        return yd.toFixed(1)
    }
    return String(Math.round(yd))
}

/** "152 yd", "3.4 yd". */
export function formatYards(m: number): string {
    return `${formatYardsValue(m)} yd`
}

/** Whole km/h as a number string. */
export function formatKmhValue(ms: number): string {
    if (!Number.isFinite(ms)) {
        return '-'
    }
    return String(Math.round(msToKmh(Math.max(0, ms))))
}

const LIE_NAMES: Record<SurfaceId, string> = {
    tee: 'Tee',
    fairway: 'Fairway',
    firstCut: 'First cut',
    rough: 'Rough',
    bunker: 'Bunker',
    green: 'Green',
    water: 'Water',
    ob: 'Out of bounds',
}

export function lieName(lie: SurfaceId): string {
    return LIE_NAMES[lie] ?? lie
}

/** Golf name for a score on one hole. */
export function scoreName(strokes: number, par: number): string {
    if (strokes === 1) {
        return 'Hole in one'
    }
    const diff = strokes - par
    switch (diff) {
        case -3:
            return 'Albatross'
        case -2:
            return 'Eagle'
        case -1:
            return 'Birdie'
        case 0:
            return 'Par'
        case 1:
            return 'Bogey'
        case 2:
            return 'Double bogey'
        case 3:
            return 'Triple bogey'
    }
    if (diff < -3) {
        return 'Condor'
    }
    return `${diff} over par`
}

/** Score relative to par: "E", "+2", "-1". Uses a typographic minus unless
 *  `ascii` is set. */
export function formatToPar(diff: number, ascii = false): string {
    if (diff === 0) {
        return 'E'
    }
    if (diff > 0) {
        return `+${diff}`
    }
    return `${ascii ? '-' : '−'}${-diff}`
}

export function plural(n: number, one: string, many = `${one}s`): string {
    return `${n} ${n === 1 ? one : many}`
}

/** Putts, penalties and bunkers: "2 putts, no penalties". */
function shotSummary(putts: number, penalties: number, bunkers: number) {
    const parts = [plural(putts, 'putt')]
    parts.push(
        penalties === 0
            ? 'no penalties'
            : plural(penalties, 'penalty', 'penalties')
    )
    if (bunkers > 0) {
        parts.push(plural(bunkers, 'bunker'))
    }
    return parts.join(', ')
}

export interface DailyShareData {
    /** Day number of the challenge (see dailyNumber). */
    day: number
    /** Island hole number (1..9). */
    hole: number
    strokes: number
    par: number
    putts: number
    penalties: number
    bunkers: number
}

/** The share text of a daily challenge:
 *  "Resort #12, hole 4 - 3 (par 3)"
 *  "Birdie - 1 putt, no penalties" */
export function dailyShareText(d: DailyShareData): string {
    return [
        `Resort #${d.day}, hole ${d.hole} - ${d.strokes} (par ${d.par})`,
        `${scoreName(d.strokes, d.par)} - ${shotSummary(d.putts, d.penalties, d.bunkers)}`,
    ].join('\n')
}

/** The share text of a 9-hole round:
 *  "Resort 9 holes - 38 (par 36, +2)"
 *  "4 3 5 4 4 3 5 4 6" */
export function roundShareText(
    strokes: readonly number[],
    pars: readonly number[]
) {
    const total = strokes.reduce((a, b) => a + b, 0)
    const par = pars.reduce((a, b) => a + b, 0)
    return [
        `Resort 9 holes - ${total} (par ${par}, ${formatToPar(total - par, true)})`,
        strokes.join(' '),
    ].join('\n')
}

// --- Dates (UTC, YYYY-MM-DD) -------------------------------------------------

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_LONG = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
]
const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
]
const MONTHS_LONG = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
]

/** The first day of the daily challenge. */
export const LAUNCH_DATE = '2026-12-01'

/** A UTC date as YYYY-MM-DD. */
export function isoDate(d: Date): string {
    return d.toISOString().slice(0, 10)
}

/** Today's date in UTC (YYYY-MM-DD). */
export function todayUtc(now: Date = new Date()): string {
    return isoDate(now)
}

/** The date for 'YYYY-MM-DD' (midnight UTC), or null if it is not a real
 *  date. */
export function parseDate(iso: string): Date | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
    if (!m) {
        return null
    }
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    return isoDate(d) === iso ? d : null
}

/** Day number of the daily challenge: 1 on LAUNCH_DATE. */
export function dailyNumber(iso: string): number {
    const d = parseDate(iso)
    const start = parseDate(LAUNCH_DATE) as Date
    if (!d) {
        return 1
    }
    return Math.max(
        1,
        Math.round((d.getTime() - start.getTime()) / 86400000) + 1
    )
}

/** "Fri 27 Nov" (short) or "Friday, 27 November 2026" (long). */
export function formatDate(
    iso: string,
    style: 'short' | 'long' = 'short'
): string {
    const d = parseDate(iso)
    if (!d) {
        throw new Error(`Not a date: ${iso}`)
    }
    const day = d.getUTCDate()
    const wd = d.getUTCDay()
    const mo = d.getUTCMonth()
    if (style === 'long') {
        return `${WEEKDAYS_LONG[wd]}, ${day} ${MONTHS_LONG[mo]} ${d.getUTCFullYear()}`
    }
    return `${WEEKDAYS[wd]} ${day} ${MONTHS[mo]}`
}
