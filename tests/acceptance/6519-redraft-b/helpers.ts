import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const TIMEOUT = 3_600_000;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${brief(v, 800)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${brief(v, 800)}`).toBe(true);
  return v as JsonValue[];
}

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-6519-show-'));
    const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
    const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) { built = { path: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` }; return; }
    copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
    built = { path: join(dir, 'deep-show'), error: '' };
  }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-show builds').toBe('');
    return built.path;
  };
}

export const SESSION = 'sess-6519';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-6519', name: 'Test agent: where an input went', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];

function scenario(evidence: string, doc: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [doc]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
}

function runShow(bin: string, evidence: string, doc: string, calls: JsonObject[], what: string): JsonObject[] {
  const sc = scenario(evidence, doc, calls);
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let out: JsonValue = null;
  try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run takes the scenario: ${brief(out, 1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const list = arr((out as JsonObject)['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(calls.length);
  return list;
}

export interface Press { t: number; control: string; value: JsonValue }
export interface Entry { step: number; seq: number; control: string; value: JsonValue }
export interface InputRead { entry: Entry; inputs: JsonObject[]; raw: JsonObject }

const at = (calls: JsonObject[], c: JsonObject): number => { calls.push({ ...c, at: calls.length + 1 }); return calls.length - 1; };

function opening(doc: string, document: JsonObject, track: Press[]): { calls: JsonObject[]; shown: number; loaded: number } {
  const calls: JsonObject[] = [];
  const shown = at(calls, { call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
  const load = track.map((p) => ({ t: p.t, control: p.control, value: p.value, writer: 'you' }));
  const loaded = at(calls, { call: 'track', doc, load });
  return { calls, shown, loaded };
}

function entriesOf(reply: JsonObject, what: string): { hash: string; entries: Entry[] } {
  const hash = reply['hash'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: the track call names the track's sha256: ${brief(reply, 600)}`).toBe(true);
  const perStep = new Map<number, number>();
  const entries = arr(reply['track'], `${what}: the track's entries`).map((e, i) => {
    const o = obj(e, `${what}: track[${i}]`);
    expect(typeof o['t'], `${what}: track[${i}] has its flick`).toBe('number');
    const step = Math.ceil((o['t'] as number) / STEP);
    const seq = perStep.get(step) ?? 0;
    perStep.set(step, seq + 1);
    return { step, seq, control: String(o['control'] ?? ''), value: o['value'] ?? null };
  });
  return { hash: hash as string, entries };
}

export function readEveryEntry(bin: string, evidence: string, doc: string, document: JsonObject, track: Press[], what: string): InputRead[] {
  const first = opening(doc, document, track);
  const played = runShow(bin, evidence, doc, first.calls, `${what}: loading the track`);
  expect(played[first.shown]!['outcome'], `${what} is presented: ${brief(played[first.shown]!['issues'] ?? played[first.shown], 2000)}`).toBe('presented');
  const { hash, entries } = entriesOf(played[first.loaded]!, what);
  expect(entries.length, `${what}: the track holds every entry it was loaded with`).toBe(track.length);
  const second = opening(doc, document, track);
  const asked = entries.map((e) => at(second.calls, { call: 'deep_query', session: SESSION, doc, what: 'input', of: hash, entry: { step: e.step, seq: e.seq } }));
  const replies = runShow(bin, evidence, doc, second.calls, `${what}: reading each entry`);
  expect(replies[second.loaded]!['hash'], `${what}: the second run holds the same track`).toBe(hash);
  return asked.map((i, n) => {
    const reply = replies[i]!;
    const entry = entries[n]!;
    const name = `${what}: the entry {step ${entry.step}, seq ${entry.seq}}`;
    expect(reply['code'] ?? reply['error'], `${name}: deep_query what: input answers, not refuses: ${brief(reply, 1500)}`).toBeUndefined();
    const inputs = arr(reply['inputs'], `${name}: inputs`).map((x, k) => obj(x, `${name}: inputs[${k}]`));
    return { entry, inputs, raw: reply };
  });
}

export function whyOf(row: JsonObject | undefined): { kind: string; why: string } {
  const why = row?.['why'];
  if (!isObject(why)) return { kind: '', why: '' };
  const nested = why['not_applied'];
  const inner: JsonObject = isObject(nested) ? nested : why;
  const named = why['kind'];
  const kind = typeof named === 'string' ? named : isObject(nested) ? 'not_applied' : '';
  const reason = inner['why'];
  return { kind, why: typeof reason === 'string' ? reason : '' };
}

const CAMERA: JsonObject = { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 1, 0], fov: 45 } };
const press = (label: string): JsonObject => ({ kind: 'press', class: 'document', label, role: 'button' });
const slider = (label: string, range: [number, number], value: number): JsonObject => ({ kind: 'slider', class: 'document', label, role: 'slider', range, default: value });

function scene(title: string, description: string, controls: JsonObject, worlds: JsonObject): JsonObject {
  return {
    format: 1, profile: 'scene', title, description, size: [640, 360], camera: 'cam', seed: 6519, transport: { span: '3s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1' } }, controls, worlds, items: { cam: CAMERA },
  };
}

const world = (parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6519, mode: 'dynamic',
  capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
  contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
  ...parts,
});

export const FALLER_DOC = '01JC6519FALL000000000000B1';
export const HERO = 'hero';
export const LEAP = 'leap';
export const JUMP_INPUT = 'jump';
export const PUSH_INPUT = 'push';
export const DROP_HEIGHT = 3;

export function fallingHeroDocument(): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  return scene(
    'The drop',
    'A character body let go 2.1 m above a floor, and one button that both jumps it and walks it along x: a #6519 acceptance fixture.',
    { [LEAP]: press('Leap') },
    {
      drop: world({
        shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          [HERO]: { kind: 'character', shapes: use('capsule'), pose: { pos: [0, DROP_HEIGHT, 0] }, character: { jump: { height: 1 } } },
        },
        inputs: {
          [JUMP_INPUT]: { kind: 'jump', targets: [HERO], on: { control: LEAP, each: 'entry' } },
          [PUSH_INPUT]: { kind: 'move', targets: [HERO], on: { control: LEAP, each: 'entry' }, data: { velocity: [2, 0, 0] } },
        },
      }),
    },
  );
}

export const SLOT_DOC = '01JC6519SLOT000000000000B2';
export const GAS = 'gas';
export const THROTTLE_INPUT = 'throttle';
export const PUSH_FORCE = 'push';
export const PUCK = 'puck';

export function throttledPuckDocument(): JsonObject {
  return scene(
    'The throttle',
    'A floating puck under a uniform push whose strength a slider sets through one set input: a #6519 acceptance fixture.',
    { [GAS]: slider('Gas', [0, 10], 0) },
    {
      lane: world({
        shapes: { ball: { kind: 'sphere', radius: 0.25 } },
        bodies: { [PUCK]: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, 1, 0] }, mass: 1, gravity_scale: 0, sleep: false } },
        forces: { [PUSH_FORCE]: { kind: { uniform: { accel: [2, 0, 0] } }, applies_to: [PUCK], strength: THROTTLE_INPUT } },
        inputs: { [THROTTLE_INPUT]: { kind: 'set', targets: [PUSH_FORCE], path: 'strength', value: 0, on: { control: GAS, each: 'entry' }, data: { value: GAS } } },
      }),
    },
  );
}
