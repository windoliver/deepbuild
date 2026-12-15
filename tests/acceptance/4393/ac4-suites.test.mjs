import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ID, mergeBase } from './helpers.mjs';
import { runFolder, suiteEdits } from './suites.mjs';

const TIMEOUT = 6 * 3_600_000;
const SUITES = ['160', '386', '389', '399', '493', '1436'];

describe(`${ID[4]} the #160, #386, #389, #399, #493 and #1436 suites pass unchanged`, () => {
  for (const n of SUITES) {
    const folder = `tests/acceptance/${n}`;
    test(`${ID[4]} ${folder}/ is the merge base's byte for byte, no file added or gone, and every test the lanes run from it passes`, () => {
      const base = mergeBase();
      const changed = suiteEdits(folder, base);
      assert.deepEqual(changed, [], `FAIL: ${folder} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
      const run = runFolder(folder);
      console.log(`${folder} at ${base.slice(0, 12)}: ${run.passed} passed, ${run.failed.length} failed, ${run.blocked.length} blocked, ${run.inconclusive.length} not judged here, in ${run.ran.length} files; by hand only, not run: ${run.byHand.join(', ') || 'none'}`);
      assert.deepEqual(run.failed, [], `FAIL: ${folder} does not pass:\n  ${run.failed.join('\n  ')}`);
      assert.deepEqual(run.blocked, [], `BLOCKED: ${folder}'s tests that could not run:\n  ${run.blocked.join('\n  ')}`);
      assert.deepEqual(run.ran, run.expected, `BLOCKED: ${folder}'s run reported other files than the ones the lanes run`);
      assert.deepEqual(run.inconclusive, [], `INCONCLUSIVE: ${folder}'s tests this machine can't judge, so this is no pass:\n  ${run.inconclusive.join('\n  ')}`);
      assert.ok(run.passed > 0, `INCONCLUSIVE: no test of ${folder} ran`);
    }, { timeout: TIMEOUT });
  }
});
