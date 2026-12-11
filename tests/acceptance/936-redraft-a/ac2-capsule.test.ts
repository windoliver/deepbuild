import { describe, expect, it } from 'vitest';
import { ARM_BONES, HAND_BONES, HEIGHT, character } from './fixtures.ts';
import { positionsOf } from './gltf.ts';
import {
  AC, TIMEOUT, assetOf, brief, finding, input, meshNodesUnder, namesNear, placedRange, reading, runGame, setOf, show, withWorld, type Recipe, type World,
} from './helpers.ts';

const COURIER: Recipe = { class: 'character', prompt: 'a sturdy courier in work clothes, T-pose', height: HEIGHT, budget: 'character' };
const inputsOf = (w: World, c: ReturnType<typeof character>) => [input(w, 'mesh', c.mesh), input(w, 'rigged', c.rigged!), input(w, 'lod0', c.lod0!)];

describe(`${AC[2]} a 1.80 m character from a fixture rigged mesh stands on y = 0, reads its height, and fits its capsule to the torso and legs; a capsule taken from the T-pose's full bounds fails capsule.fit`, () => {
  it(`${AC[2]} the T-pose character's lowest vertex stands at y = 0 within 1 cm, its height reads 1.80 m within 2%, and its capsule radius is the torso and legs' fit, at or under 0.30 m`, async () => {
    const c = character(HEIGHT / 7.5);
    expect(c.fit, 'the fixture: the torso and legs\' own fit').toBeLessThanOrEqual(0.3);
    await withWorld(async (w) => {
      const r = await runGame(w, COURIER, inputsOf(w, c));
      expect(r.status, brief(r)).toBe('done');
      const rc = r.receipt;
      expect(Math.abs(reading(rc, 'ground_m')), `ground_m: ${show(rc)}`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(reading(rc, 'height_m') - HEIGHT), `height_m: ${show(rc)}`).toBeLessThanOrEqual(0.02 * HEIGHT);
      expect(reading(rc, 'capsule_radius_m'), `capsule_radius_m: ${show(rc)}`).toBeLessThanOrEqual(0.3);
      expect(Math.abs(reading(rc, 'capsule_radius_m') - c.fit), `capsule_radius_m is the torso and legs' fit ${c.fit}: ${show(rc)}`).toBeLessThanOrEqual(0.01);

      const g = assetOf(w, r);
      const positions = meshNodesUnder(g, 0).flatMap((n) => positionsOf(g, g.json.meshes[g.json.nodes[n].mesh].primitives[0].attributes.POSITION));
      const [low, high] = placedRange(g, positions, 1);
      expect(Math.abs(low), 'the delivered bind pose\'s lowest y').toBeLessThanOrEqual(0.01);
      expect(Math.abs(high - low - HEIGHT), 'the delivered bind pose\'s height').toBeLessThanOrEqual(0.02 * HEIGHT);

      const capsule = setOf(w, r).capsule ?? {};
      expect(Math.abs(Number(capsule.radius) - c.fit), `the set's capsule: ${show(capsule)}`).toBeLessThanOrEqual(0.01);
      expect(((capsule.bones ?? []) as string[]).filter((b) => ARM_BONES.includes(b)), `arm bones among the capsule's bones: ${show(capsule)}`).toEqual([]);
    });
  }, TIMEOUT);

  it(`${AC[2]} a tool planted to fit the capsule to every vertex's horizontal extent writes about 0.9 m and fails capsule.fit, naming that radius, the hand bones at it and the torso and legs' fit`, async () => {
    const c = character(HEIGHT / 7.5);
    expect(c.bounds, 'the fixture: the T-pose\'s full horizontal extent').toBeGreaterThan(0.85);
    await withWorld(async (w) => {
      const r = await runGame(w, COURIER, inputsOf(w, c));
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      const f = finding(r.reason, 'capsule.fit');
      expect(f, `the reason has a capsule.fit finding: ${r.reason}`).not.toBe('');
      expect(namesNear(f, c.bounds, 0.01), `it names the written radius ${c.bounds.toFixed(3)} m: ${f}`).toBe(true);
      expect(HAND_BONES.filter((b) => f.includes(b)).length, `it names the hand bones at that radius: ${f}`).toBeGreaterThan(0);
      expect(namesNear(f, c.fit, 0.01), `it names the fit ${c.fit.toFixed(3)} m: ${f}`).toBe(true);
    }, 'game-capsule-from-bounds');
  }, TIMEOUT);
});
