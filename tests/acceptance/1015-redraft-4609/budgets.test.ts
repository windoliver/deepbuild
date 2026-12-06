import { expect, test } from 'vitest';
import {
  AC8, FAIL_OPEN_MS, MATCHED, MATCHING_MS, Session, asWritten, baseHook, deepHook, leasedForm, makeHome, mergeBase, p95,
  readsUnleased, rowOf, sampleRepo, startHub, stopHub,
} from '../1015-redraft-4644a/helpers.ts';
import { fitGate, judgeReadings, readRuns, shownReadings } from './judging.ts';

const RUNS = 5;
const FAIL_OPEN_CALLS_A_RUN = 100;
const FIT_GATE_CALLS_A_SPAN = 50;
const PAIRS_A_RUN = 100;

test(`${AC8} fail-open time: with the hub stopped, a matched PreToolUse call is let through as written within deep-hook's fail-open time (${FAIL_OPEN_MS} ms), on the reference Mac`, async (ctx) => {
  const home = makeHome();
  const work = sampleRepo(home);
  let hub = await startHub(home);
  const s = new Session(home, work);
  expect(s.start().code, 'SessionStart through deep-hook').toBe(0);
  expect(s.prompt('Run the tests.').code, 'UserPromptSubmit through deep-hook').toBe(0);
  await stopHub(hub);

  for (let i = 0; i < 5; i++) s.bash(MATCHED);
  const unwritten: string[] = [];
  const readings = await readRuns(RUNS, () => {
    const ms: number[] = [];
    for (let i = 0; i < FAIL_OPEN_CALLS_A_RUN; i++) {
      const { ran } = s.bash(MATCHED);
      const why = asWritten(ran, MATCHED);
      if (why) unwritten.push(why);
      ms.push(ran.ms);
    }
    return Math.max(...ms);
  });
  expect(unwritten, `with the hub stopped, ${MATCHED} runs as written in every timed call`).toEqual([]);

  hub = await startHub(home);
  const row = await rowOf(hub, s.id);
  expect(readsUnleased(row), `the timed calls were matched calls: the session's row reads "ran unleased": ${JSON.stringify(row ?? 'no row')}`).toBe(true);

  const shown = `the five runs' slowest calls read ${readings.values.map((x) => x.toFixed(2)).join(', ')} ms; ${shownReadings(readings)}`;
  console.log(`${AC8} fail-open: ${shown}`);
  const result = await judgeReadings(FAIL_OPEN_MS, readings);
  if (result.status === 'BLOCKED') expect.fail(`BLOCKED: ${result.reason}; ${shown}`);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${result.reason}; ${shown}`);
  expect(result.status, `a matched call with the hub stopped ends within ${FAIL_OPEN_MS} ms in each of five runs: ${result.reason ?? ''}; ${shown}`).toBe('PASS');
}, 600_000);

test(`${AC8} matching adds under ${MATCHING_MS} ms at p95 to a PreToolUse call, compared with deep-hook at the merge base, on the reference Mac`, async (ctx) => {
  const home = makeHome();
  const work = sampleRepo(home);
  await startHub(home);
  const s = new Session(home, work);
  expect(s.start().code, 'SessionStart through deep-hook').toBe(0);
  expect(s.prompt('Run the tests.').code, 'UserPromptSubmit through deep-hook').toBe(0);

  const probe = s.bash(MATCHED).ran;
  const form = leasedForm(probe);
  expect(form ?? '(not rewritten)', `the timed call is a matched call: with the hub up, Claude Code's ${MATCHED} comes back rewritten as deep lease; deep-hook printed ${JSON.stringify(probe.stdout.slice(0, 400))}`).toMatch(/\bdeep lease\b/);
  expect(form ?? '(not rewritten)', 'the leased form runs the command as the agent wrote it').toContain(MATCHED);

  const now = deepHook();
  const spans = await readRuns(RUNS, () => {
    for (let i = 0; i < FIT_GATE_CALLS_A_SPAN; i++) s.bash(MATCHED, now);
    return 0;
  });
  const fit = await fitGate(spans);
  console.log(`${AC8} matching, fit gate before the merge base's build: ${fit.status}${fit.reason ? ` (${fit.reason})` : ''}; ${shownReadings(spans)}`);
  if (fit.status !== 'PASS') ctx.skip(`INCONCLUSIVE: the machine isn't fit to time on before the merge base's build: ${fit.reason ?? fit.status}; ${shownReadings(spans)}`);

  const base = mergeBase();
  if ('why' in base) expect.fail(`BLOCKED: ${base.why}`);
  const old = baseHook(base.sha);

  for (let i = 0; i < 20; i++) { s.bash(MATCHED, now); s.bash(MATCHED, old); }
  const shownRuns: string[] = [];
  const readings = await readRuns(RUNS, () => {
    const mine: number[] = [];
    const theirs: number[] = [];
    for (let i = 0; i < PAIRS_A_RUN; i++) {
      if (i % 2) { mine.push(s.bash(MATCHED, now).ran.ms); theirs.push(s.bash(MATCHED, old).ran.ms); }
      else { theirs.push(s.bash(MATCHED, old).ran.ms); mine.push(s.bash(MATCHED, now).ran.ms); }
    }
    shownRuns.push(`p95 ${p95(mine).toFixed(2)} vs ${p95(theirs).toFixed(2)} ms`);
    return Math.max(0, p95(mine) - p95(theirs));
  });
  const shown = `${shownRuns.join('; ')} (merge base ${base.sha.slice(0, 12)}, by ${base.how}); ${shownReadings(readings)}`;
  console.log(`${AC8} matching: ${shown}`);

  const result = await judgeReadings(MATCHING_MS, readings);
  if (result.status === 'BLOCKED') expect.fail(`BLOCKED: ${result.reason}; ${shown}`);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${result.reason}; ${shown}`);
  expect(result.status, `matching adds under ${MATCHING_MS} ms at p95 in each of five runs: ${result.reason ?? ''}; ${shown}`).toBe('PASS');
}, 900_000);
