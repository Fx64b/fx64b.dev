/* The title screen, character creation and the Sorting. */
import { deleteSave, lastSlot, loadGame, newGame, saveInfo, setG } from '../core/state'
import { HAT_ASK, HAT_SAYS, SORT_Q } from '../data/sorting'
import {
    HAIRC,
    HAIR_STYLES,
    HOUSE,
    HOUSE_NAME,
    type Look,
    SKINS,
    personSprite,
    portrait,
} from '../gfx/people'
import { ask, closeLayer, el, layer, pixImg } from './dom'
import { hooks } from './hooks'

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
const DAYN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function titleScreen() {
    const slots = [0, 1, 2].map((i) => {
        const s = saveInfo(i)
        if (!s) {
            return el(
                'button',
                { class: 'slot empty', onclick: () => creation(i) },
                el('b', null, 'Empty slot'),
                el('span', null, 'Start a new school life')
            )
        }
        return el(
            'div',
            { class: 'slot' },
            pixImg(portrait(s.look), 1.25, 'face'),
            el(
                'button',
                { class: 'go', onclick: () => resume(i) },
                el('b', null, s.name),
                el(
                    'span',
                    null,
                    `${HOUSE_NAME[s.house]}, year ${Math.min(7, s.year)}, week ${s.week}, ${DAYN[s.day]}`
                )
            ),
            el(
                'button',
                {
                    class: 'btn small ghost',
                    'aria-label': 'Delete save ' + (i + 1),
                    onclick: async () => {
                        const k = await ask(
                            'Delete this save?',
                            `${s.name} and all of their school life will be lost.`,
                            ['Keep it', 'Delete']
                        )
                        if (k === 1) {
                            deleteSave(i)
                        }
                        titleScreen()
                    },
                },
                'Delete'
            )
        )
    })
    const last = lastSlot()
    layer(
        el(
            'div',
            { class: 'title' },
            el('p', { class: 'kicker' }, 'A school life'),
            el('h1', null, 'Hogwarts'),
            el(
                'p',
                { class: 'lead' },
                'Go to lessons, learn spells, make friends and rivals, duel, and find the secrets of the castle. Seven years, your way.'
            ),
            last >= 0 && saveInfo(last)
                ? el(
                      'button',
                      { class: 'btn primary big', onclick: () => resume(last), autofocus: true },
                      'Continue'
                  )
                : null,
            el('div', { class: 'slots' }, slots),
            el(
                'button',
                { class: 'btn ghost', onclick: () => hooks.help() },
                'How to play'
            )
        ),
        'full paper'
    )
}

function resume(slot: number) {
    const g = loadGame(slot)
    if (!g) {
        return creation(slot)
    }
    setG(g)
    closeLayer()
    hooks.start(false)
}

/* ---------- creation ---------- */
function creation(slot: number) {
    const look: Look = {
        skin: (Math.random() * SKINS.length) | 0,
        hair: (Math.random() * HAIR_STYLES.length) | 0,
        hairCol: (Math.random() * 6) | 0,
        house: -1,
        inner: 0x5c5e66,
        grow: 0,
        glasses: 0,
    }
    let name = ''
    let pron: 'she' | 'he' | 'they' = 'they'
    const prev = el('div', { class: 'preview' })
    const draw = () => {
        prev.replaceChildren(
            pixImg(portrait(look, 'happy'), 3, 'face'),
            pixImg(personSprite(look), 3, 'body')
        )
    }
    const sw = (arr: number[], key: keyof Look, label: string) =>
        el(
            'fieldset',
            { class: 'sw' },
            el('legend', null, label),
            arr.map((c, i) =>
                el('button', {
                    class: 'chip' + (look[key] === i ? ' on' : ''),
                    style: { background: hex(c) },
                    'aria-label': label + ' ' + (i + 1),
                    onclick: (e: Event) => {
                        ;(look as any)[key] = i
                        const f = (e.currentTarget as HTMLElement).parentElement
                        f.querySelectorAll('.chip').forEach((b, j) => b.classList.toggle('on', j === i))
                        draw()
                    },
                })
            )
        )
    const pick = (opts: string[], cur: () => number, set: (i: number) => void, label: string) =>
        el(
            'fieldset',
            { class: 'pick' },
            el('legend', null, label),
            opts.map((o, i) =>
                el(
                    'button',
                    {
                        class: 'opt' + (cur() === i ? ' on' : ''),
                        onclick: (e: Event) => {
                            set(i)
                            const f = (e.currentTarget as HTMLElement).parentElement
                            f.querySelectorAll('.opt').forEach((b, j) => b.classList.toggle('on', j === i))
                            draw()
                        },
                    },
                    o
                )
            )
        )
    const nameIn = el('input', {
        type: 'text',
        maxlength: 18,
        placeholder: 'Your name',
        autofocus: true,
        oninput: (e: Event) => (name = (e.target as HTMLInputElement).value.trim()),
    })
    draw()
    layer(
        el(
            'div',
            { class: 'create' },
            el('h2', null, 'Your letter has come'),
            el(
                'p',
                { class: 'muted' },
                'An owl drops a thick letter on the table. Green ink, a wax seal: you have a place at Hogwarts School of Witchcraft and Wizardry. Who are you?'
            ),
            el(
                'div',
                { class: 'cols' },
                prev,
                el(
                    'div',
                    { class: 'form' },
                    el('label', { class: 'name' }, 'Name', nameIn),
                    pick(
                        ['she / her', 'he / him', 'they / them'],
                        () => ['she', 'he', 'they'].indexOf(pron),
                        (i) => (pron = (['she', 'he', 'they'] as const)[i]),
                        'Pronouns'
                    ),
                    sw(SKINS, 'skin', 'Skin'),
                    pick(HAIR_STYLES, () => look.hair, (i) => (look.hair = i), 'Hair'),
                    sw(HAIRC, 'hairCol', 'Hair colour'),
                    pick(['None', 'Round', 'Square'], () => look.glasses || 0, (i) => (look.glasses = i as 0 | 1 | 2), 'Glasses')
                )
            ),
            el(
                'div',
                { class: 'row end' },
                el('button', { class: 'btn ghost', onclick: () => titleScreen() }, 'Back'),
                el(
                    'button',
                    {
                        class: 'btn primary',
                        onclick: () => {
                            if (!name) {
                                nameIn.focus()
                                nameIn.classList.add('bad')
                                return
                            }
                            sorting(slot, name, pron, look)
                        },
                    },
                    'Go to Hogwarts'
                )
            )
        ),
        'full paper'
    )
}

