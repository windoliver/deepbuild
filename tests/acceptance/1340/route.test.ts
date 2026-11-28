import { afterEach, expect, it } from 'vitest';
import { AC, choice, cleanup, failureOf, FIRST, needsYou, PersonSession, reaching, SURFACE, world, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

const TAX = [{ id: 'incl', label: 'With tax' }, { id: 'excl', label: 'Without tax' }];
const DRAFT = [{ id: 'keep', label: 'Keep a draft state' }, { id: 'none', label: 'No draft state' }];

interface Routed { toBob: string; toMaya: string }

async function raiseOnMappedPaths(w: World): Promise<Routed> {
  const maya = await PersonSession.open(w, w.maya);
  const bob = await PersonSession.open(w, w.bob);
  await maya.change(FIRST.bob);
  await bob.change(FIRST.maya);
  const toBob = await maya.raise(choice('maya, should the cart show prices with tax included?', 'req:carttax', TAX));
  const toMaya = await bob.raise(choice('bob, should an order keep a draft state before it is placed?', 'req:orderdraft', DRAFT));
  return { toBob: toBob.handle, toMaya: toMaya.handle };
}

async function judgeReached(w: World, asks: Routed): Promise<void> {
  const bobOpen = await reaching(w, w.bob, asks.toBob);
  const mayaOpen = await reaching(w, w.maya, asks.toMaya);
  expect(bobOpen.includes(asks.toBob), `${AC[1]}: ${asks.toBob}, raised in maya's session after it changed ${FIRST.bob} (${SURFACE.owners} maps web/ to bob first), must reach bob: bob's Needs you holds ${JSON.stringify(bobOpen)}`).toBe(true);
  expect(mayaOpen.includes(asks.toMaya), `${AC[1]}: ${asks.toMaya}, raised in bob's session after it changed ${FIRST.maya} (${SURFACE.owners} maps api/ to maya first), must reach maya: maya's Needs you holds ${JSON.stringify(mayaOpen)}`).toBe(true);
  const mayaNow = await needsYou(w, w.maya);
  const bobNow = await needsYou(w, w.bob);
  expect(mayaNow.includes(asks.toBob), `${AC[1]}: ${asks.toBob} is mapped to bob and must not reach maya, though its question names her and her session raised it: maya's Needs you holds ${JSON.stringify(mayaNow)}`).toBe(false);
  expect(bobNow.includes(asks.toMaya), `${AC[1]}: ${asks.toMaya} is mapped to maya and must not reach bob, though its question names him and his session raised it: bob's Needs you holds ${JSON.stringify(bobNow)}`).toBe(false);
}

it(`${AC[1]} an ask on a path mapped to one person reaches that person and not the other`, async () => {
  const w = await world();
  await judgeReached(w, await raiseOnMappedPaths(w));
});

it(`${AC[1]} a planted router that reads the question's words (DEEP_HUB_PLANT=${SURFACE.plants.words}) fails, naming the ask`, async () => {
  const w = await world({ plant: SURFACE.plants.words });
  const asks = await raiseOnMappedPaths(w);
  const failure = await failureOf(() => judgeReached(w, asks));
  expect(failure, `${AC[1]}: the router that reads the question's words must fail the same judgment`).not.toBeNull();
  expect([asks.toBob, asks.toMaya].some((h) => failure!.includes(h)), `${AC[1]}: the planted router's failure names the ask: ${failure}`).toBe(true);
});
