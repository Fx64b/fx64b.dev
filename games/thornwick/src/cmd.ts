/*
 * Player commands (MULTIPLAYER.md, phase 2 step 5).
 *
 * Every action of a player that changes the game goes through here: the UI
 * calls issue(), never the game code itself. A command is plain data (a kind
 * and arguments that survive JSON: tile positions and ids, no objects), so
 * that it can travel over the network.
 *
 * Alone, issue() runs the command at once, for the player on this screen.
 * In a shared game the net layer sends it to the relay instead, and every peer
 * runs it with runCmd() at the same tick, for the player who issued it.
 *
 * A handler (cmds.ts) gets the issuer o and the arguments. It checks again
 * that the command is still good (the target exists and belongs to o, o can
 * pay): in a shared game it runs some ticks after the click. It must not read
 * the view (GV.me, GV.selected, GV.armed). Its messages show only on the
 * screen of the issuer (GV.mute).
 */
import { GV } from './vars'

export type Cmd = { k: string; a: any }
type Handler = (o: number, a: any) => any
const H: Record<string, Handler> = {}

/** Register the handler of command kind k. */
export function onCmd(k: string, fn: Handler) {
    H[k] = fn
}
/** Runs command c for player o. Returns what the handler returns. */
export function runCmd(o: number, c: Cmd) {
    const fn = H[c.k],
        P = GV.S && GV.S.pl.find((Q) => Q.id === o)
    if (!fn || !P || P.out || GV.S.over) {
        return undefined
    }
    const mute = GV.mute
    GV.mute = o !== GV.me
    try {
        return fn(o, c.a || {})
    } finally {
        GV.mute = mute
    }
}
/** The UI's way to act. Alone, the command runs at once and its result comes
    back; in a shared game it is sent, and the result is undefined. */
export function issue(k: string, a: any = {}) {
    // Only plain data may travel: the copy drops anything else at once, here,
    // and not only in a shared game.
    const c: Cmd = { k, a: JSON.parse(JSON.stringify(a)) }
    if (GV.net) {
        GV.net.send(c)
        return undefined
    }
    return runCmd(GV.me, c)
}
