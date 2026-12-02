import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const CRITERIA = {
  1: '#3821.723a3811', 2: '#3821.2dca387c', 3: '#3821.a9e4dabc', 4: '#3821.bf872b7e', 5: '#3821.842fa30e', 6: '#3821.a6e63600',
} as const;
export const titlePrefix = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
export function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 20).join('\n  ')}\n`).toEqual([]);
}
export function expectProblemsNaming(problems: readonly string[], names: readonly string[], what: string): void {
  expect(problems.length, `${what}: the judge that passes the work must fail this wrong program, and it found nothing`).toBeGreaterThan(0);
  const first = problems[0]!;
  for (const name of names) expect(first, `${what}: the judge's first finding names ${name}`).toContain(name);
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const HEX64 = /^[0-9a-f]{64}$/;

const suppliedBinDir = process.env['DEEP_BIN_DIR'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cargoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  return env;
}
function executable(path: string, from: string): string {
  try { accessSync(path, constants.X_OK); } catch { blocked(`${path.slice(path.lastIndexOf('/') + 1)} is missing or not executable (${from})`); }
  return path;
}
let builtShow: string | undefined;
export function showBin(): string {
  if (suppliedBinDir !== undefined) return executable(join(resolve(suppliedBinDir), 'deep-show'), 'DEEP_BIN_DIR');
  if (builtShow === undefined) {
    const args = ['build', '--locked', '--bin', 'deep-show'];
    const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    builtShow = executable(join(REPO, 'target', 'debug', 'deep-show'), 'target/debug');
  }
  return builtShow;
}
const FIRST_BUILD_LIMIT_MS = 90 * 60_000;
export function prebuild(): void {
  beforeAll(() => { try { showBin(); } catch {} }, FIRST_BUILD_LIMIT_MS);
}

export const RUN_LIMIT_MS = 10 * 60_000;
export const TEST_LIMIT_MS = 45 * 60_000;
export const SESSION = 'sess-3821';
export const DOC = '01JB3821D00000000000000001';

export interface Startup { threads: number; planted?: Planted }
export type Planted = 'steps_with_read_run_at_once' | 'steps_merge_in_finish_order';

function putEvidence(evidence: string, bytes: Uint8Array): void {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
}

