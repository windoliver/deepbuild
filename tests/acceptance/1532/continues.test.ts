import { afterEach, expect, it } from 'vitest';
import { continuesOf, failureOf, HUB_ACTS, hubReadEveryStop, pageShown, recordedStop, sayingSpent, sayingWindowUnknown, stoppedOn, wholeSecond } from './judge.ts';
import { cleanup, HOUR, hubClock, MINUTE, openUnblockAsks, pageLines, until, world, type World } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

async function getsItsOneAutomaticContinue(w: World, folder: string, error: 'rate_limit' | 'overloaded', used: number): Promise<void> {
  const stopped = await stoppedOn(w, folder, error, { five_hour: { used, resets: wholeSecond(hubClock(w) + 2 * HOUR) } });
  const { cause } = (await recordedStop(w, stopped)).data;
  if (cause === 'rate_limited') await until(async () => (await continuesOf(w, stopped.session.id)).length > 0, HUB_ACTS);
  const continues = (await continuesOf(w, stopped.session.id)).map(({ because, task, stop }) => ({ because, task, stop }));
  expect(continues, `a Claude Code stop with error ${error} while the 5-hour reading is ${used}% used gets its one automatic continue, as today (session ${stopped.session.id})`).toEqual([{ because: 'transient', task: null, stop: stopped.stop }]);
  expect(cause, `the ${error} stop at ${used}% stays rate_limited`).toBe('rate_limited');
  expect(await openUnblockAsks(w), `no task opens for the ${error} stop at ${used}%`).toEqual([]);
}

it('AC3 #1532.c680810b a rate_limit stop with the reading at 40% gets its one automatic continue, as today', async () => {
  await getsItsOneAutomaticContinue(await world(), 'folder-1', 'rate_limit', 40);
}, 5 * MINUTE);

it('AC3 #1532.c680810b an overloaded stop with the reading at 100% gets its one automatic continue, as today', async () => {
  await getsItsOneAutomaticContinue(await world(), 'folder-1', 'overloaded', 100);
}, 5 * MINUTE);

it('AC3 #1532.c680810b a rate_limit stop with the reading at 94%, a point under the share as drafted, gets its one automatic continue', async () => {
  await getsItsOneAutomaticContinue(await world(), 'folder-1', 'rate_limit', 94);
}, 5 * MINUTE);

it('AC3 #1532.c680810b a hub that reads every limit stop with a reading as a spent window (DEEP_HUB_PLANT=every-limit-spent) fails at 40% and on overloaded, each for its missing continue', async () => {
  const w = await world({ plant: 'every-limit-spent' });
  const atForty = await failureOf(() => getsItsOneAutomaticContinue(w, 'folder-1', 'rate_limit', 40));
  expect(atForty, `the judgment fails on the planted hub at 40%: ${atForty || 'it passed'}`).toMatch(/error rate_limit while the 5-hour reading is 40% used gets its one automatic continue/);
  const overloaded = await failureOf(() => getsItsOneAutomaticContinue(w, 'folder-2', 'overloaded', 100));
  expect(overloaded, `the judgment fails on the planted hub on overloaded at 100%: ${overloaded || 'it passed'}`).toMatch(/error overloaded while the 5-hour reading is 100% used gets its one automatic continue/);
}, 5 * MINUTE);

it('AC4 #1532.f5312a0a a rate_limit stop on an account with no reading stays rate_limited, and its page says the window is unknown, never spent', async () => {
  const w = await world();
  const stopped = await stoppedOn(w, 'folder-1', 'rate_limit');
  await hubReadEveryStop(w);
  const { data } = await recordedStop(w, stopped);
  expect({ cause: data.cause, plan_resets: data.plan_resets ?? null }, `session ${stopped.session.id}'s rate_limit stop, on an account with no reading, stays rate_limited`).toEqual({ cause: 'rate_limited', plan_resets: null });
  expect(await openUnblockAsks(w), 'no task opens: nothing read says a window is spent').toEqual([]);
  await until(async () => sayingWindowUnknown(await pageLines(w, stopped.session.id)).length > 0, HUB_ACTS);
  const page = await pageLines(w, stopped.session.id);
  expect(sayingWindowUnknown(page), `session ${stopped.session.id}'s page says the window is unknown; of its stop, the page says ${pageShown(page)}`).not.toEqual([]);
  expect(sayingSpent(page), `session ${stopped.session.id}'s page never says the window is spent`).toEqual([]);
}, 5 * MINUTE);
