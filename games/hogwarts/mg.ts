import { minigame, MINI_FOR } from './src/games/index'
const q = new URLSearchParams(location.search)
const out = document.getElementById('out')
const ctl = document.getElementById('ctl')
const subs = Object.keys(MINI_FOR)
for (const s of subs) {
    const b = document.createElement('button')
    b.className = 'btn'
    b.textContent = s
    b.onclick = () => go(s)
    ctl.appendChild(b)
}
async function go(s: string) {
    const opts = {
        title: 'Test: ' + s,
        subj: s as any,
        level: +(q.get('level') || 2),
        year: +(q.get('year') || 1),
        tired: q.get('tired') === '1',
        exam: q.get('exam') === '1',
    }
    const r = await minigame(MINI_FOR[s], opts)
    out.textContent += s + ' -> ' + r + '\n'
    ;(window as any).lastScore = r
}
;(window as any).go = go
