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
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const PINNED_BIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;
const HOOK_TIMEOUT = 300_000;
const RECORDED_TIMEOUT = 120_000;
const RELEASE_TIMEOUT = 3_000_000;
const GPU_LEASE = join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
const GPU_LEASE_WAIT_MS = 600_000;
const BOUND = 0.25;
const AGREE = 0.01;

export const AC = { 1: 'AC1 #2889.17f13ec2', 2: 'AC2 #2889.8ee3b041', 3: 'AC3 #2889.b3f13081', 4: 'AC4 #2889.5c440f80' } as const;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const ms = (n: number): number => n * 1e6;
const shownMs = (ns: number): string => `${Number((ns / 1e6).toFixed(4))} ms`;

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export type Profile = 'debug' | 'release';
const BUILD_ARGS = (profile: Profile): string[] => ['cargo', 'build', '--locked', ...(profile === 'release' ? ['--release'] : []), '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
function buildEnv(): NodeJS.ProcessEnv {
  const path = [PINNED_BIN, RUSTUP_BIN].filter((p) => existsSync(p)).join(':');
  return { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', PATH: `${path}:${process.env['PATH'] ?? ''}` };
}
function build(profile: Profile, dir: string): string {
  const args = BUILD_ARGS(profile);
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `scripts/lease ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  copyFileSync(join(TARGET, profile, 'deep-gpu'), join(dir, 'deep-gpu'));
  return '';
}
export function useDeepGpu(profile: Profile): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2889-bin-'));
    error = build(profile, dir);
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; }, HOOK_TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, `deep-gpu builds: scripts/lease ${BUILD_ARGS(profile).join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

function runCalls(bin: string, args: string[], calls: JsonObject[], timeoutMs: number): JsonObject[] {
  const out = mkdtempSync(join(tmpdir(), 'deep-2889-'));
  try {
    const what = `deep-gpu run ${args.join(' ')}`.trim();
    const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: timeoutMs, killSignal: 'SIGKILL' });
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

export type Planted = 'adds_whole_intervals' | 'judges_added_intervals';
export interface Recorded { name: string; stages: number; estimate_ns: number; runs: [number, number][][] }
export interface Row { name: string; origin: string | null; estimate: number | null; p95: number[] | null; charged: number[] | null; added: number[] | null; chargedTotal: number[] | null; extent: number[] | null; frames: number[][] | null }
export interface Calibration { result: JsonValue | undefined; graphs: Row[]; outside: string[]; raw: JsonObject }

const numbers = (v: JsonValue | undefined): number[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);
function rowOf(g: JsonObject): Row {
  const frames = Array.isArray(g['frames_ns']) ? g['frames_ns'].map(numbers) : null;
  return {
    name: String(g['name']), origin: typeof g['origin'] === 'string' ? g['origin'] : null,
    estimate: typeof g['estimate_ns'] === 'number' ? g['estimate_ns'] : null,
    p95: numbers(g['p95_ns']), charged: numbers(g['p95_charged_ns']), added: numbers(g['p95_added_ns']),
    chargedTotal: numbers(g['charged_total_ns']), extent: numbers(g['extent_ns']),
    frames: frames && frames.every((f) => f !== null) ? (frames as number[][]) : null,
  };
}
function calibration(reply: JsonObject): Calibration {
  const graphs = Array.isArray(reply['graphs']) ? reply['graphs'].filter(isObject).map(rowOf) : [];
  const outside = Array.isArray(reply['outside']) ? reply['outside'].filter(isObject).map((o) => String(o['name'])) : [];
  return { result: reply['result'], graphs, outside, raw: reply };
}
export function graph(c: Calibration, name: string): Row {
  const row = c.graphs.find((g) => g.name === name);
  expect(row, `the record has a row for ${name}: ${show(c.raw)}`).toBeDefined();
  return row!;
}

export function readRecorded(bin: string, recorded: Recorded[], planted?: Planted): Calibration {
  const args = ['--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const [reply] = runCalls(bin, args, [{ call: 'calibrate', recorded: recorded as unknown as JsonValue }], RECORDED_TIMEOUT);
  expect(reply!['code'], `the calibration reads the recorded run on the noop backend, with no GPU, and isn't refused: ${show(reply)}`).toBeUndefined();
  return calibration(reply!);
}

export const TWO_FRAMES: Recorded = {
  name: 'recorded.two_frames@1', stages: 2, estimate_ns: ms(3),
  runs: [[[0, ms(2)], [ms(1), ms(3)], [ms(2.5), ms(4)], [ms(4), ms(5)]]],
};
export const overlapping = (name: string, estimateNs: number): Recorded => ({
  name, stages: 2, estimate_ns: estimateNs,
  runs: [[[0, ms(2)], [ms(0.5), ms(2.5)], [ms(2.5), ms(4.5)], [ms(3), ms(5)]]],
});

export function framesOffExpected(row: Row, expected: number[]): string[] {
  const run = row.frames?.[0];
  if (!run) return [`${row.name}'s record holds no frame readings (frames_ns): ${show(row)}`];
  if (run.length !== expected.length) return [`the run reads ${run.length} frames where ${expected.length} are expected: ${run.map(shownMs).join(', ')}`];
  return run.flatMap((ns, k) => (Math.abs(ns - expected[k]!) > 1 ? [`frame ${k + 1} reads ${shownMs(ns)} where ${shownMs(expected[k]!)} is expected`] : []));
}

export function chargedAboveExtent(row: Row): string[] {
  if (!row.chargedTotal || !row.extent || row.chargedTotal.length !== row.extent.length) return [`${row.name}'s record lacks a charged total and an extent per run: charged_total_ns ${show(row.chargedTotal)}, extent_ns ${show(row.extent)}`];
  return row.chargedTotal.flatMap((t, k) => (t > row.extent![k]! + 1 ? [`${row.name} run ${k + 1}'s charged total, ${shownMs(t)}, is above its extent, ${shownMs(row.extent![k]!)}`] : []));
}

export function boundMisread(c: Calibration, names: string[]): string[] {
  return names.flatMap((name) => {
    const row = graph(c, name);
    if (!row.charged || row.charged.length === 0 || row.estimate === null) return [`${name}'s record lacks its estimate or its charged p95s: ${show(row)}`];
    const measured = Math.max(...row.charged);
    const within = Math.abs(row.estimate - measured) <= BOUND * measured;
    const listed = c.outside.includes(name);
    const wrong: string[] = [];
    if (within && listed) wrong.push(`${name} is listed outside the bound though its estimate, ${shownMs(row.estimate)}, is within 25% of its charged p95, ${shownMs(measured)}`);
    if (!within && !listed) wrong.push(`${name} is not listed outside the bound though its estimate, ${shownMs(row.estimate)}, is more than 25% from its charged p95, ${shownMs(measured)}`);
    if (!row.p95 || row.p95.length !== row.charged.length || row.p95.some((p, k) => Math.abs(p - row.charged![k]!) > 1)) wrong.push(`${name}'s p95_ns, which #429's release check reads, is ${show(row.p95)}, not its charged p95s ${show(row.charged)}`);
    return wrong;
  });
}

export function requireGpu(): void {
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
export interface Release { calibration: Calibration; shipped: string[]; model: string; reference: boolean; atRest: boolean; rest: string; recordFile: string }

let held: Promise<Release> | undefined;
export function releaseCalibration(bin: string): Promise<Release> {
  held ??= runRelease(bin);
  return held;
}
async function runRelease(bin: string): Promise<Release> {
  requireGpu();
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const throttle = (await import(join(REPO, 'scripts', 'throttle.mjs'))) as Throttle;
  return underTheGpuLease(async () => {
    const gpu = throttle.gpuMark();
    const idle = bench.idleMark();
    const [operators, reply] = runCalls(bin, [], [{ call: 'operators' }, { call: 'calibrate' }], RELEASE_TIMEOUT);
    const idleCores = bench.idleSince(idle);
    const others = throttle.gpuOthersSince(gpu);
    if (reply!['code'] === 'no_timestamps' || reply!['code'] === 'unsupported_platform') blocked(`the device gives the release calibration no pass timestamps to read: ${show(reply)}`);
    expect(reply!['code'], `the release calibration answers: ${show(reply)}`).toBeUndefined();
    const ops = Array.isArray(operators!['operators']) ? operators!['operators'].filter(isObject) : [];
    const shipped = ops.filter((o) => o['origin'] === 'shipped').map((o) => String(o['name']));
    const model = bench.fingerprint().model ?? 'unread';
    const reference = bench.references.some((r) => r.model === model);
    const restParts = [
      idleCores === null ? 'idle cores unread' : `${(idleCores / 1000).toFixed(2)} cores idle over the run`,
      others.unread ? `other processes' GPU use unread (${others.unread})` : `gpu_others ${(others.share ?? NaN).toFixed(3)}${others.top ? ` (most: ${others.top.command})` : ''}`,
    ];
    const atRest = idleCores !== null && idleCores >= 1000 && !others.unread && (others.share ?? Infinity) < bench.GPU_OTHERS_LINE;
    const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-2889-evidence');
    mkdirSync(dir, { recursive: true });
    const recordFile = join(dir, 'release-calibration.json');
    writeFileSync(recordFile, JSON.stringify({ model, rest: restParts, record: reply }, null, 1));
    return { calibration: calibration(reply!), shipped, model, reference, atRest, rest: restParts.join(', '), recordFile };
  });
}

export function countsOnlyAtRestOnTheReferenceMac(r: Release, reading: string): void {
  if (!r.reference) inconclusive(`the release calibration counts on a reference Mac; this is ${r.model}, where it gives a reading: ${reading}`);
  if (!r.atRest) inconclusive(`the reference Mac ${r.model} wasn't at rest (${r.rest}), so this is a reading: ${reading}`);
}

const FIVE = 5;
export function recordGaps(row: Row): string[] {
  const gaps: string[] = [];
  for (const [field, v] of [['p95_added_ns', row.added], ['p95_charged_ns', row.charged], ['charged_total_ns', row.chargedTotal], ['extent_ns', row.extent]] as const) {
    if (!v || v.length !== FIVE) gaps.push(`${row.name}'s ${field} isn't five runs' readings: ${show(v)}`);
  }
  return gaps.length ? gaps : chargedAboveExtent(row);
}

export interface Agreement { held: boolean; over: string[]; largest: string; verdictsChanged: string[] }
export function agreement(rows: Row[]): Agreement {
  const diffs = rows.flatMap((row) => row.charged!.map((c, k) => ({ at: `${row.name} run ${k + 1}`, by: (row.added![k]! - c) / c })));
  const over = diffs.filter((d) => !(Math.abs(d.by) <= AGREE)).map((d) => `${d.at} ${(100 * d.by).toFixed(2)}%`);
  const top = diffs.reduce((a, d) => (Math.abs(d.by) > Math.abs(a.by) ? d : a), { at: 'none', by: 0 });
  const outsideOn = (row: Row, p95: number[]): boolean => { const m = Math.max(...p95); return row.estimate !== null && Math.abs(row.estimate - m) > BOUND * m; };
  const verdictsChanged = rows.filter((row) => row.estimate !== null && outsideOn(row, row.added!) !== outsideOn(row, row.charged!))
    .map((row) => `${row.name} ${outsideOn(row, row.added!) ? 'outside' : 'within'} on added, ${outsideOn(row, row.charged!) ? 'outside' : 'within'} on charged`);
  return { held: over.length === 0, over, largest: `${top.at} ${(100 * top.by).toFixed(2)}%`, verdictsChanged };
}
