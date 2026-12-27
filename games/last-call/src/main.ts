import { LastCallApp } from './ui/app'

const root = document.getElementById('app')
if (root) {
    const app = new LastCallApp(root)
    // Dev-only handle for local visual QA (stripped from production builds)
    if (import.meta.env.DEV) {
        ;(globalThis as unknown as { __lastCall?: LastCallApp }).__lastCall =
            app
    }
}
