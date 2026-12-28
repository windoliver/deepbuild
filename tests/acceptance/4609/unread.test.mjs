import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, judgeFive, measureWithCounters } from './helpers.mjs';
import { readerAnsweringEveryCoreIdle } from './plants/judges.mjs';

const WEREN_T_READ = /cores (?:weren't|were not) read/;

function unreadRunIsNeverUnloaded(reader = (run) => run) {
  const run = reader(measureWithCounters({ counters: 'unreadable', cores: 4, load: 0.5, command: ['sleep', '0.3'] }));
  const verdict = judgeFive(run);
  assert.equal(verdict.status, 'INCONCLUSIVE', `a run whose counters can't be read must read INCONCLUSIVE, but read ${verdict.status}`);
  assert.match(verdict.reason, WEREN_T_READ);
}

test(`${CRITERIA.unread} with the counters unreadable judgeLimit reads INCONCLUSIVE and says the cores weren't read`, () => {
  unreadRunIsNeverUnloaded();
});

test(`${CRITERIA.unread} a run of about 20 ms, under the counters' 100 ms, reads INCONCLUSIVE and says the cores weren't read`, () => {
  const run = measureWithCounters({ cores: 4, idle: 2, load: 0.5, command: ['sleep', '0.02'] });
  assert.ok(run.elapsedMs < 100, `the run took ${run.elapsedMs} ms, not under the 100 ms the counters resolve`);
  const verdict = judgeFive(run);
  assert.equal(verdict.status, 'INCONCLUSIVE', `a run of ${run.elapsedMs} ms must read INCONCLUSIVE, but read ${verdict.status}`);
  assert.match(verdict.reason, WEREN_T_READ);
});

test(`${CRITERIA.unread} a planted reader that answers every core idle when it can't read passes a loaded run and fails`, () => {
  assert.throws(() => unreadRunIsNeverUnloaded(readerAnsweringEveryCoreIdle), (error) => error instanceof assert.AssertionError && /must read INCONCLUSIVE/.test(error.message));
});
