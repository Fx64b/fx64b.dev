import { ARCHETYPES, BOTTLE_BY_ID, RECIPE_BY_ID } from './catalog'
import type {
    GlassState,
    GuestState,
    IngredientId,
    PerkId,
    RecipeDef,
    RunState,
    ServeBreakdown,
    ServeGrade,
    VibeTier,
} from './types'

export function getVibeTier(vibe: number): VibeTier {
    if (vibe >= 83) {
        return 'electric'
    }
    if (vibe >= 55) {
        return 'buzzing'
    }
    if (vibe >= 25) {
        return 'cozy'
    }
    return 'quiet'
}

export function getVibeLabel(tier: VibeTier): string {
    switch (tier) {
        case 'quiet':
            return 'Quiet'
        case 'cozy':
            return 'Cozy'
        case 'buzzing':
            return 'Buzzing'
        case 'electric':
            return 'Electric'
    }
}

export function getVibeMultiplier(tier: VibeTier): number {
    switch (tier) {
        case 'quiet':
            return 1.0
        case 'cozy':
            return 1.15
        case 'buzzing':
            return 1.35
        case 'electric':
            return 1.6
    }
}

export function getVibeDrainFactor(tier: VibeTier): number {
    switch (tier) {
        case 'quiet':
            return 1.0
        case 'cozy':
            return 0.92
        case 'buzzing':
            return 0.85
        case 'electric':
            return 0.78
    }
}

export function getNightQuota(night: number): number {
    const n = Math.max(1, night)
    if (n === 1) {
        return 115
    }
    return Math.round(115 + (n - 1) * 48 + (n - 1) * (n - 1) * 11)
}

export function getGlassIngredientTotals(
    glass: GlassState
): Record<IngredientId, number> {
    const totals: Record<IngredientId, number> = {
        whiskey: 0,
        gin: 0,
        citrus: 0,
        soda: 0,
        vermouth: 0,
        cassis: 0,
    }
    for (const layer of glass.layers) {
        totals[layer.ingredient] += layer.amount
    }
    return totals
}

export function getSpiritBonus(
    recipe: RecipeDef,
    perks: Partial<Record<PerkId, number>>
): number {
    let bonus = 0
    if (recipe.ingredients.whiskey && perks.top_whiskey) {
        bonus += 7 * perks.top_whiskey
    }
    if (recipe.ingredients.gin && perks.top_gin) {
        bonus += 7 * perks.top_gin
    }
    if (recipe.ingredients.vermouth && perks.top_vermouth) {
        bonus += 9 * perks.top_vermouth
    }
    if (recipe.ingredients.cassis && perks.top_cassis) {
        bonus += 10 * perks.top_cassis
    }
    return bonus
}

