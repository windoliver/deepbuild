import assert from 'node:assert/strict';
import test from 'node:test';
import { AFFECTED, CASES, CORES, scene } from './classify-cases.mjs';

test(`#4689.a33d20f8 a timing failure in affected.mjs's classify with 1.5 cores idle beside a load of 200 counts as a failure; one with 0.5 cores idle beside a load of 0.5 is set apart`, (t) => {
  const runs = CASES.map((one) => ({ ...one, ...scene(t, AFFECTED, one) }));
  for (const run of runs) assert.ok(Math.abs(run.reading - run.idle * 1000) <= 20, `idleSince over the block read ${run.reading}, not the ${run.idle * 1000} planted on ${CORES} cores\n${run.shown}`);
  assert.deepEqual(
    Object.fromEntries(runs.map((run) => [run.name, run.outcome])),
    Object.fromEntries(runs.map((run) => [run.name, run.expected])),
    `classify judged the timing failure by something other than the idle cores read over the block:\n${runs.map((run) => `${run.name}: ${run.outcome}, expected ${run.expected}\n${run.shown}`).join('\n')}`,
  );
});
