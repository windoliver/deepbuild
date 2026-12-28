import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUITE_MS, everyCasePasses, files1334, linuxMissing, passesOrReadsInconclusive, referenceMacMissing, runNodeTests } from './helpers.mjs';

const LONG = { timeout: SUITE_MS }; // deadline: a hung child run fails the test instead of holding the lane

test('#1121.e837fd7c node --test --test-concurrency=2 over the 1334 suite and its redrafts, less the by-hand files, passes every case on the reference Mac', LONG, async (t) => {
  const missing = await referenceMacMissing();
  if (missing) return t.skip(missing);
  const files = await files1334();
  assert.ok(files.length > 0, 'the 1334 folders hold no test file main runs');
  assert.deepEqual(everyCasePasses(runNodeTests(files), files), [], `every case of ${files.join(', ')} must pass`);
});

test('#1121.51b03bba on Linux each case of the 1334 files main runs passes or reads INCONCLUSIVE by its own message, never failing in setup', LONG, async (t) => {
  const missing = linuxMissing();
  if (missing) return t.skip(missing);
  const files = await files1334();
  assert.ok(files.length > 0, 'the 1334 folders hold no test file main runs');
  assert.deepEqual(passesOrReadsInconclusive(runNodeTests(files), files), [], `each case of ${files.join(', ')} must pass or read INCONCLUSIVE by its own message`);
});
