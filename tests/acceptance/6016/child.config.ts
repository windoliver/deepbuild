import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/hub/test/claim-replay.test.ts'],
    setupFiles: [fileURLToPath(new URL('../../vitest-setup.ts', import.meta.url)), fileURLToPath(new URL('./spool-spy.ts', import.meta.url))],
  },
});
