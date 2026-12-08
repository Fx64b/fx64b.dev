/*
 * The school: the school year, the students and the teachers, the four houses,
 * lessons, meals, Hogsmeade weekends, Quidditch, exams and the House Cup.
 *
 * The school year is the clock of the game. Students are here only during the
 * three terms. Each day has a fixed plan: breakfast, two lessons, free time,
 * dinner and the night. Students walk between their house, the Great Hall and
 * the classrooms, so the castle layout decides how many arrive in time.
 */
import { DAYLEN, DEF, N } from './config'
import { freeNear, gain, puff, toast } from './helpers'
import { door, frontTile, walkCost } from './path'
import { follow, goTo, spawnVillager } from './people'
import { bAt, bmap, terrain } from './state'
import { GV } from './vars'
import { STX, STY, Z_CASTLE, zone } from './world'

/* ---------- the houses ---------- */
export const HOUSES = [
    { name: 'Gryffindor', key: 'gryff', col: '#ae2a2e', trait: 'brave' },
    { name: 'Hufflepuff', key: 'huff', col: '#d9a72a', trait: 'loyal' },
    { name: 'Ravenclaw', key: 'raven', col: '#2f58a8', trait: 'clever' },
    { name: 'Slytherin', key: 'slyth', col: '#2b7a4b', trait: 'ambitious' },
]
export const TOWER = ['gryff', 'huff', 'raven', 'slyth']

/* ---------- the clock ---------- */
/* Parts of the school year: name, length in seconds and the season shown
   (0 spring, 1 summer, 2 autumn, 3 winter). */
export const PARTS = [
    { name: 'Autumn term', len: 180, se: 2 },
    { name: 'Spring term', len: 150, se: 3 },
    { name: 'Summer term', len: 150, se: 0 },
    { name: 'Summer holidays', len: 60, se: 1 },
]
export const YEARLEN = PARTS.reduce((n?, p?) => n + p.len, 0)
/** The first students arrive this many seconds into the game. */
export const FIRST = 150
/** Exams take the last seconds of the summer term. */
export const EXAMS = 30
export function clock() {
    const t = (GV.S ? GV.S.t : 0) - FIRST
    if (t < 0) {
        return { year: 0, part: 3, pt: t + FIRST, plen: FIRST }
    }
    const year = Math.floor(t / YEARLEN) + 1,
        yt = t % YEARLEN
    let a = 0
    for (let p = 0; p < 4; p++) {
        if (yt < a + PARTS[p].len) {
            return { year, part: p, pt: yt - a, plen: PARTS[p].len }
        }
        a += PARTS[p].len
    }
    return { year, part: 3, pt: 0, plen: PARTS[3].len }
}
export const inTerm = () => clock().part < 3
export const schoolSeason = () => PARTS[clock().part].se

/* ---------- subjects ---------- */
/* room: the building kind that teaches it. from: the first year that takes it.
   ghost: needs no teacher. night: taught only at night. */
export const SUBJECTS = {
    charms: { name: 'Charms', room: 'charms', from: 1 },
    transfig: { name: 'Transfiguration', room: 'transfig', from: 1 },
    potions: { name: 'Potions', room: 'potions', from: 1 },
    dada: { name: 'Defence Against the Dark Arts', room: 'dada', from: 1 },
    herb: { name: 'Herbology', room: 'greenhouse', from: 1 },
    history: { name: 'History of Magic', room: 'history', from: 1, ghost: 1 },
    astro: { name: 'Astronomy', room: 'astro', from: 1, night: 1 },
    divin: { name: 'Divination', room: 'divin', from: 3 },
    creatures: { name: 'Care of Magical Creatures', room: 'paddock', from: 3 },
}
export const SUBJ_KEYS = Object.keys(SUBJECTS)
const ROOM_SUBJ = Object.fromEntries(
    SUBJ_KEYS.map((k?) => [SUBJECTS[k].room, k])
)
/** The subject a building teaches, or ''. */
export const subjOf = (b?) => ROOM_SUBJ[b.t] || ''
export const subjectsFor = (yr?) =>
    SUBJ_KEYS.filter((k?) => !SUBJECTS[k].night && SUBJECTS[k].from <= yr)

/* ---------- the day ---------- */
/* Slots of a day, as fractions of DAYLEN. The night starts as the sky darks. */
const SLOTS: [number, string][] = [
    [0, 'meal'],
    [0.06, 'lesson'],
    [0.27, 'lesson'],
    [0.48, 'free'],
    [0.56, 'meal'],
    [0.62, 'night'],
]
function slotAt(p?) {
    let k = 0
    for (let i = 0; i < SLOTS.length; i++) {
        if (p >= SLOTS[i][0]) {
            k = i
        }
    }
    return k
}
const slotLen = (k?) =>
    ((k + 1 < SLOTS.length ? SLOTS[k + 1][0] : 1) - SLOTS[k][0]) * DAYLEN

