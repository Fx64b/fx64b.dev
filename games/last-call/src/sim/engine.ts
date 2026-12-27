import {
    ARCHETYPES,
    BANTER_PROMPTS,
    BOTTLE_BY_ID,
    GUEST_NAMES,
    PERKS,
    PERK_BY_ID,
    RECIPES,
    RECIPE_BY_ID,
    STARTER_BOTTLES,
} from './catalog'
import { nextRand, pickOne, randInt, randRange } from './prng'
import {
    evaluateDrink,
    getNightQuota,
    getVibeDrainFactor,
    getVibeTier,
} from './scoring'
import type {
    GameMode,
    GlassState,
    GuestArchetype,
    GuestState,
    IngredientId,
    MixMethod,
    NightSummary,
    RecipeDef,
    RunState,
    ServeBreakdown,
    ShopOffer,
} from './types'

const BASE_SHIFT_DURATION = 65
const BASE_POUR_RATE = 0.42
const MAX_WALKOUTS = 3
const DUMP_DURATION = 0.28
const CLEAR_STIPEND = 18

export function createEmptyGlass(autoIce = false): GlassState {
    return {
        layers: [],
        totalFill: 0,
        hasIce: autoIce,
        hasGarnish: false,
        mixProgress: 0,
        mixDone: false,
        mixType: 'none',
        spilled: false,
        rimSaved: false,
        dumpTimer: 0,
        shakeEnergy: 0,
        pourStreamIngredient: null,
    }
}

export function createRun(
    mode: GameMode,
    seed: number,
    dateStr: string | null = null
): RunState {
    const state: RunState = {
        mode,
        seed,
        rngState: seed >>> 0,
        dateStr,
        phase: 'playing',
        night: 1,
        timeLeft: BASE_SHIFT_DURATION,
        shiftDuration: BASE_SHIFT_DURATION,
        tipsEarned: 0,
        quota: getNightQuota(1),
        wallet: 0,
        totalCash: 0,
        walkouts: 0,
        maxWalkouts: MAX_WALKOUTS,
        streak: 0,
        bestStreak: 0,
        vibe: 18,
        peakVibe: 18,
        vibeTier: 'quiet',
        drinksServed: 0,
        nightDrinksServed: 0,
        crispCount: 0,
        nightCrispCount: 0,
        banterWins: 0,
        nightBanterWins: 0,
        bestDrinkTip: 0,
        bestDrinkName: '',
        unlockedBottles: [...STARTER_BOTTLES],
        coasterCount: 1,
        activeCoaster: 0,
        glasses: [createEmptyGlass(false)],
        perks: {},
        forgivingRimUsed: false,
        guests: [null, null, null],
        maxSeats: 3,
        nextGuestId: 1,
        spawnTimer: 0.4,
        shopOffers: [],
        rerollCost: 12,
        nightHistory: [],
        gameOverReason: null,
        events: [],
    }
    startNight(state)
    return state
}

export function startNight(state: RunState): void {
    const shiftBonus = (state.perks.extended_shift ?? 0) * 10
    state.shiftDuration = BASE_SHIFT_DURATION + shiftBonus
    state.timeLeft = state.shiftDuration
    state.tipsEarned = 0
    state.quota = getNightQuota(state.night)
    state.walkouts = 0
    state.nightDrinksServed = 0
    state.nightCrispCount = 0
    state.nightBanterWins = 0
    state.forgivingRimUsed = false
    state.maxSeats = state.night >= 2 ? 4 : 3
    state.guests = Array.from({ length: state.maxSeats }, () => null)

    const autoIce = Boolean(state.perks.auto_ice)
    state.glasses = Array.from({ length: state.coasterCount }, () =>
        createEmptyGlass(autoIce)
    )
    state.activeCoaster = 0

    // Starting vibe: Vinyl Corner perk starts Cozy; otherwise gentle carry-over
    const floorVibe = state.perks.house_dj ? 32 : 16
    state.vibe = Math.max(floorVibe, Math.round(state.vibe * 0.55))
    state.peakVibe = Math.max(state.peakVibe, state.vibe)
    state.vibeTier = getVibeTier(state.vibe)
    state.phase = 'playing'
    state.spawnTimer = 0.25

    // Spawn 2 opening guests right away so Night feels alive immediately
    spawnGuest(state)
    spawnGuest(state)
}

