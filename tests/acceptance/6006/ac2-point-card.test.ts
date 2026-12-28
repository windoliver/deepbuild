import { describe, expect, it } from 'vitest';
import {
  AC, DOC, TIMEOUT, answersAt, binOf, failsNaming, footprint, handle, none, probeHandles, played, rectangleFailures, sceneDoc, shadeParams, useBuilds, useTemp,
  type JsonObject, type ShowPlanted,
} from './helpers.ts';
import { CARD_EXTRA, cardItems } from './fixtures.ts';
import { ASKER_WRITES, asker } from './programs.ts';

const ID = AC[2];
useBuilds(['show']);
const temp = useTemp();

function cardDoc(evidence: string, program: { bytes: Buffer }): JsonObject {
  return sceneDoc(evidence, { title: 'Card under a lamp', span: '1s', items: cardItems(), extra: CARD_EXTRA, logic: { asker: { program, params: shadeParams(1, ASKER_WRITES) } } });
}
function cardFootprint(planted?: ShowPlanted): string[] {
  const bin = binOf('show');
  const evidence = temp();
  const h = probeHandles(bin, evidence, cardDoc(evidence, asker('card_probe', [], 1)), 'the card');
  const program = asker('card_footprint', [[footprint(handle(h, 'lamp', 'the card'), handle(h, 'card', 'the card'))]], 1);
  const run = played(bin, evidence, DOC(2), cardDoc(evidence, program), 2, 'the card under the lamp', { regions: true, ...(planted ? { planted } : {}) });
  const answers = answersAt(run.steps, 1, 'asker', 1, 'the card under the lamp');
  expect(answers.length, 'step 1 reads the answer to step 0\'s footprint').toBe(1);
  return rectangleFailures(answers[0]!, { x0: -1, x1: 1, z0: -1, z1: 1, area: 4 }, 1e-9, 'light lamp: the footprint of card on the floor y = 0');
}

describe(`${ID} a point light's shadow spreads from its position`, () => {
  it(`${ID} a 1 m card at height 2 m under a point light at (0, 4, 0) casts a 2 × 2 m square, area 4.000 m², on the floor`, () => {
    none(cardFootprint(), 'the real service\'s footprint of the card');
  }, TIMEOUT);

  it(`${ID} a planted service that treats the point light as a sun answers 1.000 m² and fails, naming the light`, () => {
    failsNaming(cardFootprint('shade_point_as_sun'), [/light lamp/, /area 1\.0+ m²/], 'shade_point_as_sun');
  }, TIMEOUT);
});
