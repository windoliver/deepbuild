import { describe, expect, it } from 'vitest';
import { TALL, character } from './gltf.ts';
import { AC, CHARACTER_INPUTS, CHARACTER_OVERRIDE, TIMEOUT, brief, fileOf, findingOf, namesNear, passed, proof, reading, runGame, withWorld, type Recipe } from './helpers.ts';

const SHORT = 6.2;
const recipe = (style: string): Recipe => ({ class: 'character', prompt: 'a squat scout', height: TALL, budget: 'character', style, override: CHARACTER_OVERRIDE });

describe(`${AC[5]} a character's proportion is judged against its style's band in heads: 6.2 heads fails realistic and passes stylized`, () => {
  it(`${AC[5]} the 6.2-head character declared realistic fails character.proportion naming the ratio and the band [7.5, 8.0]; the same mesh declared stylized passes`, async () => {
    await withWorld(async (w) => {
      const f = fileOf(w, 'rigged', character({ heads: SHORT }));
      const realistic = await runGame(w, recipe('realistic'), CHARACTER_INPUTS(f));
      const stylized = await runGame(w, recipe('stylized'), CHARACTER_INPUTS(f));
      proof('ac5-proportion.json', { realistic: realistic.value, stylized: stylized.value });
      const finding = findingOf(realistic, 'character.proportion');
      expect(namesNear(finding, SHORT, 0.05), `the finding names the ratio, 6.2: ${finding}`).toBe(true);
      expect(namesNear(finding, 7.5, 0) && namesNear(finding, 8, 0), `the finding names the realistic band [7.5, 8.0]: ${finding}`).toBe(true);
      passed(stylized);
      expect(Math.abs(reading(stylized, 'heads') - SHORT), brief(stylized)).toBeLessThanOrEqual(0.05);
    });
  }, TIMEOUT);
});
