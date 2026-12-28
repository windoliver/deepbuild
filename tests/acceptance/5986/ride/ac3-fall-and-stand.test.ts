import { describe, it } from 'vitest';
import {
  AC, COM_HEIGHT, G, MASS, RATE, ROLL_INERTIA, TIMEOUT, bikeWorld, caught, fmt, leanReadFailures, named, near, none, prebuild, range, ride, stepAt,
  type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const SET_AT = 1;
const TIPPED = 10;
const FALL_TIME = Math.acosh(TIPPED / SET_AT) / Math.sqrt((MASS * G * COM_HEIGHT) / (ROLL_INERTIA + MASS * COM_HEIGHT ** 2));
const HELD_WITHIN = 0.1;

function fallFailures(planted?: Planted): { failures: string[]; time: number } {
  const steps = stepAt(1.5);
  const r = ride(bikeWorld({ stand: false, leftLean: SET_AT }), steps, [], 'the bike set at 1° without a stand', planted);
  const failures = leanReadFailures(r);
  const k = r.lean.findIndex((x) => x > TIPPED);
  if (k < 1) return { failures: [...failures, `bike, set at a lean of 1° at rest without a stand, never passes 10° to that side in 1.5 s: it leans ${fmt(r.lean[steps]!)}° at the end`], time: Infinity };
  const before = r.lean[k - 1]!;
  const time = (k - 1 + (TIPPED - before) / (r.lean[k]! - before)) / RATE;
  if (!near(time, FALL_TIME, 0.05)) failures.push(`bike passes 10° at ${fmt(time)} s, not ${fmt(FALL_TIME)} s within 5%`);
  return { failures, time };
}

describe(`${ID} at rest only a stand holds the bike up`, () => {
  it(`${ID} without stand, set at a lean of 1°, it passes 10° at 0.940 s, within 5%`, () => {
    const f = fallFailures();
    console.log(`the fall from 1°: passes 10° at ${fmt(f.time)} s, worked ${fmt(FALL_TIME)} s`);
    none(f.failures, 'the fall at rest');
  }, TIMEOUT);

  it(`${ID} with stand, set at the same lean, it is within 0.1° of upright from 0.5 s to 10 s`, () => {
    const r = ride(bikeWorld({ stand: true, leftLean: SET_AT }), stepAt(10), [], 'the bike set at 1° on its stand');
    const off = range(stepAt(0.5), stepAt(10)).find((k) => !(Math.abs(r.lean[k]!) <= HELD_WITHIN));
    none([...leanReadFailures(r), ...(off === undefined ? [] : [`bike on its stand leans ${fmt(r.lean[off]!)}° at step ${off}, not within 0.1° of upright`])], 'the stand');
  }, TIMEOUT);

  it(`${ID} (twin: balance_stands_without_stand) a balance that holds it up at rest without a stand fails, naming the body`, () => {
    const { failures } = fallFailures('balance_stands_without_stand');
    caught(failures, 'balance_stands_without_stand');
    named(failures, ['bike, set at a lean of 1° at rest without a stand, never passes 10°'], 'balance_stands_without_stand\'s failure names the body');
  }, TIMEOUT);
});
