import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, ZERO_DRAG, ZERO_DRAG_DOWNWIND, caughtNaming, downwindAt, driftFailures, driftsAt, fmt, near, prebuild } from './helpers.ts';

prebuild();

const ID = AC[2];
const ANGLES = [5, 15];

describe(`${ID} the same box on a floor of friction 0`, () => {
  it(`${ID} its acceleration downwind over its first step reads D ÷ m, 0.1444 m/s² at 5° and 0.5156 m/s² at 15°, within 1%`, () => {
    expect(ANGLES.map((d) => fmt(downwindAt(d), 4)), 'the issue\'s numbers').toEqual(['0.1444', '0.5156']);
    expect(driftsAt(ANGLES).flatMap(driftFailures), 'the two downwind accelerations and the wing\'s drag').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted drag with no part that follows the lift (${ZERO_DRAG}) reads 0.0980 m/s² at 15° and fails, naming the wing`, () => {
    expect(ZERO_DRAG_DOWNWIND.toFixed(4), 'the issue\'s number').toBe('0.0980');
    const [drift] = driftsAt([15], ZERO_DRAG);
    expect(near(drift!.downwind, ZERO_DRAG_DOWNWIND, 0.01), `the planted drag pushes the box at ${fmt(drift!.downwind, 4)} m/s², the issue's 0.0980 m/s² within 1%`).toBe(true);
    caughtNaming(driftFailures(drift!), /^lifter, .*acceleration downwind/, ZERO_DRAG);
  }, TIMEOUT);
});
