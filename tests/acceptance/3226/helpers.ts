import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
export const TIMEOUT = 3_600_000;

function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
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
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useBuild(): () => string {
  let dir = '';
  let made: { bin: string; error: string; ran: boolean } | undefined;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3226-bin-'));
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

export function mergeBaseShow(): string {
  const bin = process.env['DEEP_3226_BASE_SHOW'];
  if (!bin) inconclusive('DEEP_3226_BASE_SHOW names no deep-show built --features full at the merge base');
  return bin;
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3226-')); made.push(d); return d; };
}

export function run(bin: string, scenario: JsonObject): JsonObject[] {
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
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const PANELS: JsonObject = { main: { rect: [0, 0, 1280, 720] } };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const DOC = ulid('01JB3226D', 1);
const CLAIM = `claim:${ulid('01JB3226C', 1)}`;
const REQ = `req:${ulid('01JB3226Q', 1)}`;

export interface Audit { doc: JsonObject; check: JsonObject; planted?: string; packs?: JsonObject[] }

function scenarioOf(evidence: string, a: Audit, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS,
    docs: { [DOC]: { panel: 'main', document: a.doc } },
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: [{ id: REQ, check: a.check }] } },
    ...(a.planted ? { planted: a.planted } : {}), ...(a.packs ? { packs: a.packs } : {}), calls,
  };
}
const verdictCall: JsonObject = { call: 'verdict', claim: CLAIM };
const patchCall = (ops: JsonObject[]): JsonObject =>
  ({ call: 'deep_show', session: ALPHA.id, doc: DOC, patch: { patch: ulid('01JB3226P', 1), doc: DOC, base: 0, reason: 'the fix the scene audit names', ops } });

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
function rowOf(v: JsonObject, what: string): Row {
  const rows = Array.isArray(v['requirements']) ? v['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === REQ);
  expect(raw, `${what}: the verdict has a row for its requirement: ${brief(v)}`).toBeDefined();
  const issues = (Array.isArray(raw!['issues']) ? raw!['issues'] : []).map((x, i) => {
    const o = obj(x, `${what}: issues[${i}]`);
    return { code: String(o['code']), severity: String(o['severity']), ids: idsOf(o), raw: o };
  });
  return { result: String(raw!['result']), issues, raw: raw! };
}

export function audited(bin: string, evidence: string, a: Audit, what: string): Row {
  const [v] = run(bin, scenarioOf(evidence, a, [verdictCall]));
  return rowOf(v!, what);
}
export function auditedAfterPatch(bin: string, evidence: string, a: Audit, ops: JsonObject[], what: string): Row {
  const [patched, v] = run(bin, scenarioOf(evidence, a, [patchCall(ops), verdictCall]));
  expect(patched!['outcome'], `${what}: the fix, sent as a patch, is applied: ${brief(patched, 3000)}`).toBe('applied');
  return rowOf(v!, what);
}

export const raised = (row: Row): Issue[] => row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');
export const faultKey = (code: string, ids: readonly string[]): string => `${code} [${[...ids].sort().join(', ')}]`;
export const issueKeys = (row: Row): string[] => raised(row).map((i) => faultKey(i.code, i.ids));
const reported = (issues: readonly Issue[]): string => issues.map((i) => faultKey(i.code, i.ids)).join('; ') || 'nothing';

export function passFailures(row: Row, what: string): string[] {
  const failures: string[] = [];
  if (row.result !== 'PASS') failures.push(`${what} is ${row.result}, not PASS: ${brief(row.raw)}`);
  for (const i of raised(row)) failures.push(`${what} raises ${faultKey(i.code, i.ids)} (${i.severity}): ${brief(i.raw, 600)}`);
  return failures;
}
export function onlyFaultFailures(row: Row, code: string, ids: readonly string[], what: string): string[] {
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`${what} is ${row.result}, not FAIL: ${brief(row.raw)}`);
  const key = faultKey(code, ids);
  const all = raised(row);
  const found = all.filter((i) => faultKey(i.code, i.ids) === key);
  if (found.length !== 1) failures.push(`${what} reports ${found.length} ${key}, not one; it reports: ${reported(all)}`);
  for (const i of found) if (i.severity !== 'error') failures.push(`${what}: ${key} is a ${i.severity}, not an error`);
  for (const i of all) if (faultKey(i.code, i.ids) !== key) failures.push(`${what} reports ${faultKey(i.code, i.ids)}, which the fixture doesn't hold: ${brief(i.raw, 600)}`);
  return failures;
}
export function distanceFailures(row: Row, code: string, ids: readonly string[], by: number, within: number, what: string): string[] {
  const failures = onlyFaultFailures(row, code, ids, what);
  for (const i of raised(row).filter((x) => faultKey(x.code, x.ids) === faultKey(code, ids))) {
    const got = field(i.raw, 'by');
    if (typeof got !== 'number' || Math.abs(got - by) > within) failures.push(`${what}: ${faultKey(code, ids)} names by ${brief(got)}, not ${by} m within ${within} m: ${brief(i.raw, 600)}`);
  }
  return failures;
}

