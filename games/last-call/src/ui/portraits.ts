import type { BottleDef, GuestState, IngredientId } from '../sim/types'

/* ------------------------------------------------------------------ */
/*  Colour helpers                                                    */
/* ------------------------------------------------------------------ */

function shade(hex: string, amt: number): string {
    const n = parseInt(hex.replace('#', ''), 16)
    const mix = (c: number) =>
        Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))
    const r = mix((n >> 16) & 255)
    const g = mix((n >> 8) & 255)
    const b = mix(n & 255)
    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

const SKIN_TONES = [
    '#f3cfb3',
    '#e8b48f',
    '#d29a6f',
    '#b07850',
    '#8a5636',
    '#653c25',
]
const HAIR_TONES = [
    '#2b1d16',
    '#4a2f1f',
    '#6e4426',
    '#a26a3a',
    '#c9a26b',
    '#8d8a86',
    '#1b1714',
]
const EYE_TONES = ['#3d2b1f', '#4f6b3a', '#3b5a7a', '#6b4a2a']

const OUTFIT_TONES: Record<GuestState['archetype'], string[]> = {
    chatty: ['#b5652d', '#9c3d2e', '#3f6b5a', '#c08a2e'],
    stressed: ['#4a5563', '#3c4a5e', '#5b5348'],
    vip: ['#1e1a1f', '#2a2233', '#1d2a2a'],
    critic: ['#1d1a1a', '#2b2422', '#23262b'],
}
const SCARF_TONES = ['#d9a441', '#c94f3d', '#e8dcc0', '#5d8a6e']
const ACCENT_TONES = ['#b3263e', '#d9a441', '#2f5f73']

type HairStyle = 'short' | 'bob' | 'curly' | 'bun' | 'messy'

export type GuestMood = 'happy' | 'neutral' | 'tense' | 'cheer' | 'angry'

export function guestMood(guest: GuestState): GuestMood {
    const ratio = guest.patience / Math.max(1, guest.maxPatience)
    if (guest.charmed || ratio > 0.62) {
        return 'happy'
    }
    if (ratio < 0.3) {
        return 'tense'
    }
    return 'neutral'
}

/* ------------------------------------------------------------------ */
/*  Hair                                                              */
/* ------------------------------------------------------------------ */

function hairBack(style: HairStyle, fill: string): string {
    if (style === 'bob') {
        return `<path d="M27 46 Q25 17 50 16 Q75 17 73 46 L74 64 Q67 67 64 58 L36 58 Q33 67 26 64 Z" fill="${fill}"/>`
    }
    if (style === 'curly') {
        const circles = [
            [30, 36, 8],
            [34, 25, 8.5],
            [43, 19, 9],
            [55, 18, 9],
            [65, 24, 8.5],
            [70, 35, 8],
            [29, 47, 6.5],
            [71, 47, 6.5],
        ]
        return circles
            .map(
                ([x, y, r]) =>
                    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
            )
            .join('')
    }
    if (style === 'bun') {
        return `<circle cx="50" cy="15" r="8" fill="${fill}"/>`
    }
    return ''
}

function hairFront(style: HairStyle, fill: string, hi: string): string {
    switch (style) {
        case 'bob':
            return `<path d="M30 40 Q32 20 52 20 Q69 21 71 37 Q61 28 47 31 Q37 33 30 40 Z" fill="${fill}"/>
                <path d="M40 25 Q50 21 61 25" stroke="${hi}" stroke-width="1.2" fill="none" opacity=".5"/>`
        case 'curly':
            return `<path d="M31 38 Q33 23 50 22 Q67 23 69 38 Q63 30 56 31 Q50 27 44 31 Q37 30 31 38 Z" fill="${fill}"/>`
        case 'messy':
            return `<path d="M30 40 L27 27 L35 31 L35 19 L43 26 L48 15 L53 25 L61 16 L62 27 L70 22 L68 32 L71 40 Q61 31 50 32 Q39 31 30 40 Z" fill="${fill}"/>
                <path d="M44 22 L47 28 M56 21 L55 28" stroke="${hi}" stroke-width="1" opacity=".45"/>`
        case 'bun':
        case 'short':
        default:
            return `<path d="M30 41 Q28 20 50 19 Q72 20 70 41 Q67 30 58 28 Q48 32 38 29 Q32 32 30 41 Z" fill="${fill}"/>
                <path d="M38 24 Q49 20 61 24" stroke="${hi}" stroke-width="1.2" fill="none" opacity=".45"/>`
    }
}

