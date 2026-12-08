/* Goods made in the village: production chains turn raw goods into better ones.
   They live in S.res next to food, wood, stone and gold, so costs can use them. */
import { ICON } from './config'

/* Goods shown in the goods list. iron, tools, weapons and meat stay in the
   stores for old code paths but are no longer made. */
export const GOODS = [
    'flour',
    'bread',
    'ale',
    'wool',
    'cloth',
    'sweets',
    'herbs',
    'potions',
    'books',
    'wands',
    'cores',
    'meals',
    'sup',
]
export const OLD_GOODS = ['iron', 'tools', 'weapons', 'meat']
/* name: shown in lists. one: the word after a count of 1. price: worth in gold
   when trading. col: colour of the floating number. */
export const GOOD = {
    food: { name: 'Food', one: 'food', price: 0.4, col: '#f6dc7c' },
    wood: { name: 'Wood', one: 'wood', price: 0.5, col: '#f0cfa2' },
    stone: { name: 'Stone', one: 'stone', price: 0.6, col: '#eeeee6' },
    gold: { name: 'Galleons', one: 'Galleon', price: 1, col: '#ffd95a' },
    iron: { name: 'Iron', one: 'iron', price: 1.5, col: '#c9ccd2' },
    tools: { name: 'Tools', one: 'tool', price: 4, col: '#d8c3a0' },
    weapons: { name: 'Weapons', one: 'weapon', price: 5, col: '#dfe6ea' },
    flour: { name: 'Flour', one: 'flour', price: 0.8, col: '#f4efe2' },
    bread: { name: 'Bread', one: 'bread', price: 0.9, col: '#e8b26a' },
    ale: { name: 'Butterbeer', one: 'butterbeer', price: 1.4, col: '#f0c060' },
    wool: { name: 'Wool', one: 'wool', price: 1.2, col: '#f2ecdc' },
    cloth: { name: 'Robes', one: 'set of robes', price: 3, col: '#c9b2e0' },
    meat: { name: 'Meat', one: 'meat', price: 0.8, col: '#e8a08a' },
    sweets: { name: 'Sweets', one: 'sweet', price: 1.5, col: '#f4a6c8' },
    herbs: { name: 'Herbs', one: 'herb', price: 1, col: '#9ed36a' },
    potions: { name: 'Potions', one: 'potion', price: 4, col: '#7ee0c8' },
    books: { name: 'Books', one: 'book', price: 2.5, col: '#d8b07a' },
    wands: { name: 'Wands', one: 'wand', price: 7, col: '#e6d2a8' },
    cores: { name: 'Wand cores', one: 'wand core', price: 5, col: '#f2f0ff' },
    meals: { name: 'Meals', one: 'meal', price: 0.6, col: '#f6c77c' },
    sup: { name: 'Supplies', one: 'supply', price: 0, col: '#cbb89a' },
}
/** "1 weapon", "3 weapons", "12 iron". */
export const amountText = (r?, n?) =>
    n +
    ' ' +
    (n === 1 && GOOD[r]
        ? GOOD[r].one
        : GOOD[r]
          ? GOOD[r].name.toLowerCase()
          : r)
