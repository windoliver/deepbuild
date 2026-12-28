import { describe, expect, it } from 'vitest';
import { HEIGHT, character } from './fixtures.ts';
import { AC, TIMEOUT, brief, finding, input, namesNear, reading, runGame, show, withWorld, type Recipe, type World } from './helpers.ts';

const HEADS = 6.2;
const recipe = (style: 'realistic' | 'stylized'): Recipe => ({ class: 'character', prompt: 'a short courier in work clothes, T-pose', height: HEIGHT, budget: 'character', style });
const inputsOf = (w: World, c: ReturnType<typeof character>) => [input(w, 'mesh', c.mesh), input(w, 'rigged', c.rigged!), input(w, 'lod0', c.lod0!)];

describe(`${AC[5]} a character 6.2 heads tall fails character.proportion declared realistic, naming the ratio and the band, and passes declared stylized`, () => {
  it(`${AC[5]} declared realistic, the 6.2-head character fails character.proportion naming 6.2 and the realistic band 7.5 to 8.0`, async () => {
    const c = character(HEIGHT / HEADS);
    expect(Math.abs(c.heads - HEADS), 'the fixture\'s heads').toBeLessThan(1e-6);
    await withWorld(async (w) => {
      const r = await runGame(w, recipe('realistic'), inputsOf(w, c));
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      expect(Math.abs(reading(r.receipt, 'heads') - HEADS), `heads: ${show(r.receipt)}`).toBeLessThanOrEqual(0.05);
      const f = finding(r.reason, 'character.proportion');
      expect(f, `the reason has a character.proportion finding: ${r.reason}`).not.toBe('');
      expect(namesNear(f, HEADS, 0.05), `it names the ratio 6.2: ${f}`).toBe(true);
      expect(namesNear(f, 7.5, 0) && namesNear(f, 8, 0), `it names the realistic band [7.5, 8.0]: ${f}`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[5]} declared stylized, the same 6.2-head character passes`, async () => {
    const c = character(HEIGHT / HEADS);
    await withWorld(async (w) => {
      const r = await runGame(w, recipe('stylized'), inputsOf(w, c));
      expect(r.status, brief(r)).toBe('done');
      expect(Math.abs(reading(r.receipt, 'heads') - HEADS), `heads: ${show(r.receipt)}`).toBeLessThanOrEqual(0.05);
    });
  }, TIMEOUT);
});
