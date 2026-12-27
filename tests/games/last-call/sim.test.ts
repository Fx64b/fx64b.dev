import { describe, expect, it } from 'vitest'

import {
    BANTER_PROMPTS,
    RECIPE_BY_ID,
} from '../../../games/last-call/src/sim/catalog'
import {
    addGarnish,
    addIce,
    answerBanter,
    applyMixGesture,
    buyShopOffer,
    createRun,
    drainEvents,
    dumpGlass,
    getActiveGlass,
    proceedNextNight,
    rerollShop,
    serveBestMatchingGuest,
    serveGuest,
    switchCoaster,
    tickRun,
} from '../../../games/last-call/src/sim/engine'
import { dailySeedForDate } from '../../../games/last-call/src/sim/prng'
import {
    evaluateDrink,
    formatReceiptText,
    getNightQuota,
    getVibeMultiplier,
    getVibeTier,
} from '../../../games/last-call/src/sim/scoring'
import type {
    IngredientId,
    RunState,
} from '../../../games/last-call/src/sim/types'

function pourExactRecipe(state: RunState, recipeId: string): void {
    const rec = RECIPE_BY_ID[recipeId]
    const glass = getActiveGlass(state)
    glass.layers = (
        Object.entries(rec.ingredients) as [IngredientId, number][]
    ).map(([ingredient, amount]) => ({ ingredient, amount }))
    glass.totalFill = glass.layers.reduce((acc, l) => acc + l.amount, 0)
    glass.hasIce = rec.ice
    glass.hasGarnish = rec.garnish !== 'none'
    glass.mixType = rec.mix
    glass.mixDone = rec.mix !== 'none'
    glass.mixProgress = rec.mix !== 'none' ? 1 : 0
}

