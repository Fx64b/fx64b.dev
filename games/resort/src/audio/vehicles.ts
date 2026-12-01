// The sounds of the bike, the jetski and the seaplane. (The golf cart has
// its own file, cart.ts.) All of it is generated. One set of voices serves
// the three kinds, because the player rides one vehicle at a time:
//
// - a motor (two saw waves and a low tone through a low-pass, with a slow
//   beat): the jetski and the seaplane; its pitch follows `drive`;
// - a rush (noise in a band): tyres for the bike, water for the jetski and
//   the floats of the seaplane;
// - an extra voice: the chain of the bike while the rider pedals, and the
//   wind on the seaplane;
// - the freewheel of the bike: a loop of one small click that plays faster
//   with the speed, only while the rider does not pedal.
//
// `set` takes the values of the vehicle (game/vehicles VehicleSound),
// `tick` sends them to the audio nodes a few times a second.
import { pinkNoiseLoop } from './ambient'
import { type Rand, noiseBuffer } from './fx'

export type VehicleSoundKind = 'bike' | 'jetski' | 'plane'

export interface VehicleSounds {
    /** `kind`: the vehicle that the player rides, or null. The values are
     *  0..1 each (see VehicleSound in game/vehicles/types.ts). */
    set(
        kind: VehicleSoundKind | null,
        drive: number,
        rush: number,
        extra: number
    ): void
    /** Send the values to the audio nodes. */
    tick(now: number): void
    /** A splash (jetski, seaplane) or a rattle (bike); `strength` 0..1. */
    bump(t: number, kind: VehicleSoundKind, strength: number): void
    dispose(): void
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

/** Pitch of the motor for a drive level of 0..1, in Hz. 0 for the bike. */
export function vehiclePitch(kind: VehicleSoundKind, drive: number): number {
    const d = clamp01(drive)
    if (kind === 'jetski') {
        return 52 + 118 * d ** 0.9
    }
    if (kind === 'plane') {
        return 58 + 62 * d
    }
    return 0
}

/** Level of the motor for a drive level of 0..1. 0 for the bike. */
export function vehicleMotorLevel(
    kind: VehicleSoundKind,
    drive: number
): number {
    const d = clamp01(drive)
    if (kind === 'jetski') {
        return 0.012 + 0.034 * d
    }
    if (kind === 'plane') {
        return 0.016 + 0.04 * d
    }
    return 0
}

/** Clicks of the freewheel of the bike in one second, for a speed of 0..1
 *  of the top speed. */
export function freewheelRate(speed: number): number {
    return 5 + 34 * clamp01(speed)
}

/** Level of the wind on the seaplane for a speed of 0..1. */
export function planeWindLevel(speed: number): number {
    const s = clamp01(speed)
    return 0.05 * s * s
}

/** The loop of the freewheel has this many clicks in one second at the
 *  playback rate 1. */
const CLICK_BASE = 10

function clickLoop(ctx: BaseAudioContext, rand: Rand): AudioBuffer {
    const n = Math.floor(ctx.sampleRate / CLICK_BASE)
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const data = buf.getChannelData(0)
    const len = Math.min(n, Math.floor(ctx.sampleRate * 0.004))
    for (let i = 0; i < len; i++) {
        const env = (1 - i / len) ** 2
        data[i] = (rand() * 2 - 1) * env
    }
    return buf
}

export function createVehicleSounds(
    ctx: BaseAudioContext,
    out: AudioNode,
    rand: Rand = Math.random
): VehicleSounds {
    // --- The motor --------------------------------------------------------
    const motor = ctx.createGain()
    motor.gain.value = 0
    const beat = ctx.createGain()
    beat.gain.value = 1
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.Q.value = 0.8
    tone.frequency.value = 400
    tone.connect(beat).connect(motor).connect(out)
    const voices: { osc: OscillatorNode; ratio: number }[] = []
    for (const [type, ratio, level] of [
        ['sawtooth', 1, 0.5],
        ['sawtooth', 1.012, 0.4],
        ['triangle', 0.5, 0.7],
    ] as const) {
        const osc = ctx.createOscillator()
        osc.type = type
        osc.frequency.value = 60 * ratio
        const g = ctx.createGain()
        g.gain.value = level
        osc.connect(g).connect(tone)
        osc.start()
        voices.push({ osc, ratio })
    }
    // The beat of the motor: a slow change of the level.
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 11
    const lfoDepth = ctx.createGain()
    lfoDepth.gain.value = 0.25
    lfo.connect(lfoDepth).connect(beat.gain)
    lfo.start()

    // --- The rush and the extra voice: noise in two bands ------------------
    const src = ctx.createBufferSource()
    src.buffer = pinkNoiseLoop(ctx, rand)
    src.loop = true
    src.start(0, rand() * 4)
    const rushBand = ctx.createBiquadFilter()
    rushBand.type = 'bandpass'
    rushBand.Q.value = 0.6
    rushBand.frequency.value = 1200
    const rushGain = ctx.createGain()
    rushGain.gain.value = 0
    src.connect(rushBand).connect(rushGain).connect(out)
    const extraBand = ctx.createBiquadFilter()
    extraBand.type = 'bandpass'
    extraBand.Q.value = 0.9
    extraBand.frequency.value = 600
    const extraGain = ctx.createGain()
    extraGain.gain.value = 0
    src.connect(extraBand).connect(extraGain).connect(out)

    // --- The freewheel -----------------------------------------------------
    const click = ctx.createBufferSource()
    click.buffer = clickLoop(ctx, rand)
    click.loop = true
    click.start()
    const clickTone = ctx.createBiquadFilter()
    clickTone.type = 'highpass'
    clickTone.frequency.value = 2600
    const clickGain = ctx.createGain()
    clickGain.gain.value = 0
    click.connect(clickTone).connect(clickGain).connect(out)

    let kind: VehicleSoundKind | null = null
    let drive = 0
    let rush = 0
    let extra = 0
    let nextApply = 0

    return {
        set(k, d, r, e) {
            kind = k
            drive = clamp01(Number.isFinite(d) ? d : 0)
            rush = clamp01(Number.isFinite(r) ? r : 0)
            extra = clamp01(Number.isFinite(e) ? e : 0)
        },
        tick(now) {
            if (now < nextApply) {
                return
            }
            nextApply = now + 0.04
            const tc = 0.1
            let motorLevel = 0
            let rushLevel = 0
            let rushFreq = 1200
            let extraLevel = 0
            let extraFreq = 600
            let clickLevel = 0
            if (kind === 'bike') {
                // Tyres, the chain and the freewheel.
                rushLevel = 0.045 * rush * clamp01(drive * 1.6) ** 0.8
                rushFreq = 800 + 800 * drive
                extraLevel = 0.012 * extra * (0.4 + 0.6 * drive)
                extraFreq = 1500
                const coast = clamp01(1 - extra * 3) * (drive > 0.04 ? 1 : 0)
                clickLevel = 0.05 * coast
                click.playbackRate.setTargetAtTime(
                    freewheelRate(drive) / CLICK_BASE,
                    now,
                    tc
                )
            } else if (kind === 'jetski' || kind === 'plane') {
                const f = vehiclePitch(kind, drive)
                for (const v of voices) {
                    v.osc.frequency.setTargetAtTime(f * v.ratio, now, tc)
                }
                motorLevel = vehicleMotorLevel(kind, drive)
                tone.frequency.setTargetAtTime(
                    kind === 'jetski' ? 300 + 900 * drive : 260 + 620 * drive,
                    now,
                    tc
                )
                lfo.frequency.setTargetAtTime(
                    kind === 'jetski' ? 9 + 14 * drive : f / 4,
                    now,
                    tc
                )
                // The water under the hull or the floats.
                rushLevel = 0.07 * rush ** 0.8
                rushFreq = 900 + 1600 * rush
                if (kind === 'plane') {
                    extraLevel = planeWindLevel(extra)
                    extraFreq = 380 + 700 * extra
                }
            }
            motor.gain.setTargetAtTime(motorLevel, now, 0.15)
            rushBand.frequency.setTargetAtTime(rushFreq, now, 0.2)
            rushGain.gain.setTargetAtTime(rushLevel, now, 0.12)
            extraBand.frequency.setTargetAtTime(extraFreq, now, 0.2)
            extraGain.gain.setTargetAtTime(extraLevel, now, 0.15)
            clickGain.gain.setTargetAtTime(clickLevel, now, 0.08)
        },
        bump(t, k, strength) {
            const s = clamp01(strength)
            if (s <= 0) {
                return
            }
            const n = ctx.createBufferSource()
            n.buffer = noiseBuffer(ctx)
            const f = ctx.createBiquadFilter()
            const g = ctx.createGain()
            if (k === 'bike') {
                // A small rattle of the frame.
                f.type = 'bandpass'
                f.Q.value = 5
                f.frequency.setValueAtTime(1400, t)
                g.gain.setValueAtTime(0, t)
                g.gain.linearRampToValueAtTime(0.03 * s, t + 0.006)
                g.gain.setTargetAtTime(0, t + 0.01, 0.03)
            } else {
                // A splash: the hull or the floats slap the water.
                f.type = 'lowpass'
                f.Q.value = 0.5
                f.frequency.setValueAtTime(2600, t)
                f.frequency.exponentialRampToValueAtTime(500, t + 0.3)
                g.gain.setValueAtTime(0, t)
                g.gain.linearRampToValueAtTime(0.09 * s, t + 0.02)
                g.gain.setTargetAtTime(0, t + 0.04, 0.11)
            }
            n.connect(f).connect(g).connect(out)
            n.start(t, rand() * 1.2)
            n.stop(t + 0.6)
        },
        dispose() {
            try {
                for (const v of voices) {
                    v.osc.stop()
                    v.osc.disconnect()
                }
                lfo.stop()
                lfo.disconnect()
                src.stop()
                src.disconnect()
                click.stop()
                click.disconnect()
            } catch {
                // Already stopped.
            }
        },
    }
}
