import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  test: {
    name: 'panel',
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    testTimeout: process.env.CI ? 15_000 : 5_000,
  },
});
