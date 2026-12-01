// How the people of the island look: body sizes, skin and hair tones,
// clothes by role. Plain data; the renderer draws it.
import { BOTTOM, HAIR, HAT, type Look, type Role, TOP } from './types'

const SKIN = [
    0xf3d3b8, 0xeac3a2, 0xdcab86, 0xc98f68, 0xb0774f, 0x8f5c3c, 0x6f452c,
    0x553321,
]
const HAIR_TONES = [
    0x1d1814, 0x2e221a, 0x4a3323, 0x6b4a2e, 0x8a6a3d, 0xb99257, 0xd8c08a,
    0x9a3f24, 0x8f8f8c, 0xd9d6cf,
]
/** Holiday shirts: warm and bright, but not loud. */
const GUEST_TOPS = [
    0xf2efe6, 0xf4c95d, 0xef8f6b, 0x6fb7c9, 0x7fc4a0, 0xe46f6f, 0xf0a9b8,
    0x8fa8e0, 0xf7e2a8, 0x3f8f9c, 0xd96a4a, 0xb9a0d8,
]
const GUEST_BOTTOMS = [
    0xe8dfc8, 0xc9b58a, 0x4a6a8a, 0xf2efe6, 0x7a8a5a, 0x2f4f6f, 0xd97a5a,
    0x6a5a4a,
]
const SWIM = [0x2f7fa8, 0xe2574a, 0xf0b62c, 0x2fa38f, 0x8a4fa0, 0x1f3f5f]
const LOCAL_TOPS = [
    0xe9e2d0, 0xb9c4a0, 0xa9b9c9, 0xc98f6a, 0x8fa890, 0xd9c9a0, 0x7f93a8,
]
const LOCAL_BOTTOMS = [0x5a5248, 0x6f6452, 0x3f4a55, 0x8a7a5f, 0x4a4033]
const POLOS = [
    0xf6f4ee, 0xa8d0e6, 0xf2b8a8, 0xbfe0b0, 0xf4e08a, 0x2f5f8f, 0xd95f5f,
    0xc8b8e8,
]
const GOLF_BOTTOMS = [0xe9e2cf, 0xf6f4ee, 0x2f3f55, 0xbfb49a, 0x55606a]
const CAPS = [0xf6f4ee, 0x2f5f8f, 0xd95f5f, 0x2f6f55, 0xf0c23c, 0x33383c]
const STRAW = 0xe3cf9a
/** The resort uniform: a teal polo and sand trousers. */
const STAFF_TOP = 0x2f8f8a
const STAFF_BOTTOM = 0xd9cdb0
const STAFF_CAP = 0xf6f4ee

function pick(list: readonly number[], rand: () => number): number {
    return list[Math.floor(rand() * list.length) % list.length]
}

/** A look for a person with this role. */
export function makeLook(role: Role, rand: () => number): Look {
    const skin = pick(SKIN, rand)
    // Dark hair is the most common; fair skin has fair hair more often.
    const hairPick = rand()
    const hair =
        HAIR_TONES[
            Math.floor(
                (hairPick < 0.55 ? hairPick * 0.7 : hairPick) *
                    HAIR_TONES.length
            ) % HAIR_TONES.length
        ]
    const woman = rand() < 0.5
    const child = role === 'child'
    const look: Look = {
        height: child
            ? 0.6 + rand() * 0.18
            : (woman ? 0.93 : 0.99) + rand() * 0.1,
        build: (child ? 0.9 : 0.92) + rand() * 0.26,
        skin,
        hair,
        hairStyle: woman
            ? rand() < 0.5
                ? HAIR.long
                : rand() < 0.5
                  ? HAIR.bun
                  : HAIR.short
            : rand() < 0.1
              ? HAIR.bald
              : HAIR.short,
        hat: HAT.none,
        hatColour: STRAW,
        top: 0xffffff,
        topStyle: TOP.tee,
        bottom: 0xffffff,
        bottomStyle: BOTTOM.shorts,
        shoes: pick([0xf2efe6, 0x8a6a4a, 0x3a3f44, 0xd9c9a8], rand),
    }
    if (role === 'golfer') {
        look.top = pick(POLOS, rand)
        look.bottom = pick(GOLF_BOTTOMS, rand)
        look.bottomStyle =
            woman && rand() < 0.4
                ? BOTTOM.skirt
                : rand() < 0.45
                  ? BOTTOM.shorts
                  : BOTTOM.trousers
        look.hat = rand() < 0.75 ? HAT.cap : HAT.none
        look.hatColour = pick(CAPS, rand)
        look.shoes = 0xf6f4ee
    } else if (role === 'staff') {
        look.top = STAFF_TOP
        look.bottom = STAFF_BOTTOM
        look.bottomStyle = BOTTOM.trousers
        look.hat = rand() < 0.5 ? HAT.cap : HAT.none
        look.hatColour = STAFF_CAP
        look.shoes = 0x3a3f44
    } else if (role === 'local') {
        look.top = pick(LOCAL_TOPS, rand)
        look.topStyle = rand() < 0.3 ? TOP.long : TOP.tee
        look.bottom = pick(LOCAL_BOTTOMS, rand)
        look.bottomStyle =
            woman && rand() < 0.4
                ? BOTTOM.skirt
                : rand() < 0.7
                  ? BOTTOM.trousers
                  : BOTTOM.shorts
        look.hat = rand() < 0.35 ? HAT.sun : rand() < 0.15 ? HAT.cap : HAT.none
        look.hatColour = look.hat === HAT.cap ? pick(CAPS, rand) : STRAW
    } else {
        // Guests and children: holiday clothes, some in swim wear.
        const swim = rand() < (child ? 0.45 : 0.28)
        if (swim) {
            look.bottom = pick(SWIM, rand)
            look.bottomStyle = BOTTOM.swim
            if (woman) {
                look.top = look.bottom
                look.topStyle = TOP.sleeveless
            } else {
                look.top = skin
                look.topStyle = TOP.bare
            }
            look.shoes = skin
        } else {
            look.top = pick(GUEST_TOPS, rand)
            look.topStyle = rand() < 0.25 ? TOP.sleeveless : TOP.tee
            look.bottom = pick(GUEST_BOTTOMS, rand)
            look.bottomStyle =
                woman && rand() < 0.45
                    ? BOTTOM.skirt
                    : rand() < 0.8
                      ? BOTTOM.shorts
                      : BOTTOM.trousers
            if (look.bottomStyle === BOTTOM.skirt && rand() < 0.5) {
                // A dress: one colour.
                look.bottom = look.top
            }
        }
        look.hat = rand() < 0.3 ? HAT.sun : rand() < 0.15 ? HAT.cap : HAT.none
        look.hatColour = look.hat === HAT.cap ? pick(CAPS, rand) : STRAW
    }
    return look
}
