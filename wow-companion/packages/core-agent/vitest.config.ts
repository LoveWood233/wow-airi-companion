import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: '@wow-companion/core-agent',
    include: ['src/**/*.test.ts'],
  },
})
