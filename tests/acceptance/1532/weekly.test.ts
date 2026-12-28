import { afterEach, expect, it } from 'vitest';
import { failureOf, hubReadEveryStop, noneContinued, oneTaskOpens, resumedWithin60s, stoppedOn, stopReadsSpent, wholeSecond, type Stopped } from './judge.ts';
import { cleanup, clockMovedTo, clockTime, HOUR, hubClock, MINUTE, openUnblockAsks, RESUMES_WITHIN, world, type World } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

async function sessionsWaitPastTheFiveHourReset(w: World, folders: string[], fiveHourUsed: number, weeklyUsed: number): Promise<{ stopped: Stopped[]; task: string; weeklyResets: number }> {
  const fiveHourResets = wholeSecond(hubClock(w) + 2 * HOUR);
  const weeklyResets = wholeSecond(hubClock(w) + 30 * HOUR);
  const windows = { five_hour: { used: fiveHourUsed, resets: fiveHourResets }, seven_day: { used: weeklyUsed, resets: weeklyResets } };
  const stopped: Stopped[] = [];
  for (const folder of folders) stopped.push(await stoppedOn(w, folder, 'rate_limit', windows));
  const task = await oneTaskOpens(w, `${folders.length} Claude Code session${folders.length === 1 ? '' : 's'} stopped with error rate_limit with the weekly window at ${weeklyUsed}% and the 5-hour window at ${fiveHourUsed}%`);
  await clockMovedTo(w, fiveHourResets + RESUMES_WITHIN);
  await hubReadEveryStop(w);
  await noneContinued(w, stopped, `at the 5-hour window's reset, ${clockTime(fiveHourResets)}, though the weekly window is the one that waits, until ${clockTime(weeklyResets)}`);
  for (const s of stopped) await stopReadsSpent(w, s, weeklyResets, 'the weekly window, not the 5-hour window,');
  expect(await openUnblockAsks(w), `task ${task} stays open past the 5-hour window's reset`).toEqual([task]);
  return { stopped, task, weeklyResets };
}

async function sessionsResumeAtTheWeeklyReset(w: World): Promise<void> {
  const { stopped, task, weeklyResets } = await sessionsWaitPastTheFiveHourReset(w, ['folder-1', 'folder-2'], 20, 100);
  await clockMovedTo(w, weeklyResets);
  await resumedWithin60s(w, stopped, task, weeklyResets, "the weekly window's reset");
}

it('AC5 #1532.7fe3432c with the weekly window at 100% and the 5-hour window at 20%, the sessions resume at the weekly reset', async () => {
  await sessionsResumeAtTheWeeklyReset(await world());
}, 5 * MINUTE);

it('AC5 #1532.7fe3432c a hub that resumes at the 5-hour reset (DEEP_HUB_PLANT=resumes-at-five-hour-reset) fails, naming the window', async () => {
  const w = await world({ plant: 'resumes-at-five-hour-reset' });
  const failure = await failureOf(() => sessionsResumeAtTheWeeklyReset(w));
  expect(failure, `the judgment fails on the planted hub, naming the 5-hour window: ${failure || 'it passed'}`).toMatch(/session [0-9a-f-]{36} was continued at the 5-hour window's reset/);
}, 5 * MINUTE);

it('AC5 #1532.7fe3432c with the 5-hour window at 100% and the weekly window at 96%, two windows past the share, the later reset wins', async () => {
  await sessionsWaitPastTheFiveHourReset(await world(), ['folder-1'], 100, 96);
}, 5 * MINUTE);
