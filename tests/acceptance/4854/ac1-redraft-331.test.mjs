import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, assertPlanted, assertRan, findingsUnder, judgeCallsIn, loadsLint } from './helpers.mjs';

const FOLDER = 'tests/acceptance/331-redraft-ac8-b/';

test('#4854.55fc5dac node scripts/loads-lint.mjs prints no finding for tests/acceptance/331-redraft-ac8-b/', (t) => {
  const calls = judgeCallsIn(join(REPO, FOLDER, 'budgets.test.ts'));
  assert.ok(calls.length >= 2 && calls.every((line) => /\bidle:/.test(line)), `the suite still judges with idle:\n${calls.join('\n')}`);
  assertPlanted(assert, t, '331-redraft-ac8-b');
  const run = loadsLint();
  assertRan(assert, run);
  assert.deepEqual(findingsUnder(run, FOLDER), [], run.output);
});