export function fixOps(issue: Issue): JsonObject[] | null {
  const fix = issue.raw['fix'];
  const list = Array.isArray(fix) ? fix : isObject(fix) && Array.isArray(fix['ops']) ? fix['ops'] : null;
  return list !== null && list.length > 0 && list.every(isObject) ? list : null;
}
export function placedBy(ops: readonly JsonObject[], id: string, pos: V3, what: string): V3 {
  const out: V3 = [...pos];
  for (const op of ops) {
    const path = op['path'];
    const ok = op['op'] === 'set' && op['id'] === id && typeof path === 'string' && path.startsWith(`items/${id}/at/`);
    expect(ok, `${what}: ${brief(op)} is a set at items/${id}/at`).toBe(true);
    if (path === `items/${id}/at/pos`) {
      const v = op['value'];
      expect(Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number'), `${what}: ${brief(op)} sets a position`).toBe(true);
      out.splice(0, 3, ...(v as number[]));
    } else {
      const k = /^items\/[^/]+\/at\/pos\/([012])$/.exec(path as string);
      expect(k !== null && typeof op['value'] === 'number', `${what}: ${brief(op)} sets the position or one of its axes`).toBe(true);
      out[Number(k![1])] = op['value'] as number;
    }
  }
  return out;
}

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

export const FLOATING = 'geometry.floating';
export const UNBALANCED = 'geometry.unbalanced';
export const PLANTED_ANY_CONTACT = 'support_counts_any_contact';
export const PLANTED_BOUNDS_OVERLAP = 'support_bounds_overlap_only';
export const PLANTED_MINUS_Y = 'support_reads_minus_y';

const LAYER = 'alpha-main';
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export function scene(title: string, items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, layer: LAYER, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #3226 acceptance fixture.`, size: [640, 480],
    requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: `agent:${ALPHA.thread}`, title: ALPHA.name, order: 'a0' } },
    items: out,
  };
}
export const sceneCheck = (gravity?: V3): JsonObject =>
  ({ kind: 'geometry.audit', scope: 'scene', support: { floating: ['floor'], ...(gravity ? { gravity } : {}) } });

const FLOOR = box([6, 0.2, 6], [0, -0.1, 0]);
const WALL = box([4, 2.5, 0.2], [0, 1.25, -2]);

export const CUP_AT: V3 = [0, 1.55, -1.859];
export const cupOnWall = (fixed: boolean): JsonObject => scene('A cup against a wall', {
  floor: FLOOR, wall: WALL,
  cup: box([0.08, 0.1, 0.08], CUP_AT, fixed ? { relations: { fixed_to: ['wall'] } } : {}),
});

export const bookUnderShelf = (): JsonObject => scene('A book under a shelf', {
  floor: FLOOR, wall: WALL,
  shelf: box([1, 0.04, 0.3], [0, 1.2, -1.75], { relations: { fixed_to: ['wall'] } }),
  book: box([0.2, 0.25, 0.15], [0, 1.054, -1.75]),
});

