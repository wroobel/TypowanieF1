import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// Aplikacja jest serwowana z GitHub Pages pod https://<login>.github.io/TypowanieF1/
export default defineConfig({
  base: '/TypowanieF1/',
  plugins: [react(), tailwindcss()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    env: { JOLPICA_INTERVAL_MS: '0' },
  },
})
