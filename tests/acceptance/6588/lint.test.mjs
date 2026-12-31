import assert from 'node:assert/strict';
import test from 'node:test';
import { assertExit, assertPrintsOnce, failLines, KEPT, lintAt, lintFixture, linesOf, NO_FILES_FIX, NO_FILES_LINE, naming, sandbox, show } from './helpers.mjs';

test('#6588.155c0e85 a twin twins.json names whose folder holds no file is listed with its Fix line and the lint exits 1, while a line twin is not named', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box));
  assertExit(result, 1);
  assert.deepEqual(failLines(result), [NO_FILES_LINE], show(result));
  assertPrintsOnce(result, NO_FILES_FIX);
  assert.deepEqual(naming(result, KEPT), [], `a line names the line twin kept\n${show(result)}`);
  assert.deepEqual(linesOf(result).filter((line) => line.startsWith('PASS twins')), [], show(result));
});
