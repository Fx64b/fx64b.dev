/* The journal: friends, subjects, spells, quests, bag, cards and notes. */
import { QUESTS, currentStep } from '../core/quests'
import { REL_LVL, SUBJ_NAME, TRAIT_NAME, level, rank, rel, stage, xpInLevel } from '../core/stats'
import { G, TRAITS } from '../core/state'
import { DAYS, timetable } from '../core/time'
import { CARDS } from '../data/cards'
import { ITEMS } from '../data/items'
import { STAFF, STUDENTS, personById } from '../data/people'
import { SPELLS } from '../data/spells'
import { HOUSE, HOUSE_NAME, portrait } from '../gfx/people'
import { GRADE_NAME, subjects } from '../acts/learn'
import { closeLayer, el, layer, pixImg } from './dom'

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
const TABS = ['Friends', 'Subjects', 'Spells', 'Quests', 'Bag', 'Cards', 'Notes'] as const
let tab: (typeof TABS)[number] = 'Friends'

export function openJournal(t?: (typeof TABS)[number]) {
    if (t) {
        tab = t
    }
    const body = el('div', { class: 'jbody' })
    const nav = el(
        'nav',
        { class: 'jtabs', role: 'tablist' },
        TABS.map((n) =>
            el(
                'button',
                {
                    class: 'jtab' + (n === tab ? ' on' : ''),
                    role: 'tab',
                    'aria-selected': n === tab ? 'true' : 'false',
                    onclick: () => openJournal(n),
                },
                n
            )
        )
    )
    body.append(...render())
    layer(
        el(
            'div',
            { class: 'card journal' },
            el(
                'div',
                { class: 'jhead' },
                pixImg(portrait(G.look, 'happy'), 1.5, 'face'),
                el(
                    'div',
                    null,
                    el('h2', null, G.name),
                    el('span', { class: 'muted', style: { color: hex(HOUSE[G.house]) } }, `${HOUSE_NAME[G.house]}, year ${Math.min(7, G.year)}`),
                    el(
                        'div',
                        { class: 'traits' },
                        TRAITS.map((t) =>
                            el('span', { class: 'trait', title: `${G.traits[t]} of 100` }, `${TRAIT_NAME[t]} ${rank(t)}`)
                        )
                    )
                ),
                el('button', { class: 'btn ghost close', onclick: () => closeLayer(), 'aria-label': 'Close' }, 'Close')
            ),
            nav,
            body
        ),
        'dim'
    )
}

function bar(v: number, max: number, col = 'var(--good)') {
    return el('i', { class: 'jbar' }, el('i', { style: { width: Math.max(0, Math.min(100, (v / max) * 100)) + '%', background: col } }))
}

