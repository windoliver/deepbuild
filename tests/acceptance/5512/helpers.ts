import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V2 = [number, number];
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #5512.067d36f4',
  2: 'AC2 #5512.abc5c043',
  3: 'AC3 #5512.b0063cf7',
  4: 'AC4 #5512.d921b2c0',
} as const;

export const SLOW = 3_600_000;

export interface Pack { id: string; version: string; dir: string }
const optics = (version: string): Pack => ({ id: 'deepbuild/optics', version, dir: join(REPO, 'packs', `optics-${version}`) });
export const PINNED = optics('1.0.0');
export const NEXT = optics('1.1.0');
export const RECIPE = 'optics.camera@1';
export const packAt = (p: Pack): string => `${p.id}@${p.version}`;

export type Planted = 'optics_fov_across_fitted_side' | 'optics_shift_y_by_height' | 'optics_shift_sign_reversed' | 'optics_rolled_shift_drawn';

export const REFERENCE = process.env['DEEP_5512_REFERENCE'] ?? '/opt/homebrew/bin/blender';

export const INSTANCE = 'shot';
export const CAMERA = `${INSTANCE}.camera`;
export const POINT_PX = 6;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} must fail this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
  }
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function record(label: string, value: JsonValue): void {
  console.log(`PROOF #5512 ${label}: ${JSON.stringify(value)}`);
}
export const fmt = (v: number, d = 2): string => (Object.is(v, -0) ? 0 : v).toFixed(d);
export const fmtPx = (p: V2): string => `(${fmt(p[0])}, ${fmt(p[1])}) px`;

export function fixture(name: string): JsonObject {
  return obj(JSON.parse(readFileSync(join(HERE, 'fixtures', name), 'utf8')) as JsonValue, `fixtures/${name}`);
}

