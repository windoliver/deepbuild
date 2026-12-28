import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 7_200_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #687.0d96d98f', 2: 'AC2 #687.cc48ec52', 3: 'AC3 #687.6cba4329', 4: 'AC4 #687.b5d3dc7a', 5: 'AC5 #687.42c9ab99', 6: 'AC6 #687.43fadf75',
  7: 'AC7 #687.2c0f56bc', 8: 'AC8 #687.5f2a2886', 9: 'AC9 #687.1169f47c', 10: 'AC10 #687.6023d43c', 11: 'AC11 #687.c53e6024', 12: 'AC12 #687.0f8f05bf',
  13: 'AC13 #687.5ceee60e', 14: 'AC14 #687.eff7bc99', 15: 'AC15 #687.63769bc3', 16: 'AC16 #687.b78765b2',
} as const;

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
export const RATE = 48_000;
export const secs = (s: number): number => Math.round(s * FLICKS);
export const sampleAt = (t: number): number => Math.ceil((t * RATE) / FLICKS);

export const M = 0.8;
export const G = 9.81;
export const H = 1.5;
export const DROP_J = M * G * H;
export const IMPACT_SPEED = Math.sqrt(2 * G * H);

export const PIECE = 'packs/examples/lessons/energy-stores/piece.json';
export const TRACK = 'packs/examples/lessons/energy-stores/track.json';
export const DOC = '01JB0687D00000000000000001';
export const WORLD = 'lesson';
export const BODY = 'book';
export const COVER = 'cover';
export const ANGLE = `items/${COVER}/params/angle`;
export const STORES = ['kinetic', 'gravitational', 'elastic', 'thermal', 'chemical', 'magnetic', 'electrostatic', 'nuclear'] as const;
export type Store = (typeof STORES)[number];
export const IN_DROP: readonly Store[] = ['kinetic', 'gravitational', 'thermal'];
export const OBJECTS: Record<string, Store> = {
  bicycle: 'kinetic', mug: 'thermal', battery: 'chemical', spring: 'elastic', magnets: 'magnetic', balloon: 'electrostatic', sun: 'nuclear', book: 'gravitational',
};
export const JAR = (s: Store): string => `jar-${s}`;
export const LABEL = (s: Store): string => `label-${s}`;
export const JOULES = (s: Store): string => `data/${s}`;
export const POPUP: readonly string[] = [...STORES.map(JAR), ...Object.keys(OBJECTS).filter((o) => o !== BODY), 'shelf'];
export const OPTIONS = ['used', 'thermal', 'gravitational'] as const;
export const CONTROL = { next: 'next', back: 'back', term: 'term', predict: 'predict', push: 'push', flap: 'flap', tap: 'tap', look: 'look' } as const;
export const PAGE = 'page';
export const SHELF = 'shelf';
export const CAMERA = 'cam';
export const CARD = (term: string): string => `card-${term}`;
export const TERM = (term: string): string => `term-${term}`;
export const HIGHLIGHT = (s: Store): string => `items/${JAR(s)}/params/highlight`;
export const CUT = 'battery-cut';
export const PROVE_PICK = 'prove-pick';
export const PROVE_RIGHT = 'data/prove-right';
export const PROVE_STORES = ['data/prove-push', 'data/prove-contact', 'data/prove-rest'] as const;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${brief(v)}`).toBe(true);
  return v as number;
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${brief(v, 600)}`).toBe('string');
  return v as string;
}
export function v3(v: JsonValue | undefined, what: string): V3 {
  const a = arr(v, what);
  expect(a.length, `${what} has three numbers`).toBe(3);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
}
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 12).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails the check the work passes`).toBeGreaterThan(0);
  const text = failures.join('\n');
  for (const n of names) expect(typeof n === 'string' ? text.includes(n) : n.test(text), `${what}'s failure names ${String(n)}: ${text.slice(0, 1200)}`).toBe(true);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

