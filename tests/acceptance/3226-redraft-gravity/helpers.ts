import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
type Fixed3 = readonly [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
export const TIMEOUT = 3_600_000;

function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function some(failures: readonly string[], what: string): void {
  expect(failures.length, `${what}: the assertion found nothing wrong`).toBeGreaterThan(0);
}
function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useBuild(): () => string {
  let dir = '';
  let made: { bin: string; error: string; ran: boolean } | undefined;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3226-gravity-bin-'));
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) { made = { bin: '', error: `cargo could not run: ${r.error.message}`, ran: false }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      made = { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, ran: true };
      return;
    }
    const bin = join(dir, SHOW);
    copyFileSync(join(TARGET, 'debug', SHOW), bin);
    made = { bin, error: '', ran: true };
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    if (!made) throw Error('the build never ran');
    if (!made.ran) inconclusive(made.error);
    expect(made.error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.bin;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3226-gravity-')); made.push(d); return d; };
}

function run(bin: string, scenario: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} run: ${r.error.message}`);
  expect(timedOut, `${SHOW} run finished within its timeout`).toBe(false);
  expect(r.status, `${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${SHOW} run: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${SHOW} run: the answer`);
  expect(out['ok'], `${SHOW} run refused the scenario${scenario['planted'] ? ` (planted ${String(scenario['planted'])})` : ''}: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${SHOW} run: replies`).map((v, i) => obj(v, `${SHOW} run: replies[${i}]`));
  expect(replies.length, `${SHOW} run: one reply per call`).toBe(arr(scenario['calls'], 'the calls').length);
  return replies;
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: support', process: { pid: 4100, start: 1_000 } } as const;
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB3226D', 1);
const CLAIM = `claim:${ulid('01JB3226C', 1)}`;
const REQ = `req:${ulid('01JB3226Q', 1)}`;

export interface Audit { doc: JsonObject; check: JsonObject; planted?: string }

function scenarioOf(evidence: string, a: Audit): JsonObject {
  return {
    evidence,
    sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main', document: a.doc } },
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: [{ id: REQ, check: a.check }] } },
    ...(a.planted ? { planted: a.planted } : {}),
    calls: [{ call: 'verdict', claim: CLAIM }],
  };
}

export interface Issue { code: string; severity: string; ids: string[]; raw: JsonObject }
export interface Row { result: string; issues: Issue[]; raw: JsonObject }

function field(o: JsonObject, name: string): JsonValue | undefined {
  if (name in o) return o[name];
  const actual = o['actual'];
  return isObject(actual) ? actual[name] : undefined;
}
function idsOf(issue: JsonObject): string[] {
  const v = field(issue, 'ids');
  const list = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return [...new Set(list.map((s) => s.split('#')[0]!))].sort();
}

export function audited(bin: string, evidence: string, a: Audit, what: string): Row {
  const [v] = run(bin, scenarioOf(evidence, a));
  const rows = Array.isArray(v!['requirements']) ? v!['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === REQ);
  expect(raw, `${what}: the verdict has a row for its requirement: ${brief(v)}`).toBeDefined();
  const issues = (Array.isArray(raw!['issues']) ? raw!['issues'] : []).map((x, i) => {
    const o = obj(x, `${what}: issues[${i}]`);
    return { code: String(o['code']), severity: String(o['severity']), ids: idsOf(o), raw: o };
  });
  return { result: String(raw!['result']), issues, raw: raw! };
}

export const FLOATING = 'geometry.floating';
export const UNBALANCED = 'geometry.unbalanced';
export const PLANTED_MINUS_Y = 'support_reads_minus_y';

const raised = (row: Row): Issue[] => row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');
const faultKey = (code: string, ids: readonly string[]): string => `${code} [${[...ids].sort().join(', ')}]`;
export const issueKeys = (row: Row): string[] => raised(row).map((i) => faultKey(i.code, i.ids));

export function issuesByItemFailures(expected: Row, got: Row, items: readonly string[], what: string): string[] {
  const listOf = (row: Row, id: string): string[] => raised(row).filter((i) => i.ids.includes(id)).map((i) => {
    const by = field(i.raw, 'by');
    return `${faultKey(i.code, i.ids)}${i.code === UNBALANCED && typeof by === 'number' ? ` by ${by.toFixed(9)}` : ''}`;
  }).sort();
  const failures: string[] = [];
  for (const id of items) {
    const [a, b] = [listOf(expected, id), listOf(got, id)];
    if (JSON.stringify(a) !== JSON.stringify(b)) failures.push(`${id}: ${what} raises ${b.join('; ') || 'nothing'}, where gravity along −Y raises ${a.join('; ') || 'nothing'}`);
  }
  return failures;
}

export const sceneCheck = (gravity: V3): JsonObject => ({ kind: 'geometry.audit', scope: 'scene', support: { floating: ['floor'], gravity } });

const LAYER = 'alpha-main';
const ROOM: readonly (readonly [id: string, size: Fixed3, pos: Fixed3])[] = [
  ['floor', [6, 0.2, 6], [0, -0.1, 0]],
  ['rug', [0.6, 0.02, 6], [-2.6, 0.01, 0]],
  ['wall', [4, 2.5, 0.2], [0, 1.25, -2]],
  ['cup', [0.08, 0.1, 0.08], [0, 1.55, -1.859]],
  ['table', [1, 0.75, 0.6], [1, 0.375, 1]],
  ['vase', [0.2, 0.3, 0.2], [1.52, 0.9, 1]],
];
export const ROOM_ITEMS: readonly string[] = ROOM.map(([id]) => id);

function room(title: string, sizeOf: (v: Fixed3) => V3, posOf: (v: Fixed3) => V3): JsonObject {
  const items: JsonObject = {};
  ROOM.forEach(([id, size, pos], k) => {
    items[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, kind: 'mark.box@1', params: { size: sizeOf(size) }, at: { pos: posOf(pos) } };
  });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #3226 acceptance fixture.`, size: [640, 480],
    requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: `agent:${ALPHA.thread}`, title: ALPHA.name, order: 'a0' } },
    items,
  };
}
export const roomYUp = (): JsonObject => room('A room, +Y up', ([x, y, z]) => [x, y, z], ([x, y, z]) => [x, y, z]);
export const roomZUp = (): JsonObject => room('A room, +Z up', ([x, y, z]) => [x, z, y], ([x, y, z]) => [x, 0 - z, y]);
