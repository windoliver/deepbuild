import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';

const ID = '#417.4d3fe9a9';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const BENCHMARK = join(REPO, 'scripts', 'benchmark.mjs');
const CANVAS_JUDGE = join(REPO, 'benchmarks', 'canvas-judge.mjs');
const LOOKS_DIR = join(REPO, 'crates', 'deep-canvas-marks', 'looks');
const FILM = JSON.parse(readFileSync(join(HERE, 'fixtures', 'film.json'), 'utf8')) as Json;
const SWITCH_LIMIT_MS = 100;
const SWITCH_EVERY = 10;
const WARM_FRAMES = 30;
const TIMED_FRAMES = 300;
const RUNS = 5;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type Fingerprint = Record<string, Json>;
type Verdict = { status: string; limit: number; runs: number[]; reason?: string };
type Judged = { name: string; verdict: Verdict; unloaded: Verdict };
type Benchmark = {
  fingerprint(): Fingerprint;
  references: { model: string; chip: string; memoryBytes: number }[];
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
};

const benchmark = async (): Promise<Benchmark> => (await import(BENCHMARK)) as Benchmark;
const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: Json | undefined, what: string): JsonObject => {
  expect(isObject(v), `${what} is an object: ${JSON.stringify(v)?.slice(0, 800)}`).toBe(true);
  return v as JsonObject;
};
const arr = (v: Json | undefined, what: string): Json[] => {
  expect(Array.isArray(v), `${what} is a list: ${JSON.stringify(v)?.slice(0, 800)}`).toBe(true);
  return v as Json[];
};
const num = (v: Json | undefined, what: string): number => {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number: ${JSON.stringify(v)}`).toBe(true);
  return v as number;
};
const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(0.95 * xs.length) - 1)]!;

const SHIPPED = readdirSync(LOOKS_DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => String((JSON.parse(readFileSync(join(LOOKS_DIR, f), 'utf8')) as JsonObject)['id']));

function everyPair(ids: string[]): string[] {
  const used = new Set<string>();
  const walk: string[] = [];
  const visit = (from: string): void => {
    for (const to of ids) {
      if (to !== from && !used.has(`${from}>${to}`)) {
        used.add(`${from}>${to}`);
        visit(to);
      }
    }
    walk.push(from);
  };
  visit(ids[0]!);
  return walk.reverse();
}

function fitReason(machine: Fingerprint, references: Benchmark['references']): string {
  const off: string[] = [];
  if (!references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes)) {
    off.push(`model ${JSON.stringify(machine['model'])}, chip ${JSON.stringify(machine['chip'])}, memory ${JSON.stringify(machine['memoryBytes'])} is none of the reference Macs`);
  }
  if (machine['power'] !== 'ac') off.push(`power is ${JSON.stringify(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) off.push(`Low Power Mode is ${JSON.stringify(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') off.push(`thermal state is ${JSON.stringify(machine['thermalState'])}`);
  if (!machine['macosBuild']) off.push('the macOS build is missing');
  return off.join('; ');
}

async function fitMachine(ctx: TestContext): Promise<Fingerprint> {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the budgets are timed on a reference Mac; this is ${process.platform}`);
  const b = await benchmark();
  const machine = b.fingerprint();
  const why = fitReason(machine, b.references);
  if (why) ctx.skip(`INCONCLUSIVE: not a fit reference Mac: ${why}`);
  return machine;
}

let built: Promise<string> | null = null;
let binDir = '';
afterAll(() => {
  if (binDir) rmSync(binDir, { recursive: true, force: true });
});

function releaseGpu(): Promise<string> {
  built ??= (async () => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', RUSTC_WRAPPER: '' };
    const args = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
    // deadline: a release build of deep-gpu, inside the lane's 20-minute cap for the whole file
    const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
    if (r.error) throw Error(`cargo ${args.join(' ')}: ${r.error.message}`);
    if (r.status !== 0) throw Error(`cargo ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-4000)}`);
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    binDir = mkdtempSync(join(tmpdir(), 'deep-417-redraft-bin-'));
    copyFileSync(join(target, 'release', 'deep-gpu'), join(binDir, 'deep-gpu'));
    return join(binDir, 'deep-gpu');
  })();
  return built;
}

