import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { FOUR_LAMPS, wholeBall } from './fixtures.ts';
import { AC, meansApart, readBothFrames, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function lampsOff(planted?: Planted): string[] {
  const out = dir();
  return meansApart(0.06, readBothFrames(gpu(), out, FOUR_LAMPS.map((lamp) => wholeBall(out, 'steel', lamp)), planted));
}

describe(`${AC[1]} a ball of steel of roughness 0.25 under one lamp of 3,000 lm at a time`, () => {
  it(`${AC[1]} under each of the four lamps the real-time frame's mean is within 6% of a final's`, () => {
    none(lampsOff(), 'steel under the four lamps');
  }, TIMEOUT);

  it(`${AC[1]} a planted program that shades from the lamp's one nearest point fails, naming each lamp`, () => {
    const failures = lampsOff('softbox_from_its_nearest_point');
    for (const lamp of FOUR_LAMPS) failsNaming(failures, `steel under ${lamp} reads`, '--planted softbox_from_its_nearest_point');
  }, TIMEOUT);
});
