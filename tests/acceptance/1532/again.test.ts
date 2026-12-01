import { afterEach, expect, it } from 'vitest';
import { Session } from './agent.ts';
import { continuesOf, hubReadEveryStop, oneTaskOpens, recordedStop, resumedWithin60s, stoppedOn, stopReadsSpent, wholeSecond, type Stopped } from './judge.ts';
import { cleanup, clockMovedTo, clockTime, HOUR, hubClock, MINUTE, RESUMES_WITHIN, shown, until, world, type World } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

interface Resumed { first: Stopped; session: Session; firstTask: string; resets: number }

async function sessionResumedAtTheReset(w: World): Promise<Resumed> {
  const resets = wholeSecond(hubClock(w) + 2 * HOUR);
  const first = await stoppedOn(w, 'folder-1', 'rate_limit', { five_hour: { used: 100, resets } });
  const { session } = first;
  const firstTask = await oneTaskOpens(w, 'a Claude Code session stopped with error rate_limit while its 5-hour reading is 100% used and resets in 2 h');
  const waiter = session.startsWaiter();
  await clockMovedTo(w, resets);
  await resumedWithin60s(w, [first], firstTask, resets, 'the reset');
  const wake = await until(() => waiter.wake(), RESUMES_WITHIN);
  expect(wake !== undefined && wake.at >= resets, `the resume reaches session ${session.id} through its waiter at the reset, ${clockTime(resets)}: it was woken with ${shown(wake)}`).toBe(true);
  await session.wokenWith(wake!.text);
  return { first, session, firstTask, resets };
}

const resumesOf = async (w: World, session: Session): Promise<{ task: string | null; stop: string }[]> =>
  (await continuesOf(w, session.id)).filter((c) => c.because === 'task_closed').map(({ task, stop }) => ({ task, stop }));

it('AC8 #1532.a68458db a session that hits rate_limit again on its resume opens a new wait and gets no second resume for the same reset', async () => {
  const w = await world();
  const { first, session, firstTask, resets } = await sessionResumedAtTheReset(w);
  const nextResets = resets + 5 * HOUR;
  await session.statusLineReports({ five_hour: { used: 100, resets: nextResets } });
  const again = { session, stop: await session.stopsOn('rate_limit') };
  const newTask = await oneTaskOpens(w, `the resumed session hit rate_limit again, its 5-hour reading 100% used and resetting at ${clockTime(nextResets)}`);
  expect(newTask, `the second rate_limit stop opens a new wait, not the one that closed at ${clockTime(resets)}`).not.toBe(firstTask);
  await stopReadsSpent(w, again, nextResets, 'the 5-hour window');
  await clockMovedTo(w, nextResets - MINUTE);
  await hubReadEveryStop(w);
  const beforeTheNextReset = (await continuesOf(w, session.id)).map(({ because, task, stop }) => ({ because, task, stop }));
  expect(beforeTheNextReset, `session ${session.id} gets no second resume for the reset at ${clockTime(resets)}, and no continue before the next one at ${clockTime(nextResets)}`).toEqual([{ because: 'task_closed', task: firstTask, stop: first.stop }]);
  await clockMovedTo(w, nextResets);
  await resumedWithin60s(w, [again], newTask, nextResets, 'the next reset');
}, 5 * MINUTE);

it('AC8 #1532.a68458db a session that hits rate_limit again on its resume, with no reading newer than the one whose reset has passed, gets no second resume for that reset', async () => {
  const w = await world();
  const { first, session, firstTask, resets } = await sessionResumedAtTheReset(w);
  const again = { session, stop: await session.stopsOn('rate_limit') };
  await hubReadEveryStop(w);
  expect(await resumesOf(w, session), `session ${session.id} gets no second resume for the reset at ${clockTime(resets)}`).toEqual([{ task: firstTask, stop: first.stop }]);
  expect((await recordedStop(w, again)).data.plan_resets ?? null, `session ${session.id}'s second stop doesn't wait for the reset that has passed, ${clockTime(resets)}`).not.toBe(resets);
}, 5 * MINUTE);
