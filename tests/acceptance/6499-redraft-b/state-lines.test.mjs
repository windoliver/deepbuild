import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_TESTS, PLACES, stateLinesOfTheBeforeLaneIn } from './helpers.mjs';

test("#6499.8cf00661 with every wrong program, each test's state line is the one the lane that builds every workspace gives", { timeout: 1_200_000 }, (t) => {
  for (const place of PLACES) {
    const result = stateLinesOfTheBeforeLaneIn(t, place);
    const differing = FIXTURE_TESTS.filter(({ line }) => !result.lines.includes(line)).map(({ name, program }) => `${place}: ${name}, on ${program.name}`);
    assert.deepEqual(differing, [], `tests whose state line differs from the whole build's\n${result.shown}`);
    assert.deepEqual([...result.lines].sort(), FIXTURE_TESTS.map(({ line }) => line).sort(), `the state lines\n${result.shown}`);
  }
});
