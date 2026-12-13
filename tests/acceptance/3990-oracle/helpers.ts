import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pt = [number, number];
export type Rgb = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;
const RUN_TIMEOUT = 1_800_000;
export const BUILD_TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #3990.043633b6',
  2: 'AC2 #3990.a1a73cd1',
  3: 'AC3 #3990.1f2c57b6',
} as const;

export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${show(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
export function once<T>(make: () => T): () => T {
  let done: { value: T } | null = null;
  return () => (done ??= { value: make() }).value;
}
export const fieldsOf = (o: JsonObject, keys: string[]): JsonObject =>
  Object.fromEntries(keys.map((k) => [k, k in o ? o[k]! : '(missing)']));

let binDir = '';
let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  if (!binDir) binDir = mkdtempSync(join(tmpdir(), 'deep-3990-oracle-bin-'));
  const bin = join(binDir, 'deep-show');
  const args = ['cargo', 'build', '--locked', '--bin', 'deep-show'];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  const tail = (run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Downloaded|Downloading|Finished|^warning/.test(l)).join('\n').slice(-3000);
  const error = run.error ? `scripts/lease could not run: ${run.error.message}` : run.status === 0 ? '' : `scripts/lease ${args.join(' ')} exited ${run.status}: ${tail}`;
  if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  built = { bin, error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
}
export function binOf(): string {
  const { bin, error } = build();
  if (/cargo: (command )?not found|No such file or directory.*cargo/.test(error)) throw Error(`BLOCKED: this machine has no cargo (${error}); this is not a pass`);
  expect(error, 'deep-show builds: scripts/lease cargo build --locked --bin deep-show').toBe('');
  return bin;
}
afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; built = null; });

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3990-oracle-')); made.push(d); return d; };
}

const FLICKS = 705_600_000;
const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const DISPLAY: Pt = [1600, 900];
const SESSION = 'sess-3990';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-3990', name: 'Claude Code: game containers', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB3990${String(n).padStart(18, '0')}`;

export function figure(id: string, size: Pt, items: JsonObject[]): JsonObject {
  const cam: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [size[0] / 2, size[1] / 2, 0], view_width: size[0] } };
  return {
    format: 1, id, profile: 'figure', title: `#3990 oracle ${id}`, description: `The #3990 Oracle lane's document ${id}.`, size, seed: 3990, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: Object.fromEntries([cam, ...items].map((i) => [String(i['id']), i])),
  };
}
export const item = (id: string, kind: string, order: string, params: JsonObject): JsonObject => ({ id, kind, name: id, order, params });
export const accentRect = (id: string, order: string, box: number[]): JsonObject => item(id, 'rect@1', order, { box, paint: { fill: { role: 'accent' } } });

export interface Panel { doc: string; size: Pt }
export function scenario(evidence: string, panels: Panel[], calls: JsonObject[]): JsonObject {
  const p: JsonObject = {};
  const d: JsonObject = {};
  panels.forEach((x, i) => { p[`p${i + 1}`] = { rect: [0, 0, x.size[0], x.size[1]] }; d[x.doc] = { panel: `p${i + 1}` }; });
  return { evidence, sessions: SESSIONS, processes: PROCESSES, panels: p, docs: d, clock: CLOCK, display: DISPLAY, calls };
}

export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  constructor(public panel = 'p1') {}
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  show(doc: string, document: JsonObject, removes: string[] = []): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'], ...(removes.length ? { removes } : {}) }, this.calls.length ? 200 : 0.001);
  }
  scope(panel = this.panel): number { return this.add({ call: 'scope', panel }, 100); }
  input(event: JsonObject, gapMs = 100): number { return this.add({ call: 'input', panel: this.panel, event }, gapMs); }
  key(key: string): number { return this.input({ type: 'key', key }); }
  pad(button: string): number { this.input({ type: 'pad', button, value: 1 }, 60); return this.input({ type: 'pad', button, value: 0 }, 40); }
  click(p: Pt): number { this.input({ type: 'down', pos: p }, 200); return this.input({ type: 'up', pos: p }, 60); }
  wheel(p: Pt, delta: Pt): number { return this.input({ type: 'scroll', phase: 'change', pos: p, delta }); }
  view(): number { return this.add({ call: 'view', panel: this.panel }, 50); }
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

