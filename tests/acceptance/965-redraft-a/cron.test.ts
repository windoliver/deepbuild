import { afterEach, expect, it } from 'vitest';
import { AC3, cleanup, CRON_LINE, failureOf, heldOf, J, journeysOn, MINUTE, settle, shownHeld, SOAK } from '../965/helpers.ts';
import { finishOn, greenStop, inALoopWithYourWordsSpent, journeyStartedOrHeld } from './session.ts';

afterEach(cleanup, 60_000);

const cronTurnDueInFifteenMinutes = (plant?: string): Promise<void> => inALoopWithYourWordsSpent([J, SOAK], plant, async (l) => {
  const { hub, clock, s } = l;
  await s.scheduled('check the cart total');
  await s.editCart(1);
  await s.cron(clock.now() + 15 * MINUTE);
  const stop = await greenStop(l, 2, 'The cart total is still right.');
  const started = journeysOn(await journeyStartedOrHeld(hub, stop.snapshot, 'cron'), stop.snapshot);
  expect(started.map((e) => e.data.lane), `${J}: the 300 s journey ends before the cron job is due in 15 minutes, so it starts at this stop`).toEqual(['slow']);
  expect(Number(started[0]?.ts), `${J}: it starts once the stop's fast-lane check has ended`).toBeGreaterThanOrEqual(stop.fastEnded.ts);
  expect(stop.seen.line, `${SOAK}: the stop's line names the cron the 20-minute check waits for`).toContain(CRON_LINE);
  const events = await settle(hub, (e) => finishOn(e, J, stop.snapshot) !== undefined, 60_000);
  expect(journeysOn(events, stop.snapshot, SOAK), `${SOAK}: the 20-minute check would end after the cron job is due, so it stays held even once the journey's slot is free`).toEqual([]);
  expect(heldOf(events, SOAK, stop.snapshot), `${SOAK}: its held place is in the record, unstarted: ${shownHeld(events)}`).toMatchObject({ reason: expect.stringContaining('cron'), started_at: null });
});

it(`${AC3}: with its cron job due in 15 minutes, a green stop starts the 300 s journey and holds the 20-minute check for the cron (redraft a)`, async () => {
  await cronTurnDueInFifteenMinutes();
}, 900_000);

it(`${AC3} (wrong program): a runner that holds every loop check leaves the journey unrun and fails, naming the check (redraft a)`, async () => {
  expect(await failureOf(() => cronTurnDueInFifteenMinutes('holds-every-loop-check'))).toContain(`${J}: the 300 s journey ends before`);
}, 900_000);