export function getAvailableRecipes(state: RunState): RecipeDef[] {
    const unlocked = new Set(state.unlockedBottles)
    return RECIPES.filter((r) => {
        if (r.requiresBottle && !unlocked.has(r.requiresBottle)) {
            return false
        }
        if (state.night === 1 && r.tier > 2) {
            return false
        }
        return true
    })
}

function chooseArchetype(state: RunState): GuestArchetype {
    const r = nextRand(state.rngState)
    state.rngState = r.nextState
    const roll = r.value

    if (state.night === 1) {
        if (roll < 0.52) {
            return 'chatty'
        }
        if (roll < 0.85) {
            return 'stressed'
        }
        return 'critic'
    }

    const vipChance = state.perks.vip_rolodex ? 0.34 : 0.2
    if (roll < vipChance) {
        return 'vip'
    }
    if (roll < vipChance + 0.28) {
        return 'chatty'
    }
    if (roll < vipChance + 0.54) {
        return 'stressed'
    }
    return 'critic'
}

export function spawnGuest(state: RunState): GuestState | null {
    const openSeats: number[] = []
    for (let i = 0; i < state.maxSeats; i++) {
        if (state.guests[i] === null) {
            openSeats.push(i)
        }
    }
    if (openSeats.length === 0) {
        return null
    }

    const seatPick = pickOne(state.rngState, openSeats)
    state.rngState = seatPick.nextState

    const recipes = getAvailableRecipes(state)
    // Prefer recipes that use newly unlocked bottles slightly more often
    const weighted: RecipeDef[] = []
    for (const rec of recipes) {
        weighted.push(rec)
        if (rec.requiresBottle) {
            weighted.push(rec)
        }
    }
    const recipePick = pickOne(state.rngState, weighted)
    state.rngState = recipePick.nextState

    const archetype = chooseArchetype(state)
    const meta = ARCHETYPES[archetype]

    const namePick = pickOne(state.rngState, GUEST_NAMES)
    state.rngState = namePick.nextState

    const avatarPick = randInt(state.rngState, 0, 10000)
    state.rngState = avatarPick.nextState

    // By-name orders: VIPs always order by name; Night 2+ regulars occasionally do
    let byName = archetype === 'vip'
    if (!byName && state.night >= 2) {
        const memRoll = nextRand(state.rngState)
        state.rngState = memRoll.nextState
        const chance = Math.min(0.45, (state.night - 1) * 0.12)
        byName = memRoll.value < chance
    }

    const nightPatienceScale = Math.max(0.72, 1 - (state.night - 1) * 0.045)
    const maxPatience = Math.round(meta.basePatience * nightPatienceScale)

    const banterDelay = randRange(state.rngState, 3.2, 6.8)
    state.rngState = banterDelay.nextState

    const guest: GuestState = {
        id: state.nextGuestId++,
        seatIndex: seatPick.item,
        name: namePick.item,
        archetype,
        avatarSeed: avatarPick.value,
        recipeId: recipePick.item.id,
        byName,
        patience: maxPatience,
        maxPatience,
        charmed: false,
        banter: null,
        banterCooldown: banterDelay.value,
        banterResolved: 'none',
        replyText: '',
        replyTimer: 0,
        arrivalAnim: 1,
    }

    state.guests[seatPick.item] = guest
    return guest
}

function adjustVibe(state: RunState, delta: number): void {
    const prevTier = state.vibeTier
    state.vibe = Math.max(0, Math.min(100, state.vibe + delta))
    if (state.vibe > state.peakVibe) {
        state.peakVibe = state.vibe
    }
    const nextTier = getVibeTier(state.vibe)
    state.vibeTier = nextTier
    if (nextTier !== prevTier) {
        state.events.push({ type: 'vibe_tier', from: prevTier, to: nextTier })
    }
}