const CARGO = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5512-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const run = spawnSync('cargo', CARGO, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${CARGO.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
    else copyFileSync(join(targetDir(), 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, SLOW);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-show builds: cargo ${CARGO.join(' ')}`).toBe('');
    return join(dir, 'deep-show');
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5512-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function packProblems(packs: readonly Pack[]): string[] {
  return packs.filter((p) => !existsSync(join(p.dir, 'pack.json'))).map((p) => `${packAt(p)} has no packs/optics-${p.version}/pack.json`);
}

export type Fit = 'AUTO' | 'HORIZONTAL' | 'VERTICAL';
export interface Words { lens: number; sensor_width: number; sensor_height: number; sensor_fit: Fit; location: V3; rotation_euler: V3 }
export type Shift = 'unwritten' | V2;
export interface Frame { id: string; size: V2; words: Words; shift: Shift; landmarks: Record<string, V3>; block?: boolean }

export const LEVEL: V3 = [Math.PI / 2, 0, 0];
export const ROLLED: V3 = [Math.PI / 2, (10 * Math.PI) / 180, 0];
export const ours = (p: V3): V3 => [p[0], p[2], -p[1]];
export const writes = (s: Shift): string => (s === 'unwritten' ? 'shift_x and shift_y unwritten' : `(shift_x, shift_y) = (${s[0]}, ${s[1]})`);

export function cameraParams(f: Frame): JsonObject {
  const params: JsonObject = { ...f.words, aspect: f.size[0] / f.size[1] } as unknown as JsonObject;
  if (f.shift !== 'unwritten') { params['shift_x'] = f.shift[0]; params['shift_y'] = f.shift[1]; }
  return params;
}

const DARK: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const BLOCK_MAT: JsonObject = { kind: 'material@1', params: { base_color: [0.8, 0.35, 0.2, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } };
const BLOCK: JsonObject = { kind: 'mark.box@1', params: { size: [1.2, 0.8, 0.6] }, at: { pos: [-1.5, 0.2, -1.5] }, material: 'block-mat' };
const landmark = (p: V3): JsonObject => ({ kind: 'mark.point@1', params: { size: POINT_PX, paint: { fill: { role: 'accent' } } }, at: { pos: ours(p) } });

export function frameDoc(f: Frame, pack: Pack): JsonObject {
  const all: Record<string, JsonObject> = { sky: DARK, [INSTANCE]: { kind: RECIPE, params: cameraParams(f) } };
  if (f.block) { all['block-mat'] = BLOCK_MAT; all['block'] = BLOCK; }
  for (const [id, p] of Object.entries(f.landmarks)) all[id] = landmark(p);
  const items: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(all)) items[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title: `Lens shift: ${f.id}`, description: `${f.id}: a #5512 acceptance frame.`,
    size: [...f.size], camera: CAMERA, requires: { modules: { scene3d: '^1' } }, packs: [packAt(pack)], items,
  };
}

const SESSION = { id: 'sess-5512', thread: 'thread-5512', name: 'Claude Code: lens shift', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 },
  { pid: 3000, ppid: 1, start: 100 },
  { pid: 3001, ppid: 3000, start: 110 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const docId = (i: number): string => `01JB5512D${String(i + 1).padStart(17, '0')}`;

export interface Shown { frame: Frame; pack: Pack; reply: JsonObject }

export function showFrames(bin: string, evidence: string, frames: readonly (readonly [Frame, Pack])[], planted?: Planted): Shown[] {
  const docs: JsonObject = {};
  const panels: JsonObject = {};
  const calls: JsonObject[] = frames.map(([f, pack], i) => {
    docs[docId(i)] = { panel: `p${i + 1}` };
    panels[`p${i + 1}`] = { rect: [0, 0, 800, 600] };
    return { call: 'deep_show', session: SESSION.id, doc: docId(i), document: frameDoc(f, pack), include: ['issues', 'pixels'] };
  });
  const packs = [...new Map(frames.map(([, p]) => [packAt(p), p])).values()];
  const sc: JsonObject = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    processes: PROCESSES, panels, docs, calls, packs: packs.map((p) => ({ id: p.id, dir: p.dir })),
  };
  if (planted) sc['planted'] = planted;
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: SLOW - 120_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-show run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `deep-show run exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one output line per input line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  expect(answer['ok'], `deep-show run refused the scenario: ${brief(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-show run: replies').map((r, i) => obj(r, `deep-show run: replies[${i}]`));
  expect(replies.length, 'deep-show run: one reply per call').toBe(calls.length);
  return frames.map(([frame, pack], i) => ({ frame, pack, reply: replies[i]! }));
}

interface Entry { code: string; severity: string; path: string; raw: JsonObject }
function entries(reply: JsonObject, key: 'issues' | 'notices'): Entry[] {
  const list = reply[key];
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).map((o) => ({ code: String(o['code']), severity: String(o['severity'] ?? ''), path: typeof o['path'] === 'string' ? o['path'] : '', raw: o }));
}

export interface Reading { at: Map<string, V2>; hash: string; camera: JsonObject; pack: string }

export function readingOf(s: Shown): { reading?: Reading; problem?: string } {
  const { reply, frame } = s;
  const name = `${frame.id} (${packAt(s.pack)}, ${writes(frame.shift)})`;
  if (reply['outcome'] !== 'presented') {
    return { problem: `${name}: the revision is ${String(reply['outcome'])}, not presented (${String(reply['reason'] ?? '')}); its issues were ${brief(entries(reply, 'issues').map((e) => e.raw))}` };
  }
  const errors = entries(reply, 'issues').filter((e) => e.severity === 'error');
  if (errors.length > 0) return { problem: `${name}: presented with error issues ${brief(errors.map((e) => e.raw))}` };
  const rows = Array.isArray(reply['expansions']) ? reply['expansions'].filter(isObject) : [];
  const row = rows.find((r) => r['instance'] === INSTANCE);
  const derived = row && isObject(row['derived']) ? row['derived'][CAMERA] : undefined;
  if (!row || !isObject(derived) || derived['kind'] !== 'camera@1' || !isObject(derived['params'])) {
    return { problem: `${name}: ${INSTANCE} expands to no camera@1 ${CAMERA}; its expansions were ${brief(rows)}` };
  }
  const snapshots = Array.isArray(reply['snapshots']) ? reply['snapshots'].filter(isObject) : [];
  const hash = snapshots[0]?.['sha256'];
  if (typeof hash !== 'string') return { problem: `${name}: no frame was drawn (snapshots ${brief(reply['snapshots'])}, reason ${brief(reply['reason'])})` };
  const at = new Map<string, V2>();
  for (const r of Array.isArray(reply['visible']) ? reply['visible'].filter(isObject) : []) {
    const b = r['box'];
    if (typeof r['id'] === 'string' && Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number')) {
      const [x, y, w, h] = b as number[];
      at.set(r['id'], [x! + w! / 2, y! + h! / 2]);
    }
  }
  const missing = Object.keys(frame.landmarks).filter((id) => !at.has(id));
  if (missing.length > 0) return { problem: `${name}: the drawn frame's visible table lists no ${missing.join(', ')} (it lists ${[...at.keys()].join(', ') || 'nothing'})` };
  return { reading: { at, hash, camera: derived['params'], pack: String(row['pack']) } };
}

export function readingsOf(shown: readonly Shown[]): { readings: Reading[]; problems: string[] } {
  const readings: Reading[] = [];
  const problems: string[] = [];
  for (const s of shown) {
    const { reading, problem } = readingOf(s);
    if (problem) problems.push(problem);
    else {
      readings.push(reading!);
      if (reading!.pack !== packAt(s.pack)) problems.push(`${s.frame.id}: ${INSTANCE} resolved through ${reading!.pack}, not ${packAt(s.pack)}`);
    }
  }
  return { readings, problems };
}

export function landmarkProblems(name: string, got: Map<string, V2>, want: Map<string, V2>, tolerance: number): string[] {
  const out: string[] = [];
  for (const [id, w] of want) {
    const g = got.get(id);
    if (!g) out.push(`${name}: ${id} is not read`);
    else if (Math.abs(g[0] - w[0]) > tolerance || Math.abs(g[1] - w[1]) > tolerance) out.push(`${name}: ${id} lands at ${fmtPx(g)}, not ${fmtPx(w)} (within ${tolerance} px)`);
  }
  return out;
}

export function cameraProblems(name: string, got: JsonObject, want: JsonObject, tolerance: number): string[] {
  const out: string[] = [];
  const flat = (v: JsonValue | undefined): number[] | null => {
    if (typeof v === 'number') return [v];
    if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return v as number[];
    return null;
  };
  for (const key of Object.keys(want)) {
    const [g, w] = [got[key], want[key]];
    const [gn, wn] = [flat(g), flat(w)];
    if (gn && wn && gn.length === wn.length) {
      if (gn.some((x, k) => Math.abs(x - wn[k]!) > tolerance)) out.push(`${name}: the camera's ${key} is ${brief(g)}, not ${brief(w)}`);
    } else if (JSON.stringify(g) !== JSON.stringify(w)) {
      out.push(`${name}: the camera's ${key} is ${brief(g)}, not ${brief(w)}`);
    }
  }
  return out;
}

export function refusalProblems(reply: JsonObject, word: string): string[] {
  const path = `items/${INSTANCE}/params/${word}`;
  const all = [...entries(reply, 'issues'), ...entries(reply, 'notices')];
  const out: string[] = [];
  if (!all.some((e) => e.path === path || e.path.startsWith(`${path}/`))) {
    out.push(`${INSTANCE}: no issue or notice at ${path} refuses the roll with a nonzero shift; the revision's issues and notices were ${brief(all.map((e) => e.raw))}`);
  }
  const rows = Array.isArray(reply['expansions']) ? reply['expansions'].filter(isObject) : [];
  const row = rows.find((r) => r['instance'] === INSTANCE);
  const drawn = row && isObject(row['derived']) ? Object.keys(row['derived']) : [];
  if (reply['outcome'] === 'presented' && drawn.length > 0) out.push(`${INSTANCE}: the rolled camera with a nonzero shift is drawn as ${drawn.join(', ')} at ${word}`);
  return out;
}

export interface Projected { version: string; frames: Map<string, V2[]> }

export function project(frames: readonly { id: string; size: V2; words: Words; shift: V2; points: V3[] }[], scratch: string): Projected {
  if (!existsSync(REFERENCE)) blocked(`the independent reference camera projection, ${REFERENCE} (DEEP_5512_REFERENCE), is absent`);
  const source = join(scratch, 'reference-in.json');
  const sink = join(scratch, 'reference-out.json');
  const spec = { frames: frames.map((f) => ({ id: f.id, size: f.size, camera: { ...f.words, shift_x: f.shift[0], shift_y: f.shift[1] }, points: f.points })) };
  writeFileSync(source, JSON.stringify(spec));
  const run = spawnSync(REFERENCE, ['-b', '--factory-startup', '--python', join(HERE, 'reference.py'), '--', source, sink], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error || run.status !== 0 || !existsSync(sink)) {
    blocked(`the reference ${REFERENCE} did not project the frames (${run.error?.message ?? `exit ${run.status}`}): ${(run.stderr ?? '').slice(-1500)} ${(run.stdout ?? '').slice(-1500)}`);
  }
  const out = obj(JSON.parse(readFileSync(sink, 'utf8')) as JsonValue, 'the reference output');
  const projected = new Map<string, V2[]>();
  for (const f of arr(out['frames'], 'the reference frames').map((v, i) => obj(v, `reference frames[${i}]`))) {
    projected.set(String(f['id']), arr(f['px'], `reference ${String(f['id'])}.px`).map((p) => p as V2));
  }
  return { version: String(out['version']), frames: projected };
}
