/* The shape of a classmate's content: lines, scenes and a personal quest.
   Each classmate has one file in this folder. Scenes are async functions
   that use the dialogue API (ui/talk.ts) and the stats API (core/stats.ts). */
import type { Dlg } from '../../ui/talk'
import type { QuestDef } from '../../core/quests'
import type { Mood } from '../../gfx/people'

export type Scene = (d: Dlg) => Promise<void>

/** A line of small talk: text, and the mood of the speaker. */
export type Chat = string | [string, Mood]

export interface HangOut {
    /** A short label for the journal, e.g. "Feeding the giant squid". */
    title: string
    /** Only in these places (place ids); empty or undefined = anywhere. */
    at?: string[]
    /** The lowest friendship stage for it (see core/stats REL_LVL: 2 Stranger, 3 Acquaintance, 4 Friend, 5 Good friend, 6 Close friend). */
    min?: number
    /** The lowest school year. */
    year?: number
    /** The scene. It should offer one choice; the answer that fits the person
        should give more friendship (call friend(id, n) yourself, 3 to 8). */
    scene: Scene
}

export interface CharContent {
    id: string
    /** The first time you talk. Give friendship with friend() if it goes well. */
    intro: Scene
    /** Small talk, picked at random by stage: cold (stage 0-1), new (2-3),
        friend (4-5), close (6-7). Use {name} for the player's name. */
    chat: { cold: Chat[]; new: Chat[]; friend: Chat[]; close: Chat[] }
    /** Reactions to gifts. */
    gift: { love: string; like: string; meh: string; hate: string }
    /** Time-together scenes. The game picks one that was not seen yet and fits. */
    hang: HangOut[]
    /** Stage scenes, played once when the friendship first reaches that stage:
        3 Acquaintance, 4 Friend, 5 Good friend, 6 Close friend (start the quest
        here with startQuest), 7 Best friend. For rivals also 1 Cold and 0 Rival
        (played when it goes down to it). */
    stages: Partial<Record<number, Scene>>
    /** The personal quest. */
    quest?: QuestDef
    /** Romance, from year 5 and stage 6+: the scene where you ask them to
        Hogsmeade (they say yes when it returns true), the date scenes (one per
        date, in order) and the scene where you become partners (after 2 dates). */
    romance?: { ask: (d: Dlg) => Promise<boolean>; dates: Scene[]; partner: Scene }
    /** Lines when you challenge them to a friendly duel, and after you win or lose. */
    duel?: { ask: string; win: string; lose: string }
}