function readJson(path: string, what: string): JsonValue {
  expect(existsSync(join(REPO, path)), `${what} is a document at ${path}`).toBe(true);
  try { return JSON.parse(readFileSync(join(REPO, path), 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${path} is JSON: ${String(e)}`); }
}
export function lesson(): JsonObject {
  const piece = obj(readJson(PIECE, 'the energy-stores lesson'), PIECE);
  obj(obj(piece['worlds'], `${PIECE}: worlds`)[WORLD], `${PIECE}: worlds.${WORLD}`);
  return piece;
}
export interface Entry { t: number; control: string; value: JsonValue; raw: JsonObject }
export function track(): JsonObject[] {
  return arr(readJson(TRACK, "the lesson's recorded input track"), TRACK).map((e, i) => obj(e, `${TRACK}[${i}]`));
}
export function entries(list: readonly JsonObject[]): Entry[] {
  return list.map((e, i) => ({ t: num(e['t'], `track[${i}].t`), control: str(e['control'], `track[${i}].control`), value: e['value'] ?? null, raw: e }));
}
export function entryOf(list: readonly JsonObject[], control: string, value?: JsonValue): Entry {
  const found = entries(list).filter((e) => e.control === control && (value === undefined || JSON.stringify(e.value) === JSON.stringify(value)));
  expect(found.length, `the track holds an entry of ${control}${value === undefined ? '' : ` = ${brief(value)}`}: ${brief(entries(list).map((e) => [e.control, e.value]), 800)}`).toBeGreaterThan(0);
  return found[0]!;
}
export const entryAt = (t: number, control: string, value: JsonValue, seq = 0): JsonObject => ({ t, seq, control, value, writer: 'you', player: 1 });
export const without = (list: readonly JsonObject[], drop: (e: JsonObject) => boolean): JsonObject[] => list.filter((e) => !drop(e));
export const sorted = (list: readonly JsonObject[]): JsonObject[] => [...list].sort((a, b) => Number(a['t']) - Number(b['t']));
export function markerTime(piece: JsonObject, id: string): number {
  const m = obj(obj(piece['markers'], 'the lesson: markers')[id], `the lesson: markers.${id}`);
  const t = m['t'];
  if (typeof t === 'number') return t;
  const s = str(t, `markers.${id}.t`);
  const match = /^(-?\d+(?:\.\d+)?)s$/.exec(s);
  expect(match, `markers.${id}.t is seconds ("<n>s"): ${s}`).not.toBeNull();
  return secs(Number(match![1]));
}
export function spanOf(piece: JsonObject): number {
  const s = str(obj(piece['transport'], 'the lesson: transport')['span'], 'transport.span');
  const match = /^(\d+(?:\.\d+)?)s$/.exec(s);
  expect(match, `transport.span is seconds: ${s}`).not.toBeNull();
  return secs(Number(match![1]));
}
export function stepOf(piece: JsonObject): number {
  const w = obj(obj(piece['worlds'], 'worlds')[WORLD], `worlds.${WORLD}`);
  return FLICKS / num(w['step_rate'], `worlds.${WORLD}.step_rate`);
}
export function numberShown(text: JsonValue | undefined): number | null {
  if (typeof text !== 'string') return null;
  const found = text.match(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g) ?? [];
  return found.length === 1 ? Number(found[0]) : null;
}

const BUILD = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
export function useShow(): () => string {
  let dir = '';
  let made = { path: '', error: '', missing: false };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-687-bin-'));
    const path = [...(existsSync(RUSTUP) ? [RUSTUP] : []), process.env['PATH'] ?? ''].join(delimiter);
    const env = { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) { made = { path: '', error: `cargo could not run: ${r.error.message}`, missing: true }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      made = { path: '', error: `cargo ${BUILD.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, missing: false };
      return;
    }
    const out = join(dir, 'deep-show');
    copyFileSync(join(targetDir(), 'debug', 'deep-show'), out);
    made = { path: out, error: '', missing: false };
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    if (made.missing) blocked(made.error);
    expect(made.error, `deep-show builds: cargo ${BUILD.join(' ')}`).toBe('');
    return made.path;
  };
}
export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-687-')); made.push(d); return d; };
}

