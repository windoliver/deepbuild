import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, ISSUE, knownFailures, listed, nodeTests, shown, vitest } from './helpers.mjs';

const EVENTS = 'packages/contracts/test/events.test.ts';
const ROLLBACK = ['tests/acceptance/1334-redraft-2570/crash.test.mjs', 'tests/acceptance/1334-redraft-2570/misjudge.test.mjs'];

let runs;
const ran = () => (runs ??= (async () => {
  const events = await vitest([EVENTS]);
  const rollback = await nodeTests(ROLLBACK);
  return { events, rollback, rolledBack: rollback.tests.filter((t) => /rolled back/.test(t.name)) };
})());

test('#3673.894a57b5 packages/contracts/test/events.test.ts passes, 42 of 42', { timeout: CAP }, async () => {
  const { events } = await ran();
  const failing = events.tests.filter((t) => t.status !== 'passed');
  assert.deepEqual(failing, [], `events.test.ts has tests that did not pass:\n${listed(failing)}\n${shown(events)}`);
  assert.equal(events.tests.filter((t) => t.status === 'passed').length, 42, `events.test.ts passed ${events.tests.length} tests, not 42\n${shown(events)}`);
});

test('#3673.3edc9b2a the hub still records build.rolled_back when a promoted build is rolled back: the #1334 rollback tests pass unchanged', { timeout: CAP }, async () => {
  const { rollback, rolledBack } = await ran();
  assert.equal(rolledBack.length, 2, `the #1334 rollback files reported ${rolledBack.length} rollback tests, not the two they hold\n${listed(rollback.tests)}\n${shown(rollback)}`);
  const failing = rolledBack.filter((t) => t.status !== 'passed');
  assert.deepEqual(failing, [], `the #1334 rollback tests did not pass:\n${listed(failing)}\n${shown(rollback)}`);
});

test('#3673.72ed0828 each of these cases that fails is listed in scripts/known-failures.json with this issue', { timeout: CAP }, async () => {
  const { events, rollback, rolledBack } = await ran();
  const known = knownFailures().failures ?? {};
  assert.equal(rolledBack.length, 2, `the #1334 rollback files reported ${rolledBack.length} rollback tests, not the two they hold, so what fails among them can't be read\n${listed(rollback.tests)}\n${shown(rollback)}`);
  assert.ok(events.tests.length > 0, `events.test.ts reported no test\n${shown(events)}`);
  const failing = [...events.tests, ...rolledBack].filter((t) => t.status !== 'passed');
  const unlisted = failing.filter((t) => !String(known[`${t.file} › ${t.name}`] ?? '').includes(ISSUE));
  assert.deepEqual(unlisted, [], `failing cases not listed in scripts/known-failures.json with ${ISSUE}:\n${listed(unlisted)}`);
});
