import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LANE_TIMEOUT_MS, laneVerdicts, mirrorCheckout, plantUnreadableTrackedNote, plantWorkflow, removeMirror, runLintLane, WORKFLOW } from './scratch.mjs';

const TEST_TIMEOUT_MS = LANE_TIMEOUT_MS + 10 * 60 * 1000;
let mirror;

before(() => {
  mirror = mirrorCheckout();
}, { timeout: TEST_TIMEOUT_MS });

after(() => {
  if (mirror) removeMirror(mirror);
});

test('#246.2e9cb165 the lint lane on a mirror of the clean checkout runs repo-rules and prints PASS lint with its seconds', { timeout: TEST_TIMEOUT_MS }, () => {
  const run = runLintLane(mirror);
  assert.ok(run.lines.includes('PASS workflows: .github/workflows/ has no entries'), `the lint lane printed no repo-rules workflows line:\n${run.output}`);
  assert.deepEqual(laneVerdicts(run).map((line) => line.replace(/\(\d+(?:\.\d+)? s\)$/, '(… s)')), ['PASS lint (… s)'], run.output);
  assert.equal(run.status, 0, run.output);
});

test('#246.094f105c a file at .github/workflows/ci.yml makes the lint lane summary read FAIL lint: workflows: .github/workflows/ci.yml', { timeout: TEST_TIMEOUT_MS }, (t) => {
  t.after(plantWorkflow(mirror.repo));
  const run = runLintLane(mirror);
  assert.deepEqual(laneVerdicts(run), [`FAIL lint: workflows: ${WORKFLOW}`], run.output);
  assert.equal(run.status, 1, run.output);
});

test('#246.833bf30b a tracked file of mode 000 as the only problem makes the lint summary read BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)', { timeout: TEST_TIMEOUT_MS }, (t) => {
  t.after(plantUnreadableTrackedNote(mirror.repo));
  const run = runLintLane(mirror);
  assert.deepEqual(laneVerdicts(run), ['BLOCKED lint: secrets: notes/locked.md cannot be read (EACCES)'], run.output);
  assert.equal(run.status, 1, run.output);
});

test('#246.833bf30b the unreadable tracked file beside a FAIL makes the lint summary read FAIL lint', { timeout: TEST_TIMEOUT_MS }, (t) => {
  t.after(plantUnreadableTrackedNote(mirror.repo));
  t.after(plantWorkflow(mirror.repo));
  const run = runLintLane(mirror);
  const verdicts = laneVerdicts(run);
  assert.equal(verdicts.length, 1, run.output);
  assert.match(verdicts[0], /^FAIL lint: /, run.output);
  assert.equal(run.status, 1, run.output);
});
