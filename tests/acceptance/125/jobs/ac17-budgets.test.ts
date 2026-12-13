import { execFileSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inconclusive, referenceMacProblem } from '../../501/helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../../scripts/budget-tasks.mjs';
import { AC, REPO, TIMEOUT, failsNaming, none, openWorld, proof } from './helpers.ts';
import { fiftyMegabytes, judgePolls, timedRun, type Timed } from './judges.ts';

interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: { start: number; end: number }[] }): { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string };
}
const benchmark = () => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

describe(`${AC[17]} budgets: under 1 s of overhead beside the provider's time, polls no sooner than 5 s or Retry-After, a 50 MB result stored in under 2 s`, () => {
  it(`${AC[17]} the perf lane has a task whose reason names #125.19f0b411, and the budgets are valid against the merge base's`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; initialReason?: string; changeReason?: string }[] };
    expect(current.tasks.some((t) => /#125\.19f0b411\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`)), 'benchmarks/budgets.json has a task whose reason names #125.19f0b411').toBe(true);
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() }).trim();
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
  }, TIMEOUT);

  it(`${AC[17]} read at the provider, the tool polls first after its submit, then no sooner than Retry-After's 7 s, then no sooner than 5 s`, async () => {
    const failures = await judgePolls();
    proof('ac17-polls-right.json', failures);
    none(failures, 'the polls');
  }, TIMEOUT);

  it(`${AC[17]} the planted gen-polls-fast polls every second whatever Retry-After says`, async () => {
    const failures = await judgePolls('gen-polls-fast');
    proof('ac17-polls-planted.json', failures);
    failsNaming(failures, /where Retry-After said 7 s|sooner than 5 s/, 'gen-polls-fast');
  }, TIMEOUT);

  it(`${AC[17]} on the reference Mac, a mesh job of a 50 MB result adds under 1 s beside the provider's time and stores the result in under 2 s (five runs after a warm-up)`, async () => {
    const problem = await referenceMacProblem(false);
    if (problem) inconclusive(`the budget counts only on a reference Mac, so the runs aren't made here: ${problem}`);
    const w = await openWorld();
    const big = fiftyMegabytes();
    w.provider.script = () => ({ files: { glb: big } });
    const warm = await timedRun(w, 'a field of grass, warm-up');
    expect(warm.done, `the warm-up run is done: ${warm.text}`).toBe(true);
    const runs: Timed[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const start = loadavg()[0]!;
      const r = await timedRun(w, `a field of grass, run ${i + 1}`);
      loads.push({ start, end: loadavg()[0]! });
      expect(r.done, `run ${i + 1} is done: ${r.text}`).toBe(true);
      runs.push(r);
    }
    const { fingerprint, judgeLimit } = await benchmark();
    const machine = fingerprint();
    const overhead = judgeLimit({ limit: 1000, runs: runs.map((r) => r.wall - r.provider - r.downloads), fingerprint: machine, loads });
    const store = judgeLimit({ limit: 2000, runs: runs.map((r) => r.store), fingerprint: machine, loads });
    const reading = `overhead ${runs.map((r) => (r.wall - r.provider - r.downloads).toFixed(0)).join(', ')} ms against 1000 ms: ${overhead.status}${overhead.reason ? ` (${overhead.reason})` : ''}; storing ${runs.map((r) => r.store.toFixed(0)).join(', ')} ms against 2000 ms: ${store.status}${store.reason ? ` (${store.reason})` : ''}; on ${String(machine['model'])}`;
    console.log(`${AC[17]} ${reading}`);
    proof('ac17-timed.json', { runs, loads, machine, overhead, store });
    for (const result of [overhead, store]) {
      expect(result.status, reading).not.toBe('BLOCKED');
      expect(result.status, reading).not.toBe('FAIL');
    }
    if (overhead.status === 'INCONCLUSIVE' || store.status === 'INCONCLUSIVE') inconclusive(reading);
  }, TIMEOUT);
});
