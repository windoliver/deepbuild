import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { faceEdges, triArea, triAt, weld, type V3 } from './reference.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #1927.2d05a272',
  2: 'AC2 #1927.cbc83e76',
  3: 'AC3 #1927.926bba4d',
  4: 'AC4 #1927.32d89ee7',
  5: 'AC5 #1927.f026d39c',
  6: 'AC6 #1927.25628112',
  7: 'AC7 #1927.cc83766a',
} as const;

export const SLOW = 900_000;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe('string');
  return value as string;
}
export function v3(value: JsonValue | undefined, what: string): V3 {
  const a = arr(value, what);
  expect(a.length, `${what} has three numbers`).toBe(3);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const CARGO = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];

export function useShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1927-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const run = spawnSync('cargo', CARGO, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${CARGO.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', exe('deep-show')), join(dir, exe('deep-show')));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo ${CARGO.join(' ')}`).toBe('');
    return join(dir, exe('deep-show'));
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1927-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export type ShowPlanted =
  | 'bevel_profile_ignored' | 'bevel_profile_unchecked' | 'bevel_miter_ignored' | 'bevel_corner_edge_sum'
  | 'bevel_vertices_cut_edges' | 'bevel_weight_larger' | 'bevel_weight_unscaled' | 'bevel_miter_first_corner';

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: bevel profiles', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 },
  { pid: 3000, ppid: 1, start: 100 },
  { pid: 3001, ppid: 3000, start: 110 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
export const docId = (n: number): string => `01JB1927D${String(n).padStart(17, '0')}`;

export function scenario(evidence: string, docs: readonly string[], calls: JsonObject[], planted?: ShowPlanted): JsonObject {
  const docsOut: JsonObject = {};
  const panels: JsonObject = {};
  docs.forEach((id, i) => {
    docsOut[id] = { panel: `p${i + 1}` };
    panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] };
  });
  const out: JsonObject = {
    evidence,
    sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: ALPHA.process } },
    processes: PROCESSES, panels, docs: docsOut, calls,
  };
  if (planted) out['planted'] = planted;
  return out;
}

export function runShow(bin: string, sc: JsonObject): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: SLOW - 60_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-show run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `deep-show run exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one output line per input line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  expect(answer['ok'], `deep-show run refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-show run: replies').map((r, i) => obj(r, `deep-show run: replies[${i}]`));
  expect(replies.length, 'deep-show run: one reply per call').toBe(arr(sc['calls'], 'the calls').length);
  return replies;
}

export function sceneDoc(title: string, items: Record<string, JsonObject>): JsonObject {
  const all: Record<string, JsonObject> = { cam: { kind: 'camera@1', params: { projection: 'perspective', position: [3, 3, 4], target: [0, 0.5, 0], fov: 40 } }, ...items };
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(all)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #1927 acceptance fixture.`, size: [480, 360], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, items: withIds,
  };
}

export const show = (doc: string, document: JsonObject): JsonObject =>
  ({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] });

export interface GeometryOptions { estimate_only?: boolean; blocks?: 1; rotate_corners?: number }
export const geometryCall = (doc: string, items: string[], o: GeometryOptions = {}): JsonObject =>
  ({ call: 'geometry', doc, items, t: '0s', ...(o as JsonObject) });

export interface Issue { code: string; severity: string; path: string; raw: JsonObject }
const issueList = (list: JsonValue, what: string): Issue[] => arr(list, `${what}: issues`).map((v, i) => {
  const o = obj(v, `${what}: issues[${i}]`);
  return { code: str(o['code'], `${what}: issues[${i}].code`), severity: str(o['severity'], `${what}: issues[${i}].severity`), path: typeof o['path'] === 'string' ? o['path'] : '', raw: o };
});
export function issues(reply: JsonObject, what: string): Issue[] {
  return issueList(reply['issues'] ?? [], what);
}
export function allIssues(evidence: string, reply: JsonObject, what: string): Issue[] {
  const sha = str(reply['issues_evidence'], `${what}: issues_evidence`);
  const bytes = readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)));
  expect(createHash('sha256').update(bytes).digest('hex'), `${what}: the evidence at ${sha} holds the bytes it names`).toBe(sha);
  return issueList(JSON.parse(bytes.toString('utf8')) as JsonValue, `${what}: the issues at ${sha}`);
}
export const errors = (list: Issue[]): Issue[] => list.filter((i) => i.severity === 'error');
export function admitted(reply: JsonObject, what: string): void {
  expect(errors(issues(reply, what)).map((e) => JSON.stringify(e.raw)), `${what}: no error issue`).toEqual([]);
  const skipped = arr(reply['notices'] ?? [], `${what}: notices`).filter((n) => isObject(n) && n['code'] === 'unknown_kind');
  expect(skipped.map((n) => JSON.stringify(n)), `${what}: no item skipped as an unknown kind`).toEqual([]);
  expect(reply['outcome'], `${what}: presented, got ${shown(reply)}`).toBe('presented');
}
export const namesItem = (issue: Issue, id: string): boolean => issue.path === `items/${id}` || issue.path.startsWith(`items/${id}/`);
export interface Row { id: string; raw: JsonObject }
export interface MeshRow extends Row { positions: V3[]; normals: V3[]; indices: number[] }

