import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { wholeBall, type Part } from './fixtures.ts';
import { AC, channelsApart, readBothFrames, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const FILM_AND_SHEEN: Part[] = ['steel with a thin film', 'dark cloth with sheen'];

function partsOff(planted?: Planted): string[] {
  const out = dir();
  return channelsApart(0.05, readBothFrames(gpu(), out, FILM_AND_SHEEN.map((part) => wholeBall(out, part, 'the 1 × 1 m lamp')), planted));
}

describe(`${AC[3]} balls of steel with a thin film and of dark cloth with sheen, lit by the 1 × 1 m lamp`, () => {
  it(`${AC[3]} each channel's mean in the real-time frame is within 5% of a final's`, () => {
    none(partsOff(), 'the thin film and the sheen');
  }, TIMEOUT);

  it(`${AC[3]} a planted program that leaves the film and the sheen out under a lamp fails, naming each part`, () => {
    const failures = partsOff('softbox_lights_the_base_alone');
    for (const part of FILM_AND_SHEEN) failsNaming(failures, `${part} under the 1 × 1 m lamp`, '--planted softbox_lights_the_base_alone');
  }, TIMEOUT);
});
