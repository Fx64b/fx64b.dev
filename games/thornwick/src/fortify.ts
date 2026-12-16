/* Rival lords learn to build better defences as the realm grows older.
   On Hard and Brutal (and a little on Normal) each lord gains masonry
   skill over time: flanking towers at the gate, a moat, a barbican,
   mangonels, walled outposts, and repair of broken walls. */
import { DEF, DF, N } from './config'
import { nearestSold, note } from './helpers'
import { planCostOf, removeB, setTerr } from './lords'
import { nearHuman, ownKeep } from './player'
import { addB, bmap, reg, terrain } from './state'
import { GV } from './vars'
import { VOID } from './world'

// Seconds of play for one step of skill at craft 1.
export const SKILL_STEP = 480

/* The masonry skill of a lord now: 0 (plan only) up to the difficulty's cap. */
export function rivalSkill(rv?) {
    const d = DF()
    if (!d.craft || !GV.S) {
        return 0
    }
    const raw = (d.craft * GV.S.t) / SKILL_STEP + 0.15 * ((rv.tier || 1) - 1)
    return Math.max(0, Math.min(d.craftMax, Math.floor(raw)))
}

// Which own buildings may be torn down to raise a stronger one in their place.
const UPGRADE = {
    palisade: { wall: 1, tower: 1, gate: 1 },
    wall: { tower: 1 },
    watch: { tower: 1 },
}

/* The side of the castle that faces Thornwick, as in rivalPlan. */
export function gateSide(rv?) {
    const home = ownKeep(nearHuman(rv.kx, rv.ky).id),
        dxp = home ? home.x - rv.kx : 0,
        dyp = home ? home.y - rv.ky : 0
    return Math.abs(dxp) >= Math.abs(dyp) ? (dxp > 0 ? 0 : 1) : dyp > 0 ? 2 : 3
}
const GATES = [
        [6, 0],
        [-5, 1],
        [0, 6],
        [1, -5],
    ],
    NORMAL = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ]

/* Jobs are [type, x, y] in world tiles, in the order they are wanted. */
function castleJobs(rv?, s?) {
    const J = [],
        a = (t?, dx?, dy?) => J.push([t, rv.kx + dx, rv.ky + dy]),
        side = gateSide(rv),
        g = GATES[side],
        n = NORMAL[side],
        // Unit step along the gate wall.
        l = [n[1] === 0 ? 0 : 1, n[1] === 0 ? 1 : 0],
        at = (k?, lat?) => [
            g[0] + n[0] * k + l[0] * lat,
            g[1] + n[1] * k + l[1] * lat,
        ]
    // 1: towers on both sides of the gate.
    for (const lat of [-1, 1]) {
        a('tower', ...at(0, lat))
    }
    if (s < 2) {
        return J
    }
    // 2: a tower in the middle of every other wall, and a moat round the castle.
    for (let k = 0; k < 4; k++) {
        if (k !== side) {
            a('tower', ...GATES[k])
        }
    }
    const seen = new Set()
    for (let i = -6; i <= 7; i++) {
        for (const p of [
            [i, -6],
            [i, 7],
            [-6, i],
            [7, i],
        ]) {
            // Leave the land in front of the gate dry for the barbican.
            const dx = p[0] - g[0],
                dy = p[1] - g[1],
                ahead = dx * n[0] + dy * n[1],
                lat = dx * l[0] + dy * l[1]
            if ((ahead === 1 && Math.abs(lat) <= 2) || seen.has(p + '')) {
                continue
            }
            seen.add(p + '')
            a('moat', ...p)
        }
    }
    if (s < 3) {
        return J
    }
    // 3: a barbican, a walled yard before the gate with a second gate.
    for (const lat of [-2, 2]) {
        a('wall', ...at(1, lat))
        a('wall', ...at(2, lat))
    }
    a('gate', ...at(3, 0))
    a('wall', ...at(3, -1))
    a('wall', ...at(3, 1))
    a('tower', ...at(3, -2))
    a('tower', ...at(3, 2))
    a('mangonel', ...at(1, -1))
    if (s < 4) {
        return J
    }
    // 4: the barbican's side walls become towers, and a second mangonel.
    for (const lat of [-2, 2]) {
        a('tower', ...at(1, lat))
    }
    a('mangonel', ...at(1, 1))
    return J
}

/* Each outpost is walled in step by step. */
function outpostJobs(rv?, s?) {
    const J = []
    for (const op of GV.S.b) {
        if (op.t !== 'outpost' || op.o !== rv.id || op.dead) {
            continue
        }
        J.push(['watch', 'near', op])
        if (s < 2) {
            continue
        }
        for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
                if (i || j) {
                    const corner = i && j
                    J.push([
                        s >= 4 && corner
                            ? 'tower'
                            : s >= 3
                              ? 'wall'
                              : 'palisade',
                        op.x + i,
                        op.y + j,
                    ])
                }
            }
        }
    }
    return J
}

