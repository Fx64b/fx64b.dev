/* The dialogue box. Scenes are async functions that use a Dlg: they say
   lines, ask questions and change the game. */
import { G, type Trait } from '../core/state'
import { HOUSE_NAME, type Mood, portrait } from '../gfx/people'
import { personById } from '../data/people'
import { $, el, pixImg } from './dom'

export interface Opt {
    t: string
    /** Shown but greyed out with this reason when it returns a string. */
    need?: () => true | string
    hide?: () => boolean
}
export interface Dlg {
    say(who: string, text: string, mood?: Mood): Promise<void>
    me(text: string, mood?: Mood): Promise<void>
    narr(text: string): Promise<void>
    choose(opts: (string | Opt)[]): Promise<number>
}

/** Fill in the player's name and pronouns. */
export function fill(s: string) {
    const p = G?.pron || 'they'
    const P = {
        they: p === 'she' ? 'she' : p === 'he' ? 'he' : 'they',
        them: p === 'she' ? 'her' : p === 'he' ? 'him' : 'them',
        their: p === 'she' ? 'her' : p === 'he' ? 'his' : 'their',
    }
    return s
        .replace(/\{name\}/g, G?.name || 'you')
        .replace(/\{house\}/g, G ? HOUSE_NAME[G.house] : '')
        .replace(/\{they\}/g, P.they)
        .replace(/\{them\}/g, P.them)
        .replace(/\{their\}/g, P.their)
}

let busy = false
export const talking = () => busy

function box() {
    return $('say')
}
function show(who: string, text: string, mood: Mood = 'calm', opts?: Opt[]): Promise<number> {
    return new Promise((res) => {
        const B = box()
        B.hidden = false
        const p = who === 'me' ? null : who ? personById(who) : null
        const look = who === 'me' ? G.look : p?.look
        const name = who === 'me' ? G.name : p ? p.short : ''
        const full = fill(text)
        const txt = el('p', { class: 'line' + (who ? '' : ' narr') })
        const kids: (Node | null)[] = [
            look ? el('div', { class: 'port' + (who === 'me' ? ' me' : '') }, pixImg(portrait(look, mood), 2)) : null,
            el(
                'div',
                { class: 'words' },
                name ? el('b', { class: 'who' }, name) : null,
                txt,
                opts
                    ? el(
                          'div',
                          { class: 'opts' },
                          opts.map((o, i) => {
                              const n = o.need ? o.need() : true
                              return el(
                                  'button',
                                  {
                                      class: 'btn opt',
                                      disabled: n !== true,
                                      title: n === true ? '' : n,
                                      onclick: (e: Event) => {
                                          e.stopPropagation()
                                          done(i)
                                      },
                                  },
                                  fill(o.t),
                                  n === true ? null : el('small', null, ' (' + n + ')')
                              )
                          })
                      )
                    : el('span', { class: 'more', 'aria-hidden': 'true' }, 'next'),
            ),
        ]
        B.replaceChildren(...kids.filter(Boolean))
        // typewriter
        let i = 0
        const tick = setInterval(() => {
            i += 2
            txt.textContent = full.slice(0, i)
            if (i >= full.length) {
                clearInterval(tick)
            }
        }, 16)
        const finishType = () => {
            if (i < full.length) {
                i = full.length
                txt.textContent = full
                clearInterval(tick)
                return true
            }
            return false
        }
        const key = (e: KeyboardEvent) => {
            if (opts) {
                const n = +e.key
                if (n >= 1 && n <= opts.length) {
                    const ok = opts[n - 1].need ? opts[n - 1].need() : true
                    if (ok === true) {
                        done(n - 1)
                    }
                }
                return
            }
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
                e.preventDefault()
                if (!finishType()) {
                    done(0)
                }
            }
        }
        const clickB = () => {
            if (opts) {
                finishType()
                return
            }
            if (!finishType()) {
                done(0)
            }
        }
        const done = (n: number) => {
            clearInterval(tick)
            removeEventListener('keydown', key, true)
            B.removeEventListener('click', clickB)
            res(n)
        }
        addEventListener('keydown', key, true)
        B.addEventListener('click', clickB)
        if (opts) {
            ;(B.querySelector('.opt:not([disabled])') as HTMLElement)?.focus()
        } else {
            B.focus()
        }
    })
}

/** Play a scene. Only one at a time; the others wait. */
let queue: Promise<void> = Promise.resolve()
export function play(scene: (d: Dlg) => Promise<void> | void): Promise<void> {
    const run = async () => {
        busy = true
        const d: Dlg = {
            say: async (who, text, mood) => {
                await show(who, text, mood)
            },
            me: async (text, mood) => {
                await show('me', text, mood)
            },
            narr: async (text) => {
                await show('', text)
            },
            choose: async (opts) => {
                const os = opts.map((o) => (typeof o === 'string' ? { t: o } : o)).filter((o) => !o.hide?.())
                const all = opts.map((o) => (typeof o === 'string' ? { t: o } : o))
                const k = await show('me', '...', 'calm', os)
                return all.indexOf(os[k])
            },
        }
        try {
            await scene(d)
        } catch (e) {
            console.error(e)
        }
        box().hidden = true
        box().replaceChildren()
        busy = false
    }
    queue = queue.then(run)
    return queue
}

export const traitRank = (t: Trait) => Math.min(5, 1 + Math.floor((G.traits[t] || 0) / 20))
/** An option that needs a trait rank. */
export const needTrait = (t: Trait, rank: number, text: string): Opt => ({
    t: text,
    need: () => (traitRank(t) >= rank ? true : `${t[0].toUpperCase() + t.slice(1)} ${rank}`),
})
