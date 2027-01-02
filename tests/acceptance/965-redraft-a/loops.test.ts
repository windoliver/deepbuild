import { afterEach, expect, it } from 'vitest';
import { AC1, cleanup, failureOf, heldOf, J, journeysOn, MINUTE, SECOND, shownHeld, WAKE_LINE } from '../965/helpers.ts';
import { greenStop, inALoopWithYourWordsSpent, journeyStartedOrHeld, LOOP_PROMPT } from './session.ts';

afterEach(cleanup, 60_000);

const threeScheduledTurns = (plant?: string): Promise<void> => inALoopWithYourWordsSpent([J], plant, async (l) => {
  const { hub, clock, s } = l;
  const snapshots: string[] = [];
  for (const k of [1, 2]) {
    await s.scheduled(LOOP_PROMPT);
    await s.editCart(k);
    const due = clock.now() + MINUTE;
    await s.wakeup(60);
    const stop = await greenStop(l, k + 1, `Pass ${k}: the cart rounds each line.`);
    snapshots.push(stop.snapshot);
    const events = await journeyStartedOrHeld(hub, stop.snapshot, 'wake-up');
    expect(journeysOn(events, stop.snapshot).map((e) => e.data.lane), `stop ${k}: no journey starts on its snapshot, since the next wake-up comes in 60 s`).toEqual([]);
    expect(stop.seen.line, `stop ${k}: its line names the journey waiting for the loop`).toContain(WAKE_LINE);
    expect(Number(stop.held?.ts), `stop ${k}: its reply comes once its fast-lane check has ended`).toBeGreaterThanOrEqual(stop.fastEnded.ts);
    expect(stop.held?.data.slow, `stop ${k}: its reply waits for its fast-lane check alone`).toBe(0);
    await clock.pass(due - 2 * SECOND - clock.now());
  }
  await s.scheduled(LOOP_PROMPT);
  await s.editCart(3);
  const third = await greenStop(l, 4, 'Pass 3: the cart rounds each line, and the loop is over.');
  const events = await journeyStartedOrHeld(hub, third.snapshot);
  expect(journeysOn(events, third.snapshot).map((e) => e.data.lane), 'stop 3: it schedules no wake-up, so the journey starts on its own snapshot').toEqual(['slow']);
  const [one, two] = snapshots;
  for (const [i, snapshot] of snapshots.entries()) expect(journeysOn(events, snapshot), `stop ${i + 1}: no journey ever ran on its snapshot`).toEqual([]);
  expect(heldOf(events, J, one), `stop 1: the second snapshot took its held place: ${shownHeld(events)}`).toMatchObject({ reason: expect.stringContaining('wake-up'), held_at: expect.any(Number), started_at: null, started_by: null, replaced_by: two });
  expect(heldOf(events, J, two), `stop 2: its held place was started by the loop's pause: ${shownHeld(events)}`).toMatchObject({ reason: expect.stringContaining('wake-up'), held_at: expect.any(Number), started_at: expect.any(Number), started_by: 'loop_paused', replaced_by: null });
});

it(`${AC1}: a /loop session's journey waits through two turns that schedule a wake-up and starts at the third, which schedules none (redraft a)`, async () => {
  await threeScheduledTurns();
}, 1_200_000);

it(`${AC1} (wrong program): a runner that starts slow checks at every green stop, as the merge base did, fails at stop 1 (redraft a)`, async () => {
  expect(await failureOf(() => threeScheduledTurns('starts-on-every-green-stop'))).toContain('stop 1: no journey starts');
}, 1_200_000);

it(`${AC1} (wrong program): a runner that holds every loop check never starts the journey and fails at stop 3 (redraft a)`, async () => {
  expect(await failureOf(() => threeScheduledTurns('holds-every-loop-check'))).toContain('stop 3: it schedules no wake-up');
}, 1_200_000);