export const TABLE_EDGE = 1.5;
export const VASE_Y = 0.9;
export const VASE_Z = 1;
const TABLE = box([1, 0.75, 0.6], [1, 0.375, 1]);
const vase = (x: number): JsonObject => box([0.2, 0.3, 0.2], [x, VASE_Y, VASE_Z]);
export const vaseOnTable = (x: number): JsonObject => scene('A vase on a table', { floor: FLOOR, table: TABLE, vase: vase(x) });

export const plankOnBlocks = (both: boolean, x: number): JsonObject => scene('A plank on blocks', {
  floor: FLOOR,
  'block-left': box([0.2, 0.4, 0.3], [-0.8, 0.2, 0]),
  ...(both ? { 'block-right': box([0.2, 0.4, 0.3], [0.8, 0.2, 0]) } : {}),
  plank: box([2, 0.05, 0.3], [x, 0.425, 0]),
});

export const ROOM_ITEMS = ['floor', 'rug', 'wall', 'cup', 'table', 'vase'] as const;
export const roomYUp = (): JsonObject => scene('A room, +Y up', {
  floor: FLOOR,
  rug: box([0.6, 0.02, 6], [-2.6, 0.01, 0]),
  wall: WALL,
  cup: box([0.08, 0.1, 0.08], CUP_AT),
  table: TABLE,
  vase: vase(TABLE_EDGE + 0.02),
});
const zUpOf = ([x, y, z]: V3): V3 => [x, -z, y];
const zUpSizeOf = ([x, y, z]: V3): V3 => [x, z, y];
export function roomZUp(): JsonObject {
  const doc = roomYUp();
  const items = doc['items'] as Record<string, JsonObject>;
  for (const item of Object.values(items)) {
    const params = item['params'] as JsonObject;
    const at = item['at'] as JsonObject;
    params['size'] = zUpSizeOf(params['size'] as V3);
    at['pos'] = zUpOf(at['pos'] as V3);
  }
  return { ...doc, title: 'A room, +Z up' };
}

export const FIGURE_ON_MERGE_BASE: readonly string[] = ['geometry.floating [loose]'];
export const figureSideBySide = (): JsonObject => scene('Parts side by side', {
  base: box([0.2, 0.2, 0.2], [0, 1, 0]),
  a: box([0.2, 0.2, 0.2], [0.201, 1, 0]),
  b: box([0.2, 0.2, 0.2], [0.402, 1, 0]),
  loose: box([0.2, 0.2, 0.2], [1.5, 2, 0]),
});
export const FIGURE_CHECK: JsonObject = { kind: 'geometry.audit', support: { floating: ['base'] } };

export const CASTLE_FILE = join(REPO, 'packs', 'examples', 'castle.json');
export const CASTLE_PACKS = (): JsonObject[] => [{ id: 'deepbuild/composites', dir: join(REPO, 'packs', 'composites-1.0.0') }];
export function castle(): { doc: JsonObject; islands: string[] } {
  const doc = JSON.parse(readFileSync(CASTLE_FILE, 'utf8')) as JsonObject;
  const items = doc['items'] as Record<string, JsonObject>;
  const islands = Object.entries(items).filter(([, i]) => i['kind'] === 'composites.island@1').map(([id]) => id);
  return { doc, islands };
}

export function crowd(parts: number): JsonObject {
  const items: Record<string, JsonObject> = { floor: box([12, 0.2, 12], [0, -0.1, 0]) };
  const side = Math.ceil(Math.sqrt(parts - 1));
  for (let k = 0; k < parts - 1; k++) {
    const [i, j] = [k % side, Math.floor(k / side)];
    items[`crate-${k}`] = box([0.1, 0.1, 0.1], [-5.5 + i * 0.3, 0.05, -5.5 + j * 0.3]);
  }
  return scene('A thousand crates', items);
}
const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10'];
export function notReferenceMac(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
  return REFERENCE_MACS.includes(model) ? null : `not a reference Mac: ${model}`;
}
export const checkMs = (row: Row): number => {
  const t = row.raw['timing'];
  return isObject(t) && typeof t['check_ms'] === 'number' ? t['check_ms'] : Number.NaN;
};
