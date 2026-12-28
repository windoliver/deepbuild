import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { cleanup, coreThread, keepRuns, makeHome, retainedIn, shownBytes, snapshot } from '../2652/helpers.ts';
import { TEST_MS, openInspected } from './world.ts';

afterEach(cleanup);

const RUNS = 3_000;
const LIMIT = 20e6;
const PATHS = Array.from({ length: 500 }, (_, n) => `packages/storefront/src/checkout/payment-methods/step-${String(n).padStart(3, '0')}.ts`);

test('#2652.a3e2a15d a hub started on 3,000 kept runs of one check with 500 paths each retains under 20 MB for them', async () => {
  const home = makeHome();
  const kept = await keepRuns(home.root, 'unit', RUNS, PATHS);
  const { inspector } = await openInspected(home);
  const file = join(home.tmp, 'core.heapsnapshot');
  await snapshot(inspector, await coreThread(inspector), file);
  inspector.close();
  const records = retainedIn(file, 'GateRunner', 'records');
  const absent = kept.filter((run) => !records.strings.has(run)).length;
  if (absent) throw Error(`BLOCKED: the gate runner's map of records must hold the ${RUNS} kept runs for its size to be theirs: ${absent} aren't in it (${records.target})`);
  expect(records.bytes, `the gate runner's map of ${RUNS} kept runs with ${PATHS.length} paths each retains ${shownBytes(records.bytes)}, and must retain under ${shownBytes(LIMIT)}`).toBeLessThan(LIMIT);
}, TEST_MS);