/* ---------- state ---------- */
export function schoolInit(s?) {
    s.sch = {
        roll: [],
        teach: [],
        pts: [0, 0, 0, 0],
        rep: 30,
        cups: 0,
        cupBy: [0, 0, 0, 0],
        lastCup: -1,
        joy: 0.4,
        fed: 1,
        safe: 1,
        part: 3,
        year: 0,
        slot: -1,
        slotKey: '',
        nextId: 1,
        res: null,
        hist: [],
        match: [false, false, false],
        weekend: [],
        visits: 0,
        sorted: null,
        news: '',
        lessons: 0,
        books: 0,
        grads: 0,
    }
}
const S = () => GV.S
const sch = () => GV.S.sch
/** Students who are at school now. */
export const present = () => sch().roll.filter((u?) => u.here)
export const studentCount = () => present().length
export function houseTower(h?) {
    return GV.S.b.find((b?) => b.o === 0 && !b.dead && b.t === TOWER[h])
}
/** Beds in a house tower: 20, 40 when upgraded. */
export const bedsOf = (b?) => (b ? DEF[b.t].beds * (b.lvl || 1) : 0)
export function bedsFor(h?) {
    return bedsOf(houseTower(h))
}
export const allBeds = () => [0, 1, 2, 3].reduce((n?, h?) => n + bedsFor(h), 0)
export const letters = () =>
    GV.S.b.filter((b?) => b.o === 0 && !b.dead && b.t === 'owlery').length *
    DEF.owlery.owls
export const staffBeds = () =>
    GV.S.b
        .filter((b?) => b.o === 0 && !b.dead && b.t === 'staff')
        .reduce((n?, b?) => n + DEF.staff.staffBeds, 0)
/** How many first-years want to come, from the school's name. */
export const demand = () => Math.round(10 + sch().rep * 0.5)
export const rooms = () =>
    GV.S.b.filter((b?) => b.o === 0 && !b.dead && subjOf(b))
/** Classrooms with a teacher, or a ghost. */
export const staffed = (b?) => SUBJECTS[subjOf(b)].ghost || !!b.teacher
/* Hufflepuffs help with the work in the kitchens and greenhouses. */
function houseHelp() {
    const n = present().length
    GV.hufflepuffHelp = n
        ? (0.25 * present().filter((u?) => u.house === 1).length) / n
        : 0
}

/* ---------- people of the school ---------- */
function newStudent(house?, yr?) {
    const s = sch()
    return {
        id: s.nextId++,
        house,
        yr,
        hap: 0.6,
        cred: 0,
        att: 0,
        off: 0,
        sub: {},
        hurt: 0,
        here: false,
        x: STX + 1,
        y: STY + 2.5,
        path: null,
        pi: 0,
        walk: Math.random() * 5,
        moving: false,
        face: 1,
        v: (Math.random() * 5) | 0,
        dest: null,
        delay: 0,
        inside: false,
        late: false,
        arr: -1,
        task: '',
        robes: true,
    }
}
/* Students and teachers walk through the castle's halls: a castle building
   of yours is a way through for them, not a wall. */
const hallCost = (i?) => {
    const b = bmap[i]
    if (b && b.o === 0 && zone[i] === Z_CASTLE) {
        return 1.3
    }
    return walkCost(i)
}
/* The tile in front of a building, and the point at its door. */
function walkTo(u?, b?, cost?) {
    cost = cost || hallCost
    if (!b || b.dead) {
        return false
    }
    const d = door(b),
        f = frontTile(b)
    const ok = goTo(
        u,
        f % N,
        (f / N) | 0,
        d[0] + (Math.random() - 0.5) * 0.5,
        d[1] + (Math.random() - 0.5) * 0.4,
        cost
    )
    if (!ok || (!u.path && Math.hypot(u.x - d[0], u.y - d[1]) > 2)) {
        u.path = null
        return false
    }
    return true
}
/* Boats: first-years cross the lake. Water costs no more than grass. */
const boatCost = (i?) => (terrain[i] === 3 ? 1 : hallCost(i))
/* A spot to stand near a building or point when there is nothing to do. */
function strollTo(u?, x?, y?, r?) {
    const t = freeNear(x, y, r || 3)
    goTo(
        u,
        t[0],
        t[1],
        t[0] + (Math.random() - 0.5) * 0.6,
        t[1] + (Math.random() - 0.5) * 0.6,
        hallCost
    )
}
/** Send someone to a building after a short wait, so not all leave at once. */
function send(u?, b?, task?) {
    u.dest = b
    u.task = task
    u.delay = Math.random() * 3
    u.inside = false
    u.late = false
    u.arr = -1
    u.path = null
}

