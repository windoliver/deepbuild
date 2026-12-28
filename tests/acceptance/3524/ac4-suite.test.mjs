import test from 'node:test';
import { COUNTED_DISPATCH, NOT_PASSING_ON_THE_MERGE_BASE, SUITE_484, changedUnder, metalMac, suiteFiles, suiteRun, underLease } from './drive.mjs';
import { AC, editedProblems, settle, suiteProblems } from './judge.mjs';

const TAG = `AC4 ${AC[4]}`;
const SUITE_MS = 15 * 60_000;

test(`${TAG} #484's suite passes unchanged: every file under ${SUITE_484}/ is as the merge base has it, and each of its test files that passes on the merge base passes (${COUNTED_DISPATCH} is run by AC3's file; ${NOT_PASSING_ON_THE_MERGE_BASE.join(' and ')} don't pass on the merge base and are not run)`, { timeout: SUITE_MS + 3 * 60_000 }, async (t) => {
  metalMac('#484\'s suite');
  const changed = changedUnder(SUITE_484);
  settle(TAG, editedProblems(changed.tracked, changed.untracked, SUITE_484));
  const files = suiteFiles().filter((f) => f !== COUNTED_DISPATCH && !NOT_PASSING_ON_THE_MERGE_BASE.includes(f));
  const run = await underLease('#484\'s suite', () => suiteRun(files, SUITE_MS));
  t.diagnostic(`${SUITE_484}/ against the merge base ${changed.base.slice(0, 9)}: vitest exited ${run.exit}; ${run.seconds.join(', ') || 'no file reported'}`);
  settle(TAG, suiteProblems(run.report, files, SUITE_484, run.exit));
});
