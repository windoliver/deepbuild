import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLANNED, lane } from './helpers.mjs';

test('AC3 #3848.a2536d51 the design links lane reports no name that is not in the design: neither deep session nor deep export', { timeout: 900_000 }, () => {
  const r = lane();
  const unheld = r.lines.filter((line) => /^\s*#\d+ names `[^`]+`, which neither design doc holds/.test(line)).map((line) => line.trim());
  assert.deepEqual(unheld, [], r.shown);
  assert.ok(r.status === 0 || r.lines.some((line) => /^FAIL .*\b0 names are not in the design\b/.test(line)), r.shown);
});

test('AC3 #3848.a2536d51 the design links lane reports no stale planned name: not deep waiter', { timeout: 900_000 }, () => {
  const r = lane();
  const stale = r.lines.filter((line) => line.trim().startsWith(`${PLANNED}:`)).map((line) => line.trim());
  assert.deepEqual(stale, [], r.shown);
  assert.ok(r.status === 0 || r.lines.some((line) => /^FAIL .*\b0 planned names are stale\b/.test(line)), r.shown);
});
