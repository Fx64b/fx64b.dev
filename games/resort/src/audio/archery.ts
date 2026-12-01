// Archery sounds, synthesized with Web Audio: the creak of the bow while
// the archer draws, the clicker at full draw, the string release, the
// arrow whoosh, the thunk into the target, the straw or the ground, and a
// faint applause for a 10. Every call is safe (and silent) without Web
// Audio.
import { distanceGain } from './cues'
import { noiseBuffer } from './fx'

/** Where the sounds go: a context and a node (the effects bus). */
export interface SoundOutput {
    ctx: BaseAudioContext
    out: AudioNode
}

export type ArrowImpact = 'face' | 'bale' | 'ground' | 'water'

export interface ArcherySound {
    /** Call every frame while the archer draws: `draw` 0..1 and how fast
     *  it moves (per s). Plays soft creaks while the draw moves. */
    drawing(draw: number, rate: number): void
    /** The clicker at full draw: one soft tick. */
    fullDraw(): void
    /** The string on release; `power` 0..1. */
    release(power: number): void
    /** The arrow passes near the listener; `gain` 0..1. */
    whoosh(gain: number): void
    /** The arrow hits. `distance` from the listener, in m. */
    impact(kind: ArrowImpact, speed: number, distance: number): void
    /** A faint applause, far away (for a 10). */
    applause(): void
    /** A let down: a soft creak back. */
    letDown(): void
}

export interface ArcherySoundOptions {
    /** Gives the output, or null while there is no sound (muted, no Web
     *  Audio, not unlocked). Default: an own AudioContext. */
    output?: () => SoundOutput | null
    /** Sound on or off. Default: always on. */
    enabled?: () => boolean
    /** Level of all archery sounds. Default 0.9. */
    level?: number
}

function ownOutput(level: number): () => SoundOutput | null {
    let made: SoundOutput | null = null
    let failed = false
    return () => {
        if (made || failed) {
            if (made && made.ctx instanceof AudioContext) {
                const ctx = made.ctx
                if (ctx.state === 'suspended') {
                    ctx.resume().catch(() => {})
                }
            }
            return made
        }
        try {
            const Ctor =
                typeof window !== 'undefined'
                    ? (window.AudioContext ??
                      (
                          window as unknown as {
                              webkitAudioContext?: typeof AudioContext
                          }
                      ).webkitAudioContext)
                    : undefined
            if (!Ctor) {
                failed = true
                return null
            }
            const ctx = new Ctor()
            const g = ctx.createGain()
            g.gain.value = level
            g.connect(ctx.destination)
            made = { ctx, out: g }
        } catch {
            failed = true
        }
        return made
    }
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

function noise(
    ctx: BaseAudioContext,
    out: AudioNode,
    t: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    gain: number,
    attack: number,
    decay: number,
    freqEnd?: number
): void {
    if (gain <= 0) {
        return
    }
    const len = attack + decay * 5
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx)
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, t)
    if (freqEnd) {
        f.frequency.exponentialRampToValueAtTime(freqEnd, t + len)
    }
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.setTargetAtTime(0, t + attack, decay)
    src.connect(f).connect(g).connect(out)
    src.start(t, Math.random() * 1.5)
    src.stop(t + len)
}

function tone(
    ctx: BaseAudioContext,
    out: AudioNode,
    t: number,
    freq: number,
    freqEnd: number,
    gain: number,
    attack: number,
    decay: number,
    type: OscillatorType = 'sine'
): void {
    if (gain <= 0) {
        return
    }
    const len = attack + decay * 6
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    osc.frequency.setTargetAtTime(freqEnd, t, decay)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(gain, t + attack)
    g.gain.setTargetAtTime(0, t + attack, decay)
    osc.connect(g).connect(out)
    osc.start(t)
    osc.stop(t + len)
}

/** Seconds between two creaks of the bow while the draw moves. */
export const CREAK_STEP_S = 0.085
/** Speed of sound, m/s: a far thunk comes a little late. */
const SOUND_SPEED = 343

