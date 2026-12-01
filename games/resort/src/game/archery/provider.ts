// The prompt of the archery range for the interaction system
// (game/interact.ts): "Archery - Shoot (E)" when the walker stands at the
// shooting line.
import type { ArcheryRange } from '../../shared/island'
import { type InteractProvider, PRIORITY, type Prompt } from '../interact'

/** The prompt shows this far behind the line and this far in front of it,
 *  and up to this far past the ends of the line, in m. */
export const PROMPT_BEHIND = 4
export const PROMPT_AHEAD = 1.5
export const PROMPT_SIDE = 1
/** The prompt on show stays this much further out, in m. */
export const PROMPT_LEAVE = 1

/** Where (x, z) is from the line: along the shots and along the line. */
export function lineOffset(
    range: ArcheryRange,
    x: number,
    z: number
): { ahead: number; side: number } {
    const fx = Math.cos(range.heading)
    const fz = Math.sin(range.heading)
    const dx = x - range.shootingLine.x
    const dz = z - range.shootingLine.z
    return { ahead: dx * fx + dz * fz, side: -dx * fz + dz * fx }
}

/** True if a walker at (x, z) is at the shooting line. `grow` widens the
 *  area (for the prompt on show). */
export function atShootingLine(
    range: ArcheryRange,
    x: number,
    z: number,
    grow = 0
): boolean {
    const o = lineOffset(range, x, z)
    return (
        o.ahead >= -PROMPT_BEHIND - grow &&
        o.ahead <= PROMPT_AHEAD + grow &&
        Math.abs(o.side) <= range.width / 2 + PROMPT_SIDE + grow
    )
}

export interface ArcheryPromptOptions {
    /** Start the activity (the flow's startActivity). */
    run(): void
    /** A short line under the title, e.g. the best round. Read each time
     *  the prompt comes up. */
    subtitle?(): string | undefined
}

/** The provider of the range prompt. It does not allocate per frame. */
export function archeryProvider(
    range: ArcheryRange,
    opts: ArcheryPromptOptions
): InteractProvider {
    const prompt: Prompt = {
        id: 'archery',
        title: 'Archery',
        eyebrow: 'Archery range',
        action: 'Shoot',
        priority: PRIORITY.activity,
        distance: 0,
        run: () => opts.run(),
    }
    return (ctx) => {
        if (ctx.riding) {
            return null
        }
        const current = ctx.isCurrent(prompt.id)
        if (!atShootingLine(range, ctx.x, ctx.z, current ? PROMPT_LEAVE : 0)) {
            return null
        }
        if (!current) {
            prompt.subtitle = opts.subtitle?.()
        }
        prompt.distance = Math.hypot(
            ctx.x - range.shootingLine.x,
            ctx.z - range.shootingLine.z
        )
        return prompt
    }
}
