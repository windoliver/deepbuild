import { afterEach, expect, it } from 'vitest';
import { AC, advanceTo, cleanup, created, failureOf, handOnAccepted, HOUR, mayaAsksOnHerPath, MINUTE, needsYou, reaching, recordUntil, SURFACE, world, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

interface Raised { handle: string; deadline: number }

async function handedAnHourIn(w: World): Promise<Raised> {
  const { raised } = await mayaAsksOnHerPath(w);
  const ask = await created(w, raised.handle);
  await advanceTo(w, ask.ts + HOUR);
  await handOnAccepted(w, w.maya, raised.handle, 'bob');
  const bobOpen = await reaching(w, w.bob, raised.handle);
  if (!bobOpen.includes(raised.handle)) throw Error(`BLOCKED: ${raised.handle}, handed by maya to bob, never reached bob's Needs you: ${JSON.stringify(bobOpen)}`);
  return { handle: raised.handle, deadline: Number(ask.data.deadline) };
}

async function judgeDefaultAtRaisedDeadline(w: World, r: Raised): Promise<void> {
  const of = `${r.handle} (raised with its deadline at ${new Date(r.deadline).toISOString()} on the hub's clock, handed to bob an hour in)`;
  await advanceTo(w, r.deadline - MINUTE);
  const before = await needsYou(w, w.bob);
  expect(before.includes(r.handle), `${AC[3]}: ${of} is still open in bob's Needs you a minute before that deadline: ${JSON.stringify(before)}`).toBe(true);
  await advanceTo(w, r.deadline + MINUTE);
  const events = await recordUntil(w, (evs) => evs.some((e) => e.subject === r.handle && e.kind === 'ask.defaulted'), 20_000);
  const closing = events.filter((e) => e.subject === r.handle && e.kind.startsWith('ask.') && e.kind !== 'ask.created').map((e) => e.kind);
  expect(closing.includes('ask.defaulted'), `${AC[3]}: ${of} left unanswered takes its default a minute past the deadline it was raised with: the events about it are ${JSON.stringify(closing)}`).toBe(true);
}

it(`${AC[3]} an ask handed on and left unanswered takes its default at the deadline it was raised with`, async () => {
  const w = await world();
  await judgeDefaultAtRaisedDeadline(w, await handedAnHourIn(w));
});

it(`${AC[3]} a planted hub that starts the deadline again at the hand-on (DEEP_HUB_PLANT=${SURFACE.plants.deadlineRestart}) fails, naming the ask`, async () => {
  const w = await world({ plant: SURFACE.plants.deadlineRestart });
  const r = await handedAnHourIn(w);
  const failure = await failureOf(() => judgeDefaultAtRaisedDeadline(w, r));
  expect(failure, `${AC[3]}: the hub that restarts the deadline must fail the same judgment`).not.toBeNull();
  expect(failure!.includes(r.handle), `${AC[3]}: the failure names the ask ${r.handle}: ${failure}`).toBe(true);
});
