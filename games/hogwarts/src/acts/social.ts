/* Talking to people: first meetings, small talk, time together, gifts,
   stage scenes, quest steps, duels and dates. */
import { advanceQuest, stepsWith } from '../core/quests'
import { TEACHER } from '../core/routine'
import { addXp, energy, friend, item, level, note, rel, stage, stat, trait } from '../core/stats'
import { G, type Subject, dayStamp, weekStamp } from '../core/state'
import { lessonAt, visitWeekend } from '../core/time'
import { CHARS } from '../data/chars/registry'
import type { Chat } from '../data/chars/types'
import { ITEMS } from '../data/items'
import { personById } from '../data/people'
import { STAFF_CHAT } from '../data/staffchat'
import { duel } from '../duel/duel'
import { endPart, on, refresh } from '../flow'
import { modules } from '../modules'
import { sparkle, V } from '../ui/view'
import { type Dlg, type Opt, play, talking } from '../ui/talk'
import type { Mood } from '../gfx/people'

const pick = <T>(a: T[]) => a[(Math.random() * a.length) | 0]
const line = (c: Chat): [string, Mood] => (typeof c === 'string' ? [c, 'calm'] : c)

/* Stage scenes wait here until the current scene is over. */
const pending: [string, number][] = []
function stageScenes(id: string, st: number, up: boolean) {
    const c = CHARS[id]
    if (!c) {
        return
    }
    const k = `st.${id}.${st}`
    if (G.flags[k] || !c.stages[st]) {
        return
    }
    if (up ? st >= 3 : st <= 1) {
        pending.push([id, st])
    }
}
async function playPending() {
    while (pending.length) {
        const [id, st] = pending.shift()
        const k = `st.${id}.${st}`
        if (G.flags[k]) {
            continue
        }
        G.flags[k] = true
        rel(id).lvl = Math.max(rel(id).lvl, st)
        await play((d) => CHARS[id].stages[st](d))
    }
}

function giftValue(id: string, it: string): 'love' | 'like' | 'meh' | 'hate' {
    const p = personById(id)
    const tags = ITEMS[it]?.tags || []
    if (tags.some((t) => p.hates.includes(t))) {
        return 'hate'
    }
    const n = tags.filter((t) => p.likes.includes(t)).length
    if (n >= 2 || (n === 1 && p.likes[0] === tags.find((t) => p.likes.includes(t)))) {
        return 'love'
    }
    return n ? 'like' : 'meh'
}

const hangSeen = (id: string): number[] => ((G.flags.hang ||= {})[id] ||= [])

