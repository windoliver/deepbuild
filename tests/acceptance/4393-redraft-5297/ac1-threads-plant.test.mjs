import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, PLANT, THREAD_COUNTS } from '../4393/helpers.mjs';
import { digestsByThreads, invarianceProblems } from '../4393/stages.mjs';
import { PLANTED_TARGET, builtPlantedStages, failedPlantedBuilds, unbuilt } from './planted.mjs';

const TIMEOUT = 6 * 3_600_000;

describe(`${ID[1]} every parallelized stage writes bit-identical SHA-256 outputs at DEEP_THREADS = 1, 4 and the machine's cores (redraft 5297)`, () => {
  let failed;
  before(() => {
    process.env.CARGO_TARGET_DIR = PLANTED_TARGET;
    failed = failedPlantedBuilds();
  }, { timeout: TIMEOUT });

  test(`${ID[1]} a planted reduction summing floats in worker completion order (DEEP_THREADS_PLANT=completion_order_sum) fails the thread-count invariance test (redraft 5297)`, () => {
    const digests = digestsByThreads(builtPlantedStages(failed), THREAD_COUNTS, PLANT);
    console.log(JSON.stringify({ planted: PLANT.DEEP_THREADS_PLANT, digests }, null, 1));
    const problems = invarianceProblems(digests);
    const caught = problems.filter((p) => !p.includes('BLOCKED'));
    const blocked = [...unbuilt(failed), ...problems.filter((p) => p.includes('BLOCKED'))];
    assert.ok(caught.length > 0, blocked.length ? blocked.join('\n') : `the planted completion-order sum wrote the same bytes at every thread count, so the invariance test cannot see it:\n${JSON.stringify(digests, null, 1)}`);
  }, { timeout: TIMEOUT });
});