/* ---------- the year ---------- */
function partChanged(from?, to?) {
    const c = clock()
    if (to === 0) {
        startYear(c.year)
    } else if (to === 3 && from === 2) {
        endYear()
    } else if (to === 1) {
        toast(
            'The spring term begins. Snow lies on the grounds. Some students stayed in the castle for Christmas.'
        )
        termNews()
    } else if (to === 2) {
        toast(
            'The summer term begins. Exams come at its end: ' +
                Math.round(EXAMS) +
                ' seconds before the holidays.'
        )
        termNews()
    }
    sch().match = [false, false, false]
}
function termNews() {
    const n = studentCount()
    if (!n) {
        return
    }
    const seats = rooms().filter(staffed).length
    if (!seats) {
        toast(
            'No classroom has a teacher. Build staff rooms so teachers can live in the castle.'
        )
    }
}
/** 1 September: the train comes, the first-years are sorted. */
function startYear(year?) {
    const s = sch(),
        S0 = S()
    // Last year's students go up a year.
    for (const u of s.roll) {
        u.yr++
        u.cred = 0
        u.att = 0
        u.off = 0
        u.sub = {}
        u.hurt = 0
    }
    // Unhappy students may not come back.
    const left = s.roll.filter((u?) => u.hap < 0.3 && Math.random() < 0.5)
    s.roll = s.roll.filter((u?) => !left.includes(u))
    // New first-years: letters, demand, free beds and wands set the number.
    const beds = allBeds(),
        free = Math.max(0, beds - s.roll.length),
        want = demand(),
        owls = letters(),
        wands = Math.floor(S0.res.wands)
    const n = Math.max(0, Math.min(want, owls, free, wands))
    S0.res.wands -= n
    const counts = [0, 0, 0, 0]
    for (let i = 0; i < n; i++) {
        // The hat sorts at random, about a quarter to each house.
        const w = [1, 1, 1, 1].map((x?, h?) => x + (Math.random() - 0.5) * 0.6)
        let r = Math.random() * w.reduce((a?, b?) => a + b, 0),
            h = 0
        while (h < 3 && (r -= w[h]) > 0) {
            h++
        }
        counts[h]++
        s.roll.push(newStudent(h, 1))
    }
    s.sorted = { counts, n, year }
    // Robes: one set for every student.
    let robes = Math.floor(S0.res.cloth)
    for (const u of s.roll) {
        u.robes = robes > 0
        if (robes > 0) {
            robes--
        }
    }
    S0.res.cloth = Math.max(0, S0.res.cloth - s.roll.length)
    // Fees.
    let fee = 0
    for (const u of s.roll) {
        fee += u.house === 3 ? 11 : 8
    }
    if (fee) {
        gain('gold', fee, GV.keep.cx, GV.keep.cy)
    }
    // Everyone arrives at the station and makes their way up.
    const boat = GV.S.b.find((b?) => b.t === 'boathouse' && b.o === 0)
    let k = 0
    for (const u of s.roll) {
        u.here = true
        u.x = STX + 1 + (Math.random() - 0.5) * 2
        u.y = STY + 2.6 + Math.random() * 0.8
        u.path = null
        u.inside = false
        u.task = 'arrive'
        u.dest = GV.keep
        u.delay = 1 + (k++ % 40) * 0.25
        u.boat = u.yr === 1 && !!boat
        u.hap = Math.max(0.35, u.hap)
        if (u.yr === 1 && !boat) {
            u.hap -= 0.1
        }
        if (!u.robes) {
            u.hap -= 0.1
        }
    }
    const why = []
    if (n < want) {
        if (owls <= n) {
            why.push(
                owls
                    ? 'only ' + owls + ' letters could be sent'
                    : 'no owlery sent letters'
            )
        }
        if (free <= n) {
            why.push(
                beds ? 'only ' + free + ' beds were free' : 'no house has beds'
            )
        }
        if (wands <= n) {
            why.push(wands ? 'only ' + wands + ' wands were ready' : 'no wands')
        }
    }
    toast(
        '1 September, year ' +
            year +
            '. The Hogwarts Express arrives with ' +
            s.roll.length +
            ' students. ' +
            (n
                ? 'The Sorting Hat sorts ' +
                  n +
                  ' first-years: ' +
                  HOUSES.map((h?, i?) => h.name + ' ' + counts[i]).join(', ') +
                  '.'
                : 'No first-years came.') +
            (why.length
                ? ' Fewer came than wanted to: ' + why.join(', ') + '.'
                : '') +
            (fee ? ' Fees: ' + fee + ' Galleons.' : '')
    )
    GV.chron?.(
        'Year ' +
            year +
            ' began with ' +
            s.roll.length +
            ' students and ' +
            n +
            ' first-years.'
    )
    assignTeachers()
    s.slot = -1
}
/** Exams are over: results, the House Cup and the train home. */
function examResults() {
    const s = sch(),
        P = present()
    if (!P.length) {
        s.res = null
        return
    }
    const byYear = {}
    let sum = 0,
        grant = 0
    for (const u of P) {
        const exp = Math.max(1, u.off)
        let g = (u.cred / exp) * (S().tech.study ? 1.1 : 1)
        if (u.house === 2) {
            g *= 1.12
        }
        g = Math.max(0, Math.min(1.2, g))
        u.grade = g
        sum += g
        const by = (byYear[u.yr] = byYear[u.yr] || [0, 0])
        by[0] += g
        by[1]++
        const big = u.yr === 5 || u.yr === 7
        grant += g * 3 * (big ? 2 : 1)
        s.pts[u.house] += g >= 0.8 ? 10 : g >= 0.6 ? 5 : g < 0.35 ? -5 : 0
    }
    const avg = sum / P.length
    grant = Math.round(grant)
    s.res = {
        avg,
        n: P.length,
        grant,
        byYear: Object.fromEntries(
            Object.entries<any>(byYear).map(([k, v]) => [k, v[0] / v[1]])
        ),
    }
    if (grant) {
        gain('gold', grant, GV.keep.cx, GV.keep.cy)
    }
    s.rep = Math.max(
        0,
        Math.min(100, s.rep + (avg - 0.55) * 40 + (s.safe - 0.7) * 10)
    )
    toast(
        'Exams are over. Average result: ' +
            gradeWord(avg) +
            ' (' +
            Math.round(avg * 100) +
            '%). The Ministry sends ' +
            grant +
            ' Galleons. The name of the school is ' +
            repWord(s.rep).toLowerCase() +
            '.'
    )
}
function endYear() {
    const s = sch()
    // The House Cup at the leaving feast.
    let best = 0
    for (let h = 1; h < 4; h++) {
        if (s.pts[h] > s.pts[best]) {
            best = h
        }
    }
    const P = present()
    if (P.length) {
        s.cups++
        s.cupBy[best]++
        s.lastCup = best
        s.rep = Math.min(100, s.rep + 3)
        toast(
            'The leaving feast. The House Cup goes to ' +
                HOUSES[best].name +
                ' with ' +
                s.pts[best] +
                ' points. The Great Hall is hung in ' +
                HOUSES[best].name +
                ' colours.'
        )
        GV.chron?.(
            HOUSES[best].name +
                ' won the House Cup of year ' +
                s.year +
                ' with ' +
                s.pts[best] +
                ' points.'
        )
        s.hist.push({
            year: s.year,
            cup: best,
            pts: s.pts.slice(),
            avg: s.res ? s.res.avg : 0,
            n: P.length,
        })
    }
    s.pts = [0, 0, 0, 0]
    // Everyone takes the train home. Seventh-years leave the school for good.
    const grads = P.filter((u?) => u.yr >= 7)
    s.grads += grads.length
    let stay = 0
    for (const u of grads) {
        if (Math.random() < 0.2) {
            stay++
            spawnVillager(false)
        }
    }
    s.roll = s.roll.filter((u?) => u.yr < 7)
    const st = station()
    for (const u of present()) {
        u.task = 'leave'
        u.dest = st
        u.delay = Math.random() * 6
        u.inside = false
    }
    for (const t of s.teach) {
        t.task = 'night'
    }
    if (grads.length) {
        toast(
            grads.length +
                ' seventh-years graduate.' +
                (stay
                    ? ' ' +
                      stay +
                      (stay === 1 ? ' of them stays' : ' of them stay') +
                      ' and makes a home in Hogsmeade.'
                    : '')
        )
    }
}
const station = () =>
    GV.S.b.find((b?) => b.t === 'station' && b.o === 0 && !b.dead) || null
