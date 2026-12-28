import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const PINNED_BIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;
export const TIMEOUT = 5_400_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 2_400_000;
const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
const BOUND = 0.25;
const FIVE = 5;
const OCTAVE_SLOPE_TOLERANCE = 0.05;
export const RESTED_FBM8_OVER_FBM2 = 1.5 * 4;

export const AC = { 1: 'AC1 #5778.b6303245', 2: 'AC2 #5778.8b52ccc2', 3: 'AC3 #5778.7a3a694e' } as const;

export const FBM2 = 'fixture.fbm2@1';
export const FBM4 = 'fixture.fbm4@1';
export const FBM8 = 'fixture.fbm8@1';
export const FBM_ELEMENTS = 'fixture.fbm_elements@1';

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const shown = (ns: number): string => Number(ns.toPrecision(4)).toString();

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(what: string): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`${what} runs on the Metal GPU; this machine (${process.platform} ${process.arch}) has none`);
}

const BUILD_ARGS = ['cargo', 'build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
function buildEnv(): NodeJS.ProcessEnv {
  const path = [PINNED_BIN, RUSTUP_BIN].filter((p) => existsSync(p)).join(':');
  return { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: '0', PATH: `${path}:${process.env['PATH'] ?? ''}` };
}
function buildRelease(dir: string): string {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), BUILD_ARGS, { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `scripts/lease ${BUILD_ARGS.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  copyFileSync(join(TARGET, 'release', 'deep-gpu'), join(dir, 'deep-gpu'));
  return '';
}
export function useReleaseDeepGpu(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5778-bin-'));
    error = buildRelease(dir);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-gpu builds: scripts/lease ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5778-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runCalls(bin: string, out: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const what = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${what}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { answer = null; }
  expect(isObject(answer) && answer['ok'], `${what} takes the scenario (exit ${String(r.status)}): ${show(answer ?? r.stdout)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}

export interface Row { name: string; estimate: number | null; charged: number[] | null }
export interface Calibration { graphs: Row[] }

const numbers = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);
function calibration(reply: JsonObject): Calibration {
  const graphs = (Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject) : []).map((g) => ({
    name: String(g['name']),
    estimate: typeof g['estimate_ns'] === 'number' ? g['estimate_ns'] : null,
    charged: numbers(g['p95_charged_ns']),
  }));
  return { graphs };
}

function chargedReading(c: Calibration, name: string): { row: Row; reading: number } | string {
  const row = c.graphs.find((g) => g.name === name);
  if (!row) return `${name} has no row in the run`;
  if (!row.charged || row.charged.length !== FIVE || row.charged.some((p) => !(p > 0))) return `${name} lacks five runs' charged p95s: p95_charged_ns ${show(row.charged)}`;
  return { row, reading: Math.max(...row.charged) };
}

export function unmetByTheOctaveRatio(c: Calibration): string[] {
  const two = chargedReading(c, FBM2);
  const eight = chargedReading(c, FBM8);
  if (typeof two === 'string' || typeof eight === 'string') return [two, eight].filter((x): x is string => typeof x === 'string');
  const bound = RESTED_FBM8_OVER_FBM2 * two.reading;
  return eight.reading <= bound ? [] : [`${FBM8} charged ${shown(eight.reading)} ns, past 1.5 × 4 × ${FBM2}'s ${shown(two.reading)} ns = ${shown(bound)} ns (${(eight.reading / two.reading).toFixed(2)} times)`];
}

export function unmetWithTheFactorRemoved(c: Calibration): string[] {
  const estimate = (name: string): number | string => {
    const row = c.graphs.find((g) => g.name === name);
    return row && row.estimate !== null && row.estimate > 0 ? row.estimate : `${name} has no estimate in the run`;
  };
  const [e2, e4, e8] = [estimate(FBM2), estimate(FBM4), estimate(FBM8)];
  const missing = [e2, e4, e8].filter((x): x is string => typeof x === 'string');
  const slope: string[] = [];
  if (typeof e2 === 'number' && typeof e4 === 'number' && typeof e8 === 'number') {
    const a = e2;
    const b = e4;
    const d = e8;
    const early = b - a;
    const late = d - b;
    if (!(early > 0) || Math.abs(late - 2 * early) > OCTAVE_SLOPE_TOLERANCE * 2 * early) {
      slope.push(`the estimates are not linear in octaves: ${FBM2} ${shown(a)}, ${FBM4} ${shown(b)}, ${FBM8} ${shown(d)} ns, so octaves 5 to 8 add ${shown(late)} ns against twice octaves 3 and 4's ${shown(early)} ns (an fbm octave still weighs more past some count)`);
    }
  }
  const outside = [FBM4, FBM8, FBM_ELEMENTS].flatMap((name) => {
    const at = chargedReading(c, name);
    if (typeof at === 'string') return [at];
    const e = at.row.estimate;
    if (e === null) return [`${name} has no estimate in the run`];
    return Math.abs(e - at.reading) <= BOUND * at.reading ? [] : [`${name} estimated ${shown(e)} ns, charged ${shown(at.reading)} ns, ${(100 * (e / at.reading - 1)).toFixed(0)}%`];
  });
  return [...missing, ...slope, ...outside];
}

