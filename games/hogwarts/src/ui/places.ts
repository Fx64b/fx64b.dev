/* Rules for going to a place. */
import { G } from '../core/state'
import type { Place } from '../data/places'
import { COMMON_NAME, DORM_NAME } from '../data/places'

/** Why you cannot go there now, or '' if you can. */
export function placeOpen(p: Place): string {
    if (p.secret && !G.flags[p.secret]) {
        return 'You do not know the way.'
    }
    if (G.flags.away) {
        return 'You are at home for the holidays.'
    }
    if (p.shut) {
        const s = p.shut(G, G.part)
        if (s) {
            return s
        }
    }
    if (p.area === 'village' && G.part >= 2) {
        return 'The last carriages to the castle have gone.'
    }
    return ''
}
/** Going there now breaks the rules (out of bed at night). */
export const rulesBroken = (p: Place) =>
    G.part === 3 && p.night !== 'ok' && !(G.part === 3 && G.flags.nightLesson === p.id)

export const placeName = (p: Place) =>
    p.id === 'common' ? COMMON_NAME[G.house] : p.id === 'dorm' ? DORM_NAME[G.house] : p.name
