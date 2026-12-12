import { describe, it } from 'vitest';
import { none, packAt } from '../433/helpers.ts';
import { AC, docProblems, packUnderTest } from './helpers.ts';

describe(`${AC[2]} the recipe documentation explains the cutoff`, () => {
  it(`${AC[2]} each recipe's description and AttenuationRadius about explain the cutoff onto our range and its 1000 cm default without promising an identical falloff curve`, () => {
    const next = packUnderTest();
    none([...docProblems(next, 'PointLight'), ...docProblems(next, 'SpotLight')], `the PointLight and SpotLight recipes of ${packAt(next)}`);
  });
});
