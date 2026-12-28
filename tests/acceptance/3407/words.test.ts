import { afterEach, expect, it } from 'vitest';
import { AC, choice, cleanup, DRAFT, failureOf, FIRST, handedOf, needsYou, PersonSession, reaching, record, SURFACE, world, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

const NAMING_BOB = 'Bob should answer this one, hand it to bob: should an order keep a draft state before it is placed?';

async function askNamingBob(w: World): Promise<string> {
  const maya = await PersonSession.open(w, w.maya);
  await maya.change(FIRST.maya);
  return (await maya.raise(choice(NAMING_BOB, 'req:orderdraft', DRAFT))).handle;
}

async function judgeReachesMaya(w: World, handle: string): Promise<void> {
  const of = `${handle}, raised in maya's session after it changed ${FIRST.maya} (mapped to maya first), its question naming bob`;
  const mayaOpen = await reaching(w, w.maya, handle);
  expect(mayaOpen.includes(handle), `${AC[5]}: ${of} reaches maya, whom structure names: her Needs you holds ${JSON.stringify(mayaOpen)}`).toBe(true);
  const bobOpen = await needsYou(w, w.bob);
  expect(bobOpen.includes(handle), `${AC[5]}: ${of} must not reach bob: his Needs you holds ${JSON.stringify(bobOpen)}`).toBe(false);
  expect(handedOf(await record(w), handle).length, `${AC[5]}: ${of} is not handed on by its words`).toBe(0);
}

it(`${AC[5]} a deep_ask whose question says who should answer still reaches the person structure names`, async () => {
  const w = await world();
  await judgeReachesMaya(w, await askNamingBob(w));
});

it(`${AC[5]} a planted hub that routes by the question's words (DEEP_HUB_PLANT=${SURFACE.plants.words}) fails, naming the ask`, async () => {
  const w = await world({ plant: SURFACE.plants.words });
  const handle = await askNamingBob(w);
  const failure = await failureOf(() => judgeReachesMaya(w, handle));
  expect(failure, `${AC[5]}: the hub that routes by the question's words must fail the same judgment`).not.toBeNull();
  expect(failure!.includes(handle), `${AC[5]}: the failure names the ask ${handle}: ${failure}`).toBe(true);
});
