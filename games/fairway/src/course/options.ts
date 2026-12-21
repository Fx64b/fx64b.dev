// Options for the hole generator. They are part of what a hole is: the same
// (seed, version, options) always gives the same hole, so a link to a hole
// must carry them.

export interface HoleOptions {
    /**
     * The par of the hole. A course of several holes plans its par mix and
     * passes it in. Default: from the seed.
     */
    par?: 3 | 4 | 5
    /**
     * Build a challenge hole: harder, with one special feature (an island
     * green, a steep hole, a lake to carry, ...). Default false.
     */
    challenge?: boolean
}
