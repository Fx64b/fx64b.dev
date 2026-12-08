/* The duel. Both duellers choose a spell at the same time; then both are
   shown. Attack beats Trick, Trick beats Shield, Shield beats Attack. */
import { level, rank } from '../core/stats'
import { G, type Subject } from '../core/state'
import { SPELLS, type DuelType, type Effect, type Spell } from '../data/spells'
import { personById } from '../data/people'
import { ITEMS } from '../data/items'
import { type Look, personSprite, portrait } from '../gfx/people'
import { closeLayer, el, layer, pixImg } from '../ui/dom'
import { OPPONENTS, type Opponent } from './opponents'

export interface DuelOpts {
    friendly?: boolean
    /** A title for the duel screen, e.g. "Duelling Club, round 3". */
    title?: string
}

interface Move {
    id: string
    name: string
    type: DuelType
    power: number
    cost: number
    fx?: Effect
}
const BASIC: Move[] = [
    { id: 'spark', name: 'Wand sparks', type: 'attack', power: 3, cost: 0 },
    { id: 'guard', name: 'Quick guard', type: 'shield', power: 1, cost: 0 },
    { id: 'feint', name: 'Feint', type: 'trick', power: 2, cost: 0 },
]
const fromSpell = (s: Spell): Move => ({ id: s.id, name: s.words, type: s.duel.type, power: s.duel.power, cost: s.duel.cost, fx: s.duel.fx })

interface Side {
    name: string
    look: Look
    hp: number
    max: number
    focus: number
    fmax: number
    moves: Move[]
    skip: number // turns that cannot act (disarmed, stunned, bound)
    rand: boolean // next choice at random
    slow: boolean // next spell weaker
    blind: boolean // next spell may miss
    last?: Move
    hitLast: boolean
    power: number // a multiplier from skill
}
const BEATS: Record<DuelType, DuelType> = { attack: 'trick', trick: 'shield', shield: 'attack' }
const COL: Record<DuelType, string> = { attack: '#e0553c', shield: '#5aa0e0', trick: '#c07ae0' }
const TYPE_NAME: Record<DuelType, string> = { attack: 'Attack', shield: 'Shield', trick: 'Trick' }

function playerSide(): Side {
    const d = level('defence'),
        c = level('charms')
    const moves = [...BASIC, ...SPELLS.filter((s) => s.duel && G.spells.includes(s.id)).map(fromSpell)]
    const max = 22 + d * 3 + c + G.year * 2
    return {
        name: G.name,
        look: { ...G.look, grow: Math.min(6, G.year - 1) },
        hp: max,
        max,
        focus: 4 + rank('wit'),
        fmax: 6 + rank('wit') + Math.floor(G.year / 2),
        moves,
        skip: 0,
        rand: false,
        slow: false,
        blind: false,
        hitLast: false,
        power: 1 + (d - 1) * 0.06,
    }
}
function foeSide(o: Opponent, look: Look, name: string): Side {
    const lvl = Math.max(1, Math.min(10, o.lvl + (o.student ? G.year - 1 : 0) * 1.2))
    const year = o.student ? G.year : o.year || 6
    const moves = [
        ...BASIC,
        ...SPELLS.filter((s) => s.duel && s.year <= year && s.lvl <= lvl + 1 && (s.subj as Subject) !== 'potions').map(fromSpell),
    ]
    const max = Math.round(22 + lvl * 3.4 + year * 2)
    return {
        name,
        look,
        hp: max,
        max,
        focus: 4 + Math.round(lvl / 3),
        fmax: 6 + Math.round(lvl / 2),
        moves,
        skip: 0,
        rand: false,
        slow: false,
        blind: false,
        hitLast: false,
        power: 1 + (lvl - 1) * 0.06,
    }
}

