// Walking on the island (explore mode): the physics of a first-person
// walker. No DOM and no rendering, so it is fully testable.
//
// - The ground comes from IslandGround.walkHeight. null means "cannot go
//   there": the walker slides along that edge, it does not stop dead.
// - A step up is limited (MAX_STEP plus a slope part), so the walker does
//   not climb cliffs. A step down is always possible.
// - Buildings (rotated boxes) and tree trunks (circles) push the walker
//   out. A spatial grid keeps the obstacle test cheap.
// - The eye height follows the ground with a smooth filter, so the view
//   does not jitter on the corners of the terrain grid or on deck steps.
//
// The step function does not allocate. Headings are atan2(dz, dx), as in
// the rest of the game; the right of a heading (fx, fz) is (-fz, fx).
import type { IslandGround } from '../island'
import type { Tree, Vec3 } from '../shared/hole'
import type { Building, IslandData, TeeBox } from '../shared/island'

/** Eye height above the feet, in m. */
export const EYE_HEIGHT = 1.7
/** Walk and run speed, in m/s. */
export const WALK_SPEED = 1.8
export const RUN_SPEED = 6
/** Radius of the walker for obstacles, in m. */
export const WALKER_RADIUS = 0.35
/** Highest step up that the walker climbs at once, in m. */
export const MAX_STEP = 0.5
/** A climb may also be this many metres per metre of move (a steep path). */
export const MAX_CLIMB_SLOPE = 1.1
/** Pitch limit, in rad (up and down). */
export const MAX_PITCH = 1.25

/** Time constant of the speed change, in s. */
const SPEED_TAU = 0.12
/** Stiffness of the eye height spring (critically damped), in rad/s. A
 *  step of the ground starts the eye slowly, so it never jumps. */
const EYE_OMEGA = 16
/** The eye stays within this band around EYE_HEIGHT above the feet. */
const EYE_BAND_LOW = 0.5
const EYE_BAND_HIGH = 0.6
/** Head bob amplitude at walk and at run speed, in m. */
const BOB_WALK = 0.012
const BOB_RUN = 0.024
/** Turn angles that the slide tries, in rad (about 22, 45, 67, 85 deg). */
const SLIDE_ANGLES = [0.39, 0.79, 1.17, 1.48]
/** Cell size of the obstacle grid, in m. */
const GRID_CELL = 16

/** Trunk radius as a part of the tree height, by kind (as the physics). */
const TRUNK_SHARE: Record<Tree['kind'], number> = {
    broadleaf: 0.065,
    birch: 0.05,
    pine: 0.075,
    palm: 0.03,
}

/** Trunk radius of a tree for walking, in m. */
export function trunkRadius(t: Tree): number {
    const r = (TRUNK_SHARE[t.kind] ?? 0.05) * t.height
    return Math.min(0.7, Math.max(0.1, r))
}

/** Buildings that a walker cannot go through. A pavilion is an open roof
 *  on posts, so the walker can go under it. */
export function isSolidBuilding(b: Building): boolean {
    return b.kind !== 'pavilion'
}

// --- Obstacles ----------------------------------------------------------------

/**
 * The obstacles of the island in a uniform grid. Circles are tree trunks,
 * boxes are building footprints. Built once; the queries do not allocate.
 */
export interface Obstacles {
    /** Push the point (in `out`) out of all obstacles near it. */
    pushOut(x: number, z: number, radius: number, out: MutablePoint): void
    /** True when a circle at (x, z) touches an obstacle. */
    hits(x: number, z: number, radius: number): boolean
    readonly circleCount: number
    readonly boxCount: number
}

export interface MutablePoint {
    x: number
    z: number
}

