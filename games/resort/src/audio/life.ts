// The sounds of the island life, all generated and all faint: a soft crowd
// murmur where people are (the town, the cafes), a laugh now and then, the
// small click of a golf shot far away, and a called "Fore!" when a ball of
// another golfer flies toward the player.
//
// `createLifeSound(ctx, out)` gives an object with the LifeSoundSink
// methods of game/life (setCrowd, laugh, shot, fore), and `tick(now)` to
// send the crowd level to the audio nodes a few times a second.
import { pinkNoiseLoop } from './ambient'
import { type Rand, noiseBuffer } from './fx'

export interface LifeSound {
    /** 0..1: how much crowd is around the listener. */
    setCrowd(level: number): void
    /** A short laugh not far away; `gain` 0..1. */
    laugh(gain: number): void
    /** The click of a golf shot; `gain` 0..1 by the distance. */
    shot(gain: number): void
    /** "Fore!"; `gain` 0..1. */
    fore(gain: number): void
    /** Send the values to the audio nodes. Call it every frame. */
    tick(now: number): void
    dispose(): void
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

/** The loudest level of the murmur (it is a background, not a voice). */
export const CROWD_MAX = 0.05

/** Level of the murmur for a crowd of 0..1: slow to start, then soft. */
export function crowdGain(level: number): number {
    const l = clamp01(Number.isFinite(level) ? level : 0)
    return CROWD_MAX * l ** 1.3
}

/** Level of the shot click for a nearness of 0..1. */
export function shotGain(gain: number): number {
    return 0.11 * clamp01(gain)
}

/** The murmur: bands of soft noise in the range of voices, each with a
 *  slow, uneven swell, so it sounds like many voices and no words. */
const VOICE_BANDS = [
    { freq: 310, q: 2.2, level: 1, rate: 0.23 },
    { freq: 520, q: 2.6, level: 0.9, rate: 0.31 },
    { freq: 840, q: 3, level: 0.55, rate: 0.41 },
    { freq: 1350, q: 3.4, level: 0.3, rate: 0.57 },
]

export function createLifeSound(
    ctx: BaseAudioContext,
    out: AudioNode,
    rand: Rand = Math.random
): LifeSound {
    const murmur = ctx.createGain()
    murmur.gain.value = 0
    murmur.connect(out)
    const src = ctx.createBufferSource()
    src.buffer = pinkNoiseLoop(ctx, rand)
    src.loop = true
    src.start(0, rand() * 4)
    const lfos: OscillatorNode[] = []
    for (const b of VOICE_BANDS) {
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = b.freq
        bp.Q.value = b.q
        const g = ctx.createGain()
        g.gain.value = b.level * 0.6
        // The swell: a slow wave on the level of the band.
        const lfo = ctx.createOscillator()
        lfo.type = 'sine'
        lfo.frequency.value = b.rate * (0.8 + rand() * 0.4)
        const depth = ctx.createGain()
        depth.gain.value = b.level * 0.4
        lfo.connect(depth).connect(g.gain)
        lfo.start()
        lfos.push(lfo)
        src.connect(bp).connect(g).connect(murmur)
    }

    let crowd = 0
    let nextApply = 0

    /** One voiced sound: a buzz through two vowel bands. */
    function voice(
        t: number,
        o: {
            pitch: number
            pitchEnd: number
            f1: number
            f2: number
            gain: number
            attack: number
            hold: number
            decay: number
        }
    ): void {
        const osc = ctx.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(o.pitch, t)
        osc.frequency.exponentialRampToValueAtTime(
            o.pitchEnd,
            t + o.attack + o.hold + o.decay
        )
        const g = ctx.createGain()
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(o.gain, t + o.attack)
        g.gain.setValueAtTime(o.gain, t + o.attack + o.hold)
        g.gain.setTargetAtTime(0, t + o.attack + o.hold, o.decay / 3)
        const mix = ctx.createGain()
        mix.gain.value = 1
        for (const [f, level] of [
            [o.f1, 1],
            [o.f2, 0.5],
        ]) {
            const bp = ctx.createBiquadFilter()
            bp.type = 'bandpass'
            bp.frequency.value = f
            bp.Q.value = 5
            const bg = ctx.createGain()
            bg.gain.value = level
            osc.connect(bp).connect(bg).connect(mix)
        }
        // Far away: no highs.
        const far = ctx.createBiquadFilter()
        far.type = 'lowpass'
        far.frequency.value = 2400
        mix.connect(far).connect(g).connect(out)
        osc.start(t)
        osc.stop(t + o.attack + o.hold + o.decay + 0.2)
    }

    return {
        setCrowd(level) {
            crowd = clamp01(Number.isFinite(level) ? level : 0)
        },
        tick(now) {
            if (now < nextApply) {
                return
            }
            nextApply = now + 0.2
            murmur.gain.setTargetAtTime(crowdGain(crowd), now, 0.9)
        },
        laugh(gain) {
            const k = clamp01(gain)
            if (k <= 0) {
                return
            }
            // A few short "ha" sounds that fall in pitch and level.
            const t0 = ctx.currentTime + 0.05
            const base = 190 + rand() * 150
            const count = 3 + Math.floor(rand() * 4)
            const gap = 0.15 + rand() * 0.05
            for (let i = 0; i < count; i++) {
                const fall = 1 - i * 0.06
                voice(t0 + i * gap, {
                    pitch: base * fall * 1.12,
                    pitchEnd: base * fall * 0.9,
                    f1: 760,
                    f2: 1250,
                    gain: 0.02 * k * (1 - i * 0.11),
                    attack: 0.018,
                    hold: 0.03,
                    decay: 0.09,
                })
            }
        },
        shot(gain) {
            const level = shotGain(gain)
            if (level <= 0) {
                return
            }
            // A dry click with a little body; far shots are duller.
            const t = ctx.currentTime + 0.02
            const s = ctx.createBufferSource()
            s.buffer = noiseBuffer(ctx)
            const bp = ctx.createBiquadFilter()
            bp.type = 'bandpass'
            bp.frequency.value = 900 + 1500 * clamp01(gain)
            bp.Q.value = 1.1
            const g = ctx.createGain()
            g.gain.setValueAtTime(0, t)
            g.gain.linearRampToValueAtTime(level, t + 0.002)
            g.gain.setTargetAtTime(0, t + 0.004, 0.014)
            s.connect(bp).connect(g).connect(out)
            s.start(t, rand() * 1.5)
            s.stop(t + 0.15)
            const body = ctx.createOscillator()
            body.type = 'sine'
            body.frequency.setValueAtTime(240, t)
            body.frequency.exponentialRampToValueAtTime(120, t + 0.04)
            const bg = ctx.createGain()
            bg.gain.setValueAtTime(0, t)
            bg.gain.linearRampToValueAtTime(level * 0.6, t + 0.003)
            bg.gain.setTargetAtTime(0, t + 0.006, 0.02)
            body.connect(bg).connect(out)
            body.start(t)
            body.stop(t + 0.2)
        },
        fore(gain) {
            const k = clamp01(gain)
            if (k <= 0) {
                return
            }
            // A called "Fore!": a breath of noise, then a long open "o"
            // that rises and falls.
            const t = ctx.currentTime + 0.03
            const f = ctx.createBufferSource()
            f.buffer = noiseBuffer(ctx)
            const hp = ctx.createBiquadFilter()
            hp.type = 'bandpass'
            hp.frequency.value = 3200
            hp.Q.value = 0.8
            const fg = ctx.createGain()
            fg.gain.setValueAtTime(0, t)
            fg.gain.linearRampToValueAtTime(0.02 * k, t + 0.03)
            fg.gain.setTargetAtTime(0, t + 0.07, 0.025)
            f.connect(hp).connect(fg).connect(out)
            f.start(t, rand())
            f.stop(t + 0.3)
            const pitch = 210 + rand() * 60
            voice(t + 0.07, {
                pitch: pitch * 1.25,
                pitchEnd: pitch * 0.85,
                f1: 520,
                f2: 900,
                gain: 0.05 * k,
                attack: 0.05,
                hold: 0.3,
                decay: 0.35,
            })
        },
        dispose() {
            try {
                src.stop()
                src.disconnect()
                for (const l of lfos) {
                    l.stop()
                    l.disconnect()
                }
                murmur.disconnect()
            } catch {
                // Already stopped.
            }
        },
    }
}
