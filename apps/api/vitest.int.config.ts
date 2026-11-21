import { defineConfig } from 'vitest/config';

// Integration tests: real Postgres (docker compose / CI service), real Better Auth.
export default defineConfig({
  test: {
    include: ['src/**/*.int.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
