import { afterEach, expect, it } from 'vitest';
import {
  AC, answer, cleanup, DRAFT, failureOf, handOnAccepted, mayaAsksOnHerPath, opensInMayasNeedsYou, reaching, record, rowOf, SURFACE, whatTheSessionReceives, world,
  type Delivery, type World,
} from './helpers.ts';

afterEach(cleanup, 120_000);

interface Answered { handle: string; opened: string[]; deliveries: Delivery[] }

async function bobAnswersAHandedAsk(w: World): Promise<Answered> {
  const raising = await mayaAsksOnHerPath(w);
  const { handle } = raising.raised;
  await handOnAccepted(w, w.maya, handle, 'bob');
  const bobOpen = await reaching(w, w.bob, handle);
  if (!bobOpen.includes(handle)) throw Error(`BLOCKED: ${handle}, handed by maya to bob, never reached bob's Needs you: ${JSON.stringify(bobOpen)}`);
  const watching = opensInMayasNeedsYou(w, 10_000);
  const reply = await answer(w, w.bob, handle, DRAFT[0]!.id);
  if ('error' in reply) throw Error(`BLOCKED: bob's answer to ${handle} on his own connection was refused: ${JSON.stringify(reply.error)}`);
  const opened = await watching;
  return { handle, opened, deliveries: await whatTheSessionReceives(raising) };
}

async function judgeAnsweredByBob(w: World, a: Answered): Promise<void> {
  const answered = (await record(w)).filter((e) => e.kind === 'ask.answered' && e.subject === a.handle);
  expect(answered.map((e) => e.actor), `${AC[2]}: ${a.handle}'s answer is recorded once, as bob's`).toEqual(['bob']);
  const reached = a.deliveries.filter((d) => d.text.some((t) => t.includes(DRAFT[0]!.id) || t.includes(DRAFT[0]!.label)));
  expect(reached.map((d) => d.name), `${AC[2]}: bob's answer to ${a.handle} reaches maya's session once`).toHaveLength(1);
  expect(a.opened, `${AC[2]}: maya, who handed ${a.handle} on, is asked nothing while bob answers it: her Needs you held these open`).toEqual([]);
  const row = await rowOf(w, w.maya, a.handle);
  expect(row?.answered_by, `${AC[2]}: maya's Needs you tells her ${a.handle} was answered, by bob, as news: ${JSON.stringify(row)}`).toBe('bob');
  expect(row?.closed_at ?? null, `${AC[2]}: the news of ${a.handle} on maya's Needs you is closed, never a demand: ${JSON.stringify(row)}`).not.toBeNull();
}

it(`${AC[2]} the second person's answer is recorded as theirs, reaches the session once, and the first person is told and asked nothing`, async () => {
  const w = await world();
  await judgeAnsweredByBob(w, await bobAnswersAHandedAsk(w));
});

it(`${AC[2]} a planted hub that notifies the first person as an ask (DEEP_HUB_PLANT=${SURFACE.plants.notifyFirst}) fails`, async () => {
  const w = await world({ plant: SURFACE.plants.notifyFirst });
  const a = await bobAnswersAHandedAsk(w);
  const failure = await failureOf(() => judgeAnsweredByBob(w, a));
  expect(failure, `${AC[2]}: the hub that puts the answered ask to maya as an ask must fail the same judgment`).not.toBeNull();
});
