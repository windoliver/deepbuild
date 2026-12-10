import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APART, COUNTED, LONG, NAME, TIMED, scene } from './cases.mjs';

test(`#1873.36e78550 a planted landing that slows a listed timing test, ticked with one core or more idle over its run, pauses landings naming the test; with under one core idle, it pauses nothing and names the idle cores, whatever the load`, LONG, async (t) => {
  const counted = await scene(t, COUNTED);
  assert.equal(counted.after.state, 'paused', `with ${COUNTED.name} the slowed timing test was set apart: landings didn't pause\n${counted.shown}`);
  assert.ok(counted.after.line.includes(NAME), `landings paused, but status doesn't name the test ${TIMED}\n${counted.shown}`);
  const apart = await scene(t, APART);
  assert.ok(apart.open, `with ${APART.name} the slowed timing test paused landings\n${apart.shown}`);
  assert.ok(apart.naming, `with ${APART.name} no line of the tick names the test with the idle cores it read\n${apart.shown}`);
});
