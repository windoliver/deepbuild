import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, judgeFive, measureWithCounters } from './helpers.mjs';
import { judgeReadingTheLoad } from './plants/judges.mjs';

const runOf = (idle, load) => ({ ...measureWithCounters({ cores: 4, idle, load, command: ['sleep', '0.3'] }), named: `the run whose counters show ${idle} cores idle beside a one-minute load of ${load}` });

function countersDecideLoaded(judge) {
  const tight = runOf(0.5, 0.5);
  const spare = runOf(1.5, 200);
  assert.ok(Math.abs(tight.idle - 500) <= 20, `${tight.named} has idle ${tight.idle}, not 500 thousandths of a core`);
  assert.ok(Math.abs(spare.idle - 1500) <= 20, `${spare.named} has idle ${spare.idle}, not 1500 thousandths of a core`);
  const loaded = judgeFive(tight, undefined, undefined, judge);
  assert.equal(loaded.status, 'INCONCLUSIVE', `${tight.named} must read loaded, INCONCLUSIVE, but read ${loaded.status}: ${loaded.reason ?? ''}`);
  const counted = judgeFive(spare, undefined, undefined, judge);
  assert.equal(counted.status, 'PASS', `${spare.named} must read not loaded and PASS within its limit, but read ${counted.status}: ${counted.reason ?? ''}`);
}

test(`${CRITERIA.counters} counters showing 0.5 cores idle read loaded beside a load of 0.5, and 1.5 cores idle read not loaded beside a load of 200`, () => {
  countersDecideLoaded();
});

test(`${CRITERIA.counters} a planted judge that reads the load calls the first run not loaded and the second loaded, and fails`, () => {
  assert.throws(() => countersDecideLoaded(judgeReadingTheLoad), (error) => error instanceof assert.AssertionError && /the run whose counters show [\d.]+ cores idle beside a one-minute load of [\d.]+/.test(error.message));
});
