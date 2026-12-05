import { test } from 'node:test';
import { LONG, assert } from './watch-helpers.mjs';
import { CASES, TIMED, scene } from './watch-cases.mjs';

for (const one of CASES) {
  test(`a planted main watch whose idle reading is made from the load fails the main watch case: ${one.name} is ${one.expected}`, LONG, async (t) => {
    const run = await scene(t, { ...one, counters: 'from-load' });
    assert.notEqual(run.outcome, one.expected, `with the idle cores made from the load, the tick still read ${TIMED}'s failure with ${one.name} as ${one.expected}, so the case can't tell it apart\n${run.shown}`);
  });
}
