import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FILE_MS, FITS, OVER, buildShow, laneOnExactCounts, naming } from './helper.mjs';

test('#2041 AC3 a description of 201 characters fails the lane naming the entry and its length, and one of 200 passes', { timeout: FILE_MS }, () => {
  const run = laneOnExactCounts(buildShow('test-long-descriptions'));
  assert.ok(run.status === 1 && naming(run.fails, OVER, '201').length > 0, `${OVER}, 201 characters: the lane ${run.said}`);
  assert.deepEqual(naming(run.fails, FITS), [], `${FITS}, 200 characters, is failed by the lane`);
});
