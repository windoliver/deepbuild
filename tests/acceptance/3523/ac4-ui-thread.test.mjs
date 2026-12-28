import assert from 'node:assert/strict';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { AC, ON_UI_THREAD, UI_THREAD, coldRun, probeBinary, runFolder, threadFailures, trees } from './helpers.mjs';

let sides;
before(() => {
  const { base, change } = trees();
  const baseBin = probeBinary(base);
  sides = { base, change, changeBin: change.same ? baseBin : probeBinary(change), folder: runFolder('ui-thread') };
});

test(`${AC[4]} the second open in the same process makes 0 pipelines, and no pipeline is made on the UI thread`, () => {
  const after = coldRun(sides.base, sides.changeBin, sides.change.commit, join(sides.folder, 'cold-change.json'));
  assert.deepEqual(threadFailures(after), []);
});

test(`${AC[4]} a planted warm-up that makes its pipelines on the UI thread fails, naming the thread`, () => {
  const planted = coldRun(sides.base, sides.changeBin, sides.change.commit, join(sides.folder, `cold-${ON_UI_THREAD}.json`), ON_UI_THREAD);
  const failures = threadFailures(planted);
  assert.ok(failures.length > 0, 'the planted warm-up fails the check');
  assert.ok(failures.some((f) => f.includes(`thread ${UI_THREAD}`)), `a failure names the thread ${UI_THREAD}: ${JSON.stringify(failures)}`);
});
