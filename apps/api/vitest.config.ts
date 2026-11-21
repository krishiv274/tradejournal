import { defineConfig } from 'vitest/config';

// Unit tests only; `*.int.test.ts` need Postgres and run via vitest.int.config.ts.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], exclude: ['src/**/*.int.test.ts'] },
});
