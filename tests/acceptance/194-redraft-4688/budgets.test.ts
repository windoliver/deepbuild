import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

const ID = '#194.60b4ab87';
const TASK = 'catalog-budgets';
const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const pin = pathToFileURL(join(root, 'tests/acceptance/194-redraft-4688/pin-load.mjs')).href;
const cores = cpus().length;
const PINNED = cores + 7.25;
const TIMED = { pack_10000_rows_ms: 1000, reach_5000_recipes_ms: 200, economy_5000_recipes_ms: 200 } as const;
const TARGETS = { ...TIMED, idle_work: 0 };
// deadline: the release builds, the warm-up and the five measured runs of the bench, and the judging, held under the lane's 18 minutes
const BOUND = 16 * 60_000;

interface Load { start: number; end: number }
interface Verdict { status: string; limit?: number; runs?: number[]; reason?: string }
type JudgeLimit = (args: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: number[] }) => Verdict;
type Row = Record<string, unknown>;
interface Mark { at: number; ticks: unknown }
interface Judge { judgeLimit: JudgeLimit; idleMark(): Mark; idleSince(mark: Mark): number | null }

const num = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN);
const rowOf = (value: unknown): Row => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {});

async function pinnedJudge(): Promise<Judge> {
  process.env['DEEP_194_PINNED_LOAD'] = String(PINNED);
  await import(pin);
  return (await import(pathToFileURL(join(root, 'scripts/benchmark.mjs')).href)) as Judge;
}

async function budgetTask(): Promise<Row> {
  const { budgetsText } = (await import(pathToFileURL(join(root, 'scripts/budget-tasks.mjs')).href)) as { budgetsText(file: string): string };
  const { tasks } = JSON.parse(budgetsText(join(root, 'benchmarks/budgets.json'))) as { tasks: Row[] };
  const task = tasks.find((entry) => entry['id'] === TASK);
  expect(task, `benchmarks/budgets.json holds the task ${TASK}, the local preflight's budgets for the catalog`).toBeDefined();
  return task!;
}

function measured(command: string[], until: number): Row {
  expect(command[0], `${TASK} runs under node`).toBe('node');
  const args = ['--import', pin, ...command.slice(1)];
  const env = { ...process.env, DEEP_194_PINNED_LOAD: String(PINNED) };
  // deadline: the release builds of deep-catalog and deep-logic and six runs of the bench end well inside 15 minutes together on a reference Mac
  const result = spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8', timeout: Math.max(1, until - Date.now()), killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 });
  const shown = `node ${args.join(' ')}: exit ${result.status}${result.signal ? ` (${result.signal})` : ''}${result.error ? ` (${result.error.message})` : ''}\nstderr:\n${(result.stderr ?? '').slice(-3000)}`;
  expect(result.error, shown).toBeUndefined();
  expect(result.status, shown).toBe(0);
  const line = (result.stdout ?? '').split('\n').filter((candidate) => candidate.trim().startsWith('{')).at(-1);
  expect(line, `${shown}\nthe bench prints its report as its last JSON line`).toBeDefined();
  return rowOf(JSON.parse(line!));
}

it('#194.60b4ab87 the catalog budgets in the local preflight: packing 10,000 rows of 20 columns under 1 s, catalog.reach and catalog.economy over 5,000 recipes each under 200 ms, judged by judgeLimit on each run\'s idle cores with the load pinned above the cores, and no work per frame for a piece that names a catalog', async (ctx) => {
  const { judgeLimit, idleMark, idleSince } = await pinnedJudge();
  const task = await budgetTask();
  expect(task['targets'], `${TASK} holds the issue's budgets`).toEqual(TARGETS);
  expect(task['criteria'], `${TASK} names ${ID}`).toContain(ID);
  const command = Array.isArray(task['command']) ? task['command'].map(String) : [];
  const until = Date.now() + 15 * 60_000;

  const warmed = measured(command, until);
  expect(warmed['task'], 'the report names its task').toBe(TASK);
  const fingerprint = rowOf(warmed['fingerprint']);
  expect(rowOf(fingerprint['build'])['profile'], 'the timed binaries are a release build').toBe('release');

  const measures = [0, 1, 2, 3, 4].map(() => {
    const mark = idleMark();
    const report = measured(command, until);
    const idle = idleSince(mark);
    expect(report['task'], 'the report names its task').toBe(TASK);
    expect(rowOf(rowOf(report['fingerprint'])['build'])['profile'], 'the timed binaries are a release build').toBe('release');
    const inner = (Array.isArray(report['runs']) ? report['runs'] : []).map(rowOf);
    expect(inner.length, 'five runs after a warm-up in each run of the bench').toBe(5);
    return { inner, idle: num(idle) };
  });
  const runs = measures.map(({ inner }) => inner);

  const loads: Load[] = runs.map((inner) => ({ start: num(inner[0]!['loadStart']), end: num(inner[4]!['loadEnd']) }));
  expect(runs.map((inner) => inner.map((run) => ({ start: num(run['loadStart']), end: num(run['loadEnd']) }))), `each run's one-minute load at its start and end is the one planted above this machine's ${cores} cores`).toEqual(runs.map((inner) => inner.map(() => ({ start: PINNED, end: PINNED }))));
  const idle = measures.map((measure) => measure.idle);

  expect(runs.map((inner) => inner.map((run) => run['idle_work'])), 'a logic item naming the clean kit catalog spends the same fuel at every one of 600 steps as the same item naming none, in each run').toEqual(runs.map((inner) => inner.map(() => 0)));

  const verdicts = Object.entries(TIMED).map(([name, limit]) => {
    const all = runs.map((inner) => inner.map((run) => num(run[name])));
    expect(all.flat().every((value) => Number.isFinite(value) && value > 0), `${name} is a time in each run: ${JSON.stringify(all)}`).toBe(true);
    const values = all.map((inner) => Math.max(...inner));
    return { name, limit, values, verdict: judgeLimit({ limit, runs: values, fingerprint, loads, idle }) };
  });
  const said = verdicts.map(({ name, limit, values, verdict }) => `${name}: ${verdict.status} on ${values.map((value) => value.toFixed(3)).join(', ')} ms against ${limit} (the slowest of each bench run's five), idle ${JSON.stringify(idle)} thousandths of a core, load pinned at ${PINNED}${verdict.reason ? ` (${verdict.reason})` : ''}`).join('\n');
  console.log(said);
  for (const { name, verdict } of verdicts) expect(verdict.status, `FAIL: ${name} is over its budget\n${said}`).not.toBe('FAIL');
  for (const { name, verdict } of verdicts) expect(['PASS', 'INCONCLUSIVE'], `${name} reads a verdict of a judged limit\n${said}`).toContain(verdict.status);
  const open = verdicts.filter(({ verdict }) => verdict.status !== 'PASS');
  if (!open.length) return;

  const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000 * cores) });
  const spare = idle.every((reading) => Number.isFinite(reading) && reading >= 1000);
  if (fit.status === 'PASS' && spare) {
    expect(open.map(({ name, verdict }) => `${name}: ${verdict.reason}`), `on a fit reference Mac with a core or more idle over every run, each budget reads PASS or FAIL whatever the load\n${said}`).toEqual([]);
  }
  ctx.skip(`INCONCLUSIVE: ${fit.status !== 'PASS' ? `this machine can't judge a budget: ${fit.reason}` : `a run left under one core idle: ${JSON.stringify(idle)}`}\n${said}`);
}, BOUND);
