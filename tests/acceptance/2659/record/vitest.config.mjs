import { fileURLToPath } from 'node:url';

export default {
  test: {
    setupFiles: [fileURLToPath(new URL('./recorder.mjs', import.meta.url))],
    fileParallelism: false,
    testTimeout: 1_800_000,
    hookTimeout: 1_800_000,
  },
};
