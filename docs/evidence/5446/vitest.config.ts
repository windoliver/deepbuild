import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: fileURLToPath(new URL('../../../', import.meta.url)),
  test: { include: ['docs/evidence/5446/shoot.ts'], testTimeout: 900_000, hookTimeout: 60_000 },
});
