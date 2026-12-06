import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Integration tests clone a migrated template database per file.
    globalSetup: [
      fileURLToPath(new URL('../../packages/db/src/testing/global-setup.ts', import.meta.url)),
    ],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
