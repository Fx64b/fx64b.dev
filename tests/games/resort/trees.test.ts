import { describe, expect, it } from 'vitest'

import {
    type ClubId,
    type ShotResult,
    createPlaneGround,
    createTreeObstacles,
    defaultEnvironment,
    launchFor,
    simulateShot,
} from '../../../games/resort/src/physics'
import type { Tree, TreeKind } from '../../../games/resort/src/shared/hole'
import { CALM, FAIRWAY, hitClub, putt } from './helpers'

function tree(
    kind: TreeKind,
    x: number,
    z: number,
    height = 14,
    radius = 4
): Tree {
    return { x, z, y: 0, height, radius, kind }
}

/** Hit from (startX, 0) toward +z with trees in the way. */
function shoot(
    club: ClubId,
    trees: Tree[],
    options: { power?: number; aimX?: number; env?: typeof CALM } = {}
): ShotResult {
    return simulateShot(
        {
            start: { x: 0, z: 0 },
            aim: { x: options.aimX ?? 0, z: 1 },
            launch: launchFor(club, options.power ?? 1),
        },
        options.env ?? CALM,
        FAIRWAY,
        { obstacles: createTreeObstacles(trees) }
    )
}

// A full 7 iron is 8 to 10 m up at z = 30: the middle of the canopy of a
// 14 m tree, above the trunk of a broadleaf (5.8 m).
const free = hitClub('iron7')

describe('tree canopy', () => {
    it('mostly stops a ball that goes through the middle', () => {
        const result = shoot('iron7', [tree('broadleaf', 0, 30)])
        expect(result.treeHits.length).toBe(1)
        const hit = result.treeHits[0]
        expect(hit.part).toBe('canopy')
        expect(hit.tree).toBe(0)
        expect(hit.speedIn).toBeGreaterThan(35)
        expect(hit.position.y).toBeGreaterThan(6)
        expect(hit.position.z).toBeGreaterThan(25.5)
        expect(hit.position.z).toBeLessThan(28)
        // It drops under the tree or just behind it.
        expect(result.total).toBeLessThan(45)
        expect(result.total).toBeGreaterThan(26)
        expect(result.total).toBeLessThan(free.total * 0.35)
        expect(result.outcome).toBe('rest')
    })

    it('costs only a little at the edge', () => {
        // The canopy of a 4 m broadleaf reaches 3.68 m from the trunk.
        const clip = shoot('iron7', [tree('broadleaf', 3.4, 30)])
        expect(clip.treeHits.map((h) => h.part)).toEqual(['canopy'])
        expect(clip.carry).toBeLessThan(free.carry - 2)
        expect(clip.carry).toBeGreaterThan(free.carry * 0.85)
        // Deeper in costs more, step by step.
        const carries = [3.4, 3, 2, 1].map(
            (x) => shoot('iron7', [tree('broadleaf', x, 30)]).carry
        )
        for (let i = 1; i < carries.length; i++) {
            expect(carries[i]).toBeLessThan(carries[i - 1])
        }
    })

    it('is more open for a birch than for a broadleaf', () => {
        const birch = shoot('iron7', [tree('birch', 1, 30)])
        const broadleaf = shoot('iron7', [tree('broadleaf', 1, 30)])
        expect(birch.treeHits[0].part).toBe('canopy')
        expect(birch.total).toBeGreaterThan(broadleaf.total + 10)
        expect(birch.total).toBeLessThan(free.total * 0.7)
    })

    it('has the shape of a cone for a pine', () => {
        // 9 m up the cone of this pine is about 1.9 m wide.
        const beside = shoot('iron7', [tree('pine', 2.2, 30)])
        expect(beside.treeHits).toEqual([])
        expect(beside.rest).toEqual(free.rest)
        const inside = shoot('iron7', [tree('pine', 1, 30)])
        expect(inside.treeHits[0].part).toBe('canopy')
        expect(inside.total).toBeLessThan(free.total * 0.7)
        // Through the middle the ball also finds the trunk.
        const middle = shoot('iron7', [tree('pine', 0, 30)])
        expect(middle.treeHits.map((h) => h.part)).toEqual(['canopy', 'trunk'])
        expect(middle.total).toBeLessThan(32)
    })

    it('damps the spin and turns the ball a little', () => {
        const result = shoot('iron7', [tree('broadleaf', 2, 30)])
        // No wind, so only the tree can move the ball off the line.
        expect(Math.abs(result.rest.x)).toBeGreaterThan(0.05)
        expect(Math.abs(result.rest.x)).toBeLessThan(15)
    })
})

