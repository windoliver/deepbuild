import assert from 'node:assert/strict';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { AC, TWICE, TWICE_PIPELINE, coldRun, pipelineFailures, probeBinary, runFolder, spikeNames, trees } from './helpers.mjs';

let sides;
before(() => {
  const { base, change } = trees();
  const baseBin = probeBinary(base);
  sides = { base, change, baseBin, changeBin: change.same ? baseBin : probeBinary(change), folder: runFolder('pipelines'), spike: spikeNames(base) };
  sides.before = coldRun(base, baseBin, base.commit, join(sides.folder, 'cold-merge-base.json'));
});

test(`${AC[2]} the cold run makes #3444's 46 pipelines and every other the merge base makes, by name, each once, and the device's count equals the probe's rows`, () => {
  const after = coldRun(sides.base, sides.changeBin, sides.change.commit, join(sides.folder, 'cold-change.json'));
  assert.deepEqual(pipelineFailures(after, sides.before, sides.spike), []);
});

test(`${AC[2]} a planted renderer that makes ${TWICE_PIPELINE}'s pipeline twice fails, naming it`, () => {
  const planted = coldRun(sides.base, sides.changeBin, sides.change.commit, join(sides.folder, `cold-${TWICE}.json`), TWICE);
  const failures = pipelineFailures(planted, sides.before, sides.spike);
  assert.ok(failures.length > 0, 'the planted renderer fails the check');
  assert.ok(failures.some((f) => f.includes(TWICE_PIPELINE)), `a failure names ${TWICE_PIPELINE}: ${JSON.stringify(failures)}`);
});
