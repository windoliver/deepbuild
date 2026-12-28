import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { decodePng, encodeApng, encodeRgbaPng, type Image } from '../467/helpers.ts';
import { CHANG, PAGE, RECT, SECOND_RESULT, nameOfKey, positionOfRow, rowNamed } from './fixtures.ts';

export { decodePng, encodeApng, encodeRgbaPng, type Image };
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const PINNED_TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const TOOLCHAIN_PATH = [PINNED_TOOLCHAIN, RUSTUP_BIN].filter((p) => existsSync(p)).join(':');
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(TOOLCHAIN_PATH ? { PATH: `${TOOLCHAIN_PATH}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const BUILD_TIMEOUT = 7_200_000;
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #900.c463b712',
  2: 'AC2 #900.3ba19106',
  3: 'AC3 #900.5f0a111a',
  4: 'AC4 #900.6cf0f8c4',
  5: 'AC5 #900.c1bc9912',
  6: 'AC6 #900.fa41ce74',
  7: 'AC7 #900.10b92785',
  8: 'AC8 #900.76102d4f',
} as const;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
export const MS = FLICKS / 1000;
const CLOCK: JsonObject = { refresh_hz: 120, lead: 2 * MS, check: MS / 2 };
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
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp[], what: string): void {
  expect(failures.length, `${what}: the criterion's check fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.every((n) => n.test(f))), `${what}: a failure names ${named.join(' and ')}; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toBe(true);
}
export const intsOf = (text: string): number[] => (text.replace(/(\d)[,  ](?=\d{3}\b)/g, '$1').match(/-?\d+/g) ?? []).map(Number);

export type Profile = 'debug' | 'release';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking|^warning|^\s*(\||=|-->)|^\s*\d+ \|/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
let binsDir = '';
const built = new Map<Profile, { bin: string; error: string }>();
function build(profile: Profile): { bin: string; error: string } {
  const known = built.get(profile);
  if (known) return known;
  if (!binsDir) binsDir = mkdtempSync(join(tmpdir(), 'deep-900-bins-'));
  const bin = join(binsDir, exe(`deep-show-${profile}`));
  const error = cargo(['build', '--locked', ...(profile === 'release' ? ['--release'] : []), '--bin', 'deep-show']);
  if (error === '') copyFileSync(join(TARGET, profile, exe('deep-show')), bin);
  const out = { bin, error };
  built.set(profile, out);
  return out;
}
export function prebuild(): void {
  beforeAll(() => { build('debug'); }, BUILD_TIMEOUT);
}
export function binOf(profile: Profile = 'debug'): string {
  const out = build(profile);
  if (/cargo could not run/.test(out.error)) blocked(`${out.error}: this machine lacks the Rust toolchain`);
  expect(out.error, `deep-show builds on this host: cargo build --locked${profile === 'release' ? ' --release' : ''} --bin deep-show`).toBe('');
  return out.bin;
}
afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built.clear(); });

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-900-')); made.push(d); return d; };
}

export type Planted = 'fold_keeps_punctuation' | 'rank_by_name' | 'match_query_through_logic';
export const SESSION = 'sess-900';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-900', name: 'Claude Code: find in a piece', process: { pid: 4200, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4200, ppid: 1, start: 1_000 }];
export const DOC = (n: number): string => `01JB900D${String(n).padStart(18, '0')}`;
export type Rect = [number, number, number, number];
export type Pt = [number, number];

export interface ScenarioOptions { planted?: Planted; rect?: Rect; window?: [number, number]; reducedMotion?: boolean }
export function scenario(evidence: string, docs: string[], calls: JsonObject[], o: ScenarioOptions = {}): JsonObject {
  const panels: JsonObject = {};
  const docMap: JsonObject = {};
  docs.forEach((d, i) => { panels[`p${i + 1}`] = { rect: o.rect ?? RECT }; docMap[d] = { panel: `p${i + 1}` }; });
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels, docs: docMap, clock: CLOCK, display: o.window ? WINDOW_DISPLAY : DISPLAY,
    ...(o.window ? { window: o.window } : {}), ...(o.planted ? { planted: o.planted } : {}), ...(o.reducedMotion ? { reduced_motion: true } : {}), calls,
  };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { parsed = lines[0]!; }
  const out = obj(parsed, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok${typeof sc['planted'] === 'string' ? ` (it takes the planted ${sc['planted']})` : ''}${sc['reduced_motion'] ? ' (it takes reduced_motion)' : ''}; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(list.length, `${tag}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}
export function runScreen(bin: string, sc: JsonObject, out: string, t: number, scale: number, what: string): Image {
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify({ ...sc, out, t, scale })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = (r.stdout ?? '').trim();
  let reply: JsonValue;
  try { reply = JSON.parse(stdout.split('\n').pop() ?? '') as JsonValue; } catch { reply = stdout; }
  if (isObject(reply) && reply['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on macOS; this is ${process.platform}`);
  const o = obj(reply, `${what}: deep-show screen's answer (stderr ${(r.stderr ?? '').slice(-800)})`);
  expect(o['ok'], `${what}: deep-show screen draws the window: ${show(o)}`).toBe(true);
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return decodePng(readFileSync(out));
}

