// The speech bubble of a talk with a person of the island: a small calm
// card above the head of the person, with one or two short lines. It has
// its own styles (the same tokens as the other HUD cards), so it needs no
// change to the style sheet of the game.
import { h } from './dom'

export interface TalkBubble {
    readonly element: HTMLElement
    /** Show a text. `title` is who speaks, e.g. 'Islander'. */
    show(title: string, lines: readonly string[]): void
    /**
     * Put the bubble at a point of the view, in CSS pixels from the top
     * left of the root: the tail points at it. `inView` false: the person
     * is behind the camera, so the bubble waits at the edge of the view.
     */
    place(x: number, y: number, inView: boolean): void
    hide(): void
    readonly shown: boolean
    dispose(): void
}

const STYLE_ID = 'rs-talk-style'

const CSS = `
.rs-talk {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 6;
    box-sizing: border-box;
    width: max-content;
    max-width: min(300px, calc(100% - 24px));
    padding: 10px 14px 12px;
    border: 1px solid var(--fw-border, rgba(255, 255, 255, 0.6));
    border-radius: 16px;
    background: var(--fw-card, rgba(250, 247, 241, 0.9));
    box-shadow: var(--fw-shadow, 0 6px 22px rgba(48, 38, 22, 0.13));
    -webkit-backdrop-filter: blur(14px) saturate(1.15);
    backdrop-filter: blur(14px) saturate(1.15);
    color: var(--fw-ink, #2b2822);
    font-family: var(--fw-font, system-ui, sans-serif);
    font-size: 15px;
    line-height: 1.35;
    text-align: left;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
    opacity: 0;
    transition: opacity 180ms ease;
    will-change: transform, opacity;
}
.rs-talk[data-shown] {
    opacity: 1;
}
.rs-talk-who {
    margin: 0 0 3px;
    color: var(--fw-accent, #a65d38);
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.07em;
    text-transform: uppercase;
}
.rs-talk-line {
    margin: 0;
}
.rs-talk-line + .rs-talk-line {
    margin-top: 5px;
    color: var(--fw-ink-soft, #625b4f);
}
.rs-talk-tail {
    position: absolute;
    left: 50%;
    bottom: -6px;
    width: 12px;
    height: 12px;
    margin-left: -6px;
    border-right: 1px solid var(--fw-border, rgba(255, 255, 255, 0.6));
    border-bottom: 1px solid var(--fw-border, rgba(255, 255, 255, 0.6));
    border-bottom-right-radius: 3px;
    background: var(--fw-card, rgba(250, 247, 241, 0.9));
    transform: rotate(45deg);
}
.rs-talk[data-edge] .rs-talk-tail {
    display: none;
}
@media (prefers-reduced-motion: reduce) {
    .rs-talk {
        transition: none;
    }
}
`

function addStyle(root: HTMLElement): void {
    const doc = root.ownerDocument
    if (doc.getElementById(STYLE_ID)) {
        return
    }
    const style = doc.createElement('style')
    style.id = STYLE_ID
    style.textContent = CSS
    doc.head.append(style)
}

/** Distance of the bubble from the edges of the view, in px. */
const MARGIN = 12
/** Gap between the tail and the head of the person, in px. */
const GAP = 14

export function createTalkBubble(root: HTMLElement): TalkBubble {
    addStyle(root)
    const who = h('p', { class: 'rs-talk-who' })
    const text = h('div', { class: 'rs-talk-text' })
    const tail = h('span', { class: 'rs-talk-tail', 'aria-hidden': 'true' })
    const element = h(
        'div',
        {
            class: 'rs-talk',
            role: 'status',
            'aria-live': 'polite',
            hidden: true,
        },
        who,
        text,
        tail
    )
    root.append(element)
    let shown = false
    let hideTimer: ReturnType<typeof setTimeout> | null = null
    let width = 0
    let height = 0

    return {
        element,
        get shown() {
            return shown
        },
        show(title, lines) {
            if (hideTimer !== null) {
                clearTimeout(hideTimer)
                hideTimer = null
            }
            who.textContent = title
            text.replaceChildren(
                ...lines.map((l) => h('p', { class: 'rs-talk-line' }, l))
            )
            element.hidden = false
            // Measure once per text; `place` then only sets a transform.
            width = element.offsetWidth
            height = element.offsetHeight
            element.setAttribute('data-shown', '')
            shown = true
        },
        place(x, y, inView) {
            if (!shown) {
                return
            }
            const rw = root.clientWidth || window.innerWidth
            const rh = root.clientHeight || window.innerHeight
            const w = width || 260
            const hh = height || 70
            let left = x - w / 2
            let top = y - hh - GAP
            let edge = !inView
            if (!inView) {
                // Behind the camera: low in the view, in the middle.
                left = rw / 2 - w / 2
                top = rh * 0.62 - hh
            }
            const maxLeft = rw - w - MARGIN
            const maxTop = rh - hh - MARGIN
            if (
                left < MARGIN ||
                left > maxLeft ||
                top < MARGIN ||
                top > maxTop
            ) {
                edge = true
            }
            left = Math.min(Math.max(left, MARGIN), Math.max(MARGIN, maxLeft))
            top = Math.min(Math.max(top, MARGIN), Math.max(MARGIN, maxTop))
            element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`
            element.toggleAttribute('data-edge', edge)
        },
        hide() {
            if (!shown) {
                return
            }
            shown = false
            element.removeAttribute('data-shown')
            hideTimer = setTimeout(() => {
                element.hidden = true
                hideTimer = null
            }, 200)
        },
        dispose() {
            if (hideTimer !== null) {
                clearTimeout(hideTimer)
            }
            element.remove()
        },
    }
}
