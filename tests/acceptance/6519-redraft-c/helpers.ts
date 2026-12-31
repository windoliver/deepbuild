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
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-c-home-')));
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
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-c-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-6519-c-bin-'));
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

export const SESSION = 'sess-6519-c';
export const DOC = '01JC6519FALL000000000000C3';
export const HERO = 'hero';
export const WORLD = 'level';
export const MOVES = 'moves';
export const JUMP = 'jump';
export const PUSH = 'push';

const SESSIONS: JsonObject = {
  [SESSION]: { thread: 'thread-6519-c', name: 'Test agent: a jump and a push from one entry', process: { pid: 4100, start: 1_000 } },
};
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
}

export function runShow(bin: string, sc: JsonObject, what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let out: JsonValue = null;
  try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run takes the scenario: ${brief(out, 1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const list = arr((out as JsonObject)['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'] as JsonValue, 'calls').length);
  return list;
}

export const FALL_FROM = 12;

export function fallingDocument(withPush: boolean): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  const on: JsonObject = { control: MOVES, each: 'entry' };
  return {
    format: 1, profile: 'scene', title: 'The long fall', description: 'A character body dropped from high over a floor, whose one key derives a jump and a push on it: a #6519 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6519, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls: {
      [MOVES]: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: { jump: { keys: ['Space'] } }, contexts: { play: ['jump'] } },
    },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6519, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [40, 0.5, 40] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          [HERO]: { kind: 'character', shapes: use('capsule'), pose: { pos: [0, FALL_FROM, 0] }, character: { jump: { height: 1 } } },
        },
        inputs: {
          [JUMP]: { kind: 'jump', targets: [HERO], on },
          ...(withPush ? { [PUSH]: { kind: 'move', targets: [HERO], on, velocity: [3, 0, 0] } } : {}),
        },
      },
    },
    items: { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 6, 18], target: [0, 4, 0], fov: 45 } } },
  };
}

export interface Entry { step: number; seq: number; control: string }

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  constructor(document: JsonObject) {
    this.add({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] }, 1);
  }
  add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, at);
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  key(code: string, key: string, step: number): void {
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key, phase: 'down' } }, step * STEP);
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key, phase: 'up' } }, step * STEP + STEP / 2);
  }
  track(): number { return this.add({ call: 'track', doc: DOC }, this.last + STEP); }
  read(track: string, entry: Entry): number {
    return this.add({ call: 'deep_query', session: SESSION, doc: DOC, what: 'input', of: track, entry: { step: entry.step, seq: entry.seq } }, this.last + 1);
  }
}

export function trackOf(reply: JsonObject, what: string): { hash: string; entries: Entry[] } {
  const hash = reply['hash'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: the track call names the track's sha256: ${brief(reply, 600)}`).toBe(true);
  const entries = arr(reply['track'], `${what}: the track's entries`).map((e, i) => {
    const o = obj(e, `${what}: track[${i}]`);
    const t = o['t'];
    expect(typeof t === 'number', `${what}: track[${i}] has its flick`).toBe(true);
    const step = typeof o['step'] === 'number' ? o['step'] : Math.ceil((t as number) / STEP);
    return { step, seq: typeof o['seq'] === 'number' ? o['seq'] : 0, control: String(o['control'] ?? '') };
  });
  return { hash: hash as string, entries };
}

export interface InputRead { stamped: number; inputs: JsonObject[]; changed: JsonObject[]; raw: JsonObject }

export function readOnePress(bin: string, evidence: string, withPush: boolean, step: number): InputRead {
  const what = withPush ? 'the fall with a jump and a push on Space' : 'the fall with a jump on Space';
  const first = new Script(fallingDocument(withPush));
  first.key('Space', ' ', step);
  const at = first.track();
  const replies = runShow(bin, scenario(evidence, first.calls), what);
  expect(replies[0]!['outcome'], `${what} is presented: ${brief(replies[0]!['issues'] ?? replies[0], 2000)}`).toBe('presented');
  const track = trackOf(replies[at]!, `${what}: the track`);
  const presses = track.entries.filter((e) => e.control === MOVES);
  expect(presses.length, `${what}: the one Space press made one entry on ${MOVES}: ${brief(track.entries, 600)}`).toBe(1);
  const second = new Script(fallingDocument(withPush));
  second.key('Space', ' ', step);
  second.track();
  const asked = second.read(track.hash, presses[0]!);
  const reply = runShow(bin, scenario(evidence, second.calls), `${what}: the press read`)[asked]!;
  expect(reply['code'] ?? reply['error'], `${what}: deep_query what: input answers, not refuses: ${brief(reply, 1500)}`).toBeUndefined();
  return {
    stamped: Number(reply['stamped']),
    inputs: arr(reply['inputs'], `${what}: inputs`).map((x, i) => obj(x, `${what}: inputs[${i}]`)),
    changed: arr(reply['changed'], `${what}: changed`).map((x, i) => obj(x, `${what}: changed[${i}]`)),
    raw: reply,
  };
}

export function whyOf(row: JsonObject): string {
  const why = row['why'];
  if (typeof why === 'string') return why;
  if (!isObject(why)) return '';
  if (typeof why['why'] === 'string') return why['why'];
  const inner = why['not_applied'];
  return isObject(inner) && typeof inner['why'] === 'string' ? inner['why'] : '';
}

export function rowOf(read: InputRead, input: string): JsonObject | undefined {
  return read.inputs.find((r) => r['input'] === input && r['target'] === HERO);
}