describe('palm', () => {
    // The contract of shared/hole.ts: a thin trunk to 0.9 H (radius 0.03 H
    // at the base) and a flat crown of fronds from 0.8 H to 1.04 H with
    // the canopy radius, half as dense as a broadleaf canopy.
    it('lets a ball pass under the crown', () => {
        // A 7 iron is 8 to 10 m up at z = 30. The crown of a 14 m palm
        // starts at 11.2 m; 2 m beside the trunk there is only air.
        const result = shoot('iron7', [tree('palm', 2, 30, 14, 3)])
        expect(result.treeHits).toEqual([])
        expect(result.carry).toBeCloseTo(free.carry, 6)
    })

    it('has a thin trunk', () => {
        const hit = shoot('iron7', [tree('palm', 0, 30, 14, 3)])
        expect(hit.treeHits.some((h) => h.part === 'trunk')).toBe(true)
        // The trunk is 0.42 m thick at the ground and thinner above: a
        // ball 0.5 m beside it does not touch it.
        const miss = shoot('iron7', [tree('palm', 0.5, 30, 14, 3)])
        expect(miss.treeHits).toEqual([])
    })

    it('has a crown that is thinner than a broadleaf canopy', () => {
        // A 10 m palm: the crown is from 8 m to 10.4 m, in the way of the
        // ball, and 1.5 m beside the trunk.
        const palm = shoot('iron7', [tree('palm', 1.5, 30, 10, 3)])
        expect(palm.treeHits.length).toBe(1)
        expect(palm.treeHits[0].part).toBe('canopy')
        expect(palm.treeHits[0].position.y).toBeGreaterThan(7)
        expect(palm.treeHits[0].position.y).toBeLessThan(10.5)
        expect(palm.total).toBeLessThan(free.total - 5)
        const leaf = shoot('iron7', [tree('broadleaf', 1.5, 30, 14, 4)])
        expect(palm.total).toBeGreaterThan(leaf.total + 10)
    })
})

describe('tree trunk', () => {
    it('bounces a low ball back', () => {
        // A driver is 4 m up at z = 20, below the top of the trunk.
        const result = shoot('driver', [tree('broadleaf', 0, 20)])
        const trunk = result.treeHits.find((h) => h.part === 'trunk')!
        expect(trunk).toBeDefined()
        expect(trunk.speedIn).toBeGreaterThan(30)
        expect(trunk.position.z).toBeGreaterThan(19.5)
        expect(trunk.position.z).toBeLessThan(20)
        expect(trunk.position.y).toBeGreaterThan(3)
        // The ball comes back toward the tee and stays near the tree.
        expect(result.rest.z).toBeLessThan(19.5)
        expect(result.rest.z).toBeGreaterThan(-25)
        expect(result.landing!.position.z).toBeLessThan(19.5)
        // The path has the hit point in it.
        expect(
            result.samples.some(
                (s) => s.t === trunk.t && s.z === trunk.position.z
            )
        ).toBe(true)
        for (let i = 1; i < result.samples.length; i++) {
            expect(result.samples[i].t).toBeGreaterThan(result.samples[i - 1].t)
        }
    })

    it('bends the path on a graze', () => {
        // The trunk is about 0.2 m thick at that height.
        const graze = shoot('driver', [tree('broadleaf', 0.2, 20)])
        expect(graze.treeHits.some((h) => h.part === 'trunk')).toBe(true)
        // The tree is on the +x side, so the ball goes to -x and on.
        expect(graze.rest.x).toBeLessThan(-3)
        expect(graze.rest.z).toBeGreaterThan(40)
    })

    it('stops a rolling ball', () => {
        const green = createPlaneGround({ surface: 'green' })
        const options = {
            obstacles: createTreeObstacles([tree('broadleaf', 0.05, 5)]),
        }
        const shot = {
            start: { x: 0, z: 0 },
            aim: { x: 0, z: 1 },
            launch: putt(4),
        }
        const result = simulateShot(shot, CALM, green, options)
        expect(result.treeHits.length).toBe(1)
        expect(result.treeHits[0].part).toBe('trunk')
        expect(result.treeHits[0].position.y).toBe(0)
        expect(result.treeHits[0].speedIn).toBeGreaterThan(2)
        expect(result.treeHits[0].speedIn).toBeLessThan(4)
        // It never gets past the trunk.
        for (const s of result.samples) {
            expect(s.z).toBeLessThan(5)
        }
        expect(result.rest.z).toBeLessThan(4.7)
        const open = simulateShot(shot, CALM, green)
        expect(open.rest.z).toBeGreaterThan(10)
    })

    it('lets a rolling ball pass under the canopy', () => {
        const green = createPlaneGround({ surface: 'green' })
        const shot = {
            start: { x: 0, z: 0 },
            aim: { x: 0, z: 1 },
            launch: putt(4),
        }
        const result = simulateShot(shot, CALM, green, {
            obstacles: createTreeObstacles([tree('broadleaf', 1.5, 5)]),
        })
        expect(result.treeHits).toEqual([])
        expect(result.rest).toEqual(simulateShot(shot, CALM, green).rest)
    })
})