export const showCall = (doc: string, document: JsonObject, at: number): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'], at });
export const errorsOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []).filter((i) => i['severity'] === 'error');
export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
  expect(errorsOf(reply), `${what} is presented with no error`).toEqual([]);
}

export interface View { target: number[]; width: number; rect: number[] }
export function viewOf(reply: JsonObject, what: string): View {
  const state = obj(reply['state'], `${what}: state (${show(reply, 600)})`);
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
export const pxFromCenter = (v: View, [x, y]: Pt): number => Math.hypot(v.target[0]! - x, v.target[1]! - y) / (v.width / v.rect[2]!);

export interface EvalOptions { rows?: Record<string, string[]>; dataHash?: boolean; pixels?: boolean }
export class Script {
  readonly calls: JsonObject[] = [];
  private t = 0;
  constructor(public panel = 'p1') {}
  get now(): number { return this.t; }
  private add(c: JsonObject, gapMs: number): number {
    this.t += Math.round(gapMs * MS);
    this.calls.push({ ...c, at: this.t });
    return this.calls.length - 1;
  }
  present(doc: string, document: JsonObject): number { return this.add(showCall(doc, document, 0), 0.001); }
  scope(gapMs = 160): number { return this.add({ call: 'scope', panel: this.panel }, gapMs); }
  input(event: JsonObject, gapMs = 100): number { return this.add({ call: 'input', panel: this.panel, event }, gapMs); }
  click(p: Pt): [number, number] { return [this.input({ type: 'down', pos: p }, 200), this.input({ type: 'up', pos: p }, 60)]; }
  key(key: string): number { return this.input({ type: 'key', key }, 100); }
  text(text: string): number { return this.input({ type: 'text', text }, 100); }
  see(gapMs = 50): number { return this.add({ call: 'see', panel: this.panel }, gapMs); }
  eval(doc: string, t: number, o: EvalOptions = {}): number {
    return this.add({ call: 'eval', doc, t, ...(o.rows ? { rows: o.rows } : {}), ...(o.dataHash ? { data_hash: true } : {}), ...(o.pixels ? { pixels: true } : {}) }, 20);
  }
  track(doc: string, load?: JsonObject[]): number { return this.add({ call: 'track', doc, ...(load ? { load } : {}) }, 50); }
  logic(doc: string, steps: number): number { return this.add({ call: 'logic', doc, steps }, 50); }
  wait(ms: number): void { this.t += Math.round(ms * MS); }
}

export function appendedOf(reply: JsonObject, what: string): JsonObject[] {
  return arr(reply['appended'], `${what}: appended (${show(reply, 600)})`).map((e, i) => obj(e, `${what}: appended[${i}]`));
}
export const focusOf = (reply: JsonObject, what: string): string | null => {
  const f = obj(reply['state'], `${what}: state`)['focus'];
  return f === null || f === undefined ? null : str(f, `${what}: state.focus`);
};
export const textEntry = (t: number, seq: number, value: string): JsonObject => ({ t, seq, control: 'q', value, writer: 'you' });

export interface Seen { tree: JsonObject[]; announcements: { t: number | null; id: string; text: string; live: string | null }[] }
export function seenOf(reply: JsonObject, what: string): Seen {
  const tree = arr(reply['tree'], `${what}: see.tree (${show(reply, 600)})`).map((n, i) => obj(n, `${what}: tree[${i}]`));
  const announcements = arr(reply['announcements'], `${what}: see.announcements`).map((a, i) => {
    const o = obj(a, `${what}: announcements[${i}]`);
    return { t: typeof o['t'] === 'number' ? o['t'] : null, id: String(o['id'] ?? ''), text: String(o['text'] ?? ''), live: typeof o['live'] === 'string' ? o['live'] : null };
  });
  return { tree, announcements };
}

export interface Row { key: JsonValue; values: Record<string, JsonValue> }
export function rowsOf(reply: JsonObject, set: string, what: string): Row[] {
  expect(reply['outcome'], `${what}: eval evaluates the frame: ${show(reply, 800)}`).toBe('evaluated');
  const rows = obj(reply['rows'], `${what}: eval's rows (README: Choices)`);
  return arr(rows[set], `${what}: rows.${set}`).map((r, i) => {
    const o = obj(r, `${what}: rows.${set}[${i}]`);
    const { key, ...values } = o;
    expect(key === undefined, `${what}: rows.${set}[${i}] carries its key`).toBe(false);
    return { key: key!, values };
  });
}
export function rankedKeys(rows: Row[], what: string): { keys: JsonValue[]; ranks: number[] } {
  const ranked = rows.map((r) => ({ key: r.key, rank: num(r.values['rank'], `${what}: the rank of row ${show(r.key)}`) })).sort((a, b) => a.rank - b.rank);
  return { keys: ranked.map((r) => r.key), ranks: ranked.map((r) => r.rank) };
}

export interface LogicStep { step: number; arrays: Record<string, JsonValue[]> }
export function logicStepsOf(reply: JsonObject, what: string): LogicStep[] {
  expect(reply['code'], `${what}: the logic call answers, not refuses: ${show(reply, 1500)}`).toBeUndefined();
  return arr(reply['steps'], `${what}: steps`).map((s, i): LogicStep => {
    const o = obj(s, `${what}: steps[${i}]`);
    const arrays = obj(o['arrays'], `${what}: steps[${i}].arrays`);
    return { step: num(o['step'], `${what}: steps[${i}].step`), arrays: Object.fromEntries(Object.entries(arrays).map(([k, v]) => [k, arr(v, `${what}: steps[${i}].arrays.${k}`)])) };
  });
}

export const pngBytes = (im: Image): Buffer => encodeRgbaPng(im.width, im.height, (x, y) => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
});

