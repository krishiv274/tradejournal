import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      // Phase 2 AC: >=95% on packages/core. Enforced from day one.
      thresholds: { lines: 95, functions: 95, branches: 95, statements: 95 },
    },
  },
});
