import { afterEach, expect, test } from 'vitest';
import { cleanup, shownBytes } from '../2652/helpers.ts';
import { TEST_MS, recordsMapOnStart } from './heap-world.ts';

const RUNS = 3_000;
const LIMIT = 20_000_000;
const PATHS = Array.from({ length: 500 }, (_, n) => `packages/checkout-service/src/features/feature-${String(n).padStart(4, '0')}/index.ts`);

afterEach(cleanup);

test('#2652.a3e2a15d a hub started on 3,000 kept runs of one check with 500 paths each retains under 20 MB for them', async () => {
  const { bytes, target } = await recordsMapOnStart(RUNS, PATHS);
  expect(bytes, `the ${target} of ${RUNS} kept runs with ${PATHS.length} paths each retains ${shownBytes(bytes)}, ${shownBytes(bytes / RUNS)} a run`).toBeLessThan(LIMIT);
}, TEST_MS);
