import { afterEach, expect, it } from 'vitest';
import { J, MINUTE, SECOND, allEvents, cleanup, journeysOn, runStarted, settle, type Ev } from '../965/helpers.ts';
import { STARTS_WITHIN, TEST_MS, goIdleWithTheAskOpen, greenStop, loopHoldOf, messageFromAnotherSession, openAskInApprovedRepo, passUntil } from './world.ts';

afterEach(cleanup);

it("#965.a4f3c27b after a green turn another session's message started, the journey starts 60 s after the reply when no prompt comes, and its verdict reaches the session at its next prompt (redraft d)", async () => {
  const run = await openAskInApprovedRepo({ journeyRealMs: 1000 });
  const { hub, clock, s } = run;
  await goIdleWithTheAskOpen(run);
  await messageFromAnotherSession(run, 'Round each line half up in src/cart.ts.');
  await s.editCart(1);
  const stop = await greenStop(run);

  await passUntil(clock, stop.seen.at + 55 * SECOND);
  const waiting = await allEvents(hub);
  expect(journeysOn(waiting, stop.snapshot), 'no journey starts at the stop, before the 60 s are over').toEqual([]);

  await passUntil(clock, stop.seen.repliedAt + MINUTE);
  const events = await runStarted(hub, stop.snapshot, STARTS_WITHIN);
  const [journey, ...more] = journeysOn(events, stop.snapshot);
  expect(journey, 'the journey starts at 60 s on the stop\'s snapshot').toBeDefined();
  expect(more, 'the journey starts once').toEqual([]);
  expect(journey!.ts, 'the journey starts no earlier than 60 s').toBeGreaterThanOrEqual(stop.seen.at + MINUTE);
  expect(journey!.ts, 'the journey starts at 60 s').toBeLessThanOrEqual(stop.seen.repliedAt + MINUTE + STARTS_WITHIN);
  const held = loopHoldOf(events, stop.snapshot);
  expect(held?.started_by, 'the stop\'s held place is started by the loop\'s pause').toBe('loop_paused');
  expect(held!.started_at, 'the held place starts no earlier than 60 s').toBeGreaterThanOrEqual(stop.seen.at + MINUTE);

  const isEnd = (e: Ev): boolean => e.kind === 'run.finished' && e.data.run === journey!.data.run;
  const end = (await settle(hub, (all) => all.some(isEnd), MINUTE)).find(isEnd);
  if (end?.data.outcome !== 'passed') throw Error(`BLOCKED: ${J} must run to a pass: ${JSON.stringify(end?.data ?? null).slice(0, 600)}`);
  const isVerdict = (e: Ev): boolean => e.kind === 'verdict.made' && e.log_pos > end.log_pos && String(e.data.claim ?? e.subject).replace(/^claim:/, '') === stop.claim.replace(/^claim:/, '');
  expect((await settle(hub, (all) => all.some(isVerdict), MINUTE)).filter(isVerdict), 'the journey\'s end gives the claim a verdict').not.toEqual([]);
  const next = await s.peer('The pricing page is next.');
  const verdict = (await allEvents(hub)).filter(isVerdict).at(-1)!;
  expect(next.stdout, 'the verdict reaches the session at its next prompt').toContain(String(verdict.data.outcome));
}, TEST_MS);

it("#965.a4f3c27b when another session's next message comes 40 s after the reply and its turn changes src/cart.ts, no journey starts on the first snapshot (redraft d)", async () => {
  const run = await openAskInApprovedRepo();
  const { hub, clock, s } = run;
  await goIdleWithTheAskOpen(run);
  await messageFromAnotherSession(run, 'Round each line half up in src/cart.ts.');
  await s.editCart(1);
  const first = await greenStop(run);

  await passUntil(clock, first.seen.repliedAt + 40 * SECOND);
  await messageFromAnotherSession(run, 'Round the shipping line in src/cart.ts too.');
  if (clock.now() >= first.seen.at + MINUTE) throw Error('BLOCKED: the message sent at 40 s was read only after the 60 s were over');
  await s.editCart(2);
  const second = await greenStop(run);

  await passUntil(clock, second.seen.repliedAt + MINUTE);
  const events = await runStarted(hub, second.snapshot, STARTS_WITHIN);
  expect(journeysOn(events, first.snapshot), 'no journey starts on the first stop\'s snapshot').toEqual([]);
  expect(loopHoldOf(events, first.snapshot)?.replaced_by, 'the second stop\'s snapshot takes the first\'s held place').toBe(second.snapshot);
  expect(journeysOn(events, second.snapshot), 'the journey starts on the second stop\'s snapshot').toHaveLength(1);
}, TEST_MS);