/* ------------------------------------------------------------------ */
/*  Guest portrait                                                    */
/* ------------------------------------------------------------------ */

export function renderGuestPortraitSvg(
    guest: GuestState,
    moodOverride?: GuestMood,
    idSuffix = ''
): string {
    const seed = guest.avatarSeed
    const uid = `lc${guest.id}${idSuffix}`
    const skin = SKIN_TONES[seed % SKIN_TONES.length]
    const skinHi = shade(skin, 0.22)
    const skinLo = shade(skin, -0.28)
    const hair = HAIR_TONES[(seed >> 3) % HAIR_TONES.length]
    const hairHi = shade(hair, 0.35)
    const eye = EYE_TONES[(seed >> 5) % EYE_TONES.length]
    const outfits = OUTFIT_TONES[guest.archetype]
    const outfit = outfits[(seed >> 2) % outfits.length]
    const mood = moodOverride ?? guestMood(guest)

    let style: HairStyle
    if (guest.archetype === 'stressed') {
        style = 'messy'
    } else if (guest.archetype === 'chatty') {
        style = (['bob', 'curly', 'bun'] as HairStyle[])[(seed >> 6) % 3]
    } else {
        style = 'short'
    }
    const hasHat = guest.archetype === 'vip' || guest.archetype === 'critic'
    const mustache =
        (guest.archetype === 'vip' || guest.archetype === 'critic') &&
        (seed >> 7) % 3 === 0

    /* ---- outfit (drawn under the head) ---- */
    let torso = `<path d="M6 116 C9 90 26 79 50 79 C74 79 91 90 94 116 Z" fill="url(#${uid}o)"/>`
    let neckWear = ''
    if (guest.archetype === 'vip') {
        const tie = ACCENT_TONES[(seed >> 4) % ACCENT_TONES.length]
        torso += `
            <path d="M40 78 L50 101 L60 78 Z" fill="#f2ece2"/>
            <path d="M40 78 L33 86 L43 94 L50 101 Z" fill="${shade(outfit, 0.12)}"/>
            <path d="M60 78 L67 86 L57 94 L50 101 Z" fill="${shade(outfit, 0.12)}"/>
            <path d="M72 96 L82 94 L81 99 L72 100 Z" fill="${tie}" opacity=".9"/>`
        neckWear = `<path d="M50 81 L42 77 L42 85 Z M50 81 L58 77 L58 85 Z" fill="${tie}"/>
            <circle cx="50" cy="81" r="2" fill="${shade(tie, -0.25)}"/>`
    } else if (guest.archetype === 'critic') {
        neckWear = `<path d="M38 66 Q50 73 62 66 L63 82 Q50 88 37 82 Z" fill="${shade(outfit, 0.08)}"/>
            <path d="M41 72 Q50 77 59 72 M40 76 Q50 81 60 76" stroke="${shade(outfit, 0.22)}" stroke-width="1" fill="none"/>`
    } else if (guest.archetype === 'stressed') {
        torso += `
            <path d="M41 78 L50 104 L59 78 Z" fill="#ece8df"/>
            <path d="M41 78 L35 84 L45 90 Z M59 78 L65 84 L55 90 Z" fill="#f6f3ec"/>
            <g transform="rotate(9 50 82)">
                <path d="M48 83 L53 83 L55 101 L50.5 106 L46 101 Z" fill="#9c2f35"/>
                <path d="M47.5 80 L53.5 80 L52.5 85 L48.5 85 Z" fill="#7d2228"/>
            </g>`
    } else {
        const scarf = SCARF_TONES[(seed >> 4) % SCARF_TONES.length]
        torso += `
            <path d="M28 92 Q50 99 72 92" stroke="${shade(outfit, -0.18)}" stroke-width="1.2" fill="none" opacity=".6"/>
            <path d="M24 102 Q50 109 76 102" stroke="${shade(outfit, -0.18)}" stroke-width="1.2" fill="none" opacity=".6"/>`
        neckWear = `<path d="M35 70 Q50 81 65 70 L66 78 Q50 89 34 78 Z" fill="${scarf}"/>
            <path d="M55 80 L62 79 L61 100 L55 100 Z" fill="${shade(scarf, -0.12)}"/>
            <path d="M55.5 100 v3 M57.5 100 v3 M59.5 100 v3" stroke="${shade(scarf, -0.12)}" stroke-width="1"/>`
    }

    /* ---- face features by mood ---- */
    const browY =
        mood === 'angry' || mood === 'tense'
            ? 1.6
            : mood === 'happy' || mood === 'cheer'
              ? -1.4
              : 0
    const browIn = mood === 'angry' ? 2.6 : mood === 'tense' ? 1.6 : 0
    const brows = `<path d="M37 ${38 + browY} Q41 ${35.8 + browY} 45.5 ${37.2 + browY + browIn}" stroke="${hair}" stroke-width="2" stroke-linecap="round" fill="none"/>
        <path d="M63 ${38 + browY} Q59 ${35.8 + browY} 54.5 ${37.2 + browY + browIn}" stroke="${hair}" stroke-width="2" stroke-linecap="round" fill="none"/>`

    let eyes: string
    if (mood === 'cheer') {
        eyes = `<path d="M38 46 Q41.5 42.5 45 46 M55 46 Q58.5 42.5 62 46" stroke="#2a1a12" stroke-width="1.8" stroke-linecap="round" fill="none"/>`
    } else {
        const ry = mood === 'tense' || mood === 'angry' ? 2.2 : 2.9
        eyes = `<g class="eyes">
            <ellipse cx="41.5" cy="45.5" rx="3.8" ry="${ry}" fill="#fbf6ee"/>
            <ellipse cx="58.5" cy="45.5" rx="3.8" ry="${ry}" fill="#fbf6ee"/>
            <circle cx="42" cy="45.8" r="2.1" fill="${eye}"/>
            <circle cx="59" cy="45.8" r="2.1" fill="${eye}"/>
            <circle cx="42" cy="45.8" r="1" fill="#120b08"/>
            <circle cx="59" cy="45.8" r="1" fill="#120b08"/>
            <circle cx="42.8" cy="45" r=".6" fill="#fff"/>
            <circle cx="59.8" cy="45" r=".6" fill="#fff"/>
            <path d="M37.6 ${45.5 - ry + 0.4} Q41.5 ${42.2 - (ry - 2.9)} 45.4 ${45.5 - ry + 0.4} M54.6 ${45.5 - ry + 0.4} Q58.5 ${42.2 - (ry - 2.9)} 62.4 ${45.5 - ry + 0.4}" stroke="${skinLo}" stroke-width="1.1" fill="none"/>
        </g>`
    }

    let mouth: string
    if (mood === 'cheer' || mood === 'happy') {
        const wide = mood === 'cheer' ? 1.25 : 1
        mouth = `<path d="M${50 - 6.5 * wide} 57.5 Q50 ${57.5 + 7 * wide} ${50 + 6.5 * wide} 57.5 Q50 ${59.8} ${50 - 6.5 * wide} 57.5 Z" fill="#6b2a22"/>
            <path d="M${50 - 5 * wide} 58.4 Q50 60.4 ${50 + 5 * wide} 58.4 L${50 + 4 * wide} 59.8 Q50 61.2 ${50 - 4 * wide} 59.8 Z" fill="#fbf6ee"/>`
    } else if (mood === 'tense') {
        mouth = `<path d="M44.5 60.5 Q50 57.5 55.5 60.5" stroke="#6b2a22" stroke-width="1.8" stroke-linecap="round" fill="none"/>`
    } else if (mood === 'angry') {
        mouth = `<path d="M43.5 61.5 Q50 56.5 56.5 61.5 Q50 59.5 43.5 61.5 Z" fill="#6b2a22" stroke="#6b2a22" stroke-width="1.2" stroke-linejoin="round"/>`
    } else {
        mouth = `<path d="M45 59 Q50 60.6 55 59" stroke="#6b2a22" stroke-width="1.8" stroke-linecap="round" fill="none"/>`
    }

    const blushAlpha = guest.charmed || mood === 'cheer' ? 0.5 : 0.16
    const blush = `<ellipse cx="36.5" cy="53" rx="4.6" ry="2.6" fill="#ff6f61" opacity="${blushAlpha}"/>
        <ellipse cx="63.5" cy="53" rx="4.6" ry="2.6" fill="#ff6f61" opacity="${blushAlpha}"/>`

    /* ---- headwear & extras ---- */
    let headwear = ''
    if (guest.archetype === 'vip') {
        headwear = `
            <ellipse cx="50" cy="27.5" rx="28" ry="5.5" fill="#1a1614"/>
            <path d="M33 27.5 Q31.5 9 50 8 Q68.5 9 67 27.5 Z" fill="url(#${uid}h)"/>
            <path d="M42 10.5 Q50 15 58 10.5" stroke="#0e0c0b" stroke-width="1.4" fill="none" opacity=".7"/>
            <path d="M33.3 22.5 Q50 25.5 66.7 22.5 L67 27.5 Q50 30.5 33 27.5 Z" fill="#b8892f"/>`
    } else if (guest.archetype === 'critic') {
        const beret = ['#7a1f2b', '#1d1a1a', '#2f4a3a'][(seed >> 4) % 3]
        headwear = `
            <path d="M27 31 Q27 13 50 12 Q76 12 74 27 Q63 22 27 31 Z" fill="${beret}"/>
            <path d="M33 22 Q48 15 66 18" stroke="${shade(beret, 0.25)}" stroke-width="1.2" fill="none" opacity=".6"/>
            <path d="M51 12 q1 -4 3 -4" stroke="${beret}" stroke-width="2.2" stroke-linecap="round" fill="none"/>`
    }
    const glasses =
        guest.archetype === 'critic'
            ? `<g fill="rgba(255,255,255,.08)" stroke="#6b3f1f" stroke-width="1.7">
                <circle cx="41.5" cy="45.5" r="6"/><circle cx="58.5" cy="45.5" r="6"/>
            </g>
            <path d="M47.5 45 Q50 43.6 52.5 45 M35.5 44.5 L31.5 43.5 M64.5 44.5 L68.5 43.5" stroke="#6b3f1f" stroke-width="1.5" fill="none"/>
            <path d="M37.5 42.5 L39.5 41.2 M54.5 42.5 L56.5 41.2" stroke="#fff" stroke-width="1" opacity=".55"/>`
            : ''
    const sweat =
        guest.archetype === 'stressed' && (mood === 'tense' || mood === 'angry')
            ? `<path class="sweat" d="M70 33 Q73 38 70.5 40.5 Q67.5 38 70 33 Z" fill="#bfe3f2" stroke="#7fb3c9" stroke-width=".6"/>`
            : ''
    const bags =
        guest.archetype === 'stressed'
            ? `<path d="M38.5 49.8 Q41.5 51.2 44.5 49.8 M55.5 49.8 Q58.5 51.2 61.5 49.8" stroke="${skinLo}" stroke-width=".9" fill="none" opacity=".7"/>`
            : ''
    const stache = mustache
        ? `<path d="M43 55.6 Q46.5 53 50 55 Q53.5 53 57 55.6 Q53.5 57.2 50 56.2 Q46.5 57.2 43 55.6 Z" fill="${hair}"/>`
        : ''
    const anger =
        mood === 'angry'
            ? `<g stroke="#d6453d" stroke-width="1.8" stroke-linecap="round"><path d="M70 22 l4 -4 M74 25 l5 -1 M70 18 l1 -5"/></g>`
            : ''

    return `<svg viewBox="0 0 100 116" class="guest-svg" aria-hidden="true">
        <defs>
            <radialGradient id="${uid}s" cx="42%" cy="34%" r="72%">
                <stop offset="0" stop-color="${skinHi}"/>
                <stop offset=".62" stop-color="${skin}"/>
                <stop offset="1" stop-color="${skinLo}"/>
            </radialGradient>
            <linearGradient id="${uid}o" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="${shade(outfit, 0.18)}"/>
                <stop offset="1" stop-color="${shade(outfit, -0.35)}"/>
            </linearGradient>
            <linearGradient id="${uid}h" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#2a2420"/>
                <stop offset=".45" stop-color="#4a3f37"/>
                <stop offset="1" stop-color="#1b1714"/>
            </linearGradient>
        </defs>
        ${hasHat ? '' : hairBack(style, hair)}
        ${torso}
        <path d="M41.5 60 L41.5 78 Q50 84 58.5 78 L58.5 60 Z" fill="${shade(skin, -0.12)}"/>
        <path d="M41.5 66 Q50 72 58.5 66 L58.5 61 L41.5 61 Z" fill="${skinLo}" opacity=".45"/>
        ${neckWear}
        <ellipse cx="30.8" cy="47.5" rx="3.4" ry="5.4" fill="${shade(skin, -0.08)}"/>
        <ellipse cx="69.2" cy="47.5" rx="3.4" ry="5.4" fill="${shade(skin, -0.08)}"/>
        <ellipse cx="50" cy="45" rx="19.5" ry="22.5" fill="url(#${uid}s)"/>
        ${hasHat ? `<path d="M30.5 42 Q30 32 34 29 L36 40 Z M69.5 42 Q70 32 66 29 L64 40 Z" fill="${hair}"/>` : hairFront(style, hair, hairHi)}
        ${blush}
        ${bags}
        ${eyes}
        ${brows}
        <path d="M50.5 47 Q48 53 48.6 55 Q50.5 56.2 52.6 55.2" stroke="${skinLo}" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".75"/>
        ${stache}
        ${mouth}
        ${glasses}
        ${headwear}
        ${sweat}
        ${anger}
    </svg>`
}

