/* The canvas: a room with people walking in it, or the parchment map. */
import { type Look, POX, POY, personSprite } from '../gfx/people'
import { type Room, fromScreen, toScreen } from '../gfx/room'
import { drawMap, mapHit } from './map'

export interface Actor {
    id: string
    name: string
    look: Look
    x: number // tile coordinates of the feet (centre of a tile = n + 0.5)
    y: number
    path: [number, number][]
    back: boolean
    flip: boolean
    walk: number
    sit: boolean
    mark?: string // a small sign over the head ('!', '?', '...')
    player?: boolean
}
interface View {
    mode: 'room' | 'map' | 'none'
    room: Room | null
    actors: Actor[]
    tint: string // a colour over the room for the time of day
    zoom: number
    camX: number
    camY: number
    hover: string | null
    hoverTile: [number, number] | null
    onTalk?: (id: string) => void
    onExit?: () => void
    onTile?: (x: number, y: number) => void
    onPlace?: (id: string) => void
    arrive?: { id: string; then: () => void } | null
    sparkle: { x: number; y: number; t: number; c: string }[]
    pad: { l: number; r: number; t: number; b: number }
}
export const V: View = {
    mode: 'none',
    room: null,
    actors: [],
    tint: '',
    zoom: 2,
    camX: 0,
    camY: 0,
    hover: null,
    hoverTile: null,
    sparkle: [],
    arrive: null,
    pad: { l: 0, r: 0, t: 56, b: 0 },
}
let cv: HTMLCanvasElement
let g: CanvasRenderingContext2D
let dpr = 1

export function initView(c: HTMLCanvasElement) {
    cv = c
    g = c.getContext('2d')
    const fit = () => {
        dpr = Math.min(3, window.devicePixelRatio || 1)
        cv.width = Math.round(innerWidth * dpr)
        cv.height = Math.round(innerHeight * dpr)
    }
    fit()
    addEventListener('resize', fit)
    cv.addEventListener('pointermove', (e) => hover(e.clientX, e.clientY))
    cv.addEventListener('pointerleave', () => {
        V.hover = null
        V.hoverTile = null
    })
    cv.addEventListener('click', (e) => click(e.clientX, e.clientY))
    let last = performance.now()
    const loop = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000)
        last = now
        step(dt)
        draw(now / 1000)
        requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
}

/* ---------- the room camera ---------- */
function layout() {
    const r = V.room
    const aw = cv.width - (V.pad.l + V.pad.r) * dpr,
        ah = cv.height - (V.pad.t + V.pad.b) * dpr
    // the largest whole zoom where most of the room fits
    let z = Math.floor(Math.min(aw / (r.W * 0.92), ah / (r.H * 0.92)))
    z = Math.max(1, Math.min(4, z))
    if (z === 1 && dpr >= 2) {
        z = Math.max(1, Math.min(aw / r.W, ah / r.H))
    }
    V.zoom = z
    const p = V.actors.find((a) => a.player)
    const vw = aw / z,
        vh = ah / z
    let cx = r.W / 2,
        cy = r.H / 2
    if (r.W > vw && p) {
        cx = Math.max(vw / 2, Math.min(r.W - vw / 2, toScreen(r, p.x, p.y)[0]))
    }
    if (r.H > vh && p) {
        cy = Math.max(vh / 2, Math.min(r.H - vh / 2, toScreen(r, p.x, p.y)[1] - 20))
    }
    V.camX = V.pad.l * dpr + aw / 2 - cx * z
    V.camY = V.pad.t * dpr + ah / 2 - cy * z
}
const roomPt = (cx: number, cy: number): [number, number] => [
    (cx * dpr - V.camX) / V.zoom,
    (cy * dpr - V.camY) / V.zoom,
]

