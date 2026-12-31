import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  REPO, RATE, STEP, Script, TIMEOUT, brief, inputRead, presented, reasonFields, reasonName, runShow, scenario, trackOf,
  type Entry, type InputRead, type JsonObject, type JsonValue, type Track,
} from '../5873/helpers.ts';

export { REPO, RATE, STEP, Script, TIMEOUT, brief, inputRead, presented, reasonFields, reasonName, runShow, scenario, trackOf };
export type { Entry, InputRead, JsonObject, JsonValue, Track };
export { useDeepShow, useScratch, platformerDocument, PLATFORMER, MOVES, HERO, WORLD as LEVEL } from '../5873/helpers.ts';

export const GAS = 'gas';
export const BOOST = 'boost';
export const MODE = 'mode';
export const THROTTLE = 'throttle';
export const GUST = 'gust';
export const PUSH = 'push';
export const WIND = 'wind';
export const PUCK = 'puck';
export const SAIL = 'sail';
export const WORLD = 'yard';
export const FIRST_PARENT = 'fd4a4b5fe7^1';

export const docId = (name: string): string => `01JC6519${name.toUpperCase().padEnd(16, '0')}A1`;

const camera: JsonObject = { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 1, 0], fov: 45 } };

export const slider = (label: string, fallback: number): JsonObject => ({ kind: 'slider', class: 'document', label, role: 'slider', range: [0, 10], default: fallback });
export const choice = (label: string, options: string[]): JsonObject => ({ kind: 'choice', class: 'document', label, role: 'radiogroup', options, default: options[0]! });

export function sceneDocument(title: string, description: string, controls: JsonObject, world: JsonObject, more: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'scene', title, description, size: [640, 360], camera: 'cam', seed: 6519,
    transport: { span: '2s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls, worlds: { [WORLD]: world }, items: { cam: camera }, ...more,
  };
}

export interface SetOn { control: string; each: 'entry' | 'change'; value: string }

export const setInput = (target: string, on: SetOn): JsonObject => ({
  kind: 'set', targets: [target], path: 'strength', value: 0, on: { control: on.control, each: on.each }, data: { value: on.value },
});

export const bodyIds = (n: number): string[] => (n === 1 ? [PUCK] : Array.from({ length: n }, (_, i) => `${PUCK}${i}`));

export function pushWorld(bodies: string[], on: SetOn, input = THROTTLE): JsonObject {
  const placed: JsonObject = {};
  bodies.forEach((id, i) => {
    placed[id] = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [2 * (i % 20), 1, 2 * Math.floor(i / 20)] } };
  });
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 1, gravity: [0, 0, 0], seed: 6519, mode: 'dynamic',
    capacity: { bodies: bodies.length, shapes: 1, joints: 0, contacts: 8, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: 0.25 } },
    bodies: placed,
    forces: { [PUSH]: { kind: { uniform: { accel: [2, 0, 0] } }, applies_to: bodies, strength: input } },
    inputs: { [input]: setInput(PUSH, on) },
  };
}

export function sailWorld(): JsonObject {
  const nu = 4;
  const nv = 4;
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, 0, 0], seed: 6519, mode: 'dynamic',
    capacity: { bodies: 1, shapes: 1, joints: 64, contacts: 64, particles: nu * nv },
    contact_materials: { cloth: { friction: 0.5, restitution: 0, density: 200 } },
    shapes: {}, bodies: {},
    soft: {
      [SAIL]: {
        shape: 'cloth', origin: [-0.3, 0.7, 0], du: [0.2, 0, 0], dv: [0, 0.2, 0], nu, nv, edges: 'grid', address: 'r{row}c{col}',
        masses: { default: 0.01 }, stretch: { hz: 30, damping_ratio: 0.5 }, shear: { hz: 10, damping_ratio: 0.5 }, bend: { hz: 1, damping_ratio: 0.5 },
        damping: 0.5, contact_material: 'cloth',
      },
    },
    forces: { [WIND]: { kind: { wind: { velocity: [0, 0, 3], coupling: { kind: 'aero_triangles', coefficient: 1 } } }, applies_to: [SAIL], strength: THROTTLE } },
    inputs: { [THROTTLE]: setInput(WIND, { control: GAS, each: 'entry', value: GAS }) },
  };
}