/* ------------------------------------------------------------------ */
/*  Back-bar bottle                                                   */
/* ------------------------------------------------------------------ */

const BODY_PATHS: Record<BottleDef['silhouette'], string> = {
    decanter:
        'M24 14 H36 V30 Q36 35 43 38 Q50 41 50 50 V112 Q50 118 44 118 H16 Q10 118 10 112 V50 Q10 41 17 38 Q24 35 24 30 Z',
    apothecary:
        'M25 12 H35 V30 Q51 34 51 49 V112 Q51 118 45 118 H15 Q9 118 9 112 V49 Q9 34 25 30 Z',
    citrus: 'M24 14 H36 V30 Q49 38 49 60 V110 Q49 118 41 118 H19 Q11 118 11 110 V60 Q11 38 24 30 Z',
    siphon: 'M23 26 H37 V36 Q47 38 47 46 V112 Q47 118 41 118 H19 Q13 118 13 112 V46 Q13 38 23 36 Z',
    taper: 'M26 10 H34 L35 32 Q49 42 49 58 V112 Q49 118 43 118 H17 Q11 118 11 112 V58 Q11 42 25 32 Z',
    fluted: 'M26 10 H34 V40 Q50 46 50 64 V112 Q50 118 44 118 H16 Q10 118 10 112 V64 Q10 46 26 40 Z',
}

