import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: fileURLToPath(new URL('../../../', import.meta.url)),
  test: {
    include: ['tests/acceptance/4213-redraft-ac3b/record-base-pictures.ts'],
    setupFiles: [fileURLToPath(new URL('../../vitest-setup.ts', import.meta.url))],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 60 * 60_000,
  },
});