export function createObstacles(
    trees: readonly Tree[],
    buildings: readonly Building[],
    bounds: IslandData['bounds']
): Obstacles {
    // Circles: x, z, r. Boxes: x, z, cos, sin, half width, half depth.
    const circles = new Float64Array(trees.length * 3)
    trees.forEach((t, i) => {
        circles[i * 3] = t.x
        circles[i * 3 + 1] = t.z
        circles[i * 3 + 2] = trunkRadius(t)
    })
    const solid = buildings.filter(isSolidBuilding)
    const boxes = new Float64Array(solid.length * 6)
    solid.forEach((b, i) => {
        boxes[i * 6] = b.x
        boxes[i * 6 + 1] = b.z
        boxes[i * 6 + 2] = Math.cos(b.rotation)
        boxes[i * 6 + 3] = Math.sin(b.rotation)
        boxes[i * 6 + 4] = b.width / 2
        boxes[i * 6 + 5] = b.depth / 2
    })

    const ox = bounds.minX
    const oz = bounds.minZ
    const cols = Math.max(1, Math.ceil((bounds.maxX - ox) / GRID_CELL))
    const rows = Math.max(1, Math.ceil((bounds.maxZ - oz) / GRID_CELL))
    const colOf = (x: number) =>
        Math.min(cols - 1, Math.max(0, Math.floor((x - ox) / GRID_CELL)))
    const rowOf = (z: number) =>
        Math.min(rows - 1, Math.max(0, Math.floor((z - oz) / GRID_CELL)))

    // Each obstacle goes into every cell that its bounding square touches.
    // Item codes: a circle is its index, a box is -1 - its index.
    const spans: [code: number, r: number][] = []
    for (let i = 0; i < trees.length; i++) {
        spans.push([i, circles[i * 3 + 2]])
    }
    for (let i = 0; i < solid.length; i++) {
        const b = solid[i]
        spans.push([-1 - i, Math.hypot(b.width, b.depth) / 2])
    }
    const centre = (code: number): [number, number] =>
        code >= 0
            ? [circles[code * 3], circles[code * 3 + 1]]
            : [boxes[(-1 - code) * 6], boxes[(-1 - code) * 6 + 1]]
    const counts = new Int32Array(cols * rows + 1)
    const visit = (code: number, r: number, fn: (cell: number) => void) => {
        const [x, z] = centre(code)
        const c0 = colOf(x - r)
        const c1 = colOf(x + r)
        const r0 = rowOf(z - r)
        const r1 = rowOf(z + r)
        for (let rr = r0; rr <= r1; rr++) {
            for (let c = c0; c <= c1; c++) {
                fn(rr * cols + c)
            }
        }
    }
    for (const [code, r] of spans) {
        visit(code, r, (cell) => counts[cell + 1]++)
    }
    const start = new Int32Array(cols * rows + 1)
    for (let i = 1; i < start.length; i++) {
        start[i] = start[i - 1] + counts[i]
    }
    const items = new Int32Array(start[start.length - 1])
    const fill = start.slice(0, cols * rows)
    for (const [code, r] of spans) {
        visit(code, r, (cell) => {
            items[fill[cell]++] = code
        })
    }

    /** Push (p) out of one obstacle. Returns true if it moved. */
    function pushItem(code: number, p: MutablePoint, radius: number): boolean {
        if (code >= 0) {
            const k = code * 3
            const dx = p.x - circles[k]
            const dz = p.z - circles[k + 1]
            const min = circles[k + 2] + radius
            const d2 = dx * dx + dz * dz
            if (d2 >= min * min) {
                return false
            }
            const d = Math.sqrt(d2)
            if (d < 1e-6) {
                p.x = circles[k] + min
                return true
            }
            const f = min / d
            p.x = circles[k] + dx * f
            p.z = circles[k + 1] + dz * f
            return true
        }
        const k = (-1 - code) * 6
        const bx = boxes[k]
        const bz = boxes[k + 1]
        const c = boxes[k + 2]
        const s = boxes[k + 3]
        const hw = boxes[k + 4]
        const hd = boxes[k + 5]
        // World to local (inverse of a rotation about y by the angle, as
        // Object3D.rotation.y): lx = dx c - dz s, lz = dx s + dz c.
        const dx = p.x - bx
        const dz = p.z - bz
        const lx = dx * c - dz * s
        const lz = dx * s + dz * c
        const qx = lx < -hw ? -hw : lx > hw ? hw : lx
        const qz = lz < -hd ? -hd : lz > hd ? hd : lz
        let nx: number
        let nz: number
        if (qx === lx && qz === lz) {
            // Inside: out by the nearest side.
            const px = hw - Math.abs(lx)
            const pz = hd - Math.abs(lz)
            if (px < pz) {
                nx = (lx < 0 ? -hw - radius : hw + radius) - lx
                nz = 0
            } else {
                nx = 0
                nz = (lz < 0 ? -hd - radius : hd + radius) - lz
            }
        } else {
            const ex = lx - qx
            const ez = lz - qz
            const d2 = ex * ex + ez * ez
            if (d2 >= radius * radius) {
                return false
            }
            const d = Math.sqrt(d2)
            const f = (radius - d) / d
            nx = ex * f
            nz = ez * f
        }
        // Local to world: wx = lx c + lz s, wz = -lx s + lz c.
        p.x += nx * c + nz * s
        p.z += -nx * s + nz * c
        return true
    }

    function forNear(
        x: number,
        z: number,
        radius: number,
        fn: (code: number) => boolean
    ): boolean {
        const c0 = colOf(x - radius)
        const c1 = colOf(x + radius)
        const r0 = rowOf(z - radius)
        const r1 = rowOf(z + radius)
        for (let rr = r0; rr <= r1; rr++) {
            for (let c = c0; c <= c1; c++) {
                const cell = rr * cols + c
                for (let i = start[cell]; i < start[cell + 1]; i++) {
                    if (fn(items[i])) {
                        return true
                    }
                }
            }
        }
        return false
    }

    const probe: MutablePoint = { x: 0, z: 0 }
    let pushRadius = 0
    let pushTarget: MutablePoint = probe
    const pushFn = (code: number): boolean => {
        pushItem(code, pushTarget, pushRadius)
        return false
    }
    const hitFn = (code: number): boolean => {
        const x = probe.x
        const z = probe.z
        const moved = pushItem(code, probe, pushRadius)
        probe.x = x
        probe.z = z
        return moved
    }

    return {
        circleCount: trees.length,
        boxCount: solid.length,
        pushOut(x, z, radius, out) {
            out.x = x
            out.z = z
            pushRadius = radius
            pushTarget = out
            // Two passes: a push out of one obstacle can end in the next.
            forNear(out.x, out.z, radius, pushFn)
            forNear(out.x, out.z, radius, pushFn)
        },
        hits(x, z, radius) {
            probe.x = x
            probe.z = z
            pushRadius = radius
            return forNear(x, z, radius, hitFn)
        },
    }
}

