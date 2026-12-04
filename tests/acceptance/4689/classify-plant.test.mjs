import assert from 'node:assert/strict';
import test from 'node:test';
import { CASES, READING_THE_LOAD, scene } from './classify-cases.mjs';

for (const one of CASES) {
  test(`a planted classify reading the load in place of the idle cores fails the classify case: ${one.name} is ${one.expected}`, (t) => {
    const run = scene(t, READING_THE_LOAD, one);
    assert.notEqual(run.outcome, one.expected, `the planted classify that reads the load still read ${one.name} as ${one.expected}, so the case can't tell it apart\n${run.shown}`);
  });
}
