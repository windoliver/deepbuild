import assert from 'node:assert/strict';
import test from 'node:test';
import { OTHER, OWN, failLines, guard, laneJson, scene, testFile } from './acceptance/3419/helpers.mjs';

const OWN_SUB = `tests/acceptance/${OWN}/jobs/`;
const OTHER_SUB = `tests/acceptance/${OTHER}/jobs/`;

test("a new lane file in a subfolder of the change's own suite passes the guard; one in a subfolder of another issue's suite is refused, naming it", (t) => {
  const own = guard(scene(t, { commits: [{ files: { [`${OWN_SUB}suite.test.mjs`]: testFile(), [`${OWN_SUB}lane.json`]: laneJson() } }] }));
  assert.deepEqual(failLines(own.stdout), [], own.all);
  assert.equal(own.status, 0, own.all);

  const other = guard(scene(t, { commits: [{ files: { [`${OTHER_SUB}suite.test.mjs`]: testFile(), [`${OTHER_SUB}lane.json`]: laneJson() } }] }));
  assert.notEqual(other.status, 0, other.all);
  assert.ok(failLines(other.stdout).some((line) => line.includes(`${OTHER_SUB}lane.json: a lane file in #${OTHER}'s folder`)), other.all);
});
