// The island life: the walking network, the citizens, the talk with the
// player, the lines and the sounds. The golfers are in life-golf.test.ts.
import { describe, expect, it, vi } from 'vitest'

import {
    CROWD_MAX,
    createLifeSound,
    crowdGain,
    shotGain,
} from '../../../games/resort/src/audio/life'
import {
    type InteractContext,
    PRIORITY,
    createInteractions,
} from '../../../games/resort/src/game/interact'
import {
    GESTURE,
    type LifeSoundSink,
    POSE,
    TALK_RANGE,
    createLife,
    createLifeNet,
    lifeRandom,
} from '../../../games/resort/src/game/life'
import {
    LINES,
    NO_REPEAT,
    compassPoint,
    createLinePicker,
    wayText,
} from '../../../games/resort/src/game/life/lines'
import { makeLook } from '../../../games/resort/src/game/life/looks'
import { createWalkWorld } from '../../../games/resort/src/game/walk'
import {
    createIslandGround,
    generateIsland,
} from '../../../games/resort/src/island'
import type { IslandData } from '../../../games/resort/src/shared/island'
import { testGround, testIsland } from './islandFixture'

// The real island takes a few seconds to build.
vi.setConfig({ testTimeout: 60_000 })

/** The test island with two paths that cross, benches and a market. */
function lifeIsland(): IslandData {
    const island = testIsland()
    island.paths = [
        {
            kind: 'stone',
            width: 4,
            points: [
                { x: -120, z: -60 },
                { x: 120, z: -60 },
            ],
        },
        {
            kind: 'sand',
            width: 3,
            points: [
                { x: 0, z: -140 },
                { x: 0, z: 120 },
            ],
        },
    ]
    const prop = (kind: 'bench' | 'stall' | 'lounger', x: number, z: number) =>
        island.props.push({
            kind,
            x,
            z,
            y: 2,
            rotation: 0,
            scale: 1,
            variant: 0.3,
        })
    prop('bench', -110, -57)
    prop('bench', 110, -57)
    prop('bench', 4, 110)
    prop('stall', 30, -55)
    prop('lounger', -4, -135)
    prop('lounger', -60, -56)
    // No golf here: the citizens have the whole island.
    island.holes = []
    return island
}

function context(
    x: number,
    z: number,
    yaw: number,
    riding: string | null = null
): InteractContext {
    return { x, y: 0, z, yaw, riding, isCurrent: () => false }
}

describe('life network', () => {
    it('derives a network from the paths and joins them', () => {
        const island = lifeIsland()
        const net = createLifeNet(island, testGround())
        expect(net.fromIsland).toBe(false)
        expect(net.nodeCount).toBeGreaterThan(30)
        const a = net.nearestNode(-120, -60)
        const b = net.nearestNode(0, 120)
        expect(a).toBeGreaterThanOrEqual(0)
        expect(b).toBeGreaterThanOrEqual(0)
        const route: number[] = []
        const length = net.route(a, b, route)
        // Along the first path to the crossing, then down the second.
        expect(length).toBeGreaterThan(290)
        expect(length).toBeLessThan(330)
        expect(route[0]).toBe(a)
        expect(route[route.length - 1]).toBe(b)
        for (let i = 1; i < route.length; i++) {
            expect(
                net.walkable(
                    net.nx[route[i - 1]],
                    net.nz[route[i - 1]],
                    net.nx[route[i]],
                    net.nz[route[i]]
                )
            ).toBe(true)
        }
    })

    it('uses the network of the island and drops edges through walls', () => {
        const island = lifeIsland()
        // The house of the test island is at (15, -12).
        island.nav = {
            nodes: [
                { x: -20, y: 2, z: -12 },
                { x: 50, y: 2, z: -12 },
                { x: -20, y: 2, z: 30 },
                { x: 50, y: 2, z: 30 },
            ],
            edges: [
                [0, 1],
                [0, 2],
                [2, 3],
                [3, 1],
            ],
        }
        const ground = createIslandGround(island)
        const net = createLifeNet(island, ground)
        expect(net.fromIsland).toBe(true)
        expect(net.droppedEdges).toBe(1)
        const route: number[] = []
        expect(net.route(0, 1, route)).toBeGreaterThan(100)
        expect(route).toEqual([0, 2, 3, 1])
    })

    it('makes spots from benches, stalls and loungers', () => {
        const net = createLifeNet(lifeIsland(), testGround())
        const kinds = new Set(net.spots.map((s) => s.kind))
        expect(kinds.has('bench')).toBe(true)
        expect(kinds.has('market')).toBe(true)
        expect(kinds.has('beach')).toBe(true)
        expect(kinds.has('fishing')).toBe(true)
        for (const s of net.spots) {
            expect(testGround().walkHeight(s.x, s.z)).not.toBeNull()
            expect(s.node).toBeGreaterThanOrEqual(0)
        }
    })

    it('reads the real island: one connected network with spots', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        const net = createLifeNet(island, ground)
        expect(net.nodeCount).toBeGreaterThan(100)
        expect(net.spots.length).toBeGreaterThan(40)
        // Nearly all nodes are in one part, so people can go everywhere.
        const sizes = new Map<number, number>()
        for (let i = 0; i < net.nodeCount; i++) {
            sizes.set(net.part[i], (sizes.get(net.part[i]) ?? 0) + 1)
        }
        const largest = Math.max(...sizes.values())
        expect(largest / net.nodeCount).toBeGreaterThan(0.9)
    })
})

