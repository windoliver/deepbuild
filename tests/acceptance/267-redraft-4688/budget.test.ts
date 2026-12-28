import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const ID = '#267.4e877ceb';
const TASK = 'canvas-particle-landing';
const COMMAND = ['node', 'benchmarks/canvas.mjs', 'particle-landing'];
const TIME_MS = 4;
const STORAGE_BYTES = 128 * 2 ** 20;
const ONE_CORE = 1000;
const NEITHER = 'the five runs are neither';

type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Run { landing_operator_ms: number; landing_storage_bytes: number; map_bytes: number; loadStart: number; loadEnd: number; idle: number | null }

const benchmark = (): Promise<Benchmark> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Benchmark>;

function unfit(machine: Machine, references: Reference[]): string[] {
  const problems: string[] = [];
  if (!references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes)) {
    problems.push(`model ${String(machine['model'])}, chip ${String(machine['chip'])}, memory ${String(machine['memoryBytes'])} is none of the reference Macs`);
  }
  if (machine['power'] !== 'ac') problems.push(`power is ${String(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) problems.push(`Low Power Mode is ${String(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') problems.push(`thermal state is ${String(machine['thermalState'])}`);
  if (!machine['macosBuild']) problems.push('the macOS build is missing');
  return problems;
}

it(`${ID} 65,536 particles landing on the 94 × 62 m arena through five maps of two layers at 0.05 m stay within the showpiece's 4 ms of operator time and 128 MB of operator storage on the reference Mac, the map bytes and the landing time recorded`, async (ctx) => {
  const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Record<string, unknown>[] }).tasks;
  const task = tasks.find((t) => t['id'] === TASK);
  expect(task, `benchmarks/budgets.json holds the task ${TASK}, which the perf lane compares with the merge base`).toBeDefined();
  expect([task!['command'], task!['targets'], task!['criteria']], `${TASK} runs the landing bench and holds the criterion's 4 ms and 128 MB`).toEqual([
    COMMAND, { landing_operator_ms: TIME_MS, landing_storage_bytes: STORAGE_BYTES }, expect.arrayContaining([ID]),
  ]);

  const { references, fingerprint, judgeLimit } = await benchmark();
  const here = unfit(fingerprint(), references);
  if (here.length) return ctx.skip(`INCONCLUSIVE ${ID}: not a fit reference Mac, so nothing is timed: ${here.join('; ')}`);

  const cores = cpus().length;
  const pinned = 2 * cores + 1;
  const bench = spawnSync(process.execPath, ['--import', pathToFileURL(join(HERE, 'pin-load.mjs')).href, ...COMMAND.slice(1)], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, env: { ...process.env, PIN_267_LOAD: String(pinned) },
    timeout: 3_300_000, // deadline: a release build of deep-gpu and six runs of 300 frames each, well past their usual minutes
  });
  expect(bench.status, `${COMMAND.join(' ')} ran: ${bench.error?.message ?? ''} ${(bench.stderr ?? '').slice(-2000)}`).toBe(0);
  const report = JSON.parse(bench.stdout.trim().split('\n').at(-1)!) as { task: string; fingerprint: Machine; runs: Run[] };
  expect(report.task).toBe(TASK);
  const runs = report.runs;
  expect(runs.length, 'five runs after the warm-up one').toBe(5);
  for (const [k, r] of runs.entries()) {
    expect(Number.isFinite(r.landing_operator_ms) && r.landing_operator_ms > 0, `the bench recorded no landing time: run ${k + 1}'s landing_operator_ms, the p95 of its frames' effects.particles pass, read ${String(r.landing_operator_ms)}, so the particles pass that lands them was not timed; every run read ${runs.map((x) => String(x.landing_operator_ms)).join(', ')}`).toBe(true);
    expect([Number.isSafeInteger(r.landing_storage_bytes), Number.isSafeInteger(r.map_bytes) && r.map_bytes > 0 && r.map_bytes <= r.landing_storage_bytes], `run ${k + 1} reads its operator storage ${String(r.landing_storage_bytes)} and its maps' bytes ${String(r.map_bytes)} within it`).toEqual([true, true]);
    expect([r.loadStart, r.loadEnd], `run ${k + 1}'s one-minute load is the pinned ${pinned} on ${cores} cores`).toEqual([pinned, pinned]);
  }

  const ms = runs.map((r) => r.landing_operator_ms);
  const idle = runs.map((r) => r.idle);
  const loads = runs.map((r) => ({ start: r.loadStart, end: r.loadEnd }));
  const verdict = judgeLimit({ limit: TIME_MS, runs: ms, fingerprint: report.fingerprint, loads, idle });
  const line = `${ID} readings: map bytes ${runs.map((r) => r.map_bytes).join(', ')}; operator storage bytes ${runs.map((r) => r.landing_storage_bytes).join(', ')} against ${STORAGE_BYTES}; landing operator time p95 ms ${ms.map((v) => v.toFixed(4)).join(', ')} against ${TIME_MS}; idle thousandths of a core ${idle.join(', ')}; load pinned at ${pinned} on ${cores} cores: ${verdict.status} ${verdict.reason ?? ''}`;
  console.log(line);

  expect(runs.filter((r) => r.landing_storage_bytes > STORAGE_BYTES).length, `FAIL operator storage over the showpiece's ${STORAGE_BYTES} bytes: ${line}`).toBe(0);
  expect(verdict.status, `FAIL ${line}`).not.toBe('FAIL');
  expect(verdict.status, `the judge answered neither PASS nor INCONCLUSIVE: ${line}`).toMatch(/^(PASS|INCONCLUSIVE)$/);
  if (verdict.status === 'PASS') return;
  const unfitNow = unfit(report.fingerprint, references);
  const idleAll = idle.every((left) => typeof left === 'number' && Number.isFinite(left) && left >= ONE_CORE);
  const readLoad = !unfitNow.length && idleAll && !String(verdict.reason ?? '').startsWith(NEITHER);
  expect(readLoad, `the judge read the load: every run left a core or more idle on a fit reference Mac, yet it read INCONCLUSIVE: ${line}`).toBe(false);
  ctx.skip(`INCONCLUSIVE ${line}`);
}, 3_600_000); // deadline: the bench's 55-minute bound plus reading the budgets and judging
