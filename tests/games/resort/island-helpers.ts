// A simple golfer for the island tests: it plays a hole along the safe plan
// of the hole (IslandHole.targets) with the real rules and physics.
import { lieDetail } from '../../../games/resort/src/game/lie'
import {
    type Round,
    createRound,
    distanceToPin,
    playShot,
} from '../../../games/resort/src/game/round'
import {
    CLUB_ORDER,
    type ClubId,
    PUTTER_FULL_ROLL,
    lieEffectFor,
    nominalCarry,
} from '../../../games/resort/src/physics'
import type { HoleData, Vec2 } from '../../../games/resort/src/shared/hole'
import type { IslandHole } from '../../../games/resort/src/shared/island'

export interface BotShot {
    club: ClubId
    from: Vec2
    carry: number
    note: string
    lie: string
}

export interface BotResult {
    strokes: number
    penalties: number
    holed: boolean
    shots: BotShot[]
}

const FULL_CLUBS = CLUB_ORDER.filter((c) => c !== 'putter')

/** The shortest club that reaches `carry` from this lie, and its power. */
export function clubFor(
    round: Round,
    carry: number
): { club: ClubId; power: number } {
    const detail = lieDetail(round.hole, round.lie, round.ball)
    for (let i = FULL_CLUBS.length - 1; i >= 0; i--) {
        const club = FULL_CLUBS[i]
        const reach =
            nominalCarry(club) * lieEffectFor(club, round.lie, detail).distance
        if (reach >= carry) {
            return { club, power: Math.max(0.05, carry / reach) }
        }
    }
    return { club: 'driver', power: 1 }
}

/**
 * Play a hole: full shots to the targets in order, then to the pin, then
 * putts. `power` scales every full shot (1 = as planned), to test what a
 * weak player gets.
 */
export function playHole(
    entry: IslandHole,
    data: HoleData = entry.hole,
    power = 1
): BotResult {
    const round = createRound(data)
    const targets = entry.targets ?? [{ x: data.pin.x, z: data.pin.z }]
    const shots: BotShot[] = []
    let next = 0
    while (!round.done && round.stats.strokes < 12) {
        const ball = { x: round.ball.x, z: round.ball.z }
        const toPin = distanceToPin(round)
        let club: ClubId
        let aim: number
        let p: number
        if (round.lie === 'green' || (round.lie === 'firstCut' && toPin < 8)) {
            club = 'putter'
            aim = Math.atan2(data.pin.z - ball.z, data.pin.x - ball.x)
            // Uphill putts need more, downhill putts less.
            const rise = data.pin.y - round.ball.y
            p = Math.min(
                1,
                ((toPin + 0.6) / PUTTER_FULL_ROLL) * (1 + rise * 0.9)
            )
            p = Math.max(p, 0.004)
        } else {
            // Skip the targets that are behind the ball or very near.
            while (
                next < targets.length - 1 &&
                Math.hypot(targets[next].x - ball.x, targets[next].z - ball.z) <
                    60
            ) {
                next++
            }
            let target = targets[Math.min(next, targets.length - 1)]
            const last = next >= targets.length - 1
            if (last) {
                target = { x: data.pin.x, z: data.pin.z }
            }
            const d = Math.hypot(target.x - ball.x, target.z - ball.z)
            // Land a little short and let the ball run out. A shot to
            // lower ground flies further.
            const rise = round.ground.height(target.x, target.z) - round.ball.y
            const carry = (last ? d * 0.95 - 2 : d - 12) + 0.9 * rise
            const pick = clubFor(round, Math.max(4, carry))
            club = pick.club
            p = Math.min(1, pick.power * power)
            aim = Math.atan2(target.z - ball.z, target.x - ball.x)
            next++
        }
        const out = playShot(round, { club, aim, power: p })
        shots.push({
            club,
            from: ball,
            carry: out.result.carry,
            note: out.notes.join('+'),
            lie: out.lie,
        })
    }
    return {
        strokes: round.stats.strokes,
        penalties: round.stats.penalties,
        holed: round.holed,
        shots,
    }
}
