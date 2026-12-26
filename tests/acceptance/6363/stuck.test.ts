import { expect, test } from 'vitest';
import {
  alive, asksBesides, endsAsStuck, HOUR, MIN, minutes, must, mustFail, named, names, notStopped, once, PAST_LIMIT, PLANT, queue, real, Run, waitUntil, type QuietLaunch,
} from './helpers.ts';

const HANGS = 100;
const NEXT = 101;
const COMPUTES = 100;
const ASKS = 101;
const SPENT = 102;
const PROMISES = 103;
const TWO_HOURS = 2 * HOUR;
const EIGHT_HOURS = 8 * HOUR;
const AFTER_SLEEP = 10 * MIN;
const TIMEOUT = 120 * MIN;

const quick = queue();
const planted = queue();

const oneSlot = once(async () => {
  const run = await Run.start({ plan: { [HANGS]: ['still'], [NEXT]: ['gated'] }, atOnce: 'one' });
  const first = await endsAsStuck(run, HANGS, 1);
  return { run, first };
});

const fourSlots = once(async () => {
  const run = await Run.start({ plan: { [COMPUTES]: ['computes'], [ASKS]: ['asks'], [SPENT]: ['spent'], [PROMISES]: ['promises'] }, atOnce: 'four', window: 97 });
  const computes = await run.quiet(COMPUTES);
  const waiting: [number, QuietLaunch, string][] = [
    [ASKS, await run.quiet(ASKS), 'while its question to you was open'],
    [SPENT, await run.quiet(SPENT), 'while it waited for its plan window'],
    [PROMISES, await run.quiet(PROMISES), 'while its wake-up was due in an hour'],
  ];
  await run.event(`#${ASKS}'s open question to you`, (e) => e.kind === 'permission.request');
  await run.event(`#${SPENT}'s stop at its plan window`, (e) => e.kind === 'agent.stop' && e.data.cause === 'plan_window_spent');
  await run.event(`#${PROMISES}'s wake-up`, (e) => e.kind === 'promise.set');
  const silent = await run.awake(PAST_LIMIT);
  const row = await run.row(COMPUTES);
  const stopped = waiting.flatMap(([n, l, why]) => {
    try { notStopped(run, n, l, silent, why); return []; } catch (error) { return [(error as Error).message]; }
  });
  return { run, computes, silent, row, stopped };
});

async function computesInSilence(run: Run, computes: QuietLaunch, before: number): Promise<void> {
  const silent = before + await run.awake(TWO_HOURS - before, () => run.ended(COMPUTES).length > 0);
  notStopped(run, COMPUTES, computes, silent, `while its open call "${computes.call!.command}" printed nothing and computed`);
}

async function sleepsEightHours(plant?: string): Promise<void> {
  const run = await Run.start({ plan: { [HANGS]: ['still'] }, atOnce: 'one', ...(plant ? { plant } : {}) });
  const first = await run.quiet(HANGS);
  await run.clock(EIGHT_HOURS);
  await run.event("the machine's sleep of 8 h", (e) => e.kind === 'machine.slept' && Number(e.data.slept_ms) >= EIGHT_HOURS - MIN);
  const silent = await run.awake(AFTER_SLEEP, () => run.ended(HANGS).length > 0);
  notStopped(run, HANGS, first, silent, 'beside the 8 h the machine slept');
  await run.w.close();
}

test.concurrent(named(1), async () => {
  const { run, first } = await oneSlot();
  const second = await waitUntil(() => run.launch(HANGS, 2), 10 * MIN, 500);
  must(second !== undefined, `#${HANGS} goes on as attempt 2: ${run.attempts(HANGS)}`);
  expect(real(second.cwd), `#${HANGS}'s attempt 2 runs in attempt 1's worktree`).toBe(real(first.cwd));
  expect(second.found.notes[`notes-${HANGS}.txt`], `#${HANGS}'s attempt 2 finds attempt 1's uncommitted file`).toBe(first.notes);

  await planted(async () => {
    const wrong = await Run.start({ plan: { [HANGS]: ['still'] }, atOnce: 'one', plant: PLANT.noLimit });
    await mustFail(`the hub planted with ${PLANT.noLimit}`, () => endsAsStuck(wrong, HANGS, 1), [`#${HANGS}`, `silent for ${minutes(PAST_LIMIT)}`]);
    await wrong.w.close();
  });
}, TIMEOUT);

test.concurrent(named(2), async () => {
  const { run, computes, silent, row } = await fourSlots();
  const wrong = planted(async () => {
    const world = await Run.start({ plan: { [COMPUTES]: ['computes'] }, atOnce: 'one', plant: PLANT.silenceAlone });
    const l = await world.quiet(COMPUTES);
    await mustFail(`the hub planted with ${PLANT.silenceAlone}`, () => computesInSilence(world, l, 0), [l.call!.command]);
    await world.w.close();
  }).then(() => undefined, (error: unknown) => error);

  await computesInSilence(run, computes, silent);
  expect(row, `#${COMPUTES}'s row says since when there has been no word`).toMatch(/\d{1,2}:\d{2}/);
  const failed = await wrong;
  if (failed) throw failed;
}, TIMEOUT);

test.concurrent(named(3), async () => {
  const { stopped } = await fourSlots();
  must(stopped.length === 0, stopped.join('\n'));
}, TIMEOUT);

test.concurrent(named(4), async () => {
  const { run } = await oneSlot();
  for (const attempt of [2, 3]) await endsAsStuck(run, HANGS, attempt);
  const naming = async () => (await asksBesides(run.w, run.approval)).filter((e) => names(JSON.stringify(e.data), HANGS));
  const asked = await waitUntil(async () => (await naming())[0], 5 * MIN, 500);
  must(asked !== undefined, `the third attempt that ends as stuck raises an ask naming #${HANGS}: ${run.attempts(HANGS)}`);
  const next = await waitUntil(() => run.launch(NEXT, 1), 10 * MIN, 500);
  must(next !== undefined && alive(next.pid), `#${NEXT} starts once #${HANGS}'s slot is free: ${run.attempts(NEXT)}; ${run.attempts(HANGS)}`);
  expect((await naming()).length, `one ask names #${HANGS}`).toBe(1);
  expect(run.w.on(HANGS).length, `no fourth attempt starts on #${HANGS}: ${run.attempts(HANGS)}`).toBe(3);
  await run.w.close();
}, TIMEOUT);

test.concurrent(named(5), async () => {
  await quick(async () => {
    const run = await Run.start({ plan: { [HANGS]: ['still'] }, atOnce: 'one' });
    const first = await run.quiet(HANGS);
    run.processListUnreadable();
    const silent = await run.awake(PAST_LIMIT, () => run.ended(HANGS).length > 0);
    notStopped(run, HANGS, first, silent, 'with the process list unreadable');
    let row = '';
    const says = await waitUntil(async () => {
      row = await run.row(HANGS);
      return /process/i.test(row) && /can't|can’t|cannot|couldn't|couldn’t|could not|unreadable|unread|unknown/i.test(row);
    }, MIN, 1000);
    must(says === true, `#${HANGS}'s row says that its processes can't be read: ${row}`);
    await run.w.close();
  });
}, TIMEOUT);

test.concurrent(named(6), async () => {
  await quick(() => sleepsEightHours());
  await quick(() => mustFail(`the hub planted with ${PLANT.countsSleep}`, () => sleepsEightHours(PLANT.countsSleep), [`#${HANGS}`, '8 h']));
}, TIMEOUT);
