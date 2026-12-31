import assert from 'node:assert/strict';
import test from 'node:test';
import { assertExit, assertPrintsOnce, failLines, GONE, KEPT, lintAt, lintFixture, sandbox, show, STALE_FIX, staleLine, UNNAMED } from './helpers.mjs';

test('#6588.f4a915b9 with --listed an entry of the twins without files list whose folder holds a file fails as stale, naming it', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box, { baseList: [GONE, KEPT] }), ['--listed']);
  assertExit(result, 1);
  assert.deepEqual(failLines(result), [staleLine(KEPT)], show(result));
  assertPrintsOnce(result, STALE_FIX);
});

test('#6588.f4a915b9 with --listed an entry of the twins without files list that no twins.json names fails as stale, naming it', (t) => {
  const box = sandbox(t);
  const result = lintAt(box, lintFixture(box, { baseList: [GONE, UNNAMED] }), ['--listed']);
  assertExit(result, 1);
  assert.deepEqual(failLines(result), [staleLine(UNNAMED)], show(result));
  assertPrintsOnce(result, STALE_FIX);
});
