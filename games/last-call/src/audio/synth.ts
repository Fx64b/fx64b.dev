import type { MixMethod, ServeGrade, VibeTier } from '../sim/types'

/**
 * Procedural Web Audio synthesizer + subtle mobile haptics.
 * Zero external audio assets; unlocks cleanly on first user gesture.
 */
export class SoundEngine {
    private ctx: AudioContext | null = null
    private sfxMuted = false
    private musicMuted = false
    private pourOsc: OscillatorNode | null = null
    private pourGain: GainNode | null = null
    private musicTimer: number | null = null
    private beatStep = 0
    private currentVibe: VibeTier = 'quiet'
    private playingMusic = false

    isSfxMuted(): boolean {
        return this.sfxMuted
    }

    isMusicMuted(): boolean {
        return this.musicMuted
    }

    toggleSfx(): boolean {
        this.sfxMuted = !this.sfxMuted
        if (this.sfxMuted) {
            this.stopPour()
        }
        return this.sfxMuted
    }

    toggleMusic(): boolean {
        this.musicMuted = !this.musicMuted
        if (this.musicMuted) {
            this.stopGroove()
        } else if (this.playingMusic) {
            this.startGroove()
        }
        return this.musicMuted
    }

    unlock(): void {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') {
                void this.ctx.resume()
            }
            return
        }
        const AudioCtx =
            globalThis.AudioContext ||
            (
                globalThis as unknown as {
                    webkitAudioContext?: typeof AudioContext
                }
            ).webkitAudioContext
        if (!AudioCtx) {
            return
        }
        try {
            this.ctx = new AudioCtx()
        } catch {
            this.ctx = null
        }
    }

    setMusicActive(active: boolean, vibe: VibeTier): void {
        this.currentVibe = vibe
        this.playingMusic = active
        if (active && !this.musicMuted) {
            this.startGroove()
        } else {
            this.stopGroove()
        }
    }

    haptic(pattern: number | number[]): void {
        try {
            globalThis.navigator?.vibrate?.(pattern)
        } catch {
            // Ignore unsupported environments
        }
    }

    updatePour(active: boolean, fillRatio: number): void {
        if (!active || this.sfxMuted || !this.ctx) {
            this.stopPour()
            return
        }
        const now = this.ctx.currentTime
        if (!this.pourOsc || !this.pourGain) {
            const osc = this.ctx.createOscillator()
            const filter = this.ctx.createBiquadFilter()
            const gain = this.ctx.createGain()
            osc.type = 'triangle'
            filter.type = 'bandpass'
            filter.frequency.setValueAtTime(520, now)
            filter.Q.setValueAtTime(3.2, now)
            gain.gain.setValueAtTime(0.001, now)
            gain.gain.linearRampToValueAtTime(0.085, now + 0.05)

            osc.connect(filter)
            filter.connect(gain)
            gain.connect(this.ctx.destination)
            osc.start(now)
            this.pourOsc = osc
            this.pourGain = gain
        }
        // Pitch rises smoothly as the glass fills so players can hear the target line
        const baseFreq = 210 + Math.min(1.05, fillRatio) * 370
        const wobble = Math.sin(now * 26) * 14
        this.pourOsc.frequency.setTargetAtTime(baseFreq + wobble, now, 0.03)
    }

    stopPour(): void {
        if (!this.ctx || !this.pourOsc || !this.pourGain) {
            return
        }
        const now = this.ctx.currentTime
        try {
            this.pourGain.gain.cancelScheduledValues(now)
            this.pourGain.gain.setTargetAtTime(0.0001, now, 0.025)
            this.pourOsc.stop(now + 0.08)
        } catch {
            // Ignore already-stopped nodes
        }
        this.pourOsc = null
        this.pourGain = null
    }

    playIce(): void {
        this.haptic(12)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.tone(1850, 0.07, 'sine', 0.08, 0)
        this.tone(2420, 0.09, 'triangle', 0.07, 0.055)
    }

    playGarnish(): void {
        this.haptic(10)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.tone(680, 0.06, 'sine', 0.07, 0)
        this.tone(1040, 0.08, 'sine', 0.06, 0.04)
    }

    playMixTick(method: MixMethod): void {
        this.haptic(8)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        if (method === 'stir') {
            this.tone(1520 + Math.random() * 240, 0.045, 'sine', 0.045, 0)
        } else {
            this.noiseBurst(0.055, 2400, 0.075)
        }
    }

    playMixComplete(): void {
        this.haptic([14, 24, 18])
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.tone(587.33, 0.1, 'triangle', 0.08, 0)
        this.tone(880, 0.16, 'triangle', 0.09, 0.065)
    }

    playDump(): void {
        this.stopPour()
        this.haptic(18)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.sweep(340, 110, 0.18, 'sine', 0.09)
    }

    playSpill(): void {
        this.stopPour()
        this.haptic([35, 30, 35])
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.noiseBurst(0.18, 900, 0.12)
        this.sweep(180, 75, 0.22, 'sawtooth', 0.07)
    }

    playServe(grade: ServeGrade, streak: number): void {
        if (grade === 'rejected') {
            this.haptic([40, 25, 40])
            if (this.sfxMuted || !this.ctx) {
                return
            }
            this.tone(210, 0.12, 'sawtooth', 0.06, 0)
            this.tone(165, 0.18, 'sawtooth', 0.06, 0.09)
            return
        }

        this.haptic(grade === 'crisp' ? [16, 20, 22] : 14)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        // Subtle wood slide swoosh + cash bell scaled by streak
        this.noiseBurst(0.08, 1200, 0.05)
        const pitchLift = 1 + Math.min(streak, 8) * 0.045
        if (grade === 'crisp') {
            this.tone(523.25 * pitchLift, 0.12, 'triangle', 0.09, 0.04)
            this.tone(659.25 * pitchLift, 0.14, 'triangle', 0.09, 0.1)
            this.tone(1046.5 * pitchLift, 0.22, 'sine', 0.1, 0.16)
        } else if (grade === 'good') {
            this.tone(440 * pitchLift, 0.11, 'triangle', 0.08, 0.04)
            this.tone(659.25 * pitchLift, 0.16, 'sine', 0.08, 0.1)
        } else {
            this.tone(330, 0.14, 'triangle', 0.07, 0.04)
        }
    }

    playBanterResult(success: boolean): void {
        this.haptic(success ? 15 : 28)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        if (success) {
            this.tone(523.25, 0.09, 'sine', 0.07, 0)
            this.tone(783.99, 0.15, 'sine', 0.08, 0.06)
        } else {
            this.tone(260, 0.12, 'triangle', 0.06, 0)
            this.tone(220, 0.15, 'triangle', 0.06, 0.08)
        }
    }

    playWalkout(): void {
        this.haptic([50, 35, 50])
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.tone(220, 0.14, 'sawtooth', 0.07, 0)
        this.tone(174.61, 0.24, 'sawtooth', 0.07, 0.12)
    }

    playShopBuy(): void {
        this.haptic(16)
        if (this.sfxMuted || !this.ctx) {
            return
        }
        this.tone(659.25, 0.09, 'triangle', 0.08, 0)
        this.tone(987.77, 0.16, 'sine', 0.09, 0.06)
    }

    playNightClear(): void {
        this.haptic([20, 30, 20, 30, 40])
        if (this.sfxMuted || !this.ctx) {
            return
        }
        const notes = [440, 554.37, 659.25, 880]
        notes.forEach((n, idx) => {
            this.tone(n, 0.22, 'triangle', 0.08, idx * 0.085)
        })
    }

    playRunOver(): void {
        this.stopPour()
        if (this.sfxMuted || !this.ctx) {
            return
        }
        const notes = [392, 349.23, 311.13, 261.63]
        notes.forEach((n, idx) => {
            this.tone(n, 0.26, 'sine', 0.07, idx * 0.12)
        })
    }

    private startGroove(): void {
        if (this.musicTimer !== null) {
            return
        }
        // Cozy 92 BPM jazz-speakeasy step sequencer (eighth-note steps)
        const stepMs = 326
        const chords = [
            [146.83, 261.63, 329.63, 349.23], // Dm9
            [196.0, 246.94, 329.63, 349.23], // G13
            [130.81, 246.94, 293.66, 329.63], // Cmaj9
            [110.0, 196.0, 261.63, 329.63], // Am7
        ]

        this.musicTimer = globalThis.setInterval(() => {
            if (!this.ctx || this.musicMuted || this.ctx.state !== 'running') {
                return
            }
            const step = this.beatStep % 16
            const bar = Math.floor(this.beatStep / 16) % chords.length
            const chord = chords[bar]

            // Soft Rhodes chord on beat 1 & gentle syncopation on beat 3.5
            if (step === 0 || (step === 10 && this.currentVibe !== 'quiet')) {
                const vol = step === 0 ? 0.028 : 0.018
                for (let i = 1; i < chord.length; i++) {
                    this.tone(chord[i], 0.55, 'sine', vol, 0)
                }
            }

            // Warm upright walking bass
            if (step === 0 || step === 8) {
                const bassNote = step === 0 ? chord[0] : chord[0] * 1.122
                this.tone(bassNote, 0.34, 'triangle', 0.042, 0)
            }

            // Soft brushed snare & hi-hat shimmer when the bar is Buzzing / Electric
            if (
                (this.currentVibe === 'buzzing' ||
                    this.currentVibe === 'electric') &&
                (step === 4 || step === 12)
            ) {
                this.noiseBurst(0.045, 3800, 0.018)
            }
            if (this.currentVibe === 'electric' && step % 2 === 1) {
                this.noiseBurst(0.02, 6500, 0.01)
            }

            this.beatStep += 1
        }, stepMs) as unknown as number
    }

    private stopGroove(): void {
        if (this.musicTimer !== null) {
            globalThis.clearInterval(this.musicTimer)
            this.musicTimer = null
        }
    }

    private tone(
        freq: number,
        duration: number,
        type: OscillatorType,
        volume: number,
        delay: number
    ): void {
        if (!this.ctx) {
            return
        }
        const now = this.ctx.currentTime + delay
        const osc = this.ctx.createOscillator()
        const gain = this.ctx.createGain()
        osc.type = type
        osc.frequency.setValueAtTime(freq, now)
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.linearRampToValueAtTime(volume, now + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
        osc.connect(gain)
        gain.connect(this.ctx.destination)
        osc.start(now)
        osc.stop(now + duration + 0.02)
    }

    private sweep(
        startFreq: number,
        endFreq: number,
        duration: number,
        type: OscillatorType,
        volume: number
    ): void {
        if (!this.ctx) {
            return
        }
        const now = this.ctx.currentTime
        const osc = this.ctx.createOscillator()
        const gain = this.ctx.createGain()
        osc.type = type
        osc.frequency.setValueAtTime(startFreq, now)
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration)
        gain.gain.setValueAtTime(volume, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
        osc.connect(gain)
        gain.connect(this.ctx.destination)
        osc.start(now)
        osc.stop(now + duration + 0.02)
    }

    private noiseBurst(
        duration: number,
        filterFreq: number,
        volume: number
    ): void {
        if (!this.ctx) {
            return
        }
        const now = this.ctx.currentTime
        const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration))
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
        const data = buffer.getChannelData(0)
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1
        }
        const src = this.ctx.createBufferSource()
        src.buffer = buffer
        const filter = this.ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.setValueAtTime(filterFreq, now)
        const gain = this.ctx.createGain()
        gain.gain.setValueAtTime(volume, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
        src.connect(filter)
        filter.connect(gain)
        gain.connect(this.ctx.destination)
        src.start(now)
        src.stop(now + duration + 0.01)
    }
}
