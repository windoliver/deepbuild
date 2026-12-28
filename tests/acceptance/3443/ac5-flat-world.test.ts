import { describe, expect, it } from 'vitest';
import { CRITERIA, PLANTED_AT, SHAPE_BODY, SHAPE_USE, STEPS, TIMEOUT, VELOCITY_BODY, bake, nanRows, plant, said, withPlant, worldOf, type FixtureName } from './helpers.ts';

withPlant();
const ID = CRITERIA.flat;
const PLANTS: { plant: string; flat: FixtureName; solid: FixtureName; want: { step: number; a: string; a_use?: number } }[] = [
  { plant: 'a velocity made non-finite', flat: 'velocity-2d', solid: 'velocity-3d', want: { step: PLANTED_AT, a: VELOCITY_BODY } },
  { plant: 'a collider\'s shape made non-finite', flat: 'shape-2d', solid: 'shape-3d', want: { step: PLANTED_AT, a: SHAPE_BODY, a_use: SHAPE_USE } },
];

describe(`${ID} a 2D world (dimensions: 2) under the same plant`, () => {
  it(`${ID} each 2D world writes the fault {kind: nan} rows its 3D world writes: one at step ${PLANTED_AT} naming the body, and for a collider its shape use`, () => {
    const got = plant(PLANTS.flatMap((p) => [bake(worldOf(p.flat), STEPS), bake(worldOf(p.solid), STEPS)]));
    PLANTS.forEach((p, i) => {
      const flat = nanRows(got[2 * i], `worlds/${p.flat}.json`);
      const solid = nanRows(got[2 * i + 1], `worlds/${p.solid}.json`);
      expect(flat, `${p.plant}: worlds/${p.flat}.json writes ${said(flat)}, not one fault {kind: nan} at step ${PLANTED_AT} naming ${p.want.a}${p.want.a_use === undefined ? '' : ` and shape use ${p.want.a_use}`}`).toMatchObject([p.want]);
      expect(flat, `${p.plant}: worlds/${p.flat}.json writes ${said(flat)} and worlds/${p.solid}.json ${said(solid)}`).toEqual(solid);
    });
  },
  // deadline: the test build's first run after its build
  TIMEOUT);
});
