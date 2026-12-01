// The golfers of the island: real shots with the physics, finished holes,
// manners (they wait for a clear line) and the hole of the player.
import { describe, expect, it, vi } from 'vitest'

import { POSE, createLife } from '../../../games/resort/src/game/life'
import {
    inLineOfPlay,
    planShot,
} from '../../../games/resort/src/game/life/golfers'
import { holeLineDistance } from '../../../games/resort/src/game/places'
import {
    createRound,
    distanceToPin,
    playShot,
} from '../../../games/resort/src/game/round'
import { createWalkWorld } from '../../../games/resort/src/game/walk'
import {
    createIslandGround,
    generateIsland,
    holeVariant,
} from '../../../games/resort/src/island'
import { nominalCarry } from '../../../games/resort/src/physics'

// The real island takes a few seconds to build, and golf takes time.
vi.setConfig({ testTimeout: 120_000 })

function setup(groups: number[], citizens = 0) {
    const island = generateIsland()
    const ground = createIslandGround(island)
    const world = createWalkWorld(island, ground)
    const life = createLife({
        island,
        ground,
        obstacles: world.obstacles,
        citizens,
        groups,
        seed: 5,
    })
    return { island, ground, life }
}

function run(
    life: ReturnType<typeof setup>['life'],
    seconds: number,
    player: Parameters<typeof life.update>[1] = null,
    each?: () => void
): void {
    const dt = 1 / 20
    for (let t = 0; t < seconds; t += dt) {
        life.update(dt, player)
        each?.()
    }
}

describe('line of play', () => {
    it('is a narrow cone in front of the ball', () => {
        // A shot from the origin along +x, about 150 m.
        expect(inLineOfPlay(0, 0, 0, 150, false, 60, 0)).toBe(true)
        expect(inLineOfPlay(0, 0, 0, 150, false, 60, 9)).toBe(true)
        expect(inLineOfPlay(0, 0, 0, 150, false, 60, 30)).toBe(false)
        expect(inLineOfPlay(0, 0, 0, 150, false, 170, 5)).toBe(true)
        expect(inLineOfPlay(0, 0, 0, 150, false, 220, 0)).toBe(false)
        // Behind and beside the golfer is safe.
        expect(inLineOfPlay(0, 0, 0, 150, false, -3, 1)).toBe(false)
        expect(inLineOfPlay(0, 0, 0, 150, false, 0.5, 3)).toBe(false)
        // The same in another direction.
        const a = 2.1
        expect(
            inLineOfPlay(
                5,
                5,
                a,
                100,
                false,
                5 + Math.cos(a) * 50,
                5 + Math.sin(a) * 50
            )
        ).toBe(true)
    })

    it('is a thin strip for a putt', () => {
        expect(inLineOfPlay(0, 0, 0, 6, true, 3, 0.3)).toBe(true)
        expect(inLineOfPlay(0, 0, 0, 6, true, 3, 1.5)).toBe(false)
        expect(inLineOfPlay(0, 0, 0, 6, true, 12, 0)).toBe(false)
    })
})

describe('the caddie of the golfers', () => {
    it('plans valid shots that bring the ball to the green', () => {
        const island = generateIsland()
        for (const hole of island.holes) {
            const round = createRound(holeVariant(hole, {}), {
                targets: hole.targets ?? [],
            })
            // With no error in power or aim: a clean round of the plan.
            let guard = 0
            while (!round.done && round.lie !== 'green' && guard++ < 9) {
                const plan = planShot(round)
                expect(plan.power).toBeGreaterThan(0.03)
                expect(plan.power).toBeLessThanOrEqual(1)
                expect(Number.isFinite(plan.aim)).toBe(true)
                if (plan.club !== 'putter') {
                    expect(plan.range).toBeLessThanOrEqual(
                        nominalCarry(plan.club) * 1.06
                    )
                }
                playShot(round, plan)
            }
            // On or beside the green in a few shots more than par.
            expect(round.stats.strokes).toBeLessThanOrEqual(hole.hole.par + 5)
            expect(distanceToPin(round)).toBeLessThan(45)
        }
    })

    it('putts close from a few metres', () => {
        const island = generateIsland()
        const hole = island.holes[0]
        const round = createRound(holeVariant(hole, {}))
        const pin = round.hole.pin
        round.ball = {
            x: pin.x + 4,
            y: round.ground.height(pin.x + 4, pin.z + 1),
            z: pin.z + 1,
        }
        round.lie = round.ground.surface(round.ball.x, round.ball.z)
        expect(round.lie).toBe('green')
        const plan = planShot(round)
        expect(plan.club).toBe('putter')
        playShot(round, plan)
        expect(round.holed || distanceToPin(round) < 1.6).toBe(true)
    })
})

