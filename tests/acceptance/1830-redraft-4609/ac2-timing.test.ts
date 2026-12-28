import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type TestContext } from 'vitest';
import { benchmarkUrl, lanes, root, scratch, show, twins } from './helpers.ts';

const ORIGINAL = 'tests/acceptance/311/redraft-ac12/';
const ORIGINAL_FILE = `${ORIGINAL}budgets.test.ts`;
const cores = availableParallelism();
const WEREN_T_READ = /cores (?:weren't|were not) read/;

interface Judged {
  input: { limit: number; runs: number[]; loads?: Array<{ start: number; end: number }>; idle?: unknown };
  runs: number[];
  result: { status: string; reason?: string };
}

function newestRedraft(redrafted: Record<string, string>): string {
  let folder = redrafted[ORIGINAL_FILE]!;
  for (const seen = new Set<string>(); folder && !seen.has(folder);) {
    seen.add(folder);
    const next = Object.entries(redrafted).find(([path]) => path.startsWith(folder))?.[1];
    if (!next || !existsSync(join(root, next))) break;
    folder = next;
  }
  return folder;
}

function planted(folder: string, plant: { over?: boolean; load?: number; idle?: number } = {}) {
  const directory = scratch();
  const log = join(directory, 'judged.jsonl');
  const report = join(directory, 'report.json');
  const imports = [join(twins, 'judge-plant/register.mjs'), ...(plant.load === undefined ? [] : [join(twins, 'counters.mjs')])];
  const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && !key.startsWith('PLANT_')));
  env.NODE_OPTIONS = [process.env.NODE_OPTIONS ?? '', ...imports.map((file) => `--import=${pathToFileURL(file).href}`)].join(' ').trim();
  env.JUDGE_PLANT_LOG = log;
  if (plant.over) env.JUDGE_PLANT_OVER = '1';
  if (plant.load !== undefined) env.PLANT_LOAD = String(plant.load);
  if (plant.idle !== undefined) env.PLANT_IDLE = String(plant.idle);
  const result = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', '--root', root, '--config', join(twins, 'judge-plant/vitest.config.mjs'),
    '--no-file-parallelism', '--testTimeout=3600000', '--reporter=json', `--outputFile=${report}`, folder], { cwd: root, env, encoding: 'utf8', timeout: 4 * 3_600_000, maxBuffer: 256 * 1024 * 1024 });
  const judged: Judged[] = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
  const tests: { numPassedTests: number; numFailedTests: number; numPendingTests: number } | null = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : null;
  return { result, judged, tests, output: `${show(result)}\njudged:\n${judged.map((call) => JSON.stringify(call)).join('\n')}` };
}

function busyTicks() {
  return cpus().map(({ times }) => ({ busy: times.user + times.nice + times.sys + times.irq, all: times.user + times.nice + times.sys + times.irq + times.idle }));
}

function coresIdleOverOneSecond(): number {
  const first = busyTicks();
  spawnSync('sleep', ['1']);
  const busy = busyTicks().reduce((sum, now, k) => sum + (now.all > first[k]!.all ? (now.busy - first[k]!.busy) / (now.all - first[k]!.all) : 0), 0);
  return Math.round(1000 * (first.length - busy));
}

async function fit(): Promise<{ status: string; reason?: string }> {
  const { fingerprint, judgeLimit } = await import(benchmarkUrl);
  const idle = coresIdleOverOneSecond();
  if (!(idle >= 1000)) return { status: 'INCONCLUSIVE', reason: `${idle} thousandths of a core idle over one second, under one core` };
  return judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: fingerprint(), loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: 5 }, () => idle) });
}

function idleOf(input: Judged['input']): number[] {
  return Array.isArray(input.idle) ? input.idle : [];
}

function givesIdle(run: ReturnType<typeof planted>, what: string): void {
  expect(run.judged.length, `the redraft calls judgeLimit where the planted judge sees it, ${what}:\n${run.output}`).toBeGreaterThan(0);
  for (const { input } of run.judged) {
    expect(idleOf(input).length, `each call gives one idle reading per run, ${what}:\n${run.output}`).toBe(input.runs.length);
    for (const idle of idleOf(input)) expect(Number.isFinite(idle) && idle >= 0, `each idle is the cores' worth of time the machine left idle over the run, in thousandths of a core, ${what}:\n${run.output}`).toBe(true);
  }
}