export const gradeWord = (g?) =>
    g >= 0.95
        ? 'Outstanding'
        : g >= 0.8
          ? 'Exceeds Expectations'
          : g >= 0.6
            ? 'Acceptable'
            : g >= 0.4
              ? 'Poor'
              : g >= 0.2
                ? 'Dreadful'
                : 'Troll'
export const repWord = (r?) =>
    r >= 80
        ? 'Famous'
        : r >= 60
          ? 'Respected'
          : r >= 40
            ? 'Known'
            : r >= 20
              ? 'Little known'
              : 'Doubted'

/* ---------- teachers ---------- */
function assignTeachers() {
    const s = sch(),
        need = rooms().filter((b?) => !SUBJECTS[subjOf(b)].ghost),
        n = staffBeds()
    while (s.teach.length < Math.min(n, need.length)) {
        s.teach.push({
            x: GV.keep.cx,
            y: GV.keep.cy + 1.5,
            path: null,
            pi: 0,
            walk: 0,
            moving: false,
            face: 1,
            v: (Math.random() * 5) | 0,
            room: null,
            task: '',
            delay: 0,
            inside: false,
        })
    }
    s.teach.length = Math.min(s.teach.length, n, need.length)
    for (const b of GV.S.b) {
        b.teacher = null
    }
    need.forEach((b?, i?) => {
        if (i < s.teach.length) {
            b.teacher = s.teach[i]
            s.teach[i].room = b
        }
    })
}

