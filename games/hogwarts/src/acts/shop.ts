/* Buying things: owl order from the Owlery, and the shops of Hogsmeade. */
import { gold, item, stat, trait } from '../core/stats'
import { G, weekStamp } from '../core/state'
import { ITEMS } from '../data/items'
import { addAction, play, refresh } from '../flow'
import { modules } from '../modules'
import { closeLayer, el, layer, toast } from '../ui/dom'
import { postLater } from './basic'

type ShopId = 'owl' | 'sweetshop' | 'jokeshop' | 'bookshop' | 'inn'
const SHOP_NAME: Record<ShopId, string> = {
    owl: 'Owl order catalogue',
    sweetshop: "Fizzwick's Sweets",
    jokeshop: 'Pranksome & Sons',
    bookshop: "Scrivener's Quills & Books",
    inn: 'The Hopping Hearth',
}

function shop(id: ShopId): Promise<void> {
    return new Promise((res) => {
        const owl = id === 'owl'
        const draw = () => {
            const list = Object.entries(ITEMS).filter(([, it]) => it.shop?.includes(id))
            layer(
                el(
                    'div',
                    { class: 'card shop' },
                    el('h2', null, SHOP_NAME[id]),
                    el(
                        'p',
                        { class: 'muted' },
                        owl ? 'Choose what to order. An owl brings it at breakfast tomorrow.' : 'Choose what to buy.',
                        ' You have ',
                        el('i', { class: 'coin' }),
                        ` ${G.gold} Galleons.`
                    ),
                    el(
                        'div',
                        { class: 'wares' },
                        list.map(([k, it]) =>
                            el(
                                'div',
                                { class: 'ware' },
                                el('div', null, el('b', null, it.name), el('small', null, it.desc), it.tags.length ? el('small', { class: 'muted' }, 'Good for: ' + it.tags.join(', ')) : null),
                                el(
                                    'button',
                                    {
                                        class: 'btn small primary',
                                        disabled: G.gold < it.price,
                                        onclick: () => {
                                            gold(-it.price)
                                            if (owl) {
                                                postLater({ from: 'Owl order', text: `Your parcel: ${it.name}.`, item: k })
                                                toast(`Ordered: ${it.name}. It comes tomorrow.`)
                                            } else {
                                                item(k)
                                            }
                                            stat('bought')
                                            draw()
                                        },
                                    },
                                    `${it.price} G`
                                )
                            )
                        )
                    ),
                    el(
                        'div',
                        { class: 'row end' },
                        el(
                            'button',
                            {
                                class: 'btn',
                                autofocus: true,
                                onclick: () => {
                                    closeLayer()
                                    refresh()
                                    res()
                                },
                            },
                            'Done'
                        )
                    )
                ),
                'dim'
            )
        }
        draw()
    })
}

modules.push(() => {
    addAction({
        id: 'owlorder',
        label: 'Order by owl',
        desc: 'Sweets, gifts, books and potions. Delivered at breakfast.',
        kind: 'shop',
        order: 10,
        where: (p) => p.id === 'owlery',
        when: () => (G.part < 3 ? true : false),
        run: () => shop('owl'),
    })
    addAction({
        id: 'letter',
        label: 'Write a letter home',
        desc: 'Once a week. Families like letters.',
        kind: 'social',
        order: 11,
        where: (p) => p.id === 'owlery',
        when: () => (G.part >= 3 ? false : G.flags.letterWeek === weekStamp() ? 'You wrote this week' : true),
        run: async () => {
            G.flags.letterWeek = weekStamp()
            await play((d) => d.narr('You write about lessons, friends and the food. An owl takes the letter and flies off into the sky.'))
            trait('kindness', 1)
            if (Math.random() < 0.5) {
                postLater({ from: 'Your family', text: 'Thank you for your letter! We are so proud of you. Here is something for you.', item: Math.random() < 0.5 ? 'cake' : 'frog' })
            }
        },
    })
    for (const s of ['sweetshop', 'jokeshop', 'bookshop', 'inn'] as ShopId[]) {
        addAction({
            id: 'shop.' + s,
            label: s === 'inn' ? 'Order at the bar' : 'Look at the shelves',
            desc: 'Buy things. It does not take the time of an action.',
            kind: 'shop',
            order: 10,
            where: (p) => p.id === s,
            run: () => shop(s),
        })
    }
})
