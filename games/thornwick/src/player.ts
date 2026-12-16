/*
 * The human players. Each player has a record in GV.S.pl with the state that
 * belongs to that player and not to the realm as a whole (the stores first;
 * more moves here step by step, see MULTIPLAYER.md).
 *
 * Owner ids today: 0 is the human (Thornwick), 1 to 8 are the AI lords, 9 is
 * the bandits, -1 is land of no one. The ids of a second and later human are
 * not decided yet (phase 2 in MULTIPLAYER.md); isLord() and isHuman() are the
 * places to change.
 *
 * Code that needs a player finds it from the owner of the thing it works on
 * (b.o for a building, u.o for a villager or soldier, `by` for an attacker).
 * Only the UI and the render ask for the viewer: me(). Code that today means
 * "the one human" (commands, rewards of events and tales) calls soleHuman(),
 * so that phase 2 can find each such place with one search.
 */
import { GV } from './vars'

export type Player = {
    id: number
    res: Record<string, number>
}

/** A new player record. */
export function newPlayer(id: number): Player {
    return {
        id,
        res: { food: 90, wood: 130, stone: 40, gold: 30 },
    }
}

/** The player with this owner id, or null when no human has it. */
export function pl(id: number): Player | null {
    const P = GV.S.pl
    for (let i = 0; i < P.length; i++) {
        if (P[i].id === id) {
            return P[i]
        }
    }
    return null
}

/** The player who looks at this screen. Only the UI and the render use it. */
export const me = (): Player => pl(GV.me) as Player

/** A human player's owner id. */
export const isHuman = (id: number) => pl(id) !== null

/** An AI lord's owner id. (Not final: see the note at the top.) */
export const isLord = (id: number) => id > 0 && id < 9

/** The stores of the player with this owner id. */
export const resOf = (id: number) => (pl(id) as Player).res

/**
 * The owner id of the one human player. A marker for code that does not yet
 * say which human it acts for: phase 2 replaces each call.
 */
export const soleHuman = (): number => GV.S.pl[0].id
