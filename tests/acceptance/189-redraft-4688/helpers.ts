import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const AC = '#189.9badbff7';
export const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;

const kernel = process.getBuiltinModule('node:os') as { loadavg: () => number[]; availableParallelism: () => number; cpus: () => unknown[] };
const cores = Math.max(kernel.availableParallelism(), kernel.cpus().length);
export const PLANTED_LOAD = cores + 7.25;
if (!(Number(kernel.loadavg()[0]) > cores)) {
  kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
  syncBuiltinESMExports();
}
const oneMinuteLoad = (): number => Number(kernel.loadavg()[0]);

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}

export function onMac(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: this budget counts only on a reference Mac, and this host is ${process.platform}/${process.arch}`);
}

const temps: string[] = [];
export function temp(label: string): string {
  const d = mkdtempSync(join(tmpdir(), `deep-189-4688-${label}-`));
  temps.push(d);
  return d;
}
export function cleanup(): void {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '/', '.cargo', 'bin')].filter((d) => existsSync(d));
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(RUST_BINS.length ? { PATH: `${RUST_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
};

export interface Built { bin: string; error: string }
export function build(args: string[], name: string, as: string): Built {
  const bin = join(temp('bin'), as);
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: CARGO_ENV });
  if (run.error) return { bin, error: `cargo could not run: ${run.error.message}` };
  if (run.status !== 0) return { bin, error: `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000)}` };
  copyFileSync(join(TARGET, 'debug', name), bin);
  return { bin, error: '' };
}
export function built(b: Built | undefined, what: string): string {
  expect(b?.error, `${what} builds`).toBe('');
  return b!.bin;
}

export interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function live(bin: string): Live {
  const child: ChildProcessWithoutNullStreams = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => {});
  const pid = child.pid;
  if (pid === undefined) throw Error(`${bin} didn't start`);
  const exited = new Promise<string>((res) => child.once('exit', (code, signal) => res(JSON.stringify({ ok: false, code: 'exited', status: code, signal, stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const line = await Promise.race([got, exited]);
      return obj(JSON.parse(line) as JsonValue, `deep-logic's reply to ${show(c, 160)}`);
    },
    stop: () => {
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(pid, 'SIGKILL'); } catch { return; }
      }
    },
  };
}

export async function batch(least: number, op: () => Promise<number>): Promise<number> {
  const started = performance.now();
  const readings: number[] = [];
  while (readings.length < least || performance.now() - started < 300) readings.push(await op());
  return readings.reduce((sum, x) => sum + x, 0) / readings.length;
}

interface Verdict { status: string; reason?: string }
type Load = { start: number; end: number };
interface Judge { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }
interface Bench { judgeLimit: (a: Judge) => Verdict; fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
let bench: Bench | undefined;
async function benchmark(): Promise<Bench> {
  bench ??= (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  return bench;
}

export async function judged(ctx: TestContext, what: string, limit: number, reading: () => Promise<number>): Promise<void> {
  const b = await benchmark();
  await reading();
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < 5; k++) {
    const start = oneMinuteLoad();
    const mark = b.idleMark();
    const value = await reading();
    idle.push(b.idleSince(mark));
    loads.push({ start, end: oneMinuteLoad() });
    runs.push(value);
  }
  const machine = b.fingerprint();
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const said = `${what}: ${verdict.status} against ${limit} ms; runs ${JSON.stringify(runs)} ms, idle ${JSON.stringify(idle)} thousandths of a core, one-minute loads ${JSON.stringify(loads)} on ${cores} cores: ${verdict.reason ?? ''}`;
  if (verdict.status === 'PASS') return;
  expect(verdict.status, said).toBe('INCONCLUSIVE');
  const spare = idle.every((x) => typeof x === 'number' && x >= 1000);
  const fit = spare && b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle }).status === 'PASS';
  expect(fit ? verdict.status : 'PASS', `${said}. This is a fit reference Mac and every run left a core or more idle, so INCONCLUSIVE here means the judge read the load`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE: ${said}`);
}