function issuesOf(reply: JsonObject): JsonObject[] {
  const list = reply['issues'];
  return Array.isArray(list) ? list.filter(isObject) : [];
}
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  const errors = issuesOf(reply).filter((i) => i['severity'] === 'error');
  expect(errors, `${what} is presented with no error`).toEqual([]);
}
export function play(bin: string, evidence: string, s: Script, panels: Panel[], what: string): JsonObject[] {
  const r = runShow(bin, scenario(evidence, panels, s.calls), what);
  s.calls.forEach((c, i) => { if (c['call'] === 'deep_show') presented(r[i]!, `${what}: the deep_show at call ${i}`); });
  return r;
}

export function stateOf(reply: JsonObject, what: string): JsonObject {
  return obj(reply['state'], `${what}: state (${show(reply, 600)})`);
}
export function uiOf(reply: JsonObject, id: string, kind: string, what: string): JsonObject {
  const ui = obj(stateOf(reply, what)['ui'], `${what}: state.ui`);
  const c = obj(ui[id], `${what}: state.ui.${id} (state.ui holds ${show(Object.keys(ui))})`);
  expect(c['kind'], `${what}: state.ui.${id}.kind`).toBe(kind);
  return c;
}
export function uiFocusOf(reply: JsonObject, what: string): JsonValue {
  const s = stateOf(reply, what);
  expect('ui_focus' in s, `${what}: state.ui_focus is given (state holds ${show(Object.keys(s))})`).toBe(true);
  return s['ui_focus']!;
}

export interface View { target: number[]; width: number; rect: number[] }
export function cameraOf(bin: string, evidence: string, size: Pt, what: string): View {
  const doc = DOC(999);
  const s = new Script();
  s.show(doc, figure('camera-probe', size, []));
  const at = s.scope();
  const r = play(bin, evidence, s, [{ doc, size }], `${what}: the bare page presented and its scope read`);
  const state = stateOf(r[at]!, `${what}: the scope`);
  const cam = obj(state['camera'], `${what}: state.camera`);
  const v: View = {
    target: arr(cam['target'], `${what}: camera.target`).map((x, i) => num(x, `${what}: camera.target[${i}]`)),
    width: num(cam['view_width'], `${what}: camera.view_width`),
    rect: arr(state['rect'], `${what}: state.rect`).map((x, i) => num(x, `${what}: state.rect[${i}]`)),
  };
  expect(v.width / v.rect[2]!, `${what}: the fixture's panel shows one page unit per px (camera ${show(cam)}, rect ${show(v.rect)})`).toBe(1);
  return v;
}
export function toPanel(v: View, [x, y]: Pt): Pt {
  const k = v.width / v.rect[2]!;
  return [v.rect[0]! + v.rect[2]! / 2 + (x - v.target[0]!) / k, v.rect[1]! + v.rect[3]! / 2 + (y - v.target[1]!) / k];
}

export function viewImage(reply: JsonObject, evidence: string, what: string): Image {
  const snap = obj(reply['snapshot'], `${what}: view's snapshot (${show(reply, 600)})`);
  const h = str(snap['sha256'], `${what}: snapshot.sha256`);
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  return decodePng(readFileSync(path));
}
export function pagePixel(im: Image, page: Pt, [x, y]: Pt): Rgb {
  const o = (Math.floor((y * im.height) / page[1]) * im.width + Math.floor((x * im.width) / page[0])) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
}
export const codeOff = (a: Rgb, b: Rgb): number => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k]! - b[k]!)));