interface LabelStyle {
    paper: string
    ink: string
    mark: string
    trim: string
}

const LABELS: Record<IngredientId, LabelStyle> = {
    whiskey: { paper: '#efe2c4', ink: '#2a1a10', mark: 'B', trim: '#8a6a3a' },
    gin: { paper: '#eef1ea', ink: '#24493f', mark: 'G', trim: '#5d8a7e' },
    citrus: { paper: '#f7efd8', ink: '#6b5210', mark: '', trim: '#c9a23a' },
    soda: { paper: '#e9f2f5', ink: '#244c5d', mark: 'S', trim: '#6f9db0' },
    vermouth: { paper: '#4a1019', ink: '#e8c46a', mark: 'R', trim: '#c9a24a' },
    cassis: { paper: '#1c1218', ink: '#d9b45c', mark: 'C', trim: '#a8873f' },
}

export const BOTTLE_PLATE_NAMES: Record<IngredientId, string> = {
    whiskey: 'Bourbon',
    gin: 'Gin',
    citrus: 'Citrus',
    soda: 'Soda',
    vermouth: 'Ruby',
    cassis: 'Cassis',
}

export function renderBottleSvg(bottle: BottleDef, idPrefix = 'lcb'): string {
    const id = `${idPrefix}-${bottle.id}`
    const body = BODY_PATHS[bottle.silhouette]
    const label = LABELS[bottle.id]
    const liquidTop =
        bottle.silhouette === 'siphon'
            ? 44
            : bottle.silhouette === 'fluted'
              ? 50
              : 42

    const mark =
        bottle.id === 'citrus'
            ? `<circle cx="30" cy="84" r="8.5" fill="#f2c94c" stroke="#c9a23a" stroke-width="1"/>
               <circle cx="30" cy="84" r="6.6" fill="#fbe7a1"/>
               <path d="M30 77.6 V90.4 M23.6 84 H36.4 M25.5 79.5 L34.5 88.5 M34.5 79.5 L25.5 88.5" stroke="#e8c45a" stroke-width=".9"/>`
            : `<text x="30" y="90" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="700" font-size="17" fill="${label.ink}">${label.mark}</text>`

    const top =
        bottle.silhouette === 'siphon'
            ? `<path d="M21 26 H39 L38 14 Q38 10 34 10 H24 Q21 10 21 14 Z" fill="url(#${id}m)"/>
               <path d="M34 12 H46 Q49 12 49 15 V17 H34 Z" fill="url(#${id}m)"/>
               <rect x="26" y="5" width="8" height="5" rx="1.5" fill="url(#${id}m)"/>`
            : `<rect x="${bottle.silhouette === 'taper' || bottle.silhouette === 'fluted' ? 25 : 23}" y="8" width="${bottle.silhouette === 'taper' || bottle.silhouette === 'fluted' ? 10 : 14}" height="8" rx="1.5" fill="#2a211c"/>
               <path d="M28 8 L29.5 0.5 H32.5 L32 8 Z" fill="url(#${id}m)"/>`

    return `<svg viewBox="0 0 60 124" class="bottle-svg" aria-hidden="true">
        <defs>
            <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="${bottle.darkColor}"/>
                <stop offset=".2" stop-color="${bottle.color}"/>
                <stop offset=".4" stop-color="${bottle.lightColor}"/>
                <stop offset=".62" stop-color="${bottle.color}"/>
                <stop offset="1" stop-color="${shade(bottle.darkColor, -0.35)}"/>
            </linearGradient>
            <linearGradient id="${id}p" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="${shade(label.paper, -0.25)}"/>
                <stop offset=".3" stop-color="${label.paper}"/>
                <stop offset=".75" stop-color="${label.paper}"/>
                <stop offset="1" stop-color="${shade(label.paper, -0.3)}"/>
            </linearGradient>
            <linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#8d939a"/>
                <stop offset=".45" stop-color="#f1f3f5"/>
                <stop offset="1" stop-color="#6c7178"/>
            </linearGradient>
            <clipPath id="${id}c"><path d="${body}"/></clipPath>
        </defs>
        <ellipse cx="30" cy="119" rx="21" ry="3.2" fill="rgba(0,0,0,.45)"/>
        <path d="${body}" fill="rgba(235,225,205,.10)"/>
        <g clip-path="url(#${id}c)">
            <rect x="0" y="${liquidTop}" width="60" height="90" fill="url(#${id}l)" opacity="${bottle.id === 'soda' || bottle.id === 'gin' ? 0.72 : 0.95}"/>
            <rect x="0" y="${liquidTop}" width="60" height="2.2" fill="${bottle.lightColor}" opacity=".7"/>
            <rect x="13.5" y="22" width="3.4" height="92" rx="1.7" fill="#fff" opacity=".42"/>
            <rect x="41" y="44" width="1.8" height="66" rx=".9" fill="#fff" opacity=".18"/>
        </g>
        <path d="${body}" fill="none" stroke="rgba(255,248,235,.28)" stroke-width="1"/>
        <rect x="15" y="70" width="30" height="30" rx="2" fill="url(#${id}p)"/>
        <rect x="17" y="72" width="26" height="26" rx="1.2" fill="none" stroke="${label.trim}" stroke-width=".7"/>
        ${mark}
        ${top}
    </svg>`
}

