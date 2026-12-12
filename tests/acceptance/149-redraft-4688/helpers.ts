import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#149.affd8de8';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const RUNS = 5;
export const TEST_LIMIT_MS = 1_080_000;
const BUILD_LIMIT_MS = 900_000;
const RUN_LIMIT_MS = 300_000;
const ONE_CORE = 1000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const tilde = (text: string): string => text.split(homedir()).join('~');
export const shown = (v: unknown): string => tilde(JSON.stringify(v)?.slice(0, 1500) ?? 'undefined');
export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface Machine {
  model: string | null;
  chip: string | null;
  memoryBytes: number | null;
  power: string | null;
  lowPowerMode: boolean | null;
  thermalState: string | null;
  macosBuild: string | null;
}
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; runs?: number[]; limit?: number }
interface Bench {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
export const PINNED_LOAD = 4 * cpus().length + 8;
let bench: Promise<Bench> | null = null;

export function benchmark(): Promise<Bench> {
  if (bench === null) {
    kernel.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
    syncBuiltinESMExports();
    bench = import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;
  }
  return bench;
}
export const oneMinuteLoad = (): number => kernel.loadavg()[0]!;

export function unfitBecause(b: Bench, machine: Machine): string | null {
  const off: string[] = [];
  const mac = b.references.find((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes);
  if (!mac) off.push(`${machine.model ?? 'no model'}, ${machine.chip ?? 'no chip'}, ${machine.memoryBytes ?? 'no'} bytes is none of the reference Macs (${b.references.map((r) => r.name).join(', ')})`);
  if (machine.power !== 'ac') off.push(`power is ${shown(machine.power)}, not mains`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${shown(machine.lowPowerMode)}`);
  if (machine.thermalState !== 'nominal') off.push(`the thermal state is ${shown(machine.thermalState)}`);
  if (!machine.macosBuild) off.push('the macOS build is missing');
  return off.length ? off.join('; ') : null;
}

async function modelIsReference(): Promise<boolean> {
  if (process.platform !== 'darwin') return false;
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  return (await benchmark()).references.some((r) => r.model === model);
}

export function useGpu(): () => string {
  let dir = '';
  let error = 'not built: this machine is no reference Mac';
  beforeAll(
    async () => {
      if (!(await modelIsReference())) return;
      dir = mkdtempSync(join(tmpdir(), 'deep-149-4688-bin-'));
      const args = ['build', '--locked', '--bin', 'deep-gpu'];
      const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
      const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
      if (run.error) error = `cargo could not run: ${tilde(run.error.message)}`;
      else if (run.status !== 0) error = `cargo ${args.join(' ')} failed: ${tilde(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
      else {
        copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
        error = '';
      }
    },
    // deadline: a cargo build that hangs on a lock fails this file instead of holding the lane to its 20-minute stop
    BUILD_LIMIT_MS,
  );
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(error, 'deep-gpu builds from this checkout: cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-149-4688-'));
  });
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  return () => dir;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], what: string): JsonObject[] {
  mkdirSync(out, { recursive: true });
  const run = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify({ out, calls })}\n`,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    // deadline: a wedged GPU device or window turns a hang into this run's failure, never a wait to the lane's stop
    timeout: RUN_LIMIT_MS,
    killSignal: 'SIGKILL',
  });
  const said = tilde(`stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`);
  expect(run.error?.message, `${what}: deep-gpu run finished within ${RUN_LIMIT_MS / 1000} s; ${said}`).toBeUndefined();
  expect(run.status, `${what}: deep-gpu run exits 0; ${said}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line; ${said}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${what}: deep-gpu accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length, `${what}: one reply per call: ${shown(answer)}`).toBe(true);
  return (replies as JsonValue[]).map((r, k) => {
    expect(isObject(r) && r['code'] === undefined, `${what}: call ${k + 1} (${String(calls[k]!['call'])}) is answered, not refused: ${shown(r)}`).toBe(true);
    return r as JsonObject;
  });
}

