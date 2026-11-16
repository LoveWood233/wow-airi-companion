import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: '@wow-companion/agents',
    include: ['src/**/*.test.ts'],
  },
})