function skipsWhenBusy(ctx: TestContext, run: ReturnType<typeof planted>, what: string): void {
  givesIdle(run, what);
  const busy = run.judged.find(({ input }) => idleOf(input).some((idle) => idle < 1000));
  if (busy) ctx.skip(`INCONCLUSIVE: under one core was left idle over a run ${what}: ${JSON.stringify(busy.input.idle)}`);
  const off = run.judged.find(({ result }) => result.status === 'INCONCLUSIVE' && /reference Macs/.test(result.reason ?? ''));
  if (off) ctx.skip(`INCONCLUSIVE: the machine left fit ${what}: ${off.result.reason}`);
}

test('AC2 #1830.c69ecf39 on a fit reference Mac, #311\'s redrafted AC12 reads PASS with runs inside its limit and FAIL with runs over it whatever the load, INCONCLUSIVE with half a core idle, naming the run and its idle, and the original reads INCONCLUSIVE, saying the cores weren\'t read', async (ctx) => {
  const { redrafted } = await lanes();
  const redraft = newestRedraft(redrafted);
  expect(redraft && existsSync(join(root, redraft)), `${redraft} is missing: #311's AC12 has no blind redraft`).toBe(true);
  const now = await fit();
  if (now.status !== 'PASS') ctx.skip(`INCONCLUSIVE: this test runs only on a fit reference Mac with a core or more idle: ${now.reason}`);

  const short = planted(redraft, { load: 0.5, idle: 0.5 });
  givesIdle(short, 'with half a core idle');
  for (const { input, result } of short.judged) {
    for (const idle of idleOf(input)) expect(idle, `each run's idle reads the planted half core:\n${short.output}`).toBeLessThan(1000);
    expect(result.status, short.output).toBe('INCONCLUSIVE');
    expect(result.reason, short.output).toMatch(/\brun \d\b/);
    expect(result.reason, short.output).toMatch(new RegExp(`\\b(?:${idleOf(input).map((idle) => `${idle}|${String(idle / 1000).replace('.', '\\.')}`).join('|')})\\b`));
  }

  const base = planted(ORIGINAL);
  expect(base.judged.length, `the original calls judgeLimit:\n${base.output}`).toBeGreaterThan(0);
  for (const { result } of base.judged) {
    expect(result.status, base.output).toBe('INCONCLUSIVE');
    expect(result.reason, base.output).toMatch(WEREN_T_READ);
  }

  const load = cores + 7.25;
  const over = planted(redraft, { over: true, load });
  skipsWhenBusy(ctx, over, `during the run over the limit at a planted load of ${load}`);
  expect(over.judged.map(({ result }) => result.status), over.output).toEqual(over.judged.map(() => 'FAIL'));
  expect(over.tests?.numFailedTests, `the suite reads FAIL:\n${over.output}`).toBeGreaterThan(0);
  expect(over.result.status, over.output).not.toBe(0);

  const inside = planted(redraft, { load });
  skipsWhenBusy(ctx, inside, `during the run inside the limit at a planted load of ${load}`);
  for (const { input } of inside.judged) for (const { start, end } of input.loads ?? []) expect([start, end], `the load given beside idle is the one-minute load, planted at ${load}:\n${inside.output}`).toEqual([load, load]);
  const outside = inside.judged.find(({ runs, input }) => runs.some((run) => run > input.limit));
  if (outside) ctx.skip(`INCONCLUSIVE: a run on this Mac was over its limit, so the PASS half can't be shown: ${JSON.stringify(outside)}`);
  expect(inside.judged.map(({ result }) => result.status), inside.output).toEqual(inside.judged.map(() => 'PASS'));
  expect(inside.tests?.numFailedTests, inside.output).toBe(0);
  expect(inside.tests?.numPassedTests, inside.output).toBeGreaterThan(0);
  expect(inside.tests?.numPendingTests, `no test of the redraft skipped:\n${inside.output}`).toBe(0);
  expect(inside.result.status, inside.output).toBe(0);
}, 16 * 3_600_000);
