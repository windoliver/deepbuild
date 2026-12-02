import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { affected, cleanPlain, cleanSuite, dump, passedCount, results, sandbox, summary, TEST, tree } from './helpers.mjs';

const SUITED = 'tests/fixture-4283-suited.test.mjs';
const PLAIN = 'tests/fixture-4283-plain.test.mjs';
const BASE_RESULTS = {
  state: 'PASS',
  files: [
    { file: PLAIN, state: 'PASS' },
    { file: SUITED, state: 'PASS' },
  ],
  other: [],
};

test('#4283.a79f38e6 for a run with no lingering file, affected.mjs --results reads as on the merge base, and the run passes as it does there', TEST, async (t) => {
  const box = sandbox(t);
  const fixture = tree(box, { [SUITED]: cleanSuite, [PLAIN]: cleanPlain });
  const file = join(box.dir, 'results.json');
  const run = await affected(box, fixture, [`--results=${file}`, SUITED, PLAIN]);
  const all = () => dump(box, run, file);
  assert.ok(!run.limited, `affected.mjs did not end by itself on two files that pass\n${all()}`);
  assert.deepEqual(results(file), BASE_RESULTS, `the --results file of a clean run doesn't read as on the merge base\n${all()}`);
  assert.match(summary(run.stdout), /^PASS affected: 0 new, 0 already failing on main, 0 inconclusive or blocked, 0 listed skips, 4 passed, /, `the clean run's summary doesn't read as on the merge base\n${all()}`);
  assert.equal(passedCount(run.stdout), 4, `the clean run counts other than its four tests as passed: a row for a test or suite queued or completed is read as a result\n${all()}`);
  assert.equal(run.status, 0, `the clean run exited ${run.status}, not 0 as on the merge base\n${all()}`);
});