describe('citizens', () => {
    it('walk along the network to spots and stay on walkable ground', () => {
        const island = lifeIsland()
        const ground = testGround()
        const life = createLife({ island, ground, citizens: 14, groups: [] })
        const net = life.net
        const posesSeen = new Set<number>()
        let walkSamples = 0
        let offPath = 0
        const walked = life.people.map(() => 0)
        const last = life.people.map((p) => ({ x: p.x, z: p.z }))
        for (let f = 0; f < 20 * 60 * 12; f++) {
            life.update(1 / 20, null)
            life.people.forEach((p, i) => {
                walked[i] += Math.hypot(p.x - last[i].x, p.z - last[i].z)
                last[i].x = p.x
                last[i].z = p.z
            })
            if (f % 20 !== 0) {
                continue
            }
            for (const c of life.citizens.list) {
                const p = c.p
                expect(ground.walkHeight(p.x, p.z)).not.toBeNull()
                expect(Number.isFinite(p.x + p.z + p.heading)).toBe(true)
                posesSeen.add(p.pose)
                // state 1: on the network.
                if (c.state === 1) {
                    walkSamples++
                    const n = net.nearestNode(p.x, p.z, 30)
                    if (
                        n < 0 ||
                        Math.hypot(net.nx[n] - p.x, net.nz[n] - p.z) > 8
                    ) {
                        offPath++
                    }
                    // A natural speed.
                    expect(p.speed).toBeLessThan(3.4)
                }
            }
        }
        expect(walkSamples).toBeGreaterThan(200)
        expect(offPath).toBe(0)
        expect(posesSeen.has(POSE.walk)).toBe(true)
        expect(posesSeen.has(POSE.sit)).toBe(true)
        expect(posesSeen.has(POSE.browse)).toBe(true)
        // Everybody goes somewhere, and nobody runs a marathon.
        for (const d of walked) {
            expect(d).toBeGreaterThan(20)
            expect(d).toBeLessThan(12 * 60 * 3.2)
        }
    })

    it('walk at natural speeds', () => {
        const life = createLife({
            island: lifeIsland(),
            ground: testGround(),
            citizens: 20,
            groups: [],
        })
        for (const c of life.citizens.list) {
            if (c.p.jog) {
                expect(c.pace).toBeGreaterThan(2.2)
            } else {
                expect(c.pace).toBeGreaterThanOrEqual(1.1)
                expect(c.pace).toBeLessThanOrEqual(1.5)
            }
        }
    })

    it('step aside for the player and for a cart', () => {
        const island = lifeIsland()
        const ground = testGround()
        const life = createLife({ island, ground, citizens: 16, groups: [] })
        // The player stands on the crossing of the two paths.
        const player = { x: 0, z: -60, yaw: 0, mode: 'walk' as const }
        let nearest = Infinity
        let passed = 0
        for (let f = 0; f < 30 * 60 * 10; f++) {
            life.update(1 / 30, player)
            for (const c of life.citizens.list) {
                const d = Math.hypot(c.p.x - player.x, c.p.z - player.z)
                // Only people who walk by; the talk test covers the rest.
                if (c.state === 1) {
                    nearest = Math.min(nearest, d)
                    if (d < 6) {
                        passed++
                    }
                }
            }
        }
        expect(passed).toBeGreaterThan(10)
        expect(nearest).toBeGreaterThan(0.6)

        // A cart drives along the first path: nobody stays in its way.
        const cart = { pose: { x: -100, z: -60, heading: 0 }, speed: 6 }
        let hit = 0
        for (let f = 0; f < 30 * 30; f++) {
            cart.pose.x += cart.speed / 30
            life.update(1 / 30, null, [cart])
            for (const p of life.people) {
                if (
                    p.pose !== POSE.sit &&
                    p.pose !== POSE.lie &&
                    Math.hypot(p.x - cart.pose.x, p.z - cart.pose.z) < 0.9
                ) {
                    hit++
                }
            }
        }
        expect(hit).toBe(0)
    })

    it('keeps the update cheap for people far away', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        const world = createWalkWorld(island, ground)
        const life = createLife({ island, ground, obstacles: world.obstacles })
        const player = { x: 640, z: 410, yaw: 0, mode: 'walk' as const }
        // Warm up, then time one minute of frames.
        for (let f = 0; f < 600; f++) {
            life.update(1 / 60, player)
        }
        const t0 = performance.now()
        for (let f = 0; f < 3600; f++) {
            life.update(1 / 60, player)
        }
        const perFrame = (performance.now() - t0) / 3600
        // Far under one millisecond on a desktop; the limit is loose for
        // slow test machines.
        expect(perFrame).toBeLessThan(1.5)
        for (const p of life.people) {
            expect(ground.walkHeight(p.x, p.z)).not.toBeNull()
        }
    })
})

