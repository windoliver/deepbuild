import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, readFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#3975.8bce6a80';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CORES = cpus().length;
const PINNED_LOAD = 2 * CORES + 1;
const nodeOs = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
nodeOs.loadavg = (): number[] => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const AGENTS = 8000;
const BLOCKS = 8;
const WORKER_THREADS = 4;
const WARM_UP_STEPS = 60;
const STEPS = 600;
const RUNS = 5;
const RATIO_LIMIT = 0.5;
const SYNC_LIMIT_MS = 0.2;
const ONE_CORE = 1000;
const BUILD_LIMIT_MS = 12 * 60_000;
const BAKE_LIMIT_MS = 2 * 60_000;
const TEST_LIMIT_MS = 17 * 60_000;

type Form = 'one_instance' | 'worker_buffers';
const THREADS: Record<Form, number> = { one_instance: 1, worker_buffers: WORKER_THREADS };
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Machine { model?: unknown; macosBuild?: unknown }
interface Benchmark {
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
}
interface Row { hash: Json | undefined; wallNs: number; syncNs: number | null; syncedPages: number }
interface Baked { rows: Map<number, Row>; host: JsonObject }
interface Reading { ratio: number; syncMs: number }

const isObject = (x: Json | undefined): x is JsonObject => x !== null && x !== undefined && typeof x === 'object' && !Array.isArray(x);
const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

function fixturePiece(): JsonObject {
  const text = readFileSync(join(REPO, 'tests', 'acceptance', '212', 'fixtures', 'steer.wat'), 'utf8');
  const programs = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '212', 'programs.json'), 'utf8')) as Json;
  const held = isObject(programs) ? programs['steer'] : undefined;
  const wasm = isObject(held) ? held['wasm_base64'] : undefined;
  if (!isObject(held) || typeof wasm !== 'string' || held['wat_sha256'] !== sha256(text)) throw Error("BLOCKED: tests/acceptance/212/programs.json holds no steer bytes assembled from #212's fixture steer.wat as it stands; this is not a pass");
  const program = sha256(Buffer.from(wasm, 'base64'));
  const parallel: JsonObject = { blocks: BLOCKS, out: [{ at: 'npos_at', stride: 16_000 }, { at: 'nvel_at', stride: 16_000 }], scratch: [{ at: 'scratch_at', bytes: 8192 }], fuel: 700_000 };
  const crowd: JsonObject = { kind: 'logic@1', params: { program, writes: { pos: { type: 'vec2', count: AGENTS } }, budget: { fuel: 1_600_000 }, parallel } };
  return { seed: 212, class: 'showpiece', assets: { [program]: wasm }, items: { crowd } };
}

function releaseLogic(): string {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['CARGO_TARGET_DIR'];
  const args = ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'];
  const built = spawnSync('cargo', args, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: the release build of deep-logic, warm or cold, within the folder's 18-minute bound
    timeout: BUILD_LIMIT_MS,
  });
  if (built.error || built.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed: ${built.error?.message ?? (built.stderr ?? '').slice(-3000)}; this is not a pass`);
  const bin = join(REPO, 'target', 'release', 'deep-logic');
  accessSync(bin, constants.X_OK);
  return bin;
}

function bake(bin: string, piece: JsonObject, form: Form): Baked {
  const line = JSON.stringify({ call: 'bake', piece, track: [], steps: WARM_UP_STEPS + STEPS, threads: THREADS[form], arrays: [] });
  const ran = spawnSync(bin, ['--verdict', form], {
    cwd: REPO,
    input: `${line}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: one bake of the fixture's 660 steps ends in seconds; a hung binary is stopped and the test fails
    timeout: BAKE_LIMIT_MS,
  });
  const what = `the release deep-logic --verdict ${form} baking ${WARM_UP_STEPS + STEPS} steps of the 8,000-agent fixture on ${THREADS[form]} thread(s)`;
  if (ran.error || ran.status !== 0) throw Error(`${what} exited ${ran.status ?? ran.signal ?? 'unknown'}: ${ran.error?.message ?? (ran.stderr ?? '').slice(-1500)}`);
  const reply = JSON.parse((ran.stdout ?? '').split('\n')[0] ?? '') as Json;
  const steps = isObject(reply) ? reply['steps'] : undefined;
  const host = isObject(reply) ? reply['host'] : undefined;
  if (!isObject(reply) || reply['ok'] !== true || !Array.isArray(steps) || !isObject(host)) throw Error(`${what} answered no bake: ${JSON.stringify(reply).slice(0, 800)}`);
  const rows = new Map<number, Row>();
  for (const s of steps) {
    const k = isObject(s) ? s['step'] : undefined;
    const items = isObject(s) ? s['items'] : undefined;
    const crowd = isObject(items) ? items['crowd'] : undefined;
    if (typeof k !== 'number' || !isObject(crowd)) continue;
    const [wall, sync, synced] = [crowd['wall_ns'], crowd['sync_ns'], crowd['synced_pages']];
    rows.set(k, { hash: crowd['hash'], wallNs: typeof wall === 'number' ? wall : Number.NaN, syncNs: typeof sync === 'number' ? sync : null, syncedPages: Array.isArray(synced) ? synced.length : -1 });
  }
  return { rows, host };
}

