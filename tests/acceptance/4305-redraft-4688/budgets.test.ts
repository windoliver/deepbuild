import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { dropScene, type JsonObject } from './drop.ts';

const ID = '#4305.546cfb95';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;
const MB = 1024 * 1024;
const PEAK_1200_MB = 500;
const RATIO = 2;
const PEAK_600_MB = 300;
const CORES = cpus().length;
const PLANTED_LOAD = CORES * 4 + 1;
// deadline: each test's cap, the release build (up to 12 minutes) and its six bakes, under the lane's 20-minute cap
const TEST_MS = 15 * 60_000;

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const realLoadavg = os.loadavg;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
afterAll(() => {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
});

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Mark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  parsePeakRss(output: string, platform: string): number;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

interface Sample { runs: number[]; loads: Load[]; idle: (number | null)[] }

async function fit(machine: Record<string, unknown>): Promise<Verdict> {
  const { judgeLimit } = await benchmark();
  const runs = Array.from({ length: RUNS }, () => 0);
  return judgeLimit({ limit: 1, runs, fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 2 * 1000) });
}

async function onReference(ctx: TestContext): Promise<void> {
  const { fingerprint } = await benchmark();
  const now = await fit(fingerprint());
  if (now.status !== 'PASS') ctx.skip(`INCONCLUSIVE: not timed, this machine can't judge a budget: ${now.reason ?? now.status}`);
}

let built = '';
function playBake(): string {
  if (built) return built;
  const build = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-play', '--example', 'play_bake'], {
    cwd: REPO, env: { ...process.env, RUSTC_WRAPPER: '' }, encoding: 'utf8', maxBuffer: 64 * MB,
    // deadline: a cold release build of deep-play and its physics backend, bounded so the folder stays under its 18 minutes
    timeout: 12 * 60_000, killSignal: 'SIGKILL',
  });
  if (build.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-play --example play_bake exited ${build.status}: ${(build.stderr ?? '').slice(-3000)}`);
  const bin = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'examples', 'play_bake');
  if (!existsSync(bin)) throw Error(`BLOCKED: the release build left no ${bin}`);
  built = bin;
  return bin;
}

interface Played { ms: number; bytes: number; reply: JsonObject }

async function played(bin: string, args: string[], span: string): Promise<Played> {
  const { parsePeakRss } = await benchmark();
  const input = JSON.stringify(dropScene(span));
  const at = performance.now();
  const run = spawnSync('/usr/bin/time', ['-l', bin, ...args], {
    cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * MB,
    // deadline: one bake of the drop, 4.4 s on the merge base at 1,200 steps, bounded so a hung bake fails the run
    timeout: 120_000, killSignal: 'SIGKILL',
  });
  const ms = performance.now() - at;
  const last = (run.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let reply: JsonObject = {};
  try {
    reply = JSON.parse(last) as JsonObject;
  } catch {
    reply = {};
  }
  expect([run.status, reply['ok']], `play_bake ${args.join(' ')} at span ${span} answers ok: ${last.slice(0, 500)} ${(run.stderr ?? '').slice(-1500)}`).toEqual([0, true]);
  return { ms, bytes: parsePeakRss(run.stderr ?? '', process.platform), reply };
}

async function play(bin: string, span: string): Promise<Played> {
  const p = await played(bin, ['play'], span);
  const arrays = p.reply['arrays'];
  expect(typeof arrays === 'number' && arrays >= 4, `play writes the drop's arrays (drop.boxes.pos, drop.boxes.rot, drop.balls.pos, drop.balls.rot) into the scene: ${JSON.stringify(p.reply)}`).toBe(true);
  return p;
}

async function none(bin: string, steps: number): Promise<Played> {
  const p = await played(bin, ['none', String(steps)], '10s');
  const hashes = p.reply['steps'];
  expect(typeof hashes === 'number' && hashes >= steps, `the bake asked for no series steps the world ${steps} times: ${JSON.stringify(p.reply)}`).toBe(true);
  return p;
}

async function five(once: (k: number) => Promise<number>): Promise<Sample> {
  const { idleMark, idleSince } = await benchmark();
  await once(-1);
  const sample: Sample = { runs: [], loads: [], idle: [] };
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0] ?? Number.NaN;
    const mark = idleMark();
    const value = await once(k);
    sample.idle.push(idleSince(mark));
    sample.loads.push({ start, end: os.loadavg()[0] ?? Number.NaN });
    sample.runs.push(value);
  }
  return sample;
}

async function judged(ctx: TestContext, what: string, limit: number, sample: Sample): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  expect(sample.loads.every((l) => l.start > CORES && l.end > CORES), `the one-minute load is planted above this machine's ${CORES} cores at every run: ${JSON.stringify(sample.loads)}`).toBe(true);
  const verdict = judgeLimit({ limit, runs: sample.runs, fingerprint: machine, loads: sample.loads, idle: sample.idle });
  const shown = `${what}: five runs ${sample.runs.map((r) => r.toFixed(3)).join(', ')} against ${limit}; cores idle over each ${sample.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; planted one-minute load ${PLANTED_LOAD} on ${CORES} cores; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
  expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
  if (verdict.status === 'PASS') return;
  const decidable = (await fit(machine)).status === 'PASS' && sample.idle.every((c) => c !== null && c >= 1000);
  expect(decidable ? verdict.status : 'PASS', `on a fit reference Mac with a core or more idle over every run, the judge reads INCONCLUSIVE: it read the load, not the idle cores: ${shown}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE ${shown}`);
}

describe(`${ID} the drop's play bake, the bake and the arrays in one process as play runs them, release build, five runs a side after a warm-up`, () => {
  it(`${ID} the drop's 1,200 steps baked as play asks peak under 500 MB of resident memory`, async (ctx) => {
    await onReference(ctx);
    const bin = playBake();
    const sample = await five(async () => (await play(bin, '10s')).bytes / MB);
    await judged(ctx, 'peak resident MB of the drop baked for 1,200 steps as play asks', PEAK_1200_MB, sample);
  }, TEST_MS);

  it(`${ID} the drop's 1,200 steps baked as play asks take no more than 2 times the same bake asked for no series, timed in one run, alternated`, async (ctx) => {
    await onReference(ctx);
    const bin = playBake();
    const sample = await five(async (k) => {
      if (k % 2 === 0) {
        const p = await play(bin, '10s');
        const n = await none(bin, 1200);
        return p.ms / n.ms;
      }
      const n = await none(bin, 1200);
      const p = await play(bin, '10s');
      return p.ms / n.ms;
    });
    await judged(ctx, 'play bake time over the no-series bake time, 1,200 steps', RATIO, sample);
  }, TEST_MS);

  it(`${ID} the drop's 600 steps baked as play asks peak under 300 MB of resident memory`, async (ctx) => {
    await onReference(ctx);
    const bin = playBake();
    const sample = await five(async () => (await play(bin, '5s')).bytes / MB);
    await judged(ctx, 'peak resident MB of the drop baked for 600 steps as play asks', PEAK_600_MB, sample);
  }, TEST_MS);
});
