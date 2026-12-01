import { describe, expect, it } from 'vitest'

import {
    SHORE_FAR,
    SHORE_NEAR,
    createAudio,
    shoreLevel,
} from '../../../games/resort/src/audio'
import { createAmbient } from '../../../games/resort/src/audio/ambient'
import { playFootstep } from '../../../games/resort/src/audio/fx'
import { SHORE_FLOOR, createShore } from '../../../games/resort/src/audio/shore'

/** A stand-in for an AudioContext: every node and method exists and does
 *  nothing. It counts the calls by name. */
function fakeContext(calls: string[], now = { t: 0 }): AudioContext {
    const make = (name: string): unknown =>
        new Proxy(function () {}, {
            get(_t, prop) {
                if (typeof prop !== 'string' || prop === 'then') {
                    return undefined
                }
                switch (prop) {
                    case 'value':
                        return 0
                    case 'currentTime':
                        return now.t
                    case 'sampleRate':
                        return 2000
                    case 'state':
                        return 'running'
                    case 'createStereoPanner':
                        return undefined
                    case 'createBuffer':
                        return (_c: number, n: number) => ({
                            getChannelData: () => new Float32Array(n),
                        })
                    case 'connect':
                        return (dest: unknown) => dest
                    case 'resume':
                    case 'suspend':
                    case 'close':
                        return () => Promise.resolve()
                }
                return make(prop)
            },
            set: () => true,
            apply() {
                calls.push(name)
                return make(name)
            },
        })
    return make('ctx') as AudioContext
}

/** A seeded random source, so the events are fixed. */
function seeded(seed = 1): () => number {
    let s = seed >>> 0
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0
        return s / 4294967296
    }
}

describe('sea sound', () => {
    it('is loud at the shore and faint far inland', () => {
        expect(shoreLevel(0)).toBe(1)
        expect(shoreLevel(SHORE_NEAR)).toBe(1)
        expect(shoreLevel(80)).toBeGreaterThan(shoreLevel(160))
        expect(shoreLevel(160)).toBeGreaterThan(shoreLevel(300))
        expect(shoreLevel(SHORE_FAR)).toBe(SHORE_FLOOR)
        expect(shoreLevel(2000)).toBe(SHORE_FLOOR)
        expect(shoreLevel(Infinity)).toBe(0)
        expect(shoreLevel(Number.NaN)).toBe(0)
    })

    it('schedules waves near the sea, not far inland', () => {
        const near: string[] = []
        const t = { t: 0 }
        const shore = createShore(
            fakeContext(near, t),
            fakeContext([]) as unknown as AudioNode,
            fakeContext([]) as unknown as AudioNode,
            seeded(3)
        )
        shore.setLevel(1)
        const before = near.length
        for (t.t = 0; t.t < 60; t.t += 0.25) {
            shore.tick(t.t)
        }
        const waves = near
            .slice(before)
            .filter((n) => n === 'createBufferSource')
        expect(waves.length).toBeGreaterThan(5)

        const far: string[] = []
        const t2 = { t: 0 }
        const quiet = createShore(
            fakeContext(far, t2),
            fakeContext([]) as unknown as AudioNode,
            fakeContext([]) as unknown as AudioNode,
            seeded(3)
        )
        quiet.setLevel(SHORE_FLOOR)
        const start = far.length
        for (t2.t = 0; t2.t < 60; t2.t += 0.25) {
            quiet.tick(t2.t)
        }
        expect(
            far.slice(start).filter((n) => n === 'createBufferSource')
        ).toHaveLength(0)
        quiet.dispose()
        shore.dispose()
    })
})

describe('footsteps', () => {
    it('has a sound for every surface', () => {
        for (const s of ['sand', 'grass', 'wood', 'stone', 'water'] as const) {
            const calls: string[] = []
            const ctx = fakeContext(calls)
            playFootstep(ctx, ctx as unknown as AudioNode, 0, s, 0.7)
            expect(calls.length).toBeGreaterThan(0)
        }
    })

    it('is safe through the game audio, with and without Web Audio', () => {
        const silent = createAudio({})
        expect(() => {
            silent.setScene('explore')
            silent.setShore(0.8)
            silent.footstep('wood', 1)
            silent.update()
        }).not.toThrow()
        silent.dispose()

        const calls: string[] = []
        const audio = createAudio({ createContext: () => fakeContext(calls) })
        audio.unlock()
        audio.setScene('explore')
        audio.setShore(2)
        audio.footstep('sand', 0.5)
        audio.update()
        expect(calls).toContain('createBufferSource')
        expect(audio.info().state).toBe('running')
        audio.dispose()
    })
})

describe('island birds', () => {
    it('sing island calls over a few minutes', () => {
        const calls: string[] = []
        const t = { t: 0 }
        const ctx = fakeContext(calls, t)
        const ambient = createAmbient(
            ctx,
            ctx as unknown as AudioNode,
            ctx as unknown as AudioNode,
            seeded(11)
        )
        const start = calls.length
        for (t.t = 0; t.t < 300; t.t += 0.5) {
            ambient.tick(t.t)
        }
        // Birds are oscillators; the island calls include rough ones.
        expect(
            calls.slice(start).filter((c) => c === 'createOscillator').length
        ).toBeGreaterThan(40)
        ambient.dispose()
    })
})
