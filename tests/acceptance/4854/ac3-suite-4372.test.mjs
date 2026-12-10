import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, assertPlanted, assertRan, findingsUnder, judgeCallsIn, loadsLint } from './helpers.mjs';

const FOLDER = 'tests/acceptance/4372/';

test('#4854.cf779fd1 node scripts/loads-lint.mjs prints no finding for tests/acceptance/4372/', (t) => {
  const calls = judgeCallsIn(join(REPO, FOLDER, 'helpers.mjs'));
  assert.ok(calls.length >= 1 && calls.every((line) => /\bidle:/.test(line)), `the suite still judges with idle:\n${calls.join('\n')}`);
  assertPlanted(assert, t, '4372');
  const run = loadsLint();
  assertRan(assert, run);
  assert.deepEqual(findingsUnder(run, FOLDER), [], run.output);
});
