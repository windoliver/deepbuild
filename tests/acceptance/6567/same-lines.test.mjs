import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITED_FIRST, EDITED_SECOND, partOf, proofOnTwoSuites } from './helpers.mjs';

const LIMIT = { timeout: 1_800_000 };

test("#6567.1dcd550f a Part of change that touches both suites gets every before and trace line and the exit code of the merge base's lane", LIMIT, (t) => {
  const result = proofOnTwoSuites(t, { commits: partOf({ ...EDITED_FIRST, ...EDITED_SECOND }), alsoMergeBaseLane: true });
  assert.ok(result.laneLines.length > 3, `the lane printed too few lines to compare\n${result.shown}`);
  const differ = result.mergeBase.laneLines.flatMap((line, index) => (result.laneLines[index] === line ? [] : [`line ${index + 1}: merge base ${JSON.stringify(line)}, here ${JSON.stringify(result.laneLines[index] ?? null)}`]));
  const extra = result.laneLines.slice(result.mergeBase.laneLines.length).map((line) => `only here: ${JSON.stringify(line)}`);
  assert.deepEqual([...differ, ...extra], [], `before and trace lines that differ from the merge base's lane\nhere:\n${result.shown}\nmerge base:\n${result.mergeBase.shown}`);
  assert.equal(result.status, result.mergeBase.status, `exit codes, here and on the merge base's lane\n${result.shown}`);
});
