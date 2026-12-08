/* The bar along the top: the date, the part of the day, energy, Galleons and
   the house points. */
import { G } from '../core/state'
import { DAYS, MONTH, PARTS, YEAR_NAME } from '../core/time'
import { HOUSE, HOUSE_NAME } from '../gfx/people'
import { $, el } from './dom'

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
export const hud = {
    journal: () => {},
    menu: () => {},
}

export function renderHud() {
    const T = $('top')
    if (!G) {
        T.hidden = true
        return
    }
    T.hidden = false
    const max = Math.max(50, ...G.points)
    T.replaceChildren(
        el(
            'div',
            { class: 'when' },
            el('b', null, G.year > 7 ? 'After school' : `${DAYS[G.day]}, ${MONTH[G.week - 1]}`),
            el('span', null, G.year > 7 ? '' : `${YEAR_NAME[G.year]} year, week ${G.week}`)
        ),
        el(
            'div',
            { class: 'parts', 'aria-label': 'Part of the day: ' + PARTS[G.part] },
            PARTS.map((p, i) => el('span', { class: 'pt' + (i === G.part ? ' on' : i < G.part ? ' past' : ''), title: p }, p[0])),
            el('b', null, PARTS[G.part])
        ),
        el(
            'div',
            { class: 'energy', title: `Energy ${G.energy} of 100` },
            el('span', { class: 'lbl' }, 'Energy'),
            el('i', { class: 'bar' }, el('i', { style: { width: G.energy + '%' }, class: G.energy < 25 ? 'low' : '' })),
            el('span', { class: 'n' }, String(G.energy))
        ),
        el('div', { class: 'gold', title: 'Galleons' }, el('i', { class: 'coin' }), String(G.gold)),
        el(
            'div',
            { class: 'cup', title: 'House points this year' },
            G.points.map((n, i) =>
                el(
                    'span',
                    { class: 'hp' + (i === G.house ? ' mine' : ''), title: `${HOUSE_NAME[i]}: ${n}` },
                    el('i', { style: { height: Math.max(8, (Math.max(0, n) / max) * 100) + '%', background: hex(HOUSE[i]) } }),
                    el('small', null, String(n))
                )
            )
        ),
        el(
            'div',
            { class: 'btns' },
            el('button', { class: 'btn small', onclick: () => hud.journal() }, 'Journal'),
            el('button', { class: 'btn small ghost', onclick: () => hud.menu() }, 'Menu')
        )
    )
}