export function fbmRows(c: Calibration): string {
  return [FBM2, FBM4, FBM8, FBM_ELEMENTS].map((n) => {
    const row = c.graphs.find((g) => g.name === n);
    return row ? `${n} estimate ${show(row.estimate)} charged ${show(row.charged)}` : `${n} missing`;
  }).join('; ');
}

const quietly = (f: () => void): void => { try { f(); } catch { return; } };
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const leaseHolder = (): number => { try { return Number(readFileSync(GPU_LEASE, 'utf8').trim()); } catch { return NaN; } };
function whyTheGpuLeaseIsNotTaken(): string {
  try { mkdirSync(dirname(GPU_LEASE), { recursive: true }); } catch (error) { return `its folder can't be made: ${(error as Error).message}`; }
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = openSync(GPU_LEASE, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return '';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return `the file can't be made: ${(error as Error).message}`;
      const by = leaseHolder();
      if (by === process.pid) return '';
      if (Number.isInteger(by) && by > 0 && alive(by)) return `process ${by} holds it`;
      quietly(() => unlinkSync(GPU_LEASE));
    }
  }
  return 'it could not be taken';
}
async function underTheGpuLease<T>(work: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + GPU_LEASE_WAIT_MS;
  let why = whyTheGpuLeaseIsNotTaken();
  while (why !== '' && Date.now() < deadline) {
    await sleep(2000);
    why = whyTheGpuLeaseIsNotTaken();
  }
  if (why !== '') blocked(`the release calibration runs under the machine's GPU lease (~/.cache/deepbuild-gpu/lease), and after ${GPU_LEASE_WAIT_MS / 60_000} minutes ${why}`);
  try {
    return await work();
  } finally {
    if (leaseHolder() === process.pid) quietly(() => unlinkSync(GPU_LEASE));
  }
}

interface Bench { references: { model: string }[]; fingerprint: () => { model: string | null }; idleMark: () => unknown; idleSince: (mark: unknown) => number | null; GPU_OTHERS_LINE: number }
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => { share?: number; unread?: string; top?: { command: string; seconds: number } } }
export interface Release { run: Calibration; model: string; reference: boolean; atRest: boolean; rest: string; recordFile: string }

