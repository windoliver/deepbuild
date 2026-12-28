import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import test from 'node:test';
import { fingerprint } from '../../../scripts/benchmark.mjs';
import { BUILD, LAST_CUT_MERGE_BASE, LAST_CUT_PR, RUNS, busyCoresBeforeRun, exportCommit, fetchCrates, git, judgeBuildSpeedup, timeCleanBuild } from './helpers.mjs';

test(`#4457 clean release builds of deep-app and deep-show are at least 15% faster at p50 than PR #${LAST_CUT_PR}'s merge base, ${RUNS} clean builds a side on a reference Mac, each with its load`, async (t) => {
  const head = git('rev-parse', 'HEAD');
  assert.notEqual(head, LAST_CUT_MERGE_BASE, `HEAD is the merge base ${LAST_CUT_MERGE_BASE}: no change to compare`);
  const sides = { base: exportCommit(LAST_CUT_MERGE_BASE), head: exportCommit(head) };
  try {
    for (const { tree } of Object.values(sides)) fetchCrates(tree);
    const machines = [fingerprint()];
    const runs = { base: [], head: [] };
    for (let round = 0; round < RUNS; round++) {
      for (const side of round % 2 ? ['base', 'head'] : ['head', 'base']) {
        const busyCoresBefore = await busyCoresBeforeRun();
        runs[side].push({ round: round + 1, busyCoresBefore, ...timeCleanBuild(sides[side].tree) });
      }
    }
    machines.push(fingerprint());
    const verdict = judgeBuildSpeedup({ base: runs.base, head: runs.head, machines });
    t.diagnostic(JSON.stringify({ command: BUILD.join(' '), base: LAST_CUT_MERGE_BASE, head, machines, runs, verdict }));
    if (verdict.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${verdict.reason}; the readings give a ${(verdict.gain * 100).toFixed(1)}% p50 gain; this is not a pass`);
    assert.equal(verdict.status, 'PASS', verdict.reason);
  } finally {
    for (const { folder } of Object.values(sides)) rmSync(folder, { recursive: true, force: true });
  }
});