// --- Walker -----------------------------------------------------------------------

/** What the controls ask for in one frame. */
export interface WalkIntent {
    /** Forward (+1) and back (-1), and right (+1) and left (-1), each -1..1.
     *  The length of (forward, right) is clamped to 1. */
    forward: number
    right: number
    run: boolean
    /** Turn and look change since the last frame, in rad. Positive yaw turns
     *  to the right; positive pitch looks up. */
    yaw: number
    pitch: number
}

export interface WalkState {
    /** Feet position (y is the walk height under the feet). */
    readonly x: number
    readonly y: number
    readonly z: number
    /** View heading atan2(dz, dx) and pitch, in rad. */
    readonly yaw: number
    readonly pitch: number
    /** Horizontal speed over the ground, in m/s. */
    readonly speed: number
    /** Counts the footsteps; a change means a new step. */
    readonly steps: number
    /** True when the last move was blocked or turned to slide. */
    readonly blocked: boolean
}

export interface Walker {
    readonly state: WalkState
    /** The smoothed eye position. The same object every frame. */
    readonly eye: Vec3
    /** Move by one frame. Does not allocate. */
    step(dt: number, intent: WalkIntent): void
    /** Put the walker at (x, z), on a walkable spot near it. */
    teleport(x: number, z: number, yaw: number, pitch?: number): void
    /** Stop at once (for example when a menu opens). */
    halt(): void
}

export interface WalkWorld {
    ground: Pick<IslandGround, 'walkHeight'>
    obstacles: Obstacles
    bounds: IslandData['bounds']
}

export function createWalkWorld(
    island: IslandData,
    ground: Pick<IslandGround, 'walkHeight'>
): WalkWorld {
    return {
        ground,
        obstacles: createObstacles(
            island.trees,
            island.buildings,
            island.bounds
        ),
        bounds: island.bounds,
    }
}

/**
 * The nearest spot to (x, z) where a walker can stand: walkable and clear
 * of obstacles. It searches rings out to `maxRadius`. null if none.
 */
export function findStandingSpot(
    world: WalkWorld,
    x: number,
    z: number,
    maxRadius = 60
): { x: number; z: number; y: number } | null {
    const ok = (px: number, pz: number) => {
        const h = world.ground.walkHeight(px, pz)
        if (h === null || world.obstacles.hits(px, pz, WALKER_RADIUS)) {
            return null
        }
        return { x: px, z: pz, y: h }
    }
    const at = ok(x, z)
    if (at) {
        return at
    }
    for (let r = 1; r <= maxRadius; r += r < 8 ? 1 : 3) {
        const n = Math.max(8, Math.round(r * 2))
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2
            const p = ok(x + Math.cos(a) * r, z + Math.sin(a) * r)
            if (p) {
                return p
            }
        }
    }
    return null
}

function wrapAngle(a: number): number {
    const t = Math.PI * 2
    return a - t * Math.floor((a + Math.PI) / t)
}

