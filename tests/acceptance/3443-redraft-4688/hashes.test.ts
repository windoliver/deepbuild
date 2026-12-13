import { afterAll, describe, expect, it } from 'vitest';
import {
  GOLDENS, PILE_GOLDEN, bake, baked, dropScratch, firstDiffering, fixtures, golden, hashesOf, mergeBase, physics, physicsAtBase, physicsHere, pile,
  show, type JsonObject,
} from './helpers.ts';

const ID = '#3443.a01a532a';
const STEPS = 60;
const PILE_STEPS = 240;
const PLANT = 'test-nan-plant';

afterAll(() => dropScratch());

function bakeOnce(bin: string, world: JsonObject, steps: number, what: string): JsonObject {
  return baked(physics(bin, [bake(world, steps)])[0], what);
}

describe(`${ID} two runs of each fixture give the same step hashes, a world in which nothing is disabled writes the merge base's lists, and the cross-machine goldens keep every step hash`, () => {
  it(`${ID} two runs of each planted fixture, 3D and 2D, a body's velocity and a collider's shape made non-finite between steps 10 and 11, give the same step hashes`, () => {
    const plant = physicsHere('debug', [PLANT]);
    expect(plant.error, `the test build deep-physics --features ${PLANT} builds`).toBe('');
    for (const f of fixtures()) {
      const first = hashesOf(bakeOnce(plant.bin, f.world, STEPS, `${f.name}, run 1`), `${f.name}, run 1`);
      const second = hashesOf(bakeOnce(plant.bin, f.world, STEPS, `${f.name}, run 2`), `${f.name}, run 2`);
      expect(first.length, `${f.name}: a bake of ${STEPS} steps gives the built state's hash and one per step`).toBe(STEPS + 1);
      expect(firstDiffering(first, second), `${f.name}: two runs of the test build differ first at step ${firstDiffering(first, second)} (-1: none)`).toBe(-1);
    }
    // deadline: first debug builds of Rapier here and at the merge base on a machine that may be shared
  }, 1_080_000);

  it(`${ID} a world in which nothing is disabled writes the same occurrence lists as on the merge base: the #2012 pile and the four fixtures in the build without the plant`, () => {
    const here = physicsHere('debug');
    expect(here.error, 'deep-physics builds here').toBe('');
    const base = physicsAtBase('debug');
    expect(base.error, `deep-physics builds at the merge base ${mergeBase().slice(0, 12)}`).toBe('');
    const worlds = [{ name: `the pile of ${PILE_GOLDEN}`, world: pile(), steps: PILE_STEPS }, ...fixtures().map((f) => ({ name: f.name, world: f.world, steps: STEPS }))];
    for (const w of worlds) {
      const now = bakeOnce(here.bin, w.world, w.steps, `${w.name}, here`);
      const then = bakeOnce(base.bin, w.world, w.steps, `${w.name}, at the merge base`);
      expect(now['occurrences'], `${w.name}: the occurrence list here and at the merge base ${mergeBase().slice(0, 12)}; here ${show(now['occurrences'])}`).toEqual(then['occurrences']);
      expect(now['occurrences_hash'], `${w.name}: the occurrence list's hash here and at the merge base`).toEqual(then['occurrences_hash']);
    }
    // deadline: first debug builds of Rapier here and at the merge base on a machine that may be shared
  }, 1_080_000);

  it(`${ID} the cross-machine goldens on main keep every step hash: a bake here of each golden's world gives the golden's step hashes`, () => {
    const here = physicsHere('debug');
    expect(here.error, 'deep-physics builds here').toBe('');
    for (const file of GOLDENS) {
      const g = golden(file);
      const now = hashesOf(bakeOnce(here.bin, g.world, g.hashes.length - 1, file), file);
      const at = firstDiffering(now, g.hashes);
      expect(at, `${file}: a bake of its world for ${g.hashes.length - 1} steps here differs from the golden first at step ${at} (-1: none): here ${now[at] ?? 'none'}, golden ${g.hashes[at] ?? 'none'}`).toBe(-1);
    }
    // deadline: first debug builds of Rapier here and at the merge base on a machine that may be shared
  }, 1_080_000);
});