/* ---------- input ---------- */
function actorAt(px: number, py: number): Actor | null {
    const r = V.room
    let best: Actor | null = null
    for (const a of V.actors) {
        if (a.player) {
            continue
        }
        const [sx, sy] = toScreen(r, a.x, a.y)
        if (px > sx - 10 && px < sx + 10 && py > sy - 46 && py < sy + 2) {
            if (!best || a.x + a.y > best.x + best.y) {
                best = a
            }
        }
    }
    return best
}
function hover(cx: number, cy: number) {
    if (V.mode !== 'room' || !V.room) {
        return
    }
    const [px, py] = roomPt(cx, cy)
    const a = actorAt(px, py)
    V.hover = a ? a.id : null
    const [tx, ty] = fromScreen(V.room, px, py)
    V.hoverTile = tx >= 0 && ty >= 0 && tx < V.room.w && ty < V.room.h ? [Math.floor(tx), Math.floor(ty)] : null
    cv.style.cursor = a ? 'pointer' : V.hoverTile ? 'default' : 'default'
}
function click(cx: number, cy: number) {
    if (V.mode === 'map') {
        const id = mapHit(cx * dpr, cy * dpr, cv.width, cv.height, V.pad, dpr)
        if (id) {
            V.onPlace?.(id)
        }
        return
    }
    if (V.mode !== 'room' || !V.room) {
        return
    }
    const [px, py] = roomPt(cx, cy)
    const a = actorAt(px, py)
    if (a) {
        walkTo(a.x, a.y, true, () => V.onTalk?.(a.id))
        return
    }
    const [tx, ty] = fromScreen(V.room, px, py)
    const x = Math.floor(tx),
        y = Math.floor(ty)
    if (x < 0 || y < 0 || x >= V.room.w || y >= V.room.h) {
        return
    }
    const [dx, dy] = V.room.place.door
    if (x === dx && y === dy) {
        walkTo(x + 0.5, y + 0.5, false, () => V.onExit?.())
        return
    }
    walkTo(x + 0.5, y + 0.5, false, () => V.onTile?.(x, y))
}

/* ---------- walking ---------- */
export function player() {
    return V.actors.find((a) => a.player)
}
function freeTile(x: number, y: number, ignore?: Actor) {
    const r = V.room
    if (x < 0 || y < 0 || x >= r.w || y >= r.h || r.block[x + y * r.w]) {
        return false
    }
    return !V.actors.some((a) => a !== ignore && !a.player && Math.floor(a.x) === x && Math.floor(a.y) === y)
}
/** Walk the player to a tile (or next to it when near is set), then run then(). */
export function walkTo(tx: number, ty: number, near: boolean, then?: () => void) {
    const p = player()
    if (!p || !V.room) {
        then?.()
        return
    }
    const r = V.room
    const sx = Math.floor(p.x),
        sy = Math.floor(p.y)
    const gx = Math.floor(tx),
        gy = Math.floor(ty)
    const goal = (x: number, y: number) =>
        near ? Math.abs(x - gx) + Math.abs(y - gy) === 1 || (Math.abs(x - gx) === 1 && Math.abs(y - gy) === 1) : x === gx && y === gy
    if (goal(sx, sy) || (near && sx === gx && sy === gy)) {
        p.path = []
        face(p, gx + 0.5, gy + 0.5)
        then?.()
        return
    }
    const prev = new Int32Array(r.w * r.h).fill(-1)
    const q = [sx + sy * r.w]
    prev[q[0]] = q[0]
    let end = -1
    const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
    ]
    for (let k = 0; k < q.length && end < 0; k++) {
        const c = q[k],
            x = c % r.w,
            y = (c / r.w) | 0
        for (const [ddx, ddy] of dirs) {
            const nx = x + ddx,
                ny = y + ddy
            const ok = freeTile(nx, ny) || (!near && nx === gx && ny === gy && freeTile(nx, ny))
            if (!ok) {
                continue
            }
            // no cutting corners past furniture
            if (ddx && ddy && (!freeTile(x + ddx, y) || !freeTile(x, y + ddy))) {
                continue
            }
            const n = nx + ny * r.w
            if (prev[n] >= 0) {
                continue
            }
            prev[n] = c
            if (goal(nx, ny)) {
                end = n
                break
            }
            q.push(n)
        }
    }
    if (end < 0) {
        then?.()
        return
    }
    const path: [number, number][] = []
    for (let c = end; c !== sx + sy * r.w; c = prev[c]) {
        path.unshift([(c % r.w) + 0.5, ((c / r.w) | 0) + 0.5])
    }
    p.path = path
    p.sit = false
    V.arrive = { id: 'p', then: () => {
        face(p, gx + 0.5, gy + 0.5)
        then?.()
    } }
}
function face(a: Actor, x: number, y: number) {
    const dx = x - a.x,
        dy = y - a.y
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
        return
    }
    // screen direction: right-down is +x, left-down is +y
    const sx = dx - dy,
        sy = dx + dy
    a.back = sy < -0.01
    a.flip = sx < 0
}
function step(dt: number) {
    for (const a of V.actors) {
        if (!a.path.length) {
            a.walk = 0
            continue
        }
        const [tx, ty] = a.path[0]
        const dx = tx - a.x,
            dy = ty - a.y
        const d = Math.hypot(dx, dy),
            sp = 4.2 * dt
        face(a, tx, ty)
        if (d <= sp) {
            a.x = tx
            a.y = ty
            a.path.shift()
            if (!a.path.length && a.player && V.arrive) {
                const f = V.arrive.then
                V.arrive = null
                f()
            }
        } else {
            a.x += (dx / d) * sp
            a.y += (dy / d) * sp
        }
        a.walk += dt * 8
    }
    V.sparkle = V.sparkle.filter((s) => (s.t -= dt) > 0)
}

