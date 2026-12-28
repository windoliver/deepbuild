import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { affected, dump, expectIdleStop, HANG, hangFile, jobReport, nodePassFile, notedAs, sandbox, summary, TEST, tree, vitestPassFile } from './helpers.mjs';

const HANGING = 'tests/fixture-4279-hang.test.mjs';
const NODE_PASS = 'tests/fixture-4279-pass.test.mjs';
const VITEST_PASS = 'tests/fixture-4279/pass.test.ts';
const RESULTS = ['pass', 'fail', 'skip'];

function beganFirst(rows, sameTest) {
  const late = [];
  rows.forEach((row, at) => {
    if (!RESULTS.includes(row.type) || row.suite) return;
    if (!rows.slice(0, at).some((before) => !RESULTS.includes(before.type) && !['end', 'unhandled', 'no-grant'].includes(before.type) && sameTest(before, row))) late.push(row.name);
  });
  return late;
}

test("#4279.891c0273 a node test that never ends is named in its stopped job's record by its full name, and its job's report holds a row of it", TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [HANGING]: hangFile(box) }), [HANGING]);
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  assert.ok(notedAs(box, 'file'), `${HANGING} never noted its process, so this run proves nothing\n${all()}`);
  const full = `${HANG.suite} › ${HANG.test}`;
  assert.ok(run.stdout.includes(full), `the stop's message doesn't name the test in flight by its full name, "${full}"\n${all()}`);
  const rows = jobReport(run, 'node');
  assert.ok(rows.some((row) => row.name === HANG.test), `the job's report holds no row of "${HANG.test}", the test that began and never ended\n${JSON.stringify(rows)}\n${all()}`);
});

test("#4279.891c0273 in passing files, vitest's and node's, each test's row for beginning comes before its result row, and --results for the clean run reads as on the merge base", TEST, async (t) => {
  const box = sandbox(t);
  const results = join(box.dir, 'results.json');
  const run = await affected(box, tree(box, { [NODE_PASS]: nodePassFile, [VITEST_PASS]: vitestPassFile }), [`--results=${results}`, NODE_PASS, VITEST_PASS]);
  const all = () => dump(box, run);
  assert.ok(!run.limited && run.status === 0 && /^PASS affected: .*\b4 passed\b/.test(summary(run.stdout)), `the clean run didn't read PASS with its 4 tests passed\n${all()}`);
  assert.deepEqual(JSON.parse(readFileSync(results, 'utf8')), { state: 'PASS', files: [{ file: NODE_PASS, state: 'PASS' }, { file: VITEST_PASS, state: 'PASS' }], other: [] }, `--results for the clean run doesn't read as on the merge base\n${all()}`);

  const vitestRows = jobReport(run, 'vitest');
  const nodeRows = jobReport(run, 'node');
  assert.equal(vitestRows.filter((row) => row.type === 'pass').length, 2, `the vitest report holds not two pass rows\n${JSON.stringify(vitestRows)}`);
  assert.equal(nodeRows.filter((row) => row.type === 'pass' && !row.suite).length, 2, `the node report holds not two pass rows\n${JSON.stringify(nodeRows)}`);
  assert.deepEqual(beganFirst(vitestRows, (a, b) => a.name === b.name && a.file === b.file), [], `in the vitest report these tests have no row for beginning before their result row\n${JSON.stringify(vitestRows)}`);
  assert.deepEqual(beganFirst(nodeRows, (a, b) => a.name === b.name && a.file === b.file && a.nesting === b.nesting), [], `in the node report these tests have no row for beginning before their result row\n${JSON.stringify(nodeRows)}`);
});
