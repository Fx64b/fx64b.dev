/* Duellists: skill and habits. Habits are what you can learn to read:
   counter (plays what beats your last move), cycle (attack, trick, shield),
   shaken (guards after a hit), hothead (attacks after a hit), repeat
   (repeats what worked), mirror (copies your last move). */
import type { Look } from '../gfx/people'

export interface Opponent {
    lvl: number // skill 1..10 in year 1 (students grow with the years)
    w: [number, number, number] // weights: attack, shield, trick
    habit: 'counter' | 'cycle' | 'shaken' | 'hothead' | 'repeat' | 'mirror' | 'none'
    student?: boolean
    year?: number // for older students
    name?: string
    look?: Look
    about?: string
}

export const OPPONENTS: Record<string, Opponent> = {
    rowan: { lvl: 3, w: [6, 1, 2], habit: 'hothead', student: true },
    tamsin: { lvl: 2, w: [2, 1, 5], habit: 'mirror', student: true },
    kofi: { lvl: 2, w: [2, 5, 1], habit: 'shaken', student: true },
    bea: { lvl: 1, w: [1, 5, 2], habit: 'shaken', student: true },
    oswin: { lvl: 1, w: [1, 6, 1], habit: 'shaken', student: true },
    mei: { lvl: 3, w: [4, 1, 3], habit: 'repeat', student: true },
    elodie: { lvl: 2, w: [1, 2, 4], habit: 'none', student: true },
    felix: { lvl: 3, w: [3, 3, 3], habit: 'cycle', student: true },
    yusuf: { lvl: 2, w: [2, 2, 4], habit: 'repeat', student: true },
    cassius: { lvl: 4, w: [3, 2, 5], habit: 'shaken', student: true },
    imogen: { lvl: 5, w: [3, 3, 3], habit: 'counter', student: true },
    nell: { lvl: 2, w: [2, 1, 6], habit: 'mirror', student: true },
    // older students at the top of the club ladder
    forbes: {
        lvl: 6,
        year: 5,
        w: [5, 2, 2],
        habit: 'hothead',
        name: 'Duncan Forbes',
        about: 'A fifth-year Gryffindor. Big, fast and very loud.',
        look: { skin: 1, hair: 0, hairCol: 3, house: 0, grow: 4 },
    },
    navarro: {
        lvl: 7,
        year: 6,
        w: [2, 3, 4],
        habit: 'cycle',
        name: 'Ines Navarro',
        about: 'A sixth-year Ravenclaw. She plans three moves ahead.',
        look: { skin: 2, hair: 2, hairCol: 0, house: 2, grow: 5 },
    },
    mallory: {
        lvl: 9,
        year: 7,
        w: [3, 3, 3],
        habit: 'counter',
        name: 'Corvin Mallory',
        about: 'A seventh-year Slytherin and the champion of the club. He has not lost in two years.',
        look: { skin: 0, hair: 7, hairCol: 0, house: 3, grow: 6 },
    },
}
/** The Duelling Club ladder, from the bottom up. */
export const LADDER = ['oswin', 'bea', 'kofi', 'yusuf', 'tamsin', 'elodie', 'nell', 'mei', 'rowan', 'felix', 'cassius', 'imogen', 'forbes', 'navarro', 'mallory']
