import { afterEach, expect, it } from 'vitest';
import { E2E, E2E_LINE, MINUTE, alive, allEvents, cleanup, journeysOn, readingsOf, runStarted, settle, type Ev } from '../965/helpers.ts';
import { STARTS_WITHIN, TEST_MS, greenStop, loopHoldOf, openAskInApprovedRepo, passUntil } from './world.ts';

const LIMIT = 30 * MINUTE;

afterEach(cleanup);

it('#965.a7572fd4 a journey held for npm run e2e in the background is named on the stop\'s line and starts when the command\'s process group ends at 4 minutes with the session idle (redraft d)', async () => {
  const run = await openAskInApprovedRepo();
  const { hub, clock, s } = run;
  await s.editCart(1);
  const command = await s.background(E2E);
  const stop = await greenStop(run);
  expect(stop.seen.line, 'the stop\'s line names the held check and the command').toContain(E2E_LINE);

  await passUntil(clock, stop.seen.at + 4 * MINUTE);
  expect(journeysOn(await allEvents(hub), stop.snapshot), 'no journey starts while the command runs').toEqual([]);
  const endedAt = clock.now();
  process.kill(-command.group, 'SIGTERM');

  const events = await runStarted(hub, stop.snapshot, STARTS_WITHIN);
  const journeys = journeysOn(events, stop.snapshot);
  expect(journeys, 'the stop\'s journey starts once its command has ended').toHaveLength(1);
  expect(journeys[0]!.ts, 'the journey starts after the command ends').toBeGreaterThanOrEqual(endedAt);
  expect(journeys[0]!.ts, 'the journey starts then').toBeLessThanOrEqual(endedAt + 2 * STARTS_WITHIN);
  expect(loopHoldOf(events, stop.snapshot)?.started_by, 'the stop\'s held place is started by the loop\'s pause').toBe('loop_paused');
}, TEST_MS);

it('#965.a7572fd4 a journey held for a command that never ends starts 30 minutes after the stop, with the session\'s row naming npm run e2e as still running and the command left alive (redraft d)', async () => {
  const run = await openAskInApprovedRepo();
  const { hub, clock, s } = run;
  await s.editCart(1);
  const command = await s.background(E2E);
  const stop = await greenStop(run);

  await passUntil(clock, stop.seen.at + LIMIT - MINUTE);
  expect(journeysOn(await allEvents(hub), stop.snapshot), 'no journey starts before the 30 minutes are over').toEqual([]);
  await passUntil(clock, stop.seen.repliedAt + LIMIT);

  const events = await runStarted(hub, stop.snapshot, STARTS_WITHIN);
  const journeys = journeysOn(events, stop.snapshot);
  expect(journeys, 'the stop\'s journey starts at 30 minutes').toHaveLength(1);
  expect(journeys[0]!.ts, 'the journey starts no earlier than 30 minutes after the stop').toBeGreaterThanOrEqual(stop.seen.at + LIMIT);
  expect(loopHoldOf(events, stop.snapshot)?.started_by, 'the stop\'s held place is started by the cap').toBe('cap');
  const namesIt = (all: readonly Ev[]): boolean => readingsOf(all, s).some((row) => row.includes(E2E) && /still running/i.test(row));
  const rows = readingsOf(await settle(hub, namesIt), s);
  expect(rows.filter((row) => row.includes(E2E) && /still running/i.test(row)), `the session's row names ${E2E} as still running: ${rows.join(' | ')}`).not.toEqual([]);
  expect(alive(command.group), 'the command\'s process is still alive').toBe(true);
}, TEST_MS);

it('#965.a7572fd4 when the end notice wakes the agent at 20 minutes and its turn starts another background command, the new snapshot takes the place and its journey starts at 50 minutes (redraft d)', async () => {
  const run = await openAskInApprovedRepo();
  const { hub, clock, s } = run;
  await s.editCart(1);
  const command = await s.background(E2E);
  const first = await greenStop(run);

  await passUntil(clock, first.seen.at + 20 * MINUTE);
  await s.notice(command.call, E2E);
  process.kill(-command.group, 'SIGTERM');
  await s.editCart(2);
  await s.background(E2E);
  const second = await greenStop(run);

  await passUntil(clock, first.seen.repliedAt + LIMIT + MINUTE);
  const past = await allEvents(hub);
  expect([...journeysOn(past, first.snapshot), ...journeysOn(past, second.snapshot)], 'no journey starts 30 minutes after the first stop').toEqual([]);
  await passUntil(clock, second.seen.repliedAt + LIMIT);

  const events = await runStarted(hub, second.snapshot, STARTS_WITHIN);
  expect(journeysOn(events, first.snapshot), 'no journey starts on the first stop\'s snapshot').toEqual([]);
  expect(loopHoldOf(events, first.snapshot)?.replaced_by, 'the second stop\'s snapshot takes the first\'s held place').toBe(second.snapshot);
  const journeys = journeysOn(events, second.snapshot);
  expect(journeys, 'the second stop\'s journey starts').toHaveLength(1);
  const held = loopHoldOf(events, second.snapshot);
  expect(held?.started_by, 'the second stop\'s held place is started by the cap').toBe('cap');
  expect(held!.started_at, 'the second stop\'s held place starts 30 minutes after that stop, not after the first').toBeGreaterThanOrEqual(second.seen.at + LIMIT);
  expect(journeys[0]!.ts, 'the second stop\'s journey starts 30 minutes after that stop').toBeGreaterThanOrEqual(second.seen.at + LIMIT);
}, TEST_MS);
