import { describe, expect, test } from 'vitest';
import {
  AC, REFERENCE, SENSOR_REST, TIMEOUT, ask, bakeOf, failFailures, kitCall, namesFailures, passFailures, prebuild,
  sensorRead, show, type TestBackend,
} from './helpers.ts';

prebuild(['release', 'test']);

const DROPS: TestBackend = 'sensor_drops_sleepers';

describe(`${AC[5]} a box that sleeps inside a static sensor stays entered`, () => {
  test(`${AC[5]} Rapier 0.36.1 writes one sensor_enter, then rest, and no sensor_exit in the 5 s the box sleeps, through the kit and a bake`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(SENSOR_REST)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const kept = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, SENSOR_REST, 'this machine');
    const read = sensorRead(run.replies[2]!, 'the bake');
    console.log(`${REFERENCE}: sensor_enter at ${show(read.enters)}, rest at ${String(read.rest)}, sensor_exit at ${show(read.exits)}`);
    expect(kept.failures, kept.failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} a test backend that drops a sensor's overlaps with sleeping bodies writes sensor_exit on the step the box sleeps and fails, naming the step`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(SENSOR_REST)], { backend: DROPS });
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = sensorRead(run.replies[2]!, `the bake on ${DROPS}`);
    const fail = failFailures(run.replies[0]!, run.replies[1]!, SENSOR_REST, DROPS, `the test backend ${DROPS}`);
    const failures = [...fail.failures];
    if (read.rest === null || read.exits.length === 0 || read.exits[0] !== read.rest) failures.push(`${SENSOR_REST.name}: on ${DROPS} the bake's first sensor_exit is at ${show(read.exits)}, its rest at ${String(read.rest)}, not one step`);
    const row = fail.row;
    if (row) {
      const step = row.raw['step'];
      if (step !== read.rest) failures.push(`${SENSOR_REST.name}: the kit's row names step ${show(step)}, not the rest step ${String(read.rest)}`);
      failures.push(...namesFailures(row, SENSOR_REST, [SENSOR_REST.name, `step ${String(read.rest)}`]));
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
