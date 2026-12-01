// The sea: a low surf bed and waves that break and wash up the sand. The
// level follows the distance to the nearest coast (setLevel). Far inland
// only a faint roar is left. All of it is generated; `tick` schedules the
// waves that are due, so it pauses with the audio clock.
import { pinkNoiseLoop } from './ambient'
import { type Rand, noiseBuffer } from './fx'

export interface Shore {
    /** 0..1: how near the sea is (see shoreLevel). */
    setLevel(level: number): void
    tick(now: number): void
    dispose(): void
}

/** Up to this distance from the coast the sea is at full level, in m. */
export const SHORE_NEAR = 12
/** From this distance on only the faint far roar is left, in m. */
export const SHORE_FAR = 320
/** Level of the far roar. */
export const SHORE_FLOOR = 0.05

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

/** The sea level (0..1) for a distance to the coast in m. */
export function shoreLevel(distance: number): number {
    if (!Number.isFinite(distance)) {
        return 0
    }
    const near = clamp01((SHORE_FAR - distance) / (SHORE_FAR - SHORE_NEAR))
    return Math.max(SHORE_FLOOR, near ** 1.6)
}

export function createShore(
    ctx: BaseAudioContext,
    out: AudioNode,
    reverb: AudioNode,
    rand: Rand = Math.random
): Shore {
    const range = (a: number, b: number): number => a + (b - a) * rand()

    // The surf bed: low, soft noise. Near the sea it is a little brighter.
    const src = ctx.createBufferSource()
    src.buffer = pinkNoiseLoop(ctx, rand)
    src.loop = true
    src.playbackRate.value = 0.71
    src.start(0, rand() * 5)
    const bed = ctx.createBiquadFilter()
    bed.type = 'lowpass'
    bed.Q.value = 0.3
    bed.frequency.value = 380
    const bedGain = ctx.createGain()
    bedGain.gain.value = 0
    src.connect(bed).connect(bedGain).connect(out)

    // Waves go here, with some room on them.
    const waves = ctx.createGain()
    waves.gain.value = 0
    waves.connect(out)
    const wet = ctx.createGain()
    wet.gain.value = 0.6
    waves.connect(wet).connect(reverb)

    let level = 0
    let nextWave = range(0.5, 2)
    let nextApply = 0

    function apply(now: number): void {
        const tc = 0.6
        bedGain.gain.setTargetAtTime(0.09 * level, now, tc)
        bed.frequency.setTargetAtTime(260 + 420 * level, now, tc)
        waves.gain.setTargetAtTime(level, now, tc)
    }

    /** One wave: it rises as it breaks, then washes up and fades. */
    function wave(t: number): void {
        const rise = range(0.9, 1.6)
        const wash = range(2.2, 3.8)
        const len = rise + wash
        const s = ctx.createBufferSource()
        s.buffer = noiseBuffer(ctx)
        s.loop = true
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.Q.value = 0.6
        const top = range(1400, 2200)
        bp.frequency.setValueAtTime(380, t)
        bp.frequency.exponentialRampToValueAtTime(top, t + rise)
        bp.frequency.exponentialRampToValueAtTime(top * 1.6, t + len)
        const g = ctx.createGain()
        const peak = 0.055 * range(0.6, 1)
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(peak, t + rise)
        g.gain.setTargetAtTime(0, t + rise, wash / 3.2)
        let node: AudioNode = g
        if (typeof ctx.createStereoPanner === 'function') {
            const p = ctx.createStereoPanner()
            p.pan.value = range(-0.6, 0.6)
            g.connect(p)
            node = p
        }
        s.connect(bp).connect(g)
        node.connect(waves)
        s.start(t, rand() * 1.5)
        s.stop(t + len + 0.2)
    }

    return {
        setLevel(v) {
            level = clamp01(Number.isFinite(v) ? v : 0)
        },
        tick(now) {
            if (now >= nextApply) {
                apply(now)
                nextApply = now + 0.25
            }
            if (now >= nextWave) {
                // Near the sea the waves are clear; far away they blur
                // into the bed, so they come less often.
                if (level > 0.08) {
                    wave(now + 0.05)
                }
                nextWave = now + range(4.5, 8.5) * (level > 0.5 ? 1 : 1.4)
            }
        },
        dispose() {
            try {
                src.stop()
                src.disconnect()
            } catch {
                // Already stopped.
            }
        },
    }
}
