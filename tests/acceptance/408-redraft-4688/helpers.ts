import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };

export const ID = '#408.5416e245';
// deadline: the test's seven deep-show processes, after the build; build and test stay under the lane's 20 minutes
export const TEST_MS = 4 * 60_000;
// deadline: a cold release build of deep-show, inside the test's own bound
const BUILD_MS = 14 * 60_000;
// deadline: one deep-show run process of the film, a show and its verdicts
const RUN_MS = 30_000;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}

export const cargoArgs = ['build', '--locked', '--release', '--bin', SHOW, '--no-default-features', '--features', 'full'];

export function useRelease(): () => string {
  let dir = '';
  let built = { bin: '', error: 'not built' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-408-4688-bin-'));
    // deadline: the build's own bound, BUILD_MS
    const r = spawnSync('cargo', cargoArgs, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV }, timeout: BUILD_MS, killSignal: 'SIGKILL' });
    if (r.error) built = { bin: '', error: `cargo ${cargoArgs.join(' ')} could not finish: ${r.error.message}` };
    else if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      built = { bin: '', error: `cargo ${cargoArgs.join(' ')} failed:\n${lines.join('\n').slice(-4000)}` };
    } else {
      const bin = join(dir, SHOW);
      copyFileSync(join(TARGET, 'release', SHOW), bin);
      built = { bin, error: '' };
    }
  // deadline: the build's bound and a minute to copy the binary out
  }, BUILD_MS + 60_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(built.error, `the binary builds: cargo ${cargoArgs.join(' ')}`).toBe('');
    return built.bin;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-408-4688-')); made.push(d); return d; };
}

export function run(bin: string, scenario: JsonObject): { replies: JsonObject[]; wallMs: number } {
  const calls = arr(scenario['calls'], 'the calls').length;
  const started = performance.now();
  // deadline: RUN_MS for one process of the film
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_MS, killSignal: 'SIGKILL' });
  const wallMs = performance.now() - started;
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} run: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  expect(timedOut, `${SHOW} run finished within ${RUN_MS} ms`).toBe(false);
  expect(r.status, `${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${SHOW} run: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${SHOW} run: the answer`);
  expect(out['ok'], `${SHOW} run refused the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${SHOW} run: replies`).map((v, i) => obj(v, `${SHOW} run: replies[${i}]`));
  expect(replies.length, `${SHOW} run: one reply per call`).toBe(calls);
  return { replies, wallMs };
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: film', process: { pid: 4100, start: 1_000 } } as const;
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const DOC = ulid('01JB408D', 1);
const CLAIM = `claim:${ulid('01JB408C', 1)}`;
export const REQ = `req:${ulid('01JB408Q', 1)}`;
export const CHECK: JsonObject = { kind: 'film.layout' };

export function scenarioOf(evidence: string, document: JsonObject, verdicts: number): JsonObject {
  return {
    evidence,
    sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } },
    docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: [{ id: REQ, check: CHECK }] } },
    calls: [
      { call: 'deep_show', session: ALPHA.id, doc: DOC, document, include: ['issues'] },
      ...Array.from({ length: verdicts }, () => ({ call: 'verdict', claim: CLAIM })),
    ],
  };
}

export function rowOf(verdict: JsonObject): JsonObject | null {
  const rows = Array.isArray(verdict['requirements']) ? verdict['requirements'].filter(isObject) : [];
  return rows.find((r) => r['id'] === REQ) ?? null;
}

export const SIZE: [number, number] = [1920, 1080];
export const CUES = 60;
export const ROWS = 5;
export const COLS = 8;
export const STROKES = 200;
export const SEGMENTS = 64;
export const CUE_FLICKS = 70_560_000;
const CELL: [number, number] = [240, 216];
const SWEEP = 'sweep';
const LETTERS = 'ABCDEFGH';

export const labelOf = (r: number, c: number): string => `label-${r}-${c}`;
const textPos = (r: number, c: number): [number, number] => [c * CELL[0] + 45, r * CELL[1] + 88];
const gutterY = (g: number): number => g * CELL[1] + 201;
const rowY = (r: number): number => r * CELL[1] + 93;
const seconds = (k: number): string => `${((k + 1) / 10).toFixed(1)}s`;

