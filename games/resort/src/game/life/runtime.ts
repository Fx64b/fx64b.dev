// The island life in the running game: the simulation (game/life), the
// people in the scene (render/people.ts) and the speech bubble
// (ui/talk.ts), behind one small interface for the game flow.
//
//   const life = createLifeRuntime({ island, ground, obstacles, renderer,
//       root })
//   each frame:  life.update(dt, player, vehicles)
//   prompt:      flow.interactions.register(life.provider)
//   golf:        life.setPlayerHole(index or -1), under the fade
import * as THREE from 'three'

import type { IslandGround } from '../../island'
import { type PeopleStats, createPeopleView } from '../../render/people'
import type { IslandData } from '../../shared/island'
import { type TalkBubble, createTalkBubble } from '../../ui/talk'
import type { InteractContext, Prompt } from '../interact'
import type { Obstacles } from '../walk'
import {
    type Life,
    type LifePlayer,
    type LifeVehicle,
    createLife,
} from './index'
import type { LifeSoundSink } from './types'

/** The part of the renderer that the life needs. */
export interface LifeRenderer {
    readonly scene: THREE.Scene
    readonly camera: THREE.PerspectiveCamera
    readonly quality: 'high' | 'low'
}

export interface LifeRuntimeOptions {
    island: IslandData
    ground: Pick<IslandGround, 'walkHeight'>
    /** Buildings and tree trunks: WalkWorld.obstacles. */
    obstacles?: Pick<Obstacles, 'pushOut'> | null
    renderer: LifeRenderer
    /** The UI root, for the speech bubble. null: no bubble. */
    root: HTMLElement | null
    sound?: LifeSoundSink | null
    /** Number of citizens. Default: 56 on the high tier, 34 on the low. */
    citizens?: number
    /** Golfers in each group. Default: [3, 2, 4], or [2, 3] on low. */
    groups?: readonly number[]
    seed?: number
}

export interface LifeRuntime {
    readonly life: Life
    /**
     * One frame: move the people, pose them and place the bubble. Call it
     * each frame, also in menus (then with dt = 0: the people stand
     * still, but they are drawn). `player` null: no talk and nobody steps
     * aside. `vehicles`: all carts and other vehicles.
     */
    update(
        dt: number,
        player: LifePlayer | null,
        vehicles?: readonly LifeVehicle[]
    ): void
    /** The "Talk" prompt for the person in front of the player, or null:
     *  `flow.interactions.register(life.provider)`. */
    provider(ctx: InteractContext): Prompt | null
    /** The hole (0 to 8) that the player plays, -1 for none. */
    setPlayerHole(index: number): void
    setSound(sound: LifeSoundSink | null): void
    /** Show or hide all people (they move on when hidden). */
    setShown(on: boolean): void
    stats(): PeopleStats
    dispose(): void
}

export function createLifeRuntime(opts: LifeRuntimeOptions): LifeRuntime {
    const { renderer } = opts
    const low = renderer.quality === 'low'
    const life = createLife({
        island: opts.island,
        ground: opts.ground,
        obstacles: opts.obstacles,
        citizens: opts.citizens ?? (low ? 34 : 56),
        groups: opts.groups ?? (low ? [2, 3] : [3, 2, 4]),
        seed: opts.seed,
        sound: opts.sound,
    })
    const view = createPeopleView({
        quality: renderer.quality,
        capacity: life.people.length,
        balls: life.balls.length,
    })
    renderer.scene.add(view.group)
    const bubble: TalkBubble | null = opts.root
        ? createTalkBubble(opts.root)
        : null
    let quality = renderer.quality
    let serial = 0
    const head = new THREE.Vector3()

    function placeBubble(): void {
        const speech = life.speech
        if (!bubble) {
            return
        }
        if (!speech) {
            bubble.hide()
            return
        }
        if (speech.serial !== serial) {
            serial = speech.serial
            bubble.show(speech.title, speech.lines)
        }
        const camera = renderer.camera
        view.headOf(life.people[speech.person], head)
        head.y += 0.12
        head.project(camera)
        const root = opts.root as HTMLElement
        const w = root.clientWidth || window.innerWidth
        const h = root.clientHeight || window.innerHeight
        bubble.place(
            (head.x * 0.5 + 0.5) * w,
            (-head.y * 0.5 + 0.5) * h,
            head.z < 1 && head.z > -1
        )
    }

    return {
        life,
        update(dt, player, vehicles) {
            if (renderer.quality !== quality) {
                quality = renderer.quality
                view.setQuality(quality)
            }
            if (dt > 0) {
                life.update(dt, player, vehicles)
            } else if (!player || player.mode !== 'walk') {
                // A menu or another mode: no bubble stays in the view.
                life.endTalk()
            }
            if (view.group.visible) {
                view.update(dt, renderer.camera, life.people, life.balls)
            }
            placeBubble()
        },
        provider: life.provider,
        setPlayerHole(index) {
            life.setPlayerHole(index)
        },
        setSound(sound) {
            life.setSound(sound)
        },
        setShown(on) {
            view.group.visible = on
            if (!on) {
                life.endTalk()
                bubble?.hide()
            }
        },
        stats() {
            return view.stats()
        },
        dispose() {
            view.dispose()
            bubble?.dispose()
        },
    }
}
