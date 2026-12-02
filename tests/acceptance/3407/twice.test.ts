import { afterEach, expect, it } from 'vitest';
import {
  AC, addCarol, advanceTo, cardAs, cleanup, created, handedOf, handOn, handOnAccepted, mayaAsksOnHerPath, MINUTE, needsYou, opensInMayasNeedsYou, reaching, record, world,
  type HandOnOffer,
} from './helpers.ts';

afterEach(cleanup, 120_000);

it(`${AC[6]} at half its deadline the second route skips the person who handed the ask on`, async () => {
  const w = await world();
  const { raised } = await mayaAsksOnHerPath(w);
  const handle = raised.handle;
  const ask = await created(w, handle);
  const half = ask.ts + (Number(ask.data.deadline) - ask.ts) / 2;
  await handOnAccepted(w, w.maya, handle, 'bob');
  const handedAt = Math.max(...handedOf(await record(w), handle).map((e) => e.ts));
  await advanceTo(w, half + MINUTE);
  const mayaOpen = await opensInMayasNeedsYou(w, 5_000);
  expect(mayaOpen.includes(handle), `${AC[6]}: ${handle}, which maya handed to bob, is not given back to her by the half-deadline route: her Needs you holds ${JSON.stringify(mayaOpen)}`).toBe(false);
  const bobOpen = await reaching(w, w.bob, handle);
  expect(bobOpen.filter((h) => h === handle), `${AC[6]}: ${handle} is in bob's Needs you once past half its deadline: ${JSON.stringify(bobOpen)}`).toEqual([handle]);
  const routedToMaya = (await record(w)).filter((e) => e.kind === 'ask.routed' && e.subject === handle && e.ts >= handedAt && e.data?.to === 'maya');
  expect(routedToMaya, `${AC[6]}: the record holds no route of ${handle} to maya after she handed it on`).toEqual([]);
});

it(`${AC[6]} an ask handed on twice can't be handed on again, and its card says so`, async () => {
  const w = await world();
  const carol = await addCarol(w);
  const { raised } = await mayaAsksOnHerPath(w);
  const handle = raised.handle;
  await handOnAccepted(w, w.maya, handle, 'bob');
  await reaching(w, w.bob, handle);
  await handOnAccepted(w, w.bob, handle, carol.name, 'Carol runs the order states this quarter');
  const carolOpen = await reaching(w, carol, handle);
  expect(carolOpen.includes(handle), `${AC[6]}: ${handle}, handed on twice, stays with carol: her Needs you holds ${JSON.stringify(carolOpen)}`).toBe(true);
  const offer = (await cardAs(w, carol, handle)).hand_on as HandOnOffer | undefined;
  expect(offer?.to, `${AC[6]}: carol's card of ${handle}, handed on twice, offers nobody: ${JSON.stringify(offer)}`).toEqual([]);
  expect(offer?.refused ?? '', `${AC[6]}: carol's card of ${handle} says it was handed on twice: ${JSON.stringify(offer)}`).toMatch(/twice/i);
  const again = await handOn(w, carol, handle, 'maya');
  expect('error' in again, `${AC[6]}: carol's hand-on of ${handle}, handed on twice, is refused: ${JSON.stringify(again)}`).toBe(true);
  const stillCarol = await needsYou(w, carol);
  expect(stillCarol.includes(handle), `${AC[6]}: ${handle} stays with carol after the refused hand-on: ${JSON.stringify(stillCarol)}`).toBe(true);
});
