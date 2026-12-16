import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const PINNED_BIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;
const BUILD_TIMEOUT = 3_600_000;
export const TEST_TIMEOUT = 3_000_000;
const HOOK_TIMEOUT = 300_000;
const RUN_TIMEOUT = 900_000;
const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
const BOUND = 0.25;
export const HALVED = 'noise_weight_halved';

export const AC2 = 'AC2 #5196.c6bbcf65';

export const TWO_OR_MORE_OCTAVES = [
  'fixture.fbm2@1', 'fixture.fbm4@1', 'fixture.fbm8@1', 'fixture.fbm_elements@1', 'plume.haze@1', 'fx.turbulent_displace@1',
] as const;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const shown = (ns: number | null): string => (ns === null ? 'unread' : Number(ns.toPrecision(4)).toString());

function inconclusive(reason: string): never {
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
    dir = mkdtempSync(join(tmpdir(), 'deep-5196-c6bbcf65-bin-'));
    error = buildRelease(dir);
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-gpu builds: scripts/lease ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

type Answer = { reply: JsonObject } | { error: string };

function calibrateOnce(bin: string, args: string[]): Answer {
  const out = mkdtempSync(join(tmpdir(), 'deep-5196-c6bbcf65-'));
  const what = `deep-gpu run ${args.join(' ')}`.trim();
  try {
    const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'calibrate' }] })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
    if (r.error) return { error: `${what}: ${(r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `did not finish within ${RUN_TIMEOUT / 60_000} minutes` : `could not run: ${r.error.message}`}` };
    const last = (r.stdout ?? '').split('\n').filter((l) => l !== '').pop() ?? '';
    let answer: JsonValue = null;
    try { answer = JSON.parse(last) as JsonValue; } catch { answer = null; }
    const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
    if (replies.length !== 1) return { error: `${what} gave no reply to its calibrate call (exit ${String(r.status)}): ${show(answer ?? r.stdout)}; stderr: ${(r.stderr ?? '').slice(-1500)}` };
    return { reply: replies[0]! };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

interface Row { estimate: number | null; charged: number[] | null }
export interface Calibration { planted: string; result: JsonValue | undefined; composed: JsonValue | undefined; rows: Map<string, Row>; outside: Set<string> }

const numbers = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);

export function calibrationOf(answer: Answer, planted: string): Calibration {
  const what = planted ? `the release calibration under --planted ${planted}` : 'the release calibration with no plant';
  if ('error' in answer) return expect.fail(`${what} answers: ${answer.error}`);
  const reply = answer.reply;
  if (reply['code'] === 'no_timestamps' || reply['code'] === 'unsupported_platform') blocked(`the device gives ${what} no pass timestamps to read: ${show(reply)}`);
  expect(reply['code'], `${what} answers and isn't refused: ${show(reply)}`).toBeUndefined();
  const rows = new Map((Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject) : []).map((g) => [String(g['name']), {
    estimate: typeof g['estimate_ns'] === 'number' ? g['estimate_ns'] : null,
    charged: numbers(g['p95_charged_ns']),
  }] as const));
  const outside = new Set(Array.isArray(reply['outside']) ? reply['outside'].filter(isObject).map((o) => String(o['name'])) : []);
  return { planted, result: reply['result'], composed: reply['composed'], rows, outside };
}

const chargedP95 = (row: Row): number | null => (row.charged ? Math.max(...row.charged) : null);
function againstTheBound(row: Row): string {
  const p95 = chargedP95(row);
  if (row.estimate === null || p95 === null) return `its estimate (${shown(row.estimate)} ns) or its charged p95s (${show(row.charged)}) are unread`;
  const by = `${(100 * (row.estimate / p95 - 1)).toFixed(0)}%`;
  return Math.abs(row.estimate - p95) <= BOUND * p95
    ? `its estimate, ${shown(row.estimate)} ns, is within 25% of its charged p95, ${shown(p95)} ns (${by})`
    : `its estimate, ${shown(row.estimate)} ns, is more than 25% from its charged p95, ${shown(p95)} ns (${by}), yet the run doesn't list it`;
}

