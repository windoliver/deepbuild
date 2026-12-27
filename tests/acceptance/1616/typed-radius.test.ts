import { expect, it } from 'vitest';
import { FIRST_WHEEL, RADIUS } from './car.ts';
import { AC, TIMEOUT, TYPED_RADIUS_PLANT, findingOf, names, useRuns } from './job.ts';

const TYPED_RADIUS = 0.25;
const runs = useRuns({ typedRadius: {} }, TYPED_RADIUS_PLANT);

it(`${AC[3]} the clean car with its first wheel's physics radius typed as 0.25 m fails wheel.physics, naming that wheel, the typed radius and the drawn one`, () => {
  const finding = findingOf(runs('typedRadius'), 'wheel.physics');
  expect(finding).toContain(FIRST_WHEEL);
  expect({ typed: names(finding, TYPED_RADIUS, 0.001), drawn: names(finding, RADIUS, 0.005) }, finding).toEqual({ typed: true, drawn: true });
}, TIMEOUT);
