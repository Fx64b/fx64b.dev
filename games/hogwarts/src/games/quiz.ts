/* Quiz (History of Magic): four questions (five in exams) with four
   answers each, while Professor Dimmock, a ghost, drones on. Keep the
   stay-awake bar up or you doze off and lose time. Score from the share
   of right answers, minus a little for dozing. */
import type { Game, GameDef, Kit } from './index'
import { el } from '../ui/dom'
import { clamp, rand, rgba, shuffle, text, wrap } from './index'

/** A question: the first answer is the right one. y = the first school year it can come up. */
interface Q {
    q: string
    a: [string, string, string, string]
    y: number
}
export const QUESTIONS: Q[] = [
    // year 1
    { y: 1, q: 'How many founders started Hogwarts?', a: ['Four', 'Two', 'Three', 'Seven'] },
    { y: 1, q: 'Which founder prized ambition and cunning above all?', a: ['Salazar Slytherin', 'Godric Gryffindor', 'Helga Hufflepuff', 'Rowena Ravenclaw'] },
    { y: 1, q: 'Which founder valued wit and learning most?', a: ['Rowena Ravenclaw', 'Salazar Slytherin', 'Godric Gryffindor', 'Helga Hufflepuff'] },
    { y: 1, q: 'Which founder took in any student who came, and prized hard work and loyalty?', a: ['Helga Hufflepuff', 'Rowena Ravenclaw', 'Salazar Slytherin', 'Godric Gryffindor'] },
    { y: 1, q: 'Which founder prized bravery and daring?', a: ['Godric Gryffindor', 'Helga Hufflepuff', 'Rowena Ravenclaw', 'Salazar Slytherin'] },
    { y: 1, q: 'In which century was Hogwarts founded, by most accounts?', a: ['The tenth century', 'The fifth century', 'The thirteenth century', 'The sixteenth century'] },
    { y: 1, q: 'In which year was the International Statute of Wizarding Secrecy signed?', a: ['1689', '1492', '1754', '1812'] },
    { y: 1, q: 'What is the purpose of the Statute of Secrecy?', a: ['To hide the magical world from Muggles', 'To ban all dark magic', 'To fix the price of wands', 'To share magic with Muggles'] },
    { y: 1, q: 'Who runs Gringotts Wizarding Bank?', a: ['Goblins', 'House-elves', 'Centaurs', 'Vampires'] },
    { y: 1, q: 'How many Knuts make one Sickle?', a: ['Twenty-nine', 'Twelve', 'Seventeen', 'One hundred'] },
    { y: 1, q: 'How many Sickles make one Galleon?', a: ['Seventeen', 'Ten', 'Twenty-nine', 'Twelve'] },
    { y: 1, q: 'Which of these is a well-known wand core?', a: ['Unicorn hair', 'Owl feather', 'Cat whisker', 'Toad skin'] },
    { y: 1, q: 'In wandlore, who does the choosing?', a: ['The wand chooses the witch or wizard', 'The witch or wizard chooses the wand', 'The parents choose', 'The Ministry assigns one'] },
    { y: 1, q: 'What is a Muggle?', a: ['A person with no magic', 'A small goblin coin', 'A kind of house ghost', 'A first-year broom'] },
    { y: 1, q: 'How do most wizarding families send their letters?', a: ['By owl', 'By goblin courier', 'By Muggle post', 'By shouting up the chimney'] },
    { y: 1, q: 'Who is the only known maker of the Philosopher’s Stone?', a: ['Nicolas Flamel', 'Merlin', 'Uric the Oddball', 'Bowman Wright'] },
    { y: 1, q: 'From which platform does the Hogwarts Express leave London?', a: ['Platform nine and three-quarters', 'Platform seven', 'Platform thirteen', 'Platform one and a half'] },
    { y: 1, q: 'Professor Dimmock says the founders chose a hidden Highland glen. Why?', a: ['To be safe from Muggle eyes', 'For the fishing', 'Because giants owned it', 'Because the land was cheap'] },
    // year 2
    { y: 2, q: 'Which house was Merlin sorted into?', a: ['Slytherin', 'Gryffindor', 'Ravenclaw', 'Hufflepuff'] },
    { y: 2, q: 'What is fatal to a basilisk?', a: ['The crowing of a rooster', 'Moonlight', 'Holly berries', 'Cold water'] },
    { y: 2, q: 'Who, by legend, built the Chamber of Secrets?', a: ['Salazar Slytherin', 'Rowena Ravenclaw', 'Godric Gryffindor', 'Helga Hufflepuff'] },
    { y: 2, q: 'To whom did the Sorting Hat first belong?', a: ['Godric Gryffindor', 'Salazar Slytherin', 'Rowena Ravenclaw', 'Helga Hufflepuff'] },
    { y: 2, q: 'Where was Quidditch first played, by the old accounts?', a: ['Queerditch Marsh', 'Hogsmeade Green', 'Diagon Alley', 'The Black Lake'] },
    { y: 2, q: 'How many players are on a Quidditch team?', a: ['Seven', 'Five', 'Nine', 'Eleven'] },
    { y: 2, q: 'The Golden Snitch was made to replace which hunted bird?', a: ['The Golden Snidget', 'The phoenix', 'The Augurey', 'The Jobberknoll'] },
    { y: 2, q: 'What did Bowman Wright invent?', a: ['The Golden Snitch', 'The Floo Network', 'The Remembrall', 'The self-inking quill'] },
    { y: 2, q: 'The cry of a fully grown Mandrake is...', a: ['Fatal to anyone who hears it', 'A cure for warts', 'Heard only by Muggles', 'Pleasantly musical'] },
    { y: 2, q: 'A bezoar, from the stomach of a goat, protects you from...', a: ['Most poisons', 'Curses', 'Dragon fire', 'Bad dreams'] },
    { y: 2, q: 'When were the goblin rebellions most troublesome?', a: ['In the seventeenth and eighteenth centuries', 'In the tenth century', 'In the twentieth century', 'Before Hogwarts was founded'] },
    { y: 2, q: 'At what age does a witch or wizard come of age?', a: ['Seventeen', 'Fifteen', 'Twenty-one', 'Eleven'] },
    { y: 2, q: 'During the Great Ink Famine of 1722 (Dimmock’s favourite), what did students write with?', a: ['Ink from the giant squid of the Black Lake', 'Dragon blood', 'Melted chocolate', 'Muggle pencils'] },
    // year 3
    { y: 3, q: 'In which year was the Ministry of Magic formally set up?', a: ['1707', '1066', '1689', '1899'] },
    { y: 3, q: 'What is the Wizengamot?', a: ['The high court of wizarding Britain', 'A goblin bank', 'A Quidditch league', 'A school for giants'] },
    { y: 3, q: 'Wendelin the Weird let witch-hunters catch her many times. What kept her safe in the flames?', a: ['A Flame-Freezing Charm', 'A Shield Charm', 'A Patronus', 'Polyjuice Potion'] },
    { y: 3, q: 'What does the Ministry classification XXXXX mean?', a: ['A known wizard-killer that cannot be tamed', 'Harmless and rather dull', 'Found only abroad', 'A protected house pet'] },
    { y: 3, q: 'Before you approach a hippogriff, you should...', a: ['Bow, and wait for it to bow back', 'Offer it a Galleon', 'Look it straight in the eye', 'Clap twice'] },
    { y: 3, q: 'What does a Bowtruckle guard?', a: ['Trees that give wand-wood', 'Gringotts vaults', 'Dragon eggs', 'Goblin silver'] },
    { y: 3, q: 'Who built the Leaky Cauldron, around the year 1500?', a: ['Daisy Dodderidge', 'Nicolas Flamel', 'Bowman Wright', 'Elfric the Eager'] },
    { y: 3, q: 'Hogsmeade is famous for being...', a: ['The only all-wizarding village in Britain', 'The birthplace of Merlin', 'The home of the Ministry', 'A goblin city'] },
    { y: 3, q: 'In which year was the Werewolf Code of Conduct drawn up?', a: ['1637', '1066', '1812', '1945'] },
    { y: 3, q: 'What is a Niffler drawn to?', a: ['Anything shiny', 'Darkness', 'Cold water', 'Music'] },
    { y: 3, q: 'Which charm drives off Dementors?', a: ['The Patronus Charm', 'Lumos', 'The Levitation Charm', 'The Unlocking Charm'] },
    { y: 3, q: 'The Charter of Seven Bridges (1603) let which creatures charge a toll at their bridges?', a: ['Trolls', 'Owls', 'Merpeople', 'House-elves'] },
    // year 4
    { y: 4, q: 'How many Unforgivable Curses are there?', a: ['Three', 'Two', 'Four', 'Seven'] },
    { y: 4, q: 'Which three schools took part in the Triwizard Tournament?', a: ['Hogwarts, Beauxbatons and Durmstrang', 'Hogwarts, Ilvermorny and Uagadou', 'Beauxbatons, Mahoutokoro and Castelobruxo', 'Durmstrang, Ilvermorny and Hogwarts'] },
    { y: 4, q: 'Roughly when was the first Triwizard Tournament held?', a: ['About 1294', 'About 1689', 'About 1890', 'About 990'] },
    { y: 4, q: 'Thestrals can be seen only by people who...', a: ['Have seen death', 'Are pure-blood', 'Are of age', 'Have eaten chocolate'] },
    { y: 4, q: 'Veritaserum makes the drinker...', a: ['Tell the truth', 'Fall asleep', 'Change shape', 'Forget the last hour'] },
    { y: 4, q: 'Who invented the Wolfsbane Potion?', a: ['Damocles Belby', 'Nicolas Flamel', 'Zygmunt Budge', 'Bowman Wright'] },
    { y: 4, q: 'Goblin-made silver is prized because it...', a: ['Takes in only what makes it stronger', 'Rusts in moonlight', 'Turns to gold at midnight', 'Is lighter than air'] },
    { y: 4, q: 'Who guarded Azkaban for most of the twentieth century?', a: ['Dementors', 'Goblins', 'Trolls', 'Aurors alone'] },
    { y: 4, q: 'The Moot of Muddled Brooms (1288) settled a quarrel about...', a: ['Flying broomsticks over Muggle towns', 'The price of cauldrons', 'Goblin wand-making', 'Which house owned the lake'] },
    // year 5
    { y: 5, q: 'Which creatures refused “being” status, rather than share it with hags and vampires?', a: ['Centaurs', 'Goblins', 'House-elves', 'Giants'] },
    { y: 5, q: 'Under Gamp’s Law of Elemental Transfiguration, what cannot be conjured from nothing?', a: ['Food', 'Light', 'Rope', 'Birds'] },
    { y: 5, q: 'Who defeated the dark wizard Grindelwald in 1945?', a: ['Albus Dumbledore', 'Newt Scamander', 'Nicolas Flamel', 'Damocles Belby'] },
    { y: 5, q: 'Where did most surviving giants go after their wars with wizards?', a: ['To remote mountains abroad', 'Into Hogsmeade', 'Under Gringotts', 'To the Black Lake'] },
    { y: 5, q: 'Where does the prison of Azkaban stand?', a: ['On an island in the North Sea', 'Under Gringotts', 'In the Forbidden Forest', 'Below the Ministry'] },
    { y: 5, q: 'An Animagus must register with...', a: ['The Ministry of Magic', 'Gringotts', 'Their old school', 'The Daily Prophet'] },
    { y: 5, q: 'Which goblin is said to have forged the sword of Gryffindor?', a: ['Ragnuk the First', 'Urg the Unclean', 'Bodrod the Bearded', 'Elgrin the Patient'] },
    // year 6+
    { y: 6, q: 'Felix Felicis brings the drinker...', a: ['Good luck', 'Great strength', 'Deep sleep', 'Perfect memory'] },
    { y: 6, q: 'Amortentia is known for smelling...', a: ['Different to each person', 'Of rotten eggs', 'Of nothing at all', 'Of pine and snow'] },
    { y: 6, q: 'The Trace detects magic around young witches and wizards until they turn...', a: ['Seventeen', 'Eleven', 'Fifteen', 'Twenty-one'] },
    { y: 6, q: 'Phoenix tears are famous for...', a: ['Healing wounds', 'Turning lead to gold', 'Making you invisible', 'Freezing fire'] },
    { y: 7, q: 'Why do historians say the Statute of Secrecy was needed so badly in the 1600s?', a: ['Muggle persecution of witches and wizards had grown', 'Goblins demanded it', 'Owls had stopped flying', 'Wands had run short'] },
    { y: 7, q: 'What did the goblin rebellions mostly ask for?', a: ['The right to carry wands', 'Seats on the Hogwarts staff', 'The end of Quidditch', 'Ownership of the Black Lake'] },
]