/* ---------- each slot of the day ---------- */
function newSlot(kind?, k?) {
    const s = sch(),
        c = clock(),
        P = present().filter((u?) => u.task !== 'leave')
    // Close the slot that ends: lessons give credit to those who came in time.
    closeSlot()
    s.slotKind = kind
    s.slotT = GV.S.t
    s.slotLen = slotLen(k)
    if (c.part === 2 && c.plen - c.pt <= EXAMS && kind !== 'night') {
        kind = 'exam'
    }
    const wk = weekendNow(c),
        match = matchNow(c)
    if (kind === 'lesson' && (wk || match)) {
        kind = match ? 'match' : 'hogsmeade'
    }
    if (kind === 'free' && match) {
        kind = 'match'
    }
    s.slotKind = kind
    const hall = GV.keep,
        hosp = GV.S.b.find((b?) => b.t === 'hospital' && b.o === 0 && !b.dead)
    for (const u of P) {
        if (u.hurt > 0) {
            if (hosp) {
                send(u, hosp, 'hurt')
            } else {
                send(u, houseTower(u.house) || hall, 'hurt')
            }
        }
    }
    const ok = P.filter((u?) => !(u.hurt > 0))
    switch (kind) {
        case 'meal':
            eatMeal(ok.length)
            for (const u of ok) {
                send(u, hall, 'meal')
            }
            break
        case 'exam':
            for (const u of ok) {
                send(u, hall, 'exam')
            }
            break
        case 'lesson':
            seatLessons(ok)
            break
        case 'night':
            nightPlan(ok)
            break
        case 'match': {
            const pitch = GV.S.b.find(
                (b?) => b.t === 'pitch' && b.o === 0 && !b.dead
            )
            for (const u of ok) {
                if (pitch) {
                    u.dest = null
                    u.task = 'watch'
                    u.delay = Math.random() * 3
                    u.spot = [
                        pitch.x + 0.2 + Math.random() * 3.6,
                        pitch.y + 0.2 + Math.random() * 3.6,
                    ]
                    u.inside = false
                }
            }
            playMatch()
            break
        }
        case 'hogsmeade':
            hogsmeade(ok)
            break
        default:
            freeTime(ok)
    }
    teachersSlot(kind)
}
function weekendNow(c?) {
    if (c.part > 2) {
        return false
    }
    const f = c.pt / c.plen
    return (
        (f > 0.3 && f < 0.3 + 22 / c.plen) || (f > 0.7 && f < 0.7 + 22 / c.plen)
    )
}
function matchNow(c?) {
    if (c.part > 2) {
        return false
    }
    const f = c.pt / c.plen
    return (
        !sch().match[c.part] &&
        f > 0.5 &&
        GV.S.b.some((b?) => b.t === 'pitch' && b.o === 0 && !b.dead)
    )
}
function closeSlot() {
    const s = sch()
    if (s.slotKind !== 'lesson') {
        return
    }
    const books = GV.S.res.books >= 1,
        lib = GV.S.b.filter((b?) => b.t === 'library' && b.o === 0 && !b.dead)
    let held = 0
    for (const u of present()) {
        if (u.task !== 'lesson' || !u.dest) {
            continue
        }
        u.off++
        if (!u.inside) {
            continue
        }
        const b = u.dest,
            sub = subjOf(b)
        held++
        let q = SUBJECTS[sub].ghost ? 0.8 : 1
        if (lib.some((l?) => Math.hypot(l.cx - b.cx, l.cy - b.cy) <= 10)) {
            q *= 1.15
        }
        q *= books ? 1 : 0.7
        q *= 0.6 + 0.6 * u.hap
        if (u.late) {
            q *= 0.5
        }
        u.cred += q
        u.att++
        u.sub[sub] = (u.sub[sub] || 0) + 1
    }
    // Lessons wear out books: about one for every twenty lessons.
    s.books += held / 20
    const used = Math.min(Math.floor(s.books), Math.floor(GV.S.res.books))
    if (used > 0) {
        GV.S.res.books -= used
        s.books -= used
    }
    s.lessons += held
}
/* Give each student a seat for this lesson, in the subject they had least. */
function seatLessons(P?) {
    const free = new Map()
    for (const b of rooms()) {
        if (
            SUBJECTS[subjOf(b)].night ||
            !staffed(b) ||
            b.boggart ||
            b.mess > GV.S.t
        ) {
            continue
        }
        free.set(b, DEF[b.t].seats)
    }
    const order = P.slice().sort(() => Math.random() - 0.5)
    for (const u of order) {
        const subs = subjectsFor(u.yr).sort(
            (a?, c?) => (u.sub[a] || 0) - (u.sub[c] || 0)
        )
        let seat = null
        for (const sub of subs) {
            for (const [b, n] of free) {
                if (n > 0 && subjOf(b) === sub) {
                    seat = b
                    break
                }
            }
            if (seat) {
                break
            }
        }
        if (seat) {
            free.set(seat, free.get(seat) - 1)
            send(u, seat, 'lesson')
        } else {
            // No seat: the lesson is missed. Read in the library, or sit in the common room.
            u.task = 'lesson'
            u.dest = null
            u.off++
            const lib = GV.S.b.find(
                (b?) => b.t === 'library' && b.o === 0 && !b.dead
            )
            send(u, lib || houseTower(u.house) || GV.keep, 'idle')
        }
    }
}
function nightPlan(P?) {
    const astro = GV.S.b.find((b?) => b.t === 'astro' && b.o === 0 && !b.dead)
    let seats = astro && staffed(astro) ? DEF.astro.seats : 0
    const order = P.slice().sort(
        (a?, c?) => (a.sub.astro || 0) - (c.sub.astro || 0)
    )
    for (const u of order) {
        if (seats > 0 && Math.random() < 0.6) {
            seats--
            send(u, astro, 'astro')
            continue
        }
        send(u, houseTower(u.house) || GV.keep, 'night')
    }
}
function freeTime(P?) {
    const lib = GV.S.b.filter((b?) => b.t === 'library' && b.o === 0 && !b.dead)
    const pitch = GV.S.b.find((b?) => b.t === 'pitch' && b.o === 0 && !b.dead)
    for (const u of P) {
        const r = Math.random()
        if (pitch && r < 0.25) {
            u.task = 'fly'
            u.dest = null
            u.delay = Math.random() * 3
            u.spot = [
                pitch.x + 0.3 + Math.random() * 3.4,
                pitch.y + 0.3 + Math.random() * 3.4,
            ]
            u.inside = false
        } else if (lib.length && r < 0.5) {
            send(u, lib[(Math.random() * lib.length) | 0], 'read')
        } else if (r < 0.75) {
            u.task = 'stroll'
            u.dest = null
            u.delay = Math.random() * 3
            u.spot = [GV.keep.cx + (Math.random() - 0.5) * 8, GV.keep.cy + 3]
            u.inside = false
        } else {
            send(u, houseTower(u.house) || GV.keep, 'idle')
        }
    }
    // Free time with things to do lifts the mood.
    sch().joy = Math.min(1, sch().joy + (pitch ? 0.06 : 0.02))
}
/* A Hogsmeade weekend: third-years and older go down to the village. */
function hogsmeade(P?) {
    const S0 = S(),
        inns = S0.b.filter((b?) => b.t === 'tavern' && b.o === 0 && !b.dead),
        shops = S0.b.filter(
            (b?) => b.t === 'honeydukes' && b.o === 0 && !b.dead
        ),
        places = inns.concat(shops)
    const go = P.filter((u?) => u.yr >= 3)
    freeTime(P.filter((u?) => u.yr < 3))
    if (!places.length) {
        freeTime(go)
        return
    }
    for (const u of go) {
        send(u, places[(Math.random() * places.length) | 0], 'visit')
        u.delay = Math.random() * 4
    }
    const s = sch()
    if (s.weekT !== Math.floor(GV.S.t / 20)) {
        s.weekT = Math.floor(GV.S.t / 20)
        toast(
            'A Hogsmeade weekend. ' +
                go.length +
                ' students from the third year up walk down to the village.'
        )
    }
}
/* Students spend money in the village when they get there. */
function visitDone(u?) {
    const S0 = S(),
        b = u.dest
    let g = 1
    if (b.t === 'tavern' && S0.res.ale >= 1) {
        S0.res.ale -= 1
        g = 3
        u.hap = Math.min(1, u.hap + 0.04)
    } else if (b.t === 'honeydukes' && S0.res.sweets >= 1) {
        S0.res.sweets -= 1
        g = 3
        u.hap = Math.min(1, u.hap + 0.05)
    }
    gain('gold', g, b.cx, b.cy)
    sch().visits++
}
function playMatch() {
    const s = sch(),
        c = clock()
    if (c.part > 2 || s.match[c.part]) {
        return
    }
    s.match[c.part] = true
    const pick = [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, 2)
    const [a, b] = pick,
        brave = (h?) => (h === 0 ? 0.08 : 0) + Math.random()
    const win = brave(a) >= brave(b) ? a : b,
        lose = win === a ? b : a
    s.pts[win] += 60
    s.pts[lose] += 20
    s.joy = Math.min(1, s.joy + 0.15)
    toast(
        'Quidditch: ' +
            HOUSES[win].name +
            ' beat ' +
            HOUSES[lose].name +
            '. ' +
            HOUSES[win].name +
            ' wins 60 house points, ' +
            HOUSES[lose].name +
            ' 20.'
    )
}
/* Breakfast and dinner: a meal each, or plain food when the kitchens are short. */
function eatMeal(n?) {
    const r = GV.S.res,
        s = sch()
    if (!n) {
        return
    }
    const fed = Math.min(n, Math.floor(r.meals))
    r.meals -= fed
    const plain = Math.min(n - fed, Math.floor(r.food / 1.5))
    r.food -= plain * 1.5
    s.fed = (fed + plain * 0.6) / n
    if (s.fed < 0.5 && GV.S.t > (s.hungryT || 0)) {
        s.hungryT = GV.S.t + 60
        toast(
            'The students go hungry. Build kitchens next to the Great Hall, and farms in Hogsmeade.'
        )
    }
}
function teachersSlot(kind?) {
    const s = sch()
    for (const t of s.teach) {
        if (kind === 'lesson' && t.room) {
            sendT(t, t.room, 'teach')
        } else if (kind === 'meal' || kind === 'exam') {
            sendT(t, GV.keep, 'meal')
        } else {
            const home = GV.S.b.find(
                (b?) => b.t === 'staff' && b.o === 0 && !b.dead
            )
            sendT(t, home || GV.keep, 'night')
        }
    }
}
function sendT(t?, b?, task?) {
    t.dest = b
    t.task = task
    t.delay = Math.random() * 2
    t.inside = false
    t.path = null
}

