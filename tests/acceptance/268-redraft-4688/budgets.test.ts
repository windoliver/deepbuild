import { spawnSync } from 'node:child_process';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it, type TestContext } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = '#268.b2dd7e77';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PRELOAD = pathToFileURL(fileURLToPath(new URL('./plant-load.mjs', import.meta.url))).href;
const TASK = 'canvas-water-shore';
const LIMIT_MS = 0.5;

type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: number[] }): Verdict;
}
interface Run { shore_lake_gpu_ms: number; bake_ms: number | null; loadStart: number; loadEnd: number; idle: number | null }
interface Report { task: string; fingerprint: Machine; runs: Run[] }

const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

function unfit(machine: Machine, references: Reference[]): string[] {
  const off: string[] = [];
  if (!references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes))
    off.push(`${String(machine['model'])} ${String(machine['chip'])} ${String(machine['memoryBytes'])} bytes is none of ${references.map((r) => r.name).join(', ')}`);
  if (machine['power'] !== 'ac') off.push(`power is ${String(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) off.push(`Low Power Mode is ${String(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') off.push(`thermal state is ${String(machine['thermalState'])}`);
  if (!machine['macosBuild']) off.push('the macOS build is missing');
  return off;
}

function plantedLoad(): () => void {
  const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
  const real = os.loadavg;
  const planted = 3 * cpus().length + 8;
  os.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  return () => {
    os.loadavg = real;
    syncBuiltinESMExports();
  };
}

it(`${ID} a 1080p lake half filling the frame with shore on adds under 0.5 ms of GPU beside its mirror's own pass, five runs judged by idle cores with the load planted above the cores, and the field's bake time is recorded as a reading`, async (ctx: TestContext) => {
  const { references, fingerprint, judgeLimit } = await benchmark();

  const task = (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Record<string, unknown>[] }).tasks.find((t) => t['id'] === TASK);
  expect(task, `benchmarks/budgets.json holds the perf lane's task ${TASK}`).toBeDefined();
  expect(task!['command'], `${TASK} runs the canvas bench's water-shore mode`).toEqual(['node', 'benchmarks/canvas.mjs', 'water-shore']);
  expect(task!['targets'], `${TASK} holds the issue's 0.5 ms`).toEqual({ shore_lake_gpu_ms: LIMIT_MS });
  expect(task!['margin'], `${TASK} is compared with the merge base at the lane's margin`).toBe(0.5);

  const before = unfit(fingerprint(), references);
  if (before.length) ctx.skip(`INCONCLUSIVE: not timed, this machine can't count a run: ${before.join('; ')}`);

  const cores = cpus().length;
  const bench = spawnSync(process.execPath, ['--import', PRELOAD, 'benchmarks/canvas.mjs', 'water-shore'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3_000_000 }); // deadline: a release deep-gpu build plus six runs of 900 frames at 1080p
  expect(bench.error, `node benchmarks/canvas.mjs water-shore: ${String(bench.error)}`).toBeUndefined();
  expect(bench.status, `node benchmarks/canvas.mjs water-shore exited ${String(bench.status)}: ${bench.stderr.slice(-3000)}`).toBe(0);
  const report = JSON.parse(bench.stdout.trim().split('\n').at(-1) ?? 'null') as Report;
  expect(report?.task, 'the bench reports the shore task').toBe(TASK);
  expect(report.runs, 'five runs after a warm-up').toHaveLength(5);

  const loads = report.runs.map((r) => ({ start: r.loadStart, end: r.loadEnd }));
  const idle = report.runs.map((r) => r.idle as number);
  expect(loads.every((l) => l.start > cores && l.end > cores), `the planted load reached the measuring process: ${JSON.stringify(loads)} against ${cores} cores`).toBe(true);

  const bakes = report.runs.map((r) => r.bake_ms);
  console.log(`${ID} reading: the shore field's bake time per run (ms): ${bakes.join(', ')}`);
  expect(bakes.every((b) => typeof b === 'number' && Number.isFinite(b) && b >= 0), `each run records the field's bake time: ${JSON.stringify(bakes)}`).toBe(true);

  const runs = report.runs.map((r) => r.shore_lake_gpu_ms);
  const restore = plantedLoad();
  let verdict: Verdict;
  try {
    verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: report.fingerprint, loads, idle });
  } finally {
    restore();
  }
  const shown = `${verdict.status}: shore lake GPU beside its mirror ${runs.map((r) => r.toFixed(4)).join(', ')} ms against ${LIMIT_MS}, idle ${JSON.stringify(idle)} thousandths of a core, planted load ${JSON.stringify(loads.map((l) => [l.start, l.end]))} on ${cores} cores${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  if (verdict.status === 'PASS') return;
  if (verdict.status === 'FAIL') expect.fail(`FAIL: ${shown}`);
  if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED: ${shown}`);
  const after = unfit(report.fingerprint, references);
  const loaded = idle.map((c, k) => (typeof c === 'number' && c >= 1000 ? '' : `run ${k + 1} idle ${String(c)}`)).filter(Boolean);
  if (after.length || loaded.length) ctx.skip(`INCONCLUSIVE: ${[...after, ...loaded].join('; ')}; ${shown}`);
  expect.fail(`the judge read the load: INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle; ${shown}`);
}, 3_600_000); // deadline: the bench's build and six runs, under the lane's hour