export const nameOf = (key: JsonValue): string => (typeof key === 'number' ? nameOfKey(key) : `key ${show(key)}`);
export interface Ranked { query: string; names: string[]; ranks: number[] }
export function rankedOf(reply: JsonObject, query: string, what: string): Ranked {
  const { keys, ranks } = rankedKeys(rowsOf(reply, 'places', what), what);
  return { query, names: keys.map(nameOf), ranks };
}
export function rankFailures(got: Ranked, want: readonly string[], label: string): string[] {
  const out: string[] = [];
  const q = JSON.stringify(got.query);
  if (show(got.names) !== show(want)) out.push(`${label}: the query ${q} ranks ${show(got.names)}, where the fixture ranks ${show(want)}`);
  const ones = got.ranks.map((_, i) => i + 1);
  if (show(got.ranks) !== show(ones)) out.push(`${label}: the query ${q} leaves the rank column ${show(got.ranks)} on its drawn rows, not 1 to ${got.ranks.length}`);
  return out;
}
export interface Entry { query: string; step: number }
export function rankedAtEntries(bin: string, evidence: string, doc: string, document: JsonObject, entries: readonly Entry[], what: string, o: ScenarioOptions = {}): Ranked[] {
  const s = new Script();
  const shown = s.present(doc, document);
  s.track(doc, entries.map((e, i) => textEntry(e.step * STEP, i, e.query)));
  const evals = entries.map((e) => s.eval(doc, e.step * STEP, { rows: { places: ['rank'] } }));
  const r = runShow(bin, scenario(evidence, [doc], s.calls, o), what);
  presented(r[shown]!, what);
  return entries.map((e, i) => rankedOf(r[evals[i]!]!, e.query, `${what}, at the entry ${JSON.stringify(e.query)}'s flick`));
}

export const authoredView = (rect: Rect = RECT): View => ({ target: [PAGE[0] / 2, PAGE[1] / 2, 0], width: PAGE[0], rect });
export const secondResultCenter = (): Pt => positionOfRow(rowNamed(SECOND_RESULT));
export interface Picked { tab: number; enter: number; down: number; up: number }
export function typeChangAndPickSecond(s: Script, rect: Rect = RECT): Picked {
  const tab = s.key('Tab');
  s.text(CHANG);
  const enter = s.key('Enter');
  s.wait(300);
  const [down, up] = s.click(toPanel(authoredView(rect), secondResultCenter()));
  return { tab, enter, down, up };
}
export function pickEntriesOf(replies: JsonObject[], p: Picked, what: string): JsonObject[] {
  expect(focusOf(replies[p.tab]!, `${what}: after Tab`), `${what}: Tab focuses the query's text control`).toBe('q');
  const committed = appendedOf(replies[p.enter]!, `${what}: Enter`);
  expect(committed.map((e) => [e['control'], e['value']]), `${what}: Enter commits "chang" as one entry of q`).toEqual([['q', CHANG]]);
  return [...appendedOf(replies[p.down]!, `${what}: the press`), ...appendedOf(replies[p.up]!, `${what}: the release`)];
}
