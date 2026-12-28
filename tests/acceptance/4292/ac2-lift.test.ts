import { describe, expect, it } from 'vitest';
import {
  AC, LIFTS, LIFT_SECONDS, SINKS, SPEED, STALL_AS_CAP, TIMEOUT, TODAY_LIFT, WEIGHTS, ask, bake, caught, fmt, liftFailures, liftMotor, liftWorld, named, none,
  prebuild, readOf, seriesOf, thirdSecond,
} from './helpers.ts';

prebuild(['release', 'test']);

const ID = AC[2];

describe(`${ID} a weight on a vertical slider whose motor has target 2 m/s and stall_force 40 N settles at 2 × (1 − m g ÷ 40)`, () => {
  it(`${ID} over its third second it lifts 1 kg at 1.510 m/s, 2 kg at 1.019 m/s and 3 kg at 0.529 m/s, within 1%, and 5 kg sinks`, () => {
    const replies = ask([...WEIGHTS.map((m) => bake(liftWorld(m, liftMotor()), LIFT_SECONDS)), bake(liftWorld(SINKS, liftMotor()), LIFT_SECONDS)]);
    const failures = WEIGHTS.flatMap((m, i) => liftFailures(replies[i]!, LIFTS[i]!, m));
    const sinking = thirdSecond(seriesOf(replies[WEIGHTS.length]!, SPEED, LIFT_SECONDS, `the ${SINKS} kg weight`));
    const rising = sinking.filter((v) => !(v < 0));
    if (rising.length) failures.push(`the ${SINKS} kg weight, past the stall, doesn't sink over its third second: ${rising.length} samples read ${fmt(rising[0]!)} m/s or more`);
    none(failures, 'the weights on the stall motor');
  }, TIMEOUT);

  it(`${ID} (planted: ${STALL_AS_CAP}) a backend that runs today's motor at max_force 40 lifts all three at 1.219 m/s and fails, naming the fixture and the speeds`, () => {
    const replies = ask(WEIGHTS.map((m) => bake(liftWorld(m, liftMotor()), LIFT_SECONDS)), { backend: STALL_AS_CAP });
    const each = WEIGHTS.map((m, i) => liftFailures(replies[i]!, LIFTS[i]!, m));
    const all = each.flat();
    caught(all, `${STALL_AS_CAP}, judged on the three weights`);
    LIFTS.forEach((f, i) => {
      named(each[i]!, [f.name], `${STALL_AS_CAP} on the ${WEIGHTS[i]} kg weight`);
      const read = readOf(each[i]!, f.name);
      expect(read, `the failure names the speed: ${all.join('; ')}`).not.toBeNull();
      expect(Math.abs(read! - TODAY_LIFT), `${STALL_AS_CAP} lifts ${WEIGHTS[i]} kg at ${TODAY_LIFT} m/s within 2%: ${all.join('; ')}`).toBeLessThanOrEqual(0.02 * TODAY_LIFT);
    });
  }, TIMEOUT);
});
