import { beforeAll, expect, it } from 'vitest';
import { MISSING_REF } from './fixtures.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneRefused, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

it(`${AC[8]} stool.usdz, whose root layer references ./parts/seat.usda, which the package doesn't hold, is refused naming ./parts/seat.usda, with no output and nothing kept`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const reason = await sceneRefused(world, 'stool.usdz');
  expect(reason.includes(MISSING_REF), `the reason names ${MISSING_REF}: ${reason.slice(0, 900)}`).toBe(true);
}, TIMEOUT);

it(`${AC[8]} planted missing-layer-empty: the importer reading the missing layer as empty admits stool.usdz, and the run fails the output check import.scene naming parts/seat.usda, not the refusal`, async () => {
  const planted = must(await openWorld('missing-layer-empty'), 'a hub planted missing-layer-empty');
  await plantFails(planted, 'stool.usdz', {}, ['parts/seat.usda']);
}, TIMEOUT);
