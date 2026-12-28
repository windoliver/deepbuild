import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const PIN = pathToFileURL(join(HERE, 'pin-load.mjs')).href;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const TIMED_FRAMES = 300;
const RUNS = 5;

interface Verdict { status: string; limit?: number; runs?: number[]; margin?: number; reason?: string }
interface Run { lens_gpu_ms: number; lens_cpu_ms: number; plain_gpu_ms: number; plain_cpu_ms: number; loadStart: number; loadEnd: number; idle: number | null }
interface Report { task: string; fingerprint: Record<string, unknown>; runs: Run[] }
interface Lens { replies: number; lensedFrames: number; lensedWithPass: number; plainFrames: number; plainWithPass: number }
interface Measured { report: Report; lens: Lens; fit: Verdict; planted: number; cores: number }
interface Judged { task: string; status: string; profile: string | null; targets: Record<string, Verdict>; reason?: string }
interface Reading { measured: Measured; judged: Judged }

const show = (value: unknown, n = 3000): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
const jsonLines = (text: string): unknown[] => text.split('\n').flatMap((line) => {
  try {
    return [JSON.parse(line) as unknown];
  } catch {
    return [];
  }
});

function node(args: string[], input: string | undefined, timeout: number): { status: number | null; stdout: string; stderr: string; error: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` };
  const run = spawnSync(process.execPath, ['--import', PIN, ...args], {
    cwd: ROOT, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, killSignal: 'SIGKILL',
    ...(input === undefined ? {} : { input }),
    // deadline: bounds a hung build, GPU or judge; the caller passes a bound well past the work's normal time
    timeout,
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', error: run.error ? run.error.message : '' };
}

function read(): Reading {
  // deadline: a release build of deep-gpu and six runs of 660 frames each, inside the folder's 18-minute wall time
  const measuring = node([join(HERE, 'measure.mjs')], undefined, 960_000);
  const told = `node measure.mjs exited ${measuring.status} ${measuring.error}\nstdout: ${measuring.stdout.slice(-3000)}\nstderr: ${measuring.stderr.slice(-4000)}`;
  expect(measuring.status, told).toBe(0);
  const line = jsonLines(measuring.stdout).find((value): value is { measured: Measured } => typeof value === 'object' && value !== null && 'measured' in value);
  expect(line, `measure.mjs printed its reading: ${told}`).toBeDefined();
  const measured = line!.measured;
  // deadline: the judge reads one report and prints one line, a second's work
  const judging = node([join(ROOT, 'benchmarks', 'canvas.mjs'), 'judge'], JSON.stringify({ current: measured.report, base: null }), 120_000);
  const judgeTold = `node benchmarks/canvas.mjs judge exited ${judging.status} ${judging.error}\nstdout: ${judging.stdout.slice(-3000)}\nstderr: ${judging.stderr.slice(-3000)}`;
  expect(judging.status, judgeTold).toBe(0);
  const judged = jsonLines(judging.stdout).find((value): value is Judged => typeof value === 'object' && value !== null && (value as Judged).task === 'canvas-reading-lens');
  expect(judged, `the judge printed a verdict for canvas-reading-lens: ${judgeTold}`).toBeDefined();
  return { measured, judged: judged! };
}

let cached: { reading: Reading } | { error: unknown } | null = null;
function reading(): Reading {
  if (cached === null) {
    try {
      cached = { reading: read() };
    } catch (error) {
      cached = { error };
    }
  }
  if ('error' in cached) throw cached.error;
  return cached.reading;
}

function lensOpened({ measured }: Reading): void {
  const { lens } = measured;
  const told = `frames reporting their passes, over ${lens.replies} deep-gpu answers: ${show(lens)}`;
  expect(lens.replies, `one warm-up run and five, each one deep-gpu answer: ${told}`).toBe(RUNS + 1);
  expect(lens.lensedFrames, `the side with the pointer over the lesson times its frames: ${told}`).toBeGreaterThanOrEqual((RUNS + 1) * TIMED_FRAMES);
  expect(lens.lensedWithPass, `the lens pass draws on every frame of the side with the pointer over a block, so its time is the lens's: ${told}`).toBe(lens.lensedFrames);
  expect(lens.plainFrames, `the side with no pointer times its frames: ${told}`).toBeGreaterThanOrEqual((RUNS + 1) * TIMED_FRAMES);
  expect(lens.plainWithPass, `the side with no pointer draws no lens: ${told}`).toBe(0);
}

function loadPinned({ measured }: Reading): void {
  const cores = cpus().length;
  expect(measured.planted, `the one-minute load the measuring process reads is planted above the ${cores} cores`).toBeGreaterThan(cores);
  for (const [k, run] of measured.report.runs.entries()) {
    expect([run.loadStart, run.loadEnd], `run ${k + 1} carries the planted load at its start and end: ${show(run)}`).toEqual([measured.planted, measured.planted]);
  }
}

function judgedTarget(ctx: TestContext, target: 'lens_gpu_ms' | 'lens_cpu_ms', limit: number): void {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the lens draws in the app's 3D renderer on macOS's Metal device and the budget is judged on a reference Mac; this is ${process.platform}`);
  const r = reading();
  lensOpened(r);
  loadPinned(r);
  const { measured, judged } = r;
  const verdict = judged.targets[target];
  const idle = measured.report.runs.map((run) => run.idle);
  const readings = measured.report.runs.map((run) => run[target]);
  const told = `${target}: five runs ${show(readings)} ms against ${limit} ms, cores idle over each run (thousandths) ${show(idle)}, one-minute loads planted at ${measured.planted} on ${measured.cores} cores; judge ${show(judged)}`;
  console.log(told);
  expect(verdict, `the judge holds ${target}: ${told}`).toBeDefined();
  expect(verdict!.limit, `the judge holds ${target} to the criterion's ${limit} ms: ${told}`).toBe(limit);
  expect(verdict!.status, told).not.toBe('FAIL');
  expect(['PASS', 'INCONCLUSIVE'], `a verdict that is neither PASS, FAIL nor INCONCLUSIVE is a failure: ${told}`).toContain(verdict!.status);
  if (verdict!.status === 'INCONCLUSIVE') {
    const everyRunHadACore = idle.every((cores) => typeof cores === 'number' && cores >= 1000);
    if (measured.fit.status === 'PASS' && everyRunHadACore) {
      expect(verdict!.status, `a fit reference Mac left a core or more idle over every run, so INCONCLUSIVE means the judge read the load: ${told}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE: ${measured.fit.status === 'PASS' ? 'a run left under one core idle' : `the machine can't judge now: ${measured.fit.reason ?? ''}`}; ${told}`);
  }
  expect(verdict!.status, told).toBe('PASS');
}

describe('#1184.87533a37 the reading lens and its card on the showpiece class, judged on each run\'s idle cores', () => {
  it('#1184.87533a37 the lens and its card add under 0.3 ms GPU a frame to the showpiece class on the reference Mac', (ctx) => {
    judgedTarget(ctx, 'lens_gpu_ms', 0.3);
  },
  // deadline: the release build and six runs, well inside the lane's 20-minute cap
  1_020_000);

  it('#1184.87533a37 the lens and its card add under 0.2 ms CPU a frame to the showpiece class on the reference Mac', (ctx) => {
    judgedTarget(ctx, 'lens_cpu_ms', 0.2);
  },
  // deadline: the release build and six runs, well inside the lane's 20-minute cap
  1_020_000);
});