/** The talk menu for one person. */
export async function talkTo(id: string) {
    if (talking()) {
        return
    }
    const p = personById(id)
    if (!p) {
        return
    }
    const r = rel(id)
    const c = CHARS[id]
    const today = dayStamp()
    // first meeting
    if (!r.met) {
        r.met = true
        stat('met')
        if (c) {
            await play((d) => c.intro(d))
        } else {
            await play(async (d) => {
                await d.say(id, `${p.name}. ${p.role}.`, 'calm')
                await d.narr(p.about)
            })
        }
        r.talk = today
        if (!p.staff) {
            friend(id, 2, true)
        }
        await playPending()
        refresh()
        return
    }
    let again = true
    while (again) {
        again = false
        const opts: (Opt & { go: () => Promise<boolean | void> })[] = []
        const chatted = r.talk === today
        opts.push({
            t: chatted ? 'Chat a little more' : 'Chat',
            go: async () => {
                const pool = c
                    ? stage(id) <= 1
                        ? c.chat.cold
                        : stage(id) <= 3
                          ? c.chat.new
                          : stage(id) <= 5
                            ? c.chat.friend
                            : c.chat.close
                    : STAFF_CHAT[id] || ['Hello.']
                const [t, m] = line(pick(pool))
                await play((d) => d.say(id, t, m))
                if (!chatted) {
                    r.talk = today
                    if (!p.staff) {
                        friend(id, 2 + (G.traits.kindness >= 40 ? 1 : 0))
                    }
                }
            },
        })
        // quest steps with this person
        for (const { id: qid, step } of stepsWith(id, G.part)) {
            opts.push({
                t: step.act || step.text,
                need: step.need,
                go: async () => {
                    const res: { ok: boolean | void } = { ok: true }
                    await play(async (d) => {
                        res.ok = await step.run(d)
                    })
                    if (res.ok !== false) {
                        advanceQuest(qid)
                    }
                },
            })
        }
        if (!p.staff) {
            opts.push({
                t: 'Spend time together',
                need: () =>
                    G.acted
                        ? 'You have done something already in this part of the day'
                        : r.hang === today
                          ? 'Not again today'
                          : G.energy < 10
                            ? 'Too tired'
                            : G.part === 3
                              ? 'Not at night'
                              : lessonAt(G)
                                ? 'Not during a lesson'
                                : true,
                go: async () => {
                    energy(-10, true)
                    r.hang = today
                    await hangOut(id)
                    stat('hang')
                    G.acted = true
                    await playPending()
                    await endPart()
                    return true
                },
            })
            const gifts = Object.keys(G.inv).filter((k) => ITEMS[k]?.gift)
            if (gifts.length) {
                opts.push({
                    t: 'Give a gift',
                    need: () => (r.gift === weekStamp() ? 'One gift a week' : true),
                    go: async () => {
                        await giveGift(id, gifts)
                    },
                })
            }
            opts.push({
                t: 'Ask for a friendly duel',
                need: () =>
                    G.acted
                        ? 'You have done something already in this part of the day'
                        : G.energy < 20
                          ? 'Too tired'
                          : lessonAt(G)
                            ? 'Not during a lesson'
                            : G.part === 3
                              ? 'Not at night'
                              : stage(id) < 3 && stage(id) > 1
                                ? 'You do not know them well enough'
                                : true,
                go: async () => {
                    energy(-20, true)
                    const lines = c?.duel
                    await play((d) => d.say(id, lines?.ask || 'A duel? All right. Wands ready!', 'happy'))
                    const won = await duel(id, { friendly: true })
                    await play((d) => d.say(id, won ? lines?.win || 'Well done!' : lines?.lose || 'Better luck next time.', won ? 'shock' : 'happy'))
                    friend(id, won ? 3 : 4)
                    trait(won ? 'ambition' : 'courage', 1)
                    G.acted = true
                    await playPending()
                    await endPart()
                    return true
                },
            })
            if (c?.romance && G.year >= 5) {
                const rr = r
                opts.push({
                    t: rr.partner ? 'Go on a date' : rr.dates ? 'Another date in Hogsmeade' : 'Ask to Hogsmeade, as a date',
                    hide: () => stage(id) < 5,
                    need: () =>
                        !visitWeekend(G) || G.part > 1
                            ? 'Only on a Hogsmeade day, by day'
                            : G.acted
                              ? 'You have done something already in this part of the day'
                              : Object.values(G.rel).some((o) => o.partner) && !rr.partner
                                ? 'You already have a partner'
                                : true,
                    go: async () => {
                        if (!rr.dates) {
                            let yes = false
                            await play(async (d) => {
                                yes = await c.romance.ask(d)
                            })
                            if (!yes) {
                                return
                            }
                        }
                        const k = Math.min(rr.dates || 0, c.romance.dates.length - 1)
                        await play((d) => c.romance.dates[k](d))
                        rr.dates = (rr.dates || 0) + 1
                        friend(id, 6)
                        if (rr.dates === 2 && !rr.partner) {
                            rr.partner = true
                            await play((d) => c.romance.partner(d))
                            note(`You and ${p.short} are together now.`)
                        }
                        G.acted = true
                        await endPart()
                        return true
                    },
                })
            }
        } else {
            // teachers give extra lessons in the evening
            const subj = p.subject as Subject | undefined
            const teaches = subj && TEACHER[subj] && TEACHER[subj](G.year) === id
            if (teaches) {
                opts.push({
                    t: 'Ask for extra help with ' + subj,
                    need: () =>
                        G.part !== 2
                            ? 'In the evening'
                            : G.acted
                              ? 'You have done something already in this part of the day'
                              : G.energy < 15
                                ? 'Too tired'
                                : true,
                    go: async () => {
                        energy(-15, true)
                        await play(async (d) => {
                            await d.say(id, 'Very well. Sit down. We will go through it again, slowly.', 'calm')
                            await d.narr('An hour later, your head is full, but things make more sense.')
                        })
                        addXp(subj, 22 + level(subj) * 2)
                        trait('ambition', 1)
                        G.acted = true
                        await endPart()
                        return true
                    },
                })
            }
        }
        opts.push({ t: 'Goodbye', go: async () => {} })
        let k = 0
        await play(async (d) => {
            k = await d.choose(opts)
        })
        const res = await opts[k].go()
        await playPending()
        if (res === true) {
            break // the part of the day is over
        }
        again = k < opts.length - 1 && V.actors.some((a) => a.id === id) && G.part !== 3
    }
    refresh()
}

