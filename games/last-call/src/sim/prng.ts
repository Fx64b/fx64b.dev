/**
 * Pure deterministic PRNG (Mulberry32) and seed helpers.
 * Zero Math.random() inside simulation so Daily Shifts are 100% reproducible.
 */

export function hashSeed(input: string): number {
    let h = 2166136261 >>> 0
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return h >>> 0
}

export function nextRand(state: number): { value: number; nextState: number } {
    let t = (state + 0x6d2b79f5) | 0
    const nextState = t >>> 0
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    return { value, nextState }
}

export function randRange(
    state: number,
    min: number,
    max: number
): { value: number; nextState: number } {
    const r = nextRand(state)
    return {
        value: min + r.value * (max - min),
        nextState: r.nextState,
    }
}

export function randInt(
    state: number,
    minInclusive: number,
    maxExclusive: number
): { value: number; nextState: number } {
    const r = nextRand(state)
    const span = Math.max(1, maxExclusive - minInclusive)
    return {
        value: minInclusive + Math.floor(r.value * span),
        nextState: r.nextState,
    }
}

export function pickOne<T>(
    state: number,
    items: readonly T[]
): { item: T; nextState: number } {
    const r = randInt(state, 0, items.length)
    return {
        item: items[r.value],
        nextState: r.nextState,
    }
}

export function utcDateString(now: Date = new Date()): string {
    const y = now.getUTCFullYear()
    const m = String(now.getUTCMonth() + 1).padStart(2, '0')
    const d = String(now.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

export function dailySeedForDate(dateStr: string): number {
    return hashSeed(`last-call:daily:${dateStr}`)
}
