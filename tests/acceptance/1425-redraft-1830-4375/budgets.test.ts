import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type TestContext } from 'vitest';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const AC5 = '#1425.30ab78a9';
const PANELS = [
  '338-canvas', '338-cap20', '338-drop-folded', '338-hide-newest', '338-home', '338-line',
  '338-list-superseded', '338-needs-you', '338-sidebar', '338-tab', 'claude-code', 'codex',
] as const;
const TASK = 'panel-module-load';
const UPDATE_MS = 4;
const LOAD_MS = 1;
const RUNS = 5;
const WARMUP = 5;
const UPDATES = 20;
const BUILD_MS = 60 * 60_000;
const SUITE = 'acceptance_1425_redraft_4375';
const LOAD_PATH = `${AC5} the load path timed with the module check and without it, for each of the 12 panels`;

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface Run<T> { value: T; load: Load; idle: number | null }
interface Reading { panel: string; what: string; limit: number; runs: Run<number>[] }
interface Judged { status: Status; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: { model: string; chip: string; memoryBytes: number }[];
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
}
const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

function builtExecutable(args: string[], target: string): string {
  const shown = `cargo ${args.join(' ')} --locked`;
  const r = spawnSync('cargo', [...args, '--locked', '--message-format=json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: BUILD_MS });
  if (r.status !== 0) {
    const said = (r.stderr || String(r.error ?? '')).trim().split('\n');
    throw Error(`BLOCKED: ${shown} failed: ${(said.find((line) => line.startsWith('error')) ?? said.slice(-3).join(' | '))}`);
  }
  const executable = r.stdout.split('\n').filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as { reason?: string; target?: { name?: string }; executable?: string | null })
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === target && message.executable)?.executable;
  if (!executable) throw Error(`BLOCKED: ${shown} built no ${target} executable`);
  return executable;
}

function measured<T>(bench: Benchmark, work: () => T): Run<T> {
  const start = loadavg()[0]!;
  const mark = bench.idleMark();
  const value = work();
  const idle = bench.idleSince(mark);
  return { value, load: { start, end: loadavg()[0]! }, idle };
}

function slowestUpdateMs(report: unknown): number {
  const ns = (report as { updateNs?: unknown } | null)?.updateNs;
  if (!Array.isArray(ns) || ns.length !== UPDATES || ns.some((n) => typeof n !== 'number' || !(n > 0)))
    throw Error(`the bench's updateNs is ${JSON.stringify(ns ?? null)}, not ${UPDATES} times above zero`);
  return Math.max(...(ns as number[])) / 1e6;
}

