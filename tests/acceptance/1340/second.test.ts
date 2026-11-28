import { afterEach, expect, it } from 'vitest';
import { AC, advanceTo, choice, cleanup, created, FIRST, needsYou, PersonSession, reaching, record, sleep, SURFACE, world, type Ev } from './helpers.ts';

afterEach(cleanup, 120_000);

const MINUTE = 60_000;
const DRAFT = [{ id: 'keep', label: 'Keep a draft state' }, { id: 'none', label: 'No draft state' }];

async function recordUntil(w: Parameters<typeof record>[0], enough: (events: Ev[]) => boolean, timeoutMs: number): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await record(w);
    if (enough(events) || Date.now() > deadline) return events;
    await sleep(250);
  }
}

it(`${AC[2]} an ask unanswered at half its deadline reaches the second person once, and at its deadline takes its default`, async () => {
  const w = await world();
  const bob = await PersonSession.open(w, w.bob);
  await bob.change(FIRST.maya);
  const { handle } = await bob.raise(choice('Should an order keep a draft state before it is placed?', 'req:orderdraft', DRAFT));
  const ask = await created(w, handle);
  const raisedAt = ask.ts;
  const deadline = Number(ask.data.deadline);
  expect(deadline > raisedAt, `${AC[2]}: ${handle} carries a deadline after it was raised: ${JSON.stringify(ask.data)}`).toBe(true);
  const half = raisedAt + (deadline - raisedAt) / 2;
  const of = `${handle} (raised in bob's session after it changed ${FIRST.maya}; ${SURFACE.owners} maps api/ to maya, then bob; deadline ${new Date(deadline).toISOString()} on the hub's clock)`;

  const first = await reaching(w, w.maya, handle);
  expect(first.includes(handle), `${AC[2]}: ${of} reaches maya first: maya's Needs you holds ${JSON.stringify(first)}`).toBe(true);
  await advanceTo(w, half - MINUTE);
  await sleep(3000);
  const before = await needsYou(w, w.bob);
  expect(before.includes(handle), `${AC[2]}: ${of} must not reach bob a minute before half its deadline: bob's Needs you holds ${JSON.stringify(before)}`).toBe(false);

  await advanceTo(w, half + MINUTE);
  const second = await reaching(w, w.bob, handle);
  expect(second.includes(handle), `${AC[2]}: ${of} unanswered a minute past half its deadline must reach bob too: bob's Needs you holds ${JSON.stringify(second)}`).toBe(true);
  const still = await needsYou(w, w.maya);
  expect(still.includes(handle), `${AC[2]}: ${of} also goes to bob, and stays with maya: maya's Needs you holds ${JSON.stringify(still)}`).toBe(true);

  await advanceTo(w, raisedAt + (deadline - raisedAt) * 0.75);
  await sleep(3000);
  const later = await needsYou(w, w.bob);
  expect(later.filter((h) => h === handle).length, `${AC[2]}: ${of} at three quarters of its deadline is in bob's Needs you once: ${JSON.stringify(later)}`).toBe(1);
  const routes = (await record(w)).filter((e) => e.kind === SURFACE.routed && e.subject === handle && e.data?.to === w.bob.name);
  expect(routes.length, `${AC[2]}: the record holds one ${SURFACE.routed} of ${handle} to bob: ${JSON.stringify(routes)}`).toBe(1);
  expect(routes[0]!.ts >= half, `${AC[2]}: ${handle} went to bob at half its deadline, not before: routed at ${new Date(routes[0]!.ts).toISOString()}, half at ${new Date(half).toISOString()}`).toBe(true);

  await advanceTo(w, deadline + MINUTE);
  const events = await recordUntil(w, (evs) => evs.some((e) => e.subject === handle && ['ask.defaulted', 'ask.answered', 'ask.escalated', 'ask.cancelled'].includes(e.kind)), 20_000);
  const closing = events.filter((e) => e.subject === handle && e.kind.startsWith('ask.') && e.kind !== 'ask.created' && e.kind !== SURFACE.routed).map((e) => e.kind);
  expect(closing.includes('ask.escalated'), `${AC[2]}: reaching bob is a second route, never ask.escalated, which would close ${handle}: ${JSON.stringify(closing)}`).toBe(false);
  expect(closing.includes('ask.defaulted'), `${AC[2]}: ${of} a minute past its deadline takes its default: the events about it are ${JSON.stringify(closing)}`).toBe(true);
  const [mayaAfter, bobAfter] = [await needsYou(w, w.maya), await needsYou(w, w.bob)];
  expect(mayaAfter.includes(handle) || bobAfter.includes(handle), `${AC[2]}: ${handle} took its default and is open in no one's Needs you: maya ${JSON.stringify(mayaAfter)}, bob ${JSON.stringify(bobAfter)}`).toBe(false);
});
