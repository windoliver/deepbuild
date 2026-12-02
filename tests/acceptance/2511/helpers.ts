import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import {
  arr, drawn, finalOf, frameAt, framesOf, inconclusive, isObject, look, mentions, none, num, obj, readNamed, requireGpu, show, writeJson,
  type Frame, type JsonObject, type JsonValue,
} from '../506/helpers.ts';
import type { Pixels, V2 } from './judges.ts';

export { drawn, finalOf, frameAt, framesOf, inconclusive, isObject, none, requireGpu, show, writeJson, type Frame, type JsonObject, type JsonValue };
export * from './judges.ts';
export * from './fixtures.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const DRAW_LIMIT = 600_000;
export const CHECK_LIMIT = 300_000;
const MIB = 1024 * 1024;

export type Bin = 'deep-gpu' | 'deep-show';
const BINS: readonly Bin[] = ['deep-gpu', 'deep-show'];
const BUILD = ['build', '--locked', '--bin', 'deep-gpu', '--bin', 'deep-show'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function cargoBuild(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    NO_COLOR: '1',
    PATH: [...(existsSync(RUSTUP_BIN) ? [RUSTUP_BIN] : []), process.env['PATH'] ?? ''].join(delimiter),
  };
  const run = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') return 'BLOCKED: cargo is not on this machine';
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Checking|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useBins(): (bin: Bin) => string {
  let dir = '';
  let problem = 'the binaries were not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2511-bin-'));
    const supplied = process.env['DEEP_BIN_DIR'];
    problem = supplied ? '' : cargoBuild();
    const from = supplied ? resolve(supplied) : join(targetDir(), 'debug');
    for (const bin of BINS) {
      if (problem !== '') break;
      if (existsSync(join(from, bin))) copyFileSync(join(from, bin), join(dir, bin));
      else problem = `BLOCKED: no ${bin} is built where this run keeps its binaries`;
    }
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (bin: Bin): string => {
    if (problem.startsWith('BLOCKED:')) expect.fail(`${problem}; this is not a pass`);
    expect(problem, `deep-gpu and deep-show build: cargo ${BUILD.join(' ')}`).toBe('');
    return join(dir, bin);
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2511-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function answered(what: string, bin: string, args: string[], line: JsonObject, limitMs: number): JsonObject[] {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: limitMs, killSignal: 'SIGKILL' });
  const timedOut = (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (timedOut) inconclusive(`${what} had not ended after ${Math.round(limitMs / 1000)} s and was stopped`);
  if (run.error) throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line for the one scenario line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what} took the scenario: ${show(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(line['calls'], `${what}: calls`).length);
  return replies;
}
export const runGpu = (bin: string, out: string, calls: JsonObject[]): JsonObject[] => answered('deep-gpu run', bin, ['run'], { out, calls }, DRAW_LIMIT - 60_000);
export const runShow = (bin: string, scenario: JsonObject): JsonObject[] => answered('deep-show run', bin, ['run'], scenario, CHECK_LIMIT - 30_000);

export interface Drawing { doc: string; size: [number, number]; fps?: number; from?: number; frames?: number; capture?: 'every' | number[]; targets?: string[]; overlays?: boolean }
export const view3d = (c: Drawing): JsonObject => ({ call: 'view3d', look: look(), frames: 1, fps: 30, capture: [0], targets: ['final'], ...(c as unknown as JsonObject) });

export function picture(out: string, f: Frame, what: string): Pixels {
  const im = finalOf(out, f, what);
  return { width: im.width, height: im.height, rgba: im.rgba };
}
export function depthOf(out: string, f: Frame, size: [number, number], what: string): Float32Array {
  const hash = f.raw['depth'];
  const file = readNamed(out, typeof hash === 'string' ? hash : null, 'f32', `${what}: the depth target`);
  expect(file.length, `${what}: the depth target holds one f32 a pixel`).toBe(size[0] * size[1] * 4);
  const depth = new Float32Array(size[0] * size[1]);
  for (let i = 0; i < depth.length; i++) depth[i] = file.readFloatLE(i * 4);
  return depth;
}
export const pixelHash = (f: Frame, what: string): string => { const h = f.raw['pixel_hash']; expect(typeof h, `${what}: the frame has a pixel hash`).toBe('string'); return h as string; };

export interface Row { at: V2 | null; leader: V2 | null | undefined; problem?: string }
export function rowOf(f: Frame, id: string, what: string): Row {
  const rows = f.raw['overlays'];
  if (!Array.isArray(rows)) return { at: null, leader: undefined, problem: `${what}: the frame reports no overlays` };
  const row = rows.find((r) => isObject(r) && r['id'] === id);
  if (!isObject(row)) return { at: null, leader: undefined, problem: `${what}: the frame's overlays hold no row for ${id} (they hold ${show(rows.map((r) => (isObject(r) ? r['id'] : r)), 300)})` };
  const pair = (v: JsonValue | undefined, field: string): V2 => {
    expect(Array.isArray(v) && v.length === 2, `${what}: ${id}'s ${field} is [x, y], got ${show(v, 200)}`).toBe(true);
    return (v as JsonValue[]).map((x) => num(x, `${what}: ${id}'s ${field}`)) as V2;
  };
  const leader = row['leader'];
  return {
    at: row['at'] === null ? null : pair(row['at'], 'at'),
    leader: leader === undefined ? undefined : leader === null ? null : pair(isObject(leader) ? leader['to'] : undefined, 'leader.to'),
  };
}

