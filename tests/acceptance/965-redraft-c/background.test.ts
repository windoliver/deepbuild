import { afterEach, expect, it } from 'vitest';
import { alive, allEvents, cleanup, E2E, E2E_LINE, heldOf, J, journeysOn, MINUTE, readingsOf, runStarted, settle } from '../965/helpers.ts';
import { assertionOf, endGreen, moveClockTo, onceHeldOrStarted, playInApprovedRepo, startsOfPlace, type GreenStop, type Play } from './approved-world.ts';

const AC5 = '#965.a7572fd4';
const CAP = 30 * MINUTE;
const STARTS_WHEN_IT_ENDS = 'stop 1: the journey starts when the command ends at 4 minutes with the session idle';
const STARTS_AT_30_MINUTES = 'stop 1: the journey starts 30 minutes after it, though the command never ends';
const KEEPS_ITS_OWN_30_MINUTES = 'stop 2: its journey waits its own 30 minutes, past the 30th minute of stop 1';

afterEach(cleanup, 60_000);

async function endWithE2eRunning(play: Play): Promise<{ stop: GreenStop; call: string; group: number }> {
  const { hub, s } = play;
  await s.scheduled('/loop keep the cart total right');
  await s.editCart(1);
  const { call, group } = await s.background(E2E);
  if (!alive(group)) throw Error(`BLOCKED: ${E2E} must be running when the turn ends`);
  const stop = await endGreen(play, 'stop 1');
  const events = await onceHeldOrStarted(hub, stop);
  expect(journeysOn(events, stop.snapshot), 'stop 1: the journey is held while the command runs').toEqual([]);
  expect(heldOf(events, J, stop.snapshot), 'stop 1: the record holds the journey\'s place').toMatchObject({ started_at: null, replaced_by: null });
  expect(stop.seen.line, 'stop 1: its line names the command the journey waits for').toContain(E2E_LINE);
  return { stop, call, group };
}

const commandEndsAt4Minutes = (plant?: string): Promise<void> => playInApprovedRepo(async (play) => {
  const { hub, clock } = play;
  const { stop, group } = await endWithE2eRunning(play);
  await moveClockTo(clock, stop.seen.at + 4 * MINUTE);
  expect(journeysOn(await allEvents(hub), stop.snapshot), 'stop 1: the journey is still held at 4 minutes').toEqual([]);
  process.kill(-group, 'SIGKILL');
  const events = await runStarted(hub, stop.snapshot, 30_000);
  expect(journeysOn(events, stop.snapshot), STARTS_WHEN_IT_ENDS).toHaveLength(1);
  expect(startsOfPlace(events, stop).map(({ by }) => by), 'stop 1: the record says the loop paused').toContain('loop_paused');
}, { plant });

const commandNeverEnds = (plant?: string): Promise<void> => playInApprovedRepo(async (play) => {
  const { hub, clock, s } = play;
  const { stop, group } = await endWithE2eRunning(play);
  await moveClockTo(clock, stop.seen.repliedAt + CAP);
  const events = await runStarted(hub, stop.snapshot, 30_000);
  expect(journeysOn(events, stop.snapshot), STARTS_AT_30_MINUTES).toHaveLength(1);
  expect(journeysOn(events, stop.snapshot)[0]!.ts, 'stop 1: the journey starts no sooner than 30 minutes after it').toBeGreaterThanOrEqual(stop.seen.at + CAP);
  expect(startsOfPlace(events, stop).map(({ by }) => by), 'stop 1: the record says the 30-minute limit started it').toContain('cap');
  const namesIt = (reading: string): boolean => reading.includes(E2E) && /still running/i.test(reading);
  const readings = readingsOf(await settle(hub, (all) => readingsOf(all, s).some(namesIt)), s);
  expect(readings.filter(namesIt), `stop 1: the session's row names ${E2E} as still running`).not.toEqual([]);
  expect(alive(group), `stop 1: ${E2E} is still alive after its journey started`).toBe(true);
}, { plant });

const noticeWakesTheAgentAt20Minutes = (plant?: string): Promise<void> => playInApprovedRepo(async (play) => {
  const { hub, clock, s } = play;
  const { stop: first, call, group } = await endWithE2eRunning(play);
  await moveClockTo(clock, first.seen.at + 20 * MINUTE);
  await s.notice(call, E2E);
  process.kill(-group, 'SIGKILL');
  await s.editCart(2);
  await s.background('npm run soak');
  const second = await endGreen(play, 'stop 2');
  const placed = await onceHeldOrStarted(hub, second);
  expect(heldOf(placed, J, first.snapshot)?.replaced_by, 'stop 2: its snapshot takes the held place of stop 1').toBe(second.snapshot);

  await moveClockTo(clock, first.seen.repliedAt + CAP + MINUTE);
  await moveClockTo(clock, second.seen.repliedAt + CAP);
  const events = await runStarted(hub, second.snapshot, 30_000);
  expect(journeysOn(events, second.snapshot), 'stop 2: its journey starts 30 minutes after it').toHaveLength(1);
  expect(startsOfPlace(events, second)[0]?.at ?? 0, KEEPS_ITS_OWN_30_MINUTES).toBeGreaterThanOrEqual(second.seen.at + CAP);
  expect(journeysOn(events, first.snapshot), 'stop 1: no journey ever runs on its snapshot').toEqual([]);
  expect(startsOfPlace(events, second).map(({ by }) => by), 'stop 2: the record says the 30-minute limit started it').toContain('cap');
}, { plant });

it(`AC5 ${AC5}: npm run e2e in the background holds the journey and is named on the line, and the journey starts when the command ends at 4 minutes with the session idle (redraft c)`, async () => {
  await commandEndsAt4Minutes();
}, 900_000);

it(`AC5 ${AC5} (twin): the command never ends, and the journey starts 30 minutes after the stop with the row naming the command, which stays alive (redraft c)`, async () => {
  await commandNeverEnds();
}, 900_000);

it(`AC5 ${AC5} (twin): the end notice wakes the agent at 20 minutes, and the new stop's journey starts 30 minutes after that stop (redraft c)`, async () => {
  await noticeWakesTheAgentAt20Minutes();
}, 900_000);

it(`AC5 ${AC5} (wrong program): a runner with no limit leaves the journey pending past 30 minutes and fails, naming the stop (redraft c)`, async () => {
  expect(await assertionOf(() => commandNeverEnds('holds-background-without-limit'))).toContain(STARTS_AT_30_MINUTES);
}, 900_000);

it(`AC5 ${AC5} (wrong program): a runner that times the limit from the first stop starts the journey early and fails, naming the stop (redraft c)`, async () => {
  expect(await assertionOf(() => noticeWakesTheAgentAt20Minutes('caps-from-first-stop'))).toContain(KEEPS_ITS_OWN_30_MINUTES);
}, 900_000);

it(`AC5 ${AC5} (wrong program): a runner that rechecks facts only at stops holds the journey after the command ends and fails, naming the stop (redraft c)`, async () => {
  expect(await assertionOf(() => commandEndsAt4Minutes('rechecks-facts-at-stops-only'))).toContain(STARTS_WHEN_IT_ENDS);
}, 900_000);
