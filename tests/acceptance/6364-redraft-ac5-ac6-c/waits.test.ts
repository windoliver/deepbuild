import { test } from 'vitest';
import {
  approveRun as approveQueueRun, claimWaitingForASlot, holdBothCheckSlots, judgeOpenPulls, namesTheQueue, openShop as openQueueShop, RUN_ISSUE as QUEUED_ISSUE, stepHubClock, WAITED_MIN,
} from '../5168-redraft-a/helpers.ts';
import {
  approveRun, asked, asksAfter, attemptsStarted, blocked, CRITERION, HOUR, hubNow, MIN, must, newestRow, openShop, reportWindow, rowWords, SECOND, signIn, sleep, stepThrough, type Line, type World,
} from './helpers.ts';

const QUIET_FOR = 8 * HOUR;
const STEP = 5 * MIN;

async function judgeQuiet(w: World, ask: string, issue: number, what: string, waits: (row: Line | undefined) => boolean, each: () => Promise<void> = async () => undefined): Promise<void> {
  const began = hubNow(w);
  let held = 0;
  let lost: string | undefined;
  await stepThrough(w, QUIET_FOR, STEP, async () => {
    await each();
    const events = await w.events();
    const row = newestRow(events, ask, issue);
    const started = attemptsStarted(events, ask);
    if (started.length) lost = `${started[0]!.kind} #${String(started[0]!.data.issue)}`;
    else if (row && !waits(row)) lost ??= `#${issue}'s row reads ${rowWords(row)}`;
    else if (row && lost === undefined) held = hubNow(w) - began;
    return undefined;
  });
  const settled = Date.now() + 10 * SECOND;
  while (Date.now() < settled && !(await asksAfter(w, ask)).length) {
    await sleep(SECOND); // deadline: paces a poll for an ask that the 10 s settle bounds
  }
  if (held < QUIET_FOR - STEP) blocked(`the run ${ask} waited only for ${what} for ${Math.floor(held / MIN)} min of the hub's clock, not 8 hours: ${lost ?? 'no row'}`);
  const asks = await asksAfter(w, ask);
  must(asks.length === 0, `the run ${ask}, waiting only for ${what}, raised ${asks.length} ask(s) in 8 hours on the hub's clock: ${asked(asks)}`);
}

test(CRITERION.quiet, async () => {
  const windowShop = await openShop([{}], { 100: { launches: ['hang'] } });
  signIn(windowShop);
  const full = (): Promise<void> => reportWindow(windowShop, 60, hubNow(windowShop) + 3 * HOUR);
  await full();
  const windowRun = await approveRun(windowShop, 'work through #100 with Claude Code, one at a time, up to 50% of each plan window');
  await judgeQuiet(windowShop, windowRun, 100, 'its plan window', (row) => /plan window/i.test(String(row?.waits_on ?? '')), full);

  const blockedShop = await openShop([{}, { blockedBy: [100] }], { 101: { launches: ['hang'] } });
  const blockedRun = await approveRun(blockedShop, 'work through #101 with Claude Code, one at a time');
  await judgeQuiet(blockedShop, blockedRun, 101, 'its blocker #100', (row) => row?.word === 'queued' && /#100(?!\d)/.test(String(row?.waits_on ?? '')));

  const queueShop = await openQueueShop();
  const release = await holdBothCheckSlots(queueShop);
  void judgeOpenPulls(queueShop).catch(() => undefined);
  const claim = await claimWaitingForASlot(queueShop);
  await stepHubClock(queueShop, WAITED_MIN * MIN);
  const { ask: queueRun } = await approveQueueRun(queueShop);
  await judgeQuiet(queueShop, queueRun, QUEUED_ISSUE, `the check queue, behind ${claim}`, (row) => namesTheQueue(row));
  release();
}, 180 * MIN);