/* ---------- each tick ---------- */
export function schoolTick(dt?) {
    const s = sch(),
        c = clock()
    s.year = c.year
    if (c.part !== s.part) {
        const from = s.part
        s.part = c.part
        partChanged(from, c.part)
    }
    if (c.part === 2 && c.plen - c.pt <= 0.5 && !s.examDone) {
        s.examDone = true
        examResults()
    }
    if (c.part !== 2) {
        s.examDone = false
    }
    // Slots of the day while the students are here.
    const p = (GV.S.t % DAYLEN) / DAYLEN,
        k = slotAt(p),
        key = c.year + ':' + Math.floor(GV.S.t / DAYLEN) + ':' + k
    if (c.part < 3 && key !== s.slotKey) {
        s.slotKey = key
        newSlot(SLOTS[k][1], k)
    }
    houseHelp()
    stairsTick()
    // Happiness drifts towards what the school gives.
    if ((s.hapCd = (s.hapCd || 0) - dt) <= 0) {
        s.hapCd = 2
        moodTick()
    }
    for (const u of s.roll) {
        if (u.here) {
            studentStep(u, dt)
        }
    }
    for (const t of s.teach) {
        teacherStep(t, dt)
    }
    s.roll = s.roll.filter((u?) => !u.gone)
    s.teach = s.teach.filter((t?) => !t.gone)
    // New staff rooms or classrooms: find teachers for them.
    if ((s.tCd = (s.tCd || 0) - dt) <= 0) {
        s.tCd = 5
        if (c.part < 3) {
            assignTeachers()
        }
    }
}
/* The Grand Staircase moves now and then. Finite holds it still for a minute. */
function stairsTick() {
    const t = GV.S.t
    for (const b of GV.S.b) {
        if (b.t !== 'grand' || b.o !== 0 || b.dead) {
            continue
        }
        if (b.still > t) {
            b.moving = false
            continue
        }
        if (!b.nextMove) {
            b.nextMove = t + 30 + Math.random() * 30
        }
        if (b.moving && t > b.moveEnd) {
            b.moving = false
            b.nextMove = t + 35 + Math.random() * 30
        } else if (!b.moving && t > b.nextMove) {
            b.moving = true
            b.moveEnd = t + 8
            puff(b.cx, b.cy, 6, '#b8b2a4')
            if (!sch().stairsTold) {
                sch().stairsTold = true
                toast(
                    'The staircases are moving. Students on them wait and come late. Tap the staircase with Finite to hold it still.'
                )
            }
        }
    }
}
function moodTick() {
    const s = sch(),
        P = present()
    if (!P.length) {
        s.joy = Math.max(0.3, s.joy - 0.002)
        return
    }
    const sw = GV.S.res.sweets >= 1 ? 0.05 : 0
    s.joy = Math.max(0, s.joy - 0.0012)
    const bedOk = [0, 1, 2, 3].map((h?) => {
        const n = P.filter((u?) => u.house === h).length
        return n <= bedsFor(h) ? 1 : bedsFor(h) / n
    })
    for (const u of P) {
        const target =
            0.25 +
            0.25 * bedOk[u.house] +
            0.2 * s.fed +
            0.15 * s.joy +
            0.1 * s.safe +
            sw +
            (u.robes ? 0.05 : -0.05) -
            (u.hurt > 0 ? 0.2 : 0)
        u.hap += (Math.max(0, Math.min(1, target)) - u.hap) * 0.05
    }
    s.safe = Math.min(1, s.safe + 0.003)
}
function studentStep(u?, dt?) {
    if (u.hurt > 0) {
        u.hurt -=
            dt * (u.inside && u.dest && u.dest.t === 'hospital' ? 0.4 : 0.15)
        if (u.hurt < 0) {
            u.hurt = 0
        }
    }
    if (u.path) {
        // On a Grand Staircase that is moving: wait until it stops.
        const st = bAt(Math.round(u.x), Math.round(u.y))
        if (st && st.t === 'grand' && st.moving) {
            u.moving = false
            u.stuck = (u.stuck || 0) + dt
            return
        }
        follow(u, dt, u.task === 'arrive' && !u.boat ? 2.2 : 1.7)
        return
    }
    u.moving = false
    if (u.delay > 0) {
        u.delay -= dt
        if (u.delay <= 0) {
            depart(u)
        }
        return
    }
    if (u.task === 'leave' && !u.inside) {
        u.here = false
        u.inside = false
        u.task = ''
        if (u.yr >= 7) {
            u.gone = true
        }
        return
    }
    if (u.dest && !u.inside && u.arr < 0) {
        arrive(u)
    }
}
function depart(u?) {
    u.inside = false
    if (u.task === 'leave') {
        if (!walkTo(u, u.dest)) {
            u.here = false
            if (u.yr >= 7) {
                u.gone = true
            }
        }
        return
    }
    if (u.task === 'arrive' && u.boat) {
        const boat = GV.S.b.find((b?) => b.t === 'boathouse' && b.o === 0)
        if (boat && walkTo(u, boat, boatCost)) {
            u.task = 'boat'
            return
        }
    }
    if (u.task === 'boat') {
        u.task = 'arrive'
    }
    if (u.spot) {
        const [sx, sy] = u.spot
        u.spot = null
        strollTo(u, sx, sy, 1.5)
        return
    }
    if (u.dest && !walkTo(u, u.dest)) {
        // No way there: wait where they are.
        u.arr = GV.S.t
    }
}
function arrive(u?) {
    const s = sch()
    if (u.task === 'boat') {
        // Off the boats and up to the Great Hall.
        u.task = 'arrive'
        u.delay = 0.5
        return
    }
    if (!u.dest || u.dest.dead) {
        u.dest = null
        return
    }
    if (Math.hypot(u.x - door(u.dest)[0], u.y - door(u.dest)[1]) > 2.2) {
        return
    }
    u.arr = GV.S.t
    u.inside = INSIDE[u.task] !== 0
    if (u.task === 'arrive') {
        u.task = 'meal'
    }
    if (u.task === 'lesson') {
        u.late = GV.S.t - s.slotT > s.slotLen * 0.45
    }
    if (u.task === 'visit') {
        visitDone(u)
    }
}
/* Tasks after which the student goes inside the building and is not drawn. */
const INSIDE = {
    visit: 1,
    lesson: 1,
    meal: 1,
    exam: 1,
    night: 1,
    astro: 1,
    hurt: 1,
    read: 1,
    idle: 1,
    arrive: 1,
}
function teacherStep(t?, dt?) {
    if (t.path) {
        follow(t, dt, 1.6)
        return
    }
    t.moving = false
    if (t.delay > 0) {
        t.delay -= dt
        if (t.delay <= 0) {
            if (t.dest && !walkTo(t, t.dest)) {
                t.inside = true
            }
        }
        return
    }
    if (t.dest && !t.inside) {
        t.inside = clock().part < 3
    }
    if (clock().part === 3 && t.task === 'night' && t.inside) {
        t.inside = true
    }
}

