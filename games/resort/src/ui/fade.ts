// A soft full-screen fade for the jumps of the game: fast travel, the start
// of a hole and the way back to the island. The view fades to a warm sand
// colour, the action runs while nothing shows, then the view fades back.
import { h } from './dom'

export interface FadeOptions {
    /** Fade out time in ms. */
    outMs?: number
    /** Fade in time in ms. */
    inMs?: number
}

export interface Fader {
    el: HTMLElement
    /** Fade out, run the action, fade in. Resolves when the fade is over.
     *  A second call during a fade waits for the first. */
    run(action: () => void, opts?: FadeOptions): Promise<void>
    /** True while a fade runs. */
    busy(): boolean
    dispose(): void
}

export const FADE_OUT_MS = 280
export const FADE_IN_MS = 420

function reducedMotion(): boolean {
    try {
        return (
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ===
            true
        )
    } catch {
        return false
    }
}

export function createFader(root: HTMLElement): Fader {
    const el = h('div', { class: 'rs-fade', 'aria-hidden': 'true' })
    root.append(el)
    let chain: Promise<void> = Promise.resolve()
    let running = 0
    const timers = new Set<ReturnType<typeof setTimeout>>()

    function wait(ms: number): Promise<void> {
        return new Promise((resolve) => {
            const t = setTimeout(() => {
                timers.delete(t)
                resolve()
            }, ms)
            timers.add(t)
        })
    }

    function once(action: () => void, opts: FadeOptions): Promise<void> {
        const quick = reducedMotion()
        const outMs = quick ? 0 : (opts.outMs ?? FADE_OUT_MS)
        const inMs = quick ? 0 : (opts.inMs ?? FADE_IN_MS)
        el.style.transitionDuration = `${outMs}ms`
        el.setAttribute('data-on', '')
        return wait(outMs)
            .then(() => {
                try {
                    action()
                } catch (e) {
                    // Never leave the view covered.
                    el.style.transitionDuration = `${inMs}ms`
                    el.removeAttribute('data-on')
                    throw e
                }
                // One frame for the new view before it shows.
                return wait(50)
            })
            .then(() => {
                el.style.transitionDuration = `${inMs}ms`
                el.removeAttribute('data-on')
                return wait(inMs)
            })
    }

    return {
        el,
        run(action, opts = {}) {
            running++
            const next = chain.then(() => once(action, opts))
            chain = next
                .catch(() => {})
                .then(() => {
                    running--
                })
            return next
        },
        busy: () => running > 0,
        dispose() {
            for (const t of timers) {
                clearTimeout(t)
            }
            timers.clear()
            el.remove()
        },
    }
}
