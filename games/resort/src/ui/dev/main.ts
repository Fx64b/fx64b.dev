// Dev page for the HUDs and menus (dev-ui.html, not in the production
// build). Shows every UI state over a painted placeholder scene with data
// from the island.
//
//   window.__resortUiDev.show('title')       switch state
//   window.__resortUiDev.states              all state names
//   window.__resortUiDev.toolbar(false)      hide the state switcher
//   ?state=map&bar=0                          the same from the URL
//
// Backquote (`) cycles the states.
import { playLength } from '../../game/places'
import { createInput } from '../../input'
import { generateIsland } from '../../island'
import { ydToM } from '../../physics/units'
import type { HoleData, Vec3 } from '../../shared/hole'
import { CLUB_COUNT, PUTTER_INDEX } from '../clubs'
import { createExploreHud } from '../explore'
import { todayUtc } from '../format'
import { createHud } from '../hud'
import { createIslandMap } from '../islandMap'
import { createMinimap } from '../minimap'
import { type CardView, type HoleSummary, createScreens } from '../screens'

const STATES = [
    'explore',
    'explore-tee',
    'explore-touch',
    'hud',
    'charging',
    'flight',
    'title',
    'title-played',
    'holes',
    'pause',
    'pause-round',
    'map',
    'confirm',
    'hole-done',
    'round-result',
    'practice-done',
    'daily-result',
] as const
type DevState = (typeof STATES)[number]

const canvas = document.getElementById('view') as HTMLCanvasElement
const ui = document.getElementById('ui') as HTMLElement
const bar = document.getElementById('dev-bar') as HTMLElement

const island = generateIsland()
const hud = createHud(ui)
const minimap = createMinimap(ui)
const explore = createExploreHud(ui)
const screens = createScreens(ui)
const map = createIslandMap(island)
const input = createInput({ canvas, swingPad: hud.swingPad })

function summary(i: number): HoleSummary {
    const h = island.holes[i]
    return {
        number: h.number,
        name: h.name,
        par: h.hole.par,
        lengthM: playLength(h.hole),
    }
}

const SCORES = [4, 3, 6, 4, 5, 2, 4, 5, 4]

function card(played: number, current?: number): CardView {
    return {
        holes: island.holes.map((h) => ({ number: h.number, par: h.hole.par })),
        strokes: island.holes.map((_, i) => (i < played ? SCORES[i] : null)),
        current,
    }
}

// --- Fake golf ------------------------------------------------------------------

const CARRY_M = [215, 195, 165, 145, 120, 105, 75, 22]
const today = todayUtc()
let aimView = 0
let mapHole: HoleData | null = null
let mapBall: Vec3 = { x: 0, y: 0, z: 0 }
let mapHeading = 0
let club = 0

function setHole(i: number): void {
    const hd = island.holes[i].hole
    mapHole = hd
    mapBall = { ...hd.tee }
    mapHeading = Math.atan2(hd.pin.z - hd.tee.z, hd.pin.x - hd.tee.x)
    club = hd.par === 3 ? 4 : 0
    hud.setHoleInfo({
        number: i + 1,
        par: hd.par,
        name: island.holes[i].name,
        context: '9-hole round, +1',
    })
    hud.setStrokes(0)
    hud.setLie('tee')
    hud.setDistance(playLength(hd))
    hud.setClub(club, CARRY_M[club])
    hud.setWind(hd.conditions.windSpeed + 3.2, 0.9)
    minimap.setHole(hd)
    updateMinimap()
}

function updateMinimap(): void {
    if (!mapHole) {
        return
    }
    const aim = mapHeading + aimView
    const carry = club === PUTTER_INDEX ? 0 : CARRY_M[club]
    minimap.update({
        ball: mapBall,
        aim,
        landing:
            carry > 0
                ? {
                      x: mapBall.x + Math.cos(aim) * carry,
                      y: mapBall.y,
                      z: mapBall.z + Math.sin(aim) * carry,
                  }
                : null,
    })
}

input.on('aim', (d) => {
    aimView += d
    updateMinimap()
})
input.on('club', (dir) => {
    club = Math.max(
        0,
        Math.min(
            CLUB_COUNT - 1,
            typeof dir === 'number' ? club + dir : dir.index
        )
    )
    hud.setClub(club, CARRY_M[club])
    updateMinimap()
})

screens.on('back', () => show('title'))
screens.on('resume', () => show('explore'))
screens.on('openMap', () => show('map'))
screens.on('openHoles', () => show('holes'))
explore.onMap(() => show('map'))
explore.onMenu(() => show('pause'))
hud.onMenu(() => show('pause-round'))

// --- States ---------------------------------------------------------------------

let state: DevState = 'explore'

