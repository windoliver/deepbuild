import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const os = require('node:os') as typeof import('node:os');
const CORES = os.cpus().length;
const PLANTED_LOAD = 4 * CORES + 1;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], writable: true, configurable: true });
syncBuiltinESMExports();

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const DRIVE = join(TARGET, 'release', 'deep-drive');
const BUILD = ['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive'];
const LIMIT_MS = 1;
const RUNS = 5;
const RUN_FLOOR_MS = 500;
const MIN_READINGS = 200;
const MAX_READINGS = 20_000;

type Obj = { [key: string]: unknown };
interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Obj;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Obj; loads: Load[]; idle: (number | null)[] }): Judged;
}

const made: string[] = [];
const children: ChildProcess[] = [];
let buildError = '';

afterAll(() => {
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

beforeAll(() => {
  const run = spawnSync('cargo', BUILD, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 2 ** 20,
    // deadline: one release build of deep-drive, the replica crate and the app it links, from a cold target
    timeout: 900_000,
  });
  if (run.error) buildError = `cargo could not run: ${run.error.message}`;
  else if (run.status !== 0) buildError = `cargo ${BUILD.join(' ')} exited ${run.status}: ${(run.stderr ?? '').slice(-3000)}`;
  else if (!existsSync(DRIVE)) buildError = `cargo ${BUILD.join(' ')} succeeded but ${DRIVE} is missing`;
// deadline: the beforeAll waits for the release build above
}, 960_000);

interface Drive { call(line: Obj): Promise<Obj>; end(): Promise<void> }

async function startDrive(): Promise<Drive> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1431-cost-')));
  made.push(home);
  mkdirSync(join(home, 'out'));
  const child = spawn(DRIVE, ['--out', join(home, 'out')], { env: { ...process.env, HOME: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  children.push(child);
  const waiting: ((line: Obj) => void)[] = [];
  const exited = new Promise<void>((done) => { child.once('exit', () => { for (const w of waiting.splice(0)) w({ exited: true }); done(); }); });
  createInterface({ input: child.stdout! }).on('line', (line) => {
    let parsed: Obj;
    try { parsed = JSON.parse(line) as Obj; } catch { parsed = { notJson: line }; }
    waiting.shift()?.(parsed);
  });
  const next = (): Promise<Obj> => new Promise<Obj>((resolve) => waiting.push(resolve));
  const ready = await next();
  expect(ready.ready, `the release deep-drive says it is ready: ${JSON.stringify(ready)}`).toBe(true);
  return {
    async call(line: Obj): Promise<Obj> {
      const reply = next();
      child.stdin!.write(`${JSON.stringify(line)}\n`);
      return reply;
    },
    async end(): Promise<void> {
      child.stdin!.end();
      await exited;
    },
  };
}

async function gaugesMs(drive: Drive): Promise<number> {
  const reply = await drive.call({ call: 'footprint' });
  const reading = reply.reading as Obj | undefined;
  expect(reply.ok, `deep-drive answers the footprint call: ${JSON.stringify(reply).slice(0, 600)}`).toBe(true);
  const gauges = reading?.gauges;
  expect(Array.isArray(gauges) && gauges.length > 0, `the reading lists the gauges it read: ${JSON.stringify(reading).slice(0, 600)}`).toBe(true);
  const ms = reading?.gauges_ms;
  expect(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `the reading says how long reading its gauges took (gauges_ms): ${JSON.stringify(reading).slice(0, 600)}`).toBe(true);
  return ms as number;
}

async function readings(drive: Drive, count: number): Promise<{ sum: number; max: number }> {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < count; i++) {
    const ms = await gaugesMs(drive);
    sum += ms;
    max = Math.max(max, ms);
  }
  return { sum, max };
}

const shownIdle = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

it('#1431.77e19bb8 reading the gauges costs under 1 ms a minute on the reference Mac: the release deep-drive reading its process once a minute takes under 1 ms on its gauges, five runs judged on the idle cores over each', async (ctx) => {
  expect(buildError, `the release deep-drive builds (cargo ${BUILD.join(' ')})`).toBe('');
  const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  expect(os.loadavg()[0], 'the one-minute load this process reads is the planted one, above the cores').toBeGreaterThan(CORES);

  const drive = await startDrive();
  const launched = await drive.call({ call: 'launch', launch: { from: 'fixture', clock: 'virtual' } });
  expect(launched.ok, `a replica launches on the fixture, so the app's holders keep their gauges: ${JSON.stringify(launched).slice(0, 600)}`).toBe(true);

  const warmAt = performance.now();
  await readings(drive, MIN_READINGS);
  const perCall = (performance.now() - warmAt) / MIN_READINGS;
  const count = Math.min(MAX_READINGS, Math.max(MIN_READINGS, Math.ceil(RUN_FLOOR_MS / Math.max(perCall, 1e-3))));

  const runs: number[] = [];
  const maxes: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  const walls: number[] = [];
  for (let r = 0; r < RUNS; r++) {
    const start = os.loadavg()[0]!;
    const mark = idleMark();
    const at = performance.now();
    const { sum, max } = await readings(drive, count);
    walls.push(performance.now() - at);
    idle.push(idleSince(mark));
    loads.push({ start, end: os.loadavg()[0]! });
    runs.push(sum / count);
    maxes.push(max);
  }
  await drive.end();

  const machine = fingerprint();
  const probe = judgeLimit({
    limit: 1,
    runs: [0, 0, 0, 0, 0],
    fingerprint: machine,
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: RUNS }, () => CORES * 1000),
  });
  const fit = probe.status === 'PASS';
  const idleOk = idle.every((c) => c !== null && c >= 1000);

  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const told = `gauge reading cost, ms a reading at one reading a minute: five runs of ${count} readings each, mean ${runs.map((x) => x.toFixed(4)).join(', ')} (slowest ${maxes.map((x) => x.toFixed(4)).join(', ')}) against ${LIMIT_MS} ms; each run took ${walls.map((w) => w.toFixed(0)).join(', ')} ms of wall time; cores idle over each ${shownIdle(idle)}; planted one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${CORES} cores; machine ${fit ? 'fit' : `not fit (${probe.reason ?? probe.status})`}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);

  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  if (fit && idleOk) expect(verdict.status, `on a fit reference Mac with at least one core idle over every run, the judge decides: ${told}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE: ${told}`);
// deadline: the warm-up and five runs of readings through one replica, well under the lane's cap
}, 300_000);