function runGpu(bin: string, calls: JsonObject[]): JsonObject[] {
  const out = mkdtempSync(join(tmpdir(), 'deep-417-redraft-out-'));
  try {
    // deadline: one fresh deep-gpu process playing the films of one run
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
    if (r.error) throw Error(`deep-gpu run: ${r.error.message}`);
    expect(r.status, `deep-gpu run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
    const answer = obj(JSON.parse(lines.at(-1) ?? 'null') as Json, 'deep-gpu run: its answer');
    expect(answer['ok'], `deep-gpu run accepted the calls: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
    const replies = arr(answer['replies'], 'deep-gpu run: replies').map((x, k) => obj(x, `reply ${k + 1}`));
    expect(replies.length, 'one reply per call').toBe(calls.length);
    replies.forEach((reply, k) => expect(reply['code'], `reply ${k + 1} was answered, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBeUndefined());
    return replies;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

async function timedRuns<T>(once: () => T): Promise<{ runs: T[]; idle: (number | null)[] }> {
  const b = await benchmark();
  once();
  const runs: T[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const mark = b.idleMark();
    runs.push(once());
    idle.push(b.idleSince(mark));
  }
  return { runs, idle };
}

function judge(machine: Fingerprint, idle: (number | null)[], judgments: { name: string; limit: number; runs: number[] }[]): { verdicts: Judged[]; loads: Json; cores: number } {
  const script = [
    "import os from 'node:os';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const input = JSON.parse(process.argv[1]);',
    'const cores = Math.max(os.cpus().length, os.availableParallelism());',
    'const planted = 2 * cores + 1;',
    'os.loadavg = () => [planted, planted, planted];',
    'syncBuiltinESMExports();',
    'const b = await import(input.benchmark);',
    'const loads = input.judgments.length ? input.judgments[0].runs.map(() => ({ start: os.loadavg()[0], end: os.loadavg()[0] })) : [];',
    'const verdicts = input.judgments.map(({ name, limit, runs }) => ({ name, verdict: b.judgeLimit({ limit, runs, fingerprint: input.machine, loads, idle: input.idle }), unloaded: b.judgeLimit({ limit, runs: runs.map(() => 0), fingerprint: input.machine, loads, idle: input.idle }) }));',
    'process.stdout.write(JSON.stringify({ verdicts, loads, cores }));',
  ].join('\n');
  const input = JSON.stringify({ benchmark: BENCHMARK, machine, idle, judgments });
  // deadline: the judge reads no machine state but the cores; it answers in well under a second
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script, input], { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
  expect(r.status, `the judge ran: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  return JSON.parse(r.stdout) as { verdicts: Judged[]; loads: Json; cores: number };
}

function settle(ctx: TestContext, idle: (number | null)[], judged: { verdicts: Judged[]; loads: Json; cores: number }): void {
  const lines = judged.verdicts.map(({ name, verdict }) => `${name}: ${verdict.status} ${verdict.runs.map((r) => r.toFixed(3)).join(', ')} against ${verdict.limit}${verdict.reason ? ` (${verdict.reason})` : ''}`);
  const context = `idle cores per run (thousandths) ${JSON.stringify(idle)}, planted one-minute loads ${JSON.stringify(judged.loads)} on ${judged.cores} cores`;
  for (const line of lines) console.log(`${ID} ${line}; ${context}`);
  const blocked = judged.verdicts.filter(({ verdict }) => verdict.status === 'BLOCKED');
  if (blocked.length) throw Error(`BLOCKED: ${blocked.map(({ name, verdict }) => `${name}: ${verdict.reason}`).join('; ')}`);
  const unloaded = idle.every((cores) => typeof cores === 'number' && cores >= 1000);
  const misread = judged.verdicts.filter((v) => v.unloaded.status !== 'PASS').map((v) => `${v.name}: five readings of 0 against ${v.unloaded.limit} read ${v.unloaded.status} (${v.unloaded.reason ?? ''})`);
  if (unloaded) expect(misread, `on a fit reference Mac with every run leaving a core or more idle the judge passes five readings of 0, so it read something other than the cores; ${context}`).toEqual([]);
  const failed = judged.verdicts.filter(({ verdict }) => verdict.status === 'FAIL').map(({ name, verdict }) => `${name}: ${verdict.reason}`);
  expect(failed, `FAIL: over budget; ${context}`).toEqual([]);
  const open = judged.verdicts.filter(({ verdict }) => verdict.status !== 'PASS');
  if (!open.length) return;
  const shown = open.map(({ name, verdict }) => `${name}: ${verdict.status} ${verdict.runs.map((r) => r.toFixed(3)).join(', ')} against ${verdict.limit} (${verdict.reason ?? ''})`).join('; ');
  ctx.skip(`INCONCLUSIVE ${shown}; ${context}`);
}

type LookFrames = Record<string, { gpu: number; cpu: number }>;
let measuredFrames: Promise<{ runs: LookFrames[]; idle: (number | null)[] }> | null = null;

function lookFrames(): Promise<{ runs: LookFrames[]; idle: (number | null)[] }> {
  measuredFrames ??= (async () => {
    const bin = await releaseGpu();
    const frames = WARM_FRAMES + TIMED_FRAMES;
    return timedRuns(() => {
      const replies = runGpu(bin, SHIPPED.map((look) => ({ call: 'film2d', doc: FILM, look, frames })));
      return Object.fromEntries(SHIPPED.map((look, k) => {
        const listed = arr(replies[k]!['frames'], `${look}: frames`).map((f, n) => obj(f, `${look} frame ${n}`));
        expect(listed.length, `${look} played every frame asked for`).toBe(frames);
        const timed = listed.slice(WARM_FRAMES);
        const gpu = timed.map((f, n) => num(f['gpu_ms'], `${look} frame ${n}: gpu_ms`));
        const cpu = timed.map((f, n) => num(f['cpu_ms'], `${look} frame ${n}: cpu_ms`));
        expect(gpu.every((ms) => ms > 0) && cpu.every((ms) => ms > 0), `${look}: every timed frame took GPU and CPU time, so it was drawn`).toBe(true);
        return [look, { gpu: p95(gpu), cpu: p95(cpu) }];
      })) as LookFrames;
    });
  })();
  return measuredFrames;
}

async function classLimits(): Promise<{ gpu_ms: number; cpu_ms: number; name: string }> {
  const name = String(obj(obj(FILM, 'the fixture film')['budget'], 'the fixture film: budget')['class']);
  const { CLASS_LIMITS } = (await import(CANVAS_JUDGE)) as { CLASS_LIMITS: Record<string, { gpu_ms: number | null; cpu_ms: number | null }> };
  const limits = CLASS_LIMITS[name];
  expect(typeof limits?.gpu_ms === 'number' && typeof limits?.cpu_ms === 'number', `the ${name} class has frame limits: ${JSON.stringify(limits)}`).toBe(true);
  return { gpu_ms: limits!.gpu_ms!, cpu_ms: limits!.cpu_ms!, name };
}

describe(`${ID} looks: switching under 100 ms, and every look within the canvas frame budget on its fixture film`, () => {
  it(`${ID} switching between every ordered pair of shipped looks takes under 100 ms, request to the new look's first frame shown, in five runs`, async (ctx) => {
    const machine = await fitMachine(ctx);
    const bin = await releaseGpu();
    const walk = everyPair(SHIPPED);
    const events = walk.slice(1).map((look, k) => ({ frame: SWITCH_EVERY * (k + 1), look }));
    const { runs, idle } = await timedRuns(() => {
      const [reply] = runGpu(bin, [{ call: 'film2d', doc: FILM, look: walk[0]!, frames: SWITCH_EVERY * walk.length, events }]);
      const switches = arr(reply!['switches'], 'film2d: switches').map((s, k) => obj(s, `switch ${k + 1}`));
      expect(switches.length, `film2d timed every switch of ${walk.join(' > ')}`).toBe(events.length);
      const grounds = switches.map((s) => String(s['ground']));
      grounds.forEach((ground, k) => {
        if (k > 0) expect(ground, `switch ${k + 1}, ${walk[k]} to ${walk[k + 1]}, shows the new look's ground, not ${walk[k]}'s`).not.toBe(grounds[k - 1]);
      });
      expect(new Set(grounds).size, `the switches show ${SHIPPED.length} different grounds: ${grounds.join(', ')}`).toBe(SHIPPED.length);
      return Math.max(...switches.map((s, k) => num(s['ms'], `switch ${k + 1}: ms`)));
    });
    console.log(`${ID} slowest switch per run (ms): ${runs.map((ms) => ms.toFixed(3)).join(', ')}`);
    settle(ctx, idle, judge(machine, idle, [{ name: 'the slowest look switch of each run (ms)', limit: SWITCH_LIMIT_MS, runs }]));
    // deadline: the release build, a warm-up run and five runs of twelve switches, inside the lane's 20-minute cap
  }, 1_080_000);

  for (const look of SHIPPED) {
    it(`${ID} ${look} plays its fixture film within the canvas frame budget of the film's class, p95 GPU and CPU per frame, in five runs`, async (ctx) => {
      const machine = await fitMachine(ctx);
      const limits = await classLimits();
      const { runs, idle } = await lookFrames();
      settle(ctx, idle, judge(machine, idle, [
        { name: `${look}: p95 GPU ms a frame, ${limits.name} class`, limit: limits.gpu_ms, runs: runs.map((r) => r[look]!.gpu) },
        { name: `${look}: p95 CPU ms a frame, ${limits.name} class`, limit: limits.cpu_ms, runs: runs.map((r) => r[look]!.cpu) },
      ]));
      // deadline: the release build and six runs of every look's 330 frames, measured once for all the looks
    }, 1_080_000);
  }
});
