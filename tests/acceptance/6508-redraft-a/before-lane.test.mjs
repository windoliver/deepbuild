import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILD_EVERY_WORKSPACE, FIXTURE_TESTS, PLACES, beforeLaneIn, packagesBuiltFor } from '../6499/helpers.mjs';

const beganBeforeB = (order) => order.slice(0, order.indexOf('b')).sort();

test("#6508.d8f727b8 on #6499's fixture the before lane gives the same state lines, and a whole build begins c before b, which waits on a", { timeout: 1_200_000 }, (t) => {
  for (const place of PLACES) {
    const result = beforeLaneIn(t, place);
    assert.deepEqual(result.stateLines, FIXTURE_TESTS.map(({ line }) => line), `the state lines\n${result.shown}`);
    const began = Object.fromEntries(BUILD_EVERY_WORKSPACE.map((program) => [program.name, packagesBuiltFor(result, program)]));
    assert.deepEqual(Object.fromEntries(Object.entries(began).map(([name, order]) => [name, beganBeforeB(order)])), Object.fromEntries(BUILD_EVERY_WORKSPACE.map(({ name }) => [name, ['a', 'c']])), `${place}: the packages whose build began before b's, for each wrong program that builds every workspace; builds in the order they began: ${JSON.stringify(began)}\n${result.shown}`);
  }
});
