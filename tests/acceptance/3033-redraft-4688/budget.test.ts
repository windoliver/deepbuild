import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { FOUR, FPS, FRAMES, REPO, SEA, SIZE, isObject, look, median, plateDoc, shown, type JsonObject, type JsonValue } from './stage.ts';

const ID = '#3033.49bf9e99';
const LIMIT_MS = 0.6;
const CORES = os.cpus().length;
const PINNED = 4 * Math.max(1, CORES) + 1;
const kernel = os as unknown as { loadavg: () => number[] };
kernel.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

// deadline: a cold release build of deep-gpu on a reference Mac
const BUILD_MS = 12 * 60_000;
// deadline: one deep-gpu process drawing 600 frames at 1080p, a few seconds on a reference Mac
const RUN_MS = 5 * 60_000;
// deadline: the build, a receipt run, a warm-up and five runs, inside one vitest call's 20-minute cap
const TEST_MS = 18 * 60_000;

interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

function unfit(machine: Machine, references: Reference[]): string {
  const why: string[] = [];
  if (!references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes)) why.push(`${String(machine.model)} ${String(machine.chip)} is none of the reference Macs`);
  if (machine.power !== 'ac') why.push(`power is ${String(machine.power)}`);
  if (machine.lowPowerMode !== false) why.push(`Low Power Mode is ${String(machine.lowPowerMode)}`);
  if (machine.thermalState !== 'nominal') why.push(`thermal state is ${String(machine.thermalState)}`);
  if (!machine.macosBuild) why.push('the macOS build is missing');
  return why.join('; ');
}

function built(): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // deadline: a cold release build of deep-gpu on a reference Mac
    timeout: BUILD_MS,
  });
  expect(r.status, `cargo ${args.join(' ')}: ${r.error?.message ?? ''} ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'];
  return join(target ? resolve(REPO, target) : join(REPO, 'target'), 'release', 'deep-gpu');
}

function replies(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one deep-gpu process drawing 600 frames at 1080p, a few seconds on a reference Mac
    timeout: RUN_MS,
  });
  expect(r.status, `deep-gpu run exits 0: ${r.error?.message ?? ''} ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const line = (r.stdout ?? '').split('\n').filter((l) => l !== '').at(-1) ?? '';
  const answer = JSON.parse(line) as JsonValue;
  expect(isObject(answer) && answer['ok'], `deep-gpu accepted the scenario: ${line.slice(0, 1500)}`).toBe(true);
  const list = isObject(answer) ? answer['replies'] : null;
  expect(Array.isArray(list) && list.length === calls.length, `one reply per call: ${shown(list)}`).toBe(true);
  return (list as JsonValue[]).map((v, k) => {
    expect(isObject(v) && v['code'] === undefined, `call ${k} was answered, not refused: ${shown(v)}`).toBe(true);
    return v as JsonObject;
  });
}

interface Side { gpu: number[]; hash: string }
function side(reply: JsonObject, what: string): Side {
  const frames = reply['frames'];
  expect(Array.isArray(frames) ? frames.length : null, `${what} draws ${FRAMES} frames`).toBe(FRAMES);
  const rows = (frames as JsonValue[]).map((f) => (isObject(f) ? f : {}));
  const gpu = rows.map((f) => f['gpu_ms']);
  const unmeasured = gpu.flatMap((g, k) => (typeof g === 'number' && Number.isFinite(g) && g >= 0 ? [] : [k]));
  expect(unmeasured, `${what}: every frame has its GPU time (unmeasured is never a pass)`).toEqual([]);
  const hash = rows[0]?.['pixel_hash'];
  expect(typeof hash, `${what}: frame 0 has a pixel hash`).toBe('string');
  return { gpu: gpu as number[], hash: hash as string };
}