export function rowOf(reply: JsonObject, id: string, what: string): JsonObject {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const rows = arr(reply['items'], `${what}: items`).map((r, i) => obj(r, `${what}: items[${i}]`));
  const row = rows.find((r) => r['id'] === id);
  expect(row, `${what}: the reply holds ${id}: ${shown(reply)}`).toBeDefined();
  return row!;
}
export const buildsOf = (reply: JsonObject, what: string): number => num(reply['builds'], `${what}: builds`);
export function declaredOf(reply: JsonObject, id: string, what: string): { vertices: number; points: number; edges: number; faces: number } {
  const d = obj(rowOf(reply, id, what)['declared'], `${what}: ${id}.declared`);
  return {
    vertices: num(d['vertices'], `${what}: ${id}.declared.vertices`),
    points: typeof d['points'] === 'number' ? d['points'] : NaN,
    edges: typeof d['edges'] === 'number' ? d['edges'] : NaN,
    faces: typeof d['faces'] === 'number' ? d['faces'] : NaN,
  };
}
export function meshRow(reply: JsonObject, id: string, what: string): MeshRow {
  const o = rowOf(reply, id, what);
  const positions = arr(o['positions'], `${what}: ${id}.positions`).map((p, k) => v3(p, `${what}: ${id}.positions[${k}]`));
  const normals = arr(o['normals'], `${what}: ${id}.normals`).map((p, k) => v3(p, `${what}: ${id}.normals[${k}]`));
  const indices = arr(o['indices'], `${what}: ${id}.indices`).map((x, k) => num(x, `${what}: ${id}.indices[${k}]`));
  expect(normals.length, `${what}: ${id} has one normal per position`).toBe(positions.length);
  expect(indices.length % 3, `${what}: ${id}.indices hold whole triangles`).toBe(0);
  expect(indices.every((i) => Number.isInteger(i) && i >= 0 && i < positions.length), `${what}: ${id}.indices index its positions`).toBe(true);
  return { id, raw: o, positions, normals, indices };
}
export function facesOf(row: MeshRow, what: string): number[] {
  const f = arr(row.raw['faces'], `${what}: ${row.id}.faces`).map((x, k) => num(x, `${what}: ${row.id}.faces[${k}]`));
  expect(f.length, `${what}: ${row.id} has one face per triangle`).toBe(row.indices.length / 3);
  return f;
}
export const blocksOf = (row: MeshRow, what: string): number => num(row.raw['blocks'], `${what}: ${row.id}.blocks`);

export interface Counts { V: number; E: number; F: number }
export function builtCounts(row: MeshRow, what: string): Counts {
  const faces = facesOf(row, what);
  return { V: weld(row.positions).points.length, E: faceEdges(row.positions, row.indices, faces).size, F: new Set(faces).size };
}
export function countProblems(id: string, got: Counts, want: Counts, when: string): string[] {
  const out: string[] = [];
  if (got.V !== want.V) out.push(`${id}: ${got.V} welded points ${when}, not ${want.V}`);
  if (got.E !== want.E) out.push(`${id}: ${got.E} edges ${when}, not ${want.E}`);
  if (got.F !== want.F) out.push(`${id}: ${got.F} faces ${when}, not ${want.F}`);
  if (got.V - got.E + got.F !== 2) out.push(`${id}: V − E + F = ${got.V} − ${got.E} + ${got.F} = ${got.V - got.E + got.F} ${when}, not 2`);
  return out;
}

export function planeArea(row: MeshRow, axis: number, at: number, tol = 1e-9): number {
  let area = 0;
  for (let t = 0; 3 * t < row.indices.length; t++) {
    const tri = triAt(row.indices, t).map((i) => row.positions[i]!) as [V3, V3, V3];
    if (tri.every((p) => Math.abs(p[axis]! - at) <= tol)) area += triArea(...tri);
  }
  return area;
}

export function nearestPoint(row: MeshRow, want: V3): { at: V3; d: number } {
  let at: V3 = [NaN, NaN, NaN]; let d = Infinity;
  for (const p of row.positions) {
    const e = Math.hypot(p[0] - want[0], p[1] - want[1], p[2] - want[2]);
    if (e < d) { d = e; at = p; }
  }
  return { at, d };
}

export const namesField = (issue: Issue, field: string): boolean =>
  JSON.stringify(issue.raw).includes(`"field":"${field}"`) || issue.path.endsWith(`/${field}`);
export const namesPoint = (issue: Issue, point: number): boolean => new RegExp(`"point":${point}(?![0-9.])`).test(JSON.stringify(issue.raw));

export function checkRefusal(evidence: string, reply: JsonObject, geometry: JsonObject, id: string, what: string, code: string, names: (i: Issue) => boolean, label: string): string[] {
  const out: string[] = [];
  if (reply['outcome'] !== 'refused') out.push(`${id}: ${what} is ${String(reply['outcome'])}, not refused at check`);
  else {
    const every = errors(allIssues(evidence, reply, what));
    if (!every.some((i) => i.code === code && (namesItem(i, id) || i.raw['item'] === id) && names(i))) out.push(`${id}: ${what} has no ${code} error under items/${id} naming ${label}; its issues were ${shown(every.map((i) => i.raw))}`);
  }
  const builds = geometry['builds'];
  if (builds !== undefined && builds !== 0) out.push(`${id}: the geometry call after it reports ${shown(builds)} builds, not 0`);
  const rows = Array.isArray(geometry['items']) ? geometry['items'] : [];
  if (rows.some((r) => isObject(r) && Array.isArray(r['positions']) && r['positions'].length > 0)) out.push(`${id}: the geometry call after it built a mesh`);
  return out;
}