export function getActiveGlass(state: RunState): GlassState {
    return state.glasses[state.activeCoaster]
}

export function switchCoaster(state: RunState, index: number): void {
    if (index < 0 || index >= state.coasterCount) {
        return
    }
    state.activeCoaster = index
}

export function addIce(state: RunState): boolean {
    if (state.phase !== 'playing') {
        return false
    }
    const glass = getActiveGlass(state)
    if (glass.spilled || glass.dumpTimer > 0 || glass.hasIce) {
        return false
    }
    glass.hasIce = true
    state.events.push({ type: 'ice' })
    return true
}

export function addGarnish(state: RunState): boolean {
    if (state.phase !== 'playing') {
        return false
    }
    const glass = getActiveGlass(state)
    if (glass.spilled || glass.dumpTimer > 0 || glass.hasGarnish) {
        return false
    }
    glass.hasGarnish = true
    state.events.push({ type: 'garnish' })
    return true
}

export function dumpGlass(state: RunState): boolean {
    if (state.phase !== 'playing') {
        return false
    }
    const glass = getActiveGlass(state)
    if (
        glass.dumpTimer > 0 ||
        (glass.totalFill === 0 &&
            !glass.hasIce &&
            !glass.hasGarnish &&
            !glass.spilled)
    ) {
        return false
    }
    glass.dumpTimer = DUMP_DURATION
    glass.pourStreamIngredient = null
    state.events.push({ type: 'dump' })
    return true
}

function inferDesiredMixMethod(state: RunState, glass: GlassState): MixMethod {
    // Look at seated guests whose ingredients match what's in the glass
    let hasShake = false
    let hasStir = false
    const inGlass = new Set(glass.layers.map((l) => l.ingredient))
    for (const g of state.guests) {
        if (!g) {
            continue
        }
        const rec = RECIPE_BY_ID[g.recipeId]
        const keys = Object.keys(rec.ingredients) as IngredientId[]
        const overlaps = keys.some((k) => inGlass.has(k))
        if (overlaps || inGlass.size === 0) {
            if (rec.mix === 'shake') {
                hasShake = true
            } else if (rec.mix === 'stir') {
                hasStir = true
            }
        }
    }
    if (hasShake && !hasStir) {
        return 'shake'
    }
    if (hasStir && !hasShake) {
        return 'stir'
    }
    return 'shake'
}

export function applyMixGesture(
    state: RunState,
    amount: number,
    explicitMethod?: MixMethod
): boolean {
    if (state.phase !== 'playing') {
        return false
    }
    const glass = getActiveGlass(state)
    if (glass.spilled || glass.dumpTimer > 0 || glass.totalFill < 0.05) {
        return false
    }
    const method: MixMethod =
        explicitMethod && explicitMethod !== 'none'
            ? explicitMethod
            : glass.mixType !== 'none'
              ? glass.mixType
              : inferDesiredMixMethod(state, glass)

    glass.mixType = method
    glass.shakeEnergy = Math.min(1, glass.shakeEnergy + 0.55)

    if (glass.mixDone) {
        return true
    }

    const prev = glass.mixProgress
    glass.mixProgress = Math.min(1, glass.mixProgress + amount)
    if (glass.mixProgress >= 1 && prev < 1) {
        glass.mixDone = true
        state.events.push({ type: 'mix_complete', method })
    } else {
        state.events.push({
            type: 'mix_tick',
            method,
            progress: glass.mixProgress,
        })
    }
    return true
}

