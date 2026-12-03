import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missing, runSuites, suiteFailures, suitesNotPassed, typecheckEveryPackage, typecheckFailures } from './helpers.mjs';

const SUITES = [
  ...['archive', 'gate-actions', 'host', 'learned', 'lifecycle', 'record', 'replay-hash', 'sync-order', 'until-sync'].map((name) => `packages/record/test/${name}.test.ts`),
  ...['claims', 'failed', 'invalid', 'links', 'lookup', 'plan-start', 'plan', 'slicer', 'tools-hints', 'tools-revisions', 'wiki-refused'].map((name) => `packages/reading/test/${name}.test.ts`),
  'packages/wiki/test/wiki.test.ts',
  'packages/config-eval/test/archive.test.ts',
  'packages/config-eval/test/removal-plan.test.ts',
  'packages/hub/test/past-sessions.test.ts',
];

test('#1894.6f3b1f79 AC4: each package type-checks, and the record suites and those of the transcript readers callers pass as at the merge base', { timeout: 1_140_000 }, async (t) => { // deadline: the lane stops a file at 20 minutes; this ends first so the cause is reported
  assert.deepEqual(missing(SUITES), [], 'a suite that covers the touched files is gone from the checkout');
  const types = await typecheckEveryPackage(t);
  t.diagnostic(`type-checked ${types.packages.length} packages`);
  const ran = await runSuites(t, SUITES);
  t.diagnostic(ran.lines.filter((line) => /^\s*(Test Files|Tests)\s/.test(line)).join('\n'));
  assert.ok(['adapters', 'hub', 'record', 'reading'].every((pkg) => types.packages.includes(pkg)), `the packages with a tsconfig.json are ${types.packages.join(', ')}`);
  assert.deepEqual(types.failed.map(({ pkg }) => pkg), [], typecheckFailures(types));
  assert.deepEqual(suitesNotPassed(SUITES, ran), [], suiteFailures(ran));
  assert.equal(ran.status, 0, suiteFailures(ran));
});