function show(s: DevState): void {
    state = s
    for (const b of bar.querySelectorAll('button')) {
        b.setAttribute('aria-pressed', String(b.dataset.state === s))
    }
    const golf = s === 'hud' || s === 'charging' || s === 'flight'
    const walk = s.startsWith('explore')
    hud.setVisible(golf)
    minimap.setVisible(golf)
    explore.setVisible(walk || s === 'pause' || s === 'map')
    explore.setTouch(s === 'explore-touch')
    input.setEnabled(golf)
    hud.showSkip(s === 'flight')
    hud.setPower(s === 'charging' ? 0.68 : 0, s === 'charging')
    if (golf || walk) {
        screens.hide()
    }
    const sp = island.spawn.position
    explore.setPlace(walk ? 'Harbor' : 'Resort island')
    explore.setHeading(island.spawn.heading + 0.4)
    explore.showTee(null)
    explore.showHint(s === 'explore')
    explore.setStick({ active: false, baseX: 0, baseY: 0, x: 0, y: 0 })
    switch (s) {
        case 'explore-tee':
            explore.setPlace('Hole 1 - ' + island.holes[0].name)
            explore.showTee({ ...summary(0), round: true })
            break
        case 'explore-touch':
            explore.showTee({ ...summary(3), round: false })
            explore.setStick({
                active: true,
                baseX: 110,
                baseY: window.innerHeight - 150,
                x: 0.3,
                y: -0.7,
            })
            break
        case 'hud':
            setHole(0)
            hud.showHint(true)
            break
        case 'charging':
            setHole(1)
            hud.showHint(false)
            hud.setStrokes(1)
            hud.setLie('fairway')
            hud.setDistance(ydToM(176))
            break
        case 'flight':
            setHole(3)
            hud.showHint(false)
            hud.toast('Good contact', { duration: 600000 })
            break
        case 'title':
        case 'title-played':
            screens.showTitle({
                date: today,
                daily: summary(3),
                dailyResult:
                    s === 'title-played' ? { strokes: 2, par: 3 } : null,
                best: s === 'title-played' ? { strokes: 37, par: 36 } : null,
            })
            break
        case 'holes':
            screens.showHoles(island.holes.map((_, i) => summary(i)))
            break
        case 'pause':
            screens.showPause({ mode: 'explore' })
            break
        case 'pause-round':
            screens.showPause({
                mode: 'round',
                hole: summary(4),
                card: card(4, 4),
            })
            break
        case 'map':
            map.setPlayer({ x: sp.x, z: sp.z, yaw: island.spawn.heading })
            screens.showMap(map, true)
            break
        case 'confirm':
            screens.showConfirm(
                {
                    title: 'Leave the round?',
                    text: 'Your round is lost. Scores of a round count only after hole 9.',
                    confirm: 'Leave the round',
                    cancel: 'Stay',
                },
                () => show('explore'),
                () => show('pause-round')
            )
            break
        case 'hole-done':
            screens.showHoleDone({
                hole: summary(2),
                strokes: SCORES[2],
                holed: true,
                card: card(3, 2),
                next: summary(3),
            })
            break
        case 'round-result':
            screens.showRoundResult({
                card: card(9),
                best: true,
                previousBest: 39,
            })
            break
        case 'practice-done':
            screens.showPracticeDone({
                hole: summary(5),
                strokes: 2,
                holed: true,
                putts: 1,
                penalties: 0,
            })
            break
        case 'daily-result':
            screens.showDailyResult({
                date: today,
                day: 1,
                hole: summary(3),
                strokes: 3,
                putts: 2,
                penalties: 0,
                bunkers: 1,
                official: true,
                holed: true,
            })
            break
    }
}

for (const s of STATES) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = s
    b.dataset.state = s
    b.tabIndex = -1
    b.addEventListener('pointerdown', (e) => e.preventDefault())
    b.addEventListener('click', () => show(s))
    bar.append(b)
}

window.addEventListener('keydown', (e) => {
    if (e.key === '`') {
        const i = STATES.indexOf(state)
        show(STATES[(i + 1) % STATES.length])
    }
})

// --- Placeholder scene ------------------------------------------------------------

function rand(seed: number): () => number {
    let s = seed >>> 0
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0
        return s / 4294967296
    }
}

