import { test } from 'vitest';
import { agentOn, claimsOn, letsThisMacServe, namesTheQueue, openWorld, placeOf, recordedRow, runApproved, takeEveryCheckSlot, WAITED } from '../5168/helpers.ts';
import {
  approved, askText, asksOf, blocked, counted, CRITERION, HOUR, hubNow, MIN, must, names, openStepped, passFor, rowWaitingOn, signsIntoTheAccount,
  stepClock, waitUntil, windowReads, type World,
} from './helpers.ts';

const EIGHT_HOURS = 8 * HOUR;

async function raisesNothing(w: World, approval: string, issues: number[], waits: string, between?: (at: number) => Promise<void>): Promise<void> {
  await passFor(w, EIGHT_HOURS, 15 * MIN, between);
  const asks = (await asksOf(w, approval)).filter((e) => askText(e).includes(approval) || issues.some((n) => names(askText(e), n)));
  must(asks.length === 0, counted(asks, `in 8 hours of a run that waits only for ${waits}`));
}

async function planWindow(): Promise<void> {
  const w = await openStepped({ issues: [{}, {}], plan: { 100: { launches: ['hang', 'gated'] }, 101: { launches: ['gated'] } } });
  signsIntoTheAccount(w);
  let resets = (await hubNow(w)) + 3 * HOUR;
  await windowReads(w, 5, resets);
  const approval = await approved(w, 'work through #100 and #101 with Claude Code, one at a time, up to 50% of each plan window');
  const hanging = await waitUntil(() => w.on(100).find((l) => l.hanging !== undefined), 10 * MIN) ?? blocked("#100's first attempt never got to the middle of its turn");
  await windowReads(w, 60, resets);
  w.kill(hanging);
  await rowWaitingOn(w, approval, 101, /plan window/);
  await raisesNothing(w, approval, [100, 101], 'its plan window', async (at) => {
    if (at < resets - 30 * MIN) return;
    resets = at + 5 * HOUR;
    await windowReads(w, 60, resets);
  });
}

async function blocker(): Promise<void> {
  const w = await openStepped({ issues: [{}, { blockedBy: [100] }], plan: { 100: { launches: ['gated'] }, 101: { launches: ['gated'] } } });
  const approval = await approved(w, 'work through #101 with Claude Code, one at a time');
  await rowWaitingOn(w, approval, 101, /#100(?!\d)/);
  await raisesNothing(w, approval, [101], 'a blocker, #100');
}

async function checkQueue(): Promise<void> {
  const w = await openWorld([{ claims: { file: 'src/i100.txt', line: 'done 100', check: 100 } }, { runsOn: 'Spark' }]);
  const { ask: approval } = await runApproved(w, 'work through #100 and #101 with Claude Code, two at a time, with claims waiting at most 5 min for checks');
  await agentOn(w, 100);
  await takeEveryCheckSlot(w);
  w.go(100);
  const place = await waitUntil(async () => { const e = await w.events(); return placeOf(e, claimsOn(e, 100)); }, 5 * MIN);
  if (!place) blocked(`#100's claim took no place waiting for a check slot within 5 min: ${w.hub.stderr().slice(-600)}`);
  letsThisMacServe(w, 101);
  await stepClock(w, WAITED);
  const queued = await waitUntil(async () => namesTheQueue(recordedRow(await w.events(), 101)) || undefined, 3 * MIN);
  if (!queued) blocked(`#101's row never named the check queue: ${JSON.stringify(recordedRow(await w.events(), 101))}`);
  await raisesNothing(w, approval, [100, 101], 'the check queue');
}

test(CRITERION[6], async () => {
  await planWindow();
  await blocker();
  await checkQueue();
}, 360 * MIN);
