import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'teamour-cloud',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/TeamOur.txt',
          source: readFileSync(new URL('./LICENSE', import.meta.url), 'utf8'),
        })
      },
      transformIndexHtml() {
        if (mode === 'cloud')
          return [
            {
              tag: 'meta',
              attrs: { name: 'teamour-cloud', content: 'true' },
              injectTo: 'head-prepend',
            },
            {
              tag: 'script',
              children: 'window.__TEAMOUR_SHARED__=true;window.__TEAMOUR_CLOUD__=true;',
              injectTo: 'head-prepend',
            },
          ]
      },
    },
  ],
  base: './',
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/tmp/**', '**/output/**', '**/test-results/**', '**/playwright-report/**'] },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/lucide-react')) return 'icons'
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react'
        },
      },
    },
  },
}))
