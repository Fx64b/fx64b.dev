import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'

/*
 * Builds Last Call as its own page. The site serves it from
 * public/games/last-call.html with its assets in public/games/last-call/.
 */
const root = import.meta.dirname
const out = path.resolve(root, '../../public/games/last-call')

export default defineConfig({
    root,
    base: '/games/last-call/',
    build: {
        outDir: out,
        emptyOutDir: true,
        target: 'es2022',
    },
    server: { port: 5176 },
    plugins: [
        {
            name: 'last-call-page',
            apply: 'build',
            closeBundle() {
                fs.renameSync(
                    path.join(out, 'index.html'),
                    path.resolve(out, '../last-call.html')
                )
            },
        },
    ],
})
