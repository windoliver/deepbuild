import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';
import { REPO, TIMEOUT, isObject, physicsBin, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { TIMEOUT, prebuild, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = {
  1: '#4353.ec2c570f', 2: '#4353.c9deee20', 3: '#4353.0616d56e', 4: '#4353.b8a2ad17', 5: '#4353.271ae46f',
} as const;

export const PLANTED = 'shapeless_mass_ignored';
export const ONE_SECOND = 120;
export const FALLER = 'faller';
export const SPINNER = 'spinner';
export const START_Y = 10;
export const FALLEN_Y = 5.095;
export const MASS = 2;
export const INERTIA = 0.5;
export const TORQUE = 1;
export const SPIN_DEG_PER_S = (TORQUE / INERTIA) * (180 / Math.PI);
export const WITHIN = 0.01;

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const fixtureText = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export interface Asked { problem: string; replies: JsonObject[] }

export function ask(calls: JsonObject[], planted?: string): Asked {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') return { problem: `INCONCLUSIVE: ${what} did not finish within its timeout; this is not a pass`, replies: [] };
  if (run.error && code !== 'EPIPE') return { problem: `BLOCKED: ${what} could not run: ${run.error.message}`, replies: [] };
  const stdout = run.stdout ?? '';
  if (run.status !== 0) return { problem: `${what} exits ${run.status}, not 0; stdout: ${stdout.slice(0, 400)}`, replies: [] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return { problem: `${what} answers ${lines.length} lines to ${calls.length} calls`, replies: [] };
  const replies = lines.map((l) => JSON.parse(l) as JsonValue).filter(isObject);
  const bad = replies.findIndex((r) => r['ok'] !== true);
  if (bad >= 0) return { problem: `${what}: reply ${bad} isn't ok: ${show(replies[bad])}`, replies };
  return { problem: '', replies };
}

const shapeless = (extra: JsonObject, pos: number[]): JsonObject => ({ kind: 'dynamic', shapes: [], pose: { pos }, sleep: false, ...extra });

export function world3d(body: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 2, contacts: 16, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: {},
    bodies: { [FALLER]: shapeless(body, [0, START_Y, 0]), [SPINNER]: shapeless(body, [5, START_Y, 0]) },
    joints: {
      axle: {
        kind: 'hinge', a: 'world', b: SPINNER,
        frame_a: { anchor: [5, START_Y, 0], axis: [1, 0, 0] }, frame_b: { anchor: [0, 0, 0], axis: [1, 0, 0] },
        motor: { mode: 'velocity', target: 36000, max_torque: TORQUE, hz: 10, damping_ratio: 1 },
      },
    },
    outputs: { m: { from: FALLER, read: 'mass' } },
  };
}

export function world2d(body: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 2, step_rate: 120, substeps: 4, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 2, contacts: 16, particles: 0 },
    backend: { name: 'rapier2d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: {},
    bodies: { [FALLER]: shapeless(body, [0, START_Y]) },
  };
}

export interface State { pos: number[]; angular: number[] }
export interface Baked { problem: string; mass: number[]; states: Record<string, State[]>; series: Record<string, number[]> }

export function bakeWorld(world: JsonObject, steps: number, planted?: string): Baked {
  const { problem, replies } = ask([{ call: 'bake', world, steps }], planted);
  const out: Baked = { problem, mass: [], states: {}, series: {} };
  if (problem) return out;
  const reply = replies[0]!;
  const series = isObject(reply['outputs']) && isObject(reply['outputs']['series']) ? reply['outputs']['series'] : {};
  for (const [k, v] of Object.entries(series)) if (Array.isArray(v)) out.series[k] = v.map(Number);
  out.mass = out.series['m'] ?? [];
  const bodies = isObject(reply['bodies']) ? reply['bodies'] : {};
  for (const [id, s] of Object.entries(bodies)) {
    if (!Array.isArray(s)) continue;
    out.states[id] = s.filter(isObject).map((x) => ({ pos: (x['pos'] as number[]) ?? [], angular: (x['angular'] as number[]) ?? [] }));
  }
  return out;
}

const off = (got: number, want: number, share: number): boolean => !(Math.abs(got - want) <= share * Math.abs(want));

export function stateAt(b: Baked, id: string, step: number): State | undefined {
  return b.states[id]?.[step];
}

export function massFailures(b: Baked, id: string): string[] {
  if (b.mass.length === 0) return [`${id}: the bake holds no mass output series`];
  const bad = b.mass.findIndex((m) => !(Math.abs(m - MASS) <= 1e-4));
  return bad < 0 ? [] : [`${id}: its mass output reads ${b.mass[bad]} kg at sample ${bad}, not ${MASS} kg`];
}

export function fallFailures(b: Baked, id: string): string[] {
  const s = stateAt(b, id, ONE_SECOND);
  if (!s) return [`${id}: the bake holds ${b.states[id]?.length ?? 0} states, not ${ONE_SECOND + 1}`];
  const y = s.pos[1]!;
  return off(y, FALLEN_Y, WITHIN) ? [`${id}: at 1 s it is at y = ${y} m, not ${FALLEN_Y} m within 1%`] : [];
}

export function spinFailures(b: Baked, id: string): string[] {
  const s = stateAt(b, id, ONE_SECOND);
  if (!s) return [`${id}: the bake holds ${b.states[id]?.length ?? 0} states, not ${ONE_SECOND + 1}`];
  const w = s.angular[0]!;
  return off(w, SPIN_DEG_PER_S, WITHIN) ? [`${id}: at 1 s it turns ${w}°/s about X, not ${SPIN_DEG_PER_S.toFixed(2)}°/s within 1%`] : [];
}

export function stillSpinFailures(b: Baked, id: string): string[] {
  const states = b.states[id] ?? [];
  if (states.length <= ONE_SECOND) return [`${id}: the bake holds ${states.length} states, not ${ONE_SECOND + 1}`];
  const bad = states.findIndex((s) => ![...s.pos, ...s.angular].every(Number.isFinite) || s.angular.some((w) => !(Math.abs(w) <= 1e-6)));
  return bad < 0 ? [] : [`${id}: at step ${bad} its state is ${JSON.stringify(states[bad])}, not finite with zero angular velocity`];
}

export function importedWorld(file: string): { problem: string; world: JsonObject } {
  const out = importUrdf({ from: 'urdf' }, fixtureText(file));
  if (out.refused !== undefined) return { problem: `the import refuses ${file}: ${out.refused}`, world: {} };
  const document = JSON.parse(String(out.document)) as JsonObject;
  const worlds = isObject(document['worlds']) ? Object.values(document['worlds']).filter(isObject) : [];
  if (worlds.length !== 1) return { problem: `${file} imports to ${worlds.length} worlds, not one`, world: {} };
  return { problem: '', world: worlds[0]! };
}

export function trackFailures(got: Baked, want: Baked, metres: number): string[] {
  return Object.keys(want.states).sort().flatMap((id) => {
    const g = got.states[id] ?? [];
    const w = want.states[id]!;
    if (g.length !== w.length) return [`${id}: the bake holds ${g.length} states, not ${w.length}`];
    const worst = w.reduce((best, s, k) => {
      const d = Math.hypot(...s.pos.map((x, i) => (g[k]!.pos[i] ?? NaN) - x));
      return !(d <= best.d) ? { d, k } : best;
    }, { d: 0, k: 0 });
    return worst.d <= metres ? [] : [`${id}: at step ${worst.k} it is ${worst.d.toFixed(4)} m from where the same chain with the link's collision shape puts it, more than ${metres} m`];
  });
}

export function checkIssues(world: JsonObject): Asked & { issues: JsonObject[] } {
  const asked = ask([{ call: 'check', world }]);
  const reply = asked.replies[0] ?? {};
  return { ...asked, issues: Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [] };
}

export interface ShapedWorld { name: string; world: JsonObject; steps: number; track: JsonValue }
export const shapedWorlds = (): ShapedWorld[] => JSON.parse(fixtureText('shaped-worlds.json')) as ShapedWorld[];

export function shapelessDynamicBodies(world: JsonObject): string[] {
  const bodies = isObject(world['bodies']) ? world['bodies'] : {};
  return Object.entries(bodies).filter(([, b]) => isObject(b) && b['kind'] === 'dynamic' && !(Array.isArray(b['shapes']) && b['shapes'].length > 0)).map(([id]) => id);
}

export interface Digest { problem: string; stepHashes: string; bakeBytes: string }

export function bakeDigest(w: ShapedWorld): Digest {
  const store = mkdtempSync(join(tmpdir(), 'deep-4353-'));
  try {
    const { problem, replies } = ask([{ call: 'bake', world: w.world, steps: w.steps, track: w.track, store }]);
    if (problem) return { problem, stepHashes: '', bakeBytes: '' };
    const reply = replies[0]!;
    const hashes = Array.isArray(reply['step_hashes']) ? reply['step_hashes'].map(String) : [];
    if (hashes.length !== w.steps + 1) return { problem: `INCONCLUSIVE: ${w.name} bakes ${hashes.length} step hashes, not ${w.steps + 1}`, stepHashes: '', bakeBytes: '' };
    return { problem: '', stepHashes: sha256(hashes.join('\n')), bakeBytes: sha256(readFileSync(join(store, `${String(reply['key'])}.json`))) };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}