const DRONE = [
    '...and so, in the spring of 1612, the goblins... ah... where was I...',
    '...the seventh subclause of the third amendment, which, as you will all recall...',
    '...Barnabas the Bland then spoke for nine hours without pausing for breath...',
    '...a most fascinating dispute over the thickness of cauldron bottoms...',
    '...turn to page four hundred and twelve... or perhaps three hundred...',
    '...the minutes of the Wizards’ Council, which I shall now read in full...',
    '...this, of course, led directly to the Second Treaty of... mmm...',
    '...when I was alive, we took our notes in proper ink...',
    '...the goblin Elgrin the Patient, who waited sixty years for a reply...',
    '...the import of foreign cauldrons fell by nearly a third...',
    '...and the giants, quite understandably, were not consulted...',
]

const seen = new Set<string>()

export const QUIZ: GameDef = {
    name: 'History quiz',
    teacher: () => 'Ahem. Today we continue... where we left off... some centuries ago.',
    how: () => 'Answer the questions. Professor Dimmock’s voice makes you sleepy: click the stay-awake bar before it runs out, or you doze off and lose time.',
    keys: 'Mouse or touch: click an answer, and the bar to stay awake. Keys: 1-4 answer, W or Space stay awake.',
    size: () => [640, 200],
    make(k: Kit): Game {
        const { o, W, H, fx, tools } = k
        const n = o.exam ? 5 : 4
        // the questions: mostly from near this year, rarely ones you have seen
        const pool = QUESTIONS.filter((q) => q.y <= o.year)
        const weight = (q: Q) => (q.y >= o.year - 1 ? 3 : 1) * (seen.has(q.q) ? 0.15 : 1)
        const qs: Q[] = []
        const left0 = pool.slice()
        while (qs.length < n && left0.length) {
            const tot = left0.reduce((a, q) => a + weight(q), 0)
            let r = Math.random() * tot
            let i = 0
            for (; i < left0.length - 1; i++) {
                r -= weight(left0[i])
                if (r <= 0) break
            }
            qs.push(left0.splice(i, 1)[0])
        }
        qs.forEach((q) => seen.add(q.q))

        const total = n * (8 + 5 * k.ease) * (o.exam ? 1.1 : 1)
        const drop = 0.065 + k.hard * 0.03 + (o.tired ? 0.03 : 0) - k.ease * 0.03
        let left = total
        let qi = 0
        let right = 0
        let awake = 0.85
        let doze = 0
        let dozes = 0
        let lock = 0
        let over = false
        let line = 0
        let lineT = 0

        const qEl = el('p', { class: 'mg-q' })
        const ansEl = el('div', { class: 'mg-answers' })
        const awI = el('i')
        const awBar = el('div', { class: 'mg-bar' }, awI)
        const awBtn = k.btn([el('span', null, 'Stay awake!'), awBar, el('kbd', null, 'W')], () => poke(), 'mg-awake', 'Click to stay awake')
        const box = el('div', { class: 'mg-quiz' }, awBtn, qEl, ansEl)
        tools.replaceChildren(box)
        let btns: HTMLButtonElement[] = []

        function poke() {
            if (doze > 0 || over) return
            awake = Math.min(1, awake + 0.38)
            fx.burst(rand(40, W - 40), rand(30, H - 60), '#f3d36b', 4, 50)
        }
        function show() {
            const q = qs[qi]
            const ans = shuffle(q.a.map((a, i) => ({ a, ok: i === 0 })))
            qEl.textContent = `${qi + 1}. ${q.q}`
            btns = ans.map((x, i) => {
                const b = k.btn([el('kbd', null, String(i + 1)), el('span', null, x.a)], () => answer(i))
                b.dataset.ok = x.ok ? '1' : ''
                return b
            })
            ansEl.replaceChildren(...btns)
            k.status(`Question ${qi + 1} of ${n}`)
        }
        function answer(i: number) {
            if (lock > 0 || doze > 0 || over || !btns[i]) return
            const ok = btns[i].dataset.ok === '1'
            btns.forEach((b) => {
                b.disabled = true
                if (b.dataset.ok === '1') b.classList.add('right')
            })
            if (ok) {
                right++
                fx.burst(W / 2, H / 2, '#f3d36b', 18, 120)
                fx.pop(W / 2, H / 2 - 20, 'Correct!', '#f3d36b', 22, 'rgba(20,14,30,0.9)')
            } else {
                btns[i].classList.add('wrong')
                fx.pop(W / 2, H / 2 - 20, 'Not quite...', '#ff9a8a', 20, 'rgba(20,14,30,0.9)')
            }
            lock = 1.1
        }
        function finish(word?: string) {
            if (over) return
            over = true
            const score = (100 * right) / n - dozes * 7
            k.end(score, word || (score >= 80 ? 'A fine memory!' : score >= 55 ? 'You were listening!' : 'Were you asleep?'))
        }
        show()

        return {
            update(dt) {
                if (over) return
                lineT += dt
                if (lineT > 4.5) {
                    lineT = 0
                    line = (line + 1 + Math.floor(Math.random() * 3)) % DRONE.length
                }
                if (lock > 0) {
                    lock -= dt
                    if (lock <= 0) {
                        qi++
                        if (qi >= n) {
                            finish()
                            return
                        }
                        show()
                    }
                    return // the clock stops while you see the answer
                }
                left -= dt
                if (doze > 0) {
                    doze -= dt
                    if (doze <= 0) {
                        awake = 0.6
                        btns.forEach((b) => (b.disabled = false))
                    }
                } else {
                    awake -= drop * dt
                    if (awake <= 0) {
                        awake = 0
                        doze = 2.8
                        dozes++
                        btns.forEach((b) => (b.disabled = true))
                        fx.pop(W / 2, H / 2, 'Zzz... you nodded off!', '#cfd6ff', 20, 'rgba(10,10,20,0.9)')
                    }
                }
                awI.style.width = Math.round(awake * 100) + '%'
                awBtn.classList.toggle('low', awake < 0.3)
                box.style.filter = doze > 0 ? 'brightness(0.45) blur(1px)' : awake < 0.25 ? `brightness(${0.6 + awake * 1.6})` : ''
                if (left <= 0) {
                    left = 0
                    finish('The bell rings!')
                }
            },
            draw(g) {
                const t = k.now()
                // the classroom
                const gr = g.createLinearGradient(0, 0, 0, H)
                gr.addColorStop(0, '#2a2234')
                gr.addColorStop(1, '#3a2e3a')
                g.fillStyle = gr
                g.fillRect(0, 0, W, H)
                g.fillStyle = '#1e3a2c'
                g.fillRect(40, 20, 260, 110)
                g.strokeStyle = '#5a4028'
                g.lineWidth = 6
                g.strokeRect(40, 20, 260, 110)
                g.strokeStyle = 'rgba(230,230,220,0.5)'
                g.lineWidth = 1.5
                g.beginPath()
                for (let i = 0; i < 5; i++) {
                    const y = 40 + i * 18
                    g.moveTo(56, y)
                    for (let x = 56; x < 270; x += 12) g.lineTo(x + 6, y + Math.sin(x * 0.7 + i) * 2)
                }
                g.stroke()
                text(g, 'GOBLIN REBELLIONS, 1612–?', 170, 122, 10, 'rgba(230,230,220,0.6)', 'center', 'bold')
                // a window with the moon
                g.fillStyle = '#16203a'
                g.fillRect(W - 130, 24, 80, 100)
                g.fillStyle = '#e8e2c8'
                g.beginPath()
                g.arc(W - 90, 56, 12, 0, Math.PI * 2)
                g.fill()
                g.strokeStyle = '#5a4028'
                g.lineWidth = 4
                g.strokeRect(W - 130, 24, 80, 100)
                g.beginPath()
                g.moveTo(W - 90, 24)
                g.lineTo(W - 90, 124)
                g.stroke()
                // the lectern
                g.fillStyle = '#5a3a22'
                g.fillRect(380, 110, 90, 60)
                g.fillStyle = '#6a4a2a'
                g.beginPath()
                g.moveTo(370, 110)
                g.lineTo(480, 110)
                g.lineTo(470, 98)
                g.lineTo(380, 98)
                g.closePath()
                g.fill()
                // Professor Dimmock
                const gx = 425 + Math.sin(t * 0.7) * 10
                const gy = 70 + Math.sin(t * 1.1) * 5
                g.fillStyle = 'rgba(205,225,245,0.55)'
                g.beginPath()
                g.moveTo(gx - 28, gy + 10)
                g.quadraticCurveTo(gx - 34, gy + 60, gx - 22 + Math.sin(t * 3) * 4, gy + 90)
                g.lineTo(gx + 22 + Math.sin(t * 3 + 1) * 4, gy + 90)
                g.quadraticCurveTo(gx + 34, gy + 60, gx + 28, gy + 10)
                g.closePath()
                g.fill()
                g.beginPath()
                g.arc(gx, gy - 6, 18, 0, Math.PI * 2)
                g.fill()
                g.fillStyle = 'rgba(40,50,70,0.7)'
                g.fillRect(gx - 9, gy - 9, 5, 3)
                g.fillRect(gx + 4, gy - 9, 5, 3)
                g.fillRect(gx - 4, gy + 2 + Math.abs(Math.sin(t * 5)) * 2, 8, 2)
                g.strokeStyle = 'rgba(205,225,245,0.5)'
                g.lineWidth = 2
                g.beginPath()
                g.moveTo(gx - 12, gy + 12)
                g.lineTo(gx - 10, gy + 30)
                g.lineTo(gx + 10, gy + 30)
                g.lineTo(gx + 12, gy + 12)
                g.stroke()
                // zzz when sleepy
                const sleepy = 1 - awake
                if (sleepy > 0.5) {
                    for (let i = 0; i < 3; i++) {
                        const p = (t * 0.4 + i / 3) % 1
                        g.globalAlpha = (1 - p) * (sleepy - 0.5) * 2
                        text(g, 'z', 560 + p * 30 + i * 6, 150 - p * 60, 14 + i * 4, '#cfd6ff', 'center', 'bold')
                    }
                    g.globalAlpha = 1
                }
                // the drone
                g.fillStyle = 'rgba(10,8,14,0.6)'
                g.fillRect(0, H - 34, W, 34)
                const full = DRONE[line]
                const shownTxt = full.slice(0, Math.floor(lineT * 18))
                const ls = wrap(g, shownTxt, W - 40, 13, 'italic')
                text(g, ls[ls.length - 1] || '', W / 2, H - 17, 13, '#cfd6ff', 'center', 'italic')
                // drowsiness darkens the room
                const dark = doze > 0 ? 0.8 : clamp((0.35 - awake) * 2) * 0.6
                if (dark > 0) {
                    const v = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.6)
                    v.addColorStop(0, rgba('#000000', dark * 0.6))
                    v.addColorStop(1, rgba('#000000', dark))
                    g.fillStyle = v
                    g.fillRect(0, 0, W, H)
                }
                if (doze > 0) text(g, 'Zzz...', W / 2, H / 2 - 10, 30, '#cfd6ff', 'center', 'bold')
            },
            peek: () => ({ ok: btns.findIndex((b) => b.dataset.ok === '1'), lock, awake, doze }), // TEMP-PEEK
            hud: () => ({ left: Math.max(0, left), total }),
            down: () => poke(),
            key(e) {
                if (/^[1-4]$/.test(e.key)) {
                    if (!e.repeat) answer(+e.key - 1)
                    return true
                }
                const ab = { a: 0, b: 1, c: 2, d: 3 }[e.key.toLowerCase()]
                if (ab !== undefined) {
                    if (!e.repeat) answer(ab)
                    return true
                }
                if (e.key === 'w' || e.key === 'W' || e.key === ' ') {
                    if (!e.repeat) poke()
                    return true
                }
                return false
            },
        }
    },
}