/* ---------- the Sorting ---------- */
function sorting(slot: number, name: string, pron: 'she' | 'he' | 'they', look: Look) {
    const pts = [0, 0, 0, 0]
    let qi = 0
    const step = () => {
        if (qi >= SORT_Q.length) {
            return verdict()
        }
        const Q = SORT_Q[qi]
        layer(
            el(
                'div',
                { class: 'sort' },
                el('p', { class: 'kicker' }, `The Sorting Hat (${qi + 1} of ${SORT_Q.length})`),
                el('p', { class: 'hat' }, qi === 0 ? '"Hmm. Let me see inside your head... ' + Q.q + '"' : '"' + Q.q + '"'),
                el(
                    'div',
                    { class: 'answers' },
                    Q.a.map(([t, p]) =>
                        el(
                            'button',
                            {
                                class: 'btn answer',
                                onclick: () => {
                                    p.forEach((v, i) => (pts[i] += v))
                                    qi++
                                    step()
                                },
                            },
                            t
                        )
                    )
                )
            ),
            'full dark'
        )
    }
    const verdict = () => {
        const max = Math.max(...pts)
        const tops = pts.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0)
        const h = tops[(Math.random() * tops.length) | 0]
        const choose = (house: number, asked: boolean) => {
            look.house = house
            look.inner = undefined
            const g = newGame(slot, name, pron, look)
            g.house = house
            // The answers shape who you are a little.
            g.traits.courage = pts[0] * 2
            g.traits.kindness = pts[1] * 2
            g.traits.wit = pts[2] * 2
            g.traits.ambition = pts[3] * 2
            g.flags.sortedAsked = asked
            setG(g)
            layer(
                el(
                    'div',
                    { class: 'sort' },
                    el('p', { class: 'hat big' }, '"' + (asked ? HAT_ASK[house] : HAT_SAYS[house]) + '"'),
                    pixImg(portrait(look, 'happy'), 3, 'face'),
                    el(
                        'p',
                        { class: 'lead', style: { color: hex(HOUSE[house]) } },
                        `The ${HOUSE_NAME[house]} table cheers.`
                    ),
                    el(
                        'button',
                        {
                            class: 'btn primary',
                            autofocus: true,
                            onclick: () => {
                                closeLayer()
                                hooks.start(true)
                            },
                        },
                        'Sit down at your table'
                    )
                ),
                'full dark'
            )
        }
        layer(
            el(
                'div',
                { class: 'sort' },
                el('p', { class: 'hat big' }, '"' + HAT_SAYS[h].split('...')[0] + '... I know where to put you. Unless you have a wish of your own?"'),
                el(
                    'div',
                    { class: 'answers' },
                    el('button', { class: 'btn primary answer', autofocus: true, onclick: () => choose(h, false) }, 'Let the Hat choose'),
                    [0, 1, 2, 3]
                        .filter((i) => i !== h)
                        .map((i) =>
                            el(
                                'button',
                                { class: 'btn answer', onclick: () => choose(i, true) },
                                'Ask for ' + HOUSE_NAME[i]
                            )
                        )
                )
            ),
            'full dark'
        )
    }
    step()
}