/* ---------- drawing ---------- */
function draw(t: number) {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingEnabled = false
    const css = getComputedStyle(document.documentElement)
    g.fillStyle = css.getPropertyValue('--sea').trim() || '#16232a'
    g.fillRect(0, 0, cv.width, cv.height)
    if (V.mode === 'map') {
        drawMap(g, cv.width, cv.height, V.pad, dpr, t)
        return
    }
    if (V.mode !== 'room' || !V.room) {
        return
    }
    const r = V.room
    layout()
    g.setTransform(V.zoom, 0, 0, V.zoom, Math.round(V.camX), Math.round(V.camY))
    g.drawImage(r.bg, 0, 0)
    // hover tile
    if (V.hoverTile && !V.hover) {
        const [hx, hy] = V.hoverTile
        if (!r.block[hx + hy * r.w]) {
            const door = hx === r.place.door[0] && hy === r.place.door[1]
            g.strokeStyle = door ? 'rgba(255,220,120,0.9)' : 'rgba(255,255,255,0.45)'
            g.lineWidth = 1
            const c = [toScreen(r, hx, hy), toScreen(r, hx + 1, hy), toScreen(r, hx + 1, hy + 1), toScreen(r, hx, hy + 1)]
            g.beginPath()
            c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
            g.closePath()
            g.stroke()
        }
    }
    // the door you leave by: a soft glow
    {
        const [dx, dy] = r.place.door
        const [x, y] = toScreen(r, dx + 0.5, dy + 0.5)
        g.fillStyle = `rgba(255, 214, 120, ${0.18 + 0.1 * Math.sin(t * 3)})`
        g.beginPath()
        g.ellipse(x, y, 22, 11, 0, 0, Math.PI * 2)
        g.fill()
    }
    // props and people, back to front
    type D = { x0: number; y0: number; x1: number; y1: number; c: number; sit?: boolean; wall?: boolean; f: () => void }
    const list: D[] = r.items.map((it) => ({
        x0: it.x0,
        y0: it.y0,
        x1: it.x1,
        y1: it.y1,
        c: it.depth,
        wall: it.wall,
        f: () => g.drawImage(it.cv, it.x, it.y),
    }))
    for (const a of V.actors) {
        list.push({
            x0: a.x - 0.3,
            y0: a.y - 0.3,
            x1: a.x + 0.3,
            y1: a.y + 0.3,
            c: a.x + a.y,
            sit: a.sit,
            f: () => drawActor(r, a, t),
        })
    }
    for (const it of order(list)) {
        it.f()
    }
    for (const s of V.sparkle) {
        const [sx, sy] = toScreen(r, s.x, s.y)
        g.fillStyle = s.c
        const k = 1 - s.t
        for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + t * 2
            g.fillRect(Math.round(sx + Math.cos(a) * 10 * k), Math.round(sy - 30 + Math.sin(a) * 6 * k - 10 * k), 2, 2)
        }
    }
    if (V.tint) {
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.globalCompositeOperation = 'multiply'
        g.fillStyle = V.tint
        g.fillRect(0, 0, cv.width, cv.height)
        g.globalCompositeOperation = 'source-over'
    }
}
function drawActor(r: Room, a: Actor, t: number) {
    const [sx, sy] = toScreen(r, a.x, a.y)
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.ellipse(sx, sy, 8, 3.5, 0, 0, Math.PI * 2)
    g.fill()
    const k = Math.floor(a.walk) % 4
    const fr = a.path.length ? [1, 0, 3, 0][k] : 0
    const spr = personSprite(a.look, a.back, fr, a.flip, a.sit)
    const bob = a.path.length && fr !== 0 ? -1 : 0
    g.drawImage(spr, Math.round(sx - POX), Math.round(sy - POY + bob))
    if (V.hover === a.id) {
        label(sx, sy - 52, a.name)
    } else if (a.mark) {
        bubble(sx, sy - 52, a.mark, t)
    }
}
/* Drawing order for an isometric scene: a thing is behind another if its
   footprint ends before the other begins on either axis. Small lists, so a
   simple topological sort is fine. */
