import { describe, it } from 'vitest';
import { AC, BACK_LOAD, LOAD, TIMEOUT, none, prebuild, settledFailures, spinUpFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const RATES = [60, 240, 480];

describe(`${ID} the spin-up, loaded and back-driven readings hold at 60, 240 and 480 Hz`, () => {
  it(`${ID} at 60, 240 and 480 Hz the flywheel reads 12.642 and 17.293 rad/s at 5 and 10 s, 10.190 rad/s under 0.981 N·m and −5.000 rad/s under 2.5 N·m, each within 1%`, () => {
    const failures = RATES.flatMap((rate) => [
      ...spinUpFailures(rate),
      ...settledFailures(LOAD, 20 * (1 - LOAD / 2), rate),
      ...settledFailures(BACK_LOAD, 20 * (1 - BACK_LOAD / 2), rate),
    ]);
    none(failures, 'every reading at every rate');
  }, TIMEOUT);
});
