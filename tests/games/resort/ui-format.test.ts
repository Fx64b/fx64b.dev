import { describe, expect, it } from 'vitest'

import {
    dailyNumber,
    dailyShareText,
    formatDate,
    formatKmhValue,
    formatToPar,
    formatYards,
    formatYardsValue,
    lieName,
    parseDate,
    roundShareText,
    scoreName,
    todayUtc,
} from '../../../games/resort/src/ui/format'

describe('units', () => {
    it('formats yards', () => {
        expect(formatYards(215)).toBe('235 yd')
        expect(formatYardsValue(376.7328)).toBe('412')
        expect(formatYardsValue(3)).toBe('3.3')
        expect(formatYardsValue(0)).toBe('0.0')
        expect(formatYardsValue(-5)).toBe('0.0')
        expect(formatYardsValue(Number.NaN)).toBe('-')
    })

    it('formats km/h', () => {
        expect(formatKmhValue(3.9)).toBe('14')
        expect(formatKmhValue(0)).toBe('0')
        expect(formatKmhValue(-2)).toBe('0')
        expect(formatKmhValue(Number.NaN)).toBe('-')
    })
})

describe('golf names', () => {
    it('names scores', () => {
        expect(scoreName(1, 3)).toBe('Hole in one')
        expect(scoreName(2, 5)).toBe('Albatross')
        expect(scoreName(3, 5)).toBe('Eagle')
        expect(scoreName(3, 4)).toBe('Birdie')
        expect(scoreName(4, 4)).toBe('Par')
        expect(scoreName(5, 4)).toBe('Bogey')
        expect(scoreName(6, 4)).toBe('Double bogey')
        expect(scoreName(7, 4)).toBe('Triple bogey')
        expect(scoreName(9, 4)).toBe('5 over par')
    })

    it('formats score to par', () => {
        expect(formatToPar(0)).toBe('E')
        expect(formatToPar(2)).toBe('+2')
        expect(formatToPar(-1)).toBe('−1')
        expect(formatToPar(-1, true)).toBe('-1')
    })

    it('names lies', () => {
        expect(lieName('firstCut')).toBe('First cut')
        expect(lieName('bunker')).toBe('Bunker')
        expect(lieName('ob')).toBe('Out of bounds')
    })
})

describe('share text', () => {
    it('uses the daily format', () => {
        expect(
            dailyShareText({
                day: 12,
                hole: 4,
                strokes: 3,
                par: 3,
                putts: 2,
                penalties: 0,
                bunkers: 0,
            })
        ).toBe('Resort #12, hole 4 - 3 (par 3)\nPar - 2 putts, no penalties')
    })

    it('adds penalties and bunkers', () => {
        expect(
            dailyShareText({
                day: 3,
                hole: 7,
                strokes: 6,
                par: 4,
                putts: 1,
                penalties: 1,
                bunkers: 2,
            })
        ).toBe(
            'Resort #3, hole 7 - 6 (par 4)\nDouble bogey - 1 putt, 1 penalty, 2 bunkers'
        )
    })

    it('shows a round with its total and the strokes per hole', () => {
        expect(
            roundShareText(
                [4, 3, 5, 4, 4, 2, 5, 4, 6],
                [4, 3, 5, 4, 4, 3, 4, 4, 5]
            )
        ).toBe('Resort 9 holes - 37 (par 36, +1)\n4 3 5 4 4 2 5 4 6')
        expect(roundShareText([3, 3], [4, 3]).split('\n')[0]).toBe(
            'Resort 9 holes - 6 (par 7, -1)'
        )
    })

    it('contains no emoji', () => {
        const all = [
            dailyShareText({
                day: 1,
                hole: 1,
                strokes: 1,
                par: 3,
                putts: 0,
                penalties: 0,
                bunkers: 0,
            }),
            roundShareText([1], [3]),
        ].join('\n')
        expect(all).not.toMatch(/\p{Extended_Pictographic}/u)
    })
})

describe('dates', () => {
    it('takes today in UTC', () => {
        expect(todayUtc(new Date(Date.UTC(2026, 10, 27, 23, 59)))).toBe(
            '2026-11-27'
        )
        expect(todayUtc(new Date('2026-12-31T21:30:00-05:00'))).toBe(
            '2027-01-01'
        )
    })

    it('formats dates', () => {
        expect(formatDate('2026-11-27')).toBe('Fri 27 Nov')
        expect(formatDate('2026-11-27', 'long')).toBe(
            'Friday, 27 November 2026'
        )
        expect(() => formatDate('2026-02-30')).toThrow()
    })

    it('parses only real dates', () => {
        expect(parseDate('2026-12-01')?.toISOString()).toBe(
            '2026-12-01T00:00:00.000Z'
        )
        expect(parseDate('2026-02-30')).toBe(null)
        expect(parseDate('12/01/2026')).toBe(null)
    })

    it('numbers the daily challenge from the launch day', () => {
        expect(dailyNumber('2026-12-01')).toBe(1)
        expect(dailyNumber('2026-12-31')).toBe(31)
        expect(dailyNumber('2027-12-01')).toBe(366)
        expect(dailyNumber('2026-01-01')).toBe(1)
    })
})
