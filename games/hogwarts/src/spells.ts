/* Spells: the player's wand. Each spell is a tool in the build bar with a
   cooldown, and some cost Galleons. Armed as GV.armed = 'spell:<key>'. */
import { placeErr } from './build'
import { DEF, N } from './config'
import { resetSite } from './eco'
import { gain, puff, toast } from './helpers'
import { removeB, setTerr } from './lords'
import { diamondPath } from './render'
import { bmap, inMap, terrain, wx, wy } from './state'
import { GV } from './vars'

const t = () => GV.S.t
const has = (k?) => GV.S.b.some((b?) => b.t === k && b.o === 0 && !b.dead)
const own = (x?, y?) => {
    const b = inMap(x, y) ? bmap[x + y * N] : null
    return b && b.o === 0 && !b.dead ? b : null
}
/** Enemies and monsters within r tiles of x, y, nearest first. */
export function foesNear(x?, y?, r?) {
    return GV.S.en
        .filter((e?) => !e.dead && Math.hypot(e.x - x, e.y - y) <= r)
        .sort(
            (a?, b?) =>
                Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)
        )
}

/* name: shown on the button. cd: seconds before it can be cast again.
   cost: Galleons. need: '' when it can be cast, else why not. */
export const SPELLS = {
    reparo: {
        name: 'Reparo',
        cd: 20,
        cost: 0,
        tip: 'Repair one building fully.',
        need: () => '',
    },
    leviosa: {
        name: 'Wingardium Leviosa',
        short: 'Leviosa',
        cd: 30,
        cost: 20,
        tip: 'Lift a building and put it down somewhere else. It keeps its level, workers and stores.',
        need: () => '',
    },
    evanesco: {
        name: 'Evanesco',
        cd: 4,
        cost: 0,
        tip: 'Vanish a building, tree or rock. A building gives back three quarters of its cost.',
        need: () => '',
    },
    herbivicus: {
        name: 'Herbivicus',
        cd: 90,
        cost: 15,
        tip: 'One farm or greenhouse works twice as fast for a term.',
        need: () => (has('greenhouse') ? '' : 'Build a greenhouse first.'),
    },
    finite: {
        name: 'Finite',
        cd: 10,
        cost: 0,
        tip: 'End a spell on a building: stop a moving staircase, or clean up after pixies.',
        need: () => '',
    },
    stupefy: {
        name: 'Stupefy',
        cd: 3,
        cost: 0,
        tip: 'Stun a monster or an attacker for a few seconds.',
        need: () => '',
    },
    riddikulus: {
        name: 'Riddikulus',
        cd: 3,
        cost: 0,
        tip: 'Drive a boggart out of a classroom.',
        need: () => '',
    },
    protego: {
        name: 'Protego',
        cd: 40,
        cost: 30,
        tip: 'A shield on one building for 20 seconds. It takes no damage.',
        need: () =>
            GV.keep && GV.keep.lvl >= 3 ? '' : 'Learnt in the Great Castle.',
    },
    patronum: {
        name: 'Expecto Patronum',
        short: 'Patronum',
        cd: 60,
        cost: 40,
        tip: 'Drive every dementor within 6 tiles away.',
        need: () =>
            GV.keep && GV.keep.lvl >= 3 ? '' : 'Learnt in the Great Castle.',
    },
}
export const isSpell = (a?) => typeof a === 'string' && a.startsWith('spell:')
const keyOf = (a?) => a.slice(6)
const cdLeft = (k?) => Math.max(0, ((GV.S.spells || {})[k] || 0) - t())
/** A glint of light where a spell lands. */
export function spark(x?, y?, col?) {
    puff(x, y, 8, col || '#cfe8ff')
}
/** Cast spell k at tile x, y. True when it worked. */
export function castAt(k?, x?, y?, loud = true) {
    const sp = SPELLS[k],
        no = (m?) => {
            if (loud) {
                toast(m)
            }
            return false
        }
    if (!sp) {
        return false
    }
    const why = sp.need()
    if (why) {
        return no(why)
    }
    if (cdLeft(k) > 0) {
        return no(
            sp.name + ' is not ready. Wait ' + Math.ceil(cdLeft(k)) + ' s.'
        )
    }
    if (GV.S.res.gold < sp.cost) {
        return no('Not enough Galleons for ' + sp.name + '.')
    }
    const b = own(x, y)
    let ok: any = false
    switch (k) {
        case 'reparo':
            if (!b) {
                return no('Tap one of your buildings to repair it.')
            }
            if (b.hp >= b.max && !b.fire) {
                return no('It is not damaged.')
            }
            b.hp = b.max
            b.fire = 0
            ok = b
            break
        case 'leviosa':
            ok = leviosa(b, x, y, no)
            if (ok === 'lift') {
                // The first tap only lifts: no cooldown yet.
                return true
            }
            break
        case 'evanesco':
            ok = evanesco(b, x, y, no)
            break
        case 'herbivicus':
            if (!b || (b.t !== 'farm' && b.t !== 'greenhouse')) {
                return no('Tap a farm or a greenhouse.')
            }
            b.boost = t() + 150
            ok = b
            break
        case 'finite':
            if (!b || !(b.mess > t() || b.t === 'grand')) {
                return no(
                    'Tap a moving staircase, or a building that pixies have wrecked.'
                )
            }
            b.mess = 0
            if (b.moving || b.t === 'grand') {
                b.still = t() + 60
                b.moving = false
            }
            ok = b
            break
        case 'stupefy': {
            const e = foesNear(x + 0.5, y + 0.5, 1.8).find(
                (e?) => e.type !== 'dementor'
            )
            if (!e) {
                return no('Tap a monster or an attacker to stun it.')
            }
            e.stun = e.type === 'troll' || e.type === 'giant' ? 3 : 6
            e.path = null
            spark(e.x, e.y, '#ff6a5a')
            ok = true
            break
        }
        case 'riddikulus': {
            const e = foesNear(x + 0.5, y + 0.5, 2).find(
                (e?) => e.type === 'boggart'
            )
            const tgt = e || (b && b.boggart ? b : null)
            if (!tgt) {
                return no('Tap a boggart to drive it out.')
            }
            GV.banishBoggart?.(tgt)
            ok = true
            break
        }
        case 'protego':
            if (!b) {
                return no('Tap one of your buildings to shield it.')
            }
            b.shield = t() + 20
            ok = b
            break
        case 'patronum': {
            const n = GV.patronus ? GV.patronus(x + 0.5, y + 0.5, 6) : 0
            if (!n) {
                return no('No dementors near there.')
            }
            spark(x, y, '#e8f4ff')
            ok = true
            break
        }
    }
    if (!ok) {
        return false
    }
    GV.S.spells = GV.S.spells || {}
    GV.S.spells[k] = t() + sp.cd
    if (sp.cost) {
        GV.S.res.gold -= sp.cost
    }
    if (ok !== true && ok.cx !== undefined) {
        spark(ok.cx, ok.cy)
    }
    if (loud) {
        toast(sp.name + '!')
    }
    return true
}
function leviosa(b?, x?, y?, no?) {
    const L = GV.lift
    if (!L) {
        if (!b) {
            return no('Tap a building to lift it.')
        }
        if (b === GV.keep) {
            return no('The Great Hall is too heavy, even for magic.')
        }
        GV.lift = b
        return 'lift'
    }
    if (L.dead) {
        GV.lift = null
        return no('That building is gone.')
    }
    const s = L.s
    // Lift it off the map while the new place is checked.
    const ox = L.x,
        oy = L.y
    mapB(L, null)
    L.dead = true
    const tx = x - ((s / 2) | 0),
        ty = y - ((s / 2) | 0)
    const err = placeErr(L.t, tx, ty)
    L.dead = false
    if (err) {
        mapB(L, L)
        return no(err)
    }
    L.x = tx
    L.y = ty
    L.cx = tx + (s - 1) / 2
    L.cy = ty + (s - 1) / 2
    L.drop = 1
    mapB(L, L)
    GV.lift = null
    GV.flowDirty = GV.pathsDirty = true
    if (L.t === 'outpost' || L.t === 'hut') {
        GV.ownDirty = true
    }
    // Whoever was walking to it walks to the new place.
    for (const u of GV.S.vill) {
        if (u.job === L) {
            u.path = null
            u.state = 'start'
        }
    }
    GV.movedB?.(L, ox, oy)
    puff(ox + (s - 1) / 2, oy + (s - 1) / 2, 6, '#cfe8ff')
    return L
}
function mapB(b?, v?) {
    for (let j = 0; j < b.s; j++) {
        for (let i = 0; i < b.s; i++) {
            bmap[b.x + i + (b.y + j) * N] = v
        }
    }
}
function evanesco(b?, x?, y?, no?) {
    if (b) {
        if (b === GV.keep) {
            return no('The Great Hall cannot be vanished.')
        }
        for (const [r, n] of Object.entries<any>(DEF[b.t].cost || {})) {
            GV.S.res[r] += Math.floor(n * 0.75)
        }
        removeB(b)
        return { cx: b.cx, cy: b.cy }
    }
    if (!inMap(x, y)) {
        return false
    }
    const i = x + y * N
    if (terrain[i] === 1 || terrain[i] === 2) {
        const r = terrain[i] === 1 ? 'wood' : 'stone'
        resetSite(i)
        setTerr(x, y, 0, true)
        gain(r, 4, x, y)
        return { cx: x, cy: y }
    }
    return no('Tap a building, a tree or a rock.')
}

