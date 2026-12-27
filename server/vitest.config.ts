import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/setup.ts'],
    // Integration tests start in-memory MongoDB per file. Under parallel load
    // a single test can pass 5 seconds without any assertion failure.
    testTimeout: 15000,
  },
});