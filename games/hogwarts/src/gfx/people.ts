/* People: small pixel sprites for rooms (two views, walk frames, flip) and
   larger portraits for the dialogue box. Everyone is drawn from a Look, so
   the player, the classmates and the staff share one painter. */
import { hsh, tw } from './noise'

export const HOUSE = [0xa8261e, 0xe2b02a, 0x2a4c96, 0x24704a]
export const HOUSE2 = [0xe0b440, 0x2a2420, 0xb4793a, 0xc4ccd4]
export const HOUSE_NAME = ['Gryffindor', 'Hufflepuff', 'Ravenclaw', 'Slytherin']
export const SKINS = [
    0xf1d3bc, 0xe0b894, 0xd6aa82, 0xc4946a, 0x9c6e4a, 0x7a5236, 0x5a3a26,
]
export const HAIRC = [
    0x1e1814, 0x3a2618, 0x5a3a22, 0x8a4a26, 0xb06a2e, 0xc8a050, 0xe2cd8a,
    0x6e6a64, 0xd8d4cc, 0x3a3060,
]
export const HAIR_STYLES = [
    'Short',
    'Messy',
    'Long',
    'Ponytail',
    'Bun',
    'Curly',
    'Braids',
    'Bob',
    'Close crop',
]

export interface Look {
    skin: number // index into SKINS
    hair: number // index into HAIR_STYLES
    hairCol: number // index into HAIRC
    house?: number // -1 or undefined: no house colours (staff)
    robe?: number // robe colour, default black
    inner?: number // jumper / dress colour under the robe
    hat?: number // pointed hat colour, 0 = no hat
    beard?: number // beard colour (0 = none), long beards for the old ones
    beardLen?: number
    glasses?: 0 | 1 | 2 // 1 round, 2 square
    size?: number // -2 tiny ... 0 normal ... 3 huge
    grow?: number // 0..6: students grow over the years
    ghost?: boolean
    pink?: boolean // a bow in the hair
}

type Px = { w: number; h: number; px: Uint8ClampedArray }
function pix(w: number, h: number): Px {
    return { w, h, px: new Uint8ClampedArray(w * h * 4) }
}
function setP(p: Px, x: number, y: number, c: number, a = 255) {
    x |= 0
    y |= 0
    if (x < 0 || y < 0 || x >= p.w || y >= p.h || c < 0) {
        return
    }
    const k = (x + y * p.w) * 4
    p.px[k] = (c >> 16) & 255
    p.px[k + 1] = (c >> 8) & 255
    p.px[k + 2] = c & 255
    p.px[k + 3] = a
}
function rect(p: Px, x: number, y: number, w: number, h: number, c: number) {
    for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
            setP(p, i, j, c)
        }
    }
}
const opaque = (p: Px, x: number, y: number) =>
    x >= 0 && y >= 0 && x < p.w && y < p.h && p.px[(x + y * p.w) * 4 + 3] > 0

/* A dark outline around the shape, a little light on the top edges. */
function outline(p: Px, col = 0x1a1620) {
    const edge: number[] = []
    for (let y = 0; y < p.h; y++) {
        for (let x = 0; x < p.w; x++) {
            if (opaque(p, x, y)) {
                continue
            }
            if (
                opaque(p, x - 1, y) ||
                opaque(p, x + 1, y) ||
                opaque(p, x, y - 1) ||
                opaque(p, x, y + 1)
            ) {
                edge.push(x, y)
            }
        }
    }
    for (let i = 0; i < edge.length; i += 2) {
        setP(p, edge[i], edge[i + 1], col)
    }
}
function toCv(p: Px, flip = false, alpha = 1) {
    const c = document.createElement('canvas')
    c.width = p.w
    c.height = p.h
    const g = c.getContext('2d')
    const im = g.createImageData(p.w, p.h)
    if (flip) {
        for (let y = 0; y < p.h; y++) {
            for (let x = 0; x < p.w; x++) {
                const a = (x + y * p.w) * 4,
                    b = (p.w - 1 - x + y * p.w) * 4
                for (let k = 0; k < 4; k++) {
                    im.data[b + k] = p.px[a + k]
                }
            }
        }
    } else {
        im.data.set(p.px)
    }
    if (alpha < 1) {
        for (let i = 3; i < im.data.length; i += 4) {
            im.data[i] = im.data[i] * alpha
        }
    }
    g.putImageData(im, 0, 0)
    return c
}

