import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/tmp/**', '**/output/**', '**/test-results/**', '**/playwright-report/**'] },
  },
  build: { rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom'] } } } },
})
