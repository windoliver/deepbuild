import assert from 'node:assert/strict';
import test from 'node:test';
import { LONG, REASON, aloneLength, rows, run } from './helpers.mjs';

test('#3712.2cd7b26c `node scripts/lanes.mjs alone --by-reason` prints no `no reason` row', LONG, () => {
  const out = run(['scripts/lanes.mjs', 'alone', '--by-reason']);
  assert.equal(out.status, 0, out.all);
  const printed = rows(out.stdout);
  assert.ok(printed.some(({ reason }) => REASON.test(reason)), `no reason row printed\n${out.all}`);
  const none = printed.filter(({ reason }) => reason === 'no reason');
  assert.deepEqual(none, [], `--by-reason prints a no reason row\n${out.all}`);
});

test("#3712.2cd7b26c `node scripts/lanes.mjs alone --by-reason`'s counts sum to the alone list's length", LONG, () => {
  const { length, all } = aloneLength();
  assert.ok(Number.isInteger(length) && length > 0, `scripts/lanes.mjs's alone list could not be read\n${all}`);
  const out = run(['scripts/lanes.mjs', 'alone', '--by-reason']);
  assert.equal(out.status, 0, out.all);
  const sum = rows(out.stdout).filter(({ reason }) => REASON.test(reason)).reduce((total, { count }) => total + count, 0);
  assert.equal(sum, length, `the binary, timing and shared counts --by-reason prints sum to ${sum}, not the alone list's ${length}\n${out.all}`);
});
