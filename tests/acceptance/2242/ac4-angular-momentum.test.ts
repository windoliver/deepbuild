import { describe, expect, test } from 'vitest';
import {
  AC, REFERENCE, TIMEOUT, TUMBLE_SIZE, TUMBLE_TURN, ask, bakeOf, failFailures, kitCall, namesFailures, passFailures,
  prebuild, shownMeasured, type TestBackend,
} from './helpers.ts';

prebuild(['release', 'test']);

const NO_GYRO: TestBackend = 'no_gyroscopic';

describe(`${AC[4]} a box spun at (90, 180, 45)°/s keeps its angular momentum`, () => {
  test(`${AC[4]} Rapier 0.36.1 keeps the momentum's size within 0.5% and its direction within 1° for 10 s, through the kit and a bake`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall(), bakeOf(TUMBLE_SIZE)]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const size = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, TUMBLE_SIZE, 'this machine');
    const turn = passFailures(run.replies[0]!, run.replies[1]!, run.replies[2]!, TUMBLE_TURN, 'this machine');
    console.log(`${REFERENCE}: the momentum's size reads ${shownMeasured(size.read.measured)} kg·m²/s at step ${String(size.read.step)} against ${TUMBLE_SIZE.answer}; its direction turns at most ${shownMeasured(turn.read.measured)}° (step ${String(turn.read.step)})`);
    const failures = [...size.failures, ...turn.failures];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[4]} a test backend with the gyroscopic term off swings the momentum's direction by more than 10° and fails, naming the fixture and the angle`, () => {
    const run = ask([{ call: 'behavior_fixtures' }, kitCall()], { backend: NO_GYRO });
    expect(run.problem, `${run.what} answers`).toBe('');
    const fail = failFailures(run.replies[0]!, run.replies[1]!, TUMBLE_TURN, NO_GYRO, `the test backend ${NO_GYRO}`);
    const row = fail.row;
    const failures = [...fail.failures];
    if (row) {
      if (!(row.measured !== null && row.measured > 10)) failures.push(`${TUMBLE_TURN.name}: the kit's row reads ${shownMeasured(row.measured)}°, not more than 10°`);
      failures.push(...namesFailures(row, TUMBLE_TURN, [TUMBLE_TURN.name, shownMeasured(row.measured)]));
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