/* ---------- hooks for other modules ---------- */
GV.studentCount = studentCount
GV.hurt = () => present().filter((u?) => u.hurt > 0).length
GV.healOne = () => {
    const u = present()
        .filter((x?) => x.hurt > 0)
        .sort((a?, b?) => b.hurt - a.hurt)[0]
    if (u) {
        u.hurt = 0
        u.hap = Math.min(1, u.hap + 0.05)
    }
}
/** Hurt a student near a point (monsters). Returns the student or null. */
export function hurtNear(x?, y?, r?) {
    let best = null,
        bd = r
    for (const u of present()) {
        if (u.inside || u.hurt > 0) {
            continue
        }
        const d = Math.hypot(u.x - x, u.y - y)
        if (d < bd) {
            bd = d
            best = u
        }
    }
    if (best) {
        best.hurt = 40
        best.hap = Math.max(0, best.hap - 0.1)
        sch().safe = Math.max(0, sch().safe - 0.08)
        sch().pts[best.house] = Math.max(0, sch().pts[best.house] - 5)
        puff(best.x, best.y, 5, '#e8d8f0')
    }
    return best
}
/** Average happiness of the students, 0 to 1. */
export function hapAvg() {
    const P = present()
    return P.length ? P.reduce((n?, u?) => n + u.hap, 0) / P.length : 0
}
/** Who to draw: students and teachers who are outside. */
export function schoolDrawList(list?, vis?) {
    const s = GV.S.sch
    if (!s) {
        return
    }
    for (const u of s.roll) {
        if (u.here && !u.inside && vis(u.x, u.y)) {
            list.push([
                u.x + u.y + 0.02,
                2,
                u,
                u.hurt > 0
                    ? 'student'
                    : u.task === 'fly'
                      ? 'student'
                      : 'student',
                u.house,
            ])
        }
    }
    for (const t of s.teach) {
        if (!t.inside && vis(t.x, t.y)) {
            list.push([t.x + t.y + 0.02, 2, t, 'teacher', 0])
        }
    }
}
/** Text for the pennant at the top: the school year and what comes next. */
export function schoolPennant() {
    const c = clock(),
        left = Math.max(0, c.plen - c.pt)
    const m = Math.floor(left / 60),
        sec = Math.floor(left % 60)
    const t = m + ':' + (sec < 10 ? '0' : '') + sec
    if (c.year === 0) {
        return ['Before the first year', t, 'until 1 September']
    }
    const dp = GV.darkPennant?.()
    if (dp) {
        return dp
    }
    const s = sch()
    if (c.part === 2 && left <= EXAMS) {
        return ['Year ' + c.year, 'Exams', t + ' left']
    }
    return [
        'Year ' + c.year + ', ' + PARTS[c.part].name,
        t,
        c.part === 3
            ? 'until 1 September'
            : 'House points: ' +
              HOUSES.map((h?, i?) => h.name[0] + ' ' + s.pts[i]).join(' '),
    ]
}
/* Keep a building from being reached by students after it is gone. */
export function schoolBuildingGone(b?) {
    const s = GV.S.sch
    if (!s) {
        return
    }
    for (const u of s.roll) {
        if (u.dest === b) {
            u.dest = null
            u.inside = false
        }
    }
    for (const t of s.teach) {
        if (t.room === b) {
            t.room = null
        }
        if (t.dest === b) {
            t.dest = null
            t.inside = false
        }
    }
    b.teacher = null
}
/** Students in a building now, for the inspect panel. */
export const inside = (b?) =>
    GV.S.sch.roll.filter((u?) => u.here && u.inside && u.dest === b).length
