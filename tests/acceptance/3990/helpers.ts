import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pt = [number, number];
export type Box = [number, number, number, number];
export type Rgb = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;

export const AC = {
  1: 'AC1 #3990.043633b6',
  2: 'AC2 #3990.a1a73cd1',
  3: 'AC3 #3990.1f2c57b6',
  4: 'AC4 #3990.5c821e5c',
} as const;

export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const DISPLAY: Pt = [1600, 900];

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';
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
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp[], what: string): void {
  expect(failures.length, `${what}: the criterion's judgement fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => n.test(f))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}

let binsDir = '';
let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-3990-bins-'));
  const bin = join(binsDir, 'deep-show');
  const path = existsSync(TOOLCHAIN) ? `${TOOLCHAIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'] ?? '';
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '--bin', 'deep-show'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000);
  const error = r.error ? `scripts/lease could not run: ${r.error.message}` : r.status !== 0 ? `scripts/lease cargo build --locked --bin deep-show failed:\n${quiet(r.stderr ?? '')}` : '';
  if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  built = { bin, error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
}
export function binOf(): string {
  const out = build();
  expect(out.error, 'deep-show builds: scripts/lease cargo build --locked --bin deep-show').toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built = null; });

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3990-')); made.push(d); return d; };
}

export type Planted = 'ui_skips_follow_focus' | 'ui_tabs_hit_inactive_panes';
const SESSION = 'sess-3990';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-3990', name: 'Claude Code: game containers', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB3990D${String(n).padStart(17, '0')}`;
export const PAGE: Pt = [400, 400];
const PANEL_RECT: Box = [0, 0, 800, 800];

export function scenario(evidence: string, doc: string, calls: JsonObject[], planted?: Planted): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: PANEL_RECT } }, docs: { [doc]: { panel: 'p1' } },
    clock: CLOCK, display: DISPLAY, ...(planted ? { planted } : {}), calls,
  };
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0, still answering (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(list.length, `${tag}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export function issuesOf(reply: JsonObject): JsonObject[] {
  const list = reply['issues'];
  return Array.isArray(list) ? list.filter(isObject) : [];
}
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issuesOf(reply).filter((i) => i['severity'] === 'error'), `${what} is presented with no error`).toEqual([]);
  expect(issuesOf(reply).filter((i) => i['code'] === 'unknown_kind').map((i) => show(i, 400)), `${what}: no item is skipped as unknown_kind`).toEqual([]);
}

const camera = (): JsonObject => ({ id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } });
export function figure(id: string, items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#3990 ${id}`, description: `The #3990 acceptance tests' document ${id}.`, size: [...PAGE], seed: 3990, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: Object.fromEntries([camera(), ...items].map((i) => [String(i['id']), i])),
  };
}

export interface View { target: number[]; width: number; rect: number[] }
export function toPanel(v: View, [x, y]: Pt): Pt {
  const k = v.width / v.rect[2]!;
  return [v.rect[0]! + v.rect[2]! / 2 + (x - v.target[0]!) / k, v.rect[1]! + v.rect[3]! / 2 + (y - v.target[1]!) / k];
}

export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, this.calls.length ? 100 : 0.001);
  }
  scope(): number { return this.add({ call: 'scope', panel: 'p1' }, 50); }
  view(): number { return this.add({ call: 'view', panel: 'p1' }, 50); }
  input(event: JsonObject, gapMs = 50, timings = false): number {
    return this.add({ call: 'input', panel: 'p1', event, ...(timings ? { timings: true } : {}) }, gapMs);
  }
  key(key: string): number { return this.input({ type: 'key', key }); }
  pad(button: string): number {
    const press = this.input({ type: 'pad', button, value: 1 });
    this.input({ type: 'pad', button, value: 0 }, 25);
    return press;
  }
  wheel(pos: Pt, delta: Pt): number { return this.input({ type: 'scroll', phase: 'change', pos, delta }, 100); }
  click(pos: Pt): [number, number] { return [this.input({ type: 'down', pos }, 200), this.input({ type: 'up', pos }, 60)]; }
}

export function stateOf(reply: JsonObject, what: string): JsonObject {
  return obj(reply['state'], `${what}: state (${show(reply, 600)})`);
}
export function scopeView(bin: string, evidence: string, doc: string, document: JsonObject, what: string): View {
  const s = new Script();
  s.present(doc, document);
  const i = s.scope();
  const r = runShow(bin, scenario(evidence, doc, s.calls), `${what}: presented and its scope read`);
  presented(r[0]!, what);
  const state = stateOf(r[i]!, `${what}: the scope`);
  const cam = obj(state['camera'], `${what}: state.camera`);
  return {
    target: arr(cam['target'], `${what}: camera.target`).map((v, k) => num(v, `${what}: camera.target[${k}]`)),
    width: num(cam['view_width'], `${what}: camera.view_width`),
    rect: arr(state['rect'], `${what}: state.rect`).map((v, k) => num(v, `${what}: state.rect[${k}]`)),
  };
}
export function uiOf(reply: JsonObject, id: string, kind: string, what: string): JsonObject {
  const ui = obj(stateOf(reply, what)['ui'], `${what}: state.ui`);
  const one = obj(ui[id], `${what}: state.ui.${id}`);
  expect(one['kind'], `${what}: state.ui.${id}.kind`).toBe(kind);
  return one;
}
export function uiFocusOf(reply: JsonObject, what: string): string | null {
  const state = stateOf(reply, what);
  expect('ui_focus' in state, `${what}: state.ui_focus is given (${show(state, 600)})`).toBe(true);
  const f = state['ui_focus'];
  return f === null ? null : str(f, `${what}: state.ui_focus`);
}
export const pairOf = (v: JsonValue | undefined, what: string): Pt => {
  const a = arr(v, what);
  expect(a.length, `${what} holds two numbers`).toBe(2);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`)];
};

export function viewImage(evidence: string, reply: JsonObject, what: string): Image {
  const h = str(obj(reply['snapshot'], `${what}: view.snapshot (${show(reply, 600)})`)['sha256'], `${what}: view.snapshot.sha256`);
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  return decodePng(readFileSync(path));
}
export function pagePixel(im: Image, [x, y]: Pt): Rgb {
  const px = Math.floor((x * im.width) / PAGE[0]);
  const py = Math.floor((y * im.height) / PAGE[1]);
  const o = (py * im.width + px) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
}
export const codeOff = (a: Rgb, b: Rgb): number => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k]! - b[k]!)));