/* ------------------------------------------------------------------ */
/*  Counter tools (ice bucket, shaker tin, garnish dish, drain)       */
/* ------------------------------------------------------------------ */

const CHROME_DEF = (id: string) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#5d6268"/>
        <stop offset=".3" stop-color="#e9ecef"/>
        <stop offset=".55" stop-color="#9aa1a8"/>
        <stop offset=".8" stop-color="#d4d8dc"/>
        <stop offset="1" stop-color="#555a60"/>
    </linearGradient>`

export type ToolKind = 'ice' | 'mix' | 'garnish' | 'drain'

export function renderToolSvg(kind: ToolKind): string {
    const id = `lct-${kind}`
    switch (kind) {
        case 'ice':
            return `<svg viewBox="0 0 64 60" class="tool-svg" aria-hidden="true">
                <defs>${CHROME_DEF(id)}</defs>
                <ellipse cx="32" cy="55" rx="21" ry="3.6" fill="rgba(0,0,0,.5)"/>
                <path d="M11 22 L15.5 51 Q32 57 48.5 51 L53 22 Z" fill="url(#${id})"/>
                <path d="M13.2 33 Q32 38 50.8 33 M14.4 42 Q32 47 49.6 42" stroke="rgba(0,0,0,.18)" stroke-width="1" fill="none"/>
                <ellipse cx="32" cy="22" rx="21" ry="6.5" fill="#232a30"/>
                <g stroke="#ffffff" stroke-width=".9">
                    <rect x="17" y="12" width="12" height="12" rx="2.6" fill="rgba(226,244,255,.88)" transform="rotate(-14 23 18)"/>
                    <rect x="30" y="9" width="12" height="12" rx="2.6" fill="rgba(214,238,252,.92)" transform="rotate(10 36 15)"/>
                    <rect x="38" y="15" width="10" height="10" rx="2.2" fill="rgba(226,244,255,.8)" transform="rotate(-6 43 20)"/>
                </g>
                <path d="M20 14.5 l0 5 M33 11.5 l0 5" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
                <path d="M11 22 Q32 31 53 22" stroke="#f4f6f8" stroke-width="1.8" fill="none"/>
                <path d="M9 26 q-4 2 -1 7 M55 26 q4 2 1 7" stroke="#b9bfc5" stroke-width="2" fill="none"/>
            </svg>`
        case 'mix':
            return `<svg viewBox="0 0 64 60" class="tool-svg" aria-hidden="true">
                <defs>${CHROME_DEF(id)}</defs>
                <ellipse cx="32" cy="56" rx="13" ry="2.8" fill="rgba(0,0,0,.5)"/>
                <path d="M21 25 L43 25 L39.5 54 Q32 57 24.5 54 Z" fill="url(#${id})"/>
                <path d="M22 17 L42 17 L43 25 L21 25 Z" fill="url(#${id})" opacity=".92"/>
                <path d="M25 6.5 h14 l2.5 10.5 h-19 Z" fill="url(#${id})"/>
                <rect x="27.5" y="2.5" width="9" height="4.5" rx="1.6" fill="url(#${id})"/>
                <path d="M21 25 H43 M22 17 H42" stroke="rgba(0,0,0,.35)" stroke-width="1"/>
                <path d="M26.5 28 L27.8 51" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".75"/>
            </svg>`
        case 'garnish':
            return `<svg viewBox="0 0 64 60" class="tool-svg" aria-hidden="true">
                <defs>
                    <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stop-color="#f6efe2"/>
                        <stop offset="1" stop-color="#b9ab92"/>
                    </linearGradient>
                    <radialGradient id="${id}c" cx="35%" cy="35%" r="70%">
                        <stop offset="0" stop-color="#ff5b6e"/>
                        <stop offset=".55" stop-color="#a3122b"/>
                        <stop offset="1" stop-color="#4d0612"/>
                    </radialGradient>
                </defs>
                <ellipse cx="32" cy="54" rx="22" ry="3.6" fill="rgba(0,0,0,.5)"/>
                <path d="M8 36 Q10 54 32 54 Q54 54 56 36 Z" fill="url(#${id})"/>
                <ellipse cx="32" cy="36" rx="24" ry="7.5" fill="#efe6d4"/>
                <ellipse cx="32" cy="37" rx="20" ry="5.5" fill="#d9ccb2"/>
                <g transform="rotate(-18 22 31)">
                    <ellipse cx="22" cy="31" rx="10" ry="7" fill="#e2b32a"/>
                    <ellipse cx="22" cy="31" rx="8.4" ry="5.7" fill="#fbf2cf"/>
                    <ellipse cx="22" cy="31" rx="7" ry="4.6" fill="#f6d65a"/>
                    <path d="M15 31 H29 M22 26.4 V35.6 M17 27.8 L27 34.2 M27 27.8 L17 34.2" stroke="#fbf2cf" stroke-width=".9"/>
                </g>
                <path d="M34 34 Q38 22 46 18 M43 35 Q44 25 49 20" stroke="#5b3a1a" stroke-width="1.2" fill="none"/>
                <circle cx="35" cy="35" r="5" fill="url(#${id}c)"/>
                <circle cx="43.5" cy="36" r="5" fill="url(#${id}c)"/>
                <ellipse cx="33.5" cy="33.2" rx="1.5" ry="1" fill="#fff" opacity=".7"/>
                <ellipse cx="42" cy="34.2" rx="1.5" ry="1" fill="#fff" opacity=".7"/>
            </svg>`
        case 'drain':
        default:
            return `<svg viewBox="0 0 64 60" class="tool-svg" aria-hidden="true">
                <defs>${CHROME_DEF(id)}</defs>
                <ellipse cx="32" cy="40" rx="25" ry="12" fill="url(#${id})"/>
                <ellipse cx="32" cy="39" rx="19" ry="8.6" fill="#15191c"/>
                <g stroke="url(#${id})" stroke-width="2.2" stroke-linecap="round">
                    <path d="M20 35.5 H44 M16 39 H48 M20 42.5 H44"/>
                </g>
                <path d="M9 37 Q32 24 55 37" stroke="#f4f6f8" stroke-width="1.2" fill="none" opacity=".8"/>
            </svg>`
    }
}

/* ------------------------------------------------------------------ */
/*  Title hero glass                                                  */
/* ------------------------------------------------------------------ */

export function renderHeroGlassSvg(): string {
    return `<svg viewBox="0 0 160 170" class="hero-glass" aria-hidden="true">
        <defs>
            <linearGradient id="hg-liq" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#6b3409"/>
                <stop offset=".3" stop-color="#c26a17"/>
                <stop offset=".45" stop-color="#f0a640"/>
                <stop offset=".72" stop-color="#c26a17"/>
                <stop offset="1" stop-color="#4d2506"/>
            </linearGradient>
            <linearGradient id="hg-wall" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="rgba(255,250,240,.45)"/>
                <stop offset=".12" stop-color="rgba(255,250,240,.06)"/>
                <stop offset=".88" stop-color="rgba(255,250,240,.04)"/>
                <stop offset="1" stop-color="rgba(255,250,240,.35)"/>
            </linearGradient>
            <radialGradient id="hg-ch" cx="35%" cy="35%" r="70%">
                <stop offset="0" stop-color="#ff5b6e"/>
                <stop offset=".55" stop-color="#a3122b"/>
                <stop offset="1" stop-color="#4d0612"/>
            </radialGradient>
            <radialGradient id="hg-caustic" cx="50%" cy="50%" r="50%">
                <stop offset="0" stop-color="rgba(240,166,64,.55)"/>
                <stop offset="1" stop-color="rgba(240,166,64,0)"/>
            </radialGradient>
            <clipPath id="hg-in"><path d="M37 46 L43 138 Q80 146 117 138 L123 46 Z"/></clipPath>
        </defs>
        <ellipse cx="86" cy="156" rx="64" ry="9" fill="rgba(0,0,0,.55)"/>
        <ellipse cx="74" cy="154" rx="46" ry="7" fill="url(#hg-caustic)"/>
        <g clip-path="url(#hg-in)">
            <rect x="30" y="78" width="100" height="70" fill="url(#hg-liq)" opacity=".93"/>
            <rect x="30" y="120" width="100" height="30" fill="rgba(0,0,0,.2)"/>
            <g stroke="#fff" stroke-width="1.2">
                <rect x="48" y="60" width="30" height="30" rx="6" fill="rgba(230,245,255,.42)" transform="rotate(-14 63 75)"/>
                <rect x="80" y="64" width="28" height="28" rx="6" fill="rgba(230,245,255,.35)" transform="rotate(12 94 78)"/>
                <rect x="60" y="94" width="26" height="26" rx="6" fill="rgba(230,245,255,.22)" transform="rotate(4 73 107)"/>
            </g>
            <path d="M52 66 v14 M86 70 v12" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>
        </g>
        <ellipse cx="80" cy="78" rx="42" ry="7" fill="#f0a640" opacity=".55"/>
        <path d="M34 40 L41 148 Q80 160 119 148 L126 40 Z" fill="url(#hg-wall)"/>
        <path d="M43 138 Q80 146 117 138 L119 148 Q80 160 41 148 Z" fill="rgba(255,240,220,.22)"/>
        <ellipse cx="80" cy="40" rx="46" ry="9" fill="none" stroke="rgba(255,252,245,.7)" stroke-width="2"/>
        <path d="M47 52 L52 136" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".35"/>
        <path d="M34 40 L41 148 Q80 160 119 148 L126 40" fill="none" stroke="rgba(255,250,240,.3)" stroke-width="1.2"/>
        <path d="M98 14 L132 62" stroke="#d8dce0" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M112 30 Q118 14 132 8" stroke="#5b3a1a" stroke-width="2" fill="none"/>
        <circle cx="112" cy="36" r="13" fill="url(#hg-ch)"/>
        <ellipse cx="107" cy="31" rx="4" ry="2.4" fill="#fff" opacity=".7" transform="rotate(-30 107 31)"/>
    </svg>`
}
