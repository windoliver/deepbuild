import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;
export const BUILD_TIMEOUT = 7_200_000;
export const TIMEOUT = 1_800_000;

export const AC = {
  1: 'AC1 #2057.54afe776',
  2: 'AC2 #2057.c525c935',
  3: 'AC3 #2057.1d96bd0c',
  4: 'AC4 #2057.5ac84dcd',
  5: 'AC5 #2057.fc75904f',
  6: 'AC6 #2057.9a79cf75',
  7: 'AC7 #2057.2a7ff5f1',
} as const;

export const FLICKS = 705_600_000;
export const FRAME = FLICKS / 60;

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
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v, 600)}`).toBe('string');
  return v as string;
}
export const sha256 =(b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const codePoints = (s: string): string => [...s].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(' ');

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], word: string, what: string): void {
  expect(failures.length, `${what}: the criterion's judge fails it`).toBeGreaterThan(0);
  expect(failures[0], `${what}: the first failure names ${word}:\n  ${failures.join('\n  ')}`).toMatch(new RegExp(`(^|[^A-Za-z0-9_-])${word}([^A-Za-z0-9_-]|$)`));
}

const buildArgs = ['build', '--locked', '--bin', 'deep-show'];
let binsDir = '';
let built: { bin: string; error: string } | undefined;
function build(): { bin: string; error: string } {
  if (built) return built;
  binsDir = mkdtempSync(join(tmpdir(), 'deep-2057-bins-'));
  const bin = join(binsDir, 'deep-show');
  const run = spawnSync('cargo', buildArgs, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  let error = '';
  if (run.error) error = `cargo could not run: ${run.error.message}`;
  else if (run.status !== 0) error = `cargo ${buildArgs.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-show'), bin);
  built = { bin, error };
  return built;
}
export function prebuild(): void {
  beforeAll(() => { build(); }, BUILD_TIMEOUT);
  afterAll(() => { if (binsDir) rmSync(binsDir, { recursive: true, force: true }); binsDir = ''; built = undefined; });
}
export function binOf(): string {
  const out = build();
  expect(out.error, `deep-show builds on this host: cargo ${buildArgs.join(' ')}`).toBe('');
  expect(existsSync(out.bin), 'the built deep-show is copied out').toBe(true);
  return out.bin;
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-2057-')); made.push(d); return d; };
}

export type Planted = 'marks_ignore_minimum_grouping' | 'marks_group_by_threes';
const SESSION = 'sess-2057';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-2057', name: 'Claude Code: number marks by locale', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }];
export const DOC = '01JB2057D00000000000000001';

export function scenario(evidence: string, calls: JsonObject[], planted?: Planted): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'p1' } },
    ...(planted ? { planted } : {}), calls,
  };
}
export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const tag = typeof sc['planted'] === 'string' ? `${what} (planted ${sc['planted']})` : what;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${tag}: deep-show run did not finish within its timeout`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${tag}: deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${tag}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${tag}: the answer`);
  expect(out['ok'], `${tag}: deep-show run answers the scenario ok; got ${show(out)}`).toBe(true);
  const list = arr(out['replies'], `${tag}: replies`).map((x, i) => obj(x, `${tag}: replies[${i}]`));
  expect(list.length, `${tag}: one reply per call`).toBe(arr(sc['calls'], 'calls').length);
  return list;
}

export const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export const textsCall = (locale: string): JsonObject => ({ call: 'eval', doc: DOC, t: 0, pixels: false, texts: true, view: { locale } });
export const playCall = (locale: string, count: number): JsonObject =>
  ({ call: 'frames', doc: DOC, count, step: '1f', pixels: false, readings: true, view: { locale } });

export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${show(reply['issues'] ?? reply, 2500)}`).toBe('presented');
}
export function textsOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is evaluated: ${show(reply, 1500)}`).toBe('evaluated');
  return obj(reply['texts'], `${what}: texts`);
}
export function readingsOf(reply: JsonObject, what: string): JsonObject[] {
  return arr(reply['readings'], `${what}: the readings the play raised (${show(reply, 800)})`).map((r, i) => obj(r, `${what}: readings[${i}]`));
}

export interface NumberCase { id: string; value: number; format: JsonObject }
export function numbersDoc(name: string, cases: readonly NumberCase[], seconds = 1): JsonObject {
  const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [240, 12 * cases.length + 8, 0], view_width: 480 } };
  const items: JsonObject[] = cases.map((c, i) => ({
    id: c.id, kind: 'text@1', name: c.id, order: `b${String(i).padStart(3, '0')}`, at: { pos: [8, 8 + 24 * i, 0] },
    params: { text: { counter: { source: `data/${c.id}`, format: c.format } }, size: 14, box: { w: 400, h: 22 }, widest: '+888,888,888,888.888 %' },
  }));
  return {
    format: 1, id: name, profile: 'film', title: `#2057 ${name}`, description: `The #2057 acceptance tests' document ${name}.`,
    size: [480, 24 * cases.length + 16], seed: 2057, camera: 'cam', locale: 'en',
    transport: { span: `${seconds}s`, frame_rate: [60, 1] },
    data: Object.fromEntries(cases.map((c) => [c.id, { value: c.value, source: 'story' }])),
    items: Object.fromEntries([camera, ...items].map((i) => [String(i['id']), i])),
  };
}

export interface Expected { locale: string; id: string; text: string }
export function shownIn(bin: string, evidence: string, doc: JsonObject, locales: readonly string[], what: string, planted?: Planted): Map<string, JsonObject> {
  const r = runShow(bin, scenario(evidence, [showCall(doc), ...locales.map(textsCall)], planted), what);
  presented(r[0]!, what);
  return new Map(locales.map((l, i) => [l, textsOf(r[i + 1]!, `${what} in ${l}`)]));
}
export function markFailures(shown: Map<string, JsonObject>, expected: readonly Expected[]): string[] {
  return expected.flatMap(({ locale, id, text }) => {
    const got = shown.get(locale)?.[id];
    return got === text ? [] : [`${locale}: ${id} shows ${show(got)} (${typeof got === 'string' ? codePoints(got) : 'no text'}), not ${show(text)} (${codePoints(text)})`];
  });
}

export const MARKS_SCRIPT = join(REPO, 'scripts', 'cldr-number-marks.mjs');
export interface Rebuild { status: number | null; report: JsonObject | undefined; stdout: string; stderr: string }
export function rebuildTable(args: string[]): Rebuild {
  const r = spawnSync(process.execPath, [MARKS_SCRIPT, '--check', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '').at(-1);
  let report: JsonObject | undefined;
  try { report = line ? obj(JSON.parse(line) as JsonValue, 'the check\'s report line') : undefined; } catch { report = undefined; }
  return { status: r.status, report, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
