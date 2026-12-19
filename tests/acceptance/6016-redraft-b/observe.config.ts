import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: at('../../..'),
  test: {
    include: ['packages/hub/test/claim-replay.test.ts'],
    setupFiles: [at('../../vitest-setup.ts'), at('./observe.ts')],
    fileParallelism: false,
  },
});
