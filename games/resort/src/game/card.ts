// The scorecard of a 9-hole round: pars, strokes per hole and totals. No
// DOM; the UI shows it and the storage keeps the best round.

export interface CardHole {
    number: number
    name: string
    par: number
}

export interface Scorecard {
    readonly holes: readonly CardHole[]
    /** Strokes per hole, null while the hole is not played. */
    readonly strokes: readonly (number | null)[]
}

export interface CardTotals {
    /** Strokes of the played holes. */
    strokes: number
    /** Par of the played holes. */
    par: number
    /** Par of the whole card. */
    parAll: number
    played: number
    /** strokes - par of the played holes. */
    toPar: number
}

export function createCard(holes: readonly CardHole[]): Scorecard {
    return { holes, strokes: holes.map(() => null) }
}

/** A copy of the card with the strokes of one hole (index 0..). */
export function recordHole(
    card: Scorecard,
    index: number,
    strokes: number
): Scorecard {
    if (index < 0 || index >= card.holes.length) {
        throw new Error(`No hole ${index} on the card`)
    }
    const next = card.strokes.slice()
    next[index] = strokes
    return { holes: card.holes, strokes: next }
}

export function cardTotals(card: Scorecard): CardTotals {
    let strokes = 0
    let par = 0
    let parAll = 0
    let played = 0
    card.holes.forEach((h, i) => {
        parAll += h.par
        const s = card.strokes[i]
        if (s !== null && s !== undefined) {
            strokes += s
            par += h.par
            played++
        }
    })
    return { strokes, par, parAll, played, toPar: strokes - par }
}

/** True when every hole has a score. */
export function cardComplete(card: Scorecard): boolean {
    return card.strokes.every((s) => s !== null)
}