export const SESSION = 'sess-alpha';
export const claimId = (n: number): string => `claim:01JB0687C${String(n).padStart(17, '0')}`;
export const reqId = (n: number): string => `req:01JB0687Q${String(n).padStart(17, '0')}`;
export interface Run { evidence: string; docs?: readonly string[]; size?: readonly [number, number]; planted?: string; claims?: readonly { doc: string; check: JsonObject }[] }
export function scenarioOf(r: Run, calls: JsonObject[]): JsonObject {
  const size = r.size ?? [1920, 1080];
  const panels: JsonObject = {};
  const docs: JsonObject = {};
  (r.docs ?? [DOC]).forEach((d, i) => { panels[`p${i + 1}`] = { rect: [0, 0, size[0], size[1]] }; docs[d] = { panel: `p${i + 1}` }; });
  const claims: JsonObject = {};
  (r.claims ?? []).forEach((c, i) => { claims[claimId(i + 1)] = { session: SESSION, deliverables: [c.doc], requirements: [{ id: reqId(i + 1), check: c.check }] }; });
  return {
    evidence: r.evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Agent alpha: the energy lesson', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels, docs, clock: { refresh_hz: 120, lead: 2 * MS, check: MS / 2 }, display: [2560, 1600],
    ...(r.claims ? { claims } : {}), ...(r.planted ? { planted: r.planted } : {}), calls,
  };
}
export function runShow(bin: string, r: Run, calls: JsonObject[], what: string): JsonObject[] {
  let now = 0;
  const timed = calls.map((c) => { now = Math.max(now + MS, typeof c['at'] === 'number' ? c['at'] : 0); return { ...c, at: now }; });
  const label = `deep-show run: ${what}${r.planted ? ` (planted ${r.planted})` : ''}`;
  const p = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenarioOf(r, timed))}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (p.error && (p.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  const stdout = String(p.stdout ?? '');
  expect(p.status, `${label} exits 0 (${p.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${String(p.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(out['ok'], `${label} accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export const present = (document: JsonObject, doc = DOC): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const evalAt = (t: number, o: { paths?: readonly string[]; track?: JsonObject[]; film?: boolean; texts?: boolean; dataHash?: boolean; doc?: string } = {}): JsonObject => ({
  call: 'eval', doc: o.doc ?? DOC, t, ...(o.paths ? { paths: [...o.paths] } : {}), ...(o.track ? { track: o.track } : {}),
  ...(o.film ? { film: true } : {}), ...(o.texts ? { texts: true } : {}), ...(o.dataHash ? { data_hash: true } : {}),
});
export const bakeCall = (track?: JsonObject[], doc = DOC): JsonObject => ({ call: 'physics_bake', doc, world: WORLD, ...(track ? { track } : {}) });

export function onPiece(bin: string, evidence: string, piece: JsonObject, calls: JsonObject[], what: string, planted?: string): JsonObject[] {
  const r = runShow(bin, { evidence, ...(planted ? { planted } : {}) }, [present(piece), ...calls], what);
  presented(r[0], what);
  return r.slice(1);
}
export function textsOf(reply: JsonObject | undefined, what: string): Record<string, string> {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is evaluated: ${brief(r, 800)}`).toBe('evaluated');
  return Object.fromEntries(Object.entries(obj(r['texts'], `${what}: texts`)).map(([k, v]) => [k, String(v)]));
}
export const replaced = (list: readonly JsonObject[], at: Entry, value: JsonValue): JsonObject[] => list.map((e) => (e === at.raw ? { ...e, value } : e));
export function typed(piece: JsonObject, id: string, text: string): JsonObject {
  const p = clone(piece);
  const item = obj(obj(p['items'], 'items')[id], `the lesson's item ${id}`);
  const params = obj(item['params'], `items.${id}.params`);
  for (const [k, v] of Object.entries(params)) if (typeof v === 'string' && v.includes('{')) params[k] = text;
  if (isObject(p['drivers'])) for (const [k, d] of Object.entries(p['drivers'])) if (isObject(d) && String(d['target']).startsWith(`items/${id}/`)) delete p['drivers'][k];
  return p;
}
export function driversOf(piece: JsonObject): { id: string; target: string; vars: string[] }[] {
  const drivers = isObject(piece['drivers']) ? piece['drivers'] : {};
  return Object.entries(drivers).filter(([, d]) => isObject(d)).map(([id, d]) => {
    const o = d as JsonObject;
    return { id, target: String(o['target']), vars: isObject(o['vars']) ? Object.values(o['vars']).map(String) : [] };
  });
}
export function presentedFailures(reply: JsonObject): string[] {
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return [
    ...[...notices, ...issues].filter((n) => n['code'] === 'unknown_kind').map((n) => `an item is skipped as a kind the build doesn't know: ${brief(n, 600)}`),
    ...issues.filter((i) => i['severity'] === 'error').map((i) => `the check raises an error: ${brief(i, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`the show's outcome is ${brief(reply['outcome'])}, not presented: ${brief(reply, 1200)}`]),
  ];
}
export const presented = (reply: JsonObject | undefined, what: string): void => none(presentedFailures(obj(reply, what)), `${what} is presented`);
export function valuesOf(reply: JsonObject | undefined, what: string): JsonObject {
  const r = obj(reply, what);
  expect(r['outcome'], `${what}: the frame is evaluated: ${brief(r, 800)}`).toBe('evaluated');
  return obj(r['values'], `${what}: values`);
}
export function dataHashOf(reply: JsonObject | undefined, what: string): string {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is evaluated: ${brief(r, 800)}`).toBe('evaluated');
  return str(r['data_hash'], `${what}: data_hash`);
}
export function cameraOf(reply: JsonObject | undefined, camera: string, what: string): { position: V3; target: V3 } {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is evaluated: ${brief(r, 800)}`).toBe('evaluated');
  const pose = obj(obj(obj(r['film'], `${what}: film`)['cameras'], `${what}: film.cameras`)[camera], `${what}: film.cameras.${camera}`);
  return { position: v3(pose['position'], `${what}: ${camera}.position`), target: v3(pose['target'], `${what}: ${camera}.target`) };
}

export interface State { pos: V3; linear: V3 }
export interface Row { step: number; kind: string; a: string; b: string | null; speed: number | null }
export interface Bake { hashes: string[]; bodies: Record<string, State[]>; rows: Row[] }
export function bakeOf(reply: JsonObject | undefined, what: string): Bake {
  const r = obj(reply, what);
  expect(r['ok'], `${what}: the world bakes: ${brief(r, 1200)}`).toBe(true);
  const hashes = arr(r['step_hashes'], `${what}: step_hashes`).map((h, k) => str(h, `${what}: step_hashes[${k}]`));
  const bodies: Record<string, State[]> = {};
  for (const [id, states] of Object.entries(obj(r['bodies'], `${what}: bodies`))) {
    bodies[id] = arr(states, `${what}: bodies.${id}`).map((s, k) => { const o = obj(s, `${what}: bodies.${id}[${k}]`); return { pos: v3(o['pos'], `${what}: bodies.${id}[${k}].pos`), linear: v3(o['linear'], `${what}: bodies.${id}[${k}].linear`) }; });
  }
  const rows = arr(r['occurrences'], `${what}: occurrences`).map((v, i) => {
    const o = obj(v, `${what}: occurrences[${i}]`);
    return { step: num(o['step'], `${what}: occurrences[${i}].step`), kind: str(o['kind'], `${what}: occurrences[${i}].kind`), a: str(o['a'], `${what}: occurrences[${i}].a`), b: typeof o['b'] === 'string' ? o['b'] : null, speed: typeof o['speed'] === 'number' ? o['speed'] : null };
  });
  return { hashes, bodies, rows };
}
export function contactOf(bake: Bake, what: string): Row {
  const hit = bake.rows.find((r) => r.kind === 'hit' && (r.a === BODY || r.b === BODY) && [r.a, r.b].includes(PAGE));
  expect(hit, `${what}: an occurrence of kind hit between ${BODY} and ${PAGE}: ${brief(bake.rows.slice(0, 20))}`).toBeDefined();
  return hit!;
}

export interface Judged { result: string; row: JsonObject | null; issues: JsonObject[] }
export function judgedOf(reply: JsonObject | undefined, kind: string, what: string): Judged {
  const r = obj(reply, what);
  const rows = Array.isArray(r['requirements']) ? r['requirements'].filter(isObject) : [];
  const row = rows.find((x) => x['kind'] === kind) ?? rows[0] ?? null;
  expect(typeof r['result'], `${what}: the verdict has a result: ${brief(r, 800)}`).toBe('string');
  return { result: String(r['result']), row, issues: row && Array.isArray(row['issues']) ? row['issues'].filter(isObject) : [] };
}
export function passedFailures(j: Judged, what: string): string[] {
  if (!j.row) return [`${what}: the verdict holds no row for the check`];
  const failures: string[] = [];
  if (j.row['result'] !== 'PASS') failures.push(`${what}: the check's row is ${String(j.row['result'])}, not PASS: ${brief(j.row, 1500)}`);
  const raised = j.issues.filter((i) => i['severity'] === 'error');
  if (raised.length) failures.push(`${what}: the check raises ${raised.map((i) => String(i['code'])).join(', ')}: ${brief(raised, 1500)}`);
  return failures;
}
export function verdictOn(bin: string, evidence: string, documents: Record<string, JsonObject>, check: JsonObject, what: string, planted?: string): Judged[] {
  const docs = Object.keys(documents);
  const calls = [...docs.map((d) => present(documents[d]!, d)), ...docs.map((_, i) => ({ call: 'verdict', claim: claimId(i + 1) }))];
  const r = runShow(bin, { evidence, docs, claims: docs.map((doc) => ({ doc, check })), ...(planted ? { planted } : {}) }, calls, what);
  return docs.map((d, i) => judgedOf(r[docs.length + i], String(check['kind']), `${what}: the verdict on ${d}`));
}
export const HONEST: JsonObject = { kind: 'honest_numbers' };
export const FILM_AUDIT: JsonObject = { kind: 'film.audit' };

const REFERENCE_MACS = [
  { model: 'Mac15,7', chip: 'Apple M3 Pro', gib: 36 },
  { model: 'Mac15,12', chip: 'Apple M3', gib: 16 },
  { model: 'Mac17,10', chip: 'Apple M5 Max', gib: 64 },
];
export function referenceMacProblem(): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const sh = (...args: string[]): string => execFileSync('sysctl', ['-n', ...args], { encoding: 'utf8' }).trim();
  try {
    const [model, chip, gib] = [sh('hw.model'), sh('machdep.cpu.brand_string'), Math.round(Number(sh('hw.memsize')) / 2 ** 30)];
    return REFERENCE_MACS.some((m) => m.model === model && m.chip === chip && m.gib === gib) ? null : `not a reference Mac: ${model} / ${chip} / ${gib} GiB`;
  } catch (e) {
    return `cannot read the machine: ${(e as Error).message}`;
  }
}
export function requireReferenceMac(): void {
  const problem = referenceMacProblem();
  if (problem) inconclusive(`pixel and web-player hashes are compared on a reference Mac (Mac15,7, Mac15,12 or Mac17,10); this machine: ${problem}`);
}

export const NODE = process.execPath;
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const HARNESS = join(REPO, 'scripts/agent-harness.mjs');
export const SCENARIO = 'energy-lesson';
export const BRIEF = "Lesson 1 of a 3D book on energy, Energy stores: a book on a desk that opens to a pop-up scene of everyday objects and eight jars, one per energy store; predict where a falling book's energy goes, test it by knocking the book off a shelf, prove it from the measured stores, then tap each object to see its store.";
export type Line = { [key: string]: any };
const parseObject = (raw: string): Line | undefined => {
  try { const v: unknown = JSON.parse(raw); return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Line) : undefined; } catch { return undefined; }
};
export const jsonLines = (text: string): Line[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function requireLive(): { token: string; claude: string } {
  if (process.env['DEEP_HARNESS_LIVE'] !== '1') blocked('this test starts a real Claude Code session on your plan; run it by hand with DEEP_HARNESS_LIVE=1 and CLAUDE_CODE_OAUTH_TOKEN');
  const token = process.env['CLAUDE_CODE_OAUTH_TOKEN'];
  if (!token) blocked('the live session signs in with CLAUDE_CODE_OAUTH_TOKEN (make one with `claude setup-token`)');
  const claude = (process.env['PATH'] ?? '').split(delimiter).map((d) => join(d, 'claude')).find((p) => existsSync(p));
  if (!claude) blocked('no `claude` on PATH');
  if (!existsSync(CLI)) blocked(`the deep CLI is not built at ${CLI} (npm run build --workspaces)`);
  return { token: token!, claude: realpathSync(claude!) };
}

const owned = new Set<number>();
const made: string[] = [];
export async function cleanup(): Promise<void> {
  for (const pid of owned) { try { process.kill(pid, 'SIGTERM'); } catch { owned.delete(pid); } }
  const until = Date.now() + 5000;
  while ([...owned].some((p) => { try { process.kill(p, 0); return true; } catch { return false; } }) && Date.now() < until) await sleep(50);
  for (const pid of owned) { try { process.kill(pid, 'SIGKILL'); } catch { } }
  owned.clear();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
}
export interface Home { tmp: string; home: string; bin: string; root: string }
export function makeHome(claude: string): Home {
  const tmp = realpathSync(mkdtempSync('/tmp/dh687-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(bin);
  for (const [name, text] of Object.entries({ deep: `#!/bin/sh\nexec '${NODE}' '${CLI}' "$@"\n`, claude: `#!/bin/sh\nexec '${claude}' "$@"\n`, launchctl: '#!/bin/sh\nexit 0\n', systemctl: '#!/bin/sh\nexit 0\n' })) {
    writeFileSync(join(bin, name), text, { mode: 0o755 });
  }
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark' }));
  return { tmp, home, bin, root: join(home, '.deepbuild') };
}
const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'OPENAI_API_KEY'];
export function childEnv(h: Home, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|OTEL_|npm_)/.test(k) && k !== 'NODE_OPTIONS' && !BILLING.includes(k)) env[k] = v;
  return { ...env, HOME: h.home, PATH: `${h.bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C', ...extra };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, timeoutMs: number, cwd = REPO): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); done({ code, stdout, stderr }); });
  });
}
export async function startHub(h: Home): Promise<ChildProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(h), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((done) => {
    let first = '';
    const timer = setTimeout(() => done(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; first += d; if (first.includes('\n')) { clearTimeout(timer); done(parseObject(first.split('\n')[0]!)?.['ready'] === true); } });
    child.on('exit', () => { clearTimeout(timer); done(false); });
  });
  if (!ready) blocked(`the hub didn't start: ${out.slice(0, 2000)}`);
  return child;
}
export interface Ev { id: string; kind: string; ts: number; log_pos: number; session?: string; subject?: string; evidence?: unknown[]; data: Line }
export async function allEvents(h: Home): Promise<Ev[]> {
  const sock = net.connect(join(h.root, 'hub.sock'));
  sock.setEncoding('utf8');
  let buffer = '';
  const lines: Line[] = [];
  sock.on('data', (c: string) => { buffer += c; let i: number; while ((i = buffer.indexOf('\n')) >= 0) { lines.push(parseObject(buffer.slice(0, i)) ?? {}); buffer = buffer.slice(i + 1); } });
  const wait = async (match: (l: Line) => boolean): Promise<Line> => {
    const until = Date.now() + 30_000;
    for (;;) { const l = lines.find(match); if (l) return l; if (Date.now() > until) return blocked('the hub did not answer on its socket'); await sleep(20); }
  };
  try {
    await wait(() => lines.length > 0);
    sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(h.root, 'control.token'), 'utf8').trim() })}\n`);
    await wait((l) => 'role' in l || 'error' in l);
    const out: Ev[] = [];
    for (let after = 0, n = 0; ; n++) {
      const id = `events.read#${n}`;
      sock.write(`${JSON.stringify({ v: 1, id, method: 'events.read', params: { after, limit: 1000 } })}\n`);
      const reply = await wait((l) => l['id'] === id);
      const events = ((reply['result'] ?? {})['events'] ?? []) as Ev[];
      if (!events.length) return out;
      out.push(...events);
      after = events[events.length - 1]!.log_pos;
    }
  } finally {
    sock.destroy();
  }
}
export async function liveHarness(planted?: string): Promise<{ h: Home; line: Line; events: Ev[]; ran: Ran }> {
  const { token, claude } = requireLive();
  const h = makeHome(claude);
  await startHub(h);
  const setup = await run(NODE, [CLI, 'setup'], childEnv(h), 180_000);
  if (setup.code !== 0) blocked(`deep setup must exit 0: ${setup.stdout.slice(0, 1500)} ${setup.stderr.slice(0, 1500)}`);
  const work = join(h.tmp, 'work');
  mkdirSync(work);
  writeFileSync(join(work, 'brief.md'), `${BRIEF}\n`);
  const mcp = join(h.tmp, 'mcp.json');
  writeFileSync(mcp, JSON.stringify({ mcpServers: { deep: { type: 'stdio', command: NODE, args: [CLI, 'mcp'] } } }, null, 2));
  const args = [HARNESS, 'run', '--scenario', SCENARIO, '--workdir', work, '--mcp-config', mcp, '--claude', join(h.bin, 'claude'), '--timeout-ms', '2400000', '--out', join(h.tmp, 'out'), '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', ...(planted ? ['--planted', planted] : [])];
  const ran = await run(NODE, args, childEnv(h, { CLAUDE_CODE_OAUTH_TOKEN: token }), 2_700_000);
  const line = jsonLines(ran.stdout).find((l) => typeof l['run'] === 'string' && 'verdict' in l);
  if (!line) blocked(`the harness printed no run line for the ${SCENARIO} scenario: exit ${ran.code}, ${ran.stdout.slice(0, 1500)} ${ran.stderr.slice(-1500)}`);
  if (!planted && line!['verdict'] === 'BLOCKED') blocked(`the harness's ${SCENARIO} run was BLOCKED: ${String(line!['reason'])}`);
  if (!planted && line!['verdict'] !== 'PASS') inconclusive(`the harness's ${SCENARIO} run was ${String(line!['verdict'])}: ${String(line!['reason'])}`);
  return { h, line: line!, events: await allEvents(h), ran };
}