function render(): Node[] {
    switch (tab) {
        case 'Friends': {
            const known = [...STUDENTS, ...STAFF].filter((p) => G.rel[p.id]?.met)
            if (!known.length) {
                return [el('p', { class: 'muted' }, 'You have not met anyone yet. Click people to talk to them.')]
            }
            return [
                el(
                    'div',
                    { class: 'friends' },
                    known.map((p) => {
                        const r = rel(p.id)
                        const st = stage(p.id)
                        return el(
                            'div',
                            { class: 'friend' },
                            pixImg(portrait(p.look, st >= 4 ? 'happy' : st <= 1 ? 'cross' : 'calm'), 1, 'face'),
                            el(
                                'div',
                                null,
                                el('b', null, p.name),
                                el('small', { class: 'muted' }, p.staff ? p.role : `${HOUSE_NAME[p.house]}`),
                                p.staff
                                    ? null
                                    : el(
                                          'div',
                                          { class: 'relrow' },
                                          el('span', { class: 'st' + (st <= 1 ? ' bad' : '') }, REL_LVL[st][1] + (r.partner ? ', partner' : '')),
                                          bar(r.v + 100, 200, st <= 1 ? 'var(--madder)' : 'var(--good)')
                                      ),
                                el('small', null, p.about),
                                !p.staff && st >= 4 ? el('small', { class: 'muted' }, 'Likes: ' + p.likes.join(', ') + (p.hates.length ? '. Dislikes: ' + p.hates.join(', ') : '')) : null
                            )
                        )
                    })
                ),
            ]
        }
        case 'Subjects': {
            const tt = timetable(G)
            return [
                el(
                    'div',
                    { class: 'subjects' },
                    subjects().map((s) => {
                        const [a, b] = xpInLevel(s)
                        const gr = G.grades[`y${G.year}.${s}`] || []
                        return el(
                            'div',
                            { class: 'subj' },
                            el('b', null, SUBJ_NAME[s]),
                            el('span', null, `Level ${level(s)}`),
                            bar(a, b),
                            el('small', { class: 'muted' }, gr.length ? 'This year: ' + gr.slice(-8).join(' ') : 'No lessons yet this year')
                        )
                    })
                ),
                el('h3', null, 'Timetable'),
                el(
                    'table',
                    { class: 'tt' },
                    el('tr', null, el('th', null, ''), el('th', null, 'Morning'), el('th', null, 'Afternoon'), el('th', null, 'Night')),
                    tt.map(([d, a, b, n]) =>
                        el(
                            'tr',
                            { class: d === DAYS[G.day] ? 'today' : '' },
                            el('th', null, d.slice(0, 3)),
                            el('td', null, a ? SUBJ_NAME[a] : ''),
                            el('td', null, b ? SUBJ_NAME[b] : ''),
                            el('td', null, n ? SUBJ_NAME[n] : '')
                        )
                    )
                ),
                Object.keys(G.exams).length
                    ? el(
                          'div',
                          null,
                          el('h3', null, 'Exam results'),
                          el(
                              'ul',
                              { class: 'exams' },
                              Object.entries(G.exams).map(([k, v]) => {
                                  const [y, s] = k.split('.')
                                  return el('li', null, `Year ${y.slice(1)}, ${SUBJ_NAME[s]}: ${GRADE_NAME[v]}`)
                              })
                          )
                      )
                    : null,
            ].filter(Boolean) as Node[]
        }
        case 'Spells': {
            const known = SPELLS.filter((s) => G.spells.includes(s.id))
            const next = SPELLS.filter((s) => !G.spells.includes(s.id)).slice(0, 4)
            return [
                el(
                    'div',
                    { class: 'spells' },
                    known.map((s) =>
                        el(
                            'div',
                            { class: 'spell' },
                            el('b', null, s.words),
                            el('small', { class: 'muted' }, s.name + (s.duel ? ` - duel: ${s.duel.type}, power ${s.duel.power}, Focus ${s.duel.cost}` : '')),
                            el('small', null, s.desc)
                        )
                    )
                ),
                el('h3', null, 'Still to learn'),
                el(
                    'ul',
                    { class: 'next' },
                    next.map((s) => el('li', null, `${s.words}: ${SUBJ_NAME[s.subj]} level ${s.lvl}, from year ${s.year}`))
                ),
            ]
        }
        case 'Quests': {
            const ids = Object.keys(G.quests)
            if (!ids.length) {
                return [el('p', { class: 'muted' }, 'No quests yet. Friends ask for help when they trust you.')]
            }
            const act = ids.filter((id) => !G.quests[id].done)
            const done = ids.filter((id) => G.quests[id].done)
            return [
                ...act.map((id) => {
                    const q = QUESTS[id]
                    const s = currentStep(id)
                    return el(
                        'div',
                        { class: 'quest' },
                        el('b', null, q?.name || id),
                        q?.giver ? el('small', { class: 'muted' }, 'For ' + (personById(q.giver)?.short || q.giver)) : null,
                        el('small', null, q?.blurb || ''),
                        s ? el('p', { class: 'step' }, 'Next: ' + s.text) : null
                    )
                }),
                done.length ? el('h3', null, 'Done') : null,
                ...done.map((id) => el('div', { class: 'quest done' }, el('b', null, QUESTS[id]?.name || id))),
            ].filter(Boolean) as Node[]
        }
        case 'Bag': {
            const ks = Object.keys(G.inv)
            return [
                el('p', null, el('i', { class: 'coin' }), ` ${G.gold} Galleons`),
                ks.length
                    ? el(
                          'div',
                          { class: 'bag' },
                          ks.map((k) =>
                              el(
                                  'div',
                                  { class: 'thing' },
                                  el('b', null, `${ITEMS[k]?.name || k} x${G.inv[k]}`),
                                  el('small', null, ITEMS[k]?.desc || '')
                              )
                          )
                      )
                    : el('p', { class: 'muted' }, 'Your bag is empty apart from books, quills and crumbs.'),
            ]
        }
        case 'Cards': {
            return [
                el('p', { class: 'muted' }, `Wizard cards: ${G.cards.length} of ${CARDS.length}. Each chocolate frog has one, and some hide in the castle.`),
                el(
                    'div',
                    { class: 'cards' },
                    CARDS.map((c) =>
                        G.cards.includes(c.id)
                            ? el('div', { class: 'wcard' }, el('b', null, c.name), el('small', null, c.text))
                            : el('div', { class: 'wcard none' }, el('b', null, '?'))
                    )
                ),
            ]
        }
        case 'Notes': {
            return [
                G.log.length
                    ? el(
                          'ul',
                          { class: 'notes' },
                          G.log.map((n) => {
                              const y = Math.floor(n.d / 112) + 1,
                                  w = Math.floor((n.d % 112) / 7) + 1
                              return el('li', null, el('small', { class: 'muted' }, `Year ${y}, week ${w}: `), n.t)
                          })
                      )
                    : el('p', { class: 'muted' }, 'Nothing yet.'),
            ]
        }
    }
}
