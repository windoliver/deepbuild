import { expect, test } from 'vitest';
import {
  AC8, FAIL_OPEN_MS, MATCHED, MATCHING_MS, Session, asWritten, baseHook, deepHook, judge, leasedForm, machineProblem, makeHome, mergeBase, p95,
  readsUnleased, rowOf, sampleRepo, startHub, stopHub,
} from './helpers.ts';

const RUNS = 5;

test(`${AC8} fail-open time: with the hub stopped, a matched PreToolUse call is let through as written within deep-hook's fail-open time (${FAIL_OPEN_MS} ms), on the reference Mac`, async (ctx) => {
  const home = makeHome();
  const work = sampleRepo(home);
  let hub = await startHub(home);
  const s = new Session(home, work);
  expect(s.start().code, 'SessionStart through deep-hook').toBe(0);
  expect(s.prompt('Run the tests.').code, 'UserPromptSubmit through deep-hook').toBe(0);
  await stopHub(hub);

  for (let i = 0; i < 5; i++) s.bash(MATCHED);
  const runs: number[] = [];
  for (let r = 0; r < RUNS; r++) {
    const ms: number[] = [];
    for (let i = 0; i < 20; i++) {
      const { ran } = s.bash(MATCHED);
      expect(asWritten(ran, MATCHED), `with the hub stopped, ${MATCHED} runs as written`).toBeNull();
      ms.push(ran.ms);
    }
    runs.push(Math.max(...ms));
  }

  hub = await startHub(home);
  const row = await rowOf(hub, s.id);
  expect(readsUnleased(row), `the timed calls were matched calls: the session's row reads "ran unleased": ${JSON.stringify(row ?? 'no row')}`).toBe(true);

  const shown = runs.map((x) => x.toFixed(2)).join(', ');
  const env = await machineProblem();
  if (env.why) ctx.skip(`INCONCLUSIVE: ${env.why}; the five runs' slowest calls read ${shown} ms`);
  const result = await judge(FAIL_OPEN_MS, runs, env.fingerprint);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${result.reason}; runs ${shown} ms`);
  expect(result.status, `a matched call with the hub stopped ends within ${FAIL_OPEN_MS} ms in each of five runs: ${result.reason ?? ''}; runs ${shown} ms`).toBe('PASS');
}, 300_000); // deadline: two hub starts and about 105 hook calls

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

  const before = await machineProblem();
  if (before.why) ctx.skip(`INCONCLUSIVE: ${before.why}`);
  const base = mergeBase();
  if ('why' in base) expect.fail(`BLOCKED: ${base.why}`);
  const old = baseHook(base.sha);
  const now = deepHook();

  for (let i = 0; i < 20; i++) { s.bash(MATCHED, now); s.bash(MATCHED, old); }
  const runs: number[] = [];
  const shownRuns: string[] = [];
  for (let r = 0; r < RUNS; r++) {
    const mine: number[] = [];
    const theirs: number[] = [];
    for (let i = 0; i < 100; i++) {
      if (i % 2) { mine.push(s.bash(MATCHED, now).ran.ms); theirs.push(s.bash(MATCHED, old).ran.ms); }
      else { theirs.push(s.bash(MATCHED, old).ran.ms); mine.push(s.bash(MATCHED, now).ran.ms); }
    }
    runs.push(Math.max(0, p95(mine) - p95(theirs)));
    shownRuns.push(`p95 ${p95(mine).toFixed(2)} vs ${p95(theirs).toFixed(2)} ms`);
  }
  const shown = `${shownRuns.join('; ')} (merge base ${base.sha.slice(0, 12)}, by ${base.how})`;

  const after = await machineProblem();
  if (after.why) ctx.skip(`INCONCLUSIVE: ${after.why}; ${shown}`);
  const result = await judge(MATCHING_MS, runs, after.fingerprint);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${result.reason}; ${shown}`);
  expect(result.status, `matching adds under ${MATCHING_MS} ms at p95 in each of five runs: ${result.reason ?? ''}; ${shown}`).toBe('PASS');
}, 900_000); // deadline: a deep-hook build at the merge base plus 1,040 hook calls