export function answerBanter(
    state: RunState,
    seatIndex: number,
    choiceIndex: 0 | 1
): boolean {
    if (state.phase !== 'playing') {
        return false
    }
    const guest = state.guests[seatIndex]
    if (!guest || !guest.banter) {
        return false
    }

    const prompt = guest.banter
    const success = choiceIndex === prompt.bestIndex
    guest.banter = null

    if (success) {
        guest.charmed = true
        guest.banterResolved = 'good'
        guest.patience = Math.min(
            guest.maxPatience,
            guest.patience + guest.maxPatience * 0.24
        )
        guest.replyText = prompt.successReply
        guest.replyTimer = 2.6
        state.banterWins += 1
        state.nightBanterWins += 1
        const vibeGain = state.perks.silver_tongue ? 18 : 10
        adjustVibe(state, vibeGain)
        state.events.push({
            type: 'banter_result',
            seatIndex,
            success: true,
            reply: prompt.successReply,
        })
    } else {
        guest.banterResolved = 'bad'
        guest.patience = Math.max(2, guest.patience - guest.maxPatience * 0.12)
        guest.replyText = prompt.failReply
        guest.replyTimer = 2.4
        adjustVibe(state, -5)
        state.events.push({
            type: 'banter_result',
            seatIndex,
            success: false,
            reply: prompt.failReply,
        })
    }
    return true
}

export function serveGuest(
    state: RunState,
    seatIndex: number
): ServeBreakdown | null {
    if (state.phase !== 'playing') {
        return null
    }
    const guest = state.guests[seatIndex]
    const glass = getActiveGlass(state)
    if (!guest || glass.dumpTimer > 0) {
        return null
    }

    const breakdown = evaluateDrink(glass, guest, state)
    state.events.push({
        type: 'serve',
        seatIndex,
        guestName: guest.name,
        breakdown,
    })

    if (breakdown.grade === 'rejected') {
        state.streak = 0
        guest.patience = Math.max(
            1.5,
            guest.patience - guest.maxPatience * 0.18
        )
        guest.replyText = `"Not what I ordered!"`
        guest.replyTimer = 2.2
        adjustVibe(state, breakdown.vibeDelta)
        return breakdown
    }

    // Accepted drink!
    state.tipsEarned += breakdown.tip
    state.totalCash += breakdown.tip
    state.drinksServed += 1
    state.nightDrinksServed += 1

    if (breakdown.tip > state.bestDrinkTip) {
        state.bestDrinkTip = breakdown.tip
        state.bestDrinkName = breakdown.recipeName
    }

    if (breakdown.grade === 'crisp') {
        state.crispCount += 1
        state.nightCrispCount += 1
        state.streak += 1
    } else if (breakdown.grade === 'good') {
        state.streak += 1
    } else {
        state.streak = 0
    }
    if (state.streak > state.bestStreak) {
        state.bestStreak = state.streak
    }

    adjustVibe(state, breakdown.vibeDelta)

    // Clear served guest & reset glass
    state.guests[seatIndex] = null
    state.glasses[state.activeCoaster] = createEmptyGlass(
        Boolean(state.perks.auto_ice)
    )

    // Keep pace snappy: if fewer than 2 guests remain, bring next one sooner
    const remaining = state.guests.filter((g) => g !== null).length
    if (remaining < 2) {
        state.spawnTimer = Math.min(state.spawnTimer, 0.9)
    }

    return breakdown
}

export function serveBestMatchingGuest(state: RunState): {
    seatIndex: number
    breakdown: ServeBreakdown
} | null {
    if (state.phase !== 'playing') {
        return null
    }
    const glass = getActiveGlass(state)
    if (glass.dumpTimer > 0 || glass.totalFill < 0.08) {
        return null
    }

    const gradeRank = { crisp: 3, good: 2, sloppy: 1, rejected: 0 } as const
    let bestSeat = -1
    let bestScore = -1
    let lowestPatience = Infinity

    for (let i = 0; i < state.guests.length; i++) {
        const guest = state.guests[i]
        if (!guest) {
            continue
        }
        const evalRes = evaluateDrink(glass, guest, state)
        const rank = gradeRank[evalRes.grade]
        if (
            rank > bestScore ||
            (rank === bestScore && guest.patience < lowestPatience)
        ) {
            bestScore = rank
            bestSeat = i
            lowestPatience = guest.patience
        }
    }

    if (bestSeat === -1) {
        return null
    }
    const breakdown = serveGuest(state, bestSeat)
    if (!breakdown) {
        return null
    }
    return { seatIndex: bestSeat, breakdown }
}

