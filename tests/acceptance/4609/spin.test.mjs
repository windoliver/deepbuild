import assert from 'node:assert/strict';
import test from 'node:test';
import { CRITERIA, judgeFive, measureWithCounters, spinEveryCore } from './helpers.mjs';
import { readingTakenOnceAfterTheRun } from './plants/judges.mjs';

async function runInsideSpinningCores(t) {
  const spinner = await spinEveryCore(t, 3);
  const run = measureWithCounters({ counters: 'real', load: 1, command: ['sleep', '1'] });
  await spinner.ended;
  return run;
}

function readsLoaded(run) {
  assert.ok(Number.isFinite(run.idle), `the run timed inside the spinning threads has no idle: ${JSON.stringify(run)}`);
  assert.ok(run.idle < 1000, `the run timed inside the spinning threads left ${run.idle} thousandths of a core idle, not under one core`);
  const verdict = judgeFive(run);
  assert.equal(verdict.status, 'INCONCLUSIVE', `the run timed inside the spinning threads must read loaded, but read ${verdict.status}: ${verdict.reason ?? ''}`);
}

test(`${CRITERIA.spin} a run timed inside threads spinning on every core for three seconds has idle under one core and reads loaded`, async (t) => {
  readsLoaded(await runInsideSpinningCores(t));
});

test(`${CRITERIA.spin} a planted reading taken once after the run, of the minute before it, reads it not loaded and fails`, async (t) => {
  const run = await runInsideSpinningCores(t);
  assert.throws(() => readsLoaded(readingTakenOnceAfterTheRun(run)), (error) => error instanceof assert.AssertionError && /not under one core|must read loaded/.test(error.message));
});