export function showAnswers(calls: JsonObject[], startup: Startup, programs: Uint8Array[] = [], ms = RUN_LIMIT_MS): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3821-evidence-'));
  const args = ['run', ...(startup.planted ? ['--planted', startup.planted] : [])];
  const what = `deep-show ${args.join(' ')} on a pool of ${startup.threads}`;
  try {
    for (const p of programs) putEvidence(evidence, p);
    const line: JsonObject = {
      evidence,
      sessions: { [SESSION]: { thread: 'thread-3821', name: 'steps at once', process: { pid: 4382, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4382, ppid: 1, start: 1000 }],
      panels: { p1: { rect: [0, 0, 800, 600] } },
      docs: { [DOC]: { panel: 'p1' } },
      threads: startup.threads,
      calls,
    };
    const ran = spawnSync(showBin(), args, { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: ms, killSignal: 'SIGKILL' });
    const code = (ran.error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ETIMEDOUT') inconclusive(`${what} didn't answer within ${Math.round(ms / 1000)} s and was stopped`);
    if (ran.error && code !== 'EPIPE') blocked(`${what} couldn't run: ${ran.error.message}`);
    const stdout = ran.stdout ?? '';
    expect(ran.status, `${what} exits 0 (${ran.signal ?? 'no signal'}); its output: ${stdout.slice(0, 600)}; stderr: ${(ran.stderr ?? '').slice(-1500)}`).toBe(0);
    const lines = stdout.split('\n').filter((l) => l !== '');
    expect(lines.length, `${what} answers its one line once`).toBe(1);
    const out: unknown = JSON.parse(lines[0]!);
    expect(isObject(out) && out['ok'], `${what} takes the scenario: ${brief(out)}`).toBe(true);
    const replies = (out as JsonObject)['replies'];
    expect(Array.isArray(replies) && replies.length, `${what} answers each call once: ${brief(out)}`).toBe(calls.length);
    return (replies as Json[]).map((r, i) => {
      expect(isObject(r), `${what}: reply ${i} is a JSON object, got ${brief(r)}`).toBe(true);
      return r as JsonObject;
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export function expectPresented(reply: JsonObject, what: string): void {
  const errors = Array.isArray(reply['issues']) ? reply['issues'].filter((i) => isObject(i) && i['severity'] === 'error') : [];
  expect({ outcome: reply['outcome'], errors }, `${what} is presented with no error: ${brief(reply, 2000)}`).toEqual({ outcome: 'presented', errors: [] });
}
export const stepsCall = (steps: number, bake: boolean): JsonObject => ({ call: 'steps', doc: DOC, steps, ...(bake ? { bake: true } : {}) });

export interface PlanStep { step: string; module: string; after: string[] }
export interface Trap { item: string; step: number; kind: string }
export interface Run {
  what: string;
  threads: number;
  threadsUsed: number;
  plan: PlanStep[];
  fullState: string[];
  hashes: Record<string, string[]>;
  checkpoints: Record<string, { step: number; hash: string }[]>;
  bakes: Record<string, string>;
  arrays: Record<string, Json>[];
  traps: Trap[];
  wallNs: number[];
}

function hexes(v: Json | undefined, length: number, what: string): string[] {
  expect(Array.isArray(v) && v.length === length && v.every((h) => typeof h === 'string' && HEX64.test(h)), `${what} holds ${length} SHA-256 hashes, got ${brief(v)}`).toBe(true);
  return v as string[];
}
export function runOf(reply: JsonObject, steps: number, what: string, bake = false): Run {
  expect(reply['ok'], `${what}: the steps call answers its run, not a refusal: ${brief(reply, 1500)}`).toBe(true);
  expect(reply['steps'], `${what}: the reply ran ${steps} steps`).toBe(steps);
  const threads = reply['threads'];
  const threadsUsed = reply['threads_used'];
  expect(Number.isSafeInteger(threads) && Number.isSafeInteger(threadsUsed), `${what}: threads and threads_used are whole numbers, got ${brief([threads, threadsUsed])}`).toBe(true);
  const plan = Array.isArray(reply['plan']) ? reply['plan'] : [];
  expect(plan.length > 0 && plan.every((p) => isObject(p) && typeof p['step'] === 'string' && typeof p['module'] === 'string' && Array.isArray(p['after']) && p['after'].every((a) => typeof a === 'string')),
    `${what}: plan lists each step with its module and the steps it runs after, got ${brief(reply['plan'])}`).toBe(true);
  const hashesIn = isObject(reply['hashes']) ? reply['hashes'] : {};
  const hashes: Record<string, string[]> = {};
  for (const p of plan as JsonObject[]) hashes[p['step'] as string] = hexes(hashesIn[p['step'] as string], steps + 1, `${what}: hashes.${p['step']}`);
  const cpIn = isObject(reply['checkpoints']) ? reply['checkpoints'] : {};
  const checkpoints: Run['checkpoints'] = {};
  for (const [id, list] of Object.entries(cpIn)) {
    expect(Array.isArray(list) && list.every((c) => isObject(c) && Number.isSafeInteger(c['step']) && typeof c['deep_hash'] === 'string' && HEX64.test(c['deep_hash'] as string)),
      `${what}: checkpoints.${id} lists {step, deep_hash}, got ${brief(list)}`).toBe(true);
    checkpoints[id] = (list as JsonObject[]).map((c) => ({ step: c['step'] as number, hash: c['deep_hash'] as string }));
  }
  const bakes: Record<string, string> = {};
  if (bake) {
    const bakesIn = isObject(reply['bakes']) ? reply['bakes'] : {};
    for (const p of (plan as JsonObject[]).filter((q) => q['module'] === 'physics')) {
      const b = bakesIn[p['step'] as string];
      expect(isObject(b) && typeof b['sha256'] === 'string' && HEX64.test(b['sha256']), `${what}: bakes.${p['step']}.sha256 is the SHA-256 of its bake's bytes, got ${brief(b)}`).toBe(true);
      bakes[p['step'] as string] = (b as JsonObject)['sha256'] as string;
    }
  }
  const arrays = Array.isArray(reply['arrays']) ? reply['arrays'] : [];
  expect(arrays.length === steps + 1 && arrays.every(isObject), `${what}: arrays holds the logic arrays after each of 0 to ${steps} steps, got ${brief(arrays.length)} entries`).toBe(true);
  const traps = Array.isArray(reply['traps']) ? reply['traps'] : null;
  expect(traps !== null && traps.every((t) => isObject(t) && typeof t['item'] === 'string' && Number.isSafeInteger(t['step'])), `${what}: traps lists {item, step, kind}, got ${brief(reply['traps'])}`).toBe(true);
  const wall = reply['wall_ns'];
  expect(Array.isArray(wall) && wall.length === steps && wall.every((n) => Number.isSafeInteger(n) && (n as number) > 0), `${what}: wall_ns holds each of the ${steps} steps' wall time, got ${brief(Array.isArray(wall) ? wall.slice(0, 5) : wall)}`).toBe(true);
  return {
    what, threads: threads as number, threadsUsed: threadsUsed as number,
    plan: (plan as JsonObject[]).map((p) => ({ step: p['step'] as string, module: p['module'] as string, after: p['after'] as string[] })),
    fullState: hexes(reply['full_state'], steps + 1, `${what}: full_state`), hashes, checkpoints, bakes,
    arrays: arrays as Record<string, Json>[], traps: (traps as JsonObject[]).map((t) => ({ item: t['item'] as string, step: t['step'] as number, kind: String(t['kind']) })),
    wallNs: wall as number[],
  };
}

export interface Fixture { document: JsonObject; programs: Uint8Array[] }
export function stepped(fixture: Fixture, steps: number, startup: Startup, bake: boolean, what: string): Run {
  const [shown, reply] = showAnswers([present(fixture.document), stepsCall(steps, bake)], startup, fixture.programs);
  expectPresented(shown!, what);
  const run = runOf(reply!, steps, what, bake);
  expect(run.threads, `${what}: the reply ran on the pool's ${startup.threads} threads`).toBe(startup.threads);
  return run;
}

const firstDifference = (a: readonly string[], b: readonly string[]): number => {
  for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) return k;
  return -1;
};
export function sameRunProblems(reference: Run, other: Run, compare: { arrays?: boolean; skipArraysOf?: string } = {}): string[] {
  const out: string[] = [];
  for (const [id, want] of Object.entries(reference.hashes)) {
    const got = other.hashes[id] ?? [];
    const at = firstDifference(want, got);
    if (at >= 0) out.push(`${other.what}: ${id}'s full-state hash after ${at} steps is ${got[at] ?? 'missing'}, and ${reference.what} has ${want[at]}`);
  }
  for (const id of Object.keys(other.hashes)) if (!(id in reference.hashes)) out.push(`${other.what}: it steps ${id}, which ${reference.what} doesn't`);
  const k = firstDifference(reference.fullState, other.fullState);
  if (k >= 0) out.push(`${other.what}: the piece's full-state hash after ${k} steps is ${other.fullState[k] ?? 'missing'}, and ${reference.what} has ${reference.fullState[k] ?? 'missing'}`);
  for (const [id, want] of Object.entries(reference.checkpoints)) {
    const got = other.checkpoints[id] ?? [];
    if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`${other.what}: ${id}'s checkpoints are ${brief(got, 300)}, and ${reference.what} holds ${brief(want, 300)}`);
  }
  for (const [id, want] of Object.entries(reference.bakes)) if (other.bakes[id] !== want) out.push(`${other.what}: ${id}'s bake bytes hash to ${other.bakes[id] ?? 'missing'}, and ${reference.what}'s to ${want}`);
  if (compare.arrays) {
    for (let s = 0; s < reference.arrays.length; s++) {
      const strip = (a: Record<string, Json> | undefined): Record<string, Json> => Object.fromEntries(Object.entries(a ?? {}).filter(([name]) => !(compare.skipArraysOf && name.startsWith(`${compare.skipArraysOf}.`))).sort(([x], [y]) => (x < y ? -1 : 1)));
      const [want, got] = [strip(reference.arrays[s]), strip(other.arrays[s])];
      if (JSON.stringify(want) !== JSON.stringify(got)) { out.push(`${other.what}: after ${s} steps the arrays are ${brief(got, 300)}, and ${reference.what} has ${brief(want, 300)}`); break; }
    }
  }
  return out;
}
export function checkpointsHeldProblems(run: Run, ids: readonly string[]): string[] {
  return ids.filter((id) => (run.checkpoints[id]?.length ?? 0) < 2).map((id) => `${run.what}: it holds ${run.checkpoints[id]?.length ?? 0} checkpoints of ${id}, too few to compare`);
}
export function planOrderProblems(run: Run, before: string, after: string): string[] {
  const out: string[] = [];
  const i = run.plan.findIndex((p) => p.step === before);
  const j = run.plan.findIndex((p) => p.step === after);
  if (i < 0 || j < 0) return [`${run.what}: the plan ${brief(run.plan.map((p) => p.step))} doesn't list both ${before} and ${after}`];
  if (!run.plan[j]!.after.includes(before)) out.push(`${run.what}: the plan doesn't list ${after} as ordered after ${before}: ${after} runs after ${brief(run.plan[j]!.after)}`);
  if (i > j) out.push(`${run.what}: the plan lists ${after} before ${before}`);
  return out;
}
export function unorderedProblems(run: Run, ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const p = run.plan.find((q) => q.step === id);
    if (!p) out.push(`${run.what}: the plan doesn't list ${id}`);
    else {
      const tied = p.after.filter((a) => ids.includes(a));
      if (tied.length) out.push(`${run.what}: the plan orders ${id} after ${tied.join(', ')}, with no read between them`);
    }
  }
  return out;
}

export interface Load { start: number; end: number }
export interface JudgedLimit { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
export interface Benchmark {
  judgeLimit(reading: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[] }): JudgedLimit;
  fingerprint(): unknown;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;
export const oneMinuteLoad = (): number => loadavg()[0]!;
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;
};
