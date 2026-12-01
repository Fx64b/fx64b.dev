/*
 * Fairway renderer. Builds a Three.js scene from a HoleData and owns the
 * cameras. See SPEC.md sections 1 and 4.
 */
import * as THREE from 'three'

import { createGround as createCourseGround } from '../course'
import { type HoleData, SURFACE_IDS, type Vec3 } from '../shared/hole'
import type { IslandData } from '../shared/island'
import {
    type Atmosphere,
    createAtmosphere,
    createSkyUniforms,
} from './atmosphere'
import { CameraRig } from './cameraRig'
import { type Decor, createDecor } from './decor'
import { type GreenGrid, createGreenGrid } from './greenGrid'
import type { HeightSampler } from './height'
import { type Markers, createObStakes } from './markers'
import { type Props, createProps } from './props'
import { type Sky, createSky } from './sky'
import {
    type Quality,
    type Terrain,
    createGround,
    createTerrain,
} from './terrain'
import { createDetailTexture, createNoiseTexture } from './textures'
import { type Trail, createTrail } from './trail'
import { type Trees, createBackdropTrees, createTrees } from './trees'
import { type Water, createWater } from './water'

export type { Quality } from './terrain'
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
    /** Build or rebuild the scene. */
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
    /** Draw calls and triangles of the last frame. */
    stats(): RenderStats

    // --- Island (Resort). STUBS: the render agent implements these.
    /** Build the island scene once. setHole then only moves the golf
     *  detail to that hole of the island; it does not rebuild the island. */
    setIsland(island: IslandData): void
    /** 'explore': first-person walking camera (setWalkView), tee markers of
     *  all holes visible. 'golf': the golf cameras of the current hole. */
    setMode(mode: RenderMode): void
    /** The walking camera: eye position (feet + eye height already added),
     *  yaw atan2(dz, dx) of the view direction, pitch in rad (up > 0). */
    setWalkView(eye: Vec3, yaw: number, pitch: number): void
}

export type RenderMode = 'explore' | 'golf'

interface World {
    terrain: Terrain
    trees: Trees
    water: Water
    props: Props
    decor: Decor
    grid: GreenGrid
    stakes: Markers
    isGreen: (x: number, z: number) => boolean
    sampler: HeightSampler
}

const SHADOW_MAP = 1536
/** Half sizes of the real shadow area, in metres. */
const SHADOW_HALF = [62, 105, 180, 300]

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
    sun.shadow.radius = 4
    sun.shadow.intensity = 0.88
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 1400
    scene.add(sun)
    scene.add(sun.target)

    let sky: Sky | null = null
    let world: World | null = null
    let trail: Trail | null = null
    // Where the ball is, for the putting aids on the green.
    const ballAt = { x: 0, z: 0 }
    let ballShown = false
    let hole: HoleData | null = null
    let width = canvas.clientWidth || canvas.width || 1
    let height = canvas.clientHeight || canvas.height || 1
    let pixelRatio = 1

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

    const applySize = () => {
        const cap = quality === 'high' ? 2 : 1.25
        gl.setPixelRatio(Math.min(pixelRatio, cap))
        gl.setSize(width, height, false)
        trail?.setResolution(
            gl.domElement.width,
            gl.domElement.height,
            gl.getPixelRatio()
        )
        rig.setAspect(width / height)
    }

    const disposeWorld = () => {
        if (!world) {
            return
        }
        scene.remove(
            world.terrain.group,
            world.trees.group,
            world.water.group,
            world.props.group,
            world.decor.group,
            world.grid.group,
            world.stakes.group
        )
        world.decor.dispose()
        world.terrain.dispose()
        world.trees.dispose()
        world.water.dispose()
        world.props.dispose()
        world.grid.dispose()
        world.stakes.dispose()
        world = null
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
        const ground = createGround(h, sampler)
        const backdrop = createBackdropTrees(h, ground, quality)
        const terrain = createTerrain(
            h,
            sampler,
            ground,
            quality,
            noise,
            detail,
            atmo.sunDir,
            [...h.trees, ...backdrop],
            high
        )
        const trees = createTrees(
            h.trees,
            backdrop,
            quality,
            time,
            noise,
            high,
            multisampled,
            Math.hypot(atmo.sunDir.x, atmo.sunDir.z) /
                Math.max(atmo.sunDir.y, 0.1)
        )
        const water = createWater(
            h.water,
            skyUniforms,
            terrain.uniforms,
            time,
            high
        )
        const props = createProps(h, terrain.ground, atmo.sunDir, time, high)
        const decor = createDecor(
            h,
            terrain.ground,
            quality,
            time,
            noise,
            high,
            multisampled
        )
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
            trees.group,
            water.group,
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
        if (!world) {
            return
        }
        camera.getWorldDirection(fwd)
        const g = world.terrain.ground(camera.position.x, camera.position.z)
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
        centre.y = world.terrain.ground(centre.x, centre.z)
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
            sun.shadow.radius = Math.max(1, (4 * SHADOW_HALF[0]) / half)
        }
        sun.target.position.copy(centre)
        sun.position.copy(centre).addScaledVector(atmo.sunDir, 600)
        sun.target.updateMatrixWorld()
        world.trees.setShadowArea(centre.x, centre.z, half)
        world.terrain.uniforms.uShadowArea.value.set(
            centre.x,
            centre.z,
            shadowFade
        )
    }

    sun.position.copy(atmo.sunDir).multiplyScalar(600)
    applyQuality()

    const v = new THREE.Vector3()
    return {
        get quality() {
            return quality
        },
        camera,
        setHole(h) {
            build(h)
        },
        setIsland() {
            // Stub.
        },
        setMode() {
            // Stub.
        },
        setWalkView() {
            // Stub.
        },
        setQuality(q) {
            if (q === quality) {
                return
            }
            quality = q
            applyQuality()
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
            rig.update(dt)
            // The haze is thinner when the camera looks down from high up.
            const lift = world
                ? camera.position.y -
                  world.terrain.ground(camera.position.x, camera.position.z)
                : 0
            fog.density =
                atmo.fogDensity *
                THREE.MathUtils.clamp(1 - (lift - 25) / 330, 0.42, 1)
            if (!world) {
                return
            }
            world.trees.regroup(camera.position.x, camera.position.z)
            world.props.update(camera, height)
            trail?.setShown(rig.view !== 'overview' && rig.view !== 'none')
            // The slope grid shows while the ball is on the green and the
            // player stands at it (or watches a putt roll).
            const view = rig.view
            world.grid.setShown(
                ballShown &&
                    view !== 'overview' &&
                    view !== 'none' &&
                    world.isGreen(ballAt.x, ballAt.z)
            )
            world.grid.update(
                dt,
                gl.domElement.height /
                    (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
            )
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
            return world ? world.terrain.ground(x, z) : 0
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
            sky?.dispose()
            trail?.dispose()
            noise.dispose()
            detail.dispose()
            gl.dispose()
        },
    }
}
