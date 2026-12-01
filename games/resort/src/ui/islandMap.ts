// The island map: the ground types of the whole island, the coast, decks,
// buildings, the nine holes (tee to green, with their numbers), the
// landmarks and the player arrow. North is up: world -z is up on the map,
// +x is to the right.
//
// The holes and the landmarks are buttons over the canvas, so a keyboard
// can reach them; a click asks for fast travel (onTravel). The map zooms
// with its + and - buttons, the mouse wheel or two fingers, and pans with
// a drag.
import type { Vec2 } from '../shared/hole'
import {
    ISLAND_SURFACE_IDS,
    type IslandData,
    type IslandSurfaceId,
} from '../shared/island'
import { h } from './dom'

export type MapTarget =
    { kind: 'hole'; index: number } | { kind: 'landmark'; id: string }

export interface IslandMapTransform {
    width: number
    height: number
    /** CSS pixels per metre. */
    scale: number
    toMap(x: number, z: number): { x: number; y: number }
    toWorld(px: number, py: number): { x: number; z: number }
}

export interface Box {
    minX: number
    minZ: number
    maxX: number
    maxZ: number
}

/** The box around all coastlines, or `fallback` without coastlines. */
export function coastBounds(
    coastlines: readonly (readonly Vec2[])[],
    fallback: Box
): Box {
    let minX = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxZ = -Infinity
    for (const line of coastlines) {
        for (const p of line) {
            minX = Math.min(minX, p.x)
            maxX = Math.max(maxX, p.x)
            minZ = Math.min(minZ, p.z)
            maxZ = Math.max(maxZ, p.z)
        }
    }
    return minX < maxX && minZ < maxZ ? { minX, minZ, maxX, maxZ } : fallback
}

/** Fit `box` (plus a margin in metres) into width x height, north up. */
const VEHICLE_TITLES: Record<string, string> = {
    cart: 'Golf cart',
    bike: 'Rental bike',
    jetski: 'Jetski',
    plane: 'Seaplane',
}

export function createIslandMapTransform(
    box: Box,
    width: number,
    height: number,
    marginM = 60
): IslandMapTransform {
    const minX = box.minX - marginM
    const maxX = box.maxX + marginM
    const minZ = box.minZ - marginM
    const maxZ = box.maxZ + marginM
    const w = Math.max(1, width)
    const ht = Math.max(1, height)
    const scale = Math.min(w / (maxX - minX), ht / (maxZ - minZ))
    const cx = (minX + maxX) / 2
    const cz = (minZ + maxZ) / 2
    return {
        width: w,
        height: ht,
        scale,
        toMap(x, z) {
            return { x: w / 2 + (x - cx) * scale, y: ht / 2 + (z - cz) * scale }
        },
        toWorld(px, py) {
            return {
                x: cx + (px - w / 2) / scale,
                z: cz + (py - ht / 2) / scale,
            }
        },
    }
}

const SURFACE_COLORS: Record<IslandSurfaceId, string> = {
    grass: '#b0cf88',
    tee: '#bcdc90',
    fairway: '#bfe08f',
    firstCut: '#b4d68b',
    rough: '#a3c67c',
    bunker: '#f1e6c8',
    green: '#cbe9a0',
    beach: '#f1e3c0',
    rock: '#bdb3a5',
    path: '#e6d8b6',
    paved: '#ddd5c8',
    forest: '#8fb070',
    water: '#94c6da',
    sea: '#a7d3e2',
}

