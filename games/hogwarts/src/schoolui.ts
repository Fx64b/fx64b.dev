/* The school panel: the year, the houses, the subjects and the results. */
import { $, DEF, KEEP_UP, TIERS } from './config'
import { darkInfo } from './dark'
import { openRealm } from './ecoui'
import {
    HOUSES,
    PARTS,
    SUBJECTS,
    SUBJ_KEYS,
    allBeds,
    bedsFor,
    clock,
    demand,
    gradeWord,
    hallNeeds,
    hapAvg,
    letters,
    present,
    repWord,
    rooms,
    staffBeds,
    staffed,
    subjOf,
} from './school'
import { GV } from './vars'

const pct = (f?) => Math.round(f * 100) + '%'
function body() {
    const S = GV.S,
        s = S.sch,
        c = clock(),
        P = present()
    let h =
        '<h2 id="schoolTitle">' +
        (c.year
            ? 'Year ' + c.year + ', ' + PARTS[c.part].name
            : 'Before the first year') +
        '</h2>'
    const dk = darkInfo()
    if (dk) {
        h += '<p class="note"><b>' + dk + '</b></p>'
    }
    h +=
        '<p class="lead">The name of the school is <b>' +
        repWord(s.rep).toLowerCase() +
        '</b> (' +
        Math.round(s.rep) +
        ' of 100). ' +
        demand() +
        ' first-years would like to come next September. The owleries send ' +
        letters() +
        ' letters, the house towers have ' +
        allBeds() +
        ' beds for ' +
        s.roll.length +
        ' students, and ' +
        Math.floor(S.res.wands) +
        ' wands are ready.</p>'
    // Houses.
    h +=
        '<table class="tbl"><tr><th>House</th><th>Students</th><th>Beds</th><th>Points</th><th>Cups</th><th>Mood</th></tr>'
    for (let i = 0; i < 4; i++) {
        const on = s.roll.filter((u?) => u.house === i),
            here = P.filter((u?) => u.house === i),
            mood = here.length
                ? here.reduce((n?, u?) => n + u.hap, 0) / here.length
                : 0
        h +=
            '<tr><td><b style="color:' +
            HOUSES[i].col +
            '">' +
            HOUSES[i].name +
            '</b></td><td>' +
            on.length +
            '</td><td>' +
            bedsFor(i) +
            '</td><td>' +
            s.pts[i] +
            '</td><td>' +
            s.cupBy[i] +
            '</td><td>' +
            (here.length ? pct(mood) : '–') +
            '</td></tr>'
    }
    h += '</table>'
    if (P.length) {
        h +=
            '<p class="note">Students are ' +
            pct(hapAvg()) +
            ' happy. Fed at the last meal: ' +
            pct(s.fed) +
            '. Fun: ' +
            pct(s.joy) +
            '. Safety: ' +
            pct(s.safe) +
            '. Hurt: ' +
            P.filter((u?) => u.hurt > 0).length +
            '.</p>'
    }
    // Subjects.
    const R = rooms()
    h +=
        '<h3>Subjects</h3><table class="tbl"><tr><th>Subject</th><th>Rooms</th><th>Seats</th><th>Teachers</th></tr>'
    for (const k of SUBJ_KEYS) {
        const rs = R.filter((b?) => subjOf(b) === k),
            seats = rs.reduce((n?, b?) => n + DEF[b.t].seats, 0),
            st = rs.filter(staffed).length
        h +=
            '<tr><td>' +
            SUBJECTS[k].name +
            (SUBJECTS[k].from > 1 ? ' (year 3 on)' : '') +
            '</td><td>' +
            rs.length +
            '</td><td>' +
            seats +
            '</td><td>' +
            (SUBJECTS[k].ghost ? 'a ghost' : st + ' of ' + rs.length) +
            '</td></tr>'
    }
    h += '</table>'
    h +=
        '<p class="note">' +
        staffBeds() +
        ' teacher beds in the staff rooms. Lessons held this year: ' +
        s.lessons +
        '. Books in store: ' +
        Math.floor(S.res.books) +
        '.</p>'
    // Results.
    if (s.res) {
        h +=
            '<h3>Last exams</h3><p>Average: <b>' +
            gradeWord(s.res.avg) +
            '</b> (' +
            pct(s.res.avg) +
            ') for ' +
            s.res.n +
            ' students. The Ministry sent ' +
            s.res.grant +
            ' Galleons.</p>'
    }
    if (s.hist.length) {
        h +=
            '<h3>House Cups</h3><ol class="chron">' +
            s.hist
                .slice(-8)
                .map(
                    (r?) =>
                        '<li>Year ' +
                        r.year +
                        ': ' +
                        HOUSES[r.cup].name +
                        ', ' +
                        r.pts[r.cup] +
                        ' points. ' +
                        r.n +
                        ' students, exams ' +
                        pct(r.avg) +
                        '.</li>'
                )
                .join('') +
            '</ol>'
    }
    // The Great Hall.
    const lvl = GV.keep.lvl
    h += '<h3>The Great Hall: ' + TIERS[lvl - 1] + '</h3>'
    if (lvl < 3) {
        h +=
            '<p>To raise the ' +
            TIERS[lvl] +
            ': ' +
            hallNeeds(lvl)
                .map((n?) => (n[0] ? '<s>' + n[1] + '</s>' : n[1]))
                .join(', ') +
            ', and ' +
            Object.entries<any>(KEEP_UP[lvl - 1])
                .map(([r, n]) => n + ' ' + r)
                .join(', ') +
            '.</p>'
    }
    return h
}
export function openSchool() {
    if (!GV.S) {
        return
    }
    $('#schoolBody').innerHTML = body()
    $('#school').hidden = false
    GV.realmOpen = true
    $('#schoolClose').focus()
}
export function closeSchool() {
    $('#school').hidden = true
    GV.realmOpen = false
}
GV.openSchool = openSchool
$('#schoolBtn').addEventListener('click', openSchool)
$('#schoolClose').addEventListener('click', closeSchool)
$('#schoolVillage').addEventListener('click', () => {
    closeSchool()
    openRealm('people')
})
$('#school').addEventListener('click', (e?) => {
    if (e.target === $('#school')) {
        closeSchool()
    }
})
