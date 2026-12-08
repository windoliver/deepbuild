import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mergeBase, runFolder, suiteEdits } from '../4372/suites.mjs';

const ID = '#4429.83590bb0';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ISSUES = ['380', '432', '4392', '2888'];
const TIMEOUT = 6 * 3_600_000;
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

function suiteFoldersAt(base, issue) {
  const listed = execFileSync('git', ['ls-tree', '--name-only', '-d', base, 'tests/acceptance/'], { cwd: REPO, env: gitEnv, encoding: 'utf8' });
  return listed.split('\n').filter((path) => new RegExp(`^tests/acceptance/${issue}(?:-[^/]+)?$`).test(path)).sort();
}

describe(`${ID} the #380, #432, #4392 and #2888 suites pass unchanged`, () => {
  const base = mergeBase();
  for (const issue of ISSUES) {
    test(`${ID} every #${issue} acceptance folder at the merge base, redrafts included, is unchanged and every test the lanes run from it passes`, () => {
      const folders = suiteFoldersAt(base, issue);
      assert.ok(folders.length > 0, `INCONCLUSIVE: ${ID}: #${issue} has no tests/acceptance/${issue}* folder at the merge base ${base.slice(0, 12)}, so none of its tests ran; this is not a pass`);
      let passed = 0;
      for (const folder of folders) {
        const changed = suiteEdits(folder, base);
        assert.deepEqual(changed, [], `${ID}: ${folder} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
        const run = runFolder(folder);
        console.log(`${folder} at ${base.slice(0, 12)}: ${run.passed} passed, ${run.failed.length} failed, ${run.blocked.length} blocked, ${run.inconclusive.length} not judged here, in ${run.ran.length} files; by hand only, not run: ${run.byHand.join(', ') || 'none'}`);
        assert.deepEqual(run.failed, [], `${ID}: ${folder} does not pass:\n  ${run.failed.join('\n  ')}`);
        assert.deepEqual(run.blocked, [], `BLOCKED: ${ID}: ${folder}'s tests that could not run:\n  ${run.blocked.join('\n  ')}`);
        assert.deepEqual(run.ran, run.expected, `BLOCKED: ${ID}: ${folder}'s run reported other files than the ones the lanes run`);
        assert.deepEqual(run.inconclusive, [], `INCONCLUSIVE: ${ID}: ${folder}'s tests this machine can't judge, so this is no pass:\n  ${run.inconclusive.join('\n  ')}`);
        passed += run.passed;
      }
      assert.ok(passed > 0, `INCONCLUSIVE: ${ID}: no test of #${issue}'s folders ran`);
    }, { timeout: TIMEOUT });
  }

  test(`${ID} planted base before the last edit of tests/acceptance/4392 fails the unchanged check`, () => {
    const lastEdit = execFileSync('git', ['log', '-1', '--format=%H', base, '--', 'tests/acceptance/4392'], { cwd: REPO, env: gitEnv, encoding: 'utf8' }).trim();
    const changed = suiteEdits('tests/acceptance/4392', `${lastEdit}^`);
    assert.ok(changed.length > 0, `${ID}: tests/acceptance/4392 read against ${lastEdit.slice(0, 12)}^ passed the unchanged check`);
  });
});
