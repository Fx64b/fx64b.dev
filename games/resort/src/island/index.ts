// The island module: the fixed resort island and queries on it. No Three.js
// and no DOM.
//
// The island is made by hand (layout.ts) and built by build.ts. It is
// always the same: there is no seed to choose.
import { hashString } from '../course/prng'
import type { HoleConditions, HoleData } from '../shared/hole'
import type { IslandData, IslandHole } from '../shared/island'
import { ISLAND_VERSION, buildIsland } from './build'

export { ISLAND_VERSION }
export { type IslandGround, createIslandGround } from './ground'

let cached: IslandData | null = null

/** The island. Built once, then cached; identical on every device. */
export function generateIsland(): IslandData {
    if (!cached) {
        cached = buildIsland()
    }
    return cached
}

/** Options for one play of an island hole. */
export interface HoleVariant {
    /** Index into IslandHole.pins. */
    pin?: number
    conditions?: Partial<HoleConditions>
}

/** The HoleData for one play of an island hole: the same hole with another
 *  pin and other conditions. */
export function holeVariant(hole: IslandHole, variant: HoleVariant): HoleData {
    const pin = hole.pins[variant.pin ?? 0] ?? hole.hole.pin
    return {
        ...hole.hole,
        pin: { ...pin },
        conditions: { ...hole.hole.conditions, ...variant.conditions },
    }
}

/** Strongest wind of the daily challenge, in m/s (20 km/h). */
const DAILY_MAX_WIND = 5.6

/** The daily challenge: one island hole per day, with its own pin and
 *  wind. `date` is 'YYYY-MM-DD'. Only integer maths, so every device gets
 *  the same hole. */
export function dailyIslandHole(
    island: IslandData,
    date: string
): { hole: IslandHole; data: HoleData } {
    const h = hashString(`resort:daily:${date}`)
    const hole = island.holes[h[0] % island.holes.length]
    const pin = h[1] % hole.pins.length
    // Two draws, and the lower one more often: most days have a light wind.
    const a = (h[2] % 1000) / 1000
    const c = ((h[2] >>> 12) % 1000) / 1000
    const windSpeed = DAILY_MAX_WIND * (0.7 * Math.min(a, c) + 0.3 * a)
    const windDirection = (h[3] % 6283) / 1000 - 3.1415
    return {
        hole,
        data: holeVariant(hole, {
            pin,
            conditions: { windSpeed, windDirection },
        }),
    }
}
