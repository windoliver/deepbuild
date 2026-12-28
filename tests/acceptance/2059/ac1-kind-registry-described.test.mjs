import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILD_SETS, COUNTS_FILE, FILE_MS, KIND, aboutKinds, brief, buildShow, checkedInCounts, described, dumped, kindRow, lane, naming } from './helper.mjs';

const DROPS_MARK_LINE = 'drops_mark_line_description';
const MARK_LINE = 'mark.line@1';

function kindCountProblems(set, path, dump) {
  const problems = [];
  const row = kindRow(dump);
  if (!row) return [`${set}: the dump holds no ${KIND}`];
  if (!Number.isInteger(row.total) || row.described !== row.total) {
    const bare = (row.entries ?? []).filter((e) => !described(e)).map((e) => e.name);
    problems.push(`${set}: ${KIND} reads described ${brief(row.described)} of ${brief(row.total)}; with no line: ${bare.join(', ') || 'none'}`);
  }
  const run = lane(path);
  if (run.status !== 0 && run.status !== 1) problems.push(`${set}: the lane ${run.said}`);
  for (const line of aboutKinds(run.fails)) problems.push(`${set}: ${line}`);
  return problems;
}

test('#2059 AC1 every build set reads described equal to total for kind@1 with the checked-in missing count at 0, and a registration dropping the line of mark.line@1 reads one fewer on the full set and fails naming it', { timeout: FILE_MS }, () => {
  const problems = [];
  const recorded = checkedInCounts()[KIND];
  if (recorded !== 0) problems.push(`${COUNTS_FILE} records ${brief(recorded)} kinds of ${KIND} with no line`);
  let full;
  for (const set of BUILD_SETS) {
    const bin = buildShow(set);
    const { path, dump } = dumped(bin);
    problems.push(...kindCountProblems(set, path, dump));
    if (set === 'full') full = bin;
  }
  assert.deepEqual(problems, []);
  const { path, dump } = dumped(full, DROPS_MARK_LINE);
  const row = kindRow(dump);
  assert.ok(Number.isInteger(row?.total) && row.described === row.total - 1, `the full set planted ${DROPS_MARK_LINE} reads ${KIND} described ${brief(row?.described)} of ${brief(row?.total)}`);
  const planted = kindCountProblems('full', path, dump);
  assert.ok(naming(planted, MARK_LINE).length > 0, `the full set planted ${DROPS_MARK_LINE} meets this test: ${brief(planted, 1500)}`);
});
