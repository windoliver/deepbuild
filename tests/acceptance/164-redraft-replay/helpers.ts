import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import {
  LINEAR, RADIUS, SPAN_SECONDS, STEP, STEP_RATE,
  type Baked, type JsonObject, type JsonValue, type Shown, type V3,
} from './judges.ts';

export * from './judges.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const BUILD = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${brief(v)}`).toBe(true);
  return v as number;
}
export function v3(v: JsonValue | undefined, what: string): V3 {
  const a = arr(v, what);
  expect(a.length, `${what} holds three numbers`).toBe(3);
  return [num(a[0], `${what}[0]`), num(a[1], `${what}[1]`), num(a[2], `${what}[2]`)];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 12).join('\n  ')}`).toEqual([]);
}
function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function useShow(): () => string {
  let dir = '';
  let built = { path: '', error: 'the build never ran', missing: false };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-164-replay-bin-'));
    const path = [...(existsSync(RUSTUP) ? [RUSTUP] : []), process.env['PATH'] ?? ''].join(delimiter);
    const env = { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync('cargo', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) {
      built = { path: '', error: `cargo could not run: ${r.error.message}`, missing: true };
      return;
    }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      built = { path: '', error: `cargo ${BUILD.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, missing: false };
      return;
    }
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    const out = join(dir, 'deep-show');
    copyFileSync(join(target, 'debug', 'deep-show'), out);
    built = { path: out, error: '', missing: false };
  }, 2 * TIMEOUT);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  return (): string => {
    if (built.missing) blocked(built.error);
    expect(built.error, `the binary builds: cargo ${BUILD.join(' ')}`).toBe('');
    return built.path;
  };
}
export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => {
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  return (): string => {
    const d = mkdtempSync(join(tmpdir(), 'deep-164-replay-'));
    made.push(d);
    return d;
  };
}

export const SESSION = 'sess-alpha';
export const WORLD = 'lab';
export const BALL = 'ball';
export const FLOOR = 'floor';
export const FIRE = 'fire';
export const CLOCK = 'clock';
export const REMAP = 'again';
export const CLOCK_PATH = `items/${CLOCK}/at/pos`;
export const BALL_POS = `items/${BALL}/at/pos`;
export const BALL_ROT = `items/${BALL}/at/rot`;
export const docId = (n: number): string => `01JB0164R0${String(n).padStart(16, '0')}`;
export const panelOf = (k: number): string => `lab-${k + 1}`;

