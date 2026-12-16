/*
 * The human players. Each player has a record in GV.S.pl with the state that
 * belongs to that player and not to the realm as a whole: the stores, the
 * economy (research, trade routes, needs, history, the founding boon), the
 * fog of war, the captain, the war orders, the banners, the deeds and the
 * chronicle. More moves here step by step, see MULTIPLAYER.md.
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
import { MIDREG, MIDX, MIDY } from './config'
import { GV } from './vars'

export type Player = {
    id: number
    /** The name of the realm, shown to the other players. */
    name: string
    /** The keep fell: the player is out and watches the rest of the game. */
    out: boolean
    /** The tile of the keep (its corner, like b.x, b.y) and the home region. */
    kx: number
    ky: number
    home: number
    res: Record<string, number>
    /** The founding boon, '' until it is chosen. */
    boon: string
    /** Research done (id -> 1), and the study in progress. */
    tech: Record<string, number>
    rs: { id: string; p: number } | null
    /** Trade routes (see eco.ts newRoute). */
    trade: any[]
    /** Samples for the charts, every 10 seconds. */
    hist: number[][]
    /** Cloth and tools used up, not yet taken from the stores. */
    acc: { cloth: number; tools: number }
    /** How well the needs of the people are met, 0 to 1. */
    need: {
        food: number
        ale: number
        cloth: number
        chapel: number
        sat: number
    }
    ateBread: boolean
    ateMeat: boolean
    aleCov: number
    clothCov: number
    /** The event card of this player (a choice with a time limit), and the
     *  time until the next one. */
    ev: any
    evCd: number
    /** The village clocks: the next settler, the next meal, the next tavern
     *  takings, and how many meals in a row went short. */
    growCd: number
    eatCd: number
    tavCd: number
    hungry: number
    /** The captain: level, experience, and the time until a new one comes. */
    capLvl: number
    capXp: number
    capDown: number
    /** War orders: the stance of soldiers without a banner, the war cry and
     *  the fire arrows (time left and cooldown). */
    stance: string
    cry: number
    cryCd: number
    burnT: number
    burnCd: number
    /** War banners, ids 1 to 4. A soldier's sq names a banner of its owner. */
    banners: any[]
    /** Attacks beaten back, and rival keeps taken. */
    wave: number
    taken: number
    /** Deeds done (id -> 1), milestones of the chronicle, and the chronicle. */
    deeds: Record<string, number>
    marks: Record<string, number>
    chron: { t: number; text: string }[]
    /** The regions this player has found (region id -> 1). The simulation
     *  asks knows() in state.ts; rg.disc is only the fog of the viewer. */
    disc: Record<number, number>
    /** Regions won from rival lords (region id -> 1). land.ts refreshOwn
     *  gives them to this player while no one else holds them. */
    conq: Record<number, number>
    /** Timers of the economy tick. */
    ecoT: {
        need: number
        cloth: number
        tools: number
        hist: number
        warn: number
    }
}

/** A new player record. */
/** The names of the realms, one for each seat. */
export const REALM_NAMES = ['Thornwick', 'Ashford', 'Brackenmoor', 'Dunmere']
/** The human the running event or tale is for: the event loop, pickEvent()
 *  and the tales set GV.evO around each call (events.ts). */
export const evO = (): number => GV.evO ?? soleHuman()
/** The human in play whose keep is nearest to x, y (the first on a tie). */
export function nearHuman(x: number, y: number) {
    let best = null,
        bd = Infinity
    for (const P of inPlay()) {
        const d = (P.kx - x) * (P.kx - x) + (P.ky - y) * (P.ky - y)
        if (d < bd) {
            bd = d
            best = P
        }
    }
    return best || player(soleHuman())
}
/** A human in play, in turn by the tick: for the visitors, herds and storms
 *  that come to one village at a time. The same on every peer. */
export const pickHuman = (): number => {
    const L = inPlay()
    return L.length ? L[GV.S.tn % L.length].id : GV.S.pl[0].id
}
/** The humans whose keep stands. */
export const inPlay = () => GV.S.pl.filter((P) => !P.out)
export function newPlayer(
    id: number,
    kx = MIDX,
    ky = MIDY,
    home = MIDREG,
    name = REALM_NAMES[0]
): Player {
    return {
        id,
        name,
        out: false,
        kx,
        ky,
        home,
        res: { food: 90, wood: 130, stone: 40, gold: 30 },
        boon: '',
        tech: {},
        rs: null,
        trade: [],
        hist: [],
        acc: { cloth: 0, tools: 0 },
        need: { food: 0, ale: 0, cloth: 0, chapel: 0, sat: 0 },
        ateBread: false,
        ateMeat: false,
        aleCov: 0,
        clothCov: 0,
        ev: null,
        evCd: 160,
        growCd: 5,
        eatCd: 8,
        tavCd: 10,
        hungry: 0,
        ecoT: { need: 0, cloth: 10, tools: 10, hist: 10, warn: 0 },
        capLvl: 1,
        capXp: 0,
        capDown: 0,
        stance: 'charge',
        cry: 0,
        cryCd: 0,
        burnT: 0,
        burnCd: 0,
        banners: [],
        wave: 0,
        taken: 0,
        deeds: {},
        marks: {},
        chron: [],
        disc: {},
        conq: {},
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

/** The human player with this owner id. Only for an id that is human. */
export const player = (id: number): Player => pl(id) as Player

/** The living captain of player o, or null. GV.caps is a cache that
    addSoldier and the death of a captain keep; the units are in GV.S.sold. */
export const captain = (o: number) => GV.caps[o] || null

/** The keep of human player o. GV.keeps is a cache that newGame sets; the
    building is in GV.S.b. For the keep of any owner, lords.ts has keepOf(). */
export const ownKeep = (o: number) => GV.keeps[o]

/** Region id is the home region of a human player. */
export const isHomeReg = (id: number) => GV.S.pl.some((P) => P.home === id)

/** Building b is the keep of a human player (not of a lord). */
export const isHomeKeep = (b?) => !!b && isHuman(b.o) && GV.keeps[b.o] === b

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
 * say which human it acts for: phase 2 replaces each call. With more humans
 * it is the first whose keep stands.
 */
export const soleHuman = (): number => {
    for (const P of GV.S.pl) {
        if (!P.out) {
            return P.id
        }
    }
    return GV.S.pl[0].id
}