/* The placing bar text for an armed spell. */
export function spellText() {
    if (!isSpell(GV.armed)) {
        return ''
    }
    const k = keyOf(GV.armed),
        sp = SPELLS[k]
    if (k === 'leviosa' && GV.lift) {
        return (
            '<b>' +
            sp.name +
            '</b><span> · tap where to put the ' +
            DEF[GV.lift.t].name.toLowerCase() +
            ' down</span>'
        )
    }
    return (
        '<b>' +
        sp.name +
        '</b><span> · ' +
        sp.tip.charAt(0).toLowerCase() +
        sp.tip.slice(1, -1) +
        '</span>' +
        (sp.cost ? '<small>Costs ' + sp.cost + ' Galleons.</small>' : '')
    )
}
/* The ghost under the pointer while a spell is armed. */
GV.spellGhost = (c?, a?) => {
    if (!isSpell(a) || !GV.hover) {
        return false
    }
    const k = keyOf(a),
        [x, y] = GV.hover
    if (k === 'leviosa' && GV.lift) {
        const s = GV.lift.s,
            tx = x - ((s / 2) | 0),
            ty = y - ((s / 2) | 0)
        c.fillStyle = 'rgba(150,200,255,.4)'
        diamondPath(c, tx, ty, s)
        c.fill()
        c.fillStyle = 'rgba(150,200,255,.25)'
        diamondPath(c, GV.lift.x, GV.lift.y, s)
        c.fill()
        return true
    }
    const b = own(x, y)
    c.fillStyle = 'rgba(150,200,255,.4)'
    diamondPath(c, b ? b.x : x, b ? b.y : y, b ? b.s : 1)
    c.fill()
    if (k === 'patronum') {
        c.strokeStyle = 'rgba(220,240,255,.6)'
        c.lineWidth = 1
        c.beginPath()
        c.ellipse(
            wx(x + 0.5, y + 0.5),
            wy(x + 0.5, y + 0.5),
            6 * 22.6,
            6 * 11.3,
            0,
            0,
            7
        )
        c.stroke()
    }
    return true
}

