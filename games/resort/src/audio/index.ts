// Resort sound: a calm ambient bed and soft effects, all synthesized with
// the Web Audio API. The context is created on the first user gesture, and
// every call is safe (and silent) when Web Audio is missing or blocked.
import type { ClubId, ShotResult } from '../physics'
import type { Vec3 } from '../shared/hole'
import { type Ambient, createAmbient } from './ambient'
import { type CartSound, createCartSound } from './cart'
import {
    type CuePlayer,
    type FlightCue,
    createCuePlayer,
    distanceBetween,
    distanceGain,
    flightCues,
    impactSound,
} from './cues'
import {
    type StepSurface,
    impulseResponse,
    playChime,
    playCup,
    playFootstep,
    playImpact,
    playLanding,
    playLipOut,
    playSplash,
    playTreeHit,
    playUiClick,
    playWhoosh,
} from './fx'
import { type LifeSound, createLifeSound } from './life'
import { type Music, createMusic } from './music'
import { type Shore, createShore } from './shore'
import {
    type VehicleSoundKind,
    type VehicleSounds,
    createVehicleSounds,
} from './vehicles'

export * from './cues'
export * from './score'
export { STRONG_WIND, windParams } from './ambient'
export { SHORE_FAR, SHORE_NEAR, shoreLevel } from './shore'
export type { StepSurface } from './fx'
export { motorLevel, motorPitch, tyreLevel } from './cart'
export {
    type VehicleSoundKind,
    freewheelRate,
    planeWindLevel,
    vehicleMotorLevel,
    vehiclePitch,
} from './vehicles'

/** menu: title and menus; round: golf; explore: walking on the island. */
export type AudioScene = 'menu' | 'round' | 'explore'

export interface AudioInfo {
    /** False if the browser has no Web Audio (or it failed to start). */
    supported: boolean
    enabled: boolean
    /** The music setting (the master toggle still mutes it). */
    music: boolean
    /** State of the AudioContext, or 'none' before the first gesture. */
    state: string
    volume: number
}

export interface GameAudio {
    /** Sound on or off (the mute toggle). */
    enabled(): boolean
    setEnabled(on: boolean): void
    /** Background music on or off; `setEnabled(false)` mutes it too. */
    musicEnabled(): boolean
    setMusicEnabled(on: boolean): void
    /** The seed of the music (the hole seed): each hole sounds its own. */
    setMusicSeed(seed: string): void
    /** Master volume 0..1. */
    setVolume(v: number): void
    /** A user gesture happened. The audio also listens for it itself. */
    unlock(): void
    /** Menus are a little quieter than the round and the walk. */
    setScene(scene: AudioScene): void
    /** 0..1: how near the sea is (use shoreLevel on the coast distance). */
    setShore(level: number): void
    /** One footstep; `intensity` 0..1 follows the walk speed. */
    footstep(surface: StepSurface, intensity: number): void
    /** The golf cart: `on` while the player drives, `speed` 0..1 of the top
     *  speed (the pitch of the motor), `grit` 0..1 the tyre noise of the
     *  surface. Call it every frame of a drive, and once with `on` false. */
    setCart(on: boolean, speed: number, grit: number): void
    /** A creak of the cart over a bump; `strength` 0..1. */
    cartCreak(strength: number): void
    /** The bike, the jetski or the seaplane that the player rides (null:
     *  none). `drive`, `rush` and `extra` are 0..1 (VehicleSound in
     *  game/vehicles/types.ts). Call it every frame of a ride, and once
     *  with null at the end. */
    setVehicle(
        kind: VehicleSoundKind | null,
        drive: number,
        rush: number,
        extra: number
    ): void
    /** A splash of the jetski or the seaplane, or a rattle of the bike;
     *  `strength` 0..1. */
    vehicleBump(kind: VehicleSoundKind, strength: number): void
    /** The sounds of the island life (crowd murmur, laughs, distant golf
     *  shots, "Fore!"); see audio/life.ts. */
    readonly life: {
        setCrowd(level: number): void
        laugh(gain: number): void
        shot(gain: number): void
        fore(gain: number): void
    }
    /** Wind speed of the hole in m/s: level and brightness of the wind. */
    setWind(speedMs: number): void
    /** 0..1: the ball flight (height, speed) lifts the wind a little. */
    setFlight(amount: number): void
    /** The camera position, for the distance gain. */
    setListener(pos: Vec3): void
    /** Call every frame: schedules the ambient events. */
    update(): void
    /** The swing and the club on the ball. */
    swing(club: ClubId, power: number): void
    /** A shot starts its playback. `pin` enables the lip-out sound. */
    flightStart(result: ShotResult, pin?: Vec3): void
    /** Playback time of the shot: plays the bounces that are due. */
    flightAdvance(t: number): void
    /** The player skipped: at most the splash or the cup drop plays. */
    flightSkip(): void
    /** The ball stopped: the music comes back up. */
    flightEnd(): void
    /** A soft chime after a holed ball. */
    chime(underPar: boolean): void
    uiClick(): void
    info(): AudioInfo
    dispose(): void
}

