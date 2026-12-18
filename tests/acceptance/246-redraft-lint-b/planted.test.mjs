import assert from 'node:assert/strict';
import test from 'node:test';
import { copyCheckoutAsItStands, copyLaneEnv, lintSummaries, plantTrackedUnreadableNote, plantWorkflowFile, runLintLane, standInForLintCommandsOtherThanRepoRules } from './lint-lane.mjs';

const LANE_RUN_MS = 15 * 60_000;
const TEST = { timeout: LANE_RUN_MS + 5 * 60_000 };

function lintLaneOnPlantedCopy(t, plant) {
  const { dir, copy } = copyCheckoutAsItStands(t);
  const bin = standInForLintCommandsOtherThanRepoRules(dir, copy);
  plant(copy);
  const run = runLintLane(copy, copyLaneEnv(dir, bin), LANE_RUN_MS);
  assert.equal(run.error, undefined, `${run.error?.message}\n${run.stdout}\n${run.stderr}`);
  return run;
}

test('#246.094f105c a copy of this checkout with .github/workflows/ci.yml planted gets the lint lane summary FAIL lint: workflows: .github/workflows/ci.yml', TEST, (t) => {
  const run = lintLaneOnPlantedCopy(t, plantWorkflowFile);
  assert.deepEqual(lintSummaries(run.stdout), ['FAIL lint: workflows: .github/workflows/ci.yml'], `${run.stdout}\n${run.stderr}`);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
});

test('#246.833bf30b a copy of this checkout whose only problem is a tracked notes/locked.md at mode 000 gets the lint lane summary BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)', TEST, (t) => {
  const run = lintLaneOnPlantedCopy(t, plantTrackedUnreadableNote);
  assert.deepEqual(lintSummaries(run.stdout), ['BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)'], `${run.stdout}\n${run.stderr}`);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
});

test('#246.833bf30b a copy of this checkout with .github/workflows/ci.yml beside the unreadable notes/locked.md gets a lint lane summary that reads FAIL lint', TEST, (t) => {
  const run = lintLaneOnPlantedCopy(t, (copy) => {
    plantTrackedUnreadableNote(copy);
    plantWorkflowFile(copy);
  });
  const summaries = lintSummaries(run.stdout);
  assert.equal(summaries.length, 1, `${run.stdout}\n${run.stderr}`);
  assert.match(summaries[0], /^FAIL lint: /);
  assert.equal(run.status, 1, `${run.stdout}\n${run.stderr}`);
});