export interface Timed { replies: JsonObject[]; idle: number | null; load: Load }

export function timedRun(b: Bench, bin: string, out: string, calls: JsonObject[], what: string): Timed {
  const start = oneMinuteLoad();
  const mark = b.idleMark();
  const replies = runGpu(bin, out, calls, what);
  const idle = b.idleSince(mark);
  return { replies, idle, load: { start, end: oneMinuteLoad() } };
}

export function frameTimes(reply: JsonObject, frames: number, settled: number, what: string): number {
  const rows = reply['frames'];
  expect(Array.isArray(rows) && rows.length === frames, `${what}: all ${frames} frames are played and reported: ${shown(rows)}`).toBe(true);
  const ms = (rows as JsonValue[]).map((row, k) => {
    const v = isObject(row) ? row['gpu_ms'] : undefined;
    expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}, frame ${k}: gpu_ms is the frame's GPU time (got ${shown(v)})`).toBe(true);
    return v as number;
  });
  return median(ms.slice(settled));
}

export interface Judged { name: string; verdict: Verdict }

export function judgeEach(b: Bench, machine: Machine, limit: (name: string) => number, readings: Map<string, number[]>, idle: (number | null)[], loads: Load[]): Judged[] {
  return [...readings].map(([name, runs]) => ({ name, verdict: b.judgeLimit({ limit: limit(name), runs, fingerprint: machine, loads, idle }) }));
}

function straddles({ runs, limit }: Verdict): boolean {
  if (runs === undefined || limit === undefined || runs.length !== RUNS) return false;
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / limit);
  return !runs.every((run) => run <= limit) && !runs.every((run) => run > limit * (1 + margin));
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

export function settle(skip: (note?: string) => never, what: string, judged: Judged[], idle: (number | null)[], loads: Load[], unfit: string | null): void {
  const told = judged.map(({ name, verdict }) => `${name}: ${verdict.status} on ${(verdict.runs ?? []).map((r) => r.toFixed(4)).join(', ')} against ${verdict.limit}${verdict.reason ? ` (${verdict.reason})` : ''}`);
  const setting = `cores idle over each run ${coresShown(idle)}; one-minute loads read beside them ${loads.map((l) => `${l.start}–${l.end}`).join(', ')}, the load planted at ${PINNED_LOAD} on ${cpus().length} cores`;
  console.log(`${ID} ${what}; ${setting}:\n  ${told.join('\n  ')}`);
  const failed = judged.filter(({ verdict }) => verdict.status !== 'PASS' && verdict.status !== 'INCONCLUSIVE').map(({ name, verdict }) => `${name}: ${verdict.status}: ${verdict.reason ?? ''}`);
  expect(failed, `${what}: no budget reads FAIL or BLOCKED; ${setting}`).toEqual([]);
  const open = judged.filter(({ verdict }) => verdict.status !== 'PASS').map(({ name, verdict }) => `${name}: ${verdict.status}: ${verdict.reason ?? ''}`);
  if (open.length === 0) return;
  const quiet = idle.length === RUNS && idle.every((c) => c !== null && c >= ONE_CORE);
  if (unfit === null && quiet) {
    const undecided = judged.filter(({ verdict }) => verdict.status !== 'PASS' && !straddles(verdict)).map(({ name, verdict }) => `${name}: ${verdict.status}: ${verdict.reason ?? ''}`);
    expect(undecided, `${what}: on a fit reference Mac where every run left at least one core idle, five runs all within the limit or all over it by more than the margin are decided, so an INCONCLUSIVE on them read the one-minute load; ${setting}`).toEqual([]);
  }
  const why = unfit ?? (quiet ? 'the five runs are neither all within the limit nor all over it by more than the margin' : `a run left under one core idle (${coresShown(idle)})`);
  skip(`INCONCLUSIVE: ${what}: ${why}; ${open.join('; ')}; this is not a pass`);
}
