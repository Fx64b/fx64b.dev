// A test range for the dev page and the tests, until (or where) the island
// has no archery range: a shooting line and three targets at 20, 40 and
// 60 m in the direction `heading`, the face centres 1.3 m above the ground.
import type { ArcheryRange } from '../../shared/island'

export const FACE_HEIGHT = 1.3

export function makeTestRange(
    x: number,
    z: number,
    heading: number,
    height: (x: number, z: number) => number,
    distances: readonly number[] = [20, 40, 60],
    lateral: readonly number[] = [-4, 0, 4]
): ArcheryRange {
    const fx = Math.cos(heading)
    const fz = Math.sin(heading)
    // Right of the archer: (-fz, fx).
    const targets = distances.map((d, i) => {
        const side = lateral[i] ?? 0
        const tx = x + fx * d - fz * side
        const tz = z + fz * d + fx * side
        return {
            position: { x: tx, y: height(tx, tz) + FACE_HEIGHT, z: tz },
            radius: d <= 30 ? 0.4 : 0.61,
            distance: d,
        }
    })
    return {
        shootingLine: { x, y: height(x, z), z },
        heading,
        width: 14,
        targets,
    }
}