describe('trees that are not in the way', () => {
    it('changes nothing above or beside the trees', () => {
        const trees = [
            // Beside the line.
            tree('broadleaf', 6, 30),
            tree('pine', -4, 60),
            // Under the top of the flight (26 m): a 12 m tree at 70 m.
            tree('broadleaf', 0, 70, 12, 4),
            // Behind the tee and far past the ball.
            tree('birch', 0, -8),
            tree('broadleaf', 0, 260),
        ]
        const result = shoot('iron7', trees)
        expect(result.treeHits).toEqual([])
        expect(result).toEqual(free)
    })

    it('accepts an empty tree list', () => {
        const set = createTreeObstacles([])
        expect(set.count).toBe(0)
        expect(shoot('iron7', [])).toEqual(free)
    })

    it('reports no hits without obstacles', () => {
        expect(free.treeHits).toEqual([])
    })
})

// A wood on both sides of a 36 m wide corridor, like a real hole.
function forest(count: number): Tree[] {
    const trees: Tree[] = []
    let seed = 1
    const next = () => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
    }
    const kinds: TreeKind[] = ['broadleaf', 'birch', 'pine']
    while (trees.length < count) {
        const x = (next() - 0.5) * 180
        const z = next() * 420 - 40
        const height = 9 + next() * 9
        const radius = 2 + next() * 3
        if (Math.abs(x) > 18) {
            trees.push(tree(kinds[trees.length % 3], x, z, height, radius))
        }
    }
    return trees
}

describe('a forest', () => {
    const trees = forest(500)
    const set = createTreeObstacles(trees)
    const env = defaultEnvironment({ wind: { x: 3, z: -2 } })
    const drive = (aimX: number, obstacles = set) =>
        simulateShot(
            {
                start: { x: 0, z: 0 },
                aim: { x: aimX, z: 1 },
                launch: launchFor('driver', 1),
            },
            env,
            FAIRWAY,
            { obstacles }
        )

    it('is deterministic', () => {
        const a = drive(0.3)
        const b = drive(0.3)
        expect(a.treeHits.length).toBeGreaterThan(0)
        expect(b).toEqual(a)
        expect(JSON.stringify(b)).toBe(JSON.stringify(a))
        // Also with a new set, and after other shots in between.
        drive(-0.4)
        drive(0)
        expect(drive(0.3, createTreeObstacles(trees))).toEqual(a)
    })

    it('leaves a shot down the middle alone', () => {
        const withTrees = drive(0)
        const without = simulateShot(
            {
                start: { x: 0, z: 0 },
                aim: { x: 0, z: 1 },
                launch: launchFor('driver', 1),
            },
            env,
            FAIRWAY
        )
        expect(withTrees).toEqual(without)
    })

    it('keeps a wild shot in the trees', () => {
        const wild = drive(0.5)
        expect(wild.treeHits.length).toBeGreaterThan(0)
        expect(wild.total).toBeLessThan(drive(0).total - 20)
        // Every hit names a real tree near the ball.
        for (const h of wild.treeHits) {
            const t = trees[h.tree]
            expect(
                Math.hypot(h.position.x - t.x, h.position.z - t.z)
            ).toBeLessThan(t.radius + 0.5)
        }
    })

    it('stays fast', () => {
        // Loose limits and the median, so that a busy CI machine passes.
        // Typical: 1 ms to build the grid and under 1 ms for a shot.
        const t0 = performance.now()
        createTreeObstacles(trees)
        expect(performance.now() - t0).toBeLessThan(200)
        for (let i = 0; i < 30; i++) {
            drive(0.3)
        }
        const times: number[] = []
        for (let i = 0; i < 61; i++) {
            // Shots down the middle and into the trees on both sides.
            const t1 = performance.now()
            drive(((i % 7) - 3) * 0.12)
            times.push(performance.now() - t1)
        }
        times.sort((a, b) => a - b)
        expect(times[30]).toBeLessThan(5)
    })
})
