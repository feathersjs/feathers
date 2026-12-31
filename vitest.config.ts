import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{js,ts,tsx,jsx}'],
    benchmark: {
      include: ['src/**/*.bench.ts']
    },
    typecheck: {
      enabled: true,
      include: ['src/**/*.test-d.ts']
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,ts,tsx,jsx}'],
      exclude: [
        '**/*.test.{js,ts,tsx,jsx}',
        '**/*.test-d.{js,ts,tsx,jsx}',
        '**/*.spec.{js,ts,tsx,jsx}',
        '**/*.bench.ts',
        '**/node_modules/**',
        '**/lib/**',
        '**/dist/**',
        '**/*.d.ts',
        '**/fixtures/**'
      ],
      reporter: ['text', 'html', 'lcov']
    }
  }
})
