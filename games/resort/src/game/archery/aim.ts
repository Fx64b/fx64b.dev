// The archer's aim: the slow natural sway of the bow arm, which grows a
// little while the archer draws and grows slowly with fatigue at full draw.

/** Sway at rest (bow down), in rad. */
export const SWAY_REST = 0.0016
/** Sway at a steady full draw, in rad (about 5 cm at 60 m). */
export const SWAY_STEADY = 0.0008
/** Extra sway at the start of the draw; it fades to the full draw. */
export const SWAY_DRAWING = 0.0034
/** Full draw is steady for this long, in s. */
export const FATIGUE_START_S = 2.5
/** After that the sway grows by this much per s ... */
export const FATIGUE_RATE = 0.0008
/** ... up to this extra sway, in rad (about 35 cm at 60 m). */
export const FATIGUE_MAX = 0.0058

/**
 * Sway amplitude in rad. `draw` is 0..1; `fullHoldS` is the time held at
 * full draw, in s.
 */
export function swayAmplitude(
    drawing: boolean,
    draw: number,
    fullHoldS: number
): number {
    if (!drawing) {
        return SWAY_REST
    }
    const d = Math.min(1, Math.max(0, draw))
    if (d < 1) {
        return SWAY_STEADY + SWAY_DRAWING * (1 - d)
    }
    const tired = Math.max(0, fullHoldS - FATIGUE_START_S) * FATIGUE_RATE
    return SWAY_STEADY + Math.min(FATIGUE_MAX, tired)
}

/** A smooth sway pattern: sums of slow sines with fixed phases. */
export interface Sway {
    /** Offsets for time t (s), scaled by the amplitude, in rad. */
    at(t: number, amplitude: number, out: { yaw: number; pitch: number }): void
}

/** `rand` gives the phases (a new pattern for each arrow). */
export function createSway(rand: () => number = Math.random): Sway {
    const p = Array.from({ length: 6 }, () => rand() * Math.PI * 2)
    return {
        at(t, amplitude, out) {
            // Frequencies between 0.2 and 1.1 Hz: the hold of a person.
            const yaw =
                0.55 * Math.sin(2 * Math.PI * 0.23 * t + p[0]) +
                0.3 * Math.sin(2 * Math.PI * 0.61 * t + p[1]) +
                0.15 * Math.sin(2 * Math.PI * 1.07 * t + p[2])
            // The breath moves the bow up and down a little more slowly.
            const pitch =
                0.5 * Math.sin(2 * Math.PI * 0.19 * t + p[3]) +
                0.32 * Math.sin(2 * Math.PI * 0.47 * t + p[4]) +
                0.18 * Math.sin(2 * Math.PI * 0.93 * t + p[5])
            out.yaw = yaw * amplitude
            out.pitch = pitch * amplitude
        },
    }
}
