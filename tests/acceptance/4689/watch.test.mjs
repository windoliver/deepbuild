import { test } from 'node:test';
import { LONG, assert } from './watch-helpers.mjs';
import { CASES, TIMED, scene } from './watch-cases.mjs';

for (const one of CASES) {
  test(`#4689.47564402 a planted landing that slows a listed timing test, ticked by main-watch.mjs with ${one.name} over its run, reads it as ${one.expected}`, LONG, async (t) => {
    const run = await scene(t, one);
    assert.equal(run.outcome, one.expected, `the main watch's tick read ${TIMED}'s failure with ${one.name} as ${run.outcome}, not ${one.expected}\n${run.shown}`);
  });
}
