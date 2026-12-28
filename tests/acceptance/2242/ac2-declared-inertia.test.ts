import { describe, expect, test } from 'vitest';
import {
  AC, REFERENCE, ROLL_HOOP, ROLL_SPHERE, TIMEOUT, ask, bakeOf, failFailures, kitCall, namesFailures, passFailures,
  prebuild, readsNear, shownMeasured,
} from './helpers.ts';

prebuild(['release']);

describe(`${AC[2]} a sphere with inertia written as m r² rolls at g sin θ ÷ 2`, () => {
  test(`${AC[2]} Rapier 0.36.1 moves the sphere with a hoop's inertia 4.905 m within 1% at 2 s, through the kit and a bake`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(ROLL_HOOP)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const hoop = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, ROLL_HOOP, 'this machine');
    console.log(`${REFERENCE}: ${ROLL_HOOP.name} reads ${shownMeasured(hoop.read.measured)} m against ${ROLL_HOOP.answer}`);
    expect(hoop.failures, hoop.failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} a wrapper that ignores a written inertia reads 7.007 m and fails, naming the fixture, 4.905 m and its reading`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall()], { planted: 'inertia_ignored' });
    expect(run.problem, `${run.what} answers`).toBe('');
    const fail = failFailures(run.replies[0]!, run.replies[1]!, ROLL_HOOP, REFERENCE, 'deep-physics --planted inertia_ignored');
    const row = fail.row;
    const failures = row
      ? [...fail.failures, ...readsNear(row, ROLL_HOOP, ROLL_SPHERE.answer, 0.01), ...namesFailures(row, ROLL_HOOP, [ROLL_HOOP.name, String(row.answer), shownMeasured(row.measured)])]
      : fail.failures;
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