function generateShopOffers(state: RunState): ShopOffer[] {
    const offers: ShopOffer[] = []
    const usedIds = new Set<string>()

    // Slot 1 priority: offer an unlocked bottle or 2nd coaster when available
    const lockedBottles = (['vermouth', 'cassis'] as IngredientId[]).filter(
        (id) => !state.unlockedBottles.includes(id)
    )

    const specialPool: ShopOffer[] = []
    for (const bottleId of lockedBottles) {
        const b = BOTTLE_BY_ID[bottleId]
        specialPool.push({
            id: `bottle_${bottleId}`,
            kind: 'bottle',
            title: `Unlock ${b.name}`,
            subtitle:
                bottleId === 'vermouth'
                    ? 'Adds Negroni, Manhattan, Boulevardier & Americano ($29–$36)'
                    : 'Adds Bramble, Velvet Kir & Last Call Special ($30–$40)',
            tag: 'BOTTLE',
            price: b.unlockPrice,
            purchased: false,
            bottleId,
            icon: bottleId === 'vermouth' ? '🍷' : '🫐',
        })
    }
    if (state.coasterCount < 2) {
        specialPool.push({
            id: 'coaster_2',
            kind: 'coaster',
            title: '2nd Prep Coaster',
            subtitle: 'Stage & chill two drinks at once on the mat',
            tag: 'BAR',
            price: 50,
            purchased: false,
            icon: '🥃',
        })
    }

    if (specialPool.length > 0) {
        const pick = pickOne(state.rngState, specialPool)
        state.rngState = pick.nextState
        offers.push(pick.item)
        usedIds.add(pick.item.id)
    }

    // Fill remaining slots up to 3 with eligible perks
    const eligiblePerks = PERKS.filter((p) => {
        const owned = state.perks[p.id] ?? 0
        if (owned >= p.maxStacks) {
            return false
        }
        if (
            p.requiresBottle &&
            !state.unlockedBottles.includes(p.requiresBottle)
        ) {
            return false
        }
        return true
    })

    let safety = 0
    while (offers.length < 3 && eligiblePerks.length > 0 && safety < 24) {
        safety += 1
        const pick = pickOne(state.rngState, eligiblePerks)
        state.rngState = pick.nextState
        const perk = pick.item
        const offerId = `perk_${perk.id}`
        if (usedIds.has(offerId)) {
            continue
        }
        usedIds.add(offerId)
        const owned = state.perks[perk.id] ?? 0
        const scaledPrice = Math.round(perk.price * (1 + owned * 0.35))
        offers.push({
            id: offerId,
            kind: 'perk',
            title: owned > 0 ? `${perk.title} II` : perk.title,
            subtitle: perk.subtitle,
            tag: perk.tag,
            price: scaledPrice,
            purchased: false,
            perkId: perk.id,
            icon: perk.icon,
        })
    }

    return offers
}

export function buyShopOffer(state: RunState, offerIndex: number): boolean {
    if (state.phase !== 'shop') {
        return false
    }
    const offer = state.shopOffers[offerIndex]
    if (!offer || offer.purchased || state.wallet < offer.price) {
        return false
    }

    state.wallet -= offer.price
    offer.purchased = true

    if (offer.kind === 'bottle' && offer.bottleId) {
        if (!state.unlockedBottles.includes(offer.bottleId)) {
            state.unlockedBottles.push(offer.bottleId)
        }
    } else if (offer.kind === 'coaster') {
        state.coasterCount = Math.min(2, state.coasterCount + 1)
    } else if (offer.kind === 'perk' && offer.perkId) {
        const cur = state.perks[offer.perkId] ?? 0
        const def = PERK_BY_ID[offer.perkId]
        state.perks[offer.perkId] = Math.min(def.maxStacks, cur + 1)
    }

    state.events.push({
        type: 'shop_buy',
        title: offer.title,
        price: offer.price,
    })
    return true
}

