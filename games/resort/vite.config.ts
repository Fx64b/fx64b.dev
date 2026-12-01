import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'

/*
 * Builds the game as its own page. The site serves it from
 * public/games/resort.html with its scripts in public/games/resort/.
 */
const root = import.meta.dirname
const out = path.resolve(root, '../../public/games/resort')

export default defineConfig({
    root,
    base: '/games/resort/',
    build: {
        outDir: out,
        emptyOutDir: true,
        target: 'es2022',
    },
    server: { port: 5176 },
    plugins: [
        {
            name: 'resort-page',
            apply: 'build',
            closeBundle() {
                fs.renameSync(
                    path.join(out, 'index.html'),
                    path.resolve(out, '../resort.html')
                )
            },
        },
    ],
})
