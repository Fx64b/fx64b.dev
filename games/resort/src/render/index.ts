/*
 * Resort renderer. Builds a Three.js scene from the island (IslandData) and
 * the hole in play (HoleData), and owns the cameras. A hole can also be
 * shown alone, without an island, as in Fairway (the dev page uses that).
 */
import * as THREE from 'three'

import { createGround as createCourseGround } from '../course'
import { type HoleData, SURFACE_IDS, type Vec3 } from '../shared/hole'
import { ISLAND_SURFACE_IDS, type IslandData } from '../shared/island'
import {
    type Atmosphere,
    createAtmosphere,
    createSkyUniforms,
} from './atmosphere'
import { type Buildings, createBuildings } from './buildings'
import { CameraRig } from './cameraRig'
import { type CartPose, type Carts, createCarts } from './carts'
import { type Decor, createDecor } from './decor'
import { type GreenGrid, createGreenGrid } from './greenGrid'
import { type GroundCover, createGroundCover } from './groundCover'
import { type HeightSampler, fieldRect } from './height'
import { type IslandDecor, createIslandDecor } from './islandDecor'
import { type IslandMaps, buildIslandMaps } from './islandMaps'
import { type IslandMarkers, createIslandMarkers } from './islandMarkers'
import { type IslandProps, createIslandProps } from './islandProps'
import { type Markers, createObStakes } from './markers'
import { type Props, createProps } from './props'
import { type Sea, createSea } from './sea'
import { type Sky, createSky } from './sky'
import {
    type IslandTerrain,
    type Quality,
    type ShadowBox,
    type Terrain,
    createGround,
    createIslandTerrain,
    createTerrain,
    createWorldGround,
} from './terrain'
import { createDetailTexture, createNoiseTexture } from './textures'
import { type Trail, createTrail } from './trail'
import { type Trees, createBackdropTrees, createTrees } from './trees'
import { type Water, createWater } from './water'

export type { Quality } from './terrain'
export type { CartPose } from './carts'
export type { Atmosphere } from './atmosphere'
export { BALL_RADIUS } from './props'
export { EYE_HEIGHT, ADDRESS_BACK } from './cameraRig'

export interface RendererOptions {
    quality?: Quality
}

export interface RenderStats {
    drawCalls: number
    triangles: number
    geometries: number
    textures: number
}

export interface Renderer {
    /** Without an island: builds the scene of this hole alone. With an
     *  island: moves the golf detail (the fine ground and green of the
     *  hole, pin, flag, slope grid, stakes) to this hole of the island. The
     *  island is not built again. */
    setHole(hole: HoleData): void
    /** pos is the point where the ball touches the ground (its bottom). */
    setBall(pos: Vec3, visible?: boolean): void
    /** A faint ring at the nominal carry. null hides it. */
    setAimRing(pos: Vec3 | null): void
    /** Faint dots along the start of the predicted path (ball bottoms).
     *  null hides them. */
    setPathPreview(points: Vec3[] | null): void
    /** The trail of the last shot: a thin white line along the recorded
     *  path (ball bottoms, as for setBall; air and ground). It stays until
     *  it is replaced, cleared with null, or a new hole is set. It is fully
     *  drawn after this call, and hidden in the overview. */
    setTrail(points: Vec3[] | null): void
    /** How much of the trail is drawn, 0 to 1, by sample index (so by time
     *  for evenly timed samples). Call each frame of a playback to let the
     *  trail grow behind the ball; setTrail resets it to 1. */
    setTrailProgress(t01: number): void

    /** Eye 1.7 m, 3 m behind the ball on the aim line. aimAngle is in
     *  radians, atan2(dz, dx). Snaps on the first call, then smooths. */
    cameraAddress(ball: Vec3, aimAngle: number): void
    /** Chase camera, smoothed, level horizon. Call each frame of a shot. */
    cameraFollow(ball: Vec3, velocity: Vec3): void
    /** Smooth move to the next address position. */
    cameraGlideTo(ball: Vec3, aimAngle: number, seconds: number): void
    /** A high overview of the hole. */
    cameraOverview(): void