let held: Promise<Release> | undefined;
export function releaseCalibration(bin: string): Promise<Release> {
  held ??= calibrateOnce(bin);
  return held;
}
async function calibrateOnce(bin: string): Promise<Release> {
  requireMetal('the release calibration');
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const throttle = (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;
  return underTheGpuLease(async () => {
    const gpu = throttle.gpuMark();
    const idle = bench.idleMark();
    const out = mkdtempSync(join(tmpdir(), 'deep-5778-calibrate-'));
    let reply: JsonObject | undefined;
    try {
      [reply] = runCalls(bin, out, [{ call: 'calibrate' }]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
    const idleCores = bench.idleSince(idle);
    const others = throttle.gpuOthersSince(gpu);
    const model = bench.fingerprint().model ?? 'unread';
    const restParts = [
      idleCores === null ? 'idle cores unread' : `${(idleCores / 1000).toFixed(2)} cores idle over the run`,
      others.unread ? `other processes' GPU use unread (${others.unread})` : `gpu_others ${(others.share ?? NaN).toFixed(3)}${others.top ? ` (most: ${others.top.command})` : ''}`,
    ];
    const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5778-evidence');
    mkdirSync(dir, { recursive: true });
    const recordFile = join(dir, 'release-calibration.json');
    writeFileSync(recordFile, JSON.stringify({ model, rest: restParts, record: reply ?? null }, null, 1));
    if (reply?.['code'] === 'no_timestamps' || reply?.['code'] === 'unsupported_platform') blocked(`the device gives the release calibration no pass timestamps to read: ${show(reply)}`);
    expect(reply?.['code'], `the release calibration answers (record: ${recordFile}): ${show(reply)}`).toBeUndefined();
    return {
      run: calibration(reply!),
      model,
      reference: bench.references.some((r) => r.model === model),
      atRest: idleCores !== null && idleCores >= 1000 && !others.unread && (others.share ?? Infinity) < bench.GPU_OTHERS_LINE,
      rest: restParts.join(', '),
      recordFile,
    };
  });
}

export function countsOnlyAtRestOnTheReferenceMac(r: Release, reading: string): void {
  if (!r.reference) inconclusive(`the charged reading counts on a reference Mac; this is ${r.model}, where it gives a reading: ${reading} (record: ${r.recordFile})`);
  if (!r.atRest) inconclusive(`the reference Mac ${r.model} wasn't at rest (${r.rest}), so this is a reading: ${reading} (record: ${r.recordFile})`);
}

function hash1(x: number): number {
  const s = (Math.imul(x >>> 0, 747_796_405) + 2_891_336_453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277_803_737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
function wrapped(c: number, period: number): number {
  return period > 0 && period <= 0x7fff_ffff ? ((c % period) + period) % period : c;
}
function corner(hs: number, cx: number, cy: number, period: readonly [number, number], dx: number, dy: number): number {
  const x = wrapped(cx, period[0]);
  const y = wrapped(cy, period[1]);
  const h = hash1((hash1((hs ^ (x >>> 0)) >>> 0) ^ (y >>> 0)) >>> 0);
  const gx = (h & 0xffff) / 32768 - 1;
  const gy = (h >>> 16) / 32768 - 1;
  return gx * dx + gy * dy;
}
function noise2AtTheBase(p: readonly [number, number], seed: number, period: readonly [number, number]): number {
  const ix = Math.floor(p[0]);
  const iy = Math.floor(p[1]);
  const fx = p[0] - ix;
  const fy = p[1] - iy;
  const cx = ix | 0;
  const cy = iy | 0;
  const hs = hash1(seed >>> 0);
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const ux = fade(fx);
  const uy = fade(fy);
  const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
  const x1 = (cx + 1) | 0;
  const y1 = (cy + 1) | 0;
  const bottom = mix(corner(hs, cx, cy, period, fx, fy), corner(hs, x1, cy, period, fx - 1, fy), ux);
  const top = mix(corner(hs, cx, y1, period, fx, fy - 1), corner(hs, x1, y1, period, fx - 1, fy - 1), ux);
  return mix(bottom, top, uy);
}
export interface Fbm { octaves: number; seed: number; lacunarity: number; gain: number; period: [number, number] }
export function fbmAtTheBase(p: readonly [number, number], f: Fbm): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let q: [number, number] = [p[0], p[1]];
  let per: [number, number] = [f.period[0], f.period[1]];
  for (let k = 0; k < f.octaves; k++) {
    sum += amp * noise2AtTheBase(q, (f.seed + k) >>> 0, per);
    norm += amp;
    amp *= f.gain;
    q = [q[0] * f.lacunarity, q[1] * f.lacunarity];
    per = per.map((x) => Math.imul(x, Math.trunc(f.lacunarity)) >>> 0) as [number, number];
  }
  return sum / norm;
}

export function codes10(gpu: number, cpu: number): number {
  if (!Number.isFinite(gpu) || !Number.isFinite(cpu)) return gpu === cpu ? 0 : Infinity;
  return (Math.abs(gpu - cpu) * 1023) / Math.max(1, Math.abs(cpu));
}
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function writeF32(dir: string, name: string, values: readonly number[]): string {
  const b = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => b.writeFloatLE(v, i * 4));
  const p = join(dir, name);
  writeFileSync(p, b);
  return p;
}
export function readStorageF32(out: string, read: JsonValue | undefined, what: string): Float32Array {
  expect(isObject(read), `${what} is read back: ${show(read)}`).toBe(true);
  const r = read as JsonObject;
  const count = Number(r['count']);
  const file = readFileSync(join(out, `${String(r['file'])}.u32`));
  expect(file.length, `${what}: ${count} 32-bit words`).toBe(count * 4);
  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) values[i] = file.readFloatLE(i * 4);
  return values;
}
export interface Frame { outcome: JsonValue | undefined; issues: JsonValue | undefined; read: JsonObject; reference: JsonObject }
export function frameOf(reply: JsonObject): Frame {
  const d = Array.isArray(reply['dispatches']) ? reply['dispatches'].filter(isObject)[0] : undefined;
  return {
    outcome: reply['outcome'], issues: reply['issues'],
    read: d && isObject(d['read']) ? d['read'] : {}, reference: d && isObject(d['reference']) ? d['reference'] : {},
  };
}
