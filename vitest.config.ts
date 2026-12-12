import { defineConfig } from 'vitest/config';

const TEST_TIMEOUT_MS = process.env.CI ? 15_000 : 5_000;

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          testTimeout: TEST_TIMEOUT_MS,
          include: [
            'packages/*/src/**/*.test.ts',
            'apps/panel/src/**/*.test.ts',
            'scripts/**/*.test.ts',
          ],
        },
      },
      'apps/panel/vitest.config.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html', 'lcov'],
      include: ['packages/*/src/**', 'apps/*/src/**'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/index.ts',
        'apps/panel/src/main.tsx',
        'apps/panel/src/dev/**',
      ],
      thresholds: {
        // The format is a public contract and the reference for the C++ runtime.
        'packages/take-format/src/**': { lines: 90, functions: 90, branches: 85, statements: 90 },
        'apps/panel/src/**': { lines: 70, functions: 70, branches: 70, statements: 70 },
      },
    },
  },
});