/* ---------- the opponent's mind ---------- */
function aiPick(me: Side, foe: Side, o: Opponent, hist: DuelType[]): Move {
    const can = me.moves.filter((m) => m.cost <= me.focus)
    const byType = (t: DuelType) => {
        const ms = can.filter((m) => m.type === t)
        // the strongest affordable spell of that type, sometimes the second best
        ms.sort((a, b) => b.power + (b.fx ? 2 : 0) - (a.power + (a.fx ? 2 : 0)))
        return ms[Math.random() < 0.75 ? 0 : Math.min(1, ms.length - 1)] || can[0]
    }
    if (me.rand) {
        return can[(Math.random() * can.length) | 0]
    }
    const h = o.habit
    const r = Math.random()
    const lastP = hist[hist.length - 1]
    if (h === 'counter' && lastP && r < 0.6) {
        // plays what beats your last move
        const t = (Object.keys(BEATS) as DuelType[]).find((k) => BEATS[k] === lastP)
        return byType(t)
    }
    if (h === 'cycle' && r < 0.75) {
        const order: DuelType[] = ['attack', 'trick', 'shield']
        const k = me.last ? (order.indexOf(me.last.type) + 1) % 3 : 0
        return byType(order[k])
    }
    if (h === 'shaken' && me.hitLast && r < 0.75) {
        return byType('shield')
    }
    if (h === 'hothead' && me.hitLast && r < 0.75) {
        return byType('attack')
    }
    if (h === 'repeat' && me.last && !me.hitLast && r < 0.65) {
        return byType(me.last.type)
    }
    if (h === 'mirror' && lastP && r < 0.6) {
        return byType(lastP)
    }
    if (foe.focus <= 1 && r < 0.4) {
        return byType('attack')
    }
    const w = o.w
    const x = Math.random() * (w[0] + w[1] + w[2])
    return byType(x < w[0] ? 'attack' : x < w[0] + w[1] ? 'shield' : 'trick')
}

/* ---------- one exchange ---------- */
function resolve(A: Side, a: Move | null, B: Side, b: Move | null, log: string[]) {
    const dmg = (S: Side, m: Move, k = 1) => Math.max(1, Math.round(m.power * S.power * (S.slow ? 0.5 : 1) * k))
    const hit = (from: Side, to: Side, m: Move, k = 1) => {
        const n = dmg(from, m, k)
        to.hp = Math.max(0, to.hp - n)
        to.hitLast = true
        log.push(`${from.name}'s ${m.name} hits ${to.name} for ${n}.`)
        effect(from, to, m)
    }
    const effect = (_from: Side, to: Side, m: Move) => {
        switch (m.fx) {
            case 'disarm':
                to.skip = Math.max(to.skip, 1)
                log.push(`${to.name}'s wand flies away!`)
                break
            case 'stun':
            case 'bind':
                to.skip = Math.max(to.skip, 1)
                log.push(`${to.name} cannot move!`)
                break
            case 'random':
                to.rand = true
                log.push(`${to.name} is confused.`)
                break
            case 'slow':
                to.slow = true
                log.push(`${to.name} is slowed.`)
                break
            case 'focus':
                to.focus = Math.max(0, to.focus - 2)
                log.push(`${to.name} loses Focus, laughing.`)
                break
            case 'blind':
                to.blind = true
                log.push(`Birds fly around ${to.name}'s head.`)
                break
        }
    }
    A.hitLast = B.hitLast = false
    // a blinded dueller may miss
    if (a && A.blind && Math.random() < 0.5) {
        log.push(`${A.name} cannot see, and the spell goes wide.`)
        a = null
    }
    if (b && B.blind && Math.random() < 0.5) {
        log.push(`${B.name} cannot see, and the spell goes wide.`)
        b = null
    }
    A.blind = B.blind = false
    // heals and cleanses happen first
    for (const [S, m] of [
        [A, a],
        [B, b],
    ] as [Side, Move | null][]) {
        if (m?.fx === 'heal') {
            const n = 4 + Math.round(level('charms') / 2)
            S.hp = Math.min(S.max, S.hp + n)
            log.push(`${S.name} heals ${n}.`)
        }
        if (m?.fx === 'cleanse') {
            S.rand = S.slow = false
            log.push(`${S.name} clears all jinxes.`)
        }
    }
    if (!a && !b) {
        log.push('Nothing happens.')
    } else if (!a || !b) {
        // one side cannot act: the other spell lands
        const [S, m, T] = a ? [A, a, B] : [B, b, A]
        if (m.type === 'shield') {
            log.push(`${S.name} keeps up a guard.`)
            S.focus = Math.min(S.fmax, S.focus + 1)
        } else {
            hit(S, T, m, 1.2)
        }
    } else if (BEATS[a.type] === b.type) {
        win(A, a, B, b)
    } else if (BEATS[b.type] === a.type) {
        win(B, b, A, a)
    } else {
        // the same type
        if (a.type === 'attack') {
            log.push('The spells collide in the air!')
            hit(A, B, a, 0.5)
            hit(B, A, b, 0.5)
        } else if (a.type === 'shield') {
            log.push('Both duellers guard and catch their breath.')
            A.focus = Math.min(A.fmax, A.focus + 1)
            B.focus = Math.min(B.fmax, B.focus + 1)
        } else {
            log.push('Two tricks at once!')
            hit(A, B, a, 0.6)
            hit(B, A, b, 0.6)
        }
    }
    function win(W: Side, w: Move, L: Side, l: Move) {
        if (w.type === 'shield') {
            // the shield stops the attack (a piercing attack gets half through)
            if (l.fx === 'pierce') {
                hit(L, W, l, 0.5)
            } else {
                log.push(`${W.name}'s ${w.name} stops ${L.name}'s ${l.name}.`)
            }
            if (w.fx === 'reflect' || w.power > 0) {
                const n = Math.max(1, Math.round((l.power * (w.fx === 'reflect' ? 0.5 : 0.25) + w.power) * W.power))
                L.hp = Math.max(0, L.hp - n)
                L.hitLast = true
                log.push(`It flies back at ${L.name} for ${n}.`)
            }
        } else if (w.type === 'attack') {
            log.push(`${W.name} is faster than ${L.name}'s ${l.name}.`)
            hit(W, L, w, 1.25)
        } else {
            log.push(`${W.name}'s ${w.name} slips past ${L.name}'s guard.`)
            hit(W, L, w, 1.1)
        }
    }
    for (const [S, m] of [
        [A, a],
        [B, b],
    ] as [Side, Move | null][]) {
        if (m) {
            S.slow = false
            S.rand = false
        }
        S.focus = Math.min(S.fmax, S.focus + 1)
    }
}

