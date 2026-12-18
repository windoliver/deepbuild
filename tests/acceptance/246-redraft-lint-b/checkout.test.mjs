import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutRoot, lintSummaries, plainEnv, runLintLane } from './lint-lane.mjs';

const LANE_RUN_MS = 55 * 60_000;

test('#246.2e9cb165 the lint lane run on this checkout as it stands prints PASS lint with its elapsed seconds', { timeout: LANE_RUN_MS + 2 * 60_000 }, () => {
  const run = runLintLane(checkoutRoot, plainEnv(), LANE_RUN_MS);
  assert.equal(run.error, undefined, `${run.error?.message}\n${run.stdout}\n${run.stderr}`);
  const summaries = lintSummaries(run.stdout);
  assert.equal(summaries.length, 1, `${run.stdout}\n${run.stderr}`);
  assert.match(summaries[0], /^PASS lint \(\d+(?:\.\d+)? s\)$/);
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});