const colors = (L: Look) => {
    const skin = L.ghost ? 0xc8dce6 : SKINS[L.skin % SKINS.length]
    const hair = L.ghost ? 0xe4eef2 : HAIRC[L.hairCol % HAIRC.length]
    const house = L.house != null && L.house >= 0 ? L.house : -1
    const robe = L.ghost ? 0xa8c0cc : (L.robe ?? 0x24222a)
    const inner = L.ghost
        ? 0xbcd0da
        : (L.inner ?? (house >= 0 ? 0x5c5e66 : tw(robe, 1.35)))
    const trim = house >= 0 ? HOUSE[house] : tw(robe, 1.5)
    const trim2 = house >= 0 ? HOUSE2[house] : tw(robe, 0.6)
    return { skin, hair, robe, inner, trim, trim2 }
}

/* ---------- room sprite ---------- */
export const PW = 28,
    PH = 52
/* The anchor of a person sprite: the point between the feet. */
export const POX = 14,
    POY = 50
const cache = new Map<string, HTMLCanvasElement>()
/**
 * A person standing (frame 0) or walking (frames 1..3), seen from the front
 * (back false: facing down-right, flipped: down-left) or from the back.
 */
export function personSprite(
    L: Look,
    back = false,
    frame = 0,
    flip = false,
    sit = false
): HTMLCanvasElement {
    const key = JSON.stringify(L) + back + frame + flip + sit
    const hit = cache.get(key)
    if (hit) {
        return hit
    }
    const p = pix(PW, PH)
    const { skin, hair, robe, inner, trim, trim2 } = colors(L)
    const size = L.size || 0
    const grow = L.grow ?? 3
    const big = size >= 2
    // Body height from the feet up to the shoulders.
    const body = Math.max(9, 15 + size * 3 + Math.round(grow / 2) - (sit ? 4 : 0))
    const feet = POY
    const sh = feet - body // shoulder line
    const hx = POX - 5 // head left
    const hy = sh - 10 // head top
    const half = big ? 8 : 6
    const robeD = tw(robe, 0.78),
        robeL = tw(robe, 1.25)
    // ---- feet
    const step = frame === 1 ? 1 : frame === 3 ? -1 : 0
    if (!sit) {
        rect(p, POX - 4 + step, feet - 2, 3, 2, 0x221c18)
        rect(p, POX + 1 - step, feet - 2, 3, 2, 0x221c18)
    } else {
        rect(p, POX - 3, feet - 1, 6, 1, 0x221c18)
    }
    // ---- robe: a trapezoid from the shoulders to the feet
    for (let y = sh; y < feet - (sit ? 1 : 2); y++) {
        const t = (y - sh) / Math.max(1, feet - sh)
        const hw = Math.round(half - 1 + t * 2 + (big ? 1 : 0))
        for (let x = POX - hw; x < POX + hw; x++) {
            const side = x < POX - hw + 2 ? robeD : x >= POX + hw - 1 ? robeL : robe
            setP(p, x, y, side)
        }
        if (!back) {
            // The robe opens at the front over the jumper, with house lining.
            const o = Math.round(1 + t * 2)
            for (let x = POX - o; x < POX + o; x++) {
                setP(p, x, y, inner)
            }
            setP(p, POX - o - 1, y, trim)
            setP(p, POX + o, y, trim)
        }
    }
    if (!back) {
        // Collar, shirt and tie (students), or a clasp (staff).
        setP(p, POX - 2, sh, 0xeae6dc)
        setP(p, POX + 1, sh, 0xeae6dc)
        setP(p, POX - 1, sh, 0xeae6dc)
        setP(p, POX, sh, 0xeae6dc)
        if (L.house != null && L.house >= 0) {
            for (let y = sh + 1; y < sh + 6; y++) {
                setP(p, POX - 1, y, (y - sh) % 2 ? trim : trim2)
                setP(p, POX, y, (y - sh) % 2 ? trim : trim2)
            }
            // House crest on the chest.
            rect(p, POX + 3, sh + 2, 2, 2, trim)
        } else {
            setP(p, POX - 1, sh + 1, 0xd8b048)
            setP(p, POX, sh + 1, 0xd8b048)
        }
    }
    // ---- arms (sleeves and hands), swinging a little when walking
    const sw = frame === 1 ? 1 : frame === 3 ? -1 : 0
    const armLen = big ? 11 : 8 + Math.round(grow / 3)
    for (let k = 0; k < armLen; k++) {
        setP(p, POX - half - 1, sh + 1 + k + (k > 3 ? sw : 0), robeD)
        setP(p, POX - half, sh + 1 + k, robeD)
        setP(p, POX + half - 1, sh + 1 + k, robeL)
        setP(p, POX + half, sh + 1 + k + (k > 3 ? -sw : 0), robeL)
    }
    rect(p, POX - half - 1, sh + 1 + armLen + sw, 2, 2, skin)
    rect(p, POX + half - 1, sh + 1 + armLen - sw, 2, 2, skin)
    if (!back && !sit) {
        // A wand in the right hand.
        setP(p, POX + half + 1, sh + armLen - sw, 0x5a3a22)
        setP(p, POX + half + 2, sh + armLen - 1 - sw, 0x5a3a22)
    }
    // ---- head
    const skinD = tw(skin, 0.86)
    rect(p, hx, hy, 10, 10, skin)
    rect(p, hx, hy + 9, 10, 1, skinD)
    rect(p, POX - 1, hy + 10, 2, 1, skinD)
    if (!back) {
        const ex = 1 // look to the right a little
        rect(p, hx + 2 + ex, hy + 5, 1, 2, 0x221e28)
        rect(p, hx + 6 + ex, hy + 5, 1, 2, 0x221e28)
        setP(p, hx + 4 + ex, hy + 8, tw(skin, 0.7))
        setP(p, hx + 5 + ex, hy + 8, tw(skin, 0.7))
        setP(p, hx + 1, hy + 7, tw(skin, 0.94))
        if (L.glasses) {
            const gc = 0x2c2a30
            for (const gx of [hx + 1 + ex, hx + 5 + ex]) {
                if (L.glasses === 1) {
                    setP(p, gx, hy + 5, gc)
                    setP(p, gx + 2, hy + 5, gc)
                    setP(p, gx + 1, hy + 4, gc)
                    setP(p, gx + 1, hy + 7, gc)
                } else {
                    rect(p, gx, hy + 4, 3, 1, gc)
                    setP(p, gx, hy + 5, gc)
                    setP(p, gx + 2, hy + 5, gc)
                }
            }
            setP(p, hx + 4 + ex, hy + 5, gc)
        }
    }
    hairOn(p, L, hair, hx, hy, back)
    // ---- beard
    if (L.beard) {
        const bl = L.beardLen ?? 6
        for (let y = hy + 7; y < hy + 10 + bl; y++) {
            const w = y < hy + 10 ? 5 : Math.max(1, 5 - Math.floor((y - hy - 10) / 3))
            for (let x = POX - w; x < POX + w; x++) {
                if (back && y > hy + 9) {
                    continue
                }
                if (!back && y < hy + 9 && x > POX - 3 && x < POX + 2) {
                    continue
                }
                setP(p, x, y, hsh(x, y, 3) < 0.2 ? tw(L.beard, 0.88) : L.beard)
            }
        }
    }
    // ---- hat
    if (L.hat) {
        const hc = L.hat,
            hd = tw(hc, 0.75)
        rect(p, hx - 2, hy + 1, 14, 2, hd)
        for (let k = 0; k < 9; k++) {
            const w = Math.max(1, 5 - Math.floor(k / 2))
            for (let x = POX - w; x < POX + w; x++) {
                setP(p, x + (k > 6 ? 1 : 0), hy - k, x < POX - w + 2 ? hd : hc)
            }
        }
    }
    outline(p)
    const cv = toCv(p, flip, L.ghost ? 0.72 : 1)
    cache.set(key, cv)
    return cv
}

