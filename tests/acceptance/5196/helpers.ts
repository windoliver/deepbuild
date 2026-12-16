import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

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
const RELEASE_TIMEOUT = 2_400_000;
const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
const BOUND = 0.25;
const FIVE = 5;
const HALVED = 'noise_weight_halved';

export const AC = { 1: 'AC1 #5196.e406d556', 2: 'AC2 #5196.89a03c6e' } as const;

export const FIXTURES_AT_THE_BASE = [
  'fixture.math@1', 'fixture.taps@1', 'fixture.hash@1', 'fixture.noise@1', 'fixture.noise_period@1',
  'fixture.fbm2@1', 'fixture.fbm4@1', 'fixture.fbm8@1', 'fixture.fbm_elements@1',
] as const;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const shown = (ns: number): string => Number(ns.toPrecision(4)).toString();

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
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
    dir = mkdtempSync(join(tmpdir(), 'deep-5196-bin-'));
    error = buildRelease(dir);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-gpu builds: scripts/lease ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

function runCalls(bin: string, args: string[], calls: JsonObject[]): JsonObject[] {
  const out = mkdtempSync(join(tmpdir(), 'deep-5196-'));
  try {
    const what = `deep-gpu run ${args.join(' ')}`.trim();
    const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RELEASE_TIMEOUT, killSignal: 'SIGKILL' });
    if (r.error) throw Error(`${what}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : `could not run: ${r.error.message}`}`);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    let answer: JsonValue = null;
    try { answer = JSON.parse(lines[lines.length - 1] ?? '') as JsonValue; } catch { answer = null; }
    expect(isObject(answer) && answer['ok'], `${what} takes the scenario (exit ${String(r.status)}): ${show(answer ?? r.stdout)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
    const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
    expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
    return replies;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export interface Row { name: string; origin: string | null; usesNoise: boolean; estimate: number | null; charged: number[] | null }
export interface Calibration { planted: string; result: JsonValue | undefined; composed: JsonValue | undefined; graphs: Row[]; outside: string[] }

const numbers = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);
function calibration(planted: string, reply: JsonObject): Calibration {
  const graphs = (Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject) : []).map((g) => ({
    name: String(g['name']), origin: typeof g['origin'] === 'string' ? g['origin'] : null, usesNoise: g['uses_noise'] === true,
    estimate: typeof g['estimate_ns'] === 'number' ? g['estimate_ns'] : null, charged: numbers(g['p95_charged_ns']),
  }));
  const outside = Array.isArray(reply['outside']) ? reply['outside'].filter(isObject).map((o) => String(o['name'])) : [];
  return { planted, result: reply['result'], composed: reply['composed'], graphs, outside };
}

const chargedP95 = (row: Row): number => Math.max(...row.charged!);
function offTheBound(row: Row): string | null {
  if (row.estimate === null || !row.charged || row.charged.length !== FIVE || row.charged.some((p) => !(p > 0))) return `${row.name} lacks an estimate or five runs' charged p95s: estimate_ns ${show(row.estimate)}, p95_charged_ns ${show(row.charged)}`;
  const p95 = chargedP95(row);
  return Math.abs(row.estimate - p95) <= BOUND * p95 ? null : `${row.name} (${row.origin}) estimated ${shown(row.estimate)} ns, charged p95 ${shown(p95)} ns, ${(100 * (row.estimate / p95 - 1)).toFixed(0)}%`;
}

export function unmetOnTheChargedReading(c: Calibration, shipped: string[]): string[] {
  const rows = c.graphs.filter((g) => g.origin === 'shipped' || g.origin === 'fixture');
  const names = new Set(rows.map((g) => g.name));
  const fixtures = new Set(rows.filter((g) => g.origin === 'fixture').map((g) => g.name));
  return [
    ...(c.result === 'PASS' ? [] : [`the run's result is ${show(c.result)}, not PASS`]),
    ...(c.composed === 'ships' ? [] : [`composed graphs are ${show(c.composed)}, not shipped`]),
    ...shipped.filter((n) => !names.has(n)).map((n) => `the shipped operator ${n} has no row in the run`),
    ...FIXTURES_AT_THE_BASE.filter((n) => !fixtures.has(n)).map((n) => `the fixture graph ${n} has no row in the run`),
    ...rows.flatMap((row) => offTheBound(row) ?? []),
  ];
}