describe('talk', () => {
    function setup() {
        const island = lifeIsland()
        const ground = testGround()
        const life = createLife({ island, ground, citizens: 10, groups: [] })
        for (let f = 0; f < 200; f++) {
            life.update(1 / 20, null)
        }
        return life
    }

    it('offers "Talk" for a person in front of the player', () => {
        const life = setup()
        const p = life.people[0]
        // Two metres away, and the view is toward the person.
        const ctx = context(p.x - 2, p.z, 0)
        const prompt = life.provider(ctx)
        expect(prompt).not.toBeNull()
        expect(prompt?.action).toBe('Talk')
        expect(prompt?.priority).toBe(PRIORITY.talk)
        expect(prompt?.title.length).toBeGreaterThan(3)
        expect(prompt?.distance).toBeLessThanOrEqual(TALK_RANGE)
        expect(prompt?.id).toMatch(/^talk:\d+$/)
        // Not with the back to the person, not from far, not from a cart.
        expect(life.provider(context(p.x - 2, p.z, Math.PI))?.id).not.toBe(
            prompt?.id
        )
        const far = life.provider(context(p.x - 2, p.z + 400, 0))
        expect(far).toBeNull()
        expect(life.provider(context(p.x - 2, p.z, 0, 'cart'))).toBeNull()
    })

    it('works as a provider of the interaction system', () => {
        const life = setup()
        const interactions = createInteractions()
        interactions.register(life.provider)
        const p = life.people[3]
        const shown = interactions.update({
            x: p.x,
            y: 0,
            z: p.z - 1.8,
            yaw: Math.PI / 2,
            riding: null,
        })
        expect(shown?.action).toBe('Talk')
        shown?.run()
        expect(life.speech).not.toBeNull()
        // While the person speaks, the bubble shows and the card does not.
        const during = interactions.update({
            x: p.x,
            y: 0,
            z: p.z - 1.8,
            yaw: Math.PI / 2,
            riding: null,
        })
        expect(during).toBeNull()
    })

    it('makes the person stop, turn to the player and speak', () => {
        const life = setup()
        const walker = life.citizens.list.find((c) => c.state === 1)
        expect(walker).toBeDefined()
        const p = walker!.p
        const player = {
            x: p.x + 2,
            z: p.z + 0.5,
            yaw: Math.PI,
            mode: 'walk' as const,
        }
        life.update(1 / 30, player)
        const prompt = life.provider(context(player.x, player.z, Math.PI))
        expect(prompt).not.toBeNull()
        prompt?.run()
        const speech = life.speech
        expect(speech).not.toBeNull()
        const who = life.people[speech!.person]
        expect(speech!.lines.length).toBeGreaterThanOrEqual(1)
        expect(speech!.lines.length).toBeLessThanOrEqual(2)
        expect(who.gesture).toBe(GESTURE.talk)
        const at = { x: who.x, z: who.z }
        for (let f = 0; f < 45; f++) {
            life.update(1 / 30, player)
        }
        // The person stayed and looks at the player.
        expect(Math.hypot(who.x - at.x, who.z - at.z)).toBeLessThan(0.05)
        expect(who.looking).toBe(true)
        if (who.pose === POSE.stand) {
            const want = Math.atan2(player.z - who.z, player.x - who.x)
            const off = Math.abs(
                Math.atan2(
                    Math.sin(want - who.heading),
                    Math.cos(want - who.heading)
                )
            )
            expect(off).toBeLessThan(0.3)
        }
        // The bubble closes after a while, and the person goes on.
        for (let f = 0; f < 30 * 20; f++) {
            life.update(1 / 30, player)
        }
        expect(life.speech).toBeNull()
        expect(who.gesture).toBe(GESTURE.none)
    })

    it('ends the talk when the player walks away', () => {
        const life = setup()
        const p = life.people[1]
        const player = {
            x: p.x + 2,
            z: p.z,
            yaw: Math.PI,
            mode: 'walk' as const,
        }
        life.update(1 / 30, player)
        expect(life.talk(p.index)).not.toBeNull()
        player.x += 30
        life.update(1 / 30, player)
        expect(life.speech).toBeNull()
    })
})

