import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARE, BARE_REGISTRY, FILE_MS, KNOB, brief, buildShow, described, dumped, lane, missingCounts, naming, writeCounts } from './helper.mjs';

const COUNTS_GENERATED = 'counts_generated_sentence';

function countProblems(dump) {
  const problems = [];
  const rows = dump.registries ?? [];
  if (rows.length === 0) problems.push('the dump holds no registry');
  for (const r of rows) {
    const entries = r.entries ?? [];
    const withOne = entries.filter(described);
    if (!Number.isInteger(r.described) || !Number.isInteger(r.total)) {
      problems.push(`${r.name}: the dump carries described ${brief(r.described)} and total ${brief(r.total)}`);
    } else if (r.total !== entries.length || r.described !== withOne.length) {
      const bare = entries.filter((e) => !described(e)).map((e) => e.name);
      problems.push(`${r.name}: described ${r.described} of ${r.total}, but it holds ${entries.length} entries, ${withOne.length} with a description; without one: ${bare.join(', ') || 'none'}`);
    }
  }
  const knob = rows.find((r) => r.name === BARE_REGISTRY)?.entries?.find((e) => e.name === KNOB);
  if (!knob) problems.push(`${BARE_REGISTRY}: the dump holds no ${KNOB}`);
  else if (described(knob)) problems.push(`${BARE_REGISTRY}: ${KNOB} carries the description ${brief(knob.description)}`);
  return problems;
}

test('#2041 AC4 deep-show kinds --dump carries described and total per registry equal to a count over its own entries, a listing counting the generated sentence fails naming the registry and entry, and a recorded count one above the real one fails the lane as stale', { timeout: FILE_MS }, () => {
  const bin = buildShow(BARE);
  const { path, dump } = dumped(bin);
  assert.deepEqual(countProblems(dump), []);
  const planted = countProblems(dumped(bin, COUNTS_GENERATED).dump);
  assert.ok(naming(planted, BARE_REGISTRY, KNOB).length > 0, `the dump planted ${COUNTS_GENERATED} meets this test: ${brief(planted, 1200)}`);
  const real = missingCounts(dump);
  const stale = lane(path, writeCounts({ ...real, [BARE_REGISTRY]: real[BARE_REGISTRY] + 1 }));
  assert.ok(stale.status === 1 && stale.fails.some((l) => l.includes(BARE_REGISTRY) && /stale/i.test(l)), `${BARE_REGISTRY} recorded at ${real[BARE_REGISTRY] + 1}, one above the real count: the lane ${stale.said}`);
});
