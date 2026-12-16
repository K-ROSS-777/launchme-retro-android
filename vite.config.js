// Builds the launcher UI (src/renderer). The Android bridge (src/bridge.ts) is injected before main.ts and gives the
// UI its window.launchme API. The public folder is build/public, written by `npm run pack` (library, covers,
// licenses).
import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const shared = resolve(here, 'src/renderer')
const bridge = resolve(here, 'src/bridge.ts')
const BRIDGE_ID = '__android_bridge.ts'
const pkg = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'))

export default defineConfig({
  root: shared,
  base: './',
  publicDir: resolve(here, 'build/public'),
  // Read by src/bridge.ts.
  define: {
    __LM_FREE__: JSON.stringify(true),
    __LM_VERSION__: JSON.stringify(pkg.version)
  },
  build: {
    outDir: resolve(here, 'dist'),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(shared, 'index.html') } }
  },
  plugins: [
    {
      name: 'launchme-android',
      enforce: 'pre',
      resolveId(id) {
        if (id.endsWith(BRIDGE_ID)) return bridge
      },
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          // Drop the page's Content-Security-Policy, which blocks Capacitor's injected bridge; the app only ever
          // loads its own packed files.
          return html
            .replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, '')
            .replace(
              '<script type="module" src="./main.ts"></script>',
              `<script type="module" src="./${BRIDGE_ID}"></script>\n    <script type="module" src="./main.ts"></script>`
            )
        }
      }
    }
  ]
})