Object.assign(ICON, {
    iron: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 11.5l2.4-5h8.2l2.4 5z" fill="#7b8088" stroke="#3e4248"/><path d="M4.6 7.6h6.8" stroke="#b9bec4"/></svg>',
    tools: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 14.5l7-7" stroke="#8b5e34" stroke-width="2.2"/><path d="M7.6 2.2l5.8 5.8-2 2-5.8-5.8z" fill="#8d939a" stroke="#4a4f55"/></svg>',
    weapons:
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.8 1.6L6.4 9l.9.9 7.4-7.4z" fill="#d8dee2" stroke="#5e646a" stroke-width=".8"/><path d="M3.6 9.4l3 3M2 14l3-3" stroke="#a8760a" stroke-width="1.6"/></svg>',
    flour: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4.5c0-1.5 8-1.5 8 0l1.2 9c0 1.2-10.4 1.2-10.4 0z" fill="#efe8d6" stroke="#8a7d62"/><path d="M5 3.4l1.2-1.6M11 3.4L9.8 1.8" stroke="#8a7d62"/></svg>',
    bread: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 10.5c0-4 3.5-6 6.5-6s6.5 2 6.5 6c0 1.4-13 1.4-13 0z" fill="#c98a3c" stroke="#7a4a1a"/><path d="M5.4 6.6l1 2.2M8.4 5.8l.8 2.4M11 6.8l.4 2" stroke="#f0cf90"/></svg>',
    ale: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h7.5v9H3z" fill="#d9a12e" stroke="#6b4a1a"/><path d="M10.5 7h2v4.6h-2" fill="none" stroke="#6b4a1a" stroke-width="1.2"/><path d="M2.6 5.4c0-2 8.4-2 8.4 0z" fill="#f6efe0" stroke="#8a7d62" stroke-width=".7"/></svg>',
    wool: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.2" cy="9" r="3.4" fill="#f2ecdc" stroke="#9a8f78"/><circle cx="10.6" cy="9" r="3.4" fill="#f2ecdc" stroke="#9a8f78"/><circle cx="8" cy="6" r="3.4" fill="#f2ecdc" stroke="#9a8f78"/></svg>',
    cloth: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5h10.5v8H2z" fill="#9e3129" stroke="#5a1a14"/><path d="M12.5 4.5c1.6 0 1.6 8 0 8" fill="#c0564a" stroke="#5a1a14"/><path d="M2 7.2h10.5M2 9.8h10.5" stroke="#d27a6a" stroke-width=".7"/></svg>',
    meat: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 12.5c-1.6-3 0-8.2 4.4-9.4 3-.8 5.8 1 5.6 3.8-.2 3-3.4 5.6-6.8 5.8z" fill="#b8503e" stroke="#5e2018"/><path d="M5.6 9.4c-.4-2 1-4 3.4-4.4" fill="none" stroke="#f0c8b0" stroke-width="1.2"/><path d="M3.4 12.2l-1.6 2" stroke="#efe6d4" stroke-width="1.8"/></svg>',
    sweets: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 8l-3-2.6v5.2zM11 8l3-2.6v5.2z" fill="#e07ab0"/><circle cx="8" cy="8" r="3.4" fill="#f4a6c8" stroke="#9a3a6e"/></svg>',
    herbs: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15V7" stroke="#4a7a2a" stroke-width="1.3"/><path d="M8 8C5 8 3 6 3 3c3 0 5 2 5 5zm0 2c3 0 5-2 5-5-3 0-5 2-5 5z" fill="#7ab84a" stroke="#3e6a24" stroke-width=".7"/></svg>',
    potions:
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.4 1.5h3.2M7 1.5v4L3 12.4c-.6 1.2.2 2.1 1.4 2.1h7.2c1.2 0 2-.9 1.4-2.1L9 5.5v-4" fill="#e8f4f0" stroke="#3a5a54"/><path d="M4.4 10.6h7.2l1.2 2.2c.4.9-.2 1.4-1 1.4H4.2c-.8 0-1.4-.5-1-1.4z" fill="#3ec4a0"/></svg>',
    books: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h7.5v10H2.5z" fill="#8a3a2a" stroke="#4a1e14"/><path d="M10 3.5l3.5-1.5v10L10 13.5" fill="#c9a070" stroke="#6a4a2a"/><path d="M4 6h4.5" stroke="#e8c070"/></svg>',
    wands: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 14l9.5-9.5" stroke="#6a4424" stroke-width="2"/><path d="M12 4.5l1.5-1.5" stroke="#d8c8a8" stroke-width="1.4"/><path d="M13.6 1v2M12.6 2h2" stroke="#ffe680" stroke-width=".9"/></svg>',
    cores: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13c4-1 8-5 10-11-3 1-8 5-10 11z" fill="#f4f2ff" stroke="#8a86b0"/><path d="M3 13l6-6" stroke="#8a86b0" stroke-width=".7"/></svg>',
    meals: '<svg viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="10" rx="6.5" ry="3.2" fill="#e8e2d4" stroke="#8a7d62"/><path d="M4 9c0-3 8-3 8 0" fill="#c97a3c" stroke="#7a4a1a" stroke-width=".7"/></svg>',
    sup: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h12v8H2z" fill="#b08a5a" stroke="#5a3e22"/><path d="M2 6l2-3h8l2 3M8 6v8" fill="none" stroke="#5a3e22"/></svg>',
    mood: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4" fill="currentColor" opacity=".18" stroke="currentColor"/><circle cx="5.8" cy="6.6" r="1" fill="currentColor"/><circle cx="10.2" cy="6.6" r="1" fill="currentColor"/><path d="M5 9.6c1.6 2 4.4 2 6 0" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
})
