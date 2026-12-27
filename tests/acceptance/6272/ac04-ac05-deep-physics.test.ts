import { expect, it } from 'vitest';
import { prebuildWithEnvPlants } from '../927-redraft-5297/env-plants.ts';
import { show } from '../927/helpers.ts';
import { BEFORE, L_BLOCK, fixtureCalls, hashesOf } from './before.ts';
import { AC, TIMEOUT, deepPhysics, hullRefusals } from './helpers.ts';
import { HULL, ROD, decomposed } from './rod.ts';

prebuildWithEnvPlants();

it(`${AC[4]} deep-physics refuses the rod's hull, and a planted decomposer that keeps quiet about it (hull_dropped_quietly) gives no such issue`, () => {
  const [real] = deepPhysics([decomposed(ROD)]);
  expect(hullRefusals(real, HULL), show(real)).not.toEqual([]);
  const [quiet] = deepPhysics([decomposed(ROD)], 'hull_dropped_quietly');
  expect(hullRefusals(quiet, HULL), show(quiet)).toEqual([]);
}, TIMEOUT);

it(`${AC[5]} the slot, the block and both L shapes give the bytes they gave before, from deep-physics at 1 and at 8 threads`, () => {
  expect(hashesOf(deepPhysics(fixtureCalls({ threads: 1 }))), 'at 1 thread').toEqual(BEFORE);
  expect(hashesOf(deepPhysics(fixtureCalls({ threads: 8 }))), 'at 8 threads').toEqual(BEFORE);
}, TIMEOUT);

it(`${AC[5]} a planted decomposer whose hulls follow its threads' finishing order (decompose_thread_order) gives the L-block other bytes at 8 threads`, () => {
  expect(hashesOf(deepPhysics(fixtureCalls({ threads: 8 }), 'decompose_thread_order'))[L_BLOCK]).not.toBe(BEFORE[L_BLOCK]);
}, TIMEOUT);
