import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 3_600_000;
export const TIMEOUT = 600_000;
const RUN_TIMEOUT = 300_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const MS = FLICKS / 1000;
const DISPLAY: [number, number] = [1600, 900];
const WINDOW_DISPLAY: [number, number] = [1728, 1117];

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
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const hexOf = (s: string): string => [...Buffer.from(s, 'utf8')].map((x) => x.toString(16).padStart(2, '0')).join(' ');
export const graphemes = (s: string): string[] => Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s), (g) => g.segment);
export const intsOf = (text: string): number[] => (text.replace(/(\d)[,  ](?=\d{3}\b)/g, '$1').match(/-?\d+/g) ?? []).map(Number);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp[], what: string): void {
  expect(failures.length, `${what}: the criterion's check fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => n.test(f))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}
export function once<T>(make: () => T): () => T {
  let done: { value: T } | null = null;
  return () => (done ??= { value: make() }).value;
}

function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
const SHOW = process.platform === 'win32' ? 'deep-show.exe' : 'deep-show';
let binsDir = '';
let built: { bin: string; error: string } | null = null;
function build(): { bin: string; error: string } {
  if (built) return built;
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    const bin = join(resolve(supplied), SHOW);
    built = { bin, error: existsSync(bin) ? '' : `DEEP_BIN_DIR holds no ${SHOW}` };
    return built;
  }
  binsDir = mkdtempSync(join(tmpdir(), 'deep-2300-bins-'));
  const bin = join(binsDir, SHOW);
  const error = cargo(['build', '--locked', '--bin', 'deep-show']);
  if (error === '') copyFileSync(join(TARGET, 'debug', SHOW), bin);
  built = { bin, error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
}
export function binOf(): string {
  const out = build();
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  if (/DEEP_BIN_DIR/.test(out.error)) blocked(out.error);
  expect(out.error, 'deep-show builds on this host: cargo build --locked --bin deep-show').toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built = null; });

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export function getEvidence(evidence: string, h: string, what: string): Buffer {
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${h}`).toBe(true);
  return readFileSync(path);
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-2300-')); made.push(d); return d; };
}

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const wname = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
export const I = {
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  store: (offset = 0): number[] => [0x36, 0x02, ...uleb(offset)],
} as const;
export interface Program { name: string; bytes: Buffer; sha: string }
export function logicModule(label: string, readsAt: number, writesAt: number, step: number[]): Program {
  const body = (b: number[]): number[] => { const f = [0x00, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(readsAt), 0x0b], [0x7f, 0x00, ...I.i32(writesAt), 0x0b]])),
    ...section(7, vec([[...wname('memory'), 0x02, 0x00], [...wname('reads_at'), 0x03, 0x00], [...wname('writes_at'), 0x03, 0x01], [...wname('init'), 0x00, 0x00], [...wname('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
  return { name: label, bytes, sha: sha256(bytes) };
}

export type Planted = 'pad_entry_per_letter' | 'pad_commits_on_east' | 'pad_checks_when_typed' | 'pad_moves_each_frame';
export const SESSION = 'sess-2300';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-2300', name: 'Claude Code: text pad', process: { pid: 4200, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4200, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB2300${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];

export interface ScenarioOptions { planted?: Planted; rect?: Rect; window?: [number, number]; hz?: number }
export function scenario(evidence: string, doc: string, calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: o.rect ?? [0, 0, 480, 240] } }, docs: { [doc]: { panel: 'p1' } },
    clock: { refresh_hz: o.hz ?? 120, lead: 2 * MS, check: MS / 2 }, display: o.window ? WINDOW_DISPLAY : DISPLAY,
    ...(o.window ? { window: o.window } : {}), ...(o.planted ? { planted: o.planted } : {}), calls,
  };
}
export function runShow(sc: JsonObject, what: string): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  const r = spawnSync(binOf(), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok${typeof sc['planted'] === 'string' ? ` (it takes the planted ${sc['planted']})` : ''}; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(list.length, `${tag}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export function presented(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(issues.filter((i) => i['severity'] === 'error'), `${what} is presented with no error`).toEqual([]);
}
export const errorsOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []).filter((i) => i['severity'] === 'error');

export type Button = 'south' | 'east' | 'west' | 'north' | 'start' | 'up' | 'down' | 'left' | 'right';
export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  get now(): number { return this.t; }
  at(i: number): number { return Number(this.calls[i]!['at']); }
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number {
    return this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 0.001);
  }
  scope(): number { return this.add({ call: 'scope', panel: 'p1' }, 50); }
  input(event: JsonObject, gapMs = 100): number { return this.add({ call: 'input', panel: 'p1', event }, gapMs); }
  key(key: string): number { return this.input({ type: 'key', key }, 100); }
  text(text: string): number { return this.input({ type: 'text', text }, 100); }
  pad(button: Button, holdMs = 50): [number, number] {
    return [this.input({ type: 'pad', button, value: 1 }, 150), this.input({ type: 'pad', button, value: 0 }, holdMs)];
  }
  see(): number { return this.add({ call: 'see', panel: 'p1' }, 50); }
  view(): number { return this.add({ call: 'view', panel: 'p1' }, 50); }
  track(doc: string): number { return this.add({ call: 'track', doc }, 50); }
  logic(doc: string, steps: number, track?: JsonObject[]): number { return this.add({ call: 'logic', doc, steps, ...(track ? { track } : {}) }, 50); }
}

export function stateOf(reply: JsonObject, what: string): JsonObject {
  return obj(reply['state'], `${what}: state (${show(reply, 600)})`);
}
export const focusOf = (reply: JsonObject, what: string): string | null => {
  const f = stateOf(reply, what)['focus'];
  return f === null || f === undefined ? null : str(f, `${what}: state.focus`);
};
export function appendedOf(reply: JsonObject, what: string): JsonObject[] {
  return arr(reply['appended'], `${what}: appended (${show(reply, 600)})`).map((e, i) => obj(e, `${what}: appended[${i}]`));
}
export const entryText = (e: JsonObject): string =>
  `{control: ${String(e['control'])}, t: ${String(e['t'])}, value: ${typeof e['value'] === 'string' ? `${JSON.stringify(e['value'])} (bytes ${hexOf(e['value'])})` : show(e['value'], 200)}, writer: ${String(e['writer'])}, serial: ${String(e['serial'])}}`;
export const entriesText = (list: JsonObject[]): string => `[${list.map(entryText).join(', ')}]`;

export interface Cell { row: number; col: number; grapheme: string; box: Rect }
export interface Pad { control: string; focus: { row: number; col: number; grapheme: string }; cells: Cell[]; safe: Rect }
const rectOf = (v: JsonValue | undefined, what: string): Rect => {
  const a = arr(v, what);
  expect(a.length, `${what} is [x, y, w, h]`).toBe(4);
  return a.map((x, i) => num(x, `${what}[${i}]`)) as Rect;
};
export function padOf(reply: JsonObject, what: string): Pad | null {
  const p = stateOf(reply, what)['pad'];
  if (p === null) return null;
  const o = obj(p, `${what}: state.pad (README: the grid's state; null while it is closed)`);
  const f = obj(o['focus'], `${what}: state.pad.focus`);
  return {
    control: str(o['control'], `${what}: state.pad.control`),
    focus: { row: num(f['row'], `${what}: state.pad.focus.row`), col: num(f['col'], `${what}: state.pad.focus.col`), grapheme: str(f['grapheme'], `${what}: state.pad.focus.grapheme`) },
    cells: arr(o['cells'], `${what}: state.pad.cells`).map((c, i) => {
      const x = obj(c, `${what}: cells[${i}]`);
      return { row: num(x['row'], `${what}: cells[${i}].row`), col: num(x['col'], `${what}: cells[${i}].col`), grapheme: str(x['grapheme'], `${what}: cells[${i}].grapheme`), box: rectOf(x['box'], `${what}: cells[${i}].box`) };
    }),
    safe: rectOf(o['safe'], `${what}: state.pad.safe`),
  };
}

export interface Announcement { t: number; id: string; text: string }
export function announcementsOf(reply: JsonObject, what: string): Announcement[] {
  return arr(reply['announcements'], `${what}: see.announcements (${show(reply, 600)})`).map((a, i) => {
    const o = obj(a, `${what}: announcements[${i}]`);
    return { t: num(o['t'], `${what}: announcements[${i}].t`), id: String(o['id'] ?? ''), text: String(o['text'] ?? '') };
  });
}

export interface Track { entries: JsonObject[]; hash: string }
export function trackOf(reply: JsonObject, what: string): Track {
  return { entries: arr(reply['track'], `${what}: track (${show(reply, 600)})`).map((e, i) => obj(e, `${what}: track[${i}]`)), hash: str(reply['hash'], `${what}: track's hash`) };
}

export interface LogicRun { steps: { step: number; hash: string; arrays: Record<string, JsonValue[]> }[]; deep: string[] }
const deepHashes = (v: JsonValue | undefined): string[] => {
  if (Array.isArray(v)) return v.flatMap(deepHashes);
  if (!isObject(v)) return [];
  return Object.keys(v).sort().flatMap((k) => (k === 'deep_hash' && typeof v[k] === 'string' ? [`${k}:${v[k] as string}`] : deepHashes(v[k])));
};
export function logicOf(reply: JsonObject, what: string): LogicRun {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  const steps = arr(reply['steps'], `${what}: steps`).map((s, i) => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return {
      step: num(o['step'], `${what}: steps[${i}].step`), hash: JSON.stringify(o['hash'] ?? null),
      arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])),
    };
  });
  return { steps, deep: deepHashes(reply['checkpoints']) };
}
export function wordsToBytes(words: JsonValue[]): Buffer {
  const b = Buffer.alloc(4 * words.length);
  words.forEach((w, i) => b.writeUInt32LE(Number(w) >>> 0, 4 * i));
  return b;
}