export interface AudioOptions {
    /** Start with the sound on. Default true. */
    enabled?: boolean
    /** Start with the music on. Default true. */
    music?: boolean
    /** Seed of the music. */
    musicSeed?: string
    /** Master volume 0..1. Default 0.8. */
    volume?: number
    /** Makes the context; for tests. Default: window.AudioContext. */
    createContext?: () => AudioContext | null
}

/** Level of the ambient bed in a round, in the menus and on a walk. */
const AMBIENT_ROUND = 1
const AMBIENT_MENU = 0.65
const AMBIENT_EXPLORE = 1
/** Level of the sea, under the ambient bed. */
const SHORE_LEVEL = 1
/** Level of the footsteps. */
const STEP_LEVEL = 0.8
const FX_LEVEL = 0.9
/**
 * The music is very faint: under the ambient bed in a round, a little
 * more present (still soft) in the menus, and lower while the ball flies.
 */
export const MUSIC_ROUND = 0.5
export const MUSIC_MENU = 0.7
/** On a walk the music is calm and faint: the island is the sound. */
export const MUSIC_EXPLORE = 0.35
export const MUSIC_FLIGHT_DUCK = 0.5
/** How much of the music goes to the room reverb. */
const MUSIC_ROOM = 2
/** The music fades in slowly: time constant in s. */
const MUSIC_FADE_S = 2.5
const FADE_IN_S = 0.6
const FADE_OUT_S = 0.25

function defaultContext(): AudioContext | null {
    if (typeof window === 'undefined') {
        return null
    }
    const w = window as unknown as {
        AudioContext?: typeof AudioContext
        webkitAudioContext?: typeof AudioContext
    }
    const Ctor = w.AudioContext ?? w.webkitAudioContext
    return Ctor ? new Ctor({ latencyHint: 'interactive' }) : null
}

interface Graph {
    ctx: AudioContext
    /** Effects go in here (dry, plus a little room). */
    fx: GainNode
    ambientBus: GainNode
    volume: GainNode
    /** 0 when muted or the page is hidden, else 1. */
    fade: GainNode
    ambient: Ambient
    shore: Shore
    /** Footsteps go in here (dry). */
    steps: GainNode
    /** Level of the music: setting, scene and flight. */
    musicBus: GainNode
    /** Dips for a moment under the splash and the cup drop. */
    musicDuck: GainNode
    /** Made when the music is first on. */
    music: Music | null
    /** Made when the player first drives a cart. */
    cart: CartSound | null
    /** Made when the player first rides a bike, a jetski or the seaplane. */
    vehicles: VehicleSounds | null
    life: LifeSound | null
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v
}

