import { describe, expect, it } from 'vitest';
import { AC, PRESS_FROM, RISES, RISING_PRESS, TIMEOUT, caughtNaming, fmt, near, prebuild, pressAt, pressFailures, pressesAt } from './helpers.ts';

prebuild();

const ID = AC[1];
const ANGLES = [5, 15, 20];

describe(`${ID} a box on a floor with a wing at its centre of mass in a wind that applies to no body`, () => {
  it(`${ID} the floor presses the box with m g − L, 767.2 N with the chord at 5° to the wind, 339.6 N at 15° and 467.9 N at 20°, past the stall, each within 1%`, () => {
    expect(ANGLES.map((d) => fmt(pressAt(d), 4)), 'the issue\'s numbers').toEqual(['767.2', '339.6', '467.9']);
    expect(pressesAt(ANGLES).flatMap(pressFailures), 'the floor\'s three readings, the wing\'s lift and its alpha').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted curve that keeps rising past the stall (${RISES}) reads 125.8 N at 20° and fails, naming the wing and the angle`, () => {
    expect(fmt(RISING_PRESS, 4), 'the issue\'s number').toBe('125.8');
    const [press] = pressesAt([20], RISES);
    const reads = press!.force[PRESS_FROM]!;
    expect(near(reads, RISING_PRESS, 0.01), `the planted curve presses the floor with ${fmt(reads, 4)} N, the issue's 125.8 N within 1%`).toBe(true);
    caughtNaming(pressFailures(press!), /^lifter, its chord at 20° to the wind: the floor presses crate/, RISES);
  }, TIMEOUT);
});
