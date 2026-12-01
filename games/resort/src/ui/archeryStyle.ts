// Styles of the archery HUD and cards. They build on the golf HUD styles
// (style.css: .fw-panel, .fw-wind, .fw-meter, .fw-pad, .fw-card, .fw-btn)
// and are added to the page once, so style.css stays as it is.

const CSS = `
.ar-hud .fw-swing {
    bottom: var(--fw-edge-b);
}
.ar-hud .fw-hint {
    bottom: calc(var(--fw-edge-b) + 6px);
    top: auto;
}
.ar-hud .fw-skip {
    height: 42px;
}
.ar-score {
    position: absolute;
    top: var(--fw-edge-t);
    left: var(--fw-edge-l);
    display: grid;
    gap: 6px;
    min-width: 210px;
    max-width: calc(100% - 3 * var(--fw-edge) - 124px);
    padding: 10px 44px 11px 15px;
    pointer-events: auto;
}
.ar-title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 15px;
    font-weight: 650;
}
.ar-mode {
    color: var(--fw-ink-soft);
    font-size: 12px;
    font-weight: 500;
}
.ar-where {
    color: var(--fw-ink-soft);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
}
.ar-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
}
.ar-chip {
    display: grid;
    place-items: center;
    width: 21px;
    height: 21px;
    border-radius: 6px;
    background: var(--fw-well);
    box-shadow: inset 0 0 0 1px var(--fw-hairline);
    color: var(--fw-ink-faint);
    font-size: 11.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
}
.ar-chip[data-gap] {
    margin-left: 5px;
}
.ar-chip[data-next] {
    box-shadow: inset 0 0 0 1.5px var(--fw-accent-ring);
}
.ar-chip[data-ring='gold'] { background: #f2d44a; color: #3b3216; box-shadow: none; }
.ar-chip[data-ring='red'] { background: #d94a3c; color: #fff8f2; box-shadow: none; }
.ar-chip[data-ring='blue'] { background: #3a9fd6; color: #f4fbff; box-shadow: none; }
.ar-chip[data-ring='black'] { background: #2f2f2f; color: #f3f1ea; box-shadow: none; }
.ar-chip[data-ring='white'] { background: #fbfaf6; color: #2b2822; box-shadow: inset 0 0 0 1px rgba(64,52,34,0.25); }
.ar-chip[data-ring='miss'] { background: transparent; color: var(--fw-ink-soft); }
.ar-total {
    display: flex;
    align-items: baseline;
    gap: 4px;
    font-size: 13px;
    color: var(--fw-ink-soft);
}
.ar-total .fw-num {
    color: var(--fw-ink);
    font-size: 18px;
    font-weight: 650;
}
.ar-menu {
    position: absolute;
    top: 8px;
    right: 8px;
}
.ar-sight {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 14px;
    height: 14px;
    margin: -7px 0 0 -7px;
    border-radius: 50%;
    box-shadow:
        inset 0 0 0 1.2px rgba(255, 252, 244, 0.82),
        0 0 0 1px rgba(30, 24, 16, 0.28);
    opacity: 0.85;
    transition: opacity 200ms ease;
}
.ar-sight::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 2px;
    height: 2px;
    margin: -1px 0 0 -1px;
    border-radius: 50%;
    background: rgba(255, 252, 244, 0.95);
    box-shadow: 0 0 0 0.6px rgba(30, 24, 16, 0.35);
}
.ar-hud[data-mode='flight'] .ar-sight,
.ar-sight[hidden] {
    opacity: 0;
}
.ar-meter-full .fw-meter-fill {
    background: linear-gradient(to top, var(--fw-accent), #d9a35a);
}
.ar-screens .fw-card {
    width: min(420px, 100%);
}
.ar-head {
    display: grid;
    gap: 4px;
    text-align: center;
}
.ar-lead {
    margin: 0;
    color: var(--fw-ink-soft);
    font-size: 14px;
    text-align: center;
}
.ar-practice {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    gap: 8px;
}
.ar-practice .fw-btn {
    padding: 0 8px;
    font-size: 14px;
}
.ar-buttons {
    display: grid;
    gap: 8px;
}
.ar-result {
    display: grid;
    grid-template-columns: 132px minmax(0, 1fr);
    align-items: center;
    gap: 16px;
}
.ar-face {
    width: 132px;
    height: 132px;
}
.ar-big {
    display: flex;
    align-items: baseline;
    gap: 4px;
}
.ar-big .fw-num {
    font-size: 40px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1;
}
.ar-facts {
    display: grid;
    gap: 3px;
    margin-top: 6px;
    color: var(--fw-ink-soft);
    font-size: 13px;
}
.ar-best {
    color: var(--fw-accent);
    font-weight: 650;
}
.ar-ends {
    width: 100%;
    border-collapse: collapse;
    font-size: 13.5px;
    font-variant-numeric: tabular-nums;
}
.ar-ends th,
.ar-ends td {
    padding: 5px 4px;
    border-top: 1px solid var(--fw-hairline);
    text-align: center;
}
.ar-ends th {
    color: var(--fw-ink-soft);
    font-weight: 500;
    text-align: left;
}
.ar-ends td:last-child {
    font-weight: 650;
}
@media (max-width: 520px) {
    .ar-score {
        min-width: 0;
        padding: 9px 36px 10px 13px;
    }
    .ar-chips {
        gap: 2px;
    }
    .ar-chip {
        width: 17px;
        height: 17px;
        border-radius: 5px;
        font-size: 10.5px;
    }
    .ar-chip[data-gap] {
        margin-left: 3px;
    }
    .ar-where {
        font-size: 12px;
    }
    .ar-result {
        grid-template-columns: 112px minmax(0, 1fr);
        gap: 12px;
    }
    .ar-face {
        width: 112px;
        height: 112px;
    }
}
`

const STYLE_ID = 'resort-archery-style'

/** Add the archery styles to the document once. */
export function ensureArcheryStyles(doc: Document = document): void {
    if (doc.getElementById(STYLE_ID)) {
        return
    }
    const el = doc.createElement('style')
    el.id = STYLE_ID
    el.textContent = CSS
    doc.head.append(el)
}
