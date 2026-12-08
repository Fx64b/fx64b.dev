import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'

/*
 * Builds the game as its own page. The site serves it from
 * public/games/hogwarts.html (the URL the tool page embeds) with its
 * scripts in public/games/hogwarts/.
 */
const root = import.meta.dirname
const out = path.resolve(root, '../../public/games/hogwarts')

export default defineConfig({
    root,
    base: '/games/hogwarts/',
    build: {
        outDir: out,
        emptyOutDir: true,
        target: 'es2022',
    },
    server: { port: 5176 },
    plugins: [
        {
            name: 'hogwarts-page',
            apply: 'build',
            closeBundle() {
                fs.renameSync(
                    path.join(out, 'index.html'),
                    path.resolve(out, '../hogwarts.html')
                )
            },
        },
    ],
})