function order<T extends { x0: number; y0: number; x1: number; y1: number; c: number; sit?: boolean; wall?: boolean }>(
    list: T[]
): T[] {
    const n = list.length
    const behind = (a: T, b: T) => {
        if (a.wall && !b.wall) {
            return true
        }
        if (b.wall && !a.wall) {
            return false
        }
        const e = 0.01
        if (a.x1 <= b.x0 + e || a.y1 <= b.y0 + e) {
            return true
        }
        if (b.x1 <= a.x0 + e || b.y1 <= a.y0 + e) {
            return false
        }
        // overlapping footprints: a person on a seat is in front of it
        if (b.sit && !a.sit) {
            return true
        }
        if (a.sit && !b.sit) {
            return false
        }
        return a.c < b.c
    }
    const indeg = new Array(n).fill(0)
    const out: number[][] = list.map(() => [])
    for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
            const ij = behind(list[i], list[j]),
                ji = behind(list[j], list[i])
            if (ij && !ji) {
                out[i].push(j)
                indeg[j]++
            } else if (ji && !ij) {
                out[j].push(i)
                indeg[i]++
            }
        }
    }
    const res: T[] = []
    const done = new Array(n).fill(false)
    while (res.length < n) {
        // the free item with the smallest depth goes next; on a cycle, take the smallest left
        let k = -1
        for (let i = 0; i < n; i++) {
            if (!done[i] && indeg[i] === 0 && (k < 0 || list[i].c < list[k].c)) {
                k = i
            }
        }
        if (k < 0) {
            for (let i = 0; i < n; i++) {
                if (!done[i] && (k < 0 || list[i].c < list[k].c)) {
                    k = i
                }
            }
        }
        done[k] = true
        res.push(list[k])
        for (const j of out[k]) {
            indeg[j]--
        }
    }
    return res
}
function label(x: number, y: number, s: string) {
    g.font = '7px "Inter", system-ui, sans-serif'
    const w = Math.ceil(g.measureText(s).width) + 8
    g.fillStyle = 'rgba(20, 24, 30, 0.85)'
    g.fillRect(Math.round(x - w / 2), Math.round(y - 10), w, 11)
    g.fillStyle = '#f1ecdd'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(s, Math.round(x), Math.round(y - 4))
}
function bubble(x: number, y: number, s: string, t: number) {
    const yy = Math.round(y + Math.sin(t * 4) * 1.5)
    g.fillStyle = '#f6efd9'
    g.strokeStyle = '#1b2b34'
    g.lineWidth = 1
    g.beginPath()
    g.rect(Math.round(x - 5) + 0.5, yy - 11.5, 10, 10)
    g.fill()
    g.stroke()
    g.fillStyle = s === '!' ? '#a3342c' : '#1f4a5e'
    g.font = 'bold 8px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(s, Math.round(x), yy - 6)
}

/** Sparkles over a tile (a spell, a gift). */
export function sparkle(x: number, y: number, c = '#ffd76a') {
    V.sparkle.push({ x, y, t: 1, c })
}
