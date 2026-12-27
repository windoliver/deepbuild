import { loadavg } from 'node:os';
import { expect, test } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { MIN, must, named, PLANT, Run, type Behavior } from './helpers.ts';

const ISSUES = Array.from({ length: 10 }, (_, i) => 100 + i);
const BUDGET_MS = 5;
const ROUNDS = 5;
const ROUND = 3 * MIN;
const SETTLED = 5 * MIN;
const SMALL_STEP = 3_000;

const tenLive = async (plant?: string): Promise<Run> => {
  const run = await Run.start({ plan: Object.fromEntries(ISSUES.map((n) => [n, ['still'] as Behavior[]])), atOnce: 'ten', probe: true, ...(plant ? { plant } : {}) });
  for (const n of ISSUES) await run.quiet(n);
  return run;
};
const meanPass = (run: Run, from: number, to: number): number => {
  const read = run.passes().filter((p) => p.at >= from && p.at <= to && !p.readForge).map((p) => p.ms);
  must(read.length > 0, `BLOCKED: no pass was read between ${from} and ${to}`);
  return read.reduce((sum, ms) => sum + ms, 0) / read.length;
};

async function added(checked: Run, unchecked: Run): Promise<ReturnType<typeof judgeLimit>> {
  await Promise.all([checked.awake(SETTLED), unchecked.awake(SETTLED)]);
  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: { start: number; end: number }[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const from = Date.now();
    await Promise.all([checked.awake(ROUND, undefined, SMALL_STEP), unchecked.awake(ROUND, undefined, SMALL_STEP)]);
    const to = Date.now();
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
    runs.push(Math.max(0, meanPass(checked, from, to) - meanPass(unchecked, from, to)));
  }
  for (const run of [checked, unchecked]) for (const n of ISSUES) must(run.ended(n).length === 0, `BLOCKED: ten attempts stay live while passes are read: ${run.attempts(n)}`);
  const judged = judgeLimit({ limit: BUDGET_MS, runs, fingerprint: fingerprint(), loads, idle });
  process.stdout.write(`the check adds ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms to a pass: ${judged.status}${judged.reason ? `, ${judged.reason}` : ''}\n`);
  return judged;
}

test(named(7), async (ctx) => {
  const checked = await tenLive();
  const unchecked = await tenLive(PLANT.noLimit);
  const right = await added(checked, unchecked);
  await checked.w.close();
  expect(right.status, `with 10 live attempts the check adds under ${BUDGET_MS} ms to a pass: ${JSON.stringify(right)}`).not.toBe('FAIL');
  if (right.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: ${right.reason}`);
  const slow = await tenLive(PLANT.readsInPass);
  const wrong = await added(slow, unchecked);
  expect(wrong.status, `the hub planted with ${PLANT.readsInPass} is no PASS: ${JSON.stringify(wrong)}`).not.toBe('PASS');
}, 90 * MIN);
