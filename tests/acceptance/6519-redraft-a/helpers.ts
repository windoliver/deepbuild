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
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519a-home-')));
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
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519a-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-6519a-bin-'));
    const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
    const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) {
      built = { path: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` };
      return;
    }
    copyFileSync(join(TARGET, 'debug', 'deep-show'), join(dir, 'deep-show'));
    built = { path: join(dir, 'deep-show'), error: '' };
  }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-show builds').toBe('');
    return built.path;
  };
}

export const SESSION = 'sess-6519a';
export const DOC = '01JC6519REDA000000000000A1';
export const WORLD = 'yard';
export const PUCK = 'puck';

const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-6519a', name: 'Test agent: where an input went', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
}

function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let out: JsonValue = null;
  try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run takes the scenario: ${brief(out, 1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const list = arr((out as JsonObject)['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(calls.length);
  expect(list[0]!['outcome'], `${what}: the document is presented: ${brief(list[0]!['issues'] ?? list[0], 2000)}`).toBe('presented');
  return list;
}

const camera: JsonObject = { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 0, 0], fov: 45 } };

export function yardDocument(controls: JsonObject, force: string, input: string, inputSpec: JsonObject): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  return {
    format: 1, profile: 'scene', title: 'The pushed puck', description: 'A puck a force pushes, its strength set by a control: a #6519 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6519, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls,
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6519, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
        contact_materials: { m: { friction: 0.2, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [40, 0.5, 40] }, ball: { kind: 'sphere', radius: 0.25 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          [PUCK]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [0, 0.25, 0] }, mass: 1, sleep: false },
        },
        forces: { [force]: { kind: { uniform: { accel: [1, 0, 0] } }, applies_to: [PUCK], strength: input } },
        inputs: { [input]: inputSpec },
      },
    },
    items: { cam: camera },
  };
}

export interface Loaded { t: number; control: string; value: JsonValue }
export interface Asked { step: number; seq: number }

export const stepOf = (t: number): number => Math.ceil(t / STEP);

function loadCall(entries: Loaded[]): JsonObject {
  return { call: 'track', doc: DOC, load: entries.map((e) => ({ t: e.t, control: e.control, value: e.value, writer: 'you' })) };
}

function calls(document: JsonObject, entries: Loaded[], more: JsonObject[]): JsonObject[] {
  const list: JsonObject[] = [{ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] }, loadCall(entries), ...more];
  return list.map((c, i) => ({ ...c, at: (i + 1) * STEP }));
}

export function readEntries(bin: string, evidence: string, document: JsonObject, entries: Loaded[], asked: Asked[], what: string): JsonObject[] {
  const held = runShow(bin, evidence, calls(document, entries, []), `${what}: the track loads`)[1]!;
  const hash = held['hash'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: the track call names the track's sha256: ${brief(held, 600)}`).toBe(true);
  expect(arr(held['track'], `${what}: the held track`).length, `${what}: the hub holds every loaded entry: ${brief(held, 800)}`).toBe(entries.length);
  const reads = asked.map((a) => ({ call: 'deep_query', session: SESSION, doc: DOC, what: 'input', of: hash as string, entry: { step: a.step, seq: a.seq } }));
  const replies = runShow(bin, evidence, calls(document, entries, reads), `${what}: the reads`).slice(2);
  replies.forEach((r, i) => {
    expect(r['code'] ?? r['error'], `${what}: the read of entry {step ${asked[i]!.step}, seq ${asked[i]!.seq}} answers, not refuses: ${brief(r, 1500)}`).toBeUndefined();
    arr(r['inputs'], `${what}: inputs of entry {step ${asked[i]!.step}, seq ${asked[i]!.seq}}`);
  });
  return replies;
}

export function rowsOf(reply: JsonObject, input: string): JsonObject[] {
  return (reply['inputs'] as JsonValue[]).filter((r): r is JsonObject => isObject(r) && r['input'] === input);
}
