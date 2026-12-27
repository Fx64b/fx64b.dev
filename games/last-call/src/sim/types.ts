export type IngredientId =
    'whiskey' | 'gin' | 'citrus' | 'soda' | 'vermouth' | 'cassis'

export type MixMethod = 'none' | 'shake' | 'stir'

export type GarnishType = 'none' | 'lemon' | 'lime' | 'cherry'

export type GuestArchetype = 'chatty' | 'stressed' | 'vip' | 'critic'

export type VibeTier = 'quiet' | 'cozy' | 'buzzing' | 'electric'

export type ServeGrade = 'crisp' | 'good' | 'sloppy' | 'rejected'

export type GameMode = 'standard' | 'daily'

export type RunPhase = 'title' | 'playing' | 'shop' | 'gameover'

export type PerkId =
    | 'speed_pourer'
    | 'steady_hand'
    | 'top_whiskey'
    | 'top_gin'
    | 'top_vermouth'
    | 'top_cassis'
    | 'silver_tongue'
    | 'smooth_listener'
    | 'flair_shaker'
    | 'golden_garnish'
    | 'house_dj'
    | 'vip_rolodex'
    | 'auto_ice'
    | 'forgiving_rim'
    | 'extended_shift'

export interface BottleDef {
    id: IngredientId
    name: string
    shortCode: string
    color: string
    lightColor: string
    darkColor: string
    fizzy: boolean
    starter: boolean
    unlockPrice: number
    silhouette:
        'decanter' | 'apothecary' | 'citrus' | 'siphon' | 'taper' | 'fluted'
    keyHint: string
}

export interface RecipeDef {
    id: string
    name: string
    shortName: string
    ingredients: Partial<Record<IngredientId, number>>
    ice: boolean
    mix: MixMethod
    garnish: GarnishType
    basePrice: number
    tier: 1 | 2 | 3
    requiresBottle?: IngredientId
    tagline: string
}

export interface BanterChoice {
    label: string
    tone: 'wit' | 'empathy' | 'flatter' | 'craft' | 'blunt'
}

export interface BanterPrompt {
    id: string
    archetype: GuestArchetype
    line: string
    choices: [BanterChoice, BanterChoice]
    bestIndex: 0 | 1
    successReply: string
    failReply: string
}

export interface GuestState {
    id: number
    seatIndex: number
    name: string
    archetype: GuestArchetype
    avatarSeed: number
    recipeId: string
    byName: boolean
    patience: number
    maxPatience: number
    charmed: boolean
    banter: BanterPrompt | null
    banterCooldown: number
    banterResolved: 'none' | 'good' | 'bad'
    replyText: string
    replyTimer: number
    arrivalAnim: number
}

export interface PourLayer {
    ingredient: IngredientId
    amount: number
}

export interface GlassState {
    layers: PourLayer[]
    totalFill: number
    hasIce: boolean
    hasGarnish: boolean
    mixProgress: number
    mixDone: boolean
    mixType: MixMethod
    spilled: boolean
    rimSaved: boolean
    dumpTimer: number
    shakeEnergy: number
    pourStreamIngredient: IngredientId | null
}

export interface ServeBreakdown {
    grade: ServeGrade
    tip: number
    base: number
    spiritBonus: number
    accuracyMult: number
    streakMult: number
    perkMult: number
    vibeMult: number
    charmMult: number
    memoryMult: number
    vipMult: number
    vibeDelta: number
    maxError: number
    reason: string
    recipeName: string
}

export interface ShopOffer {
    id: string
    kind: 'bottle' | 'coaster' | 'perk'
    title: string
    subtitle: string
    tag: 'BOTTLE' | 'BAR' | 'POUR' | 'CHARISMA' | 'SCORE'
    price: number
    purchased: boolean
    bottleId?: IngredientId
    perkId?: PerkId
    icon: string
}

export interface NightSummary {
    night: number
    earned: number
    quota: number
    surplus: number
    drinksServed: number
    crispCount: number
    banterWins: number
    walkouts: number
    peakVibe: VibeTier
    cleared: boolean
}

export type SimEvent =
    | { type: 'pour'; ingredient: IngredientId; fill: number }
    | { type: 'spill' }
    | { type: 'forgiving_rim' }
    | { type: 'ice' }
    | { type: 'garnish' }
    | { type: 'mix_tick'; method: MixMethod; progress: number }
    | { type: 'mix_complete'; method: MixMethod }
    | { type: 'dump' }
    | {
          type: 'serve'
          seatIndex: number
          guestName: string
          breakdown: ServeBreakdown
      }
    | { type: 'walkout'; seatIndex: number; guestName: string }
    | { type: 'banter_pop'; seatIndex: number }
    | {
          type: 'banter_result'
          seatIndex: number
          success: boolean
          reply: string
      }
    | { type: 'vibe_tier'; from: VibeTier; to: VibeTier }
    | { type: 'night_clear'; summary: NightSummary }
    | { type: 'run_over'; reason: 'quota' | 'walkouts' }
    | { type: 'shop_buy'; title: string; price: number }
    | { type: 'shop_reroll'; price: number }

export interface RunState {
    mode: GameMode
    seed: number
    rngState: number
    dateStr: string | null
    phase: RunPhase
    night: number
    timeLeft: number
    shiftDuration: number
    tipsEarned: number
    quota: number
    wallet: number
    totalCash: number
    walkouts: number
    maxWalkouts: number
    streak: number
    bestStreak: number
    vibe: number
    peakVibe: number
    vibeTier: VibeTier
    drinksServed: number
    nightDrinksServed: number
    crispCount: number
    nightCrispCount: number
    banterWins: number
    nightBanterWins: number
    bestDrinkTip: number
    bestDrinkName: string
    unlockedBottles: IngredientId[]
    coasterCount: number
    activeCoaster: number
    glasses: GlassState[]
    perks: Partial<Record<PerkId, number>>
    forgivingRimUsed: boolean
    guests: (GuestState | null)[]
    maxSeats: number
    nextGuestId: number
    spawnTimer: number
    shopOffers: ShopOffer[]
    rerollCost: number
    nightHistory: NightSummary[]
    gameOverReason: 'quota' | 'walkouts' | null
    events: SimEvent[]
}

export interface SavedRecords {
    bestNight: number
    bestCash: number
    bestStreak: number
    bestDrinkTip: number
    bestDrinkName: string
    dailyCompleted: Record<
        string,
        {
            night: number
            totalCash: number
            peakVibe: VibeTier
        }
    >
}
