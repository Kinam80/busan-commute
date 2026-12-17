import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// GitHub Pages 프로젝트 주소: https://kinam80.github.io/busan-commute/
// 로컬 미리보기/테스트에서는 VITE_BASE=/ 로 덮어쓴다.
const base = process.env.VITE_BASE || '/busan-commute/'

export default defineConfig({
  base,
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://127.0.0.1/' } },
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    css: false,
  },
})
