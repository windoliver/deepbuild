import { describe, expect, it } from 'vitest';
import {
  AC, AT_TAU, HEAVY_NO_LOAD, HEAVY_SETTLED, HEAVY_SPIN_UP, HEAVY_TAU, SLOPE_BY_INERTIA, TAU, TIMEOUT, ask, bake, ballWorld, caught, firstCrossing, fmt, named, none,
  prebuild, spinUpFailures, stallMotor,
} from './helpers.ts';

prebuild(['release', 'test']);

const ID = AC[4];
const heavy = (): ReturnType<typeof ballWorld> => ballWorld(stallMotor(), 2);

describe(`${ID} the same stall and target give the same line whatever inertia the joint carries`, () => {
  it(`${ID} the ball of twice the inertia reaches 1,200°/s within 1% and takes 4.189 s to 63.2% of it`, () => {
    const reply = ask([bake(heavy(), HEAVY_SETTLED)])[0]!;
    const s = spinUpFailures(reply, HEAVY_SPIN_UP, HEAVY_NO_LOAD, HEAVY_TAU, HEAVY_SETTLED, 'the heavier ball');
    const t = firstCrossing(s.speeds, AT_TAU);
    if (t === null || Math.abs(t - HEAVY_TAU) > 0.02 * HEAVY_TAU) s.failures.push(`fixture ${HEAVY_SPIN_UP.name}: the heavier ball first reaches ${AT_TAU}°/s at ${t === null ? 'no step' : `${fmt(t)} s`}, not ${HEAVY_TAU} s within 2%`);
    none(s.failures, 'the heavier ball');
  }, TIMEOUT);

  it(`${ID} (planted: ${SLOPE_BY_INERTIA}) a backend whose line's slope scales with the inertia it turns takes 2.094 s again and fails`, () => {
    const reply = ask([bake(heavy(), HEAVY_SETTLED)], { backend: SLOPE_BY_INERTIA })[0]!;
    const s = spinUpFailures(reply, HEAVY_SPIN_UP, HEAVY_NO_LOAD, HEAVY_TAU, HEAVY_SETTLED, `the heavier ball on ${SLOPE_BY_INERTIA}`);
    caught(s.failures, `${SLOPE_BY_INERTIA}, judged on the heavier ball`);
    named(s.failures, [HEAVY_SPIN_UP.name], `${SLOPE_BY_INERTIA}'s failure`);
    const t = firstCrossing(s.speeds, AT_TAU);
    expect(t !== null && Math.abs(t - TAU) <= 0.02 * TAU, `${SLOPE_BY_INERTIA} first reaches ${AT_TAU}°/s at ${TAU} s within 2%, read ${t === null ? 'never' : fmt(t)}`).toBe(true);
  }, TIMEOUT);
});
