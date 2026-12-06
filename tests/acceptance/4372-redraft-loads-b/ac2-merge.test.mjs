import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { buildReleaseCanvas, mergeOnceAfterWarmUp, tenThousandItemMergeLine } from './helpers.mjs';

before(() => buildReleaseCanvas());

test('AC2 #4372.b49eb497: a 10,000-item merge reads timing.merge_ms under 25 ms on the reference Mac', (t) => {
  const line = tenThousandItemMergeLine();
  const runs = [], loads = [], idle = [];
  for (let k = 0; k < 5; k++) {
    const { measured, mergeMs, load, idle: cores } = mergeOnceAfterWarmUp(line);
    assert.equal(measured.outcome, 'merged', `the merge answered ${JSON.stringify(measured).slice(0, 400)}`);
    assert.ok(Number.isFinite(mergeMs), `the answer carries no timing.merge_ms: ${JSON.stringify(measured.timing)}`);
    assert.ok(Number.isFinite(measured.timing.check_ms), `the answer carries no timing.check_ms: ${JSON.stringify(measured.timing)}`);
    runs.push(mergeMs);
    loads.push(load);
    idle.push(cores);
  }
  const verdict = judgeLimit({ limit: 25, runs, fingerprint: fingerprint(), loads, idle });
  t.diagnostic(JSON.stringify({ ...verdict, loads, idle }));
  assert.notEqual(verdict.status, 'FAIL', verdict.reason);
  assert.notEqual(verdict.status, 'BLOCKED', verdict.reason);
  if (verdict.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${verdict.reason}`);
  assert.equal(verdict.status, 'PASS');
});
