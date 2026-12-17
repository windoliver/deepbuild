import { expect, test } from 'vitest';
import {
  agentOn, blocked, claimsOn, letsThisMacServe, MIN, named, openWorld, page, passHubClock, placeOf, recordedRow, runApproved, startOf, takeEveryCheckSlot, verdictOf, WAITED, waitUntil,
} from './helpers.ts';

const RAN = 100;
const CARRIES = 101;
const NEXT = 102;
const SCOPE = 'work through #100, #101 and #102 with Claude Code, three at a time, with claims waiting at most 5 min for checks';
const SAME_CHANGE = { file: 'src/i100.txt', line: 'the same change', check: RAN };

test(named(4), async () => {
  const w = await openWorld([{ claims: SAME_CHANGE }, { claims: SAME_CHANGE }, { runsOn: 'Spark' }]);
  const { ask } = await runApproved(w, SCOPE);
  await agentOn(w, RAN);
  await agentOn(w, CARRIES);
  w.go(RAN);
  const first = await waitUntil(async () => { const e = await w.events(); return verdictOf(e, claimsOn(e, RAN)); }, 5 * MIN);
  if (first?.data.outcome !== 'PASS') blocked(`#${RAN}'s claim must PASS for its check to carry: ${JSON.stringify(first?.data)?.slice(0, 1200)}`);

  const freeSlots = await takeEveryCheckSlot(w);
  w.go(CARRIES);
  const claimed = await waitUntil(async () => {
    const e = await w.events();
    const claims = claimsOn(e, CARRIES);
    return (placeOf(e, claims) ?? verdictOf(e, claims)) && claims;
  }, 5 * MIN);
  if (!claimed) blocked(`#${CARRIES}'s claim was neither queued nor judged within 5 min; the hub's stderr ends ${w.hub.stderr().slice(-800)}`);
  letsThisMacServe(w, NEXT);
  await passHubClock(w, WAITED);
  const started = await waitUntil(async () => startOf(await w.events(), NEXT), 2 * MIN);
  const shownPage = await page(w, ask);
  const row = recordedRow(await w.events(), NEXT)?.text;

  freeSlots();
  const judged = await waitUntil(async () => verdictOf(await w.events(), claimed), 5 * MIN);
  const own = (await w.events()).filter((e) => e.kind === 'run.started' && claimed.includes(String(e.data.claim)));
  if (!judged || own.length) blocked(`#${CARRIES}'s claim must carry its check from #${RAN}'s: ${own.length} runs of its own, verdict ${JSON.stringify(judged?.data)?.slice(0, 800)}`);

  expect(shownPage.queue, `the run's reading counts no claim whose checks all carry: ${shownPage.text}`).toMatchObject({ claims: 0 });
  expect(shownPage.queue!.oldest_ms ?? 0, "a claim whose checks all carry adds nothing to the queue's age").toBe(0);
  expect(started, `the claim whose checks all carry holds no start: #${NEXT} starts 6 min on: ${row}`).toBeTruthy();
}, 45 * MIN);