async function hangOut(id: string) {
    const c = CHARS[id]
    const p = personById(id)
    const seen = hangSeen(id)
    const st = stage(id)
    const fits = (c?.hang || [])
        .map((h, i) => ({ h, i }))
        .filter(({ h }) => (h.min ?? 2) <= Math.max(2, st) && (h.year ?? 1) <= G.year && (!h.at || !h.at.length || h.at.includes(G.place)))
    const fresh = fits.filter(({ i }) => !seen.includes(i))
    const one = fresh[0] || null
    if (one) {
        seen.push(one.i)
        await play((d) => one.h.scene(d))
        sparkle(V.actors.find((a) => a.id === id)?.x ?? 0, V.actors.find((a) => a.id === id)?.y ?? 0, '#ffd76a')
        return
    }
    // nothing new: a quiet, pleasant time
    const generic = [
        `You and ${p.short} talk about lessons, teachers and nothing at all.`,
        `You and ${p.short} sit together for a while. It is easy, and nice.`,
        `${p.short} tells you a story about home. You laugh a lot.`,
        `You help ${p.short} with homework, and ${p.pron === 'she' ? 'she' : p.pron === 'he' ? 'he' : 'they'} help you with yours.`,
    ]
    await play((d: Dlg) => d.narr(pick(generic)))
    friend(id, 4)
}

async function giveGift(id: string, gifts: string[]) {
    const c = CHARS[id]
    let k = 0
    await play(async (d) => {
        k = await d.choose([...gifts.map((g) => `${ITEMS[g].name} (${G.inv[g]})`), 'Not now'])
    })
    if (k >= gifts.length) {
        return
    }
    const it = gifts[k]
    item(it, -1, true)
    rel(id).gift = weekStamp()
    const v = giftValue(id, it)
    const say = c?.gift[v] || { love: 'I love it!', like: 'Thank you!', meh: 'Oh. Thanks.', hate: 'Er... why?' }[v]
    await play((d) => d.say(id, say, v === 'hate' ? 'cross' : v === 'meh' ? 'calm' : 'happy'))
    friend(id, { love: 12, like: 7, meh: 2, hate: -6 }[v])
    if (v === 'love' || v === 'like') {
        trait('kindness', 1)
        const a = V.actors.find((x) => x.id === id)
        if (a) {
            sparkle(a.x, a.y, '#ff9ab8')
        }
    }
    stat('gifts')
}

modules.push(() => {
    on.talk = (id) => talkTo(id)
    import('../core/stats').then(({ onStage }) => onStage.push(stageScenes))
    on.marks.push((id) => {
        const p = personById(id)
        if (!p) {
            return
        }
        if (stepsWith(id, G.part).length) {
            return '!'
        }
        if (!p.staff && !rel(id).met) {
            return '?'
        }
        return undefined
    })
    // Students who were sad to be ignored for long drift a little.
    on.week.push(() => {
        for (const id in G.rel) {
            const r = G.rel[id]
            if (r.v > 30 && dayStamp() - Math.max(r.talk, r.hang) > 14) {
                r.v -= 2
            }
        }
    })
})