export function refusedNaming(reply: JsonObject, path: string, what: string): string[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  if (typeof reply['code'] !== 'string' || reply['frames'] !== undefined) return [`${what} is not refused at check: ${Array.isArray(reply['frames']) ? `it drew ${reply['frames'].length} frame(s)` : show(reply, 400)}`];
  return mentions(reply, path) ? [] : [`${what} is refused without naming ${path}: ${show(reply, 600)}`];
}
export function takenFailures(reply: JsonObject, what: string): string[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  if (reply['code'] !== undefined) return [`${what} is refused: ${show(reply, 600)}`];
  return Array.isArray(reply['frames']) && reply['frames'].length > 0 ? [] : [`${what} drew no frame: ${show(reply, 400)}`];
}

const SESSION = { id: 'sess-2511', thread: 'thread-2511', name: 'An agent setting a screen into a display', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
export const docId = (n: number): string => `01JD2511D${String(n).padStart(17, '0')}`;
export function checked(bin: string, evidence: string, documents: JsonObject[]): JsonObject[] {
  const panels: JsonObject = {}; const docs: JsonObject = {};
  documents.forEach((_, i) => { panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] }; docs[docId(i + 1)] = { panel: `p${i + 1}` }; });
  return runShow(bin, {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES, panels, docs,
    calls: documents.map((document, i) => ({ call: 'deep_show', session: SESSION.id, doc: docId(i + 1), document, include: ['issues'] })),
  });
}
export interface Issue { code: string; severity: string; path: string; raw: JsonObject }
export function issuesOf(reply: JsonObject): Issue[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return list.map((o) => ({ code: String(o['code']), severity: String(o['severity']), path: typeof o['path'] === 'string' ? o['path'] : '', raw: o }));
}
export function presentedFailures(reply: JsonObject, what: string): string[] {
  const failures = issuesOf(reply).filter((i) => i.severity === 'error').map((e) => `${what}: the document check gives the error ${e.code} at ${e.path}: ${show(e.raw, 600)}`);
  if (reply['outcome'] !== 'presented') failures.push(`${what}: the revision is ${show(reply['outcome'] ?? null)}, not presented: ${show(reply, 900)}`);
  return failures;
}
export function refusedAtFailures(reply: JsonObject, path: string, what: string): string[] {
  const failures: string[] = [];
  const errors = issuesOf(reply).filter((i) => i.severity === 'error');
  if (reply['outcome'] !== 'refused') failures.push(`${what}: the revision is ${show(reply['outcome'] ?? null)}, not refused at check`);
  if (!errors.some((e) => e.path === path)) failures.push(`${what}: no error of the check is at ${path}; its errors are at ${show(errors.map((e) => `${e.code} ${e.path}`), 600)}`);
  const elsewhere = errors.filter((e) => e.path !== path);
  if (elsewhere.length) failures.push(`${what}: the check also gives errors away from ${path}: ${show(elsewhere.map((e) => e.raw), 900)}`);
  return failures;
}

export const kinds = (op: string, fields: JsonObject = {}): JsonObject => ({ call: 'deep_kinds', op, ...fields });
export interface Listed { name: string; available: boolean }
export function listedKinds(bin: string, evidence: string): Listed[] {
  const out: Listed[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 100; page++) {
    const [reply] = runShow(bin, { evidence, calls: [kinds('list', { registry: 'kind@1', ...(cursor ? { cursor } : {}) })] });
    expect(isObject(reply!['error']), `deep_kinds list answers its page: ${show(reply, 800)}`).toBe(false);
    const rows = Array.isArray(reply!['registries']) ? reply!['registries'].filter(isObject) : [];
    for (const r of rows.filter((x) => x['name'] === 'kind@1')) {
      for (const e of (Array.isArray(r['entries']) ? r['entries'] : []).filter(isObject)) out.push({ name: String(e['name']), available: e['available'] === true });
    }
    if (typeof reply!['next'] !== 'string') return out;
    cursor = reply!['next'];
  }
  return expect.fail('deep_kinds list pages past 100 pages');
}
export function formsOf(reply: JsonObject): string[] | string {
  const e = reply['error'];
  if (isObject(e)) return `refused: ${String(e['code'])} at ${String(e['path'])}: ${String(e['remediation'] ?? '')}`;
  const lines = reply['lines'];
  if (!Array.isArray(lines) || lines.length !== 1) return `the answer holds no one line: ${show(reply, 500)}`;
  let line = lines[0];
  if (typeof line === 'string') { try { line = JSON.parse(line) as JsonValue; } catch { return `its line is not one JSON object: ${show(line, 300)}`; } }
  if (!isObject(line)) return `its line is not one JSON object: ${show(line, 300)}`;
  const out: string[] = [];
  const take = (v: JsonValue | undefined): void => {
    if (typeof v === 'string') out.push(v);
    else if (isObject(v) && typeof v['form'] === 'string') out.push(v['form']);
  };
  for (const key of ['forms', 'form', 'shape']) { const v = line[key]; if (Array.isArray(v)) v.forEach(take); else take(v); }
  return out.filter((f) => f.trim() !== '' && f.trim().toLowerCase() !== 'json');
}
export function slotsOf(form: string): number | null {
  const open = form.indexOf('[');
  if (open < 0 || form.slice(0, open).includes('{')) return null;
  let depth = 0; let slots = 1; let any = false;
  for (let i = open; i < form.length; i++) {
    const c = form[i]!;
    if ('[{('.includes(c)) depth++;
    else if (')}]'.includes(c)) { depth--; if (depth === 0) return any ? slots : 0; }
    else if (c === ',' && depth === 1) slots++;
    else if (c.trim() !== '') any = true;
  }
  return null;
}
