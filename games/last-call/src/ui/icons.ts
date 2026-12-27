import type { PerkId, ShopOffer } from '../sim/types'

/**
 * Hand-drawn line icon set (24×24, stroke = currentColor).
 * Replaces emoji so the game renders identically on every device.
 */
const PATHS = {
    book: '<path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z"/><path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5.7 1.5 1.5z"/><path d="M11 19c0 .6.4 1 1 1s1-.4 1-1"/>',
    menu: '<path d="M5 7h14M5 12h14M5 17h9"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    soundOn:
        '<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    soundOff:
        '<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="M16 10l4 4M20 10l-4 4"/>',
    musicOn:
        '<path d="M9 17V6l10-2v11"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
    musicOff:
        '<path d="M9 17V6l10-2v11"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/><path d="M3 3l18 18"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
    calendar:
        '<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 1.9 0 2.6 5 1.4 5 4.1 0 1.1-1.1 2-2.6 2-1.1 0-2.1-.5-2.6-1.3M12 6.5V8M12 16v1.5"/>',
    flame: '<path d="M12 21c3.6 0 6-2.4 6-5.6 0-3.9-3.4-5.6-3.9-9.4-2.4 1.6-3.6 3.6-3.4 6-1.2-.6-1.9-1.7-2-2.9C7.2 10.6 6 12.7 6 15.4 6 18.6 8.4 21 12 21z"/>',
    chevronUp: '<path d="M6 15l6-6 6 6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    refresh:
        '<path d="M19 8a7.5 7.5 0 0 0-13.2-1.6M5 4v3h3M5 16a7.5 7.5 0 0 0 13.2 1.6M19 20v-3h-3"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    question:
        '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.5a2.4 2.4 0 0 1 4.6.8c0 1.6-2.3 2-2.3 3.4M12 16.6v.2"/>',
    bolt: '<path d="M13 3L5.5 13.5H12L11 21l7.5-10.5H12z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    ice: '<path d="M5 9l7-4 7 4v7l-7 4-7-4z"/><path d="M5 9l7 4 7-4M12 13v7"/><path d="M8.2 9.2l1.6.9" opacity=".6"/>',
    shield: '<path d="M12 3.5l7 2.6v5.4c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6.1z"/><path d="M8.8 12l2.2 2.2 4.4-4.4"/>',
    sparkle:
        '<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    speech: '<path d="M5 6.5C5 5.7 5.7 5 6.5 5h11c.8 0 1.5.7 1.5 1.5v8c0 .8-.7 1.5-1.5 1.5H11l-4 3.5V16h-.5c-.8 0-1.5-.7-1.5-1.5z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/>',
    vinyl: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 6a6 6 0 0 0-6 6M18 12a6 6 0 0 1-6 6" opacity=".55"/>',
    crown: '<path d="M4 8l4 4 4-6 4 6 4-4-1.5 10h-13z"/><path d="M6 20h12"/>',
    shaker: '<path d="M8 9h8l-1.2 11.5H9.2z"/><path d="M8.5 9V7.5c0-.6.4-1 1-1h5c.6 0 1 .4 1 1V9"/><path d="M10.5 6.5V4.8c0-.5.4-.8.8-.8h1.4c.5 0 .8.4.8.8v1.7"/>',
    cherry: '<circle cx="8" cy="16.5" r="3.5"/><circle cx="16" cy="17" r="3.5"/><path d="M8 13c.5-4 3-7 7-9M16 13.5c-.2-3.5-.6-6.7-1-9.5M15 4c1.5-.3 3 0 4 1"/>',
    bottle: '<path d="M10 3h4v3.5c0 1 2.5 2 2.5 4.5V20a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-9c0-2.5 2.5-3.5 2.5-4.5z"/><path d="M7.5 12.5h9v4.5h-9z"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14z"/><path d="M5 19c3-4 6-7 10-9"/>',
    wine: '<path d="M8 3.5h8c.3 4.5-.8 8-4 8s-4.3-3.5-4-8z"/><path d="M12 11.5V20M8.5 20.5h7"/>',
    berry: '<circle cx="9" cy="14" r="3"/><circle cx="15" cy="14" r="3"/><circle cx="12" cy="18.5" r="3"/><path d="M12 11V6M12 7.5c-1.5-2-3.5-2.5-5-2M12 7.5c1.5-2 3.5-2.5 5-2"/>',
    coaster:
        '<ellipse cx="12" cy="16.5" rx="8.5" ry="3"/><path d="M8.5 5h7l-.8 9.5H9.3z"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
    drain: '<circle cx="12" cy="12" r="8"/><path d="M8 9h8M7.5 12h9M8 15h8"/>',
    glass: '<path d="M6.5 5h11l-1.4 14a1.5 1.5 0 0 1-1.5 1.3H9.4a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M7.3 11h9.4"/>',
    spoon: '<path d="M4.5 19.5L15 9"/><ellipse cx="17.2" cy="6.8" rx="3" ry="1.9" transform="rotate(-45 17.2 6.8)"/><path d="M7 15.5l1.5 1.5M9.5 13l1.5 1.5" opacity=".6"/>',
    citrus: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5.5"/><path d="M12 6.5v11M6.5 12h11M8.1 8.1l7.8 7.8M15.9 8.1l-7.8 7.8"/>',
} as const

export type IconName = keyof typeof PATHS

export function icon(name: IconName, cls = ''): string {
    return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`
}

const PERK_ICONS: Record<PerkId, IconName> = {
    speed_pourer: 'bolt',
    steady_hand: 'target',
    auto_ice: 'ice',
    forgiving_rim: 'shield',
    silver_tongue: 'sparkle',
    smooth_listener: 'speech',
    house_dj: 'vinyl',
    vip_rolodex: 'crown',
    flair_shaker: 'shaker',
    golden_garnish: 'cherry',
    top_whiskey: 'bottle',
    top_gin: 'leaf',
    top_vermouth: 'wine',
    top_cassis: 'berry',
    extended_shift: 'clock',
}

export function perkIcon(id: PerkId): IconName {
    return PERK_ICONS[id]
}

export function offerIcon(offer: ShopOffer): IconName {
    if (offer.kind === 'coaster') {
        return 'coaster'
    }
    if (offer.kind === 'bottle') {
        return offer.bottleId === 'cassis' ? 'berry' : 'wine'
    }
    return offer.perkId ? PERK_ICONS[offer.perkId] : 'sparkle'
}
