import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, PLANT, THREAD_COUNTS, builtProbe, builtReleases } from './helpers.mjs';
import { STAGES, digestsByThreads, exprBatchStage, invarianceProblems, withBuilds } from './stages.mjs';

const TIMEOUT = 6 * 3_600_000;

describe(`${ID[1]} every parallelized stage writes bit-identical SHA-256 outputs at DEEP_THREADS = 1, 4 and the machine's cores`, () => {
  let stages;
  before(() => {
    stages = withBuilds(STAGES, builtReleases());
    let probe;
    try {
      probe = builtProbe('change');
    } catch (error) {
      probe = error;
    }
    stages['deep_canvas::expr eval_batch, 8 fields over 100,000 vertices'] = probe instanceof Error ? () => { throw probe; } : exprBatchStage(probe);
  }, { timeout: TIMEOUT });

  test(`${ID[1]} each stage's output SHA-256 is the same at DEEP_THREADS = ${THREAD_COUNTS.join(', ')}`, () => {
    const digests = digestsByThreads(stages, THREAD_COUNTS);
    console.log(JSON.stringify({ platform: process.platform, digests }, null, 1));
    const problems = invarianceProblems(digests);
    assert.deepEqual(problems, [], problems.join('\n'));
  }, { timeout: TIMEOUT });

  test(`${ID[1]} a planted reduction summing floats in worker completion order (DEEP_THREADS_PLANT=completion_order_sum) fails the thread-count invariance test`, () => {
    const digests = digestsByThreads(stages, THREAD_COUNTS, PLANT);
    console.log(JSON.stringify({ planted: PLANT.DEEP_THREADS_PLANT, digests }, null, 1));
    const problems = invarianceProblems(digests).filter((p) => !p.includes('BLOCKED'));
    assert.ok(problems.length > 0, `the planted completion-order sum wrote the same bytes at every thread count, so the invariance test cannot see it:\n${JSON.stringify(digests, null, 1)}`);
  }, { timeout: TIMEOUT });
});
