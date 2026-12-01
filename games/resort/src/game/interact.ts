// The interaction system of the walk on the island: one prompt at a time
// ("Play hole", "Drive", "Talk", "Shoot"), from providers, and activities
// (a mode like archery that owns the camera and the input until it ends).
// No DOM and no rendering.
//
// --- Prompts ---------------------------------------------------------------
//
// A provider is a function. The flow calls every provider each frame of
// explore mode with the place of the player (InteractContext). A provider
// gives back its best candidate near the player, or null:
//
//     const prompt: Prompt = {
//         id: 'talk:baker',          // the same id = the same offer
//         title: 'Mara, the baker',
//         subtitle: 'Harbor market', // optional small line
//         eyebrow: 'Resort',         // optional line above the title
//         action: 'Talk',            // the label of the button
//         priority: PRIORITY.talk,
//         distance: 1.2,             // metres from the player, now
//         run: () => startTalk(),    // E, Enter, a click or a tap
//     }
//     const off = flow.interactions.register((ctx) => {
//         if (ctx.riding) {
//             return null            // no talk from a vehicle
//         }
//         const d = Math.hypot(ctx.x - baker.x, ctx.z - baker.z)
//         // Hysteresis: the offer on show stays a little longer.
//         if (d > (ctx.isCurrent(prompt.id) ? 3.2 : 2.6)) {
//             return null
//         }
//         prompt.distance = d
//         return prompt
//     })
//
// Rules for providers:
// - Do not allocate in the provider: keep the Prompt objects and change
//   `distance` (and the texts, if they change). Give a new `id` when the
//   offer changes, so the HUD draws the card again. To change the texts of
//   an offer with the same id, call `interactions.refresh()`.
// - One candidate for each provider (its nearest or best one). Register
//   more providers for more kinds of offers.
// - Use `ctx.isCurrent(id)` for a wider leave range, so a prompt does not
//   blink at the edge of its range.
// - `run` is called from a key or a click. It can start a talk screen, an
//   activity (see below) or anything else. The flow does not call it while
//   a menu shows or a fade runs.
//
// How the flow picks: the highest `priority` wins, then the smallest
// `distance`. The prompt on show keeps its place against a prompt of the
// same priority until the other one is nearer by SWITCH_MARGIN (0.6 m).
// The flow shows the winner in the prompt card of the explore HUD. The key
// is E (and Enter). In a vehicle E is the exit, so the card shows Enter.
// A prompt can have a second action (`secondary`, for example "Start
// 9-hole round" with the key R).
//
// --- Activities --------------------------------------------------------------
//
// An activity is a mode inside the walk, like the golf: it owns the camera
// and the input until it ends. The flow fades out, hides the explore HUD,
// turns the walk input off and calls `start()`. Then it calls `step(dt)`
// each frame (not while a menu shows: `setPaused`). The activity draws its
// own HUD and reads its own input. It sets the camera with
// `renderer.setWalkView(eye, yaw, pitch)` each frame.
//
//     await flow.startActivity({
//         id: 'archery',
//         start() { ... },           // show the HUD, enable the input
//         step(dt) { ... },          // each frame; set the camera
//         stop() { ... },            // hide the HUD, release the input
//         setPaused(paused) { ... }, // optional: a menu shows or hides
//         exitSpot: () => ({ x, z, yaw }),   // optional: the walker after
//     })
//     ...
//     await flow.endActivity()       // from the "Leave" button or a key
//
// While an activity runs, `flow.mode()` is 'activity'. Escape opens the
// pause menu (the activity is paused); "Main menu" ends the activity.
// `stop()` is always called once when the activity ends, for any reason.

/** Usual priorities. A higher number wins. */
export const PRIORITY = {
    /** The player stands in a tee box. */
    tee: 30,
    /** Something to do right here: the shooting line of the range. */
    activity: 26,
    /** A person to talk to. */
    talk: 22,
    /** A vehicle to get into. */
    vehicle: 20,
    /** The edge of a tee box (the prompt stays a little after the exit). */
    teeEdge: 10,
    /** Small things: a sign to read. */
    low: 5,
} as const

/** A prompt of the same priority must be this much nearer to take the
 *  place of the prompt on show, in m. */
export const SWITCH_MARGIN = 0.6

export interface PromptAction {
    label: string
    /** The key on the button, for example 'R'. */
    key: string
    /** KeyboardEvent.code of the key, for example 'KeyR'. */
    code: string
    run(): void
}

