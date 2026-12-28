import { afterEach, expect, test } from 'vitest';
import { allEvents, answer, claimsOf, cleanup, decision, lastPos, lockedFor, settle, shown, type Ev } from '../322/helpers.ts';
import { AUTH, BOUND, R1, SETTLE_MS, TEST_MS, UNIT, begin, draftOf, failureOf, heldReply, judgedOf, judgedOnce, lockOf, openShop, openedTask, stopNow, unsettled } from './world.ts';

afterEach(cleanup);

async function earlyClaim(plant?: string): Promise<void> {
  const shop = await openShop({ drafts: [draftOf([Object.assign(R1(), { surface: { kind: 'hologram' } })])], plant });
  const { w, hub } = shop;
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  const question = (events: Ev[]) => events.find((e) => e.kind === 'ask.created' && e.data.kind === 'definition' && e.session === s.id);
  const ask = question(await settle(hub, (events) => question(events) !== undefined, SETTLE_MS));
  if (!ask) throw unsettled(`the early question must hold the definition of ${task} open; hub ${hub.stderr().slice(-600)}`);

  await s.edit(AUTH, BOUND(0), BOUND(1));
  const unanswered = await stopNow(shop, s, task);
  const spec = await judgedOnce(shop, unanswered.claim, (j) => j.runs[UNIT] === 'passed');
  if (spec.runs[UNIT] !== 'passed') throw unsettled(`the repo's spec must pass on the early claim: ${spec.text}`);
  const early = await allEvents(hub);
  expect(lockedFor(early, task), 'the definition must still be open').toEqual([]);
  const { outcome, text } = judgedOf(early, w, unanswered.claim);
  expect(outcome ?? 'pending', `a claim whose definition hasn't locked must stay pending once its hold ends, never PASS on the repo spec alone: ${text}`).toBe('pending');
  expect(decision(unanswered.reply), `a pending claim's stop is let through: ${heldReply(unanswered.reply)}`).toBe('allow');

  await s.edit(AUTH, BOUND(1), BOUND(2));
  const since = await lastPos(hub);
  const held = s.stop('Done.');
  const specPassed = (events: Ev[]): boolean => { const [claim] = claimsOf(events, task, since); return claim !== undefined && judgedOf(events, w, claim).runs[UNIT] === 'passed'; };
  const [claim] = claimsOf(await settle(hub, specPassed, SETTLE_MS), task, since);
  if (!claim) throw unsettled(`the second stop must be claimed for ${task}`);
  const answered = await answer(w, ask, 'keep');
  if (answered.code !== 0) throw Error(`BLOCKED: the early question must take its answer: ${shown(answered)}`);
  const lock = await lockOf(shop, task);
  const reply = await held;
  expect(reply.ended, `the claim's stop must be held until the definition locks, within the hold: ${shown(reply)}`).toBeGreaterThanOrEqual(lock.ts);
  const judged = await judgedOnce(shop, claim, (j) => j.requirements.R1 === 'FAIL');
  expect({ outcome: judged.outcome, requirements: judged.requirements }, `the claim that waited must be judged against the locked definition: ${judged.text}`).toEqual({ outcome: 'FAIL', requirements: { R1: 'FAIL' } });
}

test('#322.4f122abc a claim made before its definition locks waits for the lock within the hold, and stays pending when the hold ends first', () => earlyClaim(), TEST_MS);

test('#322.4f122abc a gate that judges the early claim on the repo spec alone gives PASS and fails', async () => {
  expect(await failureOf(() => earlyClaim('spec-only-judges-early-claim'))).toMatch(/never PASS on the repo spec alone.*expected 'PASS' to be 'pending'/s);
}, TEST_MS);