const timedRows = (baked: Baked): [number, Row][] => [...baked.rows].filter(([k]) => k >= WARM_UP_STEPS && k < WARM_UP_STEPS + STEPS).sort(([a], [b]) => a - b);

function readOnce(bin: string, piece: JsonObject): Reading {
  const one = bake(bin, piece, 'one_instance');
  const workers = bake(bin, piece, 'worker_buffers');
  const [oneRows, workerRows] = [timedRows(one), timedRows(workers)];
  expect([one.host['form'], one.host['threads']], 'the one_instance bake ran one instance on 1 thread').toEqual(['one_instance', 1]);
  expect([workers.host['form'], workers.host['threads']], 'the worker_buffers bake ran worker buffers on 4 threads').toEqual(['worker_buffers', WORKER_THREADS]);
  expect([oneRows.length, workerRows.length], `each form timed ${STEPS} steps after ${WARM_UP_STEPS} warm-up steps`).toEqual([STEPS, STEPS]);
  expect(oneRows.filter(([, r]) => !(r.wallNs > 0)).map(([k]) => k), 'every one_instance step reads a wall time').toEqual([]);
  expect(workerRows.filter(([, r]) => !(r.wallNs > 0) || r.syncNs === null || r.syncNs < 0).map(([k]) => k), 'every worker_buffers step reads a wall time and a dirty-page sync time').toEqual([]);
  expect(workerRows.filter(([, r]) => r.syncedPages !== WORKER_THREADS).map(([k]) => k), 'every worker_buffers step synced one buffer for each of its 4 workers').toEqual([]);
  expect(workerRows.filter(([k, r]) => r.hash !== one.rows.get(k)?.hash).map(([k]) => k), 'the two forms timed the same work: the same step hashes').toEqual([]);
  return {
    ratio: sum(workerRows.map(([, r]) => r.wallNs)) / sum(oneRows.map(([, r]) => r.wallNs)),
    syncMs: sum(workerRows.map(([, r]) => r.syncNs ?? 0)) / STEPS / 1e6,
  };
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / ONE_CORE).toFixed(2))).join(', ');

describe(`${ID} worker_buffers on 4 threads against one_instance on #212's 8,000-agent fixture with 8 blocks, judged on each run's idle cores`, () => {
  it(`${ID} worker_buffers on 4 threads runs at most 0.5x one_instance wall time with dirty-page sync under 0.2 ms/step on the 8,000-agent fixture with 8 blocks on a reference Mac`, async (ctx: TestContext) => {
    expect(nodeOs.loadavg()[0], `the one-minute load is pinned at ${PINNED_LOAD}, above this machine's ${CORES} cores`).toBe(PINNED_LOAD);
    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const machine = fingerprint();
    const fit = judgeLimit({ limit: 1, runs: Array.from({ length: RUNS }, () => 0), fingerprint: machine, loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => CORES * ONE_CORE) });
    if (fit.status !== 'PASS') {
      console.log(`${ID} INCONCLUSIVE: not timed here: ${fit.reason ?? fit.status}`);
      ctx.skip(`INCONCLUSIVE: this machine can't judge a budget: ${fit.reason ?? fit.status}`);
    }
    const bin = releaseLogic();
    const piece = fixturePiece();
    readOnce(bin, piece);
    const readings: Reading[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let run = 0; run < RUNS; run++) {
      const start = nodeOs.loadavg()[0] ?? Number.NaN;
      const mark = idleMark();
      readings.push(readOnce(bin, piece));
      idle.push(idleSince(mark));
      loads.push({ start, end: nodeOs.loadavg()[0] ?? Number.NaN });
    }
    const judge = (name: string, limit: number, runs: number[]): { told: string; status: string; reason: string } => {
      const v = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
      const told = `${name}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}, cores idle over each ${coresShown(idle)}, one-minute load read ${loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')} on ${CORES} cores, ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
      console.log(`${ID} ${told}`);
      return { told, status: v.status, reason: v.reason ?? '' };
    };
    const judged = [
      judge('worker_buffers wall time over one_instance wall time, 600 steps after 60 warm-up', RATIO_LIMIT, readings.map((r) => r.ratio)),
      judge('worker_buffers dirty-page sync, ms per step over 600 steps', SYNC_LIMIT_MS, readings.map((r) => r.syncMs)),
    ];
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => j.told), 'the worker_buffers step stays within its budgets').toEqual([]);
    const allIdle = idle.every((c) => c !== null && c >= ONE_CORE);
    expect(judged.filter((j) => allIdle && j.reason.startsWith('a reading, not a budget result')).map((j) => j.told), 'on a fit reference Mac with a core or more idle over every run, the judge reads a budget result: a verdict that calls the runs off the reference Macs here read the pinned load').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) ctx.skip(`INCONCLUSIVE by the judge's own word, not a pass: ${open.map((j) => j.told).join('; ')}`);
    expect(readings.filter((r) => !(r.syncMs < SYNC_LIMIT_MS)).map((r) => r.syncMs), 'each run\'s dirty-page sync is under 0.2 ms per step, not at it').toEqual([]);
  },
  // deadline: release build up to 12 minutes plus six timed readings of two bakes each, under the lane's 20-minute cap
  TEST_LIMIT_MS);
});
