import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BARE, BARE_REGISTRY, FILE_MS, KNOB, brief, buildShow, dumped, entryNamed, lane, listed, missingCounts, naming, registryNamed, sheetText, writeCounts } from './helper.mjs';

const RAISES = 'raises_recorded_count';

function newEntryProblems(dumpPath, recorded, planted) {
  const counts = writeCounts(recorded);
  const before = readFileSync(counts, 'utf8');
  const run = lane(dumpPath, counts, planted);
  const problems = [];
  if (run.status !== 1) problems.push(`the lane ${run.said}`);
  if (naming(run.fails, KNOB).length === 0) problems.push(`no FAIL line names ${KNOB}: ${run.said}`);
  const after = readFileSync(counts, 'utf8');
  if (after !== before) problems.push(`the lane rewrote the recorded counts: ${BARE_REGISTRY} now ${brief(JSON.parse(after)[BARE_REGISTRY])}`);
  return problems;
}

test('#2041 AC1 a new module entry with no description is listed and sheeted with none and counted missing, fails the lane against its recorded count naming it, and a lane that raises the count itself fails this test', { timeout: FILE_MS }, () => {
  const bin = buildShow(BARE);
  const knob = entryNamed(listed(bin, BARE_REGISTRY), KNOB);
  assert.ok(knob.description === undefined || knob.description === null, `deep_kinds list gives ${KNOB} of ${BARE_REGISTRY} the description ${brief(knob.description)}`);
  const line = sheetText(bin).split('\n').find((l) => l.startsWith(`- ${KNOB} (${BARE_REGISTRY})`));
  assert.equal(line?.replace(/ \[[0-9a-f]{12}\]$/, ''), `- ${KNOB} (${BARE_REGISTRY})`, `the sheet's line for ${KNOB}: ${brief(line)}`);
  const { path, dump } = dumped(bin);
  const row = registryNamed(dump, BARE_REGISTRY);
  assert.deepEqual({ described: row?.described, total: row?.total }, { described: 0, total: 1 }, `the dump counts ${BARE_REGISTRY}: ${brief(row && { ...row, entries: undefined })}`);
  const recorded = { ...missingCounts(dump), [BARE_REGISTRY]: 0 };
  assert.deepEqual(newEntryProblems(path, recorded), []);
  const planted = newEntryProblems(path, recorded, RAISES);
  assert.ok(planted.length > 0, `the lane planted ${RAISES} meets this test`);
});