describe('lines', () => {
    it('has 60 to 120 short lines', () => {
        expect(LINES.length).toBeGreaterThanOrEqual(60)
        expect(LINES.length).toBeLessThanOrEqual(120)
        const texts = new Set<string>()
        for (const l of LINES) {
            expect(l.text.length).toBeGreaterThan(10)
            expect(l.text.length).toBeLessThanOrEqual(96)
            expect(texts.has(l.text)).toBe(false)
            texts.add(l.text)
            if (l.hint) {
                expect(l.text).toContain('{where}')
            }
        }
    })

    it('does not repeat a line soon', () => {
        const picker = createLinePicker(lifeRandom(7))
        const hints = new Map([
            ['jetski' as const, 'a short walk to the east'],
            ['plane' as const, 'to the north, near the Harbor'],
            ['archery' as const, 'just over there'],
        ])
        const recent: number[] = []
        for (let k = 0; k < 400; k++) {
            const role = (['guest', 'local', 'staff', 'child'] as const)[k % 4]
            const doing = ['walk', 'bench', 'cafe', 'fishing', 'market'][k % 5]
            const lines = picker.pick(
                { role, doing, near: 'harbor', hints, hole: k % 3 ? 0 : 4 },
                k % 9
            )
            expect(lines.length).toBeGreaterThanOrEqual(1)
            expect(lines.length).toBeLessThanOrEqual(2)
            for (const text of lines) {
                expect(text).not.toContain('{where}')
            }
            for (const i of picker.last) {
                // Not among the last lines that were said.
                expect(recent.slice(-8).includes(i)).toBe(false)
                recent.push(i)
            }
        }
        expect(NO_REPEAT).toBeGreaterThanOrEqual(8)
        // A good part of all lines came up.
        expect(new Set(recent).size).toBeGreaterThan(45)
    })

    it('gives golfers their own lines and golf tips', () => {
        const picker = createLinePicker(lifeRandom(3))
        const seen = new Set<string>()
        for (let k = 0; k < 60; k++) {
            for (const text of picker.pick(
                {
                    role: 'golfer',
                    doing: 'golf-green',
                    near: '',
                    hints: new Map(),
                    hole: 3,
                },
                k % 4
            )) {
                seen.add(text)
            }
        }
        expect([...seen].some((t) => t.includes('on the green'))).toBe(true)
        expect([...seen].some((t) => /Rock|third/.test(t))).toBe(true)
        // No town talk on the course.
        expect([...seen].some((t) => t.includes('bench'))).toBe(false)
    })

    it('names the way to a place', () => {
        // North is -z, east is +x.
        expect(compassPoint(0, 0, 0, -10)).toBe('north')
        expect(compassPoint(0, 0, 10, 0)).toBe('east')
        expect(compassPoint(0, 0, -10, 10)).toBe('south-west')
        expect(wayText(0, 0, 10, 10, '')).toBe('just over there')
        expect(wayText(0, 0, 100, 0, '')).toBe('a short walk to the east')
        expect(wayText(0, 0, 0, -500, 'near the Harbor')).toBe(
            'to the north, near the Harbor'
        )
    })

    it('tells the way to the vehicles and the range of the island', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        const life = createLife({ island, ground, citizens: 12, groups: [] })
        const all: string[] = []
        for (let k = 0; k < 150; k++) {
            const s = life.talk(k % 12)
            all.push(...(s?.lines ?? []))
            life.endTalk()
        }
        expect(all.every((t) => !t.includes('{where}'))).toBe(true)
        for (const kind of ['jetski', 'plane', 'bike'] as const) {
            if (island.vehicles.some((v) => v.kind === kind)) {
                const word = kind === 'plane' ? 'seaplane' : kind
                expect(all.some((t) => t.toLowerCase().includes(word))).toBe(
                    true
                )
            }
        }
        if (island.archery) {
            expect(all.some((t) => t.includes('archery'))).toBe(true)
        }
    })
})

