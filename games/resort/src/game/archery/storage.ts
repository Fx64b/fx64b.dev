// The best archery round, in localStorage with the 'resort:' prefix. Every
// access is guarded: the game works without storage.
import type { KeyValueStore } from '../storage'

export const ARCHERY_BEST_KEY = 'resort:archery-best'

export interface ArcheryBest {
    /** Total out of 90. */
    total: number
    /** Arrows in the X ring. */
    xs: number
    /** Score of each arrow, in order (0 for a miss). */
    arrows: number[]
    /** Date of the round, YYYY-MM-DD (UTC). */
    date: string
}

function defaultStore(): KeyValueStore | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage
    } catch {
        return null
    }
}

function isBest(v: unknown): v is ArcheryBest {
    const b = v as ArcheryBest | null
    return (
        !!b &&
        typeof b.total === 'number' &&
        Number.isFinite(b.total) &&
        typeof b.xs === 'number' &&
        Array.isArray(b.arrows)
    )
}

/** True if round `a` is better than `b`: a higher total, then more Xs. */
export function betterRound(
    a: Pick<ArcheryBest, 'total' | 'xs'>,
    b: Pick<ArcheryBest, 'total' | 'xs'> | null
): boolean {
    if (!b) {
        return true
    }
    return a.total > b.total || (a.total === b.total && a.xs > b.xs)
}

export interface ArcheryStorage {
    best(): ArcheryBest | null
    /** Keep a complete round if it is better than the best. A tie keeps
     *  the older round. Returns true if it was saved. */
    saveBest(r: ArcheryBest): boolean
}

export function createArcheryStorage(
    store: KeyValueStore | null = defaultStore()
): ArcheryStorage {
    const storage: ArcheryStorage = {
        best() {
            try {
                const raw = store?.getItem(ARCHERY_BEST_KEY)
                const v: unknown = raw ? JSON.parse(raw) : null
                return isBest(v) ? v : null
            } catch {
                return null
            }
        },
        saveBest(r) {
            if (!betterRound(r, storage.best())) {
                return false
            }
            try {
                store?.setItem(ARCHERY_BEST_KEY, JSON.stringify(r))
                return true
            } catch {
                return false
            }
        },
    }
    return storage
}
