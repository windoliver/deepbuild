import { expect, test } from 'vitest';
import {
  agentOn, blocked, BOUND, boundsIn, claimsOn, letsThisMacServe, MIN, minutes, must, named, namesTheQueue, openWorld, page, passHubClock, placeOf,
  PLANT, readsOfIssue, recordedRow, runApproved, SECOND, startOf, takeEveryCheckSlot, verdictOf, WAITED, waitUntil, type Ev, type World,
} from './helpers.ts';

const QUEUED = 100;
const NEXT = 101;
const SCOPE = 'work through #100 and #101 with Claude Code, two at a time, with claims waiting at most 5 min for checks';

interface Scene { w: World; ask: string; approval: Ev; claim: string; heldAt: number; freeSlots: () => void }

async function claimWaitedSixMinutes(plant?: string): Promise<Scene> {
  const w = await openWorld([{ claims: { file: 'src/i100.txt', line: 'done 100', check: QUEUED } }, { runsOn: 'Spark' }], plant);
  const { ask, approval } = await runApproved(w, SCOPE);
  await agentOn(w, QUEUED);
  const freeSlots = await takeEveryCheckSlot(w);
  w.go(QUEUED);
  const place = await waitUntil(async () => { const e = await w.events(); return placeOf(e, claimsOn(e, QUEUED)); }, 5 * MIN);
  if (!place) blocked(`#${QUEUED}'s claim took no place waiting for a check slot within 5 min; the hub's stderr ends ${w.hub.stderr().slice(-800)}`);
  if (startOf(await w.events(), NEXT)) blocked(`#${NEXT} started before its Runs on: line let this Mac serve it`);
  letsThisMacServe(w, NEXT);
  await passHubClock(w, WAITED);
  return { w, ask, approval, claim: String(place.data.claim), heldAt: Number(place.data.held_at), freeSlots };
}

const startedPastTheBound = (s: Scene, started: Ev): string =>
  `the run started an attempt on #${NEXT} while ${s.claim} had waited ${minutes(started.ts - s.heldAt)} for checks, past its ${minutes(BOUND)} bound`;

async function holdsItsStarts({ w, ...s }: Scene): Promise<void> {
  const settled = async (): Promise<Ev | true | undefined> => { const e = await w.events(); return startOf(e, NEXT) ?? (namesTheQueue(recordedRow(e, NEXT)) || undefined); };
  await waitUntil(settled, 3 * MIN);
  const unstarted = async (): Promise<void> => {
    const started = startOf(await w.events(), NEXT);
    must(!started, started ? startedPastTheBound({ w, ...s }, started) : '');
  };
  await unstarted();
  const row = recordedRow(await w.events(), NEXT);
  must(namesTheQueue(row), `the record's state word for #${NEXT} names the check queue it waits for: ${row?.text}`);
  const before = w.forge.calls.length;
  await passHubClock(w, 40 * SECOND);
  await waitUntil(() => readsOfIssue(w, NEXT, before) >= 2, 2 * MIN);
  await unstarted();
  must(w.on(NEXT).length === 0, `no played agent started on #${NEXT}`);
}

let right: Promise<{ scene: Scene; held: string | null }> | undefined;
const rightRun = (): Promise<{ scene: Scene; held: string | null }> => (right ??= (async () => {
  const scene = await claimWaitedSixMinutes();
  return { scene, held: await holdsItsStarts(scene).then(() => null, (error: Error) => error.message) };
})());

test(named(1), async () => {
  const { scene: s, held } = await rightRun();
  expect(held, 'a pass starts no attempt while the claim has waited 6 min').toBeNull();
  expect(boundsIn(s.approval.data), `the approval holds its bound on the check queue: ${JSON.stringify(s.approval.data)}`).toContain(BOUND);

  const shownPage = await page(s.w, s.ask);
  const row = recordedRow(await s.w.events(), NEXT)!;
  expect(shownPage.row(NEXT)?.word, `deep work show prints the record's state word for #${NEXT}: ${shownPage.text}`).toBe(row.word);
  expect(namesTheQueue(shownPage.row(NEXT)), `deep work show names the check queue #${NEXT} waits for: ${shownPage.text}`).toBe(true);
  expect(shownPage.queue, `the run's reading of the check queue: ${shownPage.text}`).toMatchObject({ claims: 1, claim: s.claim });
  expect(shownPage.queue!.oldest_ms, 'the age of the oldest waiting claim').toBeGreaterThanOrEqual(WAITED);

  s.freeSlots();
  const ended = await waitUntil(async () => verdictOf(await s.w.events(), [s.claim]), 5 * MIN);
  if (!ended) blocked(`${s.claim}'s checks did not end within 5 min of a free check slot`);
  const started = await waitUntil(async () => startOf(await s.w.events(), NEXT), 2 * MIN);
  expect(started, `once ${s.claim}'s checks ended, the next pass starts #${NEXT}: ${recordedRow(await s.w.events(), NEXT)?.text}`).toBeTruthy();
}, 40 * MIN);

test(named(2), async () => {
  const { held } = await rightRun();
  expect(held, 'the right run starts nothing past the bound').toBeNull();

  const planted = await claimWaitedSixMinutes(PLANT);
  const failure = await holdsItsStarts(planted).then(() => null, (error: Error) => error.message);
  expect(failure, `the planted run (${PLANT}) passed the judgement, so it proves nothing`).not.toBeNull();
  const started = startOf(await planted.w.events(), NEXT);
  expect(started, `the planted run starts #${NEXT}: ${failure}`).toBeTruthy();
  expect(started!.ts - planted.heldAt, 'the claim had waited past the bound when the planted run started').toBeGreaterThanOrEqual(WAITED);
  expect(failure, 'the failure names the claim').toContain(planted.claim);
  expect(failure, "the failure names the claim's age").toContain(minutes(started!.ts - planted.heldAt));
}, 60 * MIN);
