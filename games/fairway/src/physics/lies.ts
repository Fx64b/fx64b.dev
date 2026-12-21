// The effect of the lie on a full shot, by club and by the detail of the lie
// (SPEC 5.6). All values are fixed: the same lie gives the same shot.
import type { ClubId } from './clubs'
import { type LieEffect, lieEffect } from './surfaces'
import type { SurfaceId } from './types'

/** Which kind of bunker the ball is in. The game decides this. */
export type BunkerKind = 'fairway' | 'greenside'

/**
 * How the ball sits in the grass. `good`: sitting up on top of the grass.
 * `normal`: half down. `poor`: sitting down, with grass behind the ball.
 */
export type LieQuality = 'good' | 'normal' | 'poor'

export interface LieDetail {
    /** Only used in a bunker. */
    bunker?: BunkerKind
    /** Only used in the rough and the first cut. Default `normal`. */
    quality?: LieQuality
}

export interface ClubLieEffect extends LieEffect {
    /** Factor on the launch angle. */
    launch: number
    /**
     * How `distance` is meant. True: the carry on flat ground with no wind
     * is exactly `distance` times the carry from the fairway; the ball
     * speed is solved for it with the changed spin and launch angle.
     * False (the three original rows): the ball speed is the one for
     * `distance` times the carry with normal spin, and the spin factor is
     * applied after that, so the real carry differs by a few percent.
     */
    solved: boolean
}

function effect(
    distance: number,
    spin: number,
    launch = 1,
    solved = true
): ClubLieEffect {
    return { distance, spin, launch, solved }
}

const NONE = effect(1, 1)

// --- The lie table ------------------------------------------------------------
//
// Each entry: factor on the carry, factor on the spin, factor on the launch
// angle.
//
// Grass, the same for every club:
//
// | Lie        | good (sitting up) | normal        | poor (sitting down) |
// | ---------- | ----------------- | ------------- | ------------------- |
// | First cut  | 0.98, 0.9, 1      | 0.95, 1, 1 *  | 0.90, 0.85, 1       |
// | Rough      | 0.97, 0.5, 1      | 0.85, 0.7, 1 *| 0.68, 0.8, 1        |
//
// A good lie in the rough is a flyer: grass between club and ball takes the
// spin but not the speed. The ball carries almost as far as from the
// fairway, flies lower and runs much further. From a poor lie the club is
// slowed by the grass before it reaches the ball.
//
// Sand, by club:
//
// | Club          | Fairway bunker   | Greenside bunker  |
// | ------------- | ---------------- | ----------------- |
// | Driver        | 0.29, 0.9, 0.5   | 0.133, 0.8, 0.25  |
// | 3 wood        | 0.344, 0.9, 0.5  | 0.132, 0.8, 0.25  |
// | 5 iron        | 0.73, 0.9, 1     | 0.127, 0.8, 0.25  |
// | 7 iron        | 0.78, 0.9, 1     | 0.142, 0.8, 0.25  |
// | 9 iron        | 0.82, 0.9, 1     | 0.148, 0.8, 0.25  |
// | PW, SW        | 0.85, 0.9, 1     | 0.88, 0.6, 1.15   |
//
// Fairway bunker: the ball must be picked clean off the sand. That is hard
// with a long, flat club, which catches sand first: the ball comes out slow
// and low and runs. On flat fairway a driver ends at about 0.55 of its
// normal carry and a 3 wood at about 0.62, close to half of it on the
// ground.
// Greenside bunker: the sand is soft and there is a lip in front. A wedge
// plays an explosion shot: a cushion of sand carries the ball out high and
// soft, with less spin. Any other club drives the ball into the lip: it
// comes out low and slow and ends at about 0.45 of the normal carry of the
// club on flat fairway (0.42 to 0.46), a short hop and then a run.
// The carry factors of these weak shots are small because a slow, low ball
// runs about as far as it flies or further; they were chosen for the
// totals, so they must be solved again when the fairway roll changes.
//
// * and a bunker without a kind (0.80, 0.9, 1): the original rows, see
// `solved` above.

const FIRST_CUT: Record<LieQuality, ClubLieEffect> = {
    good: effect(0.98, 0.9),
    normal: { ...lieEffect('firstCut'), launch: 1, solved: false },
    poor: effect(0.9, 0.85),
}

const ROUGH: Record<LieQuality, ClubLieEffect> = {
    good: effect(0.97, 0.5),
    normal: { ...lieEffect('rough'), launch: 1, solved: false },
    poor: effect(0.68, 0.8),
}

const PLAIN_BUNKER: ClubLieEffect = {
    ...lieEffect('bunker'),
    launch: 1,
    solved: false,
}

const FAIRWAY_BUNKER: Record<Exclude<ClubId, 'putter'>, ClubLieEffect> = {
    driver: effect(0.292, 0.9, 0.5),
    wood3: effect(0.344, 0.9, 0.5),
    iron5: effect(0.73, 0.9),
    iron7: effect(0.78, 0.9),
    iron9: effect(0.82, 0.9),
    pw: effect(0.85, 0.9),
    sw: effect(0.85, 0.9),
}

const GREENSIDE_WEDGE = effect(0.88, 0.6, 1.15)

const GREENSIDE_BUNKER: Record<Exclude<ClubId, 'putter'>, ClubLieEffect> = {
    driver: effect(0.133, 0.8, 0.25),
    wood3: effect(0.132, 0.8, 0.25),
    iron5: effect(0.127, 0.8, 0.25),
    iron7: effect(0.142, 0.8, 0.25),
    iron9: effect(0.148, 0.8, 0.25),
    pw: GREENSIDE_WEDGE,
    sw: GREENSIDE_WEDGE,
}

/**
 * The effect of a lie on a shot with this club. The putter is never
 * changed by the lie (the surface slows the roll anyway).
 */
export function lieEffectFor(
    club: ClubId,
    lie: SurfaceId,
    detail: LieDetail = {}
): ClubLieEffect {
    if (club === 'putter') {
        return NONE
    }
    switch (lie) {
        case 'firstCut':
            return FIRST_CUT[detail.quality ?? 'normal']
        case 'rough':
            return ROUGH[detail.quality ?? 'normal']
        case 'bunker': {
            if (detail.bunker === 'fairway') {
                return FAIRWAY_BUNKER[club]
            }
            if (detail.bunker === 'greenside') {
                return GREENSIDE_BUNKER[club]
            }
            return PLAIN_BUNKER
        }
        default:
            return NONE
    }
}

const SURFACE_LABELS: Record<SurfaceId, string> = {
    tee: 'Tee',
    fairway: 'Fairway',
    firstCut: 'First cut',
    rough: 'Rough',
    bunker: 'Bunker',
    green: 'Green',
    water: 'Water',
    ob: 'Out of bounds',
}

/** A short name of the lie for the HUD, for example "Rough, sitting up". */
export function lieLabel(lie: SurfaceId, detail: LieDetail = {}): string {
    if (lie === 'bunker') {
        if (detail.bunker === 'fairway') {
            return 'Fairway bunker'
        }
        return detail.bunker === 'greenside' ? 'Greenside bunker' : 'Bunker'
    }
    const label = SURFACE_LABELS[lie]
    if (lie === 'rough' || lie === 'firstCut') {
        if (detail.quality === 'good') {
            return `${label}, sitting up`
        }
        if (detail.quality === 'poor') {
            return `${label}, sitting down`
        }
    }
    return label
}