describe('looks', () => {
    it('gives varied people', () => {
        const rand = lifeRandom(11)
        const skins = new Set<number>()
        const tops = new Set<number>()
        for (let i = 0; i < 60; i++) {
            const role = (
                ['guest', 'local', 'staff', 'golfer', 'child'] as const
            )[i % 5]
            const look = makeLook(role, rand)
            skins.add(look.skin)
            tops.add(look.top)
            if (role === 'child') {
                expect(look.height).toBeLessThan(0.8)
            } else {
                expect(look.height).toBeGreaterThan(0.9)
                expect(look.height).toBeLessThan(1.12)
            }
        }
        expect(skins.size).toBeGreaterThanOrEqual(6)
        expect(tops.size).toBeGreaterThanOrEqual(12)
    })
})

describe('life sound', () => {
    it('reports the crowd around the player', () => {
        const island = generateIsland()
        const ground = createIslandGround(island)
        const levels: number[] = []
        const sink: LifeSoundSink = {
            setCrowd: (l) => levels.push(l),
            laugh: () => {},
            shot: () => {},
            fore: () => {},
        }
        const life = createLife({ island, ground, groups: [], sound: sink })
        // Stand in the middle of the people, then far out at sea.
        let sx = 0
        let sz = 0
        for (const p of life.people) {
            sx += p.x / life.people.length
            sz += p.z / life.people.length
        }
        const busiest = life.people.reduce((a, b) =>
            Math.hypot(a.x - sx, a.z - sz) < Math.hypot(b.x - sx, b.z - sz)
                ? a
                : b
        )
        const player = {
            x: busiest.x,
            z: busiest.z,
            yaw: 0,
            mode: 'walk' as const,
        }
        for (let f = 0; f < 60; f++) {
            life.update(1 / 30, player)
        }
        const inTown = levels[levels.length - 1]
        expect(inTown).toBeGreaterThan(0)
        expect(inTown).toBeLessThanOrEqual(1)
        player.x = island.bounds.minX + 30
        player.z = island.bounds.minZ + 30
        for (let f = 0; f < 60; f++) {
            life.update(1 / 30, player)
        }
        expect(levels[levels.length - 1]).toBe(0)
    })

    it('keeps all levels faint', () => {
        expect(crowdGain(0)).toBe(0)
        expect(crowdGain(1)).toBe(CROWD_MAX)
        expect(crowdGain(0.5)).toBeLessThan(crowdGain(0.9))
        expect(CROWD_MAX).toBeLessThanOrEqual(0.06)
        expect(shotGain(1)).toBeLessThan(0.15)
        expect(shotGain(0)).toBe(0)
        expect(crowdGain(Number.NaN)).toBe(0)
    })

    it('builds its voices on an audio context', () => {
        const calls: string[] = []
        const make = (name: string): unknown =>
            new Proxy(function () {}, {
                get(_t, prop) {
                    if (typeof prop !== 'string' || prop === 'then') {
                        return undefined
                    }
                    if (prop === 'value' || prop === 'currentTime') {
                        return 0
                    }
                    if (prop === 'sampleRate') {
                        return 2000
                    }
                    if (prop === 'createBuffer') {
                        return (_c: number, n: number) => ({
                            getChannelData: () => new Float32Array(n),
                        })
                    }
                    if (prop === 'connect') {
                        return (dest: unknown) => dest
                    }
                    return make(`${name}.${prop}`)
                },
                set: () => true,
                apply() {
                    calls.push(name)
                    return make(name)
                },
            })
        const ctx = make('ctx') as BaseAudioContext
        const sound = createLifeSound(
            ctx,
            make('out') as AudioNode,
            lifeRandom(1)
        )
        sound.setCrowd(0.7)
        sound.tick(1)
        sound.laugh(0.8)
        sound.shot(0.5)
        sound.fore(1)
        sound.dispose()
        expect(calls).toContain('ctx.createBufferSource')
        expect(
            calls.filter((c) => c === 'ctx.createOscillator').length
        ).toBeGreaterThan(5)
    })
})