export function sweepRow(k: number): number | null {
  const p = k % 10;
  return p % 2 === 0 ? p / 2 : null;
}
function sweepY(k: number): number {
  const p = k % 10;
  const r = sweepRow(k);
  return r !== null ? rowY(r) : gutterY(Math.min((p - 1) / 2, 3));
}

const polyline = (points: [number, number][]): string => points.map(([x, y], j) => `${j === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');

function gutterStroke(i: number): string {
  const g = i % 4;
  const a = 4 + (i % 16);
  const points: [number, number][] = [];
  for (let j = 0; j <= SEGMENTS; j++) points.push([20 + j * 28.4375, gutterY(g) + (j % 2 ? a : -a)]);
  return polyline(points);
}
function sweepStroke(): string {
  const points: [number, number][] = [];
  for (let j = 0; j <= SEGMENTS; j++) points.push([j * 28.75, j % 2 ? 45 : -45]);
  return polyline(points);
}

export function film(): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [960, 540, 0], view_width: 1920 } },
  };
  for (let i = 0; i < STROKES - 1; i++) {
    const id = `rule-${String(i).padStart(3, '0')}`;
    items[id] = { id, kind: 'path@1', name: `Rule ${i}`, order: `b${String(i).padStart(4, '0')}`, params: { d: gutterStroke(i), paint: { stroke: { role: 'ink', width: 2 } } } };
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const id = labelOf(r, c);
      const [x, y] = textPos(r, c);
      items[id] = { id, kind: 'text@1', name: `Label ${r} ${c}`, order: `c${r}${c}`, params: { text: `Label ${LETTERS[r]}${LETTERS[c]}`, size: 24 }, at: { pos: [x, y, 0] } };
    }
  }
  items[SWEEP] = { id: SWEEP, kind: 'path@1', name: 'Sweep', order: 'd0000', params: { d: sweepStroke(), paint: { stroke: { role: 'accent', width: 2 } } }, at: { pos: [0, sweepY(0), 0] } };
  const markers: JsonObject = {};
  const yKeys: JsonObject = {};
  for (let k = 0; k < CUES; k++) {
    const name = `cue-${String(k).padStart(2, '0')}`;
    markers[name] = { kind: 'cue', t: seconds(k), name: `Cue ${k}` };
    yKeys[`k${String(k).padStart(2, '0')}`] = { t: seconds(k), value: sweepY(k), interp: 'linear' };
  }
  return {
    format: 1, profile: 'film', title: 'Sixty cue ends',
    description: 'A #408 timing film: 40 labels in a grid, 199 ruled lines between their rows and one sweeping line that crosses a row of labels at every other cue end.',
    size: [...SIZE], camera: 'cam',
    transport: { span: '7s', frame_rate: 30 },
    items,
    markers,
    channels: {
      'sweep-x': { target: `items/${SWEEP}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '6s', value: 60, interp: 'linear' } } },
      'sweep-y': { target: `items/${SWEEP}/at/pos/1`, type: 'f32', keys: yKeys },
    },
  };
}

export function shapeProblems(doc: JsonObject): string[] {
  const items = Object.values(obj(doc['items'], 'the film: items')).filter(isObject);
  const texts = items.filter((i) => i['kind'] === 'text@1').length;
  const paths = items.filter((i) => i['kind'] === 'path@1');
  const segments = paths.map((p) => (String(obj(p['params'], 'a path: params')['d']).match(/L/g) ?? []).length);
  const cues = Object.values(obj(doc['markers'], 'the film: markers')).filter((m) => isObject(m) && m['kind'] === 'cue').length;
  const out: string[] = [];
  if (texts !== ROWS * COLS) out.push(`the film holds ${texts} texts, not ${ROWS * COLS}`);
  if (paths.length !== STROKES) out.push(`the film holds ${paths.length} strokes, not ${STROKES}`);
  if (segments.some((n) => n !== SEGMENTS)) out.push(`every stroke has ${SEGMENTS} segments, got ${brief([...new Set(segments)])}`);
  if (cues !== CUES) out.push(`the film holds ${cues} cue markers, not ${CUES}`);
  return out;
}