function hairOn(p: Px, L: Look, hair: number, hx: number, hy: number, back: boolean) {
    const d = tw(hair, 0.78),
        l = tw(hair, 1.22)
    const H = (x: number, y: number) =>
        setP(p, x, y, (x + y) % 5 === 0 ? d : (x * 3 + y) % 7 === 0 ? l : hair)
    const st = L.hair % HAIR_STYLES.length
    if (st === 8) {
        // close crop: only a darker top
        for (let x = hx; x < hx + 10; x++) {
            setP(p, x, hy, d)
            setP(p, x, hy + 1, hsh(x, 1, 2) < 0.5 ? d : hair)
        }
        if (back) {
            for (let y = hy; y < hy + 6; y++) {
                for (let x = hx; x < hx + 10; x++) {
                    if (hsh(x, y, 9) < 0.5) {
                        setP(p, x, y, d)
                    }
                }
            }
        }
        return
    }
    // a cap of hair over the top of the head
    const top = st === 5 ? 4 : 3
    for (let y = hy - (st === 5 || st === 1 ? 1 : 0); y < hy + top; y++) {
        for (let x = hx - (st === 5 ? 1 : 0); x < hx + 10 + (st === 5 ? 1 : 0); x++) {
            H(x, y)
        }
    }
    if (!back) {
        // a fringe on the side away from the face
        H(hx, hy + 3)
        H(hx, hy + 4)
        H(hx + 9, hy + 3)
        if (st !== 4) {
            H(hx + 1, hy + 3)
        }
    } else {
        // from the back the hair covers the head
        for (let y = hy; y < hy + 8; y++) {
            for (let x = hx; x < hx + 10; x++) {
                H(x, y)
            }
        }
    }
    const sideTo = (y1: number, x0: number, x1: number) => {
        for (let y = hy + 2; y < y1; y++) {
            for (let x = x0; x <= x1; x++) {
                H(x, y)
            }
        }
    }
    switch (st) {
        case 1: // messy: spikes
            for (let x = hx; x < hx + 10; x += 2) {
                H(x + (hsh(x, 0, 4) < 0.5 ? 0 : 1), hy - 2)
            }
            H(hx - 1, hy + 2)
            H(hx + 10, hy + 3)
            break
        case 2: // long
            sideTo(hy + 15, hx - 1, hx)
            sideTo(hy + 15, hx + 9, hx + 10)
            if (back) {
                sideTo(hy + 15, hx, hx + 9)
            }
            break
        case 3: // ponytail
            sideTo(hy + 5, hx, hx)
            sideTo(hy + 5, hx + 9, hx + 9)
            for (let y = hy + 2; y < hy + 12; y++) {
                H(hx + 10 + (y > hy + 6 ? 1 : 0), y)
                if (back) {
                    H(hx + 4, y + 4)
                    H(hx + 5, y + 4)
                }
            }
            break
        case 4: // bun
            for (let y = hy - 4; y < hy; y++) {
                for (let x = hx + 3; x < hx + 7; x++) {
                    H(x, y)
                }
            }
            sideTo(hy + 5, hx, hx)
            sideTo(hy + 5, hx + 9, hx + 9)
            break
        case 5: // curly: volume all round
            sideTo(hy + 9, hx - 2, hx)
            sideTo(hy + 9, hx + 9, hx + 11)
            for (let x = hx - 1; x < hx + 11; x += 2) {
                H(x, hy - 2)
            }
            if (back) {
                sideTo(hy + 10, hx, hx + 9)
            }
            break
        case 6: // braids
            sideTo(hy + 6, hx, hx)
            sideTo(hy + 6, hx + 9, hx + 9)
            for (let y = hy + 6; y < hy + 18; y++) {
                const c = y % 2 ? d : hair
                setP(p, hx - 1, y, c)
                setP(p, hx + 10, y, c)
            }
            if (back) {
                sideTo(hy + 9, hx, hx + 9)
            }
            break
        case 7: // bob
            sideTo(hy + 9, hx - 1, hx)
            sideTo(hy + 9, hx + 9, hx + 10)
            if (back) {
                sideTo(hy + 9, hx, hx + 9)
            }
            break
        default: // short
            sideTo(hy + 5, hx, hx)
            sideTo(hy + 5, hx + 9, hx + 9)
    }
    if (L.pink) {
        rect(p, hx + 7, hy - 1, 3, 2, 0xd8608a)
    }
}

