import { describe, expect, test } from 'vitest';
import {
  AC, REFERENCE, ROLL_CYLINDER, ROLL_SPHERE, TIMEOUT, ask, bakeOf, failFailures, kitCall, namesFailures, passFailures,
  prebuild, readsNear, shownMeasured, type TestBackend,
} from './helpers.ts';

prebuild(['release', 'test']);

const DOUBLE: TestBackend = 'double_inertia';
const FRICTIONLESS: TestBackend = 'no_friction';

function twinFailures(backend: TestBackend, reads: number): string[] {
  const run = ask([{ call: 'behavior_fixtures' }, kitCall()], { backend });
  if (run.problem) return [run.problem];
  const fail = failFailures(run.replies[0]!, run.replies[1]!, ROLL_SPHERE, backend, `the test backend ${backend}`);
  if (!fail.row) return fail.failures;
  console.log(`${backend}: ${fail.row.what}`);
  return [...fail.failures, ...readsNear(fail.row, ROLL_SPHERE, reads, 0.01)];
}

describe(`${AC[1]} a sphere and a cylinder roll down a 30° slope at g sin θ ÷ (1 + k)`, () => {
  test(`${AC[1]} Rapier 0.36.1 moves the sphere 7.007 m within 1% and the cylinder 6.540 m within 5% at 2 s, through the kit and a bake`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(ROLL_SPHERE), bakeOf(ROLL_CYLINDER)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const sphere = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, ROLL_SPHERE, 'this machine');
    const cylinder = passFailures(run.replies[0]!, run.replies[1]!, run.replies[3]!, ROLL_CYLINDER, 'this machine');
    console.log(`${REFERENCE}: ${ROLL_SPHERE.name} reads ${shownMeasured(sphere.read.measured)} m against ${ROLL_SPHERE.answer}; ${ROLL_CYLINDER.name} reads ${shownMeasured(cylinder.read.measured)} m against ${ROLL_CYLINDER.answer}`);
    const failures = [...sphere.failures, ...cylinder.failures];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a test backend giving every body twice its shape's inertia reads 5.450 m for the sphere and fails, naming the backend, the fixture, 7.007 m, 1% and its reading`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall()], { backend: DOUBLE });
    expect(run.problem, `${run.what} answers`).toBe('');
    const fail = failFailures(run.replies[0]!, run.replies[1]!, ROLL_SPHERE, DOUBLE, `the test backend ${DOUBLE}`);
    const row = fail.row;
    const failures = row
      ? [...fail.failures, ...readsNear(row, ROLL_SPHERE, 5.45, 0.01), ...namesFailures(row, ROLL_SPHERE, [DOUBLE, ROLL_SPHERE.name, String(row.answer), '1%', shownMeasured(row.measured)])]
      : fail.failures;
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a test backend whose friction is 0 reads 9.810 m for the sphere and fails`, () => {
    const failures = twinFailures(FRICTIONLESS, 9.81);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
