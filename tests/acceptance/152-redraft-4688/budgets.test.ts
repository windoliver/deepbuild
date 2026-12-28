import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const ID = '#152.bf3ca25d';
const TASK = 'canvas-print';
const COMMAND = ['node', 'benchmarks/canvas.mjs', 'print'];
const LIMITS = { frame_gpu_p95_ms: 10, frame_cpu_p95_ms: 4, pack_check_ms: 1000 };
const SIZE = [1920, 1080];
const TIMED_FRAMES = 300;
const DIMS = ['2d', '3d'] as const;

interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Machine;
  references: Reference[];
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: number[] }): Verdict;
}
interface Judged { name: string; limit: number; runs: number[]; verdict: Verdict }

const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 400);
const obj = (v: unknown, what: string): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : blocked(`${what} is ${shown(v)}, not an object`));
const list = (v: unknown, what: string): unknown[] => (Array.isArray(v) ? v : blocked(`${what} is ${shown(v)}, not a list`));
const num = (v: unknown, what: string): number => (typeof v === 'number' && Number.isFinite(v) ? v : blocked(`${what} is ${shown(v)}, not a number`));
const p95 = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(0.95 * s.length) - 1)]!; };

function unfit(machine: Machine, references: Reference[]): string[] {
  const out: string[] = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes))
    out.push(`not a reference Mac: model ${shown(machine.model ?? null)}, chip ${shown(machine.chip ?? null)}, memory ${shown(machine.memoryBytes ?? null)}`);
  if (machine.power !== 'ac') out.push(`power is ${shown(machine.power ?? null)}, not mains`);
  if (machine.lowPowerMode !== false) out.push(`Low Power Mode is ${shown(machine.lowPowerMode ?? null)}`);
  if (machine.thermalState !== 'nominal') out.push(`thermal state is ${shown(machine.thermalState ?? null)}, not nominal`);
  if (!machine.macosBuild) out.push('the macOS build is missing');
  return out;
}

function printTask(): Record<string, unknown> {
  const budgets = obj(JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as unknown, 'benchmarks/budgets.json');
  const task = list(budgets['tasks'], 'benchmarks/budgets.json tasks').map((t, k) => obj(t, `task ${k + 1}`)).find((t) => t['id'] === TASK);
  expect(task, `FAIL: benchmarks/budgets.json has no ${TASK} task, so the perf lane doesn't compare the print@1 budgets with the merge base`).toBeDefined();
  return task ?? {};
}

function playPrint(): Record<string, unknown> {
  const args = ['--import', pathToFileURL(join(HERE, 'plant-load.mjs')).href, 'benchmarks/canvas.mjs', 'print'];
  const r = spawnSync(process.execPath, args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, killSignal: 'SIGKILL',
    timeout: 7_200_000, // deadline: two release builds when cold, then six runs of 28 plays of 330 frames at 1080p
  });
  if (r.error) blocked(`node ${args.join(' ')} didn't run to its end: ${r.error.message}`);
  if (r.status !== 0) blocked(`node ${args.join(' ')} exited ${String(r.status)}: ${(r.stderr ?? '').slice(-3000)}`);
  const last = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '').at(-1);
  let report: unknown = null;
  try { report = last === undefined ? null : JSON.parse(last); } catch { report = null; }
  return obj(report, `node benchmarks/canvas.mjs print's report, its last stdout line ${shown(last ?? null)}`);
}

function worstP95(entry: unknown, what: string, fixtures: Set<string>): { gpu: number; cpu: number } {
  const e = obj(entry, what);
  if (typeof e['fixture'] !== 'string') blocked(`${what} names no fixture`);
  fixtures.add(e['fixture'] as string);
  if (shown(e['size']) !== shown(SIZE)) blocked(`${what} is drawn at ${shown(e['size'])}, not ${shown(SIZE)}`);
  const frames = list(e['frames'], `${what} frames`).map((f, k) => obj(f, `${what} frame ${k + 1}`));
  if (frames.length !== TIMED_FRAMES) blocked(`${what} times ${frames.length} frames, not ${TIMED_FRAMES}`);
  const gpu = frames.map((f, k) => num(f['gpu_ms'], `${what} frame ${k + 1} gpu_ms`));
  const cpu = frames.map((f, k) => num(f['cpu_ms'], `${what} frame ${k + 1} cpu_ms`));
  if (gpu.some((g) => !(g > 0)) || cpu.some((c) => !(c > 0))) blocked(`${what} has a frame that took no GPU or CPU time, so it wasn't drawn`);
  return { gpu: p95(gpu), cpu: p95(cpu) };
}

