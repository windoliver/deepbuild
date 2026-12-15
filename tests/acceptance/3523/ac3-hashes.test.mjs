import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { AC, coldRun, frameFailures, goldenFailures, kitGoldens, probeBinary, runFolder, showBinary, trees } from './helpers.mjs';

test(`${AC[3]} the every-pass scene's frames 0, 30 and 59 hash as on the merge base, naming any frame that moves`, () => {
  const { base, change } = trees();
  const baseBin = probeBinary(base);
  const changeBin = change.same ? baseBin : probeBinary(change);
  const folder = runFolder('frames');
  const before = coldRun(base, baseBin, base.commit, join(folder, 'cold-merge-base.json'));
  const after = coldRun(base, changeBin, change.commit, join(folder, 'cold-change.json'));
  assert.deepEqual(frameFailures(after, before), []);
});

test(`${AC[3]} every golden of the scene3d kit hashes as on the merge base`, (t) => {
  const { base, change } = trees();
  const baseShow = showBinary(base);
  const theirs = kitGoldens(baseShow, base);
  const ours = kitGoldens(change.same ? baseShow : showBinary(change), change);
  t.diagnostic(`the scene3d kit judges ${theirs.size} goldens on the merge base and ${ours.size} on the change`);
  assert.deepEqual(goldenFailures(ours, theirs), []);
});