GV.buildingGone = schoolBuildingGone

/** What the Great Hall needs before its next tier: [done, text] pairs. */
export function hallNeeds(lvl?) {
    const s = GV.S.sch,
        have = (t?) => GV.S.b.some((b?) => b.t === t && b.o === 0 && !b.dead),
        n = s.roll.length
    if (lvl === 1) {
        return [
            [n >= 60, '60 students at the school (now ' + n + ')'],
            [have('library'), 'a library'],
        ]
    }
    if (lvl === 2) {
        return [
            [n >= 150, '150 students at the school (now ' + n + ')'],
            [s.cups >= 1, 'a House Cup awarded'],
            [have('dada'), 'a Defence classroom'],
        ]
    }
    return []
}
/** Upgrade a house tower: twice the beds. */
export const TOWER_UP = { wood: 60, stone: 120, gold: 60 }
/** Extra lines for the inspect panel of school buildings. */
export function schoolInspect(b?) {
    if (b.o !== 0) {
        return ''
    }
    const d = DEF[b.t]
    let h = ''
    const sub = subjOf(b)
    if (sub) {
        const S0 = SUBJECTS[sub]
        h +=
            '<p class="note">Teaches ' +
            S0.name +
            (S0.from > 1
                ? ' from the ' + ordinal(S0.from) + ' year'
                : ' to all years') +
            (S0.night ? ', at night' : '') +
            '. ' +
            (S0.ghost
                ? 'The ghost of a teacher takes the lessons.'
                : b.teacher
                  ? 'A teacher works here.'
                  : '<b>No teacher.</b> Build a staff room: each holds 3 teachers.') +
            (inTerm() ? ' Students inside now: ' + inside(b) + '.' : '') +
            '</p>'
    }
    if (d.house !== undefined) {
        const h0 = d.house,
            n = present().filter((u?) => u.house === h0).length,
            on = GV.S.sch.roll.filter((u?) => u.house === h0).length
        h +=
            '<p class="note">' +
            HOUSES[h0].name +
            ': ' +
            on +
            ' students for ' +
            bedsOf(b) +
            ' beds' +
            (inTerm() ? ' (' + n + ' at school now)' : '') +
            '. House points this year: ' +
            GV.S.sch.pts[h0] +
            '.</p>'
        if ((b.lvl || 1) < 2) {
            h +=
                '<div class="row"><button class="btn primary" data-act="towerup">Add a floor of dormitories</button><span class="costs">' +
                (GV.costHTML ? GV.costHTML(TOWER_UP) : '') +
                '</span></div>'
        }
    }
    if (b.t === 'owlery') {
        const L = letters()
        h +=
            '<p class="note">All owleries together send ' +
            L +
            ' letters each summer. ' +
            demand() +
            ' first-years would like to come.</p>'
    }
    if (b.t === 'staff') {
        h +=
            '<p class="note">' +
            GV.S.sch.teach.length +
            ' teachers live in the castle. ' +
            rooms().filter((r?) => !staffed(r)).length +
            ' classrooms have no teacher.</p>'
    }
    if (b.t === 'ror') {
        h +=
            '<p class="note">In an attack, send the students in years 1 to 4 through the secret way to the Hog\u2019s Head. They come back when it is over.</p>' +
            '<div class="row"><button class="btn primary" data-act="ror"' +
            (GV.S.dark && GV.S.dark.att ? '' : ' disabled') +
            '>Send the young students away</button></div>'
    }
    return h
}
const ordinal = (n?) =>
    ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'][n - 1]
GV.schoolInspect = schoolInspect
