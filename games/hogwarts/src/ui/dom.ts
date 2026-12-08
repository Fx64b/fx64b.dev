/* Small DOM helpers. The game draws rooms and the map on one canvas; all
   text, menus and minigames are plain HTML over it. */

type Kid = Node | string | number | null | undefined | false | Kid[]
export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs?: Record<string, any> | null,
    ...kids: Kid[]
): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag)
    if (attrs) {
        for (const k in attrs) {
            const v = attrs[k]
            if (v == null || v === false) {
                continue
            }
            if (k.startsWith('on') && typeof v === 'function') {
                e.addEventListener(k.slice(2), v)
            } else if (k === 'class') {
                e.className = v
            } else if (k === 'style' && typeof v === 'object') {
                Object.assign(e.style, v)
            } else if (k === 'html') {
                e.innerHTML = v
            } else if (k in e && typeof v !== 'string') {
                ;(e as any)[k] = v
            } else {
                e.setAttribute(k, v === true ? '' : String(v))
            }
        }
    }
    add(e, kids)
    return e
}
function add(e: Node, kids: Kid[]) {
    for (const k of kids) {
        if (k == null || k === false) {
            continue
        }
        if (Array.isArray(k)) {
            add(e, k)
        } else {
            e.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)))
        }
    }
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T

/* A pixel canvas shown larger without smoothing. */
export function pixImg(cv: HTMLCanvasElement, scale: number, cls = '') {
    const c = el('canvas', { class: 'pix ' + cls }) as HTMLCanvasElement
    c.width = cv.width
    c.height = cv.height
    c.getContext('2d').drawImage(cv, 0, 0)
    c.style.width = cv.width * scale + 'px'
    c.style.height = cv.height * scale + 'px'
    return c
}

/* ---------- full screens ---------- */
let onClose: (() => void) | null = null
/** Show a full screen over the game. It closes with closeLayer(). */
export function layer(content: Node, cls = '', closer?: () => void) {
    const L = $('layer')
    L.className = cls
    L.replaceChildren(content)
    L.hidden = false
    onClose = closer || null
    const f = L.querySelector<HTMLElement>('[autofocus], button, input, [tabindex]')
    f?.focus()
}
export function closeLayer() {
    const L = $('layer')
    L.hidden = true
    L.replaceChildren()
    const f = onClose
    onClose = null
    f?.()
}
export const layerOpen = () => !$('layer').hidden

/* ---------- toasts ---------- */
let toastT = 0
export function toast(msg: string, kind = '') {
    const t = $('toast')
    const m = el('div', { class: 'msg ' + kind }, msg)
    t.appendChild(m)
    while (t.children.length > 4) {
        t.firstChild.remove()
    }
    clearTimeout(toastT)
    setTimeout(() => m.classList.add('out'), 3200)
    setTimeout(() => m.remove(), 3800)
}

/** A modal with buttons. Resolves with the index of the chosen button. */
export function ask(
    title: string,
    body: Kid,
    buttons: string[],
    cls = ''
): Promise<number> {
    return new Promise((res) => {
        const bs = buttons.map((b, i) =>
            el(
                'button',
                {
                    class: i === 0 ? 'btn primary' : 'btn',
                    onclick: () => {
                        closeLayer()
                        res(i)
                    },
                },
                b
            )
        )
        layer(
            el(
                'div',
                { class: 'card modal ' + cls, role: 'dialog', 'aria-label': title },
                el('h2', null, title),
                el('div', { class: 'body' }, body),
                el('div', { class: 'row end' }, bs)
            ),
            'dim'
        )
    })
}
