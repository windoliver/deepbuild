import { describe, expect, test } from 'vitest';
import {
  AC, REFERENCE, SPIN_AXIS, SPIN_STEPS, TIMEOUT, ask, bakeOf, failFailures, kitCall, passFailures, prebuild, readsNear,
  shownMeasured, type TestBackend,
} from './helpers.ts';

prebuild(['release', 'test']);

const DAMPED: TestBackend = 'angular_damping_005';

describe(`${AC[3]} a box spun about its longest axis keeps its rate`, () => {
  test(`${AC[3]} Rapier 0.36.1 keeps the box at 180°/s within 0.1% at every step for 10 s, through the kit and a bake`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(SPIN_AXIS)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const spin = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, SPIN_AXIS, 'this machine');
    console.log(`${REFERENCE}: ${SPIN_AXIS.name} reads ${shownMeasured(spin.read.measured)}°/s at step ${String(spin.read.step)}, its farthest from 180°/s`);
    expect(spin.failures, spin.failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[3]} a test backend keeping an angular damping of 0.05/s reads 109°/s at 10 s and fails, naming the fixture`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall()], { backend: DAMPED });
    expect(run.problem, `${run.what} answers`).toBe('');
    const fail = failFailures(run.replies[0]!, run.replies[1]!, SPIN_AXIS, DAMPED, `the test backend ${DAMPED}`);
    const row = fail.row;
    const failures = row ? [...fail.failures, ...readsNear(row, SPIN_AXIS, 180 * Math.exp(-0.05 * (SPIN_STEPS / 120)), 0.01)] : fail.failures;
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