export function labWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: STEP_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 164, mode: 'dynamic',
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 16, particles: 0 },
    contact_materials: { ground: { friction: 0.6, restitution: 0 }, rubber: { friction: 0.6, restitution: 0, density: 500 } },
    shapes: { slab: { kind: 'box', half: [100, 0.1, 5] }, sphere: { kind: 'sphere', radius: RADIUS } },
    bodies: {
      [FLOOR]: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'ground' }], pose: { pos: [80, -0.1, 0] } },
      [BALL]: { kind: 'dynamic', shapes: [{ shape: 'sphere', contact_material: 'rubber' }], pose: { pos: [0, RADIUS, 0] }, sleep: false },
    },
    inputs: { launch: { kind: 'launch', targets: [BALL], on: { control: FIRE }, linear: [...LINEAR] } },
    outputs: { [BALL]: { from: BALL, read: 'pose', to: `items/${BALL}/at` } },
  };
}
export const PRESET: JsonObject = { [REMAP]: { target: 'document', map: { replay: { on: { list: `${WORLD}.occurrences`, kinds: ['hit'], a: BALL, b: FLOOR } } } } };
export function labDoc(title: string, replays: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [5, 4, 22], target: [5, 2, 0], fov: 40 } },
    [BALL]: { kind: 'mark.sphere@1', params: { size: [2 * RADIUS, 2 * RADIUS, 2 * RADIUS] }, at: { pos: [0, RADIUS, 0] } },
    [CLOCK]: { kind: 'mark.box@1', params: { size: [0.2, 0.2, 0.2] }, at: { pos: [0, -1, 0] } },
  };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #164 acceptance fixture.`, size: [640, 360], camera: 'cam', seed: 164,
    transport: { span: `${SPAN_SECONDS}s`, frame_rate: [STEP_RATE, 1] }, requires: { modules: { scene3d: '^1', physics: '^1' } },
    controls: { [FIRE]: { kind: 'press', class: 'document', label: 'Fire', role: 'button' } },
    worlds: { [WORLD]: labWorld() },
    channels: { tick: { target: `${CLOCK_PATH}/0`, type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${SPAN_SECONDS}s`, value: SPAN_SECONDS, interp: 'linear' } } } },
    ...(replays ? { time_remaps: PRESET } : {}),
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }])),
  };
}

export function scenarioOf(evidence: string, docs: readonly string[], calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Agent alpha: launch lab', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    clock: { refresh_hz: 60, lead: 0, check: 0 },
    panels: Object.fromEntries(docs.map((_, k) => [panelOf(k), { rect: [0, 360 * k, 640, 360] }])),
    docs: Object.fromEntries(docs.map((d, k) => [d, { panel: panelOf(k) }])),
    ...(planted ? { planted } : {}), calls,
  };
}
export const showCall = (at: number, doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', at, session: SESSION, doc, document, include: ['issues'] });
export const pressCall = (at: number, panel: string): JsonObject => ({ call: 'input', at, panel, event: { type: 'control', control: FIRE, value: true } });
export const frameCall = (at: number, doc: string, t: number): JsonObject => ({ call: 'eval', at, doc, t, paths: [CLOCK_PATH, BALL_POS, BALL_ROT] });
export const worldCall = (at: number, doc: string): JsonObject => ({ call: 'world', at, doc, world: WORLD });

export function runShow(bin: string, evidence: string, docs: readonly string[], calls: JsonObject[], planted?: string): JsonObject[] {
  const label = `deep-show run (${calls.length} calls${planted ? `, its planted program ${planted}` : ''})`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenarioOf(evidence, docs, calls, planted))}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 3,000 s`);
  expect(r.error?.message ?? '', `${label} ran`).toBe('');
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  let answer: JsonValue;
  try {
    answer = JSON.parse(lines[0]!) as JsonValue;
  } catch {
    return expect.fail(`${label}: its line is JSON: ${lines[0]!.slice(0, 1500)}`);
  }
  const out = obj(answer, `${label}: the answer`);
  expect(out['ok'], `${label} accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export function presentedFailures(reply: JsonObject): string[] {
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return [
    ...[...notices, ...issues].filter((n) => n['code'] === 'unknown_kind').map((n) => `an item is skipped as a kind the build doesn't know: ${brief(n, 600)}`),
    ...issues.filter((i) => i['severity'] === 'error').map((i) => `the check raises an error: ${brief(i, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`the show's outcome is ${brief(reply['outcome'])}, not presented: ${brief(reply, 1500)}`]),
  ];
}
export function pressFlick(reply: JsonObject, what: string): number {
  const appended = arr(reply['appended'], `${what}: the entries the press appended to the session's input track (${brief(reply, 400)})`).map((e, i) => obj(e, `${what}: appended[${i}]`));
  expect(appended.map((e) => e['control']), `${what} appends one entry of ${FIRE}`).toEqual([FIRE]);
  return num(appended[0]!['t'], `${what}: the entry's flick`);
}
export function shownOf(reply: JsonObject, t: number, what: string): Shown {
  expect(reply['outcome'], `${what}: the frame at ${t} flicks is evaluated: ${brief(reply, 600)}`).toBe('evaluated');
  const values = obj(reply['values'], `${what}: values`);
  return { t, clock: v3(values[CLOCK_PATH], `${what}: ${CLOCK_PATH}`)[0], pos: v3(values[BALL_POS], `${what}: ${BALL_POS}`), rot: v3(values[BALL_ROT], `${what}: ${BALL_ROT}`) };
}
export function bakedOf(reply: JsonObject, what: string): Baked {
  expect(reply['ok'], `${what}: the world bakes: ${brief(reply)}`).toBe(true);
  const hashes = arr(reply['step_hashes'], `${what}: step_hashes`).map((h, k) => {
    expect(h, `${what}: step_hashes[${k}] is a u64 as 16 hex`).toMatch(/^[0-9a-f]{16}$/);
    return h as string;
  });
  const states = arr(obj(reply['bodies'], `${what}: bodies`)[BALL], `${what}: bodies.${BALL}`);
  const ball = states.map((s, k) => v3(obj(s, `${what}: bodies.${BALL}[${k}]`)['pos'], `${what}: bodies.${BALL}[${k}].pos`));
  const hits = arr(reply['occurrences'], `${what}: occurrences`).filter(isObject)
    .filter((o) => o['kind'] === 'hit' && [o['a'], o['b']].sort().join() === [BALL, FLOOR].sort().join())
    .map((o, i) => num(o['step'], `${what}: the ball's hit ${i} on the floor: step`) * STEP)
    .sort((a, b) => a - b);
  return { hashes, ball, hits };
}