export interface Prompt {
    /** The same id means the same offer (the card is not drawn again). */
    id: string
    title: string
    subtitle?: string
    /** Small line above the title. Default: 'Resort'. */
    eyebrow?: string
    /** The label of the button, for example 'Talk'. */
    action: string
    priority: number
    /** Distance from the player, in m. The provider keeps it up to date. */
    distance: number
    /** The action: E, Enter, a click or a tap. */
    run(): void
    /** A second button with its own key. */
    secondary?: PromptAction
    /** The look of the card. 'tee' is the card of a tee box. */
    look?: 'card' | 'tee'
    /** True when the offer is also good for a player in a vehicle (the key
     *  is then Enter). Default: only on foot. */
    riding?: boolean
}

export interface InteractContext {
    /** The player: the walker, or the vehicle that the player rides. */
    x: number
    y: number
    z: number
    /** View heading atan2(dz, dx). */
    yaw: number
    /** The kind of the vehicle that the player rides, or null on foot. */
    riding: string | null
    /** True when the prompt with this id is on show now. */
    isCurrent(id: string): boolean
}

export type InteractProvider = (ctx: InteractContext) => Prompt | null

export interface Interactions {
    /** Add a provider. Returns the function that removes it. */
    register(provider: InteractProvider): () => void
    /** Ask all providers and pick. Returns the prompt on show (or null).
     *  Does not allocate. */
    update(ctx: Omit<InteractContext, 'isCurrent'>): Prompt | null
    /** The prompt on show, or null. */
    current(): Prompt | null
    /** Counts the changes of the prompt on show (a new id, none, or a
     *  refresh), so the HUD knows when to draw. */
    readonly version: number
    /** The texts of the prompt on show changed: draw it again. */
    refresh(): void
    /** Forget the prompt on show (after a jump of the player). */
    reset(): void
}

export function createInteractions(): Interactions {
    const providers: InteractProvider[] = []
    let current: Prompt | null = null
    let currentId = ''
    let version = 0
    const ctx: InteractContext = {
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        riding: null,
        isCurrent: (id) => currentId !== '' && id === currentId,
    }

    function better(a: Prompt, b: Prompt | null): boolean {
        if (!b) {
            return true
        }
        if (a.priority !== b.priority) {
            return a.priority > b.priority
        }
        // The prompt on show keeps its place against a near rival.
        if (b.id === currentId) {
            return a.distance < b.distance - SWITCH_MARGIN
        }
        if (a.id === currentId) {
            return a.distance <= b.distance + SWITCH_MARGIN
        }
        return a.distance < b.distance
    }

    return {
        register(provider) {
            providers.push(provider)
            return () => {
                const i = providers.indexOf(provider)
                if (i >= 0) {
                    providers.splice(i, 1)
                }
            }
        },
        update(at) {
            ctx.x = at.x
            ctx.y = at.y
            ctx.z = at.z
            ctx.yaw = at.yaw
            ctx.riding = at.riding
            let best: Prompt | null = null
            for (let i = 0; i < providers.length; i++) {
                const p = providers[i](ctx)
                if (!p || (ctx.riding !== null && p.riding !== true)) {
                    continue
                }
                if (better(p, best)) {
                    best = p
                }
            }
            const id = best ? best.id : ''
            if (id !== currentId || best !== current) {
                if (id !== currentId) {
                    version++
                }
                currentId = id
                current = best
            }
            return current
        },
        current: () => current,
        get version() {
            return version
        },
        refresh() {
            version++
        },
        reset() {
            if (current) {
                version++
            }
            current = null
            currentId = ''
        },
    }
}

// --- Activities ----------------------------------------------------------------

export interface Activity {
    /** A short name, for example 'archery'. */
    id: string
    /** Called once, under the fade, when the activity starts. */
    start(): void
    /** Called each frame while no menu shows. The activity owns the camera
     *  (renderer.setWalkView) and its input. */
    step(dt: number): void
    /** Called once when the activity ends, for any reason. */
    stop(): void
    /** A menu shows over the activity (true) or went away (false). */
    setPaused?(paused: boolean): void
    /** Where the walker stands after the activity. Default: where the
     *  walker was. */
    exitSpot?(): { x: number; z: number; yaw: number } | null
    /** Where the sound listener is. Default: the walker. */
    listener?(): { x: number; y: number; z: number }
}
