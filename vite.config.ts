import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'
export default defineConfig({
  plugins: [svelte()],
  build: { assetsInlineLimit: 0 },
  test: { include: ['tests/**/*.test.ts'] },
})
