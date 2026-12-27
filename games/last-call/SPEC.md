# Last Call — Game Spec

A mobile-first, client-side roguelike barkeeper game. Pour to exact ratios,
shake or stir on the mat, read your guests' moods with 1-tap banter, build the
Room Vibe, and spend excess tips in a nightly speakeasy shop.

## 1. Decisions

| Topic         | Decision                                                                                |
| ------------- | --------------------------------------------------------------------------------------- |
| Name          | Last Call                                                                               |
| Location      | `games/last-call`, built into `public/games/`, embedded on `fx64b.dev` like Fairway     |
| Layout        | Portrait-first 3-zone mobile layout (bar top, mixing mat center, thumb rail bottom)     |
| Modes         | Standard Endless Run + UTC Daily Shift (`YYYY-MM-DD` deterministic seed)                |
| Run structure | Pure Endless Nights (65 s shifts, rising tip quotas, 3 walkout strikes per night)       |
| Bottle rail   | Start with 4 bottles (`whiskey`, `gin`, `citrus`, `soda`); unlock `vermouth` & `cassis` |
| Prep coasters | Start with 1 mixing coaster; unlock a 2nd prep coaster in the nightly shop              |
| Charisma      | 4 guest archetypes + 1-tap 2-choice banter bubbles + 4-tier Room Vibe multiplier        |
| Shop economy  | Excess tips above nightly quota become spendable cash in a 3-slot shop with rerolls     |
| Audio & feel  | Procedural Web Audio SFX + adaptive chill bar groove + subtle mobile haptics            |
| Simulation    | Pure TypeScript under `src/sim/` (deterministic PRNG, zero DOM deps, unit tested)       |

## 2. Core Loop

1. Pick **Standard Shift** (random seed) or **Daily Shift** (UTC `YYYY-MM-DD`).
2. Each night lasts `65 s` (extendable via shop perks). Up to 3 patrons sit at
   the bar on Night 1, expanding to 4 seats from Night 2 onward.
3. Each guest displays an **order ticket** (visual liquid layers + ice / shake /
   stir / garnish icons; select Night 2+ regulars and VIPs order **by name
   only** for a `+40%` Memory Bonus, with a 1-tap Recipe Book always accessible).
4. **Hold a bottle** to pour continuously into the active glass (`0–100%`). Tap
   **Ice** or **Garnish**, rub horizontally on the glass to **Shake** or
   **Stir**, and **swipe up** (or tap a guest) to slide the drink down the bar.
5. Over-pouring past `100%` spills foam onto the mat, breaks your streak, and
   requires tapping **Dump** (`0.3 s` reset). Wrong spirit drinks are rejected
   by the guest (`-18%` patience, streak reset).
6. While waiting, guests pop quick **1-tap banter quips** with two tonal
   choices. Reading their archetype right grants `+20%` patience, a `+1.25×`
   Charm Tip multiplier on their drink, and boosts **Room Vibe**.
7. Clear the nightly quota without hitting 3 walkouts to enter the **After-Hours
   Shop**. Leftover tips above quota (plus a small base clear stipend) buy new
   bottles, a 2nd prep coaster, or synergistic perks.
8. On run end (missed quota or 3 walkouts), view and copy a **Bar-Tab Receipt**.

## 3. Scoring & Multipliers

Every accepted drink computes:

```
Base      = recipe.basePrice + sum(matching top-shelf spirit bonuses)
Accuracy  = CRISP (1.25) | GOOD (1.00) | SLOPPY (0.60)
Streak    = 1 + min(streak, 10) * 0.12 + perkMult
Vibe      = Quiet (1.00) | Cozy (1.15) | Buzzing (1.35) | Electric (1.60)
Charm     = 1.00 (default) | 1.25 (banter charmed; 1.50 with Silver Tongue)
Memory    = 1.40 if ordered by name, else 1.00
VIP       = 1.30 if VIP guest (1.55 with VIP Rolodex), else 1.00
Tip       = round(Base * Accuracy * Streak * Vibe * Charm * Memory * VIP)
```

### Pour Accuracy Windows

Pour fractions are compared per required ingredient against target ratios:

- **CRISP:** max ingredient error `<= 0.065` (wider `0.10` with _Steady Hand_,
  tighter `0.05` for Picky Critic) and all required prep steps met.
- **GOOD:** max ingredient error `<= 0.14` (wider `0.18` with _Steady Hand_),
  at most one missing optional-ish finish (ice/garnish/mix) downgraded from
  CRISP.
- **SLOPPY:** right spirit ingredients present but ratio error `> 0.14` or
  missing required mix/ice/garnish steps. Resets streak.
- **REJECTED:** empty glass, spilled glass, missing a required ingredient, or
  contains an unrequested ingredient (`> 0.04`).

## 4. Guest Archetypes & Room Vibe

| Archetype | Badge  | Loves                | Dislikes         | Special Trait                         |
| --------- | ------ | -------------------- | ---------------- | ------------------------------------- |
| Chatty    | CHATTY | Wit & Playful banter | Cold brush-offs  | Generous Room Vibe boost on good pour |
| Stressed  | TENSE  | Empathy & Listening  | Loud teasing     | Faster initial drain; huge calm heal  |
| VIP       | VIP    | Flattery & Flair     | Being rushed     | Orders by name, `+30%` tip multiplier |
| Critic    | CRITIC | Craft & Mixology     | Sloppy shortcuts | Tighter CRISP window, `2×` Vibe gain  |

Room Vibe runs `0–100`:

- `0–24`: **Quiet** (`×1.00` tips, `1.00×` patience drain)
- `25–54`: **Cozy** (`×1.15` tips, `0.92×` patience drain)
- `55–82`: **Buzzing** (`×1.35` tips, `0.85×` patience drain)
- `83–100`: **Electric** (`×1.60` tips, `0.78×` patience drain)

## 5. Controls

- **Mobile / Touch:** Hold bottles to pour, tap Ice / Garnish / Dump, scrub
  left-right on glass to Shake or Stir, swipe up on glass or tap a guest seat
  to Serve, tap banter pill directly on guest card, tap coaster tab to switch
  glasses (when 2nd coaster unlocked).
- **Desktop Keyboard (bonus):** `1–6` hold to pour bottles, `I` ice, `G`
  garnish, `Space` shake/stir pulse, `Backspace` dump, `Q/W/E/R` serve seats
  1–4, `Tab` switch prep coaster, `B` recipe book, `M` mute all, `N` mute music.