    /** Animations (flag, water, clouds) and camera smoothing. */
    update(dt: number): void
    render(): void
    resize(width: number, height: number, pixelRatio: number): void
    dispose(): void

    // --- Additions to the base API.
    readonly quality: Quality
    /** Rebuilds the scene at another quality tier. */
    setQuality(quality: Quality): void
    /** Rendered ground height (same as the hole data, also out of bounds). */
    groundHeight(x: number, z: number): number
    /** World point to CSS pixels, for HUD labels. */
    project(pos: Vec3): { x: number; y: number; visible: boolean }
    /** The camera, read only. */
    readonly camera: THREE.PerspectiveCamera
    /** The scene, read only (for dev tools). */
    readonly scene: THREE.Scene
    /** Draw calls and triangles of the last frame. */
    stats(): RenderStats

    // --- Island (Resort).
    /** Build the island scene once. setHole then only moves the golf
     *  detail to that hole of the island; it does not rebuild the island. */
    setIsland(island: IslandData): void
    /** 'explore': first-person walking camera (setWalkView), a light on the
     *  tee box of every hole, the flags of all greens. 'golf': the golf
     *  cameras of the current hole. The start mode is 'golf'. With
     *  glideSeconds above 0 the view moves smoothly from the last view of
     *  the old mode to the view of the new mode (set that view as usual,
     *  with setWalkView or the golf camera calls, in the same frame). */
    setMode(mode: RenderMode, glideSeconds?: number): void
    readonly mode: RenderMode
    /** The walking camera: eye position (feet + eye height already added),
     *  yaw atan2(dz, dx) of the view direction, pitch in rad (up > 0). It
     *  is not smoothed. The eye can also be high in the air (a view of the
     *  whole island): the ground mesh and the trees adapt to the height. */
    setWalkView(eye: Vec3, yaw: number, pitch: number): void
    /** The golf carts of the island: one pose for each cart (the place on
     *  the ground, heading atan2(dz, dx), pitch, roll, the angle of the
     *  front wheels and the turn of the wheels). The carts are made on the
     *  first call, so the number of poses must stay the same. The renderer
     *  copies the values; call it again when a cart moves. The view from a
     *  cart (seated or chase) is a walk view: the game gives it with
     *  setWalkView. */
    setCarts(poses: readonly CartPose[]): void

    // --- For modules that add their own objects to `scene` (vehicles,
    // people, the archery range).
    /** The light of the day, read only: the direction to the sun, the
     *  colours of the sun and the sky, the haze. The scene already has the
     *  lights and the fog, so a Lambert or Standard material in `scene`
     *  needs nothing more. Use these values only for custom shaders. */
    readonly atmosphere: Readonly<Atmosphere>
    /** True when the sun casts real shadows (the high tier). A mesh in
     *  `scene` with castShadow is then drawn into the shadow map, and one
     *  with receiveShadow takes the shadows. The shadow map follows the
     *  view and covers 62 to 300 m around the place the camera looks at,
     *  so keep castShadow off for things that are small or far away. On
     *  the low tier there are no real shadows: draw a soft dark spot on
     *  the ground under a thing that needs one. */
    readonly shadows: boolean
    /** The clock of the scene in seconds (it advances in update). The
     *  wind in the trees and the waves use it. */
    readonly clock: { readonly value: number }
}

export type RenderMode = 'explore' | 'golf'

interface World {
    terrain: Terrain
    /** Only for a hole without an island. */
    trees: Trees | null
    water: Water | null
    props: Props
    decor: Decor
    grid: GreenGrid
    stakes: Markers
    isGreen: (x: number, z: number) => boolean
    sampler: HeightSampler
}

