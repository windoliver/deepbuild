import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, LONG, TIMED, scene } from './cases.mjs';

for (const one of CASES) {
  test(`a planted main watch whose idle reading is made from the load reads ${one.name} the other way than ${one.expected}`, LONG, async (t) => {
    const run = await scene(t, { ...one, counters: 'from-load' });
    assert.notEqual(run.outcome, one.expected, `with the idle cores made from the load, the tick still read ${TIMED}'s failure with ${one.name} as ${one.expected}, so the scene can't tell idle from load\n${run.shown}`);
  });
}
