import assert from 'node:assert/strict';
import test from 'node:test';
import { ADDED_LINE, assertExit, assertPrintsOnce, failLines, GONE, LEFT_ONE, lintAt, lintFixture, linesOf, NO_FILES_LINE, sandbox, show } from './helpers.mjs';

test('#6588.06e2a454 with --listed a twin without files named on the list at the head and at the merge base passes and is counted after the PASS twins line', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box, { baseList: [GONE] }), ['--listed']);
  assertExit(result, 0);
  assert.deepEqual(failLines(result), [], show(result));
  assertPrintsOnce(result, LEFT_ONE);
  const lines = linesOf(result);
  const pass = lines.findIndex((line) => /^PASS twins\b/.test(line));
  assert.ok(pass !== -1, `no PASS twins line\n${show(result)}`);
  assert.ok(lines.indexOf(LEFT_ONE) > pass, `the twins without files line does not come after the PASS twins line\n${show(result)}`);
});

test('#6588.06e2a454 with --listed a twin without files on neither list fails with its line', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box), ['--listed']);
  assertExit(result, 1);
  assert.deepEqual(failLines(result), [NO_FILES_LINE], show(result));
});

test('#6588.06e2a454 with --listed a twin without files added to the head list only fails, saying a twin is never added to the list', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box, { baseList: [], headList: [GONE] }), ['--listed']);
  assertExit(result, 1);
  assert.deepEqual(failLines(result), [ADDED_LINE], show(result));
});
