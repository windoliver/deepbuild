import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edits, mergeBase, runSuite } from './ac7.mjs';

function holds(folder) {
  const base = mergeBase();
  const changed = edits(folder, base);
  assert.deepEqual(changed, [], `FAIL: ${folder} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
  const run = runSuite(folder);
  console.log(`${folder} at ${base.slice(0, 12)}: ${run.passed} passed, ${run.failed.length} failed, ${run.blocked.length} blocked, ${run.inconclusive.length} not judged here, in ${run.ran.length} files`);
  assert.deepEqual(run.ran, run.expected, `BLOCKED: ${folder}'s run reported other files than the folder's own, each redrafted one in its redraft's place`);
  assert.deepEqual(run.failed, [], `FAIL: ${folder} does not pass unchanged:\n  ${run.failed.join('\n  ')}`);
  assert.deepEqual(run.blocked, [], `BLOCKED: ${folder}'s tests that could not run, so this is no pass:\n  ${run.blocked.join('\n  ')}`);
  assert.deepEqual(run.inconclusive, [], `INCONCLUSIVE: ${folder}'s tests that this machine can't judge, so this is no pass:\n  ${run.inconclusive.join('\n  ')}`);
  assert.ok(run.passed > 0, `INCONCLUSIVE: no test of ${folder} ran`);
}

test('#2660.b417fd59 tests/acceptance/375/ passes unchanged: its files are the merge base\'s and every test in it passes', () => holds('tests/acceptance/375'));
test('#2660.b417fd59 tests/acceptance/896/ passes unchanged: its files are the merge base\'s and every test in it passes', () => holds('tests/acceptance/896'));
test('#2660.b417fd59 tests/acceptance/383/ passes unchanged: its files are the merge base\'s and every test in it passes', () => holds('tests/acceptance/383'));
test('#2660.b417fd59 tests/acceptance/160/ passes unchanged: its files are the merge base\'s and every test in it passes', () => holds('tests/acceptance/160'));
test('#2660.b417fd59 tests/acceptance/402/ passes unchanged: its files are the merge base\'s and every test in it passes', () => holds('tests/acceptance/402'));