describe(`${ID} a sea filling half of a 1080p frame against the same plate with four waves`, () => {
  it(`${ID} a sea from a 10 m/s wind filling half of a 1080p frame adds under 0.6 ms of GPU time a frame over the same plate with waves: wind, five runs after a warm-up on a reference Mac, judged by judgeLimit on each run's idle cores`, async (ctx: TestContext) => {
    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks?: JsonObject[] };
    const task = (budgets.tasks ?? []).find((t) => Array.isArray(t['criteria']) && t['criteria'].includes(ID));
    expect(task, `benchmarks/budgets.json has a task the budget window runs that names ${ID}`).toBeDefined();
    expect(Object.values(isObject(task!['targets']) ? task!['targets'] : {}), `that task holds the issue's 0.6 ms`).toContain(LIMIT_MS);

    const b = await benchmark();
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the GPU time is read on a reference Mac's Metal device; this is ${process.platform}`);
    const before = unfit(b.fingerprint(), b.references);
    if (before) return ctx.skip(`INCONCLUSIVE: not timed, this machine can't count a budget now: ${before}`);

    const bin = built();
    const dir = mkdtempSync(join(os.tmpdir(), 'deep-3033-redraft-'));
    try {
      const filmLook = look();
      const docs = { sea: join(dir, 'sea.json'), four: join(dir, 'four.json') };
      writeFileSync(docs.sea, JSON.stringify(plateDoc('sea', SEA)));
      writeFileSync(docs.four, JSON.stringify(plateDoc('four', FOUR)));
      const call = (doc: string, extra: JsonObject): JsonObject => ({ call: 'view3d', doc, look: filmLook, size: SIZE, fps: FPS, ...extra });

      const [seaReceipt, fourReceipt] = replies(bin, dir, [call(docs.sea, { frames: 1, receipt: true }), call(docs.four, { frames: 1, receipt: true })]);
      const table = (r: JsonObject | undefined): JsonValue[] => {
        const receipt = r?.['receipt'];
        const water = isObject(receipt) ? receipt['water'] : null;
        const waves = isObject(water) ? water['waves'] : null;
        return Array.isArray(waves) ? waves : [];
      };
      const seaWaves = table(seaReceipt);
      expect(seaWaves.length, `the sea's receipt lists its table of 64 waves: ${shown(seaReceipt?.['receipt'])}`).toBe(64);
      expect(seaWaves.filter((w) => isObject(w) && w['vertex'] === true).length, 'the sea\'s vertex stage draws its 16 longest').toBe(16);
      const fourWaves = table(fourReceipt).length;
      expect(fourWaves >= 1 && fourWaves <= 4, `the same plate with waves: wind sums up to four waves, not a sea: ${fourWaves}`).toBe(true);

      const once = (k: number): { reading: number; hashes: [string, string] } => {
        const seaFirst = k % 2 === 0;
        const timed = { frames: FRAMES, timings: true };
        const got = replies(bin, dir, seaFirst ? [call(docs.sea, timed), call(docs.four, timed)] : [call(docs.four, timed), call(docs.sea, timed)]);
        const [seaReply, fourReply] = seaFirst ? [got[0]!, got[1]!] : [got[1]!, got[0]!];
        const s = side(seaReply, `run ${k}: the sea`);
        const f = side(fourReply, `run ${k}: four waves`);
        return { reading: Math.max(0, median(s.gpu) - median(f.gpu)), hashes: [s.hash, f.hash] };
      };

      const warm = once(0);
      expect(warm.hashes[0], 'the sea and the four waves draw different pixels, so the difference times the sea').not.toBe(warm.hashes[1]);
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 1; k <= 5; k++) {
        const start = os.loadavg()[0]!;
        const mark = b.idleMark();
        runs.push(once(k).reading);
        idle.push(b.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
      }
      const machine = b.fingerprint();
      const verdict = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const after = unfit(machine, b.references);
      const told = `what the sea adds, ms a frame: ${runs.map((r) => r.toFixed(4)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; planted one-minute load ${PINNED} on ${CORES} cores; ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(`${ID} ${told}`);
      expect(['PASS', 'INCONCLUSIVE'], `FAIL or BLOCKED: ${told}`).toContain(verdict.status);
      if (!after && idle.every((c) => c !== null && c >= 1000)) {
        expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, only PASS counts; INCONCLUSIVE here is the judge reading the load: ${told}`).toBe('PASS');
        return;
      }
      if (verdict.status !== 'PASS') return ctx.skip(`INCONCLUSIVE ${told}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  // deadline: the build, a receipt run, a warm-up and five runs, inside one vitest call's 20-minute cap
  TEST_MS);
});