export function createAudio(opts: AudioOptions = {}): GameAudio {
    const make = opts.createContext ?? defaultContext
    let on = opts.enabled ?? true
    let musicOn = opts.music ?? true
    let musicSeed = opts.musicSeed ?? 'resort'
    let inFlight = false
    let volume = clamp01(opts.volume ?? 0.8)
    let supported = true
    let unlocked = false
    let graph: Graph | null = null
    let scene: AudioScene = 'menu'
    let wind = 0
    let shoreAt = 0
    let cartOn = false
    let cartSpeed = 0
    let cartGrit = 0
    let rideKind: VehicleSoundKind | null = null
    let rideDrive = 0
    let rideRush = 0
    let rideExtra = 0
    let listener: Vec3 | null = null
    let cues: CuePlayer | null = null
    let suspendTimer: ReturnType<typeof setTimeout> | null = null

    function hidden(): boolean {
        return typeof document !== 'undefined' && document.hidden === true
    }

    function build(): Graph | null {
        const ctx = make()
        if (!ctx) {
            return null
        }
        // A gentle compressor and a limiter-like second stage keep the
        // sum of wind, birds and effects away from clipping.
        const comp = ctx.createDynamicsCompressor()
        comp.threshold.value = -20
        comp.knee.value = 14
        comp.ratio.value = 5
        comp.attack.value = 0.004
        comp.release.value = 0.22
        const ceiling = ctx.createGain()
        ceiling.gain.value = 0.85
        comp.connect(ceiling).connect(ctx.destination)

        const fade = ctx.createGain()
        fade.gain.value = 0
        fade.connect(comp)
        const vol = ctx.createGain()
        vol.gain.value = volume
        vol.connect(fade)

        const room = ctx.createConvolver()
        room.buffer = impulseResponse(ctx)
        const roomReturn = ctx.createGain()
        roomReturn.gain.value = 0.5
        room.connect(roomReturn).connect(vol)

        const fx = ctx.createGain()
        fx.gain.value = FX_LEVEL
        fx.connect(vol)
        const fxSend = ctx.createGain()
        fxSend.gain.value = 0.16
        fx.connect(fxSend).connect(room)

        const ambientBus = ctx.createGain()
        ambientBus.gain.value = ambientLevel()
        ambientBus.connect(vol)
        const ambientRoom = ctx.createGain()
        ambientRoom.gain.value = 3
        ambientRoom.connect(room)
        const ambient = createAmbient(ctx, ambientBus, ambientRoom)
        ambient.setWind(wind)
        const shoreBus = ctx.createGain()
        shoreBus.gain.value = SHORE_LEVEL
        shoreBus.connect(ambientBus)
        const shore = createShore(ctx, shoreBus, ambientRoom)
        shore.setLevel(shoreAt)
        const steps = ctx.createGain()
        steps.gain.value = STEP_LEVEL
        steps.connect(vol)

        const musicDuck = ctx.createGain()
        musicDuck.connect(vol)
        // A little room on the music, after its level and ducking.
        const musicRoom = ctx.createGain()
        musicRoom.gain.value = MUSIC_ROOM
        musicDuck.connect(musicRoom).connect(room)
        const musicBus = ctx.createGain()
        musicBus.gain.value = 0
        musicBus.connect(musicDuck)
        return {
            ctx,
            fx,
            ambientBus,
            volume: vol,
            fade,
            ambient,
            shore,
            steps,
            musicBus,
            musicDuck,
            music: null,
            cart: null,
            vehicles: null,
            life: null,
        }
    }

    function ambientLevel(): number {
        return scene === 'menu'
            ? AMBIENT_MENU
            : scene === 'explore'
              ? AMBIENT_EXPLORE
              : AMBIENT_ROUND
    }

    function musicLevel(): number {
        if (!musicOn) {
            return 0
        }
        const base =
            scene === 'menu'
                ? MUSIC_MENU
                : scene === 'explore'
                  ? MUSIC_EXPLORE
                  : MUSIC_ROUND
        return base * (inFlight ? MUSIC_FLIGHT_DUCK : 1)
    }

    /** Make the music if it is wanted, and move its level. */
    function syncMusic(timeConstant = 0.5): void {
        const g = graph
        if (!g) {
            return
        }
        try {
            if (musicOn && !g.music) {
                g.music = createMusic(g.ctx, g.musicBus, musicSeed)
                timeConstant = MUSIC_FADE_S
            }
            g.musicBus.gain.setTargetAtTime(
                musicLevel(),
                g.ctx.currentTime,
                timeConstant
            )
        } catch {
            // Ignore.
        }
    }

    /** A short dip of the music under an important sound. */
    function duckMusic(t: number): void {
        const g = graph
        if (g) {
            g.musicDuck.gain.setTargetAtTime(0.35, t, 0.08)
            g.musicDuck.gain.setTargetAtTime(1, t + 2, 0.9)
        }
    }

    /** Bring the context and the fade in line with the wanted state. */
    function sync(): void {
        const want = on && unlocked && !hidden()
        if (want && !graph && supported) {
            try {
                graph = build()
            } catch {
                graph = null
            }
            if (!graph) {
                supported = false
            }
            syncMusic()
        }
        const g = graph
        if (!g) {
            return
        }
        if (suspendTimer) {
            clearTimeout(suspendTimer)
            suspendTimer = null
        }
        try {
            const now = g.ctx.currentTime
            if (want) {
                if (g.ctx.state !== 'running') {
                    void g.ctx.resume().catch(() => {})
                }
                g.fade.gain.setTargetAtTime(1, now, FADE_IN_S / 3)
            } else {
                g.fade.gain.setTargetAtTime(0, now, FADE_OUT_S / 3)
                // Let the fade end, then stop the audio clock.
                suspendTimer = setTimeout(
                    () => {
                        suspendTimer = null
                        if (g.ctx.state === 'running') {
                            void g.ctx.suspend().catch(() => {})
                        }
                    },
                    FADE_OUT_S * 1000 + 150
                )
            }
        } catch {
            // A closed or broken context: stay silent.
        }
    }

    /** The graph if a sound can play now, else null. */
    function live(): Graph | null {
        return graph && on && unlocked && !hidden() ? graph : null
    }

    function fxAt(position?: Vec3): number {
        return position && listener
            ? distanceGain(distanceBetween(listener, position))
            : 1
    }

    function play(fn: (g: Graph, t: number) => void): void {
        const g = live()
        if (!g) {
            return
        }
        try {
            fn(g, g.ctx.currentTime + 0.012)
        } catch {
            // Never let a sound break the game.
        }
    }

    function playCue(cue: FlightCue): void {
        const gain = cue.intensity * fxAt(cue.position)
        play((g, t) => {
            switch (cue.kind) {
                case 'bounce':
                    if (cue.sound) {
                        playLanding(g.ctx, g.fx, t, cue.sound, gain)
                    }
                    break
                case 'splash':
                    playSplash(g.ctx, g.fx, t, 0.45 + 0.55 * gain)
                    duckMusic(t)
                    break
                case 'cup':
                    playCup(g.ctx, g.fx, t, Math.max(0.5, gain))
                    duckMusic(t)
                    break
                case 'lip':
                    playLipOut(g.ctx, g.fx, t, Math.max(0.5, gain))
                    break
                case 'tree':
                    playTreeHit(g.ctx, g.fx, t, cue.part ?? 'canopy', gain)
                    break
            }
        })
    }

    const onGesture = (): void => {
        const first = !unlocked
        unlocked = true
        // Also wakes a context that the system interrupted.
        if (first || (graph && on && graph.ctx.state !== 'running')) {
            sync()
        }
    }
    const onVisibility = (): void => sync()
    const GESTURES = [
        'pointerdown',
        'pointerup',
        'touchend',
        'click',
        'keydown',
    ] as const
    if (typeof window !== 'undefined') {
        for (const type of GESTURES) {
            window.addEventListener(type, onGesture, {
                capture: true,
                passive: true,
            })
        }
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibility)
    }

    return {
        enabled: () => on,
        setEnabled(v) {
            if (on !== v) {
                on = v
                sync()
            }
        },
        musicEnabled: () => musicOn,
        setMusicEnabled(v) {
            if (musicOn !== v) {
                musicOn = v
                syncMusic(v ? 1.2 : 0.4)
            }
        },
        setMusicSeed(seed) {
            musicSeed = seed
            graph?.music?.setSeed(seed)
        },
        setVolume(v) {
            volume = clamp01(v)
            const g = graph
            if (g) {
                try {
                    g.volume.gain.setTargetAtTime(
                        volume,
                        g.ctx.currentTime,
                        0.05
                    )
                } catch {
                    // Ignore.
                }
            }
        },
        unlock: onGesture,
        setScene(s) {
            if (scene === s) {
                return
            }
            scene = s
            const g = graph
            if (g) {
                try {
                    g.ambientBus.gain.setTargetAtTime(
                        ambientLevel(),
                        g.ctx.currentTime,
                        0.6
                    )
                } catch {
                    // Ignore.
                }
            }
            syncMusic(1.5)
        },
        setWind(speedMs) {
            wind = Number.isFinite(speedMs) ? Math.max(0, speedMs) : 0
            graph?.ambient.setWind(wind)
        },
        setFlight(amount) {
            graph?.ambient.setFlight(amount)
        },
        setShore(level) {
            shoreAt = Number.isFinite(level) ? clamp01(level) : 0
            graph?.shore.setLevel(shoreAt)
        },
        footstep(surface, intensity) {
            play((g, t) =>
                playFootstep(g.ctx, g.steps, t, surface, clamp01(intensity))
            )
        },
        setCart(o, speed, grit) {
            cartOn = o
            cartSpeed = speed
            cartGrit = grit
        },
        cartCreak(strength) {
            play((g, t) => g.cart?.creak(t, clamp01(strength)))
        },
        life: {
            setCrowd: (level) => play((g) => g.life?.setCrowd(level)),
            laugh: (gain) => play((g) => g.life?.laugh(gain)),
            shot: (gain) => play((g) => g.life?.shot(gain)),
            fore: (gain) => play((g) => g.life?.fore(gain)),
        },
        setVehicle(kind, drive, rush, extra) {
            rideKind = kind
            rideDrive = drive
            rideRush = rush
            rideExtra = extra
        },
        vehicleBump(kind, strength) {
            play((g, t) => g.vehicles?.bump(t, kind, clamp01(strength)))
        },
        setListener(pos) {
            // Copied into one object: no allocation per frame.
            if (listener) {
                listener.x = pos.x
                listener.y = pos.y
                listener.z = pos.z
            } else {
                listener = { x: pos.x, y: pos.y, z: pos.z }
            }
        },
        update() {
            const g = live()
            if (g && g.ctx.state === 'running') {
                try {
                    g.ambient.tick(g.ctx.currentTime)
                    g.shore.tick(g.ctx.currentTime)
                    if (cartOn && !g.cart) {
                        g.cart = createCartSound(g.ctx, g.steps)
                    }
                    if (g.cart) {
                        g.cart.set(cartOn, cartSpeed, cartGrit)
                        g.cart.tick(g.ctx.currentTime)
                    }
                    if (rideKind && !g.vehicles) {
                        g.vehicles = createVehicleSounds(g.ctx, g.steps)
                    }
                    if (g.vehicles) {
                        g.vehicles.set(rideKind, rideDrive, rideRush, rideExtra)
                        g.vehicles.tick(g.ctx.currentTime)
                    }
                    g.life ??= createLifeSound(g.ctx, g.ambientBus)
                    g.life.tick(g.ctx.currentTime)
                    if (musicOn) {
                        g.music?.tick(g.ctx.currentTime)
                    }
                } catch {
                    // Ignore.
                }
            }
        },
        swing(club, power) {
            const kind = impactSound(club)
            play((g, t) => {
                if (kind !== 'putter') {
                    playWhoosh(g.ctx, g.fx, t, power)
                }
                // The whoosh peaks as the club meets the ball.
                const hit = kind === 'putter' ? t : t + 0.085
                playImpact(g.ctx, g.fx, hit, kind, power)
            })
        },
        flightStart(result, pin) {
            cues = createCuePlayer(flightCues(result, pin))
            inFlight = true
            syncMusic(0.4)
        },
        flightEnd() {
            if (inFlight) {
                inFlight = false
                syncMusic(1.5)
            }
        },
        flightAdvance(t) {
            if (cues) {
                for (const cue of cues.advance(t)) {
                    playCue(cue)
                }
            }
        },
        flightSkip() {
            if (cues) {
                for (const cue of cues.skip()) {
                    playCue(cue)
                }
            }
        },
        chime(underPar) {
            play((g, t) => playChime(g.ctx, g.fx, t + 0.5, underPar))
        },
        uiClick() {
            play((g, t) => playUiClick(g.ctx, g.fx, t))
        },
        info: () => ({
            supported,
            enabled: on,
            music: musicOn,
            state: graph ? graph.ctx.state : 'none',
            volume,
        }),
        dispose() {
            if (typeof window !== 'undefined') {
                for (const type of GESTURES) {
                    window.removeEventListener(type, onGesture, {
                        capture: true,
                    })
                }
            }
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', onVisibility)
            }
            if (suspendTimer) {
                clearTimeout(suspendTimer)
                suspendTimer = null
            }
            const g = graph
            graph = null
            cues = null
            if (g) {
                try {
                    g.ambient.dispose()
                    g.shore.dispose()
                    g.cart?.dispose()
                    g.vehicles?.dispose()
                    g.life?.dispose()
                    g.music?.dispose()
                    void g.ctx.close().catch(() => {})
                } catch {
                    // Ignore.
                }
            }
        },
    }
}
