/* Start-up: the canvas, the screens and the game modules. */
import { initBasic } from './acts/basic'
import { G, saveGame } from './core/state'
import { goPlace, initFlow, play, refresh } from './flow'
import { $, ask, closeLayer, el, layer, layerOpen } from './ui/dom'
import { hooks } from './ui/hooks'
import { hud, renderHud } from './ui/hud'
import { titleScreen } from './ui/title'
import { V, initView } from './ui/view'
import { modules } from './modules'
import './acts/social'
import './acts/learn'
import './duel/club'
import './acts/explore'
import './acts/shop'
import './data/quests'
import './data/chars/index'
import './acts/year'
import { openJournal } from './ui/journal'

// The host page sends its theme with postMessage.
addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'hogwarts:theme') {
        return
    }
    const t = e.data.theme
    if (t === 'light' || t === 'dark') {
        document.documentElement.dataset.theme = t
    } else {
        delete document.documentElement.dataset.theme
    }
})

initView($('view') as HTMLCanvasElement)
initFlow()
initBasic()
modules.forEach((m) => m())

const fitPad = () => {
    const wide = innerWidth > 760
    V.pad = wide ? { l: 0, r: 330, t: 60, b: 0 } : { l: 0, r: 0, t: 96, b: Math.round(innerHeight * 0.42) }
}
fitPad()
addEventListener('resize', fitPad)

hooks.refresh = () => refresh()
hooks.start = async (isNew) => {
    $('app').classList.add('playing')
    V.mode = 'room'
    if (isNew) {
        G.place = 'hall'
        await goPlace('hall', { quiet: true, force: true })
        await play(async (d) => {
            await d.narr('The train, the boats across the black lake, the great doors. And now the Great Hall: four long tables, a thousand floating candles, and a ceiling that is the night sky.')
            await d.say('wyndgate', 'Welcome! Welcome to a new year at Hogwarts. Before we eat, a few words. And here they are: Pumpernickel! Owl! Wobble! Thank you.', 'happy')
            await d.say('wyndgate', 'First years: the Forbidden Forest is forbidden. The clue is in the name. Our caretaker, Mr Grubb, asks me to remind you that magic in the corridors is not allowed. Now: eat!', 'calm')
            await d.narr('The plates fill with food. Around you, your new housemates talk at once. Tomorrow, lessons begin.')
        })
        hooks.refresh()
    } else {
        await goPlace(G.place, { quiet: true, force: true })
    }
}
hooks.help = () => {
    layer(
        el(
            'div',
            { class: 'card help' },
            el('h2', null, 'How to play'),
            el('div', { class: 'body', html: ($('help-text') as HTMLTemplateElement).innerHTML }),
            el('div', { class: 'row end' }, el('button', { class: 'btn primary', onclick: () => closeLayer() }, 'Close'))
        ),
        'dim'
    )
}
hud.journal = () => openJournal()
hud.menu = async () => {
    const k = await ask('Menu', 'The game saves itself at the end of each part of the day.', ['Back to the game', 'How to play', 'Save and go to the title screen'])
    if (k === 1) {
        hooks.help()
    } else if (k === 2) {
        saveGame()
        $('app').classList.remove('playing')
        V.mode = 'none'
        $('panel').hidden = true
        $('top').hidden = true
        titleScreen()
    }
}
addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && layerOpen() && !$('layer').classList.contains('full')) {
        closeLayer()
    }
})
setInterval(() => {
    if (G && V.mode !== 'none') {
        G.played += 5
    }
}, 5000)
renderHud()
titleScreen()

// A hook for tests.
;(window as any).__hw = { get G() { return G }, V, goPlace, refresh }
