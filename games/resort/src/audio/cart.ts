// The golf cart: a soft electric whine whose pitch follows the speed, a
// light tyre sound on gravel, sand and wood, and a small creak of the body
// over a bump. The motor and the tyres are two voices that run while the
// player drives; `set` moves their pitch and level. All of it is generated.
import { pinkNoiseLoop } from './ambient'
import { type Rand, noiseBuffer } from './fx'

export interface CartSound {
    /**
     * `on`: the player drives. `speed`: 0..1 of the top speed. `grit`: 0..1,
     * the tyre noise of the surface (gravel 1, lawn near 0).
     */
    set(on: boolean, speed: number, grit: number): void
    /** Send the values to the audio nodes (a few times a second). */
    tick(now: number): void
    /** A creak of the body over a bump; `strength` 0..1. */
    creak(t: number, strength: number): void
    dispose(): void
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Pitch of the motor at rest and at top speed, in Hz. */
export const MOTOR_LOW = 96
export const MOTOR_HIGH = 520
/** The motor pitch for a speed of 0..1 of the top speed, in Hz. */
export function motorPitch(speed: number): number {
    return MOTOR_LOW + (MOTOR_HIGH - MOTOR_LOW) * clamp01(speed) ** 0.85
}

/** Level of the motor for a speed of 0..1: faint at rest, soft at speed. */
export function motorLevel(speed: number): number {
    const s = clamp01(speed)
    return 0.004 + 0.02 * s ** 0.7
}

/** Level of the tyres for a speed and a surface, both 0..1. */
export function tyreLevel(speed: number, grit: number): number {
    return 0.05 * clamp01(grit) * clamp01(speed * 1.6) ** 0.8
}

export function createCartSound(
    ctx: BaseAudioContext,
    out: AudioNode,
    rand: Rand = Math.random
): CartSound {
    // The motor: two triangle waves a little apart and a soft upper tone,
    // through a low-pass that opens with the speed.
    const motor = ctx.createGain()
    motor.gain.value = 0
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.Q.value = 0.6
    tone.frequency.value = 500
    tone.connect(motor).connect(out)
    const voices: { osc: OscillatorNode; ratio: number }[] = []
    for (const [type, ratio, level] of [
        ['triangle', 1, 0.6],
        ['triangle', 1.007, 0.5],
        ['sine', 2.01, 0.22],
    ] as const) {
        const osc = ctx.createOscillator()
        osc.type = type
        osc.frequency.value = MOTOR_LOW * ratio
        const g = ctx.createGain()
        g.gain.value = level
        osc.connect(g).connect(tone)
        osc.start()
        voices.push({ osc, ratio })
    }

    // The tyres: soft noise in a band that rises a little with the speed.
    const src = ctx.createBufferSource()
    src.buffer = pinkNoiseLoop(ctx, rand)
    src.loop = true
    src.start(0, rand() * 4)
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.7
    band.frequency.value = 900
    const tyres = ctx.createGain()
    tyres.gain.value = 0
    src.connect(band).connect(tyres).connect(out)

    let on = false
    let speed = 0
    let grit = 0
    let nextApply = 0

    return {
        set(o, s, g) {
            on = o
            speed = clamp01(Number.isFinite(s) ? s : 0)
            grit = clamp01(Number.isFinite(g) ? g : 0)
        },
        tick(now) {
            if (now < nextApply) {
                return
            }
            nextApply = now + 0.04
            const tc = 0.09
            const f = motorPitch(speed)
            for (const v of voices) {
                v.osc.frequency.setTargetAtTime(f * v.ratio, now, tc)
            }
            tone.frequency.setTargetAtTime(420 + 1500 * speed, now, tc)
            motor.gain.setTargetAtTime(on ? motorLevel(speed) : 0, now, 0.15)
            band.frequency.setTargetAtTime(700 + 900 * speed, now, 0.2)
            tyres.gain.setTargetAtTime(
                on ? tyreLevel(speed, grit) : 0,
                now,
                0.12
            )
        },
        creak(t, strength) {
            const k = clamp01(strength)
            if (k <= 0) {
                return
            }
            // A low knock of the suspension.
            const knock = ctx.createOscillator()
            knock.type = 'sine'
            knock.frequency.setValueAtTime(110, t)
            knock.frequency.exponentialRampToValueAtTime(58, t + 0.12)
            const kg = ctx.createGain()
            kg.gain.setValueAtTime(0, t)
            kg.gain.linearRampToValueAtTime(0.05 * k, t + 0.008)
            kg.gain.setTargetAtTime(0, t + 0.008, 0.05)
            knock.connect(kg).connect(out)
            knock.start(t)
            knock.stop(t + 0.35)
            // A short dry creak of the body and the canopy.
            const s = ctx.createBufferSource()
            s.buffer = noiseBuffer(ctx)
            const bp = ctx.createBiquadFilter()
            bp.type = 'bandpass'
            bp.Q.value = 9
            const f0 = 620 + 380 * rand()
            bp.frequency.setValueAtTime(f0, t + 0.02)
            bp.frequency.linearRampToValueAtTime(f0 * 1.25, t + 0.14)
            const g = ctx.createGain()
            g.gain.setValueAtTime(0, t + 0.02)
            g.gain.linearRampToValueAtTime(0.045 * k, t + 0.05)
            g.gain.setTargetAtTime(0, t + 0.07, 0.035)
            s.connect(bp).connect(g).connect(out)
            s.start(t + 0.02, rand() * 1.5)
            s.stop(t + 0.3)
        },
        dispose() {
            try {
                for (const v of voices) {
                    v.osc.stop()
                    v.osc.disconnect()
                }
                src.stop()
                src.disconnect()
            } catch {
                // Already stopped.
            }
        },
    }
}