export interface Expected { text: string; t: number; ts: number[] }
export function expectedCrossings(): Expected[] {
  const out: Expected[] = [];
  for (let r = 0; r < ROWS; r++) {
    const ts: number[] = [];
    for (let k = 0; k < CUES; k++) if (sweepRow(k) === r) ts.push((k + 1) * CUE_FLICKS);
    for (let c = 0; c < COLS; c++) out.push({ text: labelOf(r, c), t: ts[0]!, ts });
  }
  return out.sort((a, b) => a.text.localeCompare(b.text));
}

const baseOf = (v: JsonValue | undefined): string => String(v ?? '').split('#')[0]!;

export function resultProblems(row: JsonObject): string[] {
  const out: string[] = [];
  if (row['result'] !== 'FAIL') out.push(`film.layout's row is ${brief(row['result'])}, not FAIL, though the sweep crosses a row of labels at 30 cue ends`);
  const issues = Array.isArray(row['issues']) ? row['issues'].filter(isObject) : [];
  const errors = issues.filter((i) => i['severity'] === 'error');
  const crossings = errors.filter((i) => i['code'] === 'layout.crossing');
  const others = errors.filter((i) => i['code'] !== 'layout.crossing');
  if (others.length) out.push(`film.layout raises errors other than the sweep's crossings: ${brief(others, 3000)}`);
  const read = crossings.map((i) => ({ text: String(i['text']), stroke: baseOf(i['stroke']), t: i['t'], ts: i['ts'] })).sort((a, b) => a.text.localeCompare(b.text));
  const wrongStroke = read.filter((x) => x.stroke !== SWEEP);
  if (wrongStroke.length) out.push(`a crossing names a stroke other than the sweep: ${brief(wrongStroke, 3000)}`);
  const expected = expectedCrossings();
  const got = read.map(({ text, t, ts }) => ({ text, t, ts }));
  if (JSON.stringify(got) !== JSON.stringify(expected)) out.push(`the crossings, each label with its first time and every cue end it is crossed at (flicks), differ from the film's: got ${brief(got, 4000)}, expected ${brief(expected, 4000)}`);
  if (crossings.some((i) => !Array.isArray(i['fix_ops']) || i['fix_ops'].length === 0)) out.push(`every crossing carries its fix as patch ops: ${brief(crossings.filter((i) => !Array.isArray(i['fix_ops'])), 1500)}`);
  return out;
}

function canonical(v: JsonValue | undefined): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export function digestOf(row: JsonObject): string {
  return createHash('sha256').update(canonical(row['issues'])).digest('hex');
}

export function checkMs(row: JsonObject): number | null {
  const timing = row['timing'];
  const v = isObject(timing) ? timing['check_ms'] : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

export interface Load { start: number; end: number }
export interface Bench {
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[] }) => JsonObject;
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  references: JsonObject[];
}
export async function bench(): Promise<Bench> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
}

export function unfit(machine: JsonObject, references: JsonObject[]): string | null {
  const hardware = ['model', 'chip', 'memoryBytes'];
  const reasons: string[] = [];
  if (!references.some((ref) => hardware.every((k) => machine[k] === ref[k]))) reasons.push(`${hardware.map((k) => `${k} ${brief(machine[k] ?? null)}`).join(', ')} is none of the reference Macs`);
  if (machine['power'] !== 'ac') reasons.push(`power is ${brief(machine['power'] ?? null)}, not mains`);
  if (machine['lowPowerMode'] !== false) reasons.push(`Low Power Mode is ${brief(machine['lowPowerMode'] ?? null)}`);
  if (machine['thermalState'] !== 'nominal') reasons.push(`thermal state is ${brief(machine['thermalState'] ?? null)}`);
  if (!machine['macosBuild']) reasons.push('the macOS build is missing');
  return reasons.length ? reasons.join('; ') : null;
}
