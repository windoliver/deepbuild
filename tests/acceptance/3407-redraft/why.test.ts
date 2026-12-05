import { afterEach, expect, it } from 'vitest';
import {
  AC, answer, cardAs, carryingTheWhy, cleanup, DRAFT, failureOf, handedOf, handOnAccepted, mayaAsksOnHerPath, reaching, record, SURFACE, whatTheSessionReceives, WHY, world,
  type Delivery, type Handed, type World,
} from './helpers.ts';

afterEach(cleanup, 120_000);

interface Seen { handle: string; card: Handed[]; deliveries: Delivery[] }

async function handedWithWhyAndAnswered(w: World): Promise<Seen> {
  const raising = await mayaAsksOnHerPath(w);
  const { handle } = raising.raised;
  await handOnAccepted(w, w.maya, handle, 'bob');
  await reaching(w, w.bob, handle);
  const card = ((await cardAs(w, w.bob, handle)).handed ?? []) as Handed[];
  const reply = await answer(w, w.bob, handle, DRAFT[0]!.id);
  if ('error' in reply) throw Error(`BLOCKED: bob's answer to ${handle} was refused: ${JSON.stringify(reply.error)}`);
  return { handle, card, deliveries: await whatTheSessionReceives(raising) };
}

function judgeWhyNeverDelivered(s: Seen): void {
  const names = carryingTheWhy(s.deliveries).map((d) => d.name);
  expect(names.length, `${AC[7]}: the line of why of ${s.handle} is in no text maya's session receives, but it is in: ${names.join('; ')}`).toBe(0);
}

it(`${AC[7]} the line of why is on the second person's card and in the record, and in no text the session receives`, async () => {
  const w = await world();
  const s = await handedWithWhyAndAnswered(w);
  expect(s.card.map((h) => h.why), `${AC[7]}: bob's card of ${s.handle} carries the line of why`).toContain(WHY);
  expect(handedOf(await record(w), s.handle).map((e) => e.data?.why), `${AC[7]}: the record's ${SURFACE.handed} of ${s.handle} carries the line of why`).toEqual([WHY]);
  judgeWhyNeverDelivered(s);
});

it(`${AC[7]} a planted hub that delivers the line of why to the agent (DEEP_HUB_PLANT=${SURFACE.plants.whyToAgent}) fails, naming the delivery`, async () => {
  const w = await world({ plant: SURFACE.plants.whyToAgent });
  const s = await handedWithWhyAndAnswered(w);
  const failure = await failureOf(async () => judgeWhyNeverDelivered(s));
  expect(failure, `${AC[7]}: the hub that delivers the line of why must fail the same judgment`).not.toBeNull();
  const carrying = carryingTheWhy(s.deliveries).map((d) => d.name);
  expect(carrying.filter((name) => !failure!.includes(name)), `${AC[7]}: the failure names every delivery that carried the line of why (${carrying.join('; ')}): ${failure}`).toEqual([]);
});
