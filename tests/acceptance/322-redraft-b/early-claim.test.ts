import { afterEach, expect, it } from 'vitest';
import { answer, asksRaised, claimsOf, cleanup, keeping, lockedFor, settle, shown, type Ev } from '../322/helpers.ts';
import { ASKS_FIRST, FIX, R1_CHECK, change, claimOnce, ended, inShop, inconclusive, messageOf, requirement, startWork, stop, unsettled, type Shop, type Work } from './world.ts';

afterEach(cleanup, 60_000);

const ASK_MS = 180_000;
async function waitingForTheLock(shop: Shop): Promise<Work & { ask: Ev }> {
  const work = await startWork(shop);
  const asked = (all: readonly Ev[]): Ev | undefined => asksRaised(all, 0).find((e) => e.session === work.s.id && e.data.kind === 'definition');
  const events = await settle(shop.hub, (all) => asked(all) !== undefined, ASK_MS);
  const ask = asked(events);
  if (!ask || lockedFor(events, work.task).length) throw unsettled(`${work.task}'s definition must wait for your answer to the early question: the asks are ${JSON.stringify(asksRaised(events, 0).map((e) => e.data)).slice(0, 800)}`);
  await change(shop, work.s, FIX);
  return { ...work, ask };
}

const staysPending = (plant?: string): Promise<void> => inShop({ drafts: [ASKS_FIRST], ...(plant ? { plant } : {}) }, async (shop) => {
  const { s, task } = await waitingForTheLock(shop);
  const { ran, said, since } = await stop(shop, s);
  const claim = await claimOnce(shop, task, since, (c) => ended(c, 'unit'));
  const unit = claim.runs.find((r) => r.check === 'unit');
  if (unit?.outcome !== 'passed') throw unsettled(`the repo spec's unit check must pass on the claim: ${claim.text}; ${shown(ran)}`);
  if (unit.ended! > ran.ended) throw inconclusive(`the unit check ended after the hold, so the reply can't show what the spec alone gives: ${claim.text}`);
  expect(said, `the definition never locked within the hold, so the claim isn't judged on the repo spec alone: ${shown(ran)}`).not.toMatch(/\bPASS\b/);
  expect(claim.verdicts.map((v) => v.data.outcome), `the definition never locked, so the claim stays pending with no verdict on the repo spec alone: ${claim.text}`).toEqual([]);
});

const waitsWithinTheHold = (): Promise<void> => inShop({ drafts: [ASKS_FIRST] }, async (shop) => {
  const { s, task, ask } = await waitingForTheLock(shop);
  const before = (await settle(shop.hub, () => true)).at(-1)!.log_pos;
  const stopping = stop(shop, s);
  const claimed = await settle(shop.hub, (all) => claimsOf(all, task, before).length > 0, ASK_MS);
  if (!claimsOf(claimed, task, before).length) throw unsettled(`the stop must make a claim for ${task}: ${shown((await stopping).ran)}`);
  const answered = await answer(shop.w, ask, keeping(ask)!);
  const { ran, said, since } = await stopping;
  const lock = lockedFor(await settle(shop.hub, (all) => lockedFor(all, task).length > 0, ASK_MS), task)[0];
  if (answered.code !== 0 || !lock) throw unsettled(`your answer must lock the definition: ${shown(answered)}`);
  if (ran.ms >= 55_000 && lock.ts > ran.ended) throw inconclusive(`the definition locked after the hold had ended: ${shown(ran)}`);
  expect(ran.ended, `the stop waits for the lock, which landed within its hold: ${shown(ran)}`).toBeGreaterThanOrEqual(lock.ts);
  expect(said, `the definition's check fails on this work, so no reply says PASS: ${shown(ran)}`).not.toMatch(/\bPASS\b/);
  const claim = await claimOnce(shop, task, since, (c) => requirement(c, 'R1')?.outcome === 'FAIL');
  expect(claim.claims.length, `the claim made before the lock is the one judged: ${claim.text}`).toBe(1);
  expect(claim.verdicts.filter((v) => v.data.outcome === 'PASS'), `the claim is never PASS on the repo spec alone: ${claim.text}`).toEqual([]);
  expect(requirement(claim, 'R1'), `the claim is judged against the definition once it locks: ${claim.text}`).toMatchObject({ outcome: 'FAIL', check: R1_CHECK });
});

it('#322.4f122abc a claim made before its definition locks waits for the lock within the hold and is judged against it, and stays pending when the hold ends first', async () => {
  await waitsWithinTheHold();
  await staysPending();
});

it('#322.4f122abc a gate that judges the early claim on the repo spec alone gives PASS and fails', async () => {
  expect(await messageOf(() => staysPending('spec-only-judges-early-claim'))).toMatch(/^the definition never locked.*on the repo spec alone[\s\S]*PASS/);
});
