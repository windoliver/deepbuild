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
export const STEPPED_AT = 30;

export const DOC = '01JC6519SLOT000000000000D1';
export const SESSION = 'sess-6519-d';
export const WORLD = 'yard';
export const GAS = 'gas';
export const INPUT = 'throttle';
export const FORCE = 'push';
export const PUCK = 'puck';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519d-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519d-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-6519d-bin-'));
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

export function yardDocument(): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'The throttled puck', description: 'A floating puck under a uniform push whose strength the gas slider sets on each entry: a #6519 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6519, transport: { span: '4s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls: { [GAS]: { kind: 'slider', class: 'document', label: 'Gas', role: 'slider', range: [0, 10], default: 0 } },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, 0, 0], seed: 6519, mode: 'dynamic',
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 16, particles: 0 },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { ball: { kind: 'sphere', radius: 0.25 } },
        bodies: { [PUCK]: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, 0, 0] }, mass: 1, sleep: false } },
        forces: { [FORCE]: { kind: { uniform: { accel: [2, 0, 0] } }, applies_to: [PUCK], strength: INPUT } },
        inputs: { [INPUT]: { kind: 'set', targets: [FORCE], path: 'strength', value: 0, on: { control: GAS, each: 'entry' }, data: { value: GAS } } },
      },
    },
    items: { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 0, 0], fov: 45 } } },
  };
}

function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-6519-d', name: 'Test agent: two entries on one slot', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
}

function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let out: JsonValue = null;
  try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run takes the scenario: ${brief(out)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === calls.length && replies.every(isObject), `${what}: one reply object per call: ${brief(replies)}`).toBe(true);
  return replies as JsonObject[];
}

export interface TrackEntry { t: number; step: number; seq: number; control: string; value: JsonValue }

export const stepOf = (t: number): number => Math.ceil(Math.max(t, 0) / STEP);

function entriesOf(reply: JsonObject): { hash: string; entries: TrackEntry[] } {
  const hash = typeof reply['hash'] === 'string' ? reply['hash'] : '';
  const listed = Array.isArray(reply['track']) ? reply['track'].filter(isObject) : [];
  const controls = listed.filter((e) => typeof e['control'] === 'string' && typeof e['t'] === 'number');
  const entries = controls.map((e, i) => {
    const t = e['t'] as number;
    const seq = controls.slice(0, i).filter((o) => stepOf(o['t'] as number) === stepOf(t)).length;
    return { t, step: stepOf(t), seq, control: e['control'] as string, value: e['value'] ?? null };
  });
  return { hash, entries };
}

export interface OneStepReads { presented: JsonObject; hash: string; entries: TrackEntry[]; first: JsonObject; second: JsonObject }

export function readsOfOneStep(bin: string, evidence: string, firstValue: number, secondValue: number): OneStepReads {
  const shown: JsonObject = { call: 'deep_show', session: SESSION, doc: DOC, document: yardDocument(), include: ['issues'], at: 1 };
  const input = (value: number, at: number): JsonObject => ({ call: 'input', panel: 'p1', event: { type: 'control', control: GAS, value }, at });
  const inputs = [input(firstValue, STEPPED_AT * STEP - STEP / 2), input(secondValue, STEPPED_AT * STEP - STEP / 4)];
  const track: JsonObject = { call: 'track', doc: DOC, at: (STEPPED_AT + 1) * STEP };
  const played = runShow(bin, evidence, [shown, ...inputs, track], 'the two entries played');
  const { hash, entries } = entriesOf(played[3]!);
  const ours = entries.filter((e) => e.control === GAS && e.step === STEPPED_AT);
  const read = (seq: number, at: number): JsonObject => ({ call: 'deep_query', session: SESSION, doc: DOC, what: 'input', of: hash, entry: { step: STEPPED_AT, seq: ours[seq]?.seq ?? seq }, at });
  const after = (STEPPED_AT + 2) * STEP;
  const replies = runShow(bin, evidence, [shown, ...inputs, track, read(0, after), read(1, after + 1)], 'both entries read');
  return { presented: played[0]!, hash, entries, first: replies[4]!, second: replies[5]! };
}

export function slotRows(reply: JsonObject): JsonObject[] {
  const rows = Array.isArray(reply['inputs']) ? reply['inputs'].filter(isObject) : [];
  return rows.filter((r) => r['target'] === FORCE && r['input'] === INPUT);
}

export function whyOf(row: JsonObject): string {
  const why = row['why'];
  if (typeof why === 'string') return why;
  if (!isObject(why)) return '';
  const inner = isObject(why['not_applied']) ? why['not_applied'] : why;
  return typeof inner['why'] === 'string' ? inner['why'] : '';
}