describe('golfer groups', () => {
    it('play real shots, finish holes and go to the next tee', () => {
        const { island, ground, life } = setup([2, 3])
        const groups = life.golfers.groups
        const startHoles = groups.map((g) => g.hole)
        const posesSeen = new Set<number>()
        let frames = 0
        let ballFlew = false
        run(life, 30 * 60, null, () => {
            if (++frames % 20 !== 0) {
                return
            }
            for (const g of life.golfers.list) {
                // On walkable ground, at a walking speed.
                expect(ground.walkHeight(g.p.x, g.p.z)).not.toBeNull()
                expect(g.p.speed).toBeLessThan(2.2)
                posesSeen.add(g.p.pose)
                expect(Number.isFinite(g.ball.x + g.ball.y + g.ball.z)).toBe(
                    true
                )
                if (g.ball.flying && g.ball.shown) {
                    ballFlew = true
                }
            }
        })
        expect(ballFlew).toBe(true)
        for (const pose of [POSE.walk, POSE.address, POSE.swing, POSE.putt]) {
            expect(posesSeen.has(pose)).toBe(true)
        }
        expect(posesSeen.has(POSE.pickup)).toBe(true)
        groups.forEach((group, i) => {
            expect(group.shots).toBeGreaterThan(12)
            // The group is on a later hole now.
            expect(group.hole).not.toBe(startHoles[i])
            for (const g of group.members) {
                expect(g.holesPlayed).toBeGreaterThanOrEqual(2)
                // Most holes end in the cup (or with a given putt).
                expect(g.holesHoled).toBeGreaterThanOrEqual(1)
            }
        })
        // In order: hole 1, then hole 2, and so on.
        const first = groups[0]
        expect(
            (first.hole - startHoles[0] + island.holes.length) % 9
        ).toBeLessThan(6)
    })

    it('wait while the player stands in the line of play', () => {
        const { island, life } = setup([2])
        const group = life.golfers.groups[0]
        const hole = island.holes[group.hole]
        const tee = hole.hole.tee
        // The player stands on the line of the first shot, 70 m out.
        run(life, 20)
        const hitter = group.hitter
        expect(hitter).not.toBeNull()
        const plan = hitter!.plan!
        const player = {
            x: tee.x + Math.cos(plan.aim) * 70,
            z: tee.z + Math.sin(plan.aim) * 70,
            yaw: 0,
            mode: 'walk' as const,
        }
        const before = group.shots
        run(life, 60, player)
        expect(group.shots).toBe(before)
        expect(life.golfers.list.every((g) => !g.ball.flying)).toBe(true)
        expect(group.members[0].p.doing).toBe('golf-wait')
        // The player steps far to the side: now they play.
        player.x = tee.x - Math.cos(plan.aim) * 20
        player.z = tee.z - Math.sin(plan.aim) * 20
        run(life, 25, player)
        expect(group.shots).toBeGreaterThan(before)
    })

    it('wait for another person in the line, and give the hole up in the end', () => {
        const { island, life } = setup([1, 1])
        const [a, b] = life.golfers.groups
        // Put the golfer of the second group on the first fairway.
        const hole = island.holes[a.hole]
        const plan = planShot(
            createRound(holeVariant(hole, {}), { targets: hole.targets ?? [] })
        )
        const other = b.members[0]
        const stand = () => {
            const p = other.p as { x: number; z: number }
            p.x = hole.hole.tee.x + Math.cos(plan.aim) * 90
            p.z = hole.hole.tee.z + Math.sin(plan.aim) * 90
        }
        const dt = 1 / 20
        for (let t = 0; t < 50; t += dt) {
            stand()
            life.update(dt, null)
        }
        expect(a.shots).toBe(0)
        // The line does not clear: after a while the group walks on.
        for (let t = 0; t < 60; t += dt) {
            stand()
            life.update(dt, null)
        }
        expect(a.shots).toBe(0)
        expect(a.skipped).toBe(1)
        expect(a.hole).not.toBe(island.holes.indexOf(hole))
    })

    it('keep off the hole that the player plays', () => {
        const { island, life } = setup([3, 2])
        const [a, b] = life.golfers.groups
        run(life, 60)
        const hole = a.hole
        expect(a.phase).toBe('play')
        life.setPlayerHole(hole)
        // At once on the next tee, with no ball in play.
        expect(a.hole).toBe((hole + 1) % 9)
        const next = island.holes[a.hole]
        for (const g of a.members) {
            expect(g.ball.shown).toBe(false)
            expect(
                Math.hypot(g.p.x - next.hole.tee.x, g.p.z - next.hole.tee.z)
            ).toBeLessThan(12)
        }
        // Nobody of any group comes back to that hole while it is taken.
        const taken = island.holes[hole]
        const tee = taken.hole.tee
        let frames = 0
        run(life, 25 * 60, { x: tee.x, z: tee.z, yaw: 0, mode: 'golf' }, () => {
            if (++frames % 40 !== 0) {
                return
            }
            for (const group of [a, b]) {
                expect(group.hole).not.toBe(hole)
                if (group.phase !== 'play') {
                    continue
                }
                for (const g of group.members) {
                    // In play on another hole: not on the tee of this one.
                    expect(
                        Math.hypot(g.p.x - tee.x, g.p.z - tee.z)
                    ).toBeGreaterThan(8)
                }
            }
        })
        expect(holeLineDistance(taken, tee.x, tee.z)).toBeLessThan(1)
        // The hole is free again: groups may play it.
        life.setPlayerHole(-1)
    })

    it('say "Fore!" only when a ball flies toward the player', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        let fore = 0
        let shots = 0
        const life = createLife({
            island,
            ground,
            citizens: 0,
            groups: [2],
            seed: 9,
            sound: {
                setCrowd: () => {},
                laugh: () => {},
                shot: () => shots++,
                fore: () => fore++,
            },
        })
        // The player watches from behind the tee: shots sound, no "Fore!".
        const hole = island.holes[life.golfers.groups[0].hole]
        const a = hole.teeBox.heading
        const player = {
            x: hole.hole.tee.x - Math.cos(a) * 25,
            z: hole.hole.tee.z - Math.sin(a) * 25,
            yaw: a,
            mode: 'walk' as const,
        }
        run(life, 90, player)
        expect(shots).toBeGreaterThanOrEqual(2)
        expect(fore).toBe(0)
    })
})