/* ---------- portraits ---------- */
export type Mood = 'calm' | 'happy' | 'sad' | 'cross' | 'shock'
const pcache = new Map<string, HTMLCanvasElement>()
export const PORT = 48
/** A head-and-shoulders portrait for the dialogue box (48 x 48 pixels). */
export function portrait(L: Look, mood: Mood = 'calm'): HTMLCanvasElement {
    const key = JSON.stringify(L) + mood
    const hit = pcache.get(key)
    if (hit) {
        return hit
    }
    const p = pix(PORT, PORT)
    const { skin, hair, robe, inner, trim, trim2 } = colors(L)
    const skinD = tw(skin, 0.86),
        skinL = tw(skin, 1.06)
    const big = (L.size || 0) >= 2
    // shoulders and robe
    for (let y = 36; y < 48; y++) {
        const hw = Math.min(22, 12 + (y - 36) * 2 + (big ? 3 : 0))
        for (let x = 24 - hw; x < 24 + hw; x++) {
            setP(p, x, y, x < 24 - hw + 3 ? tw(robe, 0.8) : x > 24 + hw - 4 ? tw(robe, 1.2) : robe)
        }
    }
    // the front opening, collar and tie
    for (let y = 36; y < 48; y++) {
        const o = 2 + Math.floor((y - 36) / 3)
        for (let x = 24 - o; x < 24 + o; x++) {
            setP(p, x, y, inner)
        }
        setP(p, 24 - o - 1, y, trim)
        setP(p, 24 + o, y, trim)
    }
    rect(p, 20, 35, 8, 2, 0xeae6dc)
    if (L.house != null && L.house >= 0) {
        for (let y = 36; y < 48; y++) {
            const c = Math.floor((y - 36) / 2) % 2 ? trim2 : trim
            rect(p, 23, y, 2, 1, c)
        }
        rect(p, 31, 40, 4, 4, trim)
        setP(p, 32, 41, trim2)
    }
    // neck and head
    rect(p, 20, 30, 8, 6, skinD)
    const hx = 13,
        hy = 8
    for (let y = 0; y < 24; y++) {
        // rounded jaw
        const inset = y < 2 ? 2 : y < 4 ? 1 : y > 20 ? y - 19 : 0
        for (let x = inset; x < 22 - inset; x++) {
            setP(p, hx + x, hy + y, x < 2 ? skinD : x > 18 ? skinD : skin)
        }
    }
    rect(p, hx - 1, hy + 10, 1, 4, skinD) // ears
    rect(p, hx + 22, hy + 10, 1, 4, skinD)
    // eyes
    const ey = hy + 11
    const eyeC = 0x221e28
    for (const ex of [hx + 5, hx + 14]) {
        if (mood === 'happy') {
            setP(p, ex, ey + 1, eyeC)
            setP(p, ex + 1, ey, eyeC)
            setP(p, ex + 2, ey + 1, eyeC)
        } else if (mood === 'shock') {
            rect(p, ex, ey - 1, 3, 3, 0xf4f0ea)
            setP(p, ex + 1, ey, eyeC)
        } else {
            rect(p, ex, ey, 3, 2, 0xf4f0ea)
            rect(p, ex + 1, ey, 2, 2, eyeC)
        }
        // brows
        const by = ey - 3
        if (mood === 'cross') {
            setP(p, ex, ex < hx + 10 ? by : by + 1, tw(hair, 0.8))
            setP(p, ex + 1, by + (ex < hx + 10 ? 0 : 1), tw(hair, 0.8))
            setP(p, ex + 2, ex < hx + 10 ? by + 1 : by, tw(hair, 0.8))
        } else if (mood === 'sad') {
            setP(p, ex, ex < hx + 10 ? by + 1 : by, tw(hair, 0.8))
            setP(p, ex + 1, by, tw(hair, 0.8))
            setP(p, ex + 2, ex < hx + 10 ? by : by + 1, tw(hair, 0.8))
        } else {
            rect(p, ex, mood === 'shock' ? by - 1 : by, 3, 1, tw(hair, 0.8))
        }
    }
    // nose and mouth
    rect(p, hx + 10, hy + 14, 2, 3, skinD)
    setP(p, hx + 12, hy + 16, skinD)
    const my = hy + 19
    const mc = tw(skin, 0.62)
    if (mood === 'happy') {
        rect(p, hx + 8, my, 6, 1, mc)
        setP(p, hx + 7, my - 1, mc)
        setP(p, hx + 14, my - 1, mc)
        rect(p, hx + 9, my + 1, 4, 1, 0xf4f0ea)
    } else if (mood === 'sad' || mood === 'cross') {
        rect(p, hx + 8, my + 1, 6, 1, mc)
        setP(p, hx + 7, my + 2, mc)
        setP(p, hx + 14, my + 2, mc)
    } else if (mood === 'shock') {
        rect(p, hx + 9, my, 3, 3, mc)
    } else {
        rect(p, hx + 8, my, 6, 1, mc)
    }
    // cheeks
    setP(p, hx + 4, hy + 16, skinL)
    setP(p, hx + 17, hy + 16, skinL)
    if (L.glasses) {
        const gc = 0x2c2a30
        for (const ex of [hx + 4, hx + 13]) {
            if (L.glasses === 1) {
                for (let a = 0; a < 16; a++) {
                    const t = (a / 16) * Math.PI * 2
                    setP(p, ex + 2.5 + Math.cos(t) * 3, ey + 0.5 + Math.sin(t) * 2.6, gc)
                }
            } else {
                rect(p, ex - 1, ey - 2, 7, 1, gc)
                rect(p, ex - 1, ey + 3, 7, 1, gc)
                rect(p, ex - 1, ey - 2, 1, 6, gc)
                rect(p, ex + 5, ey - 2, 1, 6, gc)
            }
        }
        rect(p, hx + 9, ey, 3, 1, gc)
    }
    portraitHair(p, L, hair, hx, hy)
    if (L.beard) {
        const bl = (L.beardLen ?? 6) * 2
        for (let y = hy + 17; y < Math.min(48, hy + 24 + bl); y++) {
            const w = y < hy + 24 ? 11 : Math.max(2, 11 - Math.floor((y - hy - 24) / 2))
            for (let x = 24 - w; x < 24 + w; x++) {
                if (y < hy + 22 && x > 19 && x < 28) {
                    continue // the mouth shows
                }
                setP(p, x, y, hsh(x, y, 4) < 0.25 ? tw(L.beard, 0.86) : L.beard)
            }
        }
    }
    if (L.hat) {
        const hc = L.hat,
            hd = tw(hc, 0.75)
        rect(p, hx - 5, hy + 1, 32, 4, hd)
        for (let k = 0; k < 14; k++) {
            const w = Math.max(1, 11 - k)
            for (let x = 24 - w; x < 24 + w; x++) {
                setP(p, x + (k > 9 ? k - 9 : 0), hy + 1 - k, x < 24 - w + 3 ? hd : hc)
            }
        }
    }
    outline(p)
    const cv = toCv(p, false, L.ghost ? 0.75 : 1)
    pcache.set(key, cv)
    return cv
}