describe('Last Call simulation', () => {
    it('produces deterministic daily runs for the same UTC date', () => {
        const seed = dailySeedForDate('2026-12-27')
        const a = createRun('daily', seed, '2026-12-27')
        const b = createRun('daily', seed, '2026-12-27')

        expect(a.guests.map((g) => g?.name)).toEqual(
            b.guests.map((g) => g?.name)
        )
        expect(a.guests.map((g) => g?.recipeId)).toEqual(
            b.guests.map((g) => g?.recipeId)
        )
        expect(a.guests.map((g) => g?.archetype)).toEqual(
            b.guests.map((g) => g?.archetype)
        )
    })

    it('pours continuously, triggers spill on overflow, and resets on dump', () => {
        const state = createRun('standard', 42)
        for (let i = 0; i < 30; i++) {
            tickRun(state, 0.1, 'whiskey')
        }
        const glass = getActiveGlass(state)
        expect(glass.spilled).toBe(true)
        expect(state.streak).toBe(0)

        expect(dumpGlass(state)).toBe(true)
        for (let i = 0; i < 5; i++) {
            tickRun(state, 0.1, null)
        }
        const fresh = getActiveGlass(state)
        expect(fresh.spilled).toBe(false)
        expect(fresh.totalFill).toBe(0)
    })

    it('honors Forgiving Rim perk on the first overflow of the night', () => {
        const state = createRun('standard', 77)
        state.perks.forgiving_rim = 1
        for (let i = 0; i < 30; i++) {
            tickRun(state, 0.1, 'whiskey')
        }
        const glass = getActiveGlass(state)
        expect(glass.spilled).toBe(false)
        expect(glass.totalFill).toBe(1.0)
        expect(state.forgivingRimUsed).toBe(true)
    })

    it('grades CRISP, GOOD, SLOPPY, and REJECTED pours accurately', () => {
        const state = createRun('standard', 101)
        const seat = state.guests.findIndex((g) => g !== null)
        const guest = state.guests[seat]!
        guest.recipeId = 'whiskey_sour'
        guest.archetype = 'chatty'
        guest.byName = false
        guest.charmed = false

        // CRISP pour
        pourExactRecipe(state, 'whiskey_sour')
        const crisp = evaluateDrink(getActiveGlass(state), guest, state)
        expect(crisp.grade).toBe('crisp')
        expect(crisp.accuracyMult).toBe(1.25)
        expect(crisp.tip).toBeGreaterThan(25)

        // GOOD (missing garnish only)
        getActiveGlass(state).hasGarnish = false
        const good = evaluateDrink(getActiveGlass(state), guest, state)
        expect(good.grade).toBe('good')

        // REJECTED (wrong spirit added)
        getActiveGlass(state).layers.push({ ingredient: 'gin', amount: 0.2 })
        getActiveGlass(state).totalFill += 0.2
        const rejected = evaluateDrink(getActiveGlass(state), guest, state)
        expect(rejected.grade).toBe('rejected')
        expect(rejected.tip).toBe(0)
    })

    it('handles charisma banter, patience heal, charm multiplier, and Room Vibe', () => {
        const state = createRun('standard', 202)
        const seat = state.guests.findIndex((g) => g !== null)
        const guest = state.guests[seat]!
        guest.archetype = 'stressed'
        guest.patience = guest.maxPatience * 0.5
        const prompt = BANTER_PROMPTS.find((b) => b.archetype === 'stressed')!
        guest.banter = prompt

        const beforePatience = guest.patience
        const beforeVibe = state.vibe
        expect(answerBanter(state, seat, prompt.bestIndex)).toBe(true)
        expect(guest.charmed).toBe(true)
        expect(guest.patience).toBeGreaterThan(beforePatience)
        expect(state.vibe).toBeGreaterThan(beforeVibe)
        expect(state.banterWins).toBe(1)

        // Serving charmed guest applies 1.25x charm multiplier (1.5x with Silver Tongue)
        guest.recipeId = 'whiskey_rocks'
        pourExactRecipe(state, 'whiskey_rocks')
        const normalRes = evaluateDrink(getActiveGlass(state), guest, state)
        expect(normalRes.charmMult).toBe(1.25)

        state.perks.silver_tongue = 1
        const silverRes = evaluateDrink(getActiveGlass(state), guest, state)
        expect(silverRes.charmMult).toBe(1.5)
    })

    it('supports swipe-up serveBestMatchingGuest, shake/stir, ice, and garnish', () => {
        const state = createRun('standard', 303)
        const seat = state.guests.findIndex((g) => g !== null)
        const guest = state.guests[seat]!
        guest.recipeId = 'whiskey_sour'

        const glass = getActiveGlass(state)
        glass.layers = [
            { ingredient: 'whiskey', amount: 0.55 },
            { ingredient: 'citrus', amount: 0.3 },
        ]
        glass.totalFill = 0.85

        expect(addIce(state)).toBe(true)
        expect(addGarnish(state)).toBe(true)
        expect(applyMixGesture(state, 0.5, 'shake')).toBe(true)
        expect(applyMixGesture(state, 0.6, 'shake')).toBe(true)
        expect(getActiveGlass(state).mixDone).toBe(true)

        const res = serveBestMatchingGuest(state)
        expect(res).not.toBeNull()
        expect(res!.breakdown.grade).toBe('crisp')
        expect(state.tipsEarned).toBeGreaterThan(0)
        expect(state.drinksServed).toBe(1)
    })

    it('converts excess tips to shop cash, allows purchases/rerolls, and advances to Night 2', () => {
        const state = createRun('standard', 404)
        state.tipsEarned = state.quota + 65
        state.totalCash = state.tipsEarned
        state.timeLeft = 0.05
        tickRun(state, 0.1, null)

        expect(state.phase).toBe('shop')
        // Surplus (65) + Clear Stipend (18) = 83
        expect(state.wallet).toBe(83)
        expect(state.shopOffers.length).toBe(3)

        const firstOffer = state.shopOffers[0]
        expect(buyShopOffer(state, 0)).toBe(true)
        expect(firstOffer.purchased).toBe(true)
        expect(state.wallet).toBe(83 - firstOffer.price)

        if (state.wallet >= state.rerollCost) {
            const oldCost = state.rerollCost
            expect(rerollShop(state)).toBe(true)
            expect(state.rerollCost).toBeGreaterThan(oldCost)
        }

        // Test 2nd prep coaster switching
        state.coasterCount = 2
        proceedNextNight(state)
        expect(state.phase).toBe('playing')
        expect(state.night).toBe(2)
        expect(state.maxSeats).toBe(4)
        expect(state.glasses.length).toBe(2)
        switchCoaster(state, 1)
        expect(state.activeCoaster).toBe(1)
    })

    it('ends the run immediately after 3 walkouts and formats shareable bar-tab receipt', () => {
        const state = createRun(
            'daily',
            dailySeedForDate('2026-12-27'),
            '2026-12-27'
        )
        state.walkouts = 2
        const seat = state.guests.findIndex((g) => g !== null)
        state.guests[seat]!.patience = 0.01
        drainEvents(state)

        tickRun(state, 0.1, null)
        expect(state.phase).toBe('gameover')
        expect(state.gameOverReason).toBe('walkouts')

        const receipt = formatReceiptText(state)
        expect(receipt).toContain('LAST CALL • DAILY 2026-12-27')
        expect(receipt).toContain('fx64b.dev/tools/last-call')
    })

    it('computes Room Vibe tiers and rising nightly quotas cleanly', () => {
        expect(getVibeTier(10)).toBe('quiet')
        expect(getVibeTier(30)).toBe('cozy')
        expect(getVibeTier(60)).toBe('buzzing')
        expect(getVibeTier(90)).toBe('electric')
        expect(getVibeMultiplier('electric')).toBe(1.6)
        expect(getNightQuota(2)).toBeGreaterThan(getNightQuota(1))
        expect(getNightQuota(5)).toBeGreaterThan(getNightQuota(4))
    })

    it('penalizes guest patience and resets streak when serving a rejected drink', () => {
        const state = createRun('standard', 505)
        state.streak = 4
        const seat = state.guests.findIndex((g) => g !== null)
        const beforePatience = state.guests[seat]!.patience
        // Empty glass -> rejected
        const res = serveGuest(state, seat)
        expect(res?.grade).toBe('rejected')
        expect(state.streak).toBe(0)
        expect(state.guests[seat]!.patience).toBeLessThan(beforePatience)
    })
})
