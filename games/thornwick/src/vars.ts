/* Mutable game-wide variables, shared by all modules. */

export const GV: Record<string, any> = {}
/** The cooldowns of the simulation kept in GV and not in GV.S. simHash()
    hashes them, and newGame() sets them to 0. */
export const GV_SIM = [
    'jobCd',
    'trainCd',
    'flowCd',
    'gateCd',
    'cntCd',
    'sqCd',
    'wCd',
]
