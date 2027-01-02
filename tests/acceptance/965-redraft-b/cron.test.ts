import { afterEach, expect, it } from 'vitest';
import { allEvents, cleanup, failureOf, heldOf, J, journeysOn, judgedAt, MINUTE, runsOf, settle, shownHeld, SOAK } from '../965/helpers.ts';
import { fastLaneEnded, inLoopSession, RECORDED_MS, STARTS_WITHIN_MS, TEST_MS } from './world.ts';

const AC3 = '#965.3dfb5f43';
const ONE_CHECK_WAITS_FOR_THE_CRON = /(^|\D)1 check waits for the loop · [^·]*\bcron\b/;
const CLEANUP_MS = 60_000;

afterEach(cleanup, CLEANUP_MS);

async function turnWithCronDueInFifteenMinutes(plant?: string): Promise<void> {
  await inLoopSession({ plant, world: { soak: true } }, async ({ hub, clock, session }) => {
    await session.scheduled('/loop 15m keep the cart total right');
    await session.editCart(1);
    await session.cron(clock.now() + 15 * MINUTE);
    const seen = await session.stop('The pass is done.');
    const { stop } = await judgedAt(hub, session, 1, seen);
    const fastEnd = await fastLaneEnded(hub, stop.claim);

    const started = await settle(hub, (all) => journeysOn(all, stop.snapshot).length > 0, STARTS_WITHIN_MS);
    const journeys = journeysOn(started, stop.snapshot);
    expect(journeys.length, `${J}: the 300 s journey ends before the cron job is due in 15 minutes, so the stop starts it; held places: ${shownHeld(started)}`).toBe(1);
    expect(journeys[0]!.ts, `${J}: it starts once the fast-lane checks have ended`).toBeGreaterThanOrEqual(fastEnd.ts);

    await settle(hub, (all) => heldOf(all, SOAK, stop.snapshot) !== undefined, RECORDED_MS);
    const events = await allEvents(hub);
    expect(runsOf(events, SOAK).length, `${SOAK}: the 20-minute check would still run when the cron job is due, so it doesn't start`).toBe(0);
    expect(heldOf(events, SOAK, stop.snapshot), `${SOAK}: it is held for the cron job; held places: ${shownHeld(events)}`).toMatchObject({ reason: expect.stringContaining('cron'), started_at: null, started_by: null, replaced_by: null });
    expect(seen.block, `${SOAK}: the stop's reply ends the turn`).toBeUndefined();
    expect(seen.line, `${SOAK}: the stop's line names the cron the held check waits for`).toMatch(ONE_CHECK_WAITS_FOR_THE_CRON);
  });
}

it(`${AC3}: with a cron job due in 15 minutes, a green stop starts the 300 s journey and holds the 20-minute check for the cron (redraft b)`, async () => {
  await turnWithCronDueInFifteenMinutes();
}, TEST_MS);

it(`${AC3}: a runner that holds every loop check leaves the journey unrun and fails, naming it (redraft b)`, async () => {
  const failure = await failureOf(() => turnWithCronDueInFifteenMinutes('holds-every-loop-check'));
  expect(failure, 'the planted runner must fail at the journey it never started').toContain(`${J}: the 300 s journey ends before the cron job is due in 15 minutes, so the stop starts it`);
}, TEST_MS);
