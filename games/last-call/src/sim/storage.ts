import { getVibeTier } from './scoring'
import type { RunState, SavedRecords } from './types'

const STORAGE_KEY = 'last-call:records:v1'

export function emptyRecords(): SavedRecords {
    return {
        bestNight: 0,
        bestCash: 0,
        bestStreak: 0,
        bestDrinkTip: 0,
        bestDrinkName: '',
        dailyCompleted: {},
    }
}

export function loadRecords(): SavedRecords {
    try {
        const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
        if (!raw) {
            return emptyRecords()
        }
        const parsed = JSON.parse(raw) as Partial<SavedRecords>
        return {
            bestNight: parsed.bestNight ?? 0,
            bestCash: parsed.bestCash ?? 0,
            bestStreak: parsed.bestStreak ?? 0,
            bestDrinkTip: parsed.bestDrinkTip ?? 0,
            bestDrinkName: parsed.bestDrinkName ?? '',
            dailyCompleted: parsed.dailyCompleted ?? {},
        }
    } catch {
        return emptyRecords()
    }
}

export function saveRunRecord(state: RunState): SavedRecords {
    const records = loadRecords()
    const survived = state.nightHistory.filter((n) => n.cleared).length
    if (survived > records.bestNight) {
        records.bestNight = survived
    }
    if (state.totalCash > records.bestCash) {
        records.bestCash = state.totalCash
    }
    if (state.bestStreak > records.bestStreak) {
        records.bestStreak = state.bestStreak
    }
    if (state.bestDrinkTip > records.bestDrinkTip) {
        records.bestDrinkTip = state.bestDrinkTip
        records.bestDrinkName = state.bestDrinkName
    }

    if (state.mode === 'daily' && state.dateStr) {
        const prev = records.dailyCompleted[state.dateStr]
        if (!prev || state.totalCash > prev.totalCash) {
            records.dailyCompleted[state.dateStr] = {
                night: state.night,
                totalCash: state.totalCash,
                peakVibe: getVibeTier(state.peakVibe),
            }
        }
    }

    try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(records))
    } catch {
        // Ignore storage quota or private-mode errors
    }

    return records
}