export function evaluateDrink(
    glass: GlassState,
    guest: GuestState,
    state: Pick<RunState, 'streak' | 'vibeTier' | 'perks'>
): ServeBreakdown {
    const recipe = RECIPE_BY_ID[guest.recipeId]
    const archetype = ARCHETYPES[guest.archetype]
    const base = recipe.basePrice
    const spiritBonus = getSpiritBonus(recipe, state.perks)
    const vibeMult = getVibeMultiplier(state.vibeTier)
    const charmMult = guest.charmed
        ? state.perks.silver_tongue
            ? 1.5
            : 1.25
        : 1.0
    const memoryMult = guest.byName ? 1.4 : 1.0
    const vipMult =
        guest.archetype === 'vip' ? (state.perks.vip_rolodex ? 1.55 : 1.3) : 1.0

    const reject = (reason: string, maxError = 1): ServeBreakdown => ({
        grade: 'rejected',
        tip: 0,
        base,
        spiritBonus,
        accuracyMult: 0,
        streakMult: 1,
        perkMult: 0,
        vibeMult,
        charmMult,
        memoryMult,
        vipMult,
        vibeDelta: -9,
        maxError,
        reason,
        recipeName: recipe.name,
    })

    if (glass.spilled) {
        return reject('Overflowed glass — dump it first!')
    }
    if (glass.totalFill < 0.08) {
        return reject('Empty glass!')
    }

    const totals = getGlassIngredientTotals(glass)
    const requiredIds = Object.keys(recipe.ingredients) as IngredientId[]

    // Check unrequested ingredients
    for (const id of Object.keys(totals) as IngredientId[]) {
        const expected = recipe.ingredients[id] ?? 0
        if (expected === 0 && totals[id] > 0.045) {
            return reject(
                `Wrong pour: ${BOTTLE_BY_ID[id].name} not in ${recipe.name}`
            )
        }
    }

    // Check missing required ingredients & compute worst error
    let maxError = 0
    for (const id of requiredIds) {
        const target = recipe.ingredients[id] ?? 0
        const actual = totals[id]
        if (actual < 0.04) {
            return reject(`Missing ${BOTTLE_BY_ID[id].name}!`)
        }
        const err = Math.abs(actual - target)
        if (err > maxError) {
            maxError = err
        }
    }

    const steadyStacks = state.perks.steady_hand ?? 0
    const criticPenalty = guest.archetype === 'critic' ? -0.015 : 0
    const crispWindow = Math.max(
        0.045,
        0.068 + steadyStacks * 0.025 + criticPenalty
    )
    const goodWindow = Math.max(
        0.11,
        0.145 + steadyStacks * 0.032 + criticPenalty
    )

    // Prep step misses
    let missedSteps = 0
    const missingNotes: string[] = []
    if (recipe.ice && !glass.hasIce) {
        missedSteps += 1
        missingNotes.push('no ice')
    }
    if (recipe.mix !== 'none' && !glass.mixDone) {
        missedSteps += 1
        missingNotes.push(recipe.mix === 'shake' ? 'unshaken' : 'unstirred')
    }
    if (recipe.garnish !== 'none' && !glass.hasGarnish) {
        missedSteps += 1
        missingNotes.push('no garnish')
    }

    let grade: ServeGrade
    let reason: string
    if (maxError <= crispWindow && missedSteps === 0) {
        grade = 'crisp'
        reason = 'CRISP POUR!'
    } else if (maxError <= goodWindow && missedSteps <= 1) {
        grade = 'good'
        reason = missedSteps === 1 ? `GOOD (${missingNotes[0]})` : 'GOOD POUR'
    } else {
        grade = 'sloppy'
        reason =
            missingNotes.length > 0
                ? `SLOPPY (${missingNotes.join(', ')})`
                : 'SLOPPY RATIO'
    }

    const accuracyMult = grade === 'crisp' ? 1.25 : grade === 'good' ? 1.0 : 0.6

    const effectiveStreak = grade === 'sloppy' ? 0 : state.streak + 1
    const streakMult = 1 + Math.min(effectiveStreak, 10) * 0.12

    let perkMult = 0
    if (recipe.mix !== 'none' && glass.mixDone && state.perks.flair_shaker) {
        perkMult += 0.35 * state.perks.flair_shaker
    }
    if (
        recipe.garnish !== 'none' &&
        glass.hasGarnish &&
        state.perks.golden_garnish
    ) {
        perkMult += 0.3 * state.perks.golden_garnish
    }

    const totalMult =
        accuracyMult *
        (streakMult + perkMult) *
        vibeMult *
        charmMult *
        memoryMult *
        vipMult

    const tip = Math.max(4, Math.round((base + spiritBonus) * totalMult))

    let rawVibeDelta = grade === 'crisp' ? 10 : grade === 'good' ? 5 : -4
    if (rawVibeDelta > 0) {
        rawVibeDelta = Math.round(rawVibeDelta * archetype.vibeBonus)
        if (
            recipe.mix !== 'none' &&
            glass.mixDone &&
            state.perks.flair_shaker
        ) {
            rawVibeDelta += 3 * state.perks.flair_shaker
        }
    }

    return {
        grade,
        tip,
        base,
        spiritBonus,
        accuracyMult,
        streakMult,
        perkMult,
        vibeMult,
        charmMult,
        memoryMult,
        vipMult,
        vibeDelta: rawVibeDelta,
        maxError,
        reason,
        recipeName: recipe.name,
    }
}

export function formatReceiptText(state: RunState): string {
    const modeHeader =
        state.mode === 'daily' && state.dateStr
            ? `LAST CALL • DAILY ${state.dateStr}`
            : `LAST CALL • NIGHT SHIFT`
    const peakTier = getVibeTier(state.peakVibe)
    const vibeIcon =
        peakTier === 'electric'
            ? '⚡'
            : peakTier === 'buzzing'
              ? '🔥'
              : peakTier === 'cozy'
                ? '🕯️'
                : '🌙'

    const nightBadges = state.nightHistory
        .map((n) =>
            n.cleared ? (n.peakVibe === 'electric' ? '⚡' : '🍸') : '❌'
        )
        .join('')

    const lines = [
        `🍸 ${modeHeader}`,
        `Nights Survived: ${state.nightHistory.filter((n) => n.cleared).length} (Reached Night ${state.night})`,
        `Total Tab: $${state.totalCash.toLocaleString()} | Peak Vibe: ${vibeIcon} ${getVibeLabel(peakTier)}`,
        `Drinks: ${state.drinksServed} (${state.crispCount} Crisp) | Banter Wins: ${state.banterWins}`,
        state.bestDrinkTip > 0
            ? `Top Pour: ${state.bestDrinkName} ($${state.bestDrinkTip})`
            : null,
        nightBadges ? `Shift Log: ${nightBadges}` : null,
        `fx64b.dev/tools/last-call`,
    ].filter((line): line is string => line !== null)

    return lines.join('\n')
}
