import { join } from 'node:path';
import test from 'node:test';
import { COUNTED_DISPATCH, SUITE_484, changedUnder, gpuBinary, gpuRun, metalMac, ownDebug, suiteRun, tempDir, underLease, wordsOf } from './drive.mjs';
import { OVER_MAX, overMaxData, overMaxOperators } from './fixtures.mjs';
import { AC, editedProblems, flagProblems, overMaxProblems, settle, suiteProblems } from './judge.mjs';

const TAG = `AC3 ${AC[3]}`;
const FIXTURE_MS = 10 * 60_000;

const ANY_GPU = ['metal', 'gpu'];

async function flagOf(bin, what) {
  const dir = tempDir('adapter');
  try {
    const [adapter] = await underLease(what, () => gpuRun(bin, dir.dir, [{ call: 'adapter' }], { what: `deep-gpu run (adapter, ${what})` }));
    return flagProblems(adapter, what);
  } finally { dir.remove(); }
}

test(`${TAG} with the flag off, a compute operator dispatched by a count above its max runs max invocations and writes no row after: after a compact that keeps 3,001 of 4,099 elements, elements {from: the cull's count, max: 1,000} writes rows 0 to 999 as the CPU does and keeps the sentinel 0xFFFFFFFF in rows 1,000 to 4,095`, { timeout: 12 * 60_000 }, async () => {
  const bin = gpuBinary();
  const dir = tempDir('dispatch');
  try {
    const what = 'the counted dispatch';
    const frame = { call: 'check_operator', operators: overMaxOperators(), data: overMaxData(dir.dir), read: ['cull.kept', 'cull.count', 'worker.out'] };
    const [adapter, reply] = await underLease(what, () => gpuRun(bin, dir.dir, [{ call: 'adapter' }, frame], { what: 'deep-gpu run (adapter, then the counted dispatch)' }));
    const problems = flagProblems(adapter, 'the device that ran the dispatch', ANY_GPU);
    if (reply.outcome !== 'accepted') problems.push(`INVALID: the check doesn't accept this suite's operators: ${JSON.stringify(reply.issues ?? reply).slice(0, 800)}`);
    else problems.push(...overMaxProblems({ count: wordsOf(dir.dir, reply, 'cull.count', what)[0], kept: wordsOf(dir.dir, reply, 'cull.kept', what), rows: wordsOf(dir.dir, reply, 'worker.out', what) }, OVER_MAX));
    settle(TAG, problems);
  } finally { dir.remove(); }
});

test(`${TAG} #484's fourth criterion's fixture (${SUITE_484}/${COUNTED_DISPATCH}) passes unchanged with the flag off`, { timeout: FIXTURE_MS + 3 * 60_000 }, async (t) => {
  metalMac('#484\'s fixture');
  const changed = changedUnder(SUITE_484);
  settle(TAG, editedProblems(changed.tracked, changed.untracked, SUITE_484));
  const bin = gpuBinary();
  settle(TAG, await flagOf(bin, 'this checkout\'s build'));
  const run = await underLease('#484\'s fixture', () => suiteRun([COUNTED_DISPATCH], FIXTURE_MS));
  t.diagnostic(`${SUITE_484}/ against the merge base ${changed.base.slice(0, 9)}: vitest exited ${run.exit}; ${run.seconds.join(', ') || 'no file reported'}`);
  settle(TAG, suiteProblems(run.report, [COUNTED_DISPATCH], SUITE_484, run.exit));
  const ran = join(ownDebug(), 'deep-gpu');
  if (ran !== bin) settle(TAG, await flagOf(ran, 'the build #484\'s fixture ran with'));
});
