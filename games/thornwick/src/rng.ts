/*
 * The random numbers of the simulation. In a multiplayer game every peer runs
 * the same simulation, so each peer must draw the same numbers in the same
 * order. The state of the generator is in GV.S (rngS, and rngN counts the draws),
 * so a snapshot of the realm carries it.
 *
 * Use rnd() for each choice that changes the realm. Use Math.random only for
 * effects that change nothing but the picture (particles): those run per
 * frame or only where this player can see, so they differ between peers.
 */
import { GV } from './vars'

export function rnd(): number {
    const S = GV.S
    if (!S) {
        return Math.random()
    }
    if (!GV.inTick) {
        // A draw outside a tick is only safe while a new realm is made.
        GV.rnOut = (GV.rnOut || 0) + 1
    }
    S.rngN++
    const a = (S.rngS = (S.rngS + 0x6d2b79f5) | 0)
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    const v = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    // A test hook (perf/determinism.mjs): it logs each draw to find a desync.
    if (GV.rndLog) {
        GV.rndLog(S.rngN, v)
    }
    return v
}
