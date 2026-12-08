/* Quests: chains of steps. A step is done by an action in a place, or by
   talking to a person, when its conditions are met. */
import type { Dlg } from '../ui/talk'
import { toast } from '../ui/dom'
import { G, dayStamp } from './state'
import { note } from './stats'

export interface QuestStep {
    /** What to do, for the journal ("Find the seeds in the greenhouses at night"). */
    text: string
    /** Do it with an action button in this place ... */
    at?: string
    /** ... with this label ("Search under the benches"). */
    act?: string
    /** ... or by talking to this person (an option in the talk menu, with this label as act). */
    talk?: string
    /** Only in these parts of the day (0 morning .. 3 night). */
    parts?: number[]
    /** Other conditions: true, or a short reason shown on the button. */
    need?: () => true | string
    /** Energy cost of the action (it is a main action unless talk is set). */
    energy?: number
    /** The scene. Return false if the step is not done after all. */
    run: (d: Dlg) => Promise<boolean | void>
}
export interface QuestDef {
    id: string
    name: string
    /** Who gave it (a person id), for the journal. */
    giver?: string
    blurb: string
    steps: QuestStep[]
    /** Called when the last step is done (rewards that are not in the last scene). */
    done?: () => void
}

export const QUESTS: Record<string, QuestDef> = {}
export const addQuest = (q: QuestDef) => {
    QUESTS[q.id] = q
}

export function startQuest(id: string) {
    if (G.quests[id]) {
        return
    }
    G.quests[id] = { step: 0, t: dayStamp() }
    const q = QUESTS[id]
    toast(`New quest: ${q?.name || id}`, 'big')
    note(`Quest started: ${q?.name || id}.`)
}
export const questActive = (id: string) => !!G.quests[id] && !G.quests[id].done
export const questDone = (id: string) => !!G.quests[id]?.done
export function currentStep(id: string): QuestStep | null {
    const st = G.quests[id]
    const q = QUESTS[id]
    if (!st || st.done || !q) {
        return null
    }
    return q.steps[st.step] || null
}
export function advanceQuest(id: string) {
    const st = G.quests[id]
    const q = QUESTS[id]
    if (!st || !q) {
        return
    }
    st.step++
    if (st.step >= q.steps.length) {
        st.done = true
        toast(`Quest done: ${q.name}`, 'big')
        note(`Quest done: ${q.name}.`)
        q.done?.()
    } else {
        toast(`Quest: ${q.steps[st.step].text}`)
    }
}
/** Steps that can be done here and now. */
export function stepsHere(place: string, part: number) {
    const out: { id: string; step: QuestStep }[] = []
    for (const id in G.quests) {
        const s = currentStep(id)
        if (s && !s.talk && s.at === place && (!s.parts || s.parts.includes(part))) {
            out.push({ id, step: s })
        }
    }
    return out
}
export function stepsWith(person: string, part: number) {
    const out: { id: string; step: QuestStep }[] = []
    for (const id in G.quests) {
        const s = currentStep(id)
        if (s && s.talk === person && (!s.parts || s.parts.includes(part)) && (!s.at || s.at === G.place)) {
            out.push({ id, step: s })
        }
    }
    return out
}