export function unmetByTheHalvedNoiseRun(c: Calibration): string[] {
  return [
    ...(c.result === 'FAIL' ? [] : [`the run's result is ${show(c.result)}, not FAIL`]),
    ...(c.composed === 'held' ? [] : [`composed graphs are ${show(c.composed)}, not held`]),
    ...TWO_OR_MORE_OCTAVES.flatMap((name) => {
      const row = c.rows.get(name);
      if (!row) return [`${name} has no row in the run`];
      return c.outside.has(name) ? [] : [`${name} uses two or more noise octaves and the run doesn't name it: ${againstTheBound(row)}`];
    }),
  ];
}

export function unreadOfTheSix(c: Calibration): string[] {
  return TWO_OR_MORE_OCTAVES.filter((name) => {
    const row = c.rows.get(name);
    return !row || row.estimate === null || chargedP95(row) === null;
  });
}

export function reading(c: Calibration): string {
  const graphs = TWO_OR_MORE_OCTAVES.map((name) => {
    const row = c.rows.get(name);
    if (!row) return `${name} no row`;
    return `${name} estimated ${shown(row.estimate)} ns, charged p95 ${shown(chargedP95(row))} ns, ${c.outside.has(name) ? 'named' : 'not named'}`;
  });
  return `the run ${c.planted ? `under --planted ${c.planted}` : 'with no plant'} read ${show(c.result)}, composed ${show(c.composed)}; ${graphs.join('; ')}`;
}

function requireGpu(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`the release calibration times passes on an Apple silicon Mac's GPU; this machine (${process.platform} ${process.arch}) has none to time`);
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
export interface Runs { halved: Answer; whole: Answer; model: string; reference: boolean; atRest: boolean; rest: string; recordFile: string }

let held: Promise<Runs> | undefined;
export function calibrationsUnderOneGpuLease(bin: string): Promise<Runs> {
  held ??= runBoth(bin);
  return held;
}
async function runBoth(bin: string): Promise<Runs> {
  requireGpu();
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const throttle = (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;
  return underTheGpuLease(async () => {
    const gpu = throttle.gpuMark();
    const idle = bench.idleMark();
    const halved = calibrateOnce(bin, ['--planted', HALVED]);
    const idleCores = bench.idleSince(idle);
    const others = throttle.gpuOthersSince(gpu);
    const whole = calibrateOnce(bin, []);
    const model = bench.fingerprint().model ?? 'unread';
    const restParts = [
      idleCores === null ? 'idle cores unread' : `${(idleCores / 1000).toFixed(2)} cores idle over the planted run`,
      others.unread ? `other processes' GPU use unread (${others.unread})` : `gpu_others ${(others.share ?? NaN).toFixed(3)}${others.top ? ` (most: ${others.top.command})` : ''}`,
    ];
    const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5196-c6bbcf65-evidence');
    mkdirSync(dir, { recursive: true });
    const recordFile = join(dir, 'noise-weight-halved-calibration.json');
    const recorded = (a: Answer): JsonValue => ('error' in a ? { error: a.error } : a.reply);
    writeFileSync(recordFile, JSON.stringify({ model, rest: restParts, planted: { [HALVED]: recorded(halved) }, unplanted: recorded(whole) }, null, 1));
    return {
      halved,
      whole,
      model,
      reference: bench.references.some((r) => r.model === model),
      atRest: idleCores !== null && idleCores >= 1000 && !others.unread && (others.share ?? Infinity) < bench.GPU_OTHERS_LINE,
      rest: restParts.join(', '),
      recordFile,
    };
  });
}

export function countsOnlyAtRestOnTheReferenceMac(r: Runs, reading: string): void {
  if (!r.reference) inconclusive(`the release calibration counts on a reference Mac; this is ${r.model}, where it gives a reading: ${reading} (record: ${r.recordFile})`);
  if (!r.atRest) inconclusive(`the reference Mac ${r.model} wasn't at rest (${r.rest}), so this is a reading: ${reading} (record: ${r.recordFile})`);
}
