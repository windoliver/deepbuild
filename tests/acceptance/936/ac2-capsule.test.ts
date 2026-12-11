import { describe, expect, it } from 'vitest';
import { TALL, boundsRadiusBones, capsuleFitOf, character } from './gltf.ts';
import { AC, CHARACTER_INPUTS, CHARACTER_OVERRIDE, TIMEOUT, brief, fileOf, findingOf, namesNear, passed, proof, reading, runGame, setOf, withWorld, type Recipe } from './helpers.ts';

const HERO: Recipe = { class: 'character', prompt: 'a scout in a T-pose', height: TALL, budget: 'character', override: CHARACTER_OVERRIDE };

describe(`${AC[2]} a 1.80 m rigged character stands on y = 0 at its height, with a capsule from its torso and legs, and a capsule from the T-pose's full bounds fails capsule.fit`, () => {
  it(`${AC[2]} the character's lowest vertex reads y = 0 within 1 cm, its height 1.80 m within 2%, and its capsule radius the torso and legs' fit, at or under 0.30 m`, async () => {
    await withWorld(async (w) => {
      const body = character();
      const f = fileOf(w, 'rigged', body);
      const g = await runGame(w, HERO, CHARACTER_INPUTS(f));
      proof('ac2-character.json', g.value);
      passed(g);
      const fit = capsuleFitOf(body);
      expect(Math.abs(reading(g, 'ground_m')), 'the bind pose\'s lowest y').toBeLessThanOrEqual(0.01);
      expect(Math.abs(reading(g, 'height_m') - TALL), 'the bind pose\'s height against 1.80 m').toBeLessThanOrEqual(TALL * 0.02);
      const radius = reading(g, 'capsule_radius_m');
      expect(radius).toBeLessThanOrEqual(0.3);
      expect(Math.abs(radius - fit), `the capsule radius ${radius} against the torso and legs' fit ${fit}`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(Number(setOf(w, g).capsule?.radius) - radius), 'the set\'s capsule is the reading\'s').toBeLessThanOrEqual(1e-6);
    });
  }, TIMEOUT);

  it(`${AC[2]} the planted game-capsule-from-bounds capsule, about 0.9 m from the T-pose's full bounds, fails capsule.fit naming the radius, the hand bones that set it and the fit`, async () => {
    await withWorld(async (w) => {
      const body = character();
      const g = await runGame(w, HERO, CHARACTER_INPUTS(fileOf(w, 'rigged', body)));
      proof('ac2-capsule-from-bounds.json', g.value);
      const finding = findingOf(g, 'capsule.fit');
      expect(namesNear(finding, 0.9, 0.03), `the finding names the written radius, about 0.9 m: ${finding} (${brief(g)})`).toBe(true);
      expect(boundsRadiusBones(body).some((b) => finding.includes(b)), `the finding names a bone at that radius, ${boundsRadiusBones(body).join(' or ')}: ${finding}`).toBe(true);
      expect(namesNear(finding, capsuleFitOf(body), 0.01), `the finding names the fit, ${capsuleFitOf(body).toFixed(3)} m: ${finding}`).toBe(true);
    }, 'game-capsule-from-bounds');
  }, TIMEOUT);
});
