/*
 * Math that gives the same bits in every browser engine. The simulation must
 * use it, so that peers in a multiplayer game on Chromium, Firefox and Safari
 * stay in step. Math.hypot is not exact and its rounding differs between
 * engines; Math.sqrt is exact (IEEE 754), and so is x * x + y * y.
 */
export function hyp(x: number, y: number): number {
    return Math.sqrt(x * x + y * y)
}