function portraitHair(p: Px, L: Look, hair: number, hx: number, hy: number) {
    const d = tw(hair, 0.78),
        l = tw(hair, 1.2)
    const H = (x: number, y: number) =>
        setP(p, x, y, (x * 2 + y) % 7 === 0 ? d : (x + y * 3) % 11 === 0 ? l : hair)
    const box = (x0: number, y0: number, x1: number, y1: number) => {
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                H(x, y)
            }
        }
    }
    const st = L.hair % HAIR_STYLES.length
    if (st === 8) {
        for (let x = hx + 2; x < hx + 20; x++) {
            setP(p, x, hy, d)
            setP(p, x, hy + 1, hsh(x, 1, 3) < 0.5 ? d : tw(hair, 0.9))
        }
        return
    }
    // cap
    box(hx - 1, hy - 2, hx + 23, hy + 5)
    // fringe
    for (let x = hx; x < hx + 22; x++) {
        const f = st === 1 ? (x % 3) + 1 : st === 7 ? 3 : st === 5 ? 3 : x < hx + 8 ? 3 : 1
        for (let y = hy + 5; y < hy + 5 + f; y++) {
            H(x, y)
        }
    }
    switch (st) {
        case 1:
            for (let x = hx; x < hx + 22; x += 3) {
                H(x, hy - 3)
                H(x + 1, hy - 4)
            }
            box(hx - 2, hy + 3, hx, hy + 10)
            box(hx + 22, hy + 3, hx + 24, hy + 10)
            break
        case 2:
            box(hx - 3, hy + 2, hx + 1, hy + 34)
            box(hx + 21, hy + 2, hx + 25, hy + 34)
            break
        case 3:
            box(hx - 1, hy + 2, hx + 1, hy + 12)
            box(hx + 21, hy + 2, hx + 23, hy + 12)
            box(hx + 23, hy + 6, hx + 26, hy + 24)
            break
        case 4:
            box(hx + 6, hy - 8, hx + 16, hy - 1)
            box(hx - 1, hy + 2, hx + 1, hy + 11)
            box(hx + 21, hy + 2, hx + 23, hy + 11)
            break
        case 5:
            box(hx - 5, hy - 4, hx + 27, hy + 2)
            box(hx - 5, hy + 2, hx, hy + 20)
            box(hx + 22, hy + 2, hx + 27, hy + 20)
            break
        case 6:
            box(hx - 1, hy + 2, hx + 1, hy + 12)
            box(hx + 21, hy + 2, hx + 23, hy + 12)
            for (let y = hy + 12; y < hy + 36; y++) {
                const c = Math.floor(y / 2) % 2 ? d : hair
                setP(p, hx - 1, y, c)
                setP(p, hx, y, c)
                setP(p, hx + 21, y, c)
                setP(p, hx + 22, y, c)
            }
            break
        case 7:
            box(hx - 3, hy + 2, hx + 1, hy + 20)
            box(hx + 21, hy + 2, hx + 25, hy + 20)
            break
        default:
            box(hx - 1, hy + 2, hx + 1, hy + 11)
            box(hx + 21, hy + 2, hx + 23, hy + 11)
    }
    if (L.pink) {
        box(hx + 15, hy - 4, hx + 21, hy)
    }
}