export function rerollShop(state: RunState): boolean {
    if (state.phase !== 'shop') {
        return false
    }
    if (state.wallet < state.rerollCost) {
        return false
    }
    const paid = state.rerollCost
    state.wallet -= paid
    state.rerollCost += 8
    state.shopOffers = generateShopOffers(state)
    state.events.push({ type: 'shop_reroll', price: paid })
    return true
}

export function proceedNextNight(state: RunState): void {
    if (state.phase !== 'shop') {
        return
    }
    state.night += 1
    startNight(state)
}

function finishNight(state: RunState, forcedReason?: 'walkouts'): void {
    const cleared = !forcedReason && state.tipsEarned >= state.quota
    const surplus = Math.max(0, state.tipsEarned - state.quota)
    const summary: NightSummary = {
        night: state.night,
        earned: state.tipsEarned,
        quota: state.quota,
        surplus,
        drinksServed: state.nightDrinksServed,
        crispCount: state.nightCrispCount,
        banterWins: state.nightBanterWins,
        walkouts: state.walkouts,
        peakVibe: getVibeTier(state.peakVibe),
        cleared,
    }
    state.nightHistory.push(summary)

    if (cleared) {
        state.wallet += surplus + CLEAR_STIPEND
        state.rerollCost = 12
        state.shopOffers = generateShopOffers(state)
        state.phase = 'shop'
        state.events.push({ type: 'night_clear', summary })
    } else {
        const reason: 'quota' | 'walkouts' = forcedReason ?? 'quota'
        state.phase = 'gameover'
        state.gameOverReason = reason
        state.events.push({ type: 'run_over', reason })
    }
}