function slowestOfOneBench(runtime: string, panel: string): number {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1425-4375-bench-'));
  const out = join(dir, 'bench.json');
  try {
    const args = ['bench', '--panel', join(REPO, 'crates/deep-app/panels', panel), '--panels', '1', '--warmup', String(WARMUP), '--updates', String(UPDATES), '--out', out];
    const r = spawnSync(runtime, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300_000 });
    if (r.status !== 0) throw Error(`deep-panel-runtime ${args.join(' ')} exited ${String(r.status ?? r.signal)}: ${(r.stderr ?? '').trim().slice(-800)}`);
    return slowestUpdateMs(JSON.parse(readFileSync(out, 'utf8')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function firstAddedMs(readings: unknown): Record<string, number> {
  const fiveRuns = (side: unknown): side is number[] => Array.isArray(side) && side.length === RUNS && side.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
  const added: Record<string, number> = {};
  const lacking: string[] = [];
  for (const panel of PANELS) {
    const reading = (readings as Record<string, { checkedMs?: unknown; uncheckedMs?: unknown }> | null)?.[panel];
    if (!reading || !fiveRuns(reading.checkedMs) || !fiveRuns(reading.uncheckedMs)) lacking.push(`${panel} (${JSON.stringify(reading ?? null)})`);
    else added[panel] = Math.max(0, reading.checkedMs[0]! - reading.uncheckedMs[0]!);
  }
  if (lacking.length) throw Error(`load.json lacks ${RUNS} checked and ${RUNS} unchecked loads for ${lacking.join(', ')}`);
  return added;
}

function loadPathOnce(suite: string): unknown {
  const out = mkdtempSync(join(tmpdir(), 'deep-1425-4375-load-'));
  try {
    const env: NodeJS.ProcessEnv = { ...process.env, DEEP_1425_OUT: out };
    delete env['DEEP_HUB_PLANT'];
    const r = spawnSync(suite, ['30ab78a9'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: BUILD_MS });
    const lines = (r.stdout ?? '').split('\n');
    if (lines.includes(`test ${LOAD_PATH} ... FAILED`)) {
      const block = (r.stdout ?? '').split(`---- ${LOAD_PATH} ----\n`)[1]?.split('\n\n')[0] ?? '';
      throw Error(/^BLOCKED/.test(block) ? block : `${SUITE} failed its load path test: ${block}`);
    }
    if (!lines.includes(`test ${LOAD_PATH} ... ok`)) throw Error(`BLOCKED: ${SUITE} didn't report "${LOAD_PATH}" (exit ${String(r.status ?? r.signal)}): ${(r.stdout ?? '').slice(-800)} ${(r.stderr ?? '').slice(-800)}`);
    return JSON.parse(readFileSync(join(out, 'load.json'), 'utf8'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function verdict(judgeLimit: Benchmark['judgeLimit'], machine: Machine, readings: Reading[], unread: string[]): { status: Status; shown: string } {
  const judged = readings.map(({ panel, what, limit, runs }) => {
    const result = judgeLimit({ limit, runs: runs.map((r) => r.value), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
    const loads = runs.map((r) => `${r.load.start.toFixed(2)}-${r.load.end.toFixed(2)}`).join(', ');
    const idle = runs.map((r) => (r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2))).join(', ');
    return { status: result.status, line: `${panel} ${what} (ms): ${runs.map((r) => r.value.toFixed(3)).join(', ')} against ${limit}, load at each run's start and end ${loads}, idle cores ${idle}: ${result.status}${result.reason ? ` (${result.reason})` : ''}` };
  });
  const statuses = judged.map((j) => j.status);
  const status: Status = statuses.includes('FAIL') ? 'FAIL'
    : unread.length || statuses.includes('BLOCKED') ? 'BLOCKED'
    : statuses.every((s) => s === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
  const shown = [`on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}`, ...judged.map((j) => j.line), ...unread.map((u) => `no update reading for ${u}`)].join('\n');
  return { status, shown };
}

test(`${AC5} the perf lane has the task ${TASK}, a #1425 first measurement, valid against the merge base's budgets, and it runs`, async () => {
  const { validateBudgets } = await benchmark();
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: { id: string; command: string[]; initialReason?: string }[] };
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
  const task = current.tasks.find((t) => t.id === TASK);
  expect(task, `benchmarks/budgets.json has a task ${TASK}`).toBeDefined();
  expect(String(task!.initialReason), `${TASK} says why, naming issue #1425`).toMatch(/#1425\b/);
  const [command, ...args] = task!.command;
  execFileSync(command === 'node' ? process.execPath : command!, args, { cwd: REPO, encoding: 'utf8', timeout: BUILD_MS });
}, BUILD_MS);

test(`${AC5} on a reference Mac, each of the 12 panels updates within 4 ms and the load check adds at most 1 ms to its load`, async (ctx: TestContext) => {
  const bench = await benchmark();
  const suite = builtExecutable(['test', '-p', 'deep-replica', '--test', SUITE, '--no-run'], SUITE);
  const runtime = builtExecutable(['build', '--release', '-p', 'deep-panel-runtime'], 'deep-panel-runtime');
  const loadPathRuns = Array.from({ length: RUNS }, () => measured(bench, () => firstAddedMs(loadPathOnce(suite))));
  const readings: Reading[] = [];
  const unread: string[] = [];
  for (const panel of PANELS) {
    try {
      readings.push({ panel, what: 'update', limit: UPDATE_MS, runs: Array.from({ length: RUNS }, () => measured(bench, () => slowestOfOneBench(runtime, panel))) });
    } catch (error) {
      unread.push(`${panel}: ${(error as Error).message}`);
    }
    readings.push({ panel, what: 'load check adds', limit: LOAD_MS, runs: loadPathRuns.map((r) => ({ ...r, value: r.value[panel]! })) });
  }
  const { status, shown } = verdict(bench.judgeLimit, bench.fingerprint(), readings, unread);
  console.log(`AC5 ${shown}`);
  expect(status, `FAIL ${shown}`).not.toBe('FAIL');
  if (status === 'BLOCKED') throw Error(`BLOCKED: ${shown}`);
  if (status !== 'PASS') ctx.skip(`INCONCLUSIVE ${shown}`);
}, 3 * BUILD_MS);

test(`${AC5} planted: on a fit reference Mac, five update runs over 4 ms read FAIL naming the panel, five within read PASS, and a panel with no reading reads BLOCKED`, async () => {
  const { judgeLimit, references } = await benchmark();
  const { model, chip, memoryBytes } = references[0]!;
  const fit: Machine = { model, chip, memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'planted' };
  const runsOf = (values: number[]): Run<number>[] => values.map((value) => ({ value, load: { start: 1, end: 1 }, idle: 8000 }));
  const over = verdict(judgeLimit, fit, [{ panel: '338-tab', what: 'update', limit: UPDATE_MS, runs: runsOf([8, 8.2, 8.1, 8.3, 8.4]) }], []);
  expect(over.status, over.shown).toBe('FAIL');
  expect(over.shown).toMatch(/^338-tab update .*: FAIL/m);
  const within = verdict(judgeLimit, fit, [{ panel: '338-tab', what: 'update', limit: UPDATE_MS, runs: runsOf([1, 1.1, 1.2, 1, 1.3]) }], []);
  expect(within.status, within.shown).toBe('PASS');
  const unread = verdict(judgeLimit, fit, [{ panel: '338-tab', what: 'update', limit: UPDATE_MS, runs: runsOf([1, 1.1, 1.2, 1, 1.3]) }], ['claude-code: deep-panel-runtime bench exited 1']);
  expect(unread.status, unread.shown).toBe('BLOCKED');
  expect(unread.shown).toMatch(/no update reading for claude-code/);
});

test(`${AC5} planted: a load.json missing a panel, or holding fewer than five runs for one, is refused naming the panel`, () => {
  const whole = Object.fromEntries(PANELS.map((panel) => [panel, { checkedMs: [0.6, 0.5, 0.5, 0.5, 0.5], uncheckedMs: [0.2, 0.2, 0.2, 0.2, 0.2] }]));
  expect(firstAddedMs(whole)['338-home']).toBeCloseTo(0.4, 9);
  const { codex: _gone, ...noCodex } = whole;
  expect(() => firstAddedMs(noCodex)).toThrow(/\bcodex\b/);
  expect(() => firstAddedMs({ ...whole, '338-home': { checkedMs: [0.5, 0.5, 0.5, 0.5], uncheckedMs: [0.2, 0.2, 0.2, 0.2, 0.2] } })).toThrow(/338-home/);
});