interface Isle {
    data: IslandData
    maps: IslandMaps
    terrain: IslandTerrain
    sea: Sea
    water: Water
    trees: Trees
    buildings: Buildings
    props: IslandProps
    carts: Carts
    markers: IslandMarkers
    decor: IslandDecor
    cover: GroundCover
    boxes: ShadowBox[]
}

const SHADOW_MAP = 1536
/** Half sizes of the real shadow area, in metres. */
const SHADOW_HALF = [62, 105, 180, 300]
/** The blur of a shadow edge at the smallest shadow area, in texels. */
const SHADOW_SOFT = 5
/** The walking view is a little wider than the golf view, in degrees. */
const WALK_FOV_EXTRA = 8

export function createRenderer(
    canvas: HTMLCanvasElement,
    opts: RendererOptions = {}
): Renderer {
    let quality: Quality = opts.quality ?? 'high'
    const atmo: Atmosphere = createAtmosphere()

    const gl = new THREE.WebGLRenderer({
        canvas,
        antialias: quality === 'high',
        powerPreference: 'high-performance',
    })
    gl.outputColorSpace = THREE.SRGBColorSpace
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = atmo.exposure
    gl.shadowMap.type = THREE.PCFShadowMap

    // With a multisampled canvas, leafy edges use alpha to coverage.
    const ctx = gl.getContext()
    const multisampled = Number(ctx.getParameter(ctx.SAMPLES)) > 1

    const scene = new THREE.Scene()
    const fog = new THREE.FogExp2(atmo.skyHorizon.getHex(), atmo.fogDensity)
    scene.fog = fog

    const rig = new CameraRig()
    const camera = rig.camera

    const time = { value: 0 }
    const noise = createNoiseTexture()
    const detail = createDetailTexture()
    const skyUniforms = createSkyUniforms(atmo)

    const hemi = new THREE.HemisphereLight(
        atmo.hemiSky,
        atmo.hemiGround,
        atmo.hemiIntensity
    )
    scene.add(hemi)
    const sun = new THREE.DirectionalLight(atmo.sunColor, atmo.sunIntensity)
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP)
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.12
    sun.shadow.radius = SHADOW_SOFT
    sun.shadow.intensity = 0.88
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 1400
    scene.add(sun)
    scene.add(sun.target)
    // The light of the sky and the ground on the sides in shade. It comes
    // from low on the side away from the sun and casts no shadow.
    const fill = new THREE.DirectionalLight(atmo.fillColor, atmo.fillIntensity)
    fill.position.set(-atmo.sunDir.x, 0.35, -atmo.sunDir.z)
    scene.add(fill)

    let sky: Sky | null = null
    let world: World | null = null
    let isle: Isle | null = null
    let trail: Trail | null = null
    let mode: RenderMode = 'golf'
    /** The drawn ground: the hole inside its terrain, else the island. */
    let ground: HeightSampler = () => 0
    // Where the ball is, for the putting aids on the green.
    const ballAt = { x: 0, z: 0 }
    let ballShown = false
    let hole: HoleData | null = null
    let width = canvas.clientWidth || canvas.width || 1
    let height = canvas.clientHeight || canvas.height || 1
    let pixelRatio = 1
    // The walking view.
    const walkEye = new THREE.Vector3(0, 2, 0)
    let walkYaw = 0
    let walkPitch = 0
    /** The last poses of the carts, for a rebuild of the scene. */
    let cartPoses: readonly CartPose[] = []
    const walkLook = new THREE.Vector3()
    // The glide between the views of two modes.
    const glideFrom = new THREE.Vector3()
    const glideQuat = new THREE.Quaternion()
    const glideToQuat = new THREE.Quaternion()
    let glideFov = 55
    let glideT = 1
    let glideDur = 1
    let modeFov = 55

    const applyQuality = () => {
        const high = quality === 'high'
        gl.shadowMap.enabled = high
        sun.castShadow = high
        if (sky) {
            scene.remove(sky.mesh)
            sky.dispose()
        }
        sky = createSky(skyUniforms, noise, time, true)
        scene.add(sky.mesh)
        applySize()
    }

    const applyView = () => {
        rig.setAspect(width / height)
        const walking = mode === 'explore'
        if (walking) {
            camera.fov = Math.min(camera.fov + WALK_FOV_EXTRA, 90)
        }
        // A larger near distance while walking: the far shore is then
        // steadier in the depth buffer, and nothing comes that close.
        camera.near = walking ? 0.2 : 0.12
        modeFov = camera.fov
        camera.updateProjectionMatrix()
    }

    const applySize = () => {
        const cap = quality === 'high' ? 2 : 1.25
        gl.setPixelRatio(Math.min(pixelRatio, cap))
        gl.setSize(width, height, false)
        trail?.setResolution(
            gl.domElement.width,
            gl.domElement.height,
            gl.getPixelRatio()
        )
        applyView()
    }

    /** Shows the things of the current mode and hides the others. */
    const applyMode = () => {
        const golf = mode === 'golf'
        if (world) {
            world.props.group.visible = golf
            world.stakes.group.visible = golf
        }
        if (isle) {
            isle.markers.setTeeMarkers(!golf)
            const number = golf && hole ? islandHoleNumber(hole) : 0
            isle.markers.hideFlag(number)
        }
    }

    /** The island hole that this hole data belongs to (by its tee). */
    const islandHoleNumber = (h: HoleData): number => {
        if (!isle) {
            return 0
        }
        for (const ih of isle.data.holes) {
            if (
                Math.hypot(ih.hole.tee.x - h.tee.x, ih.hole.tee.z - h.tee.z) < 2
            ) {
                return ih.number
            }
        }
        return 0
    }

    const disposeWorld = () => {
        if (!world) {
            return
        }
        scene.remove(
            world.terrain.group,
            world.props.group,
            world.decor.group,
            world.grid.group,
            world.stakes.group
        )
        if (world.trees) {
            scene.remove(world.trees.group)
            world.trees.dispose()
        }
        if (world.water) {
            scene.remove(world.water.group)
            world.water.dispose()
        }
        world.decor.dispose()
        world.terrain.dispose()
        world.props.dispose()
        world.grid.dispose()
        world.stakes.dispose()
        world = null
        if (isle) {
            isle.terrain.setHoleRect(null)
            ground = isle.maps.height
        }
    }

    const disposeIsle = () => {
        if (!isle) {
            return
        }
        scene.remove(
            isle.terrain.group,
            isle.sea.mesh,
            isle.water.group,
            isle.trees.group,
            isle.buildings.group,
            isle.props.group,
            isle.carts.group,
            isle.markers.group,
            isle.decor.group,
            isle.cover.group
        )
        isle.cover.dispose()
        isle.carts.dispose()
        isle.terrain.dispose()
        isle.sea.dispose()
        isle.water.dispose()
        isle.trees.dispose()
        isle.buildings.dispose()
        isle.props.dispose()
        isle.markers.dispose()
        isle.decor.dispose()
        isle.maps.dispose()
        isle = null
    }

    const shadowLength =
        Math.hypot(atmo.sunDir.x, atmo.sunDir.z) / Math.max(atmo.sunDir.y, 0.1)

    const buildIsle = (data: IslandData) => {
        disposeWorld()
        disposeIsle()
        const high = quality === 'high'
        const boxes: ShadowBox[] = data.buildings.map((b) => ({
            x: b.x,
            z: b.z,
            rotation: b.rotation,
            width: b.width,
            depth: b.depth,
            height: b.height + (b.roof === 'flat' ? 0.5 : b.width * 0.15),
        }))
        const maps = buildIslandMaps(
            data,
            quality,
            atmo.sunDir,
            data.trees,
            boxes
        )
        const terrain = createIslandTerrain(
            maps,
            quality,
            noise,
            detail,
            atmo.sunDir,
            high,
            time
        )
        const sea = createSea(maps, skyUniforms, noise, time, high)
        const water = createWater(
            data.water,
            skyUniforms,
            terrain.uniforms,
            time,
            high,
            true
        )
        const decor = createIslandDecor(data, maps, quality, time, high)
        const trees = createTrees({
            trees: data.trees,
            shrubs: decor.shrubs,
            quality,
            time,
            noise,
            castShadows: high,
            coverage: multisampled,
            shadowLength,
        })
        const buildings = createBuildings(data.buildings, high, noise)
        const props = createIslandProps(
            data.props,
            data.decks,
            maps.height,
            quality,
            high,
            noise
        )
        const carts = createCarts(high, high ? 600 : 320)
        carts.set(cartPoses)
        const markers = createIslandMarkers(data.holes, maps.height, time, high)
        const cover = createGroundCover(
            maps,
            terrain.uniforms,
            terrain.world,
            quality,
            time,
            high
        )
        scene.add(
            terrain.group,
            sea.mesh,
            water.group,
            trees.group,
            buildings.group,
            props.group,
            carts.group,
            markers.group,
            decor.group,
            cover.group
        )
        isle = {
            data,
            maps,
            terrain,
            sea,
            water,
            trees,
            buildings,
            props,
            carts,
            markers,
            decor,
            cover,
            boxes,
        }
        ground = maps.height
        applyMode()
    }

    const build = (h: HoleData) => {
        disposeWorld()
        hole = h
        const high = quality === 'high'
        // The trail belongs to a shot on the old hole (or the old tier).
        if (trail) {
            scene.remove(trail.group)
            trail.dispose()
        }
        trail = createTrail(quality)
        trail.setResolution(
            gl.domElement.width,
            gl.domElement.height,
            gl.getPixelRatio()
        )
        scene.add(trail.group)
        // The same ground function as the physics, so the ball always sits
        // on the drawn surface.
        const sampler = createCourseGround(h).height
        let terrain: Terrain
        let trees: Trees | null = null
        let water: Water | null = null
        let decor: Decor
        if (isle) {
            // A hole of the island: only its fine ground and the golf
            // things. The island draws the trees, the water and the rest.
            const maps = isle.maps
            const rect = fieldRect(h.terrain)
            const holeGround = createWorldGround(h, sampler, maps.height)
            const reach = 30 * shadowLength + 12
            const near = isle.data.trees.filter(
                (t) =>
                    t.x > rect.minX - reach &&
                    t.x < rect.maxX + reach &&
                    t.z > rect.minZ - reach &&
                    t.z < rect.maxZ + reach
            )
            terrain = createTerrain(
                h,
                sampler,
                holeGround,
                quality,
                noise,
                detail,
                atmo.sunDir,
                near,
                high,
                { maps, uniforms: isle.terrain.world },
                isle.boxes
            )
            // One shadow area for the island mesh and the hole mesh.
            terrain.uniforms.uShadowArea = isle.terrain.uniforms.uShadowArea
            isle.terrain.setHoleRect(rect)
            ground = terrain.ground
            const soft = [
                ISLAND_SURFACE_IDS.indexOf('grass'),
                ISLAND_SURFACE_IDS.indexOf('rough'),
            ]
            decor = createDecor(
                h,
                terrain.ground,
                quality,
                time,
                noise,
                high,
                multisampled,
                {
                    golfOnly: true,
                    allow: (x, z) => soft.includes(maps.surfaceAt(x, z)),
                }
            )
        } else {
            const hills = createGround(h, sampler)
            const backdrop = createBackdropTrees(h, hills, quality)
            terrain = createTerrain(
                h,
                sampler,
                hills,
                quality,
                noise,
                detail,
                atmo.sunDir,
                [...h.trees, ...backdrop],
                high
            )
            trees = createTrees({
                trees: h.trees,
                backdrop,
                quality,
                time,
                noise,
                castShadows: high,
                coverage: multisampled,
                shadowLength,
            })
            water = createWater(
                h.water,
                skyUniforms,
                terrain.uniforms,
                time,
                high
            )
            ground = terrain.ground
            decor = createDecor(
                h,
                terrain.ground,
                quality,
                time,
                noise,
                high,
                multisampled
            )
            scene.add(trees.group, water.group)
        }
        const props = createProps(h, terrain.ground, atmo.sunDir, time, high)
        const sf = h.surfaces
        const greenId = SURFACE_IDS.indexOf('green')
        const isGreen = (x: number, z: number) => {
            const c = Math.floor((x - sf.originX) / sf.cellSize)
            const r = Math.floor((z - sf.originZ) / sf.cellSize)
            return (
                c >= 0 &&
                r >= 0 &&
                c < sf.cols &&
                r < sf.rows &&
                sf.data[r * sf.cols + c] === greenId
            )
        }
        const grid = createGreenGrid(
            h,
            terrain.ground,
            isGreen,
            terrain.uniforms,
            quality
        )
        const stakes = createObStakes(h, terrain.ground)
        scene.add(
            terrain.group,
            props.group,
            decor.group,
            grid.group,
            stakes.group
        )
        world = {
            terrain,
            trees,
            water,
            props,
            decor,
            grid,
            stakes,
            sampler,
            isGreen,
        }
        ballShown = false
        rig.setHole(h, terrain.ground, isGreen)
        rig.overview()
        applyMode()
    }

    // Shadow area: follows the view. It is small and sharp when the camera
    // is near the ground, and larger when more is on screen. Its size moves
    // in a few fixed steps with hysteresis and its place snaps to shadow
    // texels, so shadows do not crawl or pulse while the camera flies.
    const fwd = new THREE.Vector3()
    const centre = new THREE.Vector3()
    const lightRight = new THREE.Vector3()
    const lightUp = new THREE.Vector3()
    lightRight.crossVectors(new THREE.Vector3(0, 1, 0), atmo.sunDir).normalize()
    lightUp.crossVectors(atmo.sunDir, lightRight).normalize()
    let shadowLevel = 0
    // The radius where real shadows hand over to the baked ones. It eases
    // to the size of the current step, so the handover never jumps.
    let shadowFade = SHADOW_HALF[0]
    const updateShadows = (dt: number) => {
        const trees = isle ? isle.trees : world ? world.trees : null
        if (!trees) {
            return
        }
        camera.getWorldDirection(fwd)
        const g = ground(camera.position.x, camera.position.z)
        const above = Math.max(1, camera.position.y - g)
        // Distance along the view to the ground, limited.
        const reach = fwd.y < -0.02 ? Math.min(above / -fwd.y, 420) : 420
        // A level view from near the ground only needs the near shadows.
        const wantDist = THREE.MathUtils.clamp(
            Math.min(reach, 40 + above * 9) * 0.6,
            30,
            260
        )
        const want = THREE.MathUtils.clamp(wantDist * 1.45, 62, 300)
        // Go up a step as soon as it is needed, down only when the smaller
        // step is clearly enough.
        while (
            shadowLevel < SHADOW_HALF.length - 1 &&
            want > SHADOW_HALF[shadowLevel] * 1.08
        ) {
            shadowLevel++
        }
        while (shadowLevel > 0 && want < SHADOW_HALF[shadowLevel - 1] * 0.8) {
            shadowLevel--
        }
        const target = SHADOW_HALF[shadowLevel]
        shadowFade += (target - shadowFade) * (1 - Math.exp(-dt * 3.5))
        if (Math.abs(target - shadowFade) < 0.4) {
            shadowFade = target
        }
        // The shadow map covers the handover radius: it grows at once when
        // the step goes up, and shrinks only when the radius has come down.
        let half = SHADOW_HALF[SHADOW_HALF.length - 1]
        for (const h of SHADOW_HALF) {
            if (h >= shadowFade - 0.01) {
                half = h
                break
            }
        }
        const dist = Math.min(wantDist, shadowFade / 1.45)
        centre.copy(camera.position).addScaledVector(fwd, dist)
        centre.y = ground(centre.x, centre.z)
        // Snap to shadow texels, so shadows do not swim when the view moves.
        const texel = (half * 2) / SHADOW_MAP
        const r = Math.round(centre.dot(lightRight) / texel) * texel
        const u = Math.round(centre.dot(lightUp) / texel) * texel
        const d = centre.dot(atmo.sunDir)
        centre
            .set(0, 0, 0)
            .addScaledVector(lightRight, r)
            .addScaledVector(lightUp, u)
            .addScaledVector(atmo.sunDir, d)
        const cam = sun.shadow.camera
        if (cam.right !== half) {
            cam.left = -half
            cam.right = half
            cam.top = half
            cam.bottom = -half
            cam.updateProjectionMatrix()
            // The same softness on the ground at every step.
            sun.shadow.radius = Math.max(
                1,
                (SHADOW_SOFT * SHADOW_HALF[0]) / half
            )
        }
        sun.target.position.copy(centre)
        sun.position.copy(centre).addScaledVector(atmo.sunDir, 600)
        sun.target.updateMatrixWorld()
        trees.setShadowArea(centre.x, centre.z, half)
        const area = isle
            ? isle.terrain.uniforms.uShadowArea
            : world!.terrain.uniforms.uShadowArea
        area.value.set(centre.x, centre.z, shadowFade)
    }

    sun.position.copy(atmo.sunDir).multiplyScalar(600)
    applyQuality()

    const v = new THREE.Vector3()
    return {
        get quality() {
            return quality
        },
        get mode() {
            return mode
        },
        camera,
        scene,
        atmosphere: atmo,
        get shadows() {
            return quality === 'high'
        },
        clock: time,
        setHole(h) {
            build(h)
        },
        setIsland(island) {
            buildIsle(island)
            if (hole) {
                build(hole)
            }
        },
        setMode(next, glideSeconds = 0) {
            if (next === mode) {
                return
            }
            if (glideSeconds > 0) {
                glideFrom.copy(camera.position)
                glideQuat.copy(camera.quaternion)
                glideFov = camera.fov
                glideT = 0
                glideDur = glideSeconds
            } else {
                glideT = 1
            }
            mode = next
            applyView()
            applyMode()
        },
        setWalkView(eye, yaw, pitch) {
            walkEye.set(eye.x, eye.y, eye.z)
            walkYaw = yaw
            walkPitch = pitch
        },
        setCarts(poses) {
            cartPoses = poses
            isle?.carts.set(poses)
        },
        setQuality(q) {
            if (q === quality) {
                return
            }
            quality = q
            applyQuality()
            const data = isle ? isle.data : null
            if (data) {
                buildIsle(data)
            }
            if (hole) {
                build(hole)
            }
        },
        setBall(pos, visible = true) {
            world?.props.setBall(pos, visible)
            ballAt.x = pos.x
            ballAt.z = pos.z
            ballShown = visible
        },
        setAimRing(pos) {
            world?.props.setAimRing(pos)
        },
        setPathPreview(points) {
            world?.props.setPathPreview(points)
        },
        setTrail(points) {
            trail?.setPoints(points)
        },
        setTrailProgress(t01) {
            trail?.setProgress(t01)
        },
        cameraAddress(ball, aimAngle) {
            rig.address(ball, aimAngle)
        },
        cameraFollow(ball, velocity) {
            rig.follow(ball, velocity)
        },
        cameraGlideTo(ball, aimAngle, seconds) {
            rig.glideTo(ball, aimAngle, seconds)
        },
        cameraOverview() {
            rig.overview()
        },
        update(dt) {
            time.value += dt
            const golf = mode === 'golf'
            if (golf) {
                rig.update(dt)
            } else {
                const cp = Math.cos(walkPitch)
                camera.position.copy(walkEye)
                camera.up.set(0, 1, 0)
                camera.lookAt(
                    walkLook.set(
                        walkEye.x + Math.cos(walkYaw) * cp,
                        walkEye.y + Math.sin(walkPitch),
                        walkEye.z + Math.sin(walkYaw) * cp
                    )
                )
            }
            if (glideT < 1) {
                glideT = Math.min(1, glideT + dt / glideDur)
                const e = glideT * glideT * (3 - 2 * glideT)
                glideToQuat.copy(camera.quaternion)
                camera.position.lerpVectors(glideFrom, camera.position, e)
                camera.quaternion.slerpQuaternions(glideQuat, glideToQuat, e)
                camera.fov = glideFov + (modeFov - glideFov) * e
                camera.updateProjectionMatrix()
            }
            const cx = camera.position.x
            const cz = camera.position.z
            // The haze is thinner when the camera looks down from high up.
            const lift = world || isle ? camera.position.y - ground(cx, cz) : 0
            fog.density =
                atmo.fogDensity *
                THREE.MathUtils.clamp(1 - (lift - 25) / 330, 0.42, 1)
            if (isle) {
                isle.trees.regroup(cx, camera.position.y, cz)
                isle.trees.update(dt)
                isle.sea.follow(cx, cz)
                isle.props.update(camera)
                // From high up no tuft of grass shows. On the low tier the
                // tufts and ferns also make room for the fine ground of
                // a hole in play.
                isle.cover.group.visible =
                    lift < 70 && (!golf || quality === 'high')
                isle.carts.update(camera)
                // The island mesh is finest where the camera looks: at its
                // feet near the ground, further out from high in the air.
                camera.getWorldDirection(fwd)
                const above = Math.max(1, lift)
                const k = THREE.MathUtils.clamp((above - 20) / 60, 0, 1)
                const reach =
                    Math.min(fwd.y < -0.05 ? above / -fwd.y : above * 8, 4000) *
                    k
                isle.terrain.setFocus(
                    cx + fwd.x * reach,
                    cz + fwd.z * reach,
                    Math.max(reach, above)
                )
            }
            if (world) {
                world.trees?.regroup(cx, camera.position.y, cz)
                world.trees?.update(dt)
                const view = rig.view
                const playing = golf && view !== 'overview' && view !== 'none'
                if (golf) {
                    world.props.update(camera, height)
                }
                trail?.setShown(playing)
                // The slope grid shows while the ball is on the green and
                // the player stands at it (or watches a putt roll).
                world.grid.setShown(
                    ballShown && playing && world.isGreen(ballAt.x, ballAt.z)
                )
                world.grid.update(
                    dt,
                    gl.domElement.height /
                        (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
                )
            }
            if (quality === 'high') {
                updateShadows(dt)
            }
        },
        render() {
            if (sky) {
                sky.mesh.position.copy(camera.position)
            }
            gl.render(scene, camera)
        },
        resize(w, h, pr) {
            width = Math.max(1, w)
            height = Math.max(1, h)
            pixelRatio = pr
            applySize()
        },
        groundHeight(x, z) {
            return ground(x, z)
        },
        project(pos) {
            v.set(pos.x, pos.y, pos.z).project(camera)
            return {
                x: (v.x * 0.5 + 0.5) * width,
                y: (-v.y * 0.5 + 0.5) * height,
                visible: v.z > -1 && v.z < 1,
            }
        },
        stats() {
            return {
                drawCalls: gl.info.render.calls,
                triangles: gl.info.render.triangles,
                geometries: gl.info.memory.geometries,
                textures: gl.info.memory.textures,
            }
        },
        dispose() {
            disposeWorld()
            disposeIsle()
            sky?.dispose()
            trail?.dispose()
            noise.dispose()
            detail.dispose()
            gl.dispose()
        },
    }
}