/* The spell buttons in the build bar. */
const wrap = document.getElementById('spells')
const btns = {}
if (wrap) {
    for (const k in SPELLS) {
        const el = document.createElement('button')
        el.className = 'btn spell'
        el.type = 'button'
        el.setAttribute('aria-pressed', 'false')
        el.title = SPELLS[k].tip
        el.innerHTML =
            '<span class="nm">' +
            (SPELLS[k].short || SPELLS[k].name) +
            '</span><span class="cd"></span>'
        el.addEventListener('click', () => {
            const a = 'spell:' + k
            GV.lift = null
            GV.armed = GV.armed === a ? null : a
            GV.selected = null
            GV.hover = GV.armed ? GV.hover : null
            GV.hudNow?.()
        })
        wrap.appendChild(el)
        btns[k] = el
    }
}
/** Refresh the buttons: pressed state, cooldown, locked. */
export function spellHud() {
    if (!GV.S) {
        return
    }
    for (const k in btns) {
        const el = btns[k],
            left = cdLeft(k),
            why = SPELLS[k].need()
        el.setAttribute('aria-pressed', String(GV.armed === 'spell:' + k))
        el.hidden = !!why && (k === 'protego' || k === 'patronum')
        el.disabled = !!why
        const txt = left > 0 ? Math.ceil(left) + 's' : ''
        const cd = el.querySelector('.cd')
        if (cd.textContent !== txt) {
            cd.textContent = txt
        }
        el.classList.toggle('cooling', left > 0)
    }
}