describe(`${ID} print@1's budgets`, () => {
  it(`${ID} each print@1 look plays the 1080p test scene within the showpiece budget in 2D and 3D, and checking the pack's version takes under 1 s, five runs judged on their idle cores`, async (ctx) => {
    const { fingerprint, judgeLimit, references } = await benchmark();
    const task = printTask();
    expect(task['command'], `FAIL: ${TASK} runs ${shown(task['command'])}, not ${shown(COMMAND)}`).toEqual(COMMAND);
    expect(task['targets'], `FAIL: ${TASK}'s targets are ${shown(task['targets'])}, not the issue's ${shown(LIMITS)}`).toEqual(LIMITS);
    expect(typeof task['margin'], `FAIL: ${TASK} has no margin to compare with the merge base`).toBe('number');

    const before = unfit(fingerprint(), references);
    if (before.length) {
      console.log(`${ID} INCONCLUSIVE: not timed: ${before.join('; ')}`);
      ctx.skip(`INCONCLUSIVE: not a fit reference Mac: ${before.join('; ')}`);
      return;
    }

    const looks = Object.keys(obj(obj(JSON.parse(readFileSync(join(REPO, 'packs', 'print-1.0.0', 'pack.json'), 'utf8')) as unknown, 'pack.json')['looks'], 'pack.json looks'));
    if (looks.length !== 14) blocked(`packs/print-1.0.0/pack.json names ${looks.length} looks, not the issue's fourteen`);
    const report = playPrint();
    if (report['task'] !== TASK) blocked(`the report names task ${shown(report['task'])}, not ${TASK}`);
    const printed = obj(report['fingerprint'], 'the report fingerprint');
    if (obj(printed['build'], 'fingerprint.build')['profile'] !== 'release') blocked('the timed binaries are not a release build');
    const machine: Machine = printed;
    const runs = list(report['runs'], 'the report runs').map((r, k) => obj(r, `run ${k + 1}`));
    if (runs.length !== 5) blocked(`the report holds ${runs.length} runs, not five after a warm-up`);

    const cores = cpus().length;
    const loads: Load[] = runs.map((r, k) => ({ start: num(r['loadStart'], `run ${k + 1} loadStart`), end: num(r['loadEnd'], `run ${k + 1} loadEnd`) }));
    if (loads.some((l) => !(l.start > cores && l.end > cores))) blocked(`the planted load didn't reach the report: ${shown(loads)} on ${cores} cores`);
    const idle = runs.map((r, k) => (r['idle'] === null ? -1 : num(r['idle'], `run ${k + 1} idle`)));

    const fixtures = new Set<string>();
    const series: Record<string, number[]> = { '2d gpu': [], '2d cpu': [], '3d gpu': [], '3d cpu': [], check: [] };
    runs.forEach((r, k) => {
      const played = obj(r['looks'], `run ${k + 1} looks`);
      if (shown(Object.keys(played).sort()) !== shown([...looks].sort())) blocked(`run ${k + 1} plays ${shown(Object.keys(played))}, not every print@1 look ${shown(looks)}`);
      for (const dim of DIMS) {
        const worst = looks.map((look) => worstP95(obj(played[look], `run ${k + 1} ${look}`)[dim], `run ${k + 1} ${look} ${dim}`, fixtures));
        series[`${dim} gpu`]!.push(Math.max(...worst.map((w) => w.gpu)));
        series[`${dim} cpu`]!.push(Math.max(...worst.map((w) => w.cpu)));
      }
      series['check']!.push(num(r['pack_check_ms'], `run ${k + 1} pack_check_ms`));
      console.log(`${ID} run ${k + 1}: 2D worst p95 GPU ${series['2d gpu']!.at(-1)!.toFixed(3)} ms CPU ${series['2d cpu']!.at(-1)!.toFixed(3)} ms; 3D worst p95 GPU ${series['3d gpu']!.at(-1)!.toFixed(3)} ms CPU ${series['3d cpu']!.at(-1)!.toFixed(3)} ms; pack check ${series['check']!.at(-1)!.toFixed(1)} ms; idle ${idle[k]} thousandths of a core; load ${loads[k]!.start.toFixed(2)} at start, ${loads[k]!.end.toFixed(2)} at end, on ${cores} cores`);
    });
    if (fixtures.size !== 1) blocked(`the looks play ${fixtures.size} scenes, not one shared test scene: ${shown([...fixtures])}`);

    const judged: Judged[] = [
      { name: "2D worst look's p95 frame GPU (ms)", limit: LIMITS.frame_gpu_p95_ms, runs: series['2d gpu']! },
      { name: "2D worst look's p95 frame CPU (ms)", limit: LIMITS.frame_cpu_p95_ms, runs: series['2d cpu']! },
      { name: "3D worst look's p95 frame GPU (ms)", limit: LIMITS.frame_gpu_p95_ms, runs: series['3d gpu']! },
      { name: "3D worst look's p95 frame CPU (ms)", limit: LIMITS.frame_cpu_p95_ms, runs: series['3d cpu']! },
      { name: "print@1's pack check (ms)", limit: LIMITS.pack_check_ms, runs: series['check']! },
    ].map((j) => ({ ...j, verdict: judgeLimit({ limit: j.limit, runs: j.runs, fingerprint: machine, loads, idle: idle.map((i) => (i < 0 ? Number.NaN : i)) }) }));
    const lines = judged.map(({ name, limit, runs: r, verdict }) => `${ID} ${name}: ${verdict.status} ${r.map((x) => x.toFixed(3)).join(', ')} against ${limit}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    for (const line of lines) console.log(line);

    judged.forEach(({ verdict }, k) => { if (verdict.status === 'BLOCKED') blocked(lines[k]!); });
    judged.forEach(({ verdict }, k) => expect(verdict.status, `FAIL ${lines[k]}`).not.toBe('FAIL'));
    if (judged.every(({ verdict }) => verdict.status === 'PASS')) return;

    const after = unfit(machine, references);
    const short = idle.flatMap((i, k) => (i < 1000 ? [`run ${k + 1} left ${i < 0 ? 'unread' : i} thousandths of a core idle`] : []));
    if (after.length || short.length) {
      ctx.skip(`INCONCLUSIVE: ${[...after, ...short].join('; ')}; ${lines.filter((_, k) => judged[k]!.verdict.status !== 'PASS').join(' | ')}`);
      return;
    }
    judged.forEach(({ verdict }, k) => expect(verdict.status, `FAIL: INCONCLUSIVE on a fit reference Mac with every run at least one core idle (${shown(idle)}), so the judge read the planted load or the runs straddle the limit: ${lines[k]}`).toBe('PASS'));
  }, 7_500_000); // deadline: playPrint's 7,200,000 ms bound plus the budgets read and the judging
});
