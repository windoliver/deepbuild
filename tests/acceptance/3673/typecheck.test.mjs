import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, listed, node, shown, vitest } from './helpers.mjs';

test('#3673.988f119d node node_modules/typescript/bin/tsc --noEmit exits 0 on the checkout', { timeout: CAP }, async () => {
  const ran = await node(['node_modules/typescript/bin/tsc', '--noEmit']);
  const errors = ran.stdout.split('\n').filter((line) => /error TS\d+:/.test(line));
  assert.deepEqual(errors, [], `tsc --noEmit reports type errors\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});

test('#3673.306caf2b packages/hub/test/job-session-close.test.ts still passes', { timeout: CAP }, async () => {
  const ran = await vitest(['packages/hub/test/job-session-close.test.ts']);
  const failing = ran.tests.filter((t) => t.status !== 'passed');
  assert.deepEqual(failing, [], `job-session-close.test.ts has tests that did not pass:\n${listed(failing)}\n${shown(ran)}`);
  assert.ok(ran.tests.length > 0, `job-session-close.test.ts reported no test\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});