/* Defences from the lord's own plan that were knocked down. */
function mendJobs(rv?) {
    const last = new Map()
    for (let k = 0; k < rv.pi && k < rv.plan.length; k++) {
        const [t, x, y] = rv.plan[k]
        if (
            DEF[t] &&
            (t === 'wall' ||
                t === 'palisade' ||
                t === 'tower' ||
                t === 'gate' ||
                t === 'watch')
        ) {
            last.set(x + y * N, [t, x, y])
        }
    }
    return [...last.values()]
}

const owned = (rv?, i?) => reg[i] === rv.r || GV.regs[reg[i]]?.owner === rv.id

const DEFENCE = { wall: 1, palisade: 1, tower: 1, gate: 1, watch: 1 }
/* Tiles the lord's plan keeps for houses, farms and the like (not defences). */
function planHeld(rv?) {
    if (!rv.held) {
        rv.held = new Set()
        for (const [t, x, y] of rv.plan) {
            if (!DEF[t] || DEFENCE[t]) {
                continue
            }
            const s = DEF[t].size || 1
            for (let j = 0; j < s; j++) {
                for (let i = 0; i < s; i++) {
                    rv.held.add(x + i + (y + j) * N)
                }
            }
        }
    }
    return rv.held
}

/* A free tile near (cx, cy) in the lord's land for a lone tower. */
function nearSpot(rv?, cx?, cy?) {
    for (let r = 2; r <= 3; r++) {
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) {
                    continue
                }
                const x = cx + dx,
                    y = cy + dy,
                    i = x + y * N
                if (x < 2 || y < 2 || x > N - 3 || y > N - 3) {
                    continue
                }
                if (!bmap[i] && terrain[i] < 3 && owned(rv, i)) {
                    return [x, y]
                }
            }
        }
    }
    return null
}

/* What a job needs now: null when it is done or cannot be done,
   else the tile and the type to raise there. */
function need(rv?, job?) {
    const [t, x, y] = job
    if (x === 'near') {
        const op = y
        if (op.fw && !op.fw.dead) {
            return null
        }
        const sp = nearSpot(rv, op.x, op.y)
        return sp ? [t, sp[0], sp[1], op] : null
    }
    if (x < 1 || y < 1 || x > N - 2 || y > N - 2) {
        return null
    }
    const i = x + y * N
    if (terrain[i] === VOID || !owned(rv, i) || planHeld(rv).has(i)) {
        return null
    }
    const b = bmap[i]
    if (t === 'moat') {
        return b || terrain[i] >= 2 ? null : [t, x, y]
    }
    if (terrain[i] >= 3) {
        return null
    }
    if (b) {
        if (b.o !== rv.id || b.t === t || !UPGRADE[b.t]?.[t] || b.s !== 1) {
            return null
        }
    }
    return [t, x, y]
}

const costOf = (t?) => (t === 'moat' ? 3 : planCostOf(t))

/* Raise one piece of the lord's defences. With free set (a lord that arrives
   late), it costs nothing. Returns true when something was built. */
export function rivalFortify(rv?, free?) {
    const s = rivalSkill(rv)
    if (s <= 0 || !rv.keepB || rv.keepB.dead || !rv.plan) {
        return false
    }
    if ((rv.fsk || 0) < s) {
        rv.fsk = s
        if (!free && GV.regs[rv.r]?.disc) {
            note(rv.name + "'s masons raise stronger defences.")
        }
    }
    const lvl = rv.keepB.lvl || 1,
        // The castle plan comes first: keep enough for its next step.
        next = free ? null : rv.plan.slice(rv.pi).find((p?) => p[0] !== 'mark'),
        reserve = next ? planCostOf(next[0]) : 0
    const jobs = [...mendJobs(rv), ...castleJobs(rv, s), ...outpostJobs(rv, s)]
    for (const job of jobs) {
        const t = job[0]
        if (DEF[t].tier > lvl) {
            continue
        }
        const w = need(rv, job)
        if (!w) {
            continue
        }
        const cost = costOf(t)
        if (!free && rv.wealth < cost + reserve) {
            return false
        }
        const [, x, y, op] = w
        // Masons do not work under the bows of an attacking army.
        if (!free && nearestSold(x + 0.5, y + 0.5, 7, true)) {
            continue
        }
        if (t === 'moat') {
            setTerr(x, y, 3, !free)
        } else {
            const old = bmap[x + y * N]
            if (old) {
                removeB(old)
            }
            if (terrain[x + y * N]) {
                setTerr(x, y, 0, !free)
            }
            const b = addB(t, x, y, free, rv.id)
            if (op) {
                op.fw = b
            }
        }
        if (!free) {
            rv.wealth -= cost
        }
        return true
    }
    return false
}
