import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missing, runSuites, suiteFailures, suitesNotPassed } from './helpers.mjs';

const SUITES = ['queued', 'status-question', 'promises-hub', 'archive'].map((name) => `packages/hub/test/${name}.test.ts`);

test('#1894.6f3b1f79 AC4: the hub suites over the live transcript reader moved out of its core pass as at the merge base', { timeout: 1_140_000 }, async (t) => { // deadline: the lane stops a file at 20 minutes; this ends first so the cause is reported
  assert.deepEqual(missing(SUITES), [], 'a hub suite that covers the touched files is gone from the checkout');
  const ran = await runSuites(t, SUITES);
  t.diagnostic(ran.lines.filter((line) => /^\s*(Test Files|Tests)\s/.test(line)).join('\n'));
  assert.deepEqual(suitesNotPassed(SUITES, ran), [], suiteFailures(ran));
  assert.equal(ran.status, 0, suiteFailures(ran));
});
