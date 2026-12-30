import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  root: 'src/ui',
  base: './',
  publicDir: false,
  build: {
    target: 'chrome140',
    outDir: resolve('out'),
    emptyOutDir: true,
    assetsInlineLimit: 0
  }
})