export function tickRun(
    state: RunState,
    dt: number,
    activePour: IngredientId | null = null
): void {
    if (state.phase !== 'playing') {
        return
    }

    const clampedDt = Math.min(0.1, Math.max(0, dt))
    const activeGlass = getActiveGlass(state)

    // 1. Update dump timers & shake energy across all coasters
    for (let i = 0; i < state.glasses.length; i++) {
        const g = state.glasses[i]
        g.pourStreamIngredient = null
        if (g.shakeEnergy > 0) {
            g.shakeEnergy = Math.max(0, g.shakeEnergy - clampedDt * 2.8)
        }
        if (g.dumpTimer > 0) {
            g.dumpTimer = Math.max(0, g.dumpTimer - clampedDt)
            if (g.dumpTimer === 0) {
                state.glasses[i] = createEmptyGlass(
                    Boolean(state.perks.auto_ice)
                )
            }
        }
    }

    // 2. Active continuous pour
    if (
        activePour &&
        state.unlockedBottles.includes(activePour) &&
        !activeGlass.spilled &&
        activeGlass.dumpTimer === 0
    ) {
        const speedMult = 1 + (state.perks.speed_pourer ?? 0) * 0.3
        const deltaFill = BASE_POUR_RATE * speedMult * clampedDt
        const nextFill = activeGlass.totalFill + deltaFill

        activeGlass.pourStreamIngredient = activePour

        if (nextFill > 1.03) {
            if (activeGlass.rimSaved) {
                activeGlass.totalFill = 1.0
                activeGlass.pourStreamIngredient = null
            } else if (state.perks.forgiving_rim && !state.forgivingRimUsed) {
                state.forgivingRimUsed = true
                activeGlass.rimSaved = true
                const room = Math.max(0, 1.0 - activeGlass.totalFill)
                if (room > 0) {
                    pushPourLayer(activeGlass, activePour, room)
                }
                activeGlass.totalFill = 1.0
                activeGlass.pourStreamIngredient = null
                state.events.push({ type: 'forgiving_rim' })
            } else {
                activeGlass.spilled = true
                activeGlass.totalFill = 1.06
                activeGlass.pourStreamIngredient = null
                state.streak = 0
                adjustVibe(state, -8)
                state.events.push({ type: 'spill' })
            }
        } else {
            pushPourLayer(activeGlass, activePour, deltaFill)
            activeGlass.totalFill = nextFill
            state.events.push({
                type: 'pour',
                ingredient: activePour,
                fill: activeGlass.totalFill,
            })
        }
    }

    // 3. Gentle Room Vibe ambient drift
    const vibeDecayBase = state.perks.house_dj ? 0.55 : 1.0
    if (state.vibe > 14) {
        adjustVibe(state, -0.75 * vibeDecayBase * clampedDt)
    }

    // 4. Update guests (patience, replies, banter pops, walkouts)
    const vibeDrain = getVibeDrainFactor(state.vibeTier)
    const listenerFactor = state.perks.smooth_listener ? 0.85 : 1.0
    let activeBanters = state.guests.filter(
        (g) => g !== null && g.banter !== null
    ).length

    for (let i = 0; i < state.guests.length; i++) {
        const guest = state.guests[i]
        if (!guest) {
            continue
        }

        if (guest.arrivalAnim > 0) {
            guest.arrivalAnim = Math.max(0, guest.arrivalAnim - clampedDt * 3.5)
        }
        if (guest.replyTimer > 0) {
            guest.replyTimer = Math.max(0, guest.replyTimer - clampedDt)
            if (guest.replyTimer === 0) {
                guest.replyText = ''
            }
        }

        const meta = ARCHETYPES[guest.archetype]
        const drain = meta.drainRate * vibeDrain * listenerFactor * clampedDt
        guest.patience = Math.max(0, guest.patience - drain)

        // Pop 1-tap banter prompt (at most 1 visible across bar at a time so mobile stays uncluttered!)
        if (
            guest.banter === null &&
            guest.banterResolved === 'none' &&
            activeBanters === 0 &&
            guest.patience > guest.maxPatience * 0.25
        ) {
            guest.banterCooldown -= clampedDt
            if (guest.banterCooldown <= 0) {
                const pool = BANTER_PROMPTS.filter(
                    (b) => b.archetype === guest.archetype
                )
                const pick = pickOne(state.rngState, pool)
                state.rngState = pick.nextState
                guest.banter = pick.item
                activeBanters += 1
                state.events.push({ type: 'banter_pop', seatIndex: i })
            }
        }

        if (guest.patience <= 0) {
            const name = guest.name
            state.guests[i] = null
            state.walkouts += 1
            state.streak = 0
            adjustVibe(state, -16)
            state.events.push({
                type: 'walkout',
                seatIndex: i,
                guestName: name,
            })

            if (state.walkouts >= state.maxWalkouts) {
                finishNight(state, 'walkouts')
                return
            }
        }
    }

    // 5. Spawn new guests smoothly
    const seatedCount = state.guests.filter((g) => g !== null).length
    if (seatedCount < state.maxSeats && state.timeLeft > 7) {
        state.spawnTimer -= clampedDt
        if (state.spawnTimer <= 0) {
            spawnGuest(state)
            const baseInterval = Math.max(2.6, 5.4 - (state.night - 1) * 0.45)
            const jitter = randRange(state.rngState, -0.6, 0.8)
            state.rngState = jitter.nextState
            state.spawnTimer = Math.max(1.8, baseInterval + jitter.value)
        }
    }

    // 6. Shift clock
    state.timeLeft = Math.max(0, state.timeLeft - clampedDt)
    if (state.timeLeft <= 0) {
        finishNight(state)
    }
}

function pushPourLayer(
    glass: GlassState,
    ingredient: IngredientId,
    amount: number
): void {
    const last = glass.layers[glass.layers.length - 1]
    if (last && last.ingredient === ingredient) {
        last.amount += amount
    } else {
        glass.layers.push({ ingredient, amount })
    }
}

export function drainEvents(state: RunState): RunState['events'] {
    if (state.events.length === 0) {
        return []
    }
    const out = state.events
    state.events = []
    return out
}