export function createWalker(
    world: WalkWorld,
    start: { x: number; z: number; yaw: number }
): Walker {
    const { ground, obstacles } = world
    let x = start.x
    let z = start.z
    let feet = 0
    let yaw = wrapAngle(start.yaw)
    let pitch = 0
    let vx = 0
    let vz = 0
    let speed = 0
    let steps = 0
    let stride = 0
    let bobPhase = 0
    /** Smoothed eye height (without the bob) and its speed. */
    let eyeY = 0
    let eyeV = 0
    let blocked = false
    /** Side of the last slide: +1, -1 or 0. */
    let slideSide = 0
    const eye: Vec3 = { x, y: 0, z }
    const pushed: MutablePoint = { x: 0, z: 0 }

    const state = {
        get x() {
            return x
        },
        get y() {
            return feet
        },
        get z() {
            return z
        },
        get yaw() {
            return yaw
        },
        get pitch() {
            return pitch
        },
        get speed() {
            return speed
        },
        get steps() {
            return steps
        },
        get blocked() {
            return blocked
        },
    }

    /** Walk height at (nx, nz) from the current spot, or NaN if the walker
     *  cannot step there. */
    function stepHeight(nx: number, nz: number, dist: number): number {
        const h = ground.walkHeight(nx, nz)
        if (h === null) {
            return NaN
        }
        if (h - feet > MAX_STEP + MAX_CLIMB_SLOPE * dist) {
            return NaN
        }
        return h
    }

    /** Move by (dx, dz) with the slide. Returns the new height, or NaN. */
    function moveBy(dx: number, dz: number): number {
        const len = Math.hypot(dx, dz)
        const direct = stepHeight(x + dx, z + dz, len)
        if (direct === direct) {
            x += dx
            z += dz
            slideSide = 0
            return direct
        }
        // Blocked: try directions turned to the sides, shorter by the cosine
        // of the turn, so the walker slides along the edge. The last side
        // goes first, so a slide does not flip from side to side.
        const first = slideSide === 0 ? 1 : slideSide
        for (let i = 0; i < SLIDE_ANGLES.length; i++) {
            const a = SLIDE_ANGLES[i]
            const k = Math.cos(a)
            for (let j = 0; j < 2; j++) {
                const side = j === 0 ? first : -first
                const c = Math.cos(a * side)
                const s = Math.sin(a * side)
                const sx = (dx * c - dz * s) * k
                const sz = (dx * s + dz * c) * k
                const h = stepHeight(x + sx, z + sz, len * k)
                if (h === h) {
                    x += sx
                    z += sz
                    slideSide = side
                    return h
                }
            }
        }
        slideSide = 0
        return NaN
    }

    function settle(): void {
        const h = ground.walkHeight(x, z)
        if (h !== null) {
            feet = h
        }
    }

    function snapEye(): void {
        eyeY = feet + EYE_HEIGHT
        eyeV = 0
        eye.x = x
        eye.y = eyeY
        eye.z = z
    }

    function teleport(nx: number, nz: number, nyaw: number, npitch = 0) {
        const spot = findStandingSpot(world, nx, nz)
        x = spot ? spot.x : nx
        z = spot ? spot.z : nz
        feet = spot ? spot.y : (ground.walkHeight(nx, nz) ?? 0)
        yaw = wrapAngle(nyaw)
        pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, npitch))
        vx = 0
        vz = 0
        speed = 0
        stride = 0
        slideSide = 0
        blocked = false
        snapEye()
    }

    function step(dt: number, intent: WalkIntent): void {
        if (!(dt > 0)) {
            return
        }
        const d = Math.min(dt, 0.1)
        yaw = wrapAngle(yaw + intent.yaw)
        pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch + intent.pitch))

        // Wanted velocity in world axes.
        let f = intent.forward
        let r = intent.right
        const m = Math.hypot(f, r)
        if (m > 1) {
            f /= m
            r /= m
        }
        const top = intent.run ? RUN_SPEED : WALK_SPEED
        const fx = Math.cos(yaw)
        const fz = Math.sin(yaw)
        const wantX = (fx * f - fz * r) * top
        const wantZ = (fz * f + fx * r) * top
        const k = 1 - Math.exp(-d / SPEED_TAU)
        vx += (wantX - vx) * k
        vz += (wantZ - vz) * k
        if (Math.abs(vx) < 1e-3 && Math.abs(vz) < 1e-3 && m === 0) {
            vx = 0
            vz = 0
        }

        const ox = x
        const oz = z
        blocked = false
        if (vx !== 0 || vz !== 0) {
            let h = moveBy(vx * d, vz * d)
            blocked = h !== h || slideSide !== 0
            if (h === h) {
                // Push out of trunks and walls. If that ends on ground
                // where the walker cannot stand, stay where it was.
                obstacles.pushOut(x, z, WALKER_RADIUS, pushed)
                if (pushed.x !== x || pushed.z !== z) {
                    const ph = stepHeight(
                        pushed.x,
                        pushed.z,
                        Math.hypot(pushed.x - ox, pushed.z - oz)
                    )
                    if (ph === ph) {
                        x = pushed.x
                        z = pushed.z
                        h = ph
                    } else {
                        x = ox
                        z = oz
                        h = feet
                    }
                    blocked = true
                }
                feet = h
            }
        } else {
            settle()
        }

        // The real speed over the ground (a blocked walker stands still).
        const moved = Math.hypot(x - ox, z - oz)
        speed = moved / d
        if (blocked) {
            // Lose the part of the velocity that went into the obstacle.
            const sx = (x - ox) / d
            const sz = (z - oz) / d
            vx = sx
            vz = sz
        }

        // Footsteps: one per stride, which grows with the speed.
        if (moved > 0) {
            stride += moved
            const len = 0.62 + 0.16 * speed
            if (stride >= len) {
                stride -= len
                steps++
            }
            bobPhase = (stride / len) * Math.PI * 2
        } else {
            stride = 0
            bobPhase = 0
        }

        // Smooth eye height: an exact step of a critically damped spring,
        // held in a band around the real eye height.
        const target = feet + EYE_HEIGHT
        const off = eyeY - target
        const decay = Math.exp(-EYE_OMEGA * d)
        const t = (eyeV + EYE_OMEGA * off) * d
        eyeV = (eyeV - EYE_OMEGA * t) * decay
        eyeY = target + (off + t) * decay
        if (eyeY < target - EYE_BAND_LOW) {
            eyeY = target - EYE_BAND_LOW
            eyeV = Math.max(0, eyeV)
        } else if (eyeY > target + EYE_BAND_HIGH) {
            eyeY = target + EYE_BAND_HIGH
            eyeV = Math.min(0, eyeV)
        }
        eye.y = eyeY
        eye.x = x
        eye.z = z
        if (speed > 0.2) {
            const run = Math.min(1, Math.max(0, (speed - WALK_SPEED) / 4))
            const amp =
                (BOB_WALK + (BOB_RUN - BOB_WALK) * run) *
                Math.min(1, speed / WALK_SPEED)
            // Two bob cycles per stride (one per foot), always down first.
            eye.y -= amp * (0.5 - 0.5 * Math.cos(bobPhase * 2))
        }
    }

    teleport(start.x, start.z, start.yaw)

    return {
        state,
        eye,
        step,
        teleport,
        halt() {
            vx = 0
            vz = 0
            speed = 0
        },
    }
}

