// Local results and settings. Every access is guarded: storage can be full,
// blocked or missing (private mode, iframes), and the game must still work.

/** The official result of a daily challenge. */
export interface DailyResult {
    /** Island hole number (1..9). */
    hole: number
    strokes: number
    par: number
    putts: number
    penalties: number
    bunkers: number
    /** Island version of the hole that was played. */
    version: number
}

/** The best complete 9-hole round. */
export interface BestRound {
    strokes: number
    par: number
    /** Strokes per hole, hole 1 first. */
    holes: number[]
    /** Date of the round, YYYY-MM-DD (UTC). */
    date: string
    version: number
}

const PREFIX = 'resort:'
const RESULTS_KEY = `${PREFIX}daily-results`
const BEST_ROUND_KEY = `${PREFIX}best-round`
const HINT_KEY = `${PREFIX}hint-dismissed`
const WALK_HINT_KEY = `${PREFIX}walk-hint-dismissed`
const SOUND_KEY = `${PREFIX}sound`
const MUSIC_KEY = `${PREFIX}music`

export interface KeyValueStore {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
}

function defaultStore(): KeyValueStore | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage
    } catch {
        return null
    }
}

function isBestRound(v: unknown): v is BestRound {
    const r = v as BestRound | null
    return (
        !!r &&
        typeof r.strokes === 'number' &&
        typeof r.par === 'number' &&
        Array.isArray(r.holes)
    )
}

export function createStorage(store: KeyValueStore | null = defaultStore()) {
    function read<T>(key: string, fallback: T): T {
        try {
            const raw = store?.getItem(key)
            return raw ? (JSON.parse(raw) as T) : fallback
        } catch {
            return fallback
        }
    }

    function write(key: string, value: unknown): void {
        try {
            store?.setItem(key, JSON.stringify(value))
        } catch {
            // Ignore: the result is only lost for the next visit.
        }
    }

    return {
        /** All official daily results, by date (YYYY-MM-DD). */
        results(): Record<string, DailyResult> {
            const all = read<unknown>(RESULTS_KEY, {})
            return all && typeof all === 'object'
                ? (all as Record<string, DailyResult>)
                : {}
        },
        result(date: string): DailyResult | null {
            return this.results()[date] ?? null
        },
        /**
         * Save the official result of a daily challenge. The first full
         * play is official, so an existing result is never replaced.
         */
        saveResult(date: string, r: DailyResult): boolean {
            const all = this.results()
            if (all[date]) {
                return false
            }
            all[date] = r
            write(RESULTS_KEY, all)
            return true
        },
        bestRound(): BestRound | null {
            const r = read<unknown>(BEST_ROUND_KEY, null)
            return isBestRound(r) ? r : null
        },
        /**
         * Keep a complete round if it is the best so far (fewest strokes;
         * a tie keeps the older round). Returns true if it was saved.
         */
        saveRound(r: BestRound): boolean {
            const best = this.bestRound()
            if (best && best.strokes <= r.strokes) {
                return false
            }
            write(BEST_ROUND_KEY, r)
            return true
        },
        hintDismissed(): boolean {
            return read<boolean>(HINT_KEY, false)
        },
        dismissHint(): void {
            write(HINT_KEY, true)
        },
        walkHintDismissed(): boolean {
            return read<boolean>(WALK_HINT_KEY, false)
        },
        dismissWalkHint(): void {
            write(WALK_HINT_KEY, true)
        },
        /** Sound (effects and ambience) on or off. On by default. */
        soundOn(): boolean {
            return read<unknown>(SOUND_KEY, true) !== false
        },
        setSoundOn(on: boolean): void {
            write(SOUND_KEY, on)
        },
        /** Background music on or off. On by default. */
        musicOn(): boolean {
            return read<unknown>(MUSIC_KEY, true) !== false
        },
        setMusicOn(on: boolean): void {
            write(MUSIC_KEY, on)
        },
    }
}

export type Storage = ReturnType<typeof createStorage>
