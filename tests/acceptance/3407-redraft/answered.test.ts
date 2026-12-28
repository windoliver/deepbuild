import { afterEach, expect, it } from 'vitest';
import {
  AC, answer, cleanup, DRAFT, DRAFT_QUESTION, failureOf, handOnAccepted, mayaAsksOnHerPath, openInNeedsYouThroughout, reaching, record, rowOf, SURFACE, whatTheSessionReceives, world,
  type Delivery, type World,
} from './helpers.ts';

afterEach(cleanup, 120_000);

interface Answered { handle: string; session: string; opened: string[]; deliveries: Delivery[] }

async function bobAnswersAHandedAsk(w: World): Promise<Answered> {
  const raising = await mayaAsksOnHerPath(w);
  const { handle } = raising.raised;
  await handOnAccepted(w, w.maya, handle, 'bob');
  const bobOpen = await reaching(w, w.bob, handle);
  if (!bobOpen.includes(handle)) throw Error(`BLOCKED: ${handle}, handed by maya to bob, never reached bob's Needs you: ${JSON.stringify(bobOpen)}`);
  const watching = openInNeedsYouThroughout(w, w.maya, 10_000);
  const reply = await answer(w, w.bob, handle, DRAFT[0]!.id);
  if ('error' in reply) throw Error(`BLOCKED: bob's answer to ${handle} on his own connection was refused: ${JSON.stringify(reply.error)}`);
  const opened = await watching;
  return { handle, session: raising.session.session.id, opened, deliveries: await whatTheSessionReceives(raising) };
}

const occurrences = (text: string, words: string): number => text.split(words).length - 1;
const timesHandedInOneDelivery = (d: Delivery): number => Math.max(0, ...d.text.map((t) => occurrences(t, DRAFT[0]!.label)));
const holdsTheAnswer = (d: Delivery): boolean => d.text.some((t) => t.includes(DRAFT[0]!.id) || t.includes(DRAFT[0]!.label));

async function judgeAnsweredByBob(w: World, a: Answered): Promise<void> {
  const events = await record(w);
  const answered = events.filter((e) => e.kind === 'ask.answered' && e.subject === a.handle);
  expect(answered.map((e) => e.actor), `${AC[2]}: ${a.handle}'s answer is recorded once, as bob's`).toEqual(['bob']);
  const reached = a.deliveries.filter(holdsTheAnswer).map((d) => d.name);
  expect(reached.length, `${AC[2]}: bob's answer to ${a.handle} reaches maya's session; deliveries read: ${a.deliveries.map((d) => d.name).join('; ')}`).toBeGreaterThan(0);
  const twice = a.deliveries.filter((d) => timesHandedInOneDelivery(d) > 1).map((d) => `${d.name} (${timesHandedInOneDelivery(d)} times)`);
  expect(twice.length, `${AC[2]}: no delivery hands maya's session bob's answer to ${a.handle} as more than one answer, but these do: ${twice.join('; ')}`).toBe(0);
  const asksOfTheSession = events.filter((e) => e.kind === 'ask.created' && (e.session === a.session || e.data?.question === DRAFT_QUESTION)).map((e) => `ask:${e.id}`);
  expect(asksOfTheSession, `${AC[2]}: the record holds one ask for maya's session and its question, ${a.handle}, never a second one for the answer: ${asksOfTheSession.join(', ')}`).toEqual([a.handle]);
  expect(a.opened, `${AC[2]}: maya, who handed ${a.handle} on, is asked nothing while bob answers it: her Needs you held these open: ${a.opened.join(', ')}`).toEqual([]);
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
