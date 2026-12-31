import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_TESTS, beforeLaneOnFixture, lineEveryWorkspaceBuildGives, linesNaming } from './fixture.mjs';

test("#6499.8cf00661 with every wrong program, each test's state line is the one the lane that builds every workspace gives", { timeout: 1_200_000 }, (t) => {
  const { stateLines, shown } = beforeLaneOnFixture(t);
  const differing = FIXTURE_TESTS
    .filter((fixtureTest) => linesNaming(stateLines, fixtureTest).join('\n') !== lineEveryWorkspaceBuildGives(fixtureTest))
    .map((fixtureTest) => `${fixtureTest.name}, on ${fixtureTest.program.name}: ${linesNaming(stateLines, fixtureTest).join(' | ') || 'no state line'}`);
  assert.deepEqual(differing, [], `tests whose state line differs from the one every workspace's build gives\n${shown}`);
});
