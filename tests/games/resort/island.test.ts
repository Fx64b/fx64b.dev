import { describe, expect, it } from 'vitest'

import {
    createIslandGround,
    dailyIslandHole,
    generateIsland,
} from '../../../games/resort/src/island'

describe('island', () => {
    it('has nine numbered holes and a spawn point on land', () => {
        const island = generateIsland()
        expect(island.holes.map((h) => h.number)).toEqual([
            1, 2, 3, 4, 5, 6, 7, 8, 9,
        ])
        const ground = createIslandGround(island)
        const s = island.spawn.position
        expect(ground.walkHeight(s.x, s.z)).not.toBeNull()
    })

    it('picks the same daily hole for the same date', () => {
        const island = generateIsland()
        const a = dailyIslandHole(island, '2026-12-01')
        const b = dailyIslandHole(island, '2026-12-01')
        expect(a.hole.number).toBe(b.hole.number)
        expect(a.data.pin).toEqual(b.data.pin)
    })
})