export function createArcherySound(
    opts: ArcherySoundOptions = {}
): ArcherySound {
    const level = opts.level ?? 0.9
    const output = opts.output ?? ownOutput(level)
    const enabled = opts.enabled ?? (() => true)
    let creakAt = 0

    function get(): SoundOutput | null {
        if (!enabled()) {
            return null
        }
        try {
            return output()
        } catch {
            return null
        }
    }

    function play(
        fn: (ctx: BaseAudioContext, out: AudioNode, t: number) => void
    ) {
        const o = get()
        if (!o) {
            return
        }
        try {
            fn(o.ctx, o.out, o.ctx.currentTime + 0.005)
        } catch {
            // Ignore: a sound is not important.
        }
    }

    return {
        drawing(draw, rate) {
            const o = get()
            if (!o || rate <= 0.05 || draw >= 1) {
                return
            }
            const t = o.ctx.currentTime
            if (t < creakAt) {
                return
            }
            creakAt = t + CREAK_STEP_S * (0.8 + Math.random() * 0.5)
            play((ctx, out, at) => {
                // Wood and limb under load: a short, dull, resonant grain
                // that rises a little with the draw.
                const d = clamp01(draw)
                const f = 260 + 220 * d + Math.random() * 60
                noise(
                    ctx,
                    out,
                    at,
                    'bandpass',
                    f,
                    6,
                    0.05 + 0.05 * d,
                    0.004,
                    0.025
                )
                tone(
                    ctx,
                    out,
                    at,
                    f * 1.9,
                    f * 1.7,
                    0.012,
                    0.003,
                    0.02,
                    'triangle'
                )
            })
        },
        fullDraw() {
            play((ctx, out, t) => {
                // The clicker: a small, dry metal tick.
                noise(ctx, out, t, 'highpass', 3800, 0.8, 0.07, 0.0008, 0.004)
                tone(ctx, out, t, 3100, 2900, 0.025, 0.001, 0.006)
            })
        },
        release(power) {
            const p = clamp01(power)
            play((ctx, out, t) => {
                // The string: a low thrum, a slap and a short buzz.
                tone(ctx, out, t, 140, 92, 0.22 * (0.4 + 0.6 * p), 0.002, 0.07)
                tone(ctx, out, t, 330, 300, 0.05 * p, 0.002, 0.05, 'triangle')
                noise(
                    ctx,
                    out,
                    t,
                    'bandpass',
                    1400,
                    0.9,
                    0.2 * (0.3 + 0.7 * p),
                    0.001,
                    0.012
                )
                noise(ctx, out, t, 'lowpass', 600, 0.7, 0.12 * p, 0.002, 0.05)
                // The arrow leaves: a quick hiss away from the archer.
                noise(
                    ctx,
                    out,
                    t + 0.02,
                    'bandpass',
                    3200,
                    1.4,
                    0.05 * p,
                    0.01,
                    0.06,
                    1500
                )
            })
        },
        whoosh(gain) {
            const g = clamp01(gain)
            play((ctx, out, t) => {
                noise(
                    ctx,
                    out,
                    t,
                    'bandpass',
                    2600,
                    1.2,
                    0.09 * g,
                    0.04,
                    0.08,
                    900
                )
            })
        },
        impact(kind, speed, distance) {
            const g = distanceGain(Math.max(0, distance))
            const s = clamp01(speed / 60)
            const delay = Math.min(0.4, Math.max(0, distance) / SOUND_SPEED)
            play((ctx, out, t0) => {
                const t = t0 + delay
                if (kind === 'face' || kind === 'bale') {
                    // A dull thunk into the straw, with a rustle.
                    const k = kind === 'face' ? 1 : 0.85
                    tone(
                        ctx,
                        out,
                        t,
                        170,
                        95,
                        0.32 * g * k * (0.5 + 0.5 * s),
                        0.002,
                        0.04
                    )
                    noise(
                        ctx,
                        out,
                        t,
                        'lowpass',
                        900,
                        0.7,
                        0.22 * g * k,
                        0.001,
                        0.03
                    )
                    noise(
                        ctx,
                        out,
                        t + 0.01,
                        'bandpass',
                        2400,
                        0.8,
                        0.05 * g,
                        0.005,
                        0.05
                    )
                    // The shaft shakes a little.
                    tone(
                        ctx,
                        out,
                        t + 0.005,
                        480,
                        440,
                        0.03 * g,
                        0.002,
                        0.06,
                        'triangle'
                    )
                } else if (kind === 'ground') {
                    tone(
                        ctx,
                        out,
                        t,
                        120,
                        70,
                        0.18 * g * (0.4 + 0.6 * s),
                        0.002,
                        0.035
                    )
                    noise(
                        ctx,
                        out,
                        t,
                        'lowpass',
                        500,
                        0.7,
                        0.14 * g,
                        0.002,
                        0.04
                    )
                } else {
                    // Into the water: a small plop.
                    tone(ctx, out, t, 700, 1500, 0.06 * g, 0.004, 0.03)
                    noise(
                        ctx,
                        out,
                        t,
                        'bandpass',
                        1200,
                        1,
                        0.08 * g,
                        0.004,
                        0.06
                    )
                }
            })
        },
        applause() {
            play((ctx, out, t) => {
                // Many small claps, far away and very soft.
                const n = 26
                for (let i = 0; i < n; i++) {
                    const at = t + 0.15 + Math.random() * 1.6 * (i / n + 0.2)
                    const f = 1300 + Math.random() * 1400
                    noise(
                        ctx,
                        out,
                        at,
                        'bandpass',
                        f,
                        1.1,
                        0.012 + Math.random() * 0.012,
                        0.001,
                        0.012
                    )
                }
            })
        },
        letDown() {
            play((ctx, out, t) => {
                noise(ctx, out, t, 'bandpass', 320, 5, 0.04, 0.01, 0.06)
            })
        },
    }
}
