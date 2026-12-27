import type { BottleDef, GuestArchetype, GuestState } from '../sim/types'

const SKIN_TONES = ['#f3c6a5', '#dfa278', '#b8764c', '#8b5434', '#f6d5be']
const HAIR_TONES = ['#2a1b14', '#5c331c', '#181414', '#a1622a', '#c9b79c']
const OUTFIT_TONES: Record<GuestArchetype, string[]> = {
    chatty: ['#b45309', '#c2410c', '#0f766e'],
    stressed: ['#334155', '#475569', '#1e3a5f'],
    vip: ['#854d0e', '#7f1d1d', '#1c1917'],
    critic: ['#3f2e3e', '#4c1d24', '#292524'],
}

export function renderGuestPortraitSvg(guest: GuestState): string {
    const seed = guest.avatarSeed
    const skin = SKIN_TONES[seed % SKIN_TONES.length]
    const hair = HAIR_TONES[(seed >> 2) % HAIR_TONES.length]
    const outfits = OUTFIT_TONES[guest.archetype]
    const outfit = outfits[(seed >> 4) % outfits.length]

    const patienceRatio = guest.patience / Math.max(1, guest.maxPatience)
    const happy = guest.charmed || patienceRatio > 0.65
    const tense = !guest.charmed && patienceRatio < 0.32

    const mouthPath = happy
        ? 'M 22 33 Q 28 38 34 33'
        : tense
          ? 'M 23 36 Q 28 32 33 36'
          : 'M 23 34 L 33 34'

    const browOffset = tense ? 1.5 : 0

    let accessory: string
    if (guest.archetype === 'vip') {
        // Stylish fedora with gold hatband
        accessory = `
            <path d="M 11 19 Q 28 14 45 19 L 42 21 Q 28 18 14 21 Z" fill="#1c1917"/>
            <path d="M 16 18 L 19 8 Q 28 5 37 8 L 40 18 Z" fill="#292524"/>
            <path d="M 16.5 16.5 Q 28 14.5 39.5 16.5 L 39.8 18.2 Q 28 16.2 16.2 18.2 Z" fill="#f6c96b"/>
        `
    } else if (guest.archetype === 'critic') {
        // Round gold-rimmed spectacles + beret
        accessory = `
            <path d="M 15 16 Q 28 6 43 15 Q 37 19 15 16 Z" fill="#7f1d1d"/>
            <circle cx="22.5" cy="26.5" r="4.2" fill="none" stroke="#f6c96b" stroke-width="1.5"/>
            <circle cx="33.5" cy="26.5" r="4.2" fill="none" stroke="#f6c96b" stroke-width="1.5"/>
            <line x1="26.7" y1="26.5" x2="29.3" y2="26.5" stroke="#f6c96b" stroke-width="1.4"/>
        `
    } else if (guest.archetype === 'stressed') {
        // Loosened collar & crooked tie
        accessory = `
            <path d="M 25 42 L 31 42 L 29.5 54 L 26.5 54 Z" fill="#e11d48" opacity="0.88"/>
            <path d="M 16 18 Q 28 9 40 18 Q 36 12 28 12 Q 20 12 16 18 Z" fill="${hair}"/>
        `
    } else {
        // Warm cozy hair & scarf
        accessory = `
            <path d="M 15 21 Q 16 10 28 10 Q 40 10 41 21 Q 36 15 28 15 Q 20 15 15 21 Z" fill="${hair}"/>
            <path d="M 17 42 Q 28 47 39 42 L 38 47 Q 28 51 18 47 Z" fill="#f59e0b" opacity="0.85"/>
        `
    }

    const charmSparkle = guest.charmed
        ? `<circle cx="46" cy="12" r="4.5" fill="#f6c96b"/><text x="46" y="15" text-anchor="middle" font-size="8" fill="#17100c" font-weight="800">★</text>`
        : ''

    return `<svg viewBox="0 0 56 56" class="guest-svg" aria-hidden="true">
        <rect x="2" y="2" width="52" height="52" rx="12" fill="#23150e" stroke="${guest.charmed ? '#f6c96b' : 'rgba(246,201,107,0.22)'}" stroke-width="${guest.charmed ? '2' : '1.2'}"/>
        <path d="M 10 54 Q 12 41 28 41 Q 44 41 46 54 Z" fill="${outfit}"/>
        <rect x="24" y="36" width="8" height="7" rx="3" fill="${skin}"/>
        <circle cx="28" cy="26" r="12.5" fill="${skin}"/>
        <circle cx="22.5" cy="26.5" r="1.7" fill="#1c130e"/>
        <circle cx="33.5" cy="26.5" r="1.7" fill="#1c130e"/>
        <path d="M 19.5 ${22.5 + browOffset} L 25 ${23.2 - browOffset * 0.4}" stroke="#1c130e" stroke-width="1.3" stroke-linecap="round"/>
        <path d="M 36.5 ${22.5 + browOffset} L 31 ${23.2 - browOffset * 0.4}" stroke="#1c130e" stroke-width="1.3" stroke-linecap="round"/>
        <path d="${mouthPath}" fill="none" stroke="#3a1e13" stroke-width="1.7" stroke-linecap="round"/>
        ${accessory}
        ${charmSparkle}
    </svg>`
}

export function renderBottleSvg(bottle: BottleDef): string {
    const c = bottle.color
    const l = bottle.lightColor
    const d = bottle.darkColor

    let bodyPath = ''
    switch (bottle.silhouette) {
        case 'decanter':
            bodyPath =
                'M 13 6 L 19 6 L 19 12 L 26 16 L 26 37 Q 26 40 23 40 L 9 40 Q 6 40 6 37 L 6 16 L 13 12 Z'
            break
        case 'apothecary':
            bodyPath =
                'M 13 5 L 19 5 L 19 11 Q 24 12 24 18 L 24 37 Q 24 40 21 40 L 11 40 Q 8 40 8 37 L 8 18 Q 8 12 13 11 Z'
            break
        case 'citrus':
            bodyPath =
                'M 13 6 L 19 6 L 19 13 Q 25 18 25 27 Q 25 40 16 40 Q 7 40 7 27 Q 7 18 13 13 Z'
            break
        case 'siphon':
            bodyPath =
                'M 12 5 L 20 5 L 20 11 L 23 14 L 23 38 Q 23 40 20 40 L 12 40 Q 9 40 9 38 L 9 14 L 12 11 Z'
            break
        case 'taper':
            bodyPath =
                'M 14 4 L 18 4 L 19 14 L 25 23 L 23 39 Q 22 40 16 40 Q 10 40 9 39 L 7 23 L 13 14 Z'
            break
        case 'fluted':
            bodyPath =
                'M 13 5 L 19 5 L 19 13 Q 25 16 24 26 L 25 38 Q 25 40 21 40 L 11 40 Q 7 40 7 38 L 8 26 Q 7 16 13 13 Z'
            break
    }

    return `<svg viewBox="0 0 32 44" class="bottle-svg" aria-hidden="true">
        <rect x="13" y="2" width="6" height="4" rx="1" fill="#f6c96b"/>
        <path d="${bodyPath}" fill="${d}" stroke="${l}" stroke-width="1.3"/>
        <path d="${bodyPath}" fill="${c}" opacity="0.65"/>
        <rect x="9.5" y="21" width="13" height="10" rx="2" fill="#f5ebd6" opacity="0.92"/>
        <text x="16" y="28.3" text-anchor="middle" font-size="6.4" font-weight="800" fill="#1d120b" font-family="ui-monospace, monospace">${bottle.shortCode}</text>
    </svg>`
}
