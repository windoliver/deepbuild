import { afterEach, expect, it } from 'vitest';
import { cleanup, heldOf, J, journeysOn, runStarted, SECOND, settle, type Ev } from '../965/helpers.ts';
import { assertionOf, endGreen, moveClockTo, onceHeldOrStarted, playInApprovedRepo, startsOfPlace } from './approved-world.ts';

const AC4 = '#965.a4f3c27b';
const GRACE = 60 * SECOND;
const HELD_AT_STOP_1 = 'stop 1: the journey is held when a turn another session started ends green';
const STARTS_AT_60_S = 'stop 1: the journey starts once 60 s pass after its reply with no automatic prompt';

afterEach(cleanup, 60_000);

const quietAfterStop = (plant?: string): Promise<void> => playInApprovedRepo(async (play) => {
  const { hub, clock, s } = play;
  await s.peer('The receipts page reads the cart total. Please round each line.');
  await s.editCart(1);
  const first = await endGreen(play, 'stop 1');
  expect(journeysOn(await onceHeldOrStarted(hub, first), first.snapshot), HELD_AT_STOP_1).toEqual([]);

  await moveClockTo(clock, first.seen.repliedAt + GRACE);
  const started = await runStarted(hub, first.snapshot);
  expect(journeysOn(started, first.snapshot), STARTS_AT_60_S).toHaveLength(1);
  expect(journeysOn(started, first.snapshot)[0]!.ts, 'stop 1: the journey starts no sooner than 60 s after the stop').toBeGreaterThanOrEqual(first.seen.at + GRACE);
  expect(startsOfPlace(started, first).map(({ by }) => by), 'stop 1: the record says the loop paused').toContain('loop_paused');

  const run = journeysOn(started, first.snapshot)[0]!.data.run;
  const verdictAfterJourney = (events: readonly Ev[]): Ev | undefined => {
    const finished = events.find((e) => e.kind === 'run.finished' && e.data.run === run);
    return finished && events.findLast((e) => e.kind === 'verdict.made' && e.data.claim === first.claim && e.log_pos > finished.log_pos);
  };
  const verdict = verdictAfterJourney(await settle(hub, (events) => verdictAfterJourney(events)?.data.outcome === 'PASS', 180_000));
  expect(verdict?.data.outcome, 'stop 1: both its checks passed, so its claim gets its verdict').toBe('PASS');
  const prompt = await s.peer('Thanks. Which file holds the rounding?');
  expect(prompt.stdout, 'stop 1: its verdict reaches the session at its next prompt').toContain('PASS');
}, { plant, journeyRealMs: 1000 });

const nextMessageAt40Seconds = (plant?: string): Promise<void> => playInApprovedRepo(async (play) => {
  const { hub, clock, s } = play;
  await s.peer('The receipts page reads the cart total. Please round each line.');
  await s.editCart(1);
  const first = await endGreen(play, 'stop 1');
  expect(journeysOn(await onceHeldOrStarted(hub, first), first.snapshot), HELD_AT_STOP_1).toEqual([]);

  await moveClockTo(clock, first.seen.repliedAt + 40 * SECOND);
  await s.peer('The discount line needs rounding too.');
  await s.editCart(2);
  const second = await endGreen(play, 'stop 2');
  await onceHeldOrStarted(hub, second);
  await moveClockTo(clock, second.seen.repliedAt + GRACE);
  const events = await runStarted(hub, second.snapshot);
  expect(journeysOn(events, first.snapshot), 'stop 1: no journey starts on its snapshot, since the next message came at 40 s').toEqual([]);
  expect(heldOf(events, J, first.snapshot)?.replaced_by, 'stop 1: the second snapshot takes its held place').toBe(second.snapshot);
}, { plant });

it(`AC4 ${AC4}: a turn another session's message started ends green, and its journey starts 60 s after the reply when no prompt comes, its verdict reaching the session at its next prompt (redraft c)`, async () => {
  await quietAfterStop();
}, 900_000);

it(`AC4 ${AC4} (twin): the next message comes at 40 s and changes the cart, and no journey starts on the first snapshot (redraft c)`, async () => {
  await nextMessageAt40Seconds();
}, 900_000);

it(`AC4 ${AC4} (wrong program): a runner with no grace timer never starts the first journey and fails, naming the stop (redraft c)`, async () => {
  expect(await assertionOf(() => quietAfterStop('no-grace-window'))).toContain(STARTS_AT_60_S);
}, 900_000);

it(`AC4 ${AC4} (wrong program): a runner that starts at the stop runs the journey the next message outdates and fails, naming the stop (redraft c)`, async () => {
  expect(await assertionOf(() => nextMessageAt40Seconds('starts-on-every-green-stop'))).toMatch(/^stop 1: /);
}, 900_000);
