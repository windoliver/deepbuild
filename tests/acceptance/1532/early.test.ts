import { afterEach, expect, it } from 'vitest';
import { oneTaskOpens, resumedWithin60s, stoppedOn, stopReadsSpent, wholeSecond, workingSession } from './judge.ts';
import { cleanup, clockMovedTo, clockTime, HOUR, hubClock, MINUTE, openUnblockAsks, world } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

it('AC7 #1532.ff762e0a a reading at 30% used, with a later reset time, that arrives an hour before the recorded reset closes the task and resumes the sessions within 60 s', async () => {
  const w = await world();
  const resets = wholeSecond(hubClock(w) + 2 * HOUR);
  const spent = { five_hour: { used: 100, resets } };
  const stopped = [await stoppedOn(w, 'folder-1', 'rate_limit', spent), await stoppedOn(w, 'folder-2', 'rate_limit', spent)];
  const task = await oneTaskOpens(w, '2 Claude Code sessions on one account stopped with error rate_limit while its 5-hour reading is 100% used and resets in 2 h');
  for (const s of stopped) await stopReadsSpent(w, s, resets, 'the 5-hour window');
  const byHand = await workingSession(w, 'folder-3');
  await clockMovedTo(w, resets - HOUR);
  const arrives = hubClock(w);
  await byHand.statusLineReports({ five_hour: { used: 30, resets: resets + 5 * HOUR } });
  await resumedWithin60s(w, stopped, task, arrives, `the reading that shows room, an hour before the recorded reset, ${clockTime(resets)}`);
  expect(await openUnblockAsks(w), `the reading that shows room closes task ${task}`).toEqual([]);
}, 5 * MINUTE);
