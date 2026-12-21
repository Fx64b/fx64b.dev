// Fairway course module: seeds, the versioned hole generator, ground
// queries and playability checks. No Three.js and no DOM.
export { createRng, hashString, sfc32 } from './prng'
export type { Rng } from './prng'
export {
    LAUNCH_DATE,
    addDays,
    archiveDates,
    dailySeed,
    holeNumberFor,
    parseDateSeed,
    randomSeed,
} from './seed'
export {
    CURRENT_VERSION,
    GENERATORS,
    LEGACY_LINK_VERSION,
    VERSION_SCHEDULE,
    generateDailyHole,
    generateHole,
    versionForDate,
    versionForSeed,
    versionInSchedule,
} from './versions'
export type { GenerateOptions, HoleGenerator, ScheduleEntry } from './versions'
export type { HoleOptions } from './options'
export {
    COURSE_HOLES,
    COURSE_MIN_VERSION,
    coursePar,
    planCourse,
} from './course'
export type { CourseHole, CourseOptions, CoursePlan } from './course'
export { GREEN_SEAM, createGround } from './ground'
export type { Ground } from './ground'
export { CLUB_CARRY, holeLength, validateHole } from './validate'
export type { ValidationResult } from './validate'