export function unmetByTheHalvedNoiseRun(c: Calibration): string[] {
  const noisy = c.graphs.filter((g) => g.usesNoise).map((g) => g.name);
  return [
    ...(c.graphs.some((g) => g.usesNoise && g.origin === 'fixture') ? [] : ['no fixture graph in the run uses noise']),
    ...(c.result === 'FAIL' ? [] : [`the run's result is ${show(c.result)}, not FAIL`]),
    ...(c.composed === 'held' ? [] : [`composed graphs are ${show(c.composed)}, not held`]),
    ...noisy.filter((n) => !c.outside.includes(n)).map((n) => `${n} uses noise and the run doesn't name it: ${offTheBound(c.graphs.find((g) => g.name === n)!) ?? 'its estimate is within 25% of its charged p95'}`),
  ];
}

export const usesNoise = (c: Calibration, finding: string): boolean => c.graphs.some((g) => g.usesNoise && finding.startsWith(`${g.name} (`));

export function reading(c: Calibration): string {
  const off = c.graphs.flatMap((row) => offTheBound(row) ?? []);
  return `the run${c.planted ? ` under --planted ${c.planted}` : ''} read ${show(c.result)}, composed ${show(c.composed)}, ${off.length} of ${c.graphs.length} graphs outside the bound: ${off.join('; ') || 'none'}`;
}

function requireGpu(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`the release calibration times passes on the Metal GPU; this machine (${process.platform} ${process.arch}) has none to time`);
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
export interface Release { whole: Calibration; halved: Calibration; shipped: string[]; model: string; reference: boolean; atRest: boolean; rest: string; recordFile: string }

function answered(reply: JsonObject | undefined, what: string): JsonObject {
  if (reply?.['code'] === 'no_timestamps' || reply?.['code'] === 'unsupported_platform') blocked(`the device gives ${what} no pass timestamps to read: ${show(reply)}`);
  expect(reply?.['code'], `${what} answers: ${show(reply)}`).toBeUndefined();
  return reply!;
}

let held: Promise<Release> | undefined;
export function releaseCalibrations(bin: string): Promise<Release> {
  held ??= runBoth(bin);
  return held;
}
async function runBoth(bin: string): Promise<Release> {
  requireGpu();
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const throttle = (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;
  return underTheGpuLease(async () => {
    const gpu = throttle.gpuMark();
    const idle = bench.idleMark();
    const [operators, whole] = runCalls(bin, [], [{ call: 'operators' }, { call: 'calibrate' }]);
    const [halved] = runCalls(bin, ['--planted', HALVED], [{ call: 'calibrate' }]);
    const idleCores = bench.idleSince(idle);
    const others = throttle.gpuOthersSince(gpu);
    const model = bench.fingerprint().model ?? 'unread';
    const restParts = [
      idleCores === null ? 'idle cores unread' : `${(idleCores / 1000).toFixed(2)} cores idle over both runs`,
      others.unread ? `other processes' GPU use unread (${others.unread})` : `gpu_others ${(others.share ?? NaN).toFixed(3)}${others.top ? ` (most: ${others.top.command})` : ''}`,
    ];
    const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5196-evidence');
    mkdirSync(dir, { recursive: true });
    const recordFile = join(dir, 'release-calibration.json');
    writeFileSync(recordFile, JSON.stringify({ model, rest: restParts, record: whole ?? null, planted: { [HALVED]: halved ?? null } }, null, 1));
    const ops = Array.isArray(operators?.['operators']) ? operators['operators'].filter(isObject) : [];
    return {
      whole: calibration('', answered(whole, `the release calibration (record: ${recordFile})`)),
      halved: calibration(HALVED, answered(halved, `the release calibration under --planted ${HALVED} (record: ${recordFile})`)),
      shipped: ops.filter((o) => o['origin'] === 'shipped').map((o) => String(o['name'])),
      model,
      reference: bench.references.some((r) => r.model === model),
      atRest: idleCores !== null && idleCores >= 1000 && !others.unread && (others.share ?? Infinity) < bench.GPU_OTHERS_LINE,
      rest: restParts.join(', '),
      recordFile,
    };
  });
}

export function countsOnlyAtRestOnTheReferenceMac(r: Release, reading: string): void {
  if (!r.reference) inconclusive(`the release calibration counts on a reference Mac; this is ${r.model}, where it gives a reading: ${reading} (record: ${r.recordFile})`);
  if (!r.atRest) inconclusive(`the reference Mac ${r.model} wasn't at rest (${r.rest}), so this is a reading: ${reading} (record: ${r.recordFile})`);
}