export const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--autoplay-policy=no-user-gesture-required',
];
const WEBGPU_ON = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'];
const WEBGPU_OFF = ['--disable-features=WebGPUService'];
type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Protocol {
  private n = 0;
  private readonly pending = new Map<number, { done: (r: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private readonly listeners: { session: string; method: string; on: (p: Record<string, unknown>) => void }[] = [];
  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as Message;
      if (m.id !== undefined) { const p = this.pending.get(m.id); this.pending.delete(m.id); if (m.error) p?.fail(Error(m.error.message)); else p?.done(m.result ?? {}); }
      else if (m.method) for (const l of this.listeners) if (l.session === (m.sessionId ?? '') && l.method === m.method) l.on(m.params ?? {});
    });
  }
  static async connect(url: string): Promise<Protocol> {
    const ws = new WebSocket(url);
    await new Promise<void>((done, fail) => { ws.addEventListener('open', () => done()); ws.addEventListener('error', () => fail(Error(`no DevTools connection at ${url}`))); });
    return new Protocol(ws);
  }
  send(method: string, params: Record<string, unknown> = {}, session = '', timeoutMs = 60_000): Promise<Record<string, unknown>> {
    const id = ++this.n;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.pending.delete(id); fail(Error(`${method}: no answer within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, { done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }
  on(session: string, method: string, on: (p: Record<string, unknown>) => void): void { this.listeners.push({ session, method, on }); }
  close(): void { this.ws.close(); }
}
export class Tab {
  readonly requests: string[] = [];
  constructor(private readonly cdp: Protocol, private readonly session: string) {}
  async evaluate<T>(expression: string, timeoutMs = 60_000): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, this.session, timeoutMs);
    const thrown = r['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (thrown) throw Error(`a script in the page threw: ${thrown.text ?? ''} ${thrown.exception?.description ?? ''}`);
    return (r['result'] as { value?: T } | undefined)?.value as T;
  }
}
export class Chrome {
  private constructor(private readonly chrome: ChildProcess, private readonly cdp: Protocol, private readonly profile: string) {}
  static async open(webgpu: boolean): Promise<Chrome> {
    if (!existsSync(CHROME)) blocked(`no Google Chrome at ${CHROME}. Unblock: install Google Chrome there or set CHROME_BIN`);
    const profile = mkdtempSync(join(tmpdir(), 'deep-687-chrome-'));
    const chrome = spawn(CHROME, [...CHROME_ARGS, ...(webgpu ? WEBGPU_ON : WEBGPU_OFF), `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: 'ignore' });
    const portFile = join(profile, 'DevToolsActivePort');
    const until = Date.now() + 60_000;
    while (!existsSync(portFile) || readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > until || chrome.exitCode !== null) { stopChrome(chrome, profile); blocked(`${CHROME} opened no DevTools port within 60 s`); }
      await sleep(100);
    }
    const [port, path] = readFileSync(portFile, 'utf8').split('\n');
    let cdp: Protocol;
    try { cdp = await Protocol.connect(`ws://127.0.0.1:${port!.trim()}${path!.trim()}`); } catch (e) { stopChrome(chrome, profile); return blocked((e as Error).message); }
    return new Chrome(chrome, cdp, profile);
  }
  async open(url: string): Promise<Tab> {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' }) as { targetId: string };
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }) as { sessionId: string };
    const tab = new Tab(this.cdp, sessionId);
    this.cdp.on(sessionId, 'Network.requestWillBeSent', (p) => tab.requests.push(String((p['request'] as { url?: string } | undefined)?.url ?? '')));
    for (const m of ['Network.enable', 'Page.enable', 'Runtime.enable']) await this.cdp.send(m, {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sessionId);
    await this.cdp.send('Page.navigate', { url }, sessionId).catch(() => undefined);
    return tab;
  }
  async close(): Promise<void> {
    await this.cdp.send('Browser.close', {}, '', 5_000).catch(() => undefined);
    this.cdp.close();
    stopChrome(this.chrome, this.profile);
  }
}
function stopChrome(chrome: ChildProcess, profile: string): void {
  if (chrome.pid && chrome.exitCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { } }
  rmSync(profile, { recursive: true, force: true });
}
const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const [root, log] = process.argv.slice(1);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.png': 'image/png' };
const s = http.createServer((q, r) => {
  const url = decodeURIComponent((q.url || '/').split('?')[0].split('#')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\\/+/, '');
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(path.resolve(root) + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  fs.appendFileSync(log, q.method + ' ' + (body ? 200 : 404) + ' /' + rel + ' ' + (body ? crypto.createHash('sha256').update(body).digest('hex') : '-') + '\\n');
  if (!body) { r.statusCode = 404; r.end(); return; }
  r.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
  r.end(body);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;
export interface Served { method: string; status: number; path: string; sha: string }
export class Server {
  private child: ChildProcess | null = null;
  private dir = '';
  private log = '';
  async start(root: string): Promise<string> {
    this.dir = mkdtempSync(join(tmpdir(), 'deep-687-server-'));
    this.log = join(this.dir, 'served.log');
    const child = spawn(NODE, ['-e', SERVER, root, this.log], { stdio: ['ignore', 'pipe', 'inherit'] });
    this.child = child;
    const port = await new Promise<number>((done, fail) => { child.stdout!.once('data', (d: Buffer) => done(Number(String(d).trim()))); child.once('error', fail); });
    return `http://127.0.0.1:${port}`;
  }
  served(): Served[] {
    if (!this.log || !existsSync(this.log)) return [];
    return readFileSync(this.log, 'utf8').split('\n').filter(Boolean).map((l) => { const [method, status, path, sha] = l.split(' '); return { method: method!, status: Number(status), path: path!.slice(1), sha: sha! }; });
  }
  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child?.pid && child.exitCode === null) await new Promise<void>((done) => { child.once('exit', () => done()); child.kill(); });
    if (this.dir) rmSync(this.dir, { recursive: true, force: true });
  }
}