// --- Tee boxes ----------------------------------------------------------------------

/** True when (x, z) is inside the tee box, grown by `margin` on all sides. */
export function inTeeBox(
    box: TeeBox,
    x: number,
    z: number,
    margin = 0
): boolean {
    const dx = x - box.center.x
    const dz = z - box.center.z
    const c = Math.cos(box.heading)
    const s = Math.sin(box.heading)
    const along = dx * c + dz * s
    const across = -dx * s + dz * c
    return (
        Math.abs(along) <= box.halfDepth + margin &&
        Math.abs(across) <= box.halfWidth + margin
    )
}

/** Index into holes of the tee box at (x, z), or -1. */
export function teeBoxAt(
    holes: readonly { teeBox: TeeBox }[],
    x: number,
    z: number,
    margin = 0
): number {
    for (let i = 0; i < holes.length; i++) {
        if (inTeeBox(holes[i].teeBox, x, z, margin)) {
            return i
        }
    }
    return -1
}

/** Extra size of a tee box before the walker counts as gone from it, in m.
 *  It stops the prompt from blinking on the edge. */
export const TEE_LEAVE_MARGIN = 1.2

/**
 * Which tee box the walker stands in, with hysteresis: the walker enters a
 * box at its edge and leaves it only TEE_LEAVE_MARGIN outside.
 */
export interface TeeTracker {
    /** Update with the walker position. Returns the hole index or -1. */
    update(x: number, z: number): number
    current(): number
    reset(): void
}

export function createTeeTracker(
    holes: readonly { teeBox: TeeBox }[]
): TeeTracker {
    let current = -1
    return {
        update(x, z) {
            if (
                current >= 0 &&
                inTeeBox(holes[current].teeBox, x, z, TEE_LEAVE_MARGIN)
            ) {
                return current
            }
            current = teeBoxAt(holes, x, z)
            return current
        },
        current: () => current,
        reset() {
            current = -1
        },
    }
}
