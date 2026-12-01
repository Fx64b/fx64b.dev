// Tiny DOM helpers for the UI (no framework).

type Attrs = Record<string, string | number | boolean | null | undefined>
type Child = Node | string | null | undefined | false

/** Create an element. `class` and other attributes go in `attrs`; boolean
 *  true sets an empty attribute, false/null/undefined skips it. */
export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs: Attrs = {},
    ...children: Child[]
): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) {
        if (v === false || v === null || v === undefined) {
            continue
        }
        el.setAttribute(k, v === true ? '' : String(v))
    }
    append(el, children)
    return el
}

function append(el: Element, children: Child[]): void {
    for (const c of children) {
        if (c === null || c === undefined || c === false) {
            continue
        }
        el.append(typeof c === 'string' ? document.createTextNode(c) : c)
    }
}

/** True on touch-first devices (phones, tablets): a coarse pointer. */
export function prefersTouch(): boolean {
    try {
        return window.matchMedia?.('(pointer: coarse)').matches === true
    } catch {
        return false
    }
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Create an SVG element from markup (static icons only). */
export function svg(markup: string, cls = ''): SVGSVGElement {
    const el = document.createElementNS(SVG_NS, 'svg')
    el.setAttribute('viewBox', '0 0 24 24')
    el.setAttribute('aria-hidden', 'true')
    el.setAttribute('focusable', 'false')
    if (cls) {
        el.setAttribute('class', cls)
    }
    el.innerHTML = markup
    return el
}

export const ICONS = {
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    back: '<path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    chevron:
        '<path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 5.5v-.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    check: '<path d="M5.5 12.5l4 4 9-9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    flag: '<path d="M7 21V3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M7.8 4h9.7l-2.6 3.6 2.6 3.6H7.8z" fill="currentColor"/>',
    calendar:
        '<rect x="4" y="5.5" width="16" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    menu: '<path d="M5 7.5h14M5 12h14M5 16.5h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    map: '<path d="M9 5.2L4.5 6.8v12l4.5-1.6 6 2.1 4.5-1.6v-12L15 7.3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 5.2v12M15 7.3v12" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    walk: '<circle cx="13.5" cy="4.8" r="1.8" fill="currentColor"/><path d="M10.5 20.5l2-5.5 2.6 2.4.9 3.6M12.5 15l.8-5.2-3.4 1.7-1.4 3M13.3 9.8l2.4 2.6 2.8.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    run: '<circle cx="15" cy="4.6" r="1.8" fill="currentColor"/><path d="M8.5 20.5l3.2-4.6 3 1.5-.6 3.6M11.7 15.9l2.1-6.4-4.2.8-2.3 2.7M13.8 9.5l2.3 3.2 3.6.4M10.4 15.4l-3.9.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    cart: '<path d="M4 16.5h13.5a2 2 0 0 0 2-2v-2.2l-3.3-1.3H12v5.5M4 16.5V12h4.5M5.5 5.5h12M6.5 5.5V12M16.5 5.5l-.6 5.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7.5" cy="17.5" r="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="17.5" r="2" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    brake: '<circle cx="12" cy="12" r="5.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.2 6.2a9 9 0 0 0 0 11.6M18.8 6.2a9 9 0 0 1 0 11.6M12 9.4v3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="14.9" r="0.95" fill="currentColor"/>',
    exit: '<path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M18.5 12h-9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    view: '<path d="M4 8.5a2 2 0 0 1 2-2h7.5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM15.5 10.5l4.5-2.5v8l-4.5-2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    island: '<path d="M3.5 17.5c2 0 2-1.2 4-1.2s2 1.2 4 1.2 2-1.2 4-1.2 2 1.2 4 1.2M5.5 20.5c2 0 2-1.2 4-1.2s2 1.2 4 1.2 2-1.2 4-1.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M12 15.5c.3-3.4 0-6.4-1.2-8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M10.8 7c-1.6-1.6-4.1-1.8-5.8-.8 2.2.1 3.5.9 4.4 2M10.8 7c.6-2.2 2.8-3.4 4.9-3.2-1.8.9-2.8 2-3.3 3.4M10.8 7c2.2-.7 4.6.2 5.7 2-2-.4-3.5-.2-4.6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    card: '<rect x="4.5" y="4.5" width="15" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 9.5h15M4.5 14.5h15M9.5 4.5v15" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    forward:
        '<path d="M6 6.5l6 5.5-6 5.5M13 6.5l6 5.5-6 5.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    soundOn:
        '<path d="M4.5 9.75h2.9l4.1-3.5v11.5l-4.1-3.5H4.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15 9.4a3.7 3.7 0 0 1 0 5.2M17.4 7a7.1 7.1 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    soundOff:
        '<path d="M4.5 9.75h2.9l4.1-3.5v11.5l-4.1-3.5H4.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15.5 9.75l4.5 4.5M20 9.75l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    musicOn:
        '<path d="M9.5 17.2V6.6l8-1.8v10.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="7.4" cy="17.3" rx="2.2" ry="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="15.4" cy="15.3" rx="2.2" ry="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    musicOff:
        '<path d="M9.5 17.2V6.6l8-1.8v10.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="7.4" cy="17.3" rx="2.2" ry="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><ellipse cx="15.4" cy="15.3" rx="2.2" ry="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 4.5l15 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
} as const

export interface ToggleButton {
    el: HTMLButtonElement
    /** Show the setting as on or off. */
    set(on: boolean): void
}

function toggleButton(
    name: string,
    key: string | null,
    iconOn: string,
    iconOff: string,
    cls: string
): ToggleButton {
    const el = h('button', {
        type: 'button',
        class: `fw-icon-btn fw-sound${cls ? ` ${cls}` : ''}`,
        'aria-label': name,
    })
    function set(on: boolean): void {
        el.setAttribute('aria-pressed', String(on))
        el.title = `${name} ${on ? 'on' : 'off'}${key ? ` (${key})` : ''}`
        el.replaceChildren(svg(on ? iconOn : iconOff))
    }
    set(true)
    return { el, set }
}

/**
 * The sound toggle: a small speaker button. aria-pressed is true while the
 * sound is on. The caller listens for the click.
 */
export function soundButton(cls = ''): ToggleButton {
    return toggleButton('Sound', null, ICONS.soundOn, ICONS.soundOff, cls)
}

/** The music toggle: a small note button, like the sound toggle. */
export function musicButton(cls = ''): ToggleButton {
    return toggleButton('Music', 'N', ICONS.musicOn, ICONS.musicOff, cls)
}
