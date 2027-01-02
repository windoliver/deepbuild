import { describe, expect, it } from 'vitest';
import {
  AC1, CORE_LX, FLUX_THROUGH_THE_BALL, SEEDS, TIMEOUT, causticCore, causticFluxLm, cellsUnderTheGlass, mean, meanAcrossSeedVariance, useFinals, type Finals, type Floor,
} from './helpers.ts';

const MOST_FLUX_OFF = 0.05;
const LEAST_VARIANCE_RATIO = 4;
const LEAST_CORE_CELLS = 20;

function referenceThatFocusesLight(finals: Finals): Floor {
  const [reference] = finals.floors('reference');
  const flux = causticFluxLm(reference!);
  expect(flux, `the reference carries light bent by the glass onto the floor under it: ${flux} lm of the ${FLUX_THROUGH_THE_BALL} lm falling on the ball`).toBeGreaterThan(0.4 * FLUX_THROUGH_THE_BALL);
  expect(flux, `the reference brings no more light under the glass than falls on the ball: ${flux} lm of ${FLUX_THROUGH_THE_BALL} lm`).toBeLessThan(FLUX_THROUGH_THE_BALL);
  const core = causticCore(reference!);
  expect(core.length, `the reference focuses light to at least ${CORE_LX} lx in at least ${LEAST_CORE_CELLS} of the ${cellsUnderTheGlass().length} cells under the glass`).toBeGreaterThanOrEqual(LEAST_CORE_CELLS);
  return reference!;
}

describe(AC1, () => {
  const finals = useFinals();

  it(`${AC1} the mean caustic flux under the glass ball over seeds ${SEEDS[0]} to ${SEEDS[SEEDS.length - 1]} at 64 samples with path.caustics is within 5% of the 16,384-sample unbiased reference`, () => {
    const reference = causticFluxLm(referenceThatFocusesLight(finals));
    const fluxes = finals.floors('guided').map(causticFluxLm);
    const off = Math.abs(mean(fluxes) - reference) / reference;
    expect(off, `64 samples with path.caustics bring ${mean(fluxes)} lm on average (${fluxes.join(', ')} lm by seed) under the glass, the reference ${reference} lm: ${(100 * off).toFixed(2)}% off`).toBeLessThanOrEqual(MOST_FLUX_OFF);
  }, TIMEOUT);

  it(`${AC1} inside the caustic core 64 samples with path.caustics vary across seeds ${SEEDS[0]} to ${SEEDS[SEEDS.length - 1]} at most a quarter as much as 64 unbiased samples without it`, () => {
    const reference = referenceThatFocusesLight(finals);
    const core = causticCore(reference);
    const guidedFloors = finals.floors('guided');
    const coreLight = (floor: Floor): number => mean(core.map((c) => floor[c]!));
    const lit = mean(guidedFloors.map(coreLight));
    expect(lit, `64 samples with path.caustics bring the caustic core's light: ${lit} lx on average, the reference ${coreLight(reference)} lx`).toBeGreaterThanOrEqual(0.5 * coreLight(reference));
    const guided = meanAcrossSeedVariance(guidedFloors, core);
    const unguided = meanAcrossSeedVariance(finals.floors('unguided'), core);
    expect(unguided, `64 unbiased samples without path.caustics vary across seeds in the caustic core: ${unguided} lx²`).toBeGreaterThan(0);
    expect(unguided, `over the ${core.length} core cells, 64 unbiased samples vary by ${unguided} lx² and 64 samples with path.caustics by ${guided} lx², a ratio of ${unguided / guided}`).toBeGreaterThanOrEqual(LEAST_VARIANCE_RATIO * guided);
  }, TIMEOUT);
});
