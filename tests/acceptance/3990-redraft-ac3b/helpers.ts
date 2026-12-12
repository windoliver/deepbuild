import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, expect } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pt = [number, number];
export type Rgb = [number, number, number];

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const MIB = 1024 * 1024;
export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 1_800_000;

export const AC = {
  3: 'AC3 #3990.1f2c57b6',
  4: 'AC4 #3990.5c821e5c',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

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
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp, what: string): void {
  expect(failures.length, `${what}: the criterion's judgement fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.test(f)), `${what}: a failure names ${named}; the failures:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
}

let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TARGET_DIR: TARGET };
  if (existsSync(TOOLCHAIN)) env['PATH'] = `${TOOLCHAIN}:${env['PATH'] ?? ''}`;
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  const error = run.error
    ? `scripts/lease could not run: ${run.error.message}`
    : run.status !== 0
      ? `scripts/lease cargo build --locked --bin deep-show failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`
      : '';
  built = { bin: join(TARGET, 'debug', 'deep-show'), error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
}
export function binOf(): string {
  const out = build();
  if (/cargo: (command )?not found|No such file or directory.*cargo/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, 'deep-show builds on this host under scripts/lease').toBe('');
  return out.bin;
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3990-ac3b-')); made.push(d); return d; };
}

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
const DISPLAY: Pt = [1600, 900];
export const SESSION = 'sess-3990';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-3990', name: 'Claude Code: tab panes', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const PANEL_RECT = [0, 0, 896, 896];

export function scenario(evidence: string, doc: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: PANEL_RECT } }, docs: { [doc]: { panel: 'p1' } },
    clock: CLOCK, display: DISPLAY, ...(planted ? { planted } : {}), calls,
  };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${what}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0, still answering (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run answers the scenario ok${typeof sc['planted'] === 'string' ? ` (it takes the planted ${sc['planted']})` : ''}; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject, removes: string[] = []): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, ...(removes.length ? { removes } : {}), include: ['issues'] }, 50);
  }
  scope(): number { return this.add({ call: 'scope', panel: 'p1' }, 160); }
  view(): number { return this.add({ call: 'view', panel: 'p1' }, 50); }
  input(event: JsonObject, gapMs = 100): number { return this.add({ call: 'input', panel: 'p1', event }, gapMs); }
  click(p: Pt): [number, number] { return [this.input({ type: 'down', pos: p }, 200), this.input({ type: 'up', pos: p }, 60)]; }
  key(key: string): number { return this.input({ type: 'key', key }, 100); }
  wait(ms: number): void { this.t += Math.round(ms * MS); }
}

export function issueCodes(reply: JsonObject): { severity: string; code: string }[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return list.map((i) => ({ severity: String(i['severity'] ?? ''), code: String(i['code'] ?? '') }));
}

export interface View { target: number[]; width: number; rect: number[] }
export function viewOf(state: JsonObject, what: string): View {
  const cam = obj(state['camera'], `${what}: state.camera`);
  return {
    target: arr(cam['target'], `${what}: camera.target`).map((v, i) => num(v, `${what}: camera.target[${i}]`)),
    width: num(cam['view_width'], `${what}: camera.view_width`),
    rect: arr(state['rect'], `${what}: state.rect`).map((v, i) => num(v, `${what}: state.rect[${i}]`)),
  };
}
export function toPanel(v: View, [x, y]: Pt): Pt {
  const k = v.width / v.rect[2]!;
  return [v.rect[0]! + v.rect[2]! / 2 + (x - v.target[0]!) / k, v.rect[1]! + v.rect[3]! / 2 + (y - v.target[1]!) / k];
}

export function viewImage(evidence: string, reply: JsonObject, what: string): Image {
  const h = str(obj(reply['snapshot'], `${what}: view.snapshot (${show(reply, 600)})`)['sha256'], `${what}: view.snapshot.sha256`);
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  return decodePng(readFileSync(path));
}
export function pagePixel(im: Image, page: Pt, [x, y]: Pt): Rgb {
  const px = Math.floor((x * im.width) / page[0]);
  const py = Math.floor((y * im.height) / page[1]);
  const o = (py * im.width + px) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
}
export const codeOff = (a: Rgb, b: Rgb): number => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k]! - b[k]!)));