function paint(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = canvas.clientWidth
    const hgt = canvas.clientHeight
    if (canvas.width !== Math.round(w * dpr)) {
        canvas.width = Math.round(w * dpr)
    }
    if (canvas.height !== Math.round(hgt * dpr)) {
        canvas.height = Math.round(hgt * dpr)
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
        return
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const horizon = hgt * 0.47
    const shift = -aimView * w * 0.9
    const vx = w * 0.5 + shift

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, horizon)
    sky.addColorStop(0, '#8fb7d6')
    sky.addColorStop(0.65, '#c9dbe4')
    sky.addColorStop(1, '#efe6d4')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, horizon + 2)
    const sun = ctx.createRadialGradient(
        w * 0.78 + shift * 0.2,
        horizon * 0.55,
        0,
        w * 0.78 + shift * 0.2,
        horizon * 0.55,
        w * 0.45
    )
    sun.addColorStop(0, 'rgba(255, 236, 200, 0.85)')
    sun.addColorStop(1, 'rgba(255, 236, 200, 0)')
    ctx.fillStyle = sun
    ctx.fillRect(0, 0, w, horizon + 2)

    // Far hills and tree line
    const r = rand(7)
    ctx.fillStyle = '#9fb3a3'
    ctx.beginPath()
    ctx.moveTo(0, horizon)
    for (let x = -50; x <= w + 50; x += 40) {
        ctx.lineTo(x, horizon - 16 - 12 * Math.sin((x - shift * 0.3) * 0.006))
    }
    ctx.lineTo(w, horizon)
    ctx.fill()
    ctx.fillStyle = '#56704a'
    for (let i = 0; i < 160; i++) {
        const x = ((r() * 1.6 - 0.3) * w + shift * 0.6) % (w * 1.4)
        const rr = 8 + r() * 16
        ctx.beginPath()
        ctx.arc(x, horizon - rr * 0.6, rr, 0, Math.PI * 2)
        ctx.fill()
    }

    // Ground
    const ground = ctx.createLinearGradient(0, horizon, 0, hgt)
    ground.addColorStop(0, '#93ac6c')
    ground.addColorStop(0.3, '#6f9649')
    ground.addColorStop(1, '#4c7a34')
    ctx.fillStyle = ground
    ctx.fillRect(0, horizon, w, hgt - horizon)

    // Fairway with mowing stripes
    const stripes = 14
    for (let i = 0; i < stripes; i++) {
        const t0 = i / stripes
        const t1 = (i + 1) / stripes
        const y0 = horizon + (hgt - horizon) * t0 * t0
        const y1 = horizon + (hgt - horizon) * t1 * t1
        const half0 = 14 + w * 0.42 * t0 * t0
        const half1 = 14 + w * 0.42 * t1 * t1
        const cx0 = vx + (w * 0.5 - vx) * t0 * t0
        const cx1 = vx + (w * 0.5 - vx) * t1 * t1
        ctx.fillStyle = i % 2 ? '#8ebd5c' : '#86b554'
        ctx.beginPath()
        ctx.moveTo(cx0 - half0, y0)
        ctx.lineTo(cx0 + half0, y0)
        ctx.lineTo(cx1 + half1, y1)
        ctx.lineTo(cx1 - half1, y1)
        ctx.fill()
    }

    // Green and flag
    ctx.fillStyle = '#a6d273'
    ctx.beginPath()
    ctx.ellipse(vx + 10, horizon + 6, 46, 7, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#f5f1e8'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(vx + 14, horizon + 6)
    ctx.lineTo(vx + 14, horizon - 22)
    ctx.stroke()
    ctx.fillStyle = '#c8533f'
    ctx.beginPath()
    ctx.moveTo(vx + 14.5, horizon - 22)
    ctx.lineTo(vx + 26, horizon - 18.5)
    ctx.lineTo(vx + 14.5, horizon - 15)
    ctx.fill()

    // Ball on the tee
    ctx.fillStyle = '#fbfaf6'
    ctx.beginPath()
    ctx.arc(w * 0.5, hgt * 0.86, 5, 0, Math.PI * 2)
    ctx.fill()
}

// --- Loop -----------------------------------------------------------------------

let last = performance.now()
function frame(t: number): void {
    const dt = Math.min(0.1, (t - last) / 1000)
    last = t
    input.update(dt)
    paint()
    requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// --- Entry ----------------------------------------------------------------------

const params = new URLSearchParams(location.search)
if (params.get('bar') === '0') {
    bar.hidden = true
}
const initial = params.get('state') as DevState | null
show(initial && STATES.includes(initial) ? initial : 'explore')

declare global {
    interface Window {
        __resortUiDev?: {
            states: readonly DevState[]
            show(s: DevState): void
            state(): DevState
            toolbar(v: boolean): void
            hud: typeof hud
            explore: typeof explore
            screens: typeof screens
            minimap: typeof minimap
        }
    }
}

window.__resortUiDev = {
    states: STATES,
    show,
    state: () => state,
    toolbar(v) {
        bar.hidden = !v
    },
    hud,
    explore,
    screens,
    minimap,
}