/* ---------- the screen ---------- */
/** Duel a person (or an opponent from opponents.ts). Resolves true if you win. */
export function duel(id: string, o: DuelOpts = {}): Promise<boolean> {
    return new Promise((done) => {
        const per = personById(id)
        const opp: Opponent = OPPONENTS[id] || { lvl: 3, w: [1, 1, 1], habit: 'none', student: true }
        const look = per?.look ? { ...per.look, grow: per.staff ? undefined : Math.min(6, G.year - 1) } : opp.look
        const name = per?.short || opp.name || id
        const P = playerSide()
        const F = foeSide(opp, look, name)
        const hist: DuelType[] = []
        let round = 0
        const log: string[] = [o.friendly ? `A friendly duel with ${name}. Bow!` : `A duel with ${name}. Bow!`]
        const root = el('div', { class: 'duel' })
        let foeNext: Move | null = null
        const decide = () => {
            foeNext = F.skip > 0 ? null : aiPick(F, P, opp, hist)
        }
        decide()
        const bars = (S: Side) =>
            el(
                'div',
                { class: 'dstats' },
                el('b', null, S.name),
                el('div', { class: 'dbar hp', title: `Stamina ${S.hp} of ${S.max}` }, el('i', { style: { width: (S.hp / S.max) * 100 + '%' } }), el('span', null, `Stamina ${S.hp}/${S.max}`)),
                el('div', { class: 'dbar fo', title: `Focus ${S.focus} of ${S.fmax}` }, el('i', { style: { width: (S.focus / S.fmax) * 100 + '%' } }), el('span', null, `Focus ${S.focus}/${S.fmax}`)),
                el(
                    'small',
                    { class: 'fx' },
                    [S.skip ? 'no wand' : '', S.rand ? 'confused' : '', S.slow ? 'slowed' : '', S.blind ? 'birds' : ''].filter(Boolean).join(', ')
                )
            )
        const hint = () => {
            const wit = rank('wit')
            if (F.skip > 0) {
                return `${name} is looking for their wand. Strike now!`
            }
            if (wit < 3 || !foeNext) {
                return wit < 3 ? 'Watch their habits in the log. (Wit 3 shows a hint.)' : ''
            }
            const sure = 0.55 + (wit - 3) * 0.15
            const t = Math.random() < sure ? foeNext.type : (['attack', 'shield', 'trick'] as DuelType[])[(Math.random() * 3) | 0]
            return `${name} seems ready to ${t === 'attack' ? 'attack' : t === 'shield' ? 'guard' : 'try a trick'}.`
        }
        let lastFlash: [DuelType | null, DuelType | null] = [null, null]
        const draw = () => {
            const over = P.hp <= 0 || F.hp <= 0
            const sprites = el(
                'div',
                { class: 'arena' },
                el('div', { class: 'duellist me' }, pixImg(personSprite(P.look, false, 0, false), 4)),
                el(
                    'div',
                    { class: 'flash' },
                    lastFlash[0] ? el('i', { class: 'bolt l', style: { background: COL[lastFlash[0]] } }) : null,
                    lastFlash[1] ? el('i', { class: 'bolt r', style: { background: COL[lastFlash[1]] } }) : null
                ),
                el('div', { class: 'duellist foe' }, pixImg(personSprite(F.look, false, 0, true), 4))
            )
            const items = Object.keys(G.inv).filter((k) => ITEMS[k]?.focus)
            const btns = over
                ? el(
                      'div',
                      { class: 'dend' },
                      el('h2', null, P.hp > 0 ? 'You win!' : 'You lose.'),
                      el('p', null, P.hp > 0 ? `${name} bows to you.` : `${name} helps you up.`),
                      el(
                          'button',
                          {
                              class: 'btn primary big',
                              autofocus: true,
                              onclick: () => {
                                  closeLayer()
                                  done(P.hp > 0)
                              },
                          },
                          'Continue'
                      )
                  )
                : el(
                      'div',
                      { class: 'moves' },
                      P.skip > 0
                          ? el('button', { class: 'btn primary', onclick: () => turn(null) }, 'Get your wand back')
                          : P.moves.map((m, i) =>
                                el(
                                    'button',
                                    {
                                        class: 'move ' + m.type,
                                        disabled: m.cost > P.focus,
                                        onclick: () => turn(m),
                                        title: SPELLS.find((s) => s.id === m.id)?.desc || '',
                                    },
                                    el('b', null, `${i < 9 ? i + 1 + '. ' : ''}${m.name}`),
                                    el('small', null, `${TYPE_NAME[m.type]}, power ${m.power}${m.fx ? ', ' + m.fx : ''}${m.cost ? `, ${m.cost} Focus` : ''}`)
                                )
                            ),
                      items.length && P.skip === 0
                          ? el(
                                'button',
                                {
                                    class: 'move item',
                                    onclick: () => {
                                        const k = items[0]
                                        G.inv[k]--
                                        if (!G.inv[k]) {
                                            delete G.inv[k]
                                        }
                                        P.focus = Math.min(P.fmax, P.focus + (ITEMS[k].focus || 0))
                                        log.unshift(`You drink a ${ITEMS[k].name.toLowerCase()}.`)
                                        draw()
                                    },
                                },
                                el('b', null, 'Drink ' + ITEMS[items[0]].name),
                                el('small', null, `+${ITEMS[items[0]].focus} Focus (free)`)
                            )
                          : null,
                      el(
                          'button',
                          {
                              class: 'move yield',
                              onclick: () => {
                                  P.hp = 0
                                  log.unshift('You yield.')
                                  draw()
                              },
                          },
                          el('b', null, 'Yield'),
                          el('small', null, 'End the duel')
                      )
                  )
            root.replaceChildren(
                el('div', { class: 'dhead' }, el('h2', null, o.title || (o.friendly ? 'Friendly duel' : 'Duel')), el('span', { class: 'muted' }, `Round ${round + 1}`)),
                el('div', { class: 'sides' }, bars(P), pixImg(portrait(F.look, F.hp < F.max / 3 ? 'shock' : 'cross'), 1.5, 'face'), bars(F)),
                sprites,
                el('p', { class: 'hint' }, over ? '' : hint()),
                btns,
                el('div', { class: 'rules' }, 'Attack beats Trick. Trick beats Shield. Shield beats Attack.'),
                el(
                    'ol',
                    { class: 'dlog', reversed: true },
                    log.slice(0, 8).map((l) => el('li', null, l))
                )
            )
            ;(root.querySelector('.move:not([disabled]), .dend .btn') as HTMLElement)?.focus()
        }
        const turn = (m: Move | null) => {
            if (P.hp <= 0 || F.hp <= 0) {
                return
            }
            round++
            if (m) {
                P.focus -= m.cost
                hist.push(m.type)
            }
            const f = foeNext
            if (f) {
                F.focus -= f.cost
            }
            if (P.skip > 0) {
                P.skip--
            }
            if (F.skip > 0 && !f) {
                F.skip--
            }
            const lines: string[] = []
            if (m && f) {
                lines.push(`You cast ${m.name} (${TYPE_NAME[m.type]}). ${name} casts ${f.name} (${TYPE_NAME[f.type]}).`)
            } else if (m) {
                lines.push(`You cast ${m.name}. ${name} has no wand!`)
            } else if (f) {
                lines.push(`You scramble for your wand. ${name} casts ${f.name}.`)
            }
            resolve(P, m, F, f, lines)
            P.last = m || P.last
            F.last = f || F.last
            lastFlash = [m?.type || null, f?.type || null]
            log.unshift(...lines.reverse())
            decide()
            draw()
        }
        const key = (e: KeyboardEvent) => {
            const n = +e.key
            if (n >= 1 && n <= 9 && P.moves[n - 1] && P.moves[n - 1].cost <= P.focus && P.skip === 0) {
                turn(P.moves[n - 1])
            }
        }
        addEventListener('keydown', key)
        const finish = done
        done = (v: boolean) => {
            removeEventListener('keydown', key)
            finish(v)
        }
        draw()
        layer(root, 'full dark')
    })
}
