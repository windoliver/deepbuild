import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Machine = Record<string, unknown>;
export interface Load { start: number; end: number }
export interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads?: Load[]; idle: (number | null)[] }): Judged;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}

export const ID = '#3226.5104c23d';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MERGE_BASE = '0e7c1cd771669d29bee7ed3d87fe697e3ebc8d32';
export const LIMIT_MS = 500;
export const PARTS = 1000;
export const CALLS = 6;

export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const blocked = (why: string): Error => Error(`BLOCKED ${why}`);

const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BASE_TARGET = join(TARGET, 'merge-base-3226-budget');
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
const cargoEnv = (target: string): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_TARGET_DIR: target,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});

const made: string[] = [];
export function cleanUp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function cargoBuild(cwd: string, target: string, what: string): void {
  const r = spawnSync('cargo', CARGO_ARGS, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv(target), timeout: 3_000_000, killSignal: 'SIGKILL' }); // deadline: a cold dev build of deep-show with its full feature set takes many minutes; a hung one is stopped
  if (r.error) throw blocked(`cargo could not build ${what}: ${r.error.message}`);
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
    throw blocked(`cargo ${CARGO_ARGS.join(' ')} failed for ${what}:\n${lines.join('\n').slice(-4000)}`);
  }
}

function copyOut(target: string, tag: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-3226-budget-${tag}-`));
  made.push(dir);
  const bin = join(dir, SHOW);
  copyFileSync(join(target, 'debug', SHOW), bin);
  return bin;
}

export function buildHead(): string {
  cargoBuild(REPO, TARGET, 'deep-show at this checkout');
  return copyOut(TARGET, 'head');
}

function git(args: string[], what: string): void {
  const r = spawnSync('git', ['-C', REPO, ...args], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw blocked(`${what}: git ${args.join(' ')}: ${r.error?.message ?? (r.stderr ?? '').trim()}`);
}

export function buildBase(): string {
  git(['cat-file', '-e', `${MERGE_BASE}^{commit}`], `the merge base ${MERGE_BASE} is not in this checkout; fetch origin main`);
  const holder = mkdtempSync(join(tmpdir(), 'deep-3226-budget-base-src-'));
  made.push(holder);
  const tree = join(holder, 'tree');
  git(['worktree', 'add', '--detach', tree, MERGE_BASE], 'the merge base could not be checked out');
  try {
    cargoBuild(tree, BASE_TARGET, `deep-show at the merge base ${MERGE_BASE}`);
    return copyOut(BASE_TARGET, 'base');
  } finally {
    if (existsSync(tree)) git(['worktree', 'remove', '--force', tree], 'the merge base checkout could not be removed');
    git(['worktree', 'prune'], 'git worktree prune failed');
  }
}

type V3 = [number, number, number];
const LAYER = 'alpha-main';
const pad = (n: number): string => String(n).padStart(4, '0');
const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });

export const STACKS = 316;
export const WALLS = 10;
export const BOOKS_PER_SHELF = 3;
export const stackId = (s: number, level: 'low' | 'mid' | 'top'): string => `stack-${pad(s)}-${level}`;
export const LAST_TOP = stackId(STACKS - 1, 'top');
export const LAST_MID = stackId(STACKS - 1, 'mid');
export const CUP = 'cup';
export const OVERHANG = 0.05;
export const EXPECTED = [`geometry.floating ${CUP}`, `geometry.unbalanced ${LAST_TOP},${LAST_MID}`].sort();

export function warehouse(): JsonObject {
  const solids: Record<string, JsonObject> = { floor: box([60, 0.2, 60], [0, -0.1, 0]) };
  for (let k = 0; k < WALLS; k++) {
    const x = -22.5 + 5 * k;
    const wall = `wall-${pad(k)}`;
    const shelf = `shelf-${pad(k)}`;
    solids[wall] = box([3, 3, 0.2], [x, 1.5, 20]);
    solids[shelf] = box([1, 0.04, 0.3], [x, 1.2, 19.75], { relations: { fixed_to: [wall] } });
    for (let b = 0; b < BOOKS_PER_SHELF; b++) solids[`book-${pad(k)}-${b}`] = box([0.05, 0.25, 0.2], [x - 0.2 + 0.2 * b, 1.345, 19.75]);
  }
  solids[CUP] = box([0.08, 0.1, 0.08], [-22.5 + 1.2, 1.5, 19.86]);
  for (let s = 0; s < STACKS; s++) {
    const x = -10.2 + 1.2 * (s % 18);
    const z = -10 + 1.2 * Math.floor(s / 18);
    const top = s === STACKS - 1 ? 0.1 + 0.25 + OVERHANG : 0.2;
    solids[stackId(s, 'low')] = box([0.5, 0.5, 0.5], [x, 0.25, z]);
    solids[stackId(s, 'mid')] = box([0.5, 0.5, 0.5], [x + 0.1, 0.75, z]);
    solids[stackId(s, 'top')] = box([0.5, 0.5, 0.5], [x + top, 1.25, z]);
  }
  expect(Object.keys(solids).length, 'the warehouse holds 1,000 solid parts').toBe(PARTS);
  const all: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 14, 34], target: [0, 0, 5], fov: 50, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    ...solids,
  };
  const items: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(all)) items[id] = { id, name: id, order: `a${pad(k++)}`, layer: LAYER, ...item };
  return {
    format: 1, profile: 'scene', title: 'A warehouse of 1,000 parts', description: 'A warehouse of 1,000 parts: a #3226 budget fixture.',
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the audit budget', order: 'a0' } },
    size: [640, 360], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items,
  };
}

export const AUDIT = 'req:01JB3226Q00000000000000001';
export const CHECK: JsonObject = { kind: 'geometry.audit', scope: 'scene', support: { gravity: [0, -1, 0], tolerance: 0.005, floating: ['floor'] } };
const DOC = '01JB3226D00000000000000001';
const CLAIM = 'claim:01JB3226C00000000000000001';

function scenario(evidence: string): JsonObject {
  return {
    evidence,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Claude Code: the audit budget', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main', document: warehouse() } },
    claims: { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements: [{ id: AUDIT, check: CHECK }] } },
    calls: Array.from({ length: CALLS }, () => ({ call: 'verdict', claim: CLAIM })),
  };
}

function runShow(bin: string, what: string): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3226-budget-evidence-'));
  try {
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario(evidence))}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' }); // deadline: one deep-show process of six scene audits; a hung one is stopped
    if (r.error && (r.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw blocked(`${what}: deep-show run could not start: ${r.error.message}`);
    if (r.error || r.status !== 0) throw blocked(`${what}: deep-show run did not finish (${r.signal ?? `exit ${r.status}`}): ${(r.stderr ?? '').slice(-3000)}`);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    const out = lines.length === 1 ? (JSON.parse(lines[0]!) as JsonValue) : null;
    if (!isObject(out) || out['ok'] !== true) throw blocked(`${what}: deep-show run gave no accepted answer line: ${(r.stdout ?? '').slice(0, 3000)}`);
    const replies = out['replies'];
    if (!Array.isArray(replies) || replies.length !== CALLS || !replies.every(isObject)) throw blocked(`${what}: deep-show run gave no reply per verdict: ${brief(replies)}`);
    return replies as JsonObject[];
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function auditRow(reply: JsonObject, what: string): JsonObject {
  const rows = Array.isArray(reply['requirements']) ? reply['requirements'].filter(isObject) : [];
  const row = rows.find((r) => r['id'] === AUDIT);
  if (!row) throw blocked(`${what}: the verdict has no row for the audit: ${brief(reply)}`);
  const result = String(row['result']);
  if (result === 'BLOCKED' || result === 'INVALID' || result === 'INCONCLUSIVE') throw blocked(`${what}: the audit is ${result}, so its time is no reading: ${brief(row, 3000)}`);
  const timing = row['timing'];
  const ms = isObject(timing) ? timing['check_ms'] : undefined;
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) throw blocked(`${what}: the audit row reads no timing.check_ms above 0: ${brief(timing ?? null)}`);
  return row;
}

export function headFindings(row: JsonObject, what: string): void {
  expect(row['result'], `${what}: the audit fails the warehouse on its two planted faults: ${brief(row, 3000)}`).toBe('FAIL');
  const issues = Array.isArray(row['issues']) ? row['issues'].filter(isObject) : [];
  const named = issues.map((i) => `${String(i['code'])} ${(Array.isArray(i['ids']) ? i['ids'] : []).map(String).join(',')}`).sort();
  expect(named, `${what}: the audit names the cup on the wall's face and the last stack's top block, and nothing else: ${brief(issues, 3000)}`).toEqual(EXPECTED);
  const unbalanced = issues.find((i) => i['code'] === 'geometry.unbalanced');
  expect(Math.abs(Number(unbalanced?.['by']) - OVERHANG), `${what}: the last top block's centre stands ${OVERHANG} m outside the block under it`).toBeLessThanOrEqual(1e-6);
}

export interface Run { reading: number; idle: number | null; load: Load; wallMs: number; each: number[] }

export function timedRun(b: Benchmark, bin: string, what: string, check: (row: JsonObject, what: string) => void): Run {
  const start = loadavg()[0]!;
  const mark = b.idleMark();
  const began = performance.now();
  const replies = runShow(bin, what);
  const wallMs = performance.now() - began;
  const idle = b.idleSince(mark);
  const load = { start, end: loadavg()[0]! };
  const each = replies.map((reply, k) => {
    const row = auditRow(reply, `${what}, audit ${k + 1}`);
    check(row, `${what}, audit ${k + 1}`);
    return (row['timing'] as JsonObject)['check_ms'] as number;
  });
  const timed = each.slice(1);
  const reading = (timed.reduce((a, c) => a + c, 0) / timed.length) * (1000 / PARTS);
  console.log(`${what}: audits read ${each.map((ms) => ms.toFixed(2)).join(', ')} ms; ${reading.toFixed(2)} ms per 1,000 parts over ${wallMs.toFixed(0)} ms, ${idle === null ? 'cores unread' : `${idle} thousandths of a core idle`}, load ${start} to ${load.end}`);
  return { reading, idle, load, wallMs, each };
}