export function setControl(s: Script, control: string, value: JsonValue, step: number, within = 1): void {
  s.add({ call: 'input', panel: 'p1', event: { type: 'control', control, value } }, step * STEP + within);
}

export const LATER_IN_STEP = STEP / 4;

export interface Reads { track: Track; entries: Entry[]; reads: InputRead[] }

export function readsOf(bin: string, evidence: string, doc: string, document: JsonObject, play: (s: Script) => void, pick: (t: Track) => Entry[], what: string): Reads {
  const first = new Script(doc, document);
  play(first);
  const at = first.track();
  const replies = runShow(bin, scenario(evidence, doc, first.calls), `${what} played`);
  presented(replies[0]!, what);
  const track = trackOf(replies[at]!, `${what}'s track`);
  const entries = pick(track);
  expect(entries.length, `${what}: the track holds the entries the test reads: ${brief(track.entries, 1200)}`).toBeGreaterThan(0);
  const second = new Script(doc, document);
  play(second);
  second.track();
  const asked = entries.map((e) => second.read(track.hash, e));
  const again = runShow(bin, scenario(evidence, doc, second.calls), `${what} read`);
  const reads = asked.map((i, n) => inputRead(again[i]!, `${what}: the entry {step ${entries[n]!.step}, seq ${entries[n]!.seq}}`));
  return { track, entries, reads };
}

export const of = (control: string) => (t: Track): Entry[] => t.entries.filter((e) => e.control === control).sort((a, b) => a.step - b.step || a.seq - b.seq);

export const rowsOf = (read: InputRead, input: string): JsonObject[] => read.inputs.filter((i) => i['input'] === input);

export function rowRead(row: JsonObject | undefined): JsonObject {
  if (!row) return { row: 'none' };
  const why = row['why'] ?? null;
  return { applied: row['applied'] ?? null, why: why === null ? null : reasonName(why), because: why === null ? null : reasonFields(why)['why'] ?? null };
}

export function appliedFailures(read: InputRead, input: string, names: string): string[] {
  const out: string[] = [];
  const at = `the entry stamped at step ${read.stamped}`;
  const rows = rowsOf(read, input);
  if (rows.length !== 1) out.push(`${at} derives ${rows.length} rows of ${input}, not one: ${brief(read.inputs, 600)}`);
  const seen = rowRead(rows[0]);
  if (seen['applied'] !== true) out.push(`${at} reads ${input} as ${brief(seen, 300)}, not applied: ${brief(read.raw, 900)}`);
  if (read.dropped !== 'none') out.push(`${at} reads dropped: ${read.dropped} with why ${brief(read.why, 300)}, not none`);
  if (!read.changed.some((c) => typeof c['path'] === 'string' && c['path'].includes(names))) out.push(`${at} lists no changed path of ${names}: ${brief(read.changed, 600)}`);
  return out;
}

export function useFirstParentShow(): () => string {
  let built = { path: '', error: 'not built' };
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6519-first-parent-'));
    const tree = join(dir, 'tree');
    const add = spawnSync('git', ['worktree', 'add', '--detach', tree, FIRST_PARENT], { cwd: REPO, encoding: 'utf8' });
    if (add.status !== 0) {
      built = { path: '', error: `git worktree add ${FIRST_PARENT} failed: ${add.stderr}` };
      return;
    }
    const target = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'deep-6519-first-parent');
    const env = { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
    const r = spawnSync('cargo', ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: tree, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0) {
      copyFileSync(join(target, 'debug', 'deep-show'), join(dir, 'deep-show'));
      built = { path: join(dir, 'deep-show'), error: '' };
    } else built = { path: '', error: `cargo build of deep-show at ${FIRST_PARENT} failed: ${(r.stderr ?? '').slice(-4000)}` };
    spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: REPO, encoding: 'utf8' });
  }, TIMEOUT);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(built.error, `deep-show builds at ${FIRST_PARENT}`).toBe('');
    return built.path;
  };
}

export function withoutTimes(v: JsonValue | undefined): JsonValue {
  if (Array.isArray(v)) return v.map(withoutTimes);
  if (v !== null && typeof v === 'object') {
    const out: JsonObject = {};
    for (const [k, x] of Object.entries(v)) if (k !== 'derive_ms') out[k] = withoutTimes(x);
    return out;
  }
  return v ?? null;
}
