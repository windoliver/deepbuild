import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { git, mergeBase } from '../4393/helpers.mjs';
import { runFolder, suiteEdits } from '../4393/suites.mjs';
import { ID } from './helpers.mjs';

const TIMEOUT = 6 * 3_600_000;
const FOLDER = 'tests/acceptance/1051';

describe(`${ID[2]} ribbons still hang from the same items`, () => {
  test(`${ID[2]} ${FOLDER}/, the flow3d ribbon suite, is the merge base's byte for byte and every test the lanes run from it passes`, () => {
    const base = mergeBase();
    const changed = suiteEdits(FOLDER, base);
    assert.deepEqual(changed, [], `FAIL: ${FOLDER} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
    const run = runFolder(FOLDER);
    console.log(`${FOLDER} at ${base.slice(0, 12)}: ${run.passed} passed, ${run.failed.length} failed, ${run.blocked.length} blocked, ${run.inconclusive.length} not judged here, in ${run.ran.length} files; by hand only, not run: ${run.byHand.join(', ') || 'none'}`);
    assert.deepEqual(run.failed, [], `FAIL: ${FOLDER} does not pass:\n  ${run.failed.join('\n  ')}`);
    assert.deepEqual(run.blocked, [], `BLOCKED: ${FOLDER}'s tests that could not run:\n  ${run.blocked.join('\n  ')}`);
    assert.deepEqual(run.ran, run.expected, `BLOCKED: ${FOLDER}'s run reported other files than the ones the lanes run`);
    assert.deepEqual(run.inconclusive, [], `INCONCLUSIVE: ${FOLDER}'s tests this machine can't judge, so this is no pass:\n  ${run.inconclusive.join('\n  ')}`);
    assert.ok(run.passed > 0, `INCONCLUSIVE: no test of ${FOLDER} ran`);
  }, { timeout: TIMEOUT });

  test(`${ID[2]} the unchanged check finds every file of ${FOLDER}/ added against the commit before the suite's first`, () => {
    const added = git(['log', '--diff-filter=A', '--format=%H', '--', FOLDER], { encoding: 'utf8' }).trim().split('\n').at(-1);
    const changed = suiteEdits(FOLDER, `${added}~1`);
    assert.ok(changed.length > 0 && changed.every((line) => line.endsWith('is not in the merge base')), `the check found ${JSON.stringify(changed)}`);
  });
});