function hex(s: string): [number, number, number] {
    const n = parseInt(s.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function getContext(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
    try {
        return c.getContext('2d')
    } catch {
        return null
    }
}

/** A landmark this near a tee box names that hole; the hole badge shows
 *  it already, in m. */
export const TEE_LANDMARK_RANGE = 30

/** The landmarks for the map: all but those at a tee box (the numbered
 *  hole badges mark the holes). */
export function mapLandmarks(island: IslandData): IslandData['landmarks'] {
    return island.landmarks.filter(
        (l) =>
            !island.holes.some(
                (h) =>
                    Math.hypot(
                        h.teeBox.center.x - l.position.x,
                        h.teeBox.center.z - l.position.z
                    ) < TEE_LANDMARK_RANGE
            )
    )
}

/** Sea around the coast on the map, in m. */
const MAP_MARGIN = 60
/** Highest zoom of the map. */
export const MAX_ZOOM = 4
/** A pointer that moves this far (CSS px) drags; it does not click. */
const DRAG_PX = 8
/** Pixel budget of the map canvas. */
const MAX_MAP_PIXELS = 6e6

/** Rough label width in CSS px, for the label overlap test. */
function labelWidth(text: string): number {
    return text.length * 6.6 + 14
}

export interface IslandMapView {
    el: HTMLElement
    /** Draw for the current size. Call when the map shows. */
    render(): void
    /** The player arrow (yaw atan2(dz, dx)), or null to hide it. */
    setPlayer(p: { x: number; z: number; yaw: number } | null): void
    /** The parked golf carts: a small icon for each. */
    setCarts(carts: readonly { x: number; z: number }[]): void
    /** The parked vehicles of every kind: an icon for each ('cart', 'bike',
     *  'jetski', 'plane'). It takes the place of setCarts. */
    setVehicles(list: readonly { kind: string; x: number; z: number }[]): void
    /** Travel on or off (off: the buttons only show the names). */
    setTravel(on: boolean): void
    onTravel(cb: (t: MapTarget) => void): () => void
    /** The transform of the last render (for tests). */
    transform(): IslandMapTransform | null
    /** The zoom factor, 1 = the whole island. */
    zoom(): number
    dispose(): void
}

export function createIslandMap(island: IslandData): IslandMapView {
    const canvas = h('canvas', {
        class: 'rs-map-canvas',
        'aria-hidden': 'true',
    })
    const layer = h('div', { class: 'rs-map-layer' })
    const arrow = h('div', {
        class: 'rs-map-player',
        role: 'img',
        'aria-label': 'You are here',
        hidden: true,
    })
    const cartLayer = h('div', {
        class: 'rs-map-carts',
        'aria-hidden': 'true',
    })
    const stage = h(
        'div',
        { class: 'rs-map-stage' },
        canvas,
        cartLayer,
        layer,
        arrow
    )
    const zoomIn = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-map-zoom-btn',
            'aria-label': 'Zoom in',
        },
        '+'
    )
    const zoomOut = h(
        'button',
        {
            type: 'button',
            class: 'fw-panel rs-map-zoom-btn',
            'aria-label': 'Zoom out',
        },
        '\u2212'
    )
    const el = h(
        'div',
        { class: 'rs-map' },
        stage,
        h('div', { class: 'rs-map-zoom' }, zoomIn, zoomOut)
    )
    const box = coastBounds(island.coastlines, island.bounds)
    el.style.aspectRatio = `${box.maxX - box.minX + 2 * MAP_MARGIN} / ${box.maxZ - box.minZ + 2 * MAP_MARGIN}`
    let zoom = 1
    let panX = 0
    let panY = 0
    const cbs = new Set<(t: MapTarget) => void>()
    let tf: IslandMapTransform | null = null
    let player: { x: number; z: number; yaw: number } | null = null
    let carts: { kind: string; x: number; z: number }[] = []
    let travel = true
    let lastKey = ''

    function fire(t: MapTarget): void {
        if (!travel) {
            return
        }
        for (const cb of [...cbs]) {
            cb(t)
        }
    }

    function size(): { w: number; h: number } {
        const w = el.clientWidth
        const ht = el.clientHeight
        return w > 0 && ht > 0 ? { w, h: ht } : { w: 360, h: 480 }
    }

    function drawGround(ctx: CanvasRenderingContext2D, W: number, H: number) {
        const t = tf!
        const sg = island.surfaces
        const palette = ISLAND_SURFACE_IDS.map((id) => hex(SURFACE_COLORS[id]))
        const sea = hex(SURFACE_COLORS.sea)
        const img = ctx.createImageData(W, H)
        const px = img.data
        const inv = 1 / sg.cellSize
        const k = W / t.width
        // The map is not turned: x follows i and z follows j.
        const o = t.toWorld(0.5 / k, 0.5 / k)
        const step = 1 / (k * t.scale)
        for (let j = 0; j < H; j++) {
            const r = Math.floor((o.z + j * step - sg.originZ) * inv)
            for (let i = 0; i < W; i++) {
                const c = Math.floor((o.x + i * step - sg.originX) * inv)
                let col = sea
                if (c >= 0 && r >= 0 && c < sg.cols && r < sg.rows) {
                    col = palette[sg.data[r * sg.cols + c]] ?? sea
                }
                const p = (j * W + i) * 4
                px[p] = col[0]
                px[p + 1] = col[1]
                px[p + 2] = col[2]
                px[p + 3] = 255
            }
        }
        ctx.putImageData(img, 0, 0)
    }

    function drawLines(ctx: CanvasRenderingContext2D, k: number): void {
        const t = tf!
        ctx.setTransform(k, 0, 0, k, 0, 0)
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        // Coast: a soft line between sand and sea.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
        ctx.lineWidth = 1.2
        for (const line of island.coastlines) {
            ctx.beginPath()
            line.forEach((p, i) => {
                const m = t.toMap(p.x, p.z)
                if (i === 0) {
                    ctx.moveTo(m.x, m.y)
                } else {
                    ctx.lineTo(m.x, m.y)
                }
            })
            ctx.closePath()
            ctx.stroke()
        }
        // Decks: piers, bridges and boardwalks.
        ctx.strokeStyle = '#a07a52'
        for (const d of island.decks) {
            ctx.lineWidth = Math.max(1.2, d.width * t.scale)
            ctx.beginPath()
            d.points.forEach((p, i) => {
                const m = t.toMap(p.x, p.z)
                if (i === 0) {
                    ctx.moveTo(m.x, m.y)
                } else {
                    ctx.lineTo(m.x, m.y)
                }
            })
            ctx.stroke()
        }
        // Buildings: small rotated boxes.
        ctx.fillStyle = '#c9b49a'
        ctx.strokeStyle = 'rgba(80, 60, 40, 0.35)'
        ctx.lineWidth = 0.6
        for (const b of island.buildings) {
            const m = t.toMap(b.x, b.z)
            ctx.save()
            ctx.translate(m.x, m.y)
            // The map has z down like the world, so the turn is the same
            // as Object3D.rotation.y seen from above: -rotation.
            ctx.rotate(-b.rotation)
            const w = Math.max(1.6, b.width * t.scale)
            const d = Math.max(1.6, b.depth * t.scale)
            ctx.fillRect(-w / 2, -d / 2, w, d)
            ctx.strokeRect(-w / 2, -d / 2, w, d)
            ctx.restore()
        }
        // Holes: tee to green along the centre line.
        for (const hole of island.holes) {
            const hd = hole.hole
            const pts: Vec2[] = [hd.tee, ...hd.centerline, hd.pin]
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
            ctx.lineWidth = 1.6
            ctx.setLineDash([3, 3])
            ctx.beginPath()
            pts.forEach((p, i) => {
                const m = t.toMap(p.x, p.z)
                if (i === 0) {
                    ctx.moveTo(m.x, m.y)
                } else {
                    ctx.lineTo(m.x, m.y)
                }
            })
            ctx.stroke()
            ctx.setLineDash([])
            const pin = t.toMap(hd.pin.x, hd.pin.z)
            ctx.fillStyle = '#c8533f'
            ctx.beginPath()
            ctx.moveTo(pin.x, pin.y)
            ctx.lineTo(pin.x, pin.y - 9)
            ctx.lineTo(pin.x + 6, pin.y - 7)
            ctx.lineTo(pin.x + 0.8, pin.y - 5)
            ctx.closePath()
            ctx.fill()
            ctx.strokeStyle = '#fbf8f1'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(pin.x, pin.y)
            ctx.lineTo(pin.x, pin.y - 9)
            ctx.stroke()
        }
    }

    function buildButtons(): void {
        const t = tf!
        // Labels are drawn at their screen size, whatever the zoom.
        const k = 1 / zoom
        layer.replaceChildren()
        // Holes first: they are what most players look for.
        island.holes.forEach((hole, index) => {
            const m = t.toMap(hole.teeBox.center.x, hole.teeBox.center.z)
            const b = h(
                'button',
                {
                    type: 'button',
                    class: 'rs-map-hole',
                    style: `left:${m.x.toFixed(1)}px;top:${m.y.toFixed(1)}px`,
                    'data-hole': hole.number,
                    'aria-label': `Hole ${hole.number}, ${hole.name}, par ${hole.hole.par}`,
                    title: `Hole ${hole.number} - ${hole.name}`,
                },
                String(hole.number)
            )
            b.addEventListener('click', () => fire({ kind: 'hole', index }))
            layer.append(b)
        })
        // Landmarks: a dot and a label. A label that would cover another
        // one is left out (the dot keeps its name for screen readers).
        const placed: { x0: number; y0: number; x1: number; y1: number }[] = []
        for (const l of mapLandmarks(island)) {
            const m = t.toMap(l.position.x, l.position.z)
            const w = labelWidth(l.name) * k
            const r = {
                x0: m.x - w / 2,
                y0: m.y + 4 * k,
                x1: m.x + w / 2,
                y1: m.y + 22 * k,
            }
            const free =
                r.x0 > 0 &&
                r.x1 < t.width &&
                r.y1 < t.height &&
                placed.every(
                    (q) =>
                        r.x1 < q.x0 || r.x0 > q.x1 || r.y1 < q.y0 || r.y0 > q.y1
                )
            if (free) {
                placed.push(r)
            }
            const b = h(
                'button',
                {
                    type: 'button',
                    class: 'rs-map-mark',
                    style: `left:${m.x.toFixed(1)}px;top:${m.y.toFixed(1)}px`,
                    'data-landmark': l.id,
                    'aria-label': l.name,
                    title: l.name,
                },
                h('span', { class: 'rs-map-dot', 'aria-hidden': 'true' }),
                free
                    ? h(
                          'span',
                          { class: 'rs-map-label', 'aria-hidden': 'true' },
                          l.name
                      )
                    : null
            )
            b.addEventListener('click', () =>
                fire({ kind: 'landmark', id: l.id })
            )
            layer.append(b)
        }
        applyTravel()
    }

    function applyTravel(): void {
        el.toggleAttribute('data-view-only', !travel)
        for (const b of layer.querySelectorAll('button')) {
            b.setAttribute('aria-disabled', String(!travel))
        }
    }

    function placePlayer(): void {
        if (!player || !tf) {
            arrow.hidden = true
            return
        }
        const m = tf.toMap(player.x, player.z)
        arrow.hidden = false
        // The arrow points up (north) at 0 deg; yaw -pi/2 is north.
        const deg = ((player.yaw + Math.PI / 2) * 180) / Math.PI
        arrow.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) rotate(${deg.toFixed(1)}deg) scale(${(1 / zoom).toFixed(3)})`
    }

    function placeCarts(): void {
        const t = tf
        cartLayer.replaceChildren()
        if (!t) {
            return
        }
        for (const c of carts) {
            const m = t.toMap(c.x, c.z)
            cartLayer.append(
                h('span', {
                    class:
                        c.kind === 'cart'
                            ? 'rs-map-cart'
                            : `rs-map-cart rs-map-vehicle rs-map-${c.kind}`,
                    title: VEHICLE_TITLES[c.kind] ?? null,
                    style: `transform:translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) scale(${(1 / zoom).toFixed(3)})`,
                })
            )
        }
    }

    // --- Zoom and pan --------------------------------------------------------

    function applyView(): void {
        const t = tf
        if (!t) {
            return
        }
        // The stage always covers the view.
        panX = Math.min(0, Math.max(t.width - t.width * zoom, panX))
        panY = Math.min(0, Math.max(t.height - t.height * zoom, panY))
        stage.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoom})`
        stage.style.setProperty('--rs-map-k', String(1 / zoom))
        zoomIn.disabled = zoom >= MAX_ZOOM
        zoomOut.disabled = zoom <= 1
    }

    /** Zoom to `z`, with the point (cx, cy) of the view kept in place. */
    function zoomAt(z: number, cx: number, cy: number): void {
        const next = Math.min(MAX_ZOOM, Math.max(1, z))
        if (next === zoom) {
            return
        }
        const sx = (cx - panX) / zoom
        const sy = (cy - panY) / zoom
        zoom = next
        panX = cx - sx * zoom
        panY = cy - sy * zoom
        applyView()
        if (tf) {
            buildButtons()
            applyView()
        }
        placePlayer()
        placeCarts()
    }

    function centre(): { x: number; y: number } {
        return { x: (tf?.width ?? 0) / 2, y: (tf?.height ?? 0) / 2 }
    }

    zoomIn.addEventListener('click', () => {
        const c = centre()
        zoomAt(zoom * 1.6, c.x, c.y)
    })
    zoomOut.addEventListener('click', () => {
        const c = centre()
        zoomAt(zoom / 1.6, c.x, c.y)
    })

    function local(e: { clientX: number; clientY: number }) {
        const r = el.getBoundingClientRect()
        return { x: e.clientX - r.left, y: e.clientY - r.top }
    }

    el.addEventListener(
        'wheel',
        (e) => {
            e.preventDefault()
            const p = local(e)
            zoomAt(zoom * (e.deltaY < 0 ? 1.25 : 0.8), p.x, p.y)
        },
        { passive: false }
    )

    // Drag to pan, two fingers to zoom. A drag is not a click.
    const pointers = new Map<number, { x: number; y: number }>()
    let moved = 0
    let pinch = 0
    el.addEventListener('pointerdown', (e) => {
        if ((e.target as Element).closest('.rs-map-zoom')) {
            return
        }
        pointers.set(e.pointerId, local(e))
        if (pointers.size === 1) {
            moved = 0
        }
        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()]
            pinch = Math.hypot(a.x - b.x, a.y - b.y)
        }
    })
    el.addEventListener('pointermove', (e) => {
        const last = pointers.get(e.pointerId)
        if (!last) {
            return
        }
        const p = local(e)
        if (pointers.size >= 2) {
            pointers.set(e.pointerId, p)
            const [a, b] = [...pointers.values()]
            const d = Math.hypot(a.x - b.x, a.y - b.y)
            if (pinch > 0 && d > 0) {
                zoomAt(zoom * (d / pinch), (a.x + b.x) / 2, (a.y + b.y) / 2)
            }
            pinch = d
            moved += 10
            return
        }
        moved += Math.abs(p.x - last.x) + Math.abs(p.y - last.y)
        pointers.set(e.pointerId, p)
        if (moved > DRAG_PX && zoom > 1) {
            try {
                el.setPointerCapture?.(e.pointerId)
            } catch {
                // The pointer may be gone.
            }
            panX += p.x - last.x
            panY += p.y - last.y
            applyView()
        }
    })
    const up = (e: PointerEvent) => {
        pointers.delete(e.pointerId)
        pinch = 0
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    // A drag or a pinch ends with a click on a button below: ignore it.
    el.addEventListener(
        'click',
        (e) => {
            if (
                moved > DRAG_PX &&
                !(e.target as Element).closest('.rs-map-zoom')
            ) {
                e.stopPropagation()
                e.preventDefault()
            }
            moved = 0
        },
        true
    )

    function render(): void {
        const { w, h: ht } = size()
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
        const key = `${w}x${ht}@${dpr}`
        if (key !== lastKey) {
            lastKey = key
            tf = createIslandMapTransform(box, w, ht, MAP_MARGIN)
            zoom = 1
            panX = 0
            panY = 0
            // Extra resolution for the zoom, within a pixel budget.
            const res = Math.min(
                dpr * 2,
                Math.sqrt(MAX_MAP_PIXELS / Math.max(1, w * ht))
            )
            const scale = Math.max(1, res)
            canvas.width = Math.round(w * scale)
            canvas.height = Math.round(ht * scale)
            canvas.style.width = `${w}px`
            canvas.style.height = `${ht}px`
            const ctx = getContext(canvas)
            if (ctx) {
                drawGround(ctx, canvas.width, canvas.height)
                drawLines(ctx, canvas.width / w)
            }
            buildButtons()
            applyView()
        }
        placePlayer()
        placeCarts()
    }

    const onResize = () => {
        if (el.isConnected && el.clientWidth > 0) {
            render()
        }
    }
    window.addEventListener('resize', onResize)

    return {
        el,
        render,
        setPlayer(p) {
            player = p ? { ...p } : null
            placePlayer()
        },
        setCarts(list) {
            carts = list.map((c) => ({ kind: 'cart', x: c.x, z: c.z }))
            placeCarts()
        },
        setVehicles(list) {
            carts = list.map((c) => ({ kind: c.kind, x: c.x, z: c.z }))
            placeCarts()
        },
        setTravel(on) {
            travel = on
            applyTravel()
        },
        onTravel(cb) {
            cbs.add(cb)
            return () => {
                cbs.delete(cb)
            }
        },
        transform: () => tf,
        zoom: () => zoom,
        dispose() {
            window.removeEventListener('resize', onResize)
            cbs.clear()
            el.remove()
        },
    }
}
