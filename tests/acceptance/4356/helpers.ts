import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, TIMEOUT, isObject, physicsBin, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { prebuild, TIMEOUT, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = {
  1: 'AC1 #4356.5462c2f8', 2: 'AC2 #4356.21aebe74', 3: 'AC3 #4356.eb8f4074', 4: 'AC4 #4356.c6be19d5', 5: 'AC5 #4356.b833eaf2',
} as const;

export type Planted =
  | 'angular_velocity_in_rad'
  | 'joint_velocity_reads_coordinate'
  | 'joint_velocity_reads_zero'
  | 'joint_velocity_crossing_at_step'
  | 'joint_velocity_on_any_joint'
  | 'joint_velocity_from_last_step'
  | 'step_hash_holds_joint_velocity';

export const RATE = 120;
export const PER_STEP = '120/1';
export const FLICKS = 705_600_000;
export const STEP_FLICKS = FLICKS / RATE;
export const stepAt = (seconds: number): number => Math.round(seconds * RATE);
export const fmt = (x: number, digits = 4): string => (Number.isFinite(x) ? String(+x.toFixed(digits)) : String(x));
export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export interface Replies { replies: JsonObject[]; lines: string[] }

export function physicsLines(calls: JsonObject[], planted?: Planted): Replies {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const run = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 600)}; stderr: ${(run.stderr ?? '').slice(-1200)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return { lines, replies: lines.map((l) => JSON.parse(l) as JsonObject) };
}

export const physics = (calls: JsonObject[], planted?: Planted): JsonObject[] => physicsLines(calls, planted).replies;

export function withStore<T>(use: (store: string) => T): T {
  const store = mkdtempSync(join(tmpdir(), 'deep-4356-store-'));
  try { return use(store); } finally { rmSync(store, { recursive: true, force: true }); }
}

export function world(parts: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, 0, 0], seed: 4356, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 8, contacts: 64, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    ...parts,
  };
}

const ball = (radius: number): JsonObject => ({ kind: 'sphere', radius });
const spinner = (at: number[], inertia: number[]): JsonObject =>
  ({ kind: 'dynamic', shapes: [{ shape: 'ball' }], pose: { pos: at }, mass: 1, inertia, sleep: false });
const hinge = (b: string, at: number[], motor: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'hinge', a: 'world', b, frame_a: { anchor: at, axis: [0, 0, 1] }, frame_b: { anchor: [0, 0, 0], axis: [0, 0, 1] }, motor, ...extra });
const velocityMotor = (target: number, max: JsonObject): JsonObject => ({ mode: 'velocity', target, ...max, hz: 10, damping_ratio: 1 });

export const SPIN_TORQUE = 1;
export const SPIN_INERTIA = 0.5;
export const SPIN_DEG_PER_S = (SPIN_TORQUE / SPIN_INERTIA) * (180 / Math.PI);
export function torqueSpinWorld(): JsonObject {
  return world({
    shapes: { ball: ball(0.1) },
    bodies: { wheel: spinner([0, 0, 0], [SPIN_INERTIA, SPIN_INERTIA, SPIN_INERTIA]) },
    joints: { axle: hinge('wheel', [0, 0, 0], velocityMotor(10_000, { max_torque: SPIN_TORQUE })) },
    outputs: { spin: { from: 'wheel', read: 'angular_velocity' } },
  });
}

export const ROLL_RADIUS = 0.5;
export const ROLL_EXPR = `length(v) / (length(w) * (pi / 180) * ${ROLL_RADIUS})`;
export function rollingWorld(outputs: JsonObject): JsonObject {
  return world({
    gravity: [0, -9.81, 0],
    shapes: { ball: ball(ROLL_RADIUS), floor: { kind: 'box', half: [50, 0.5, 50] } },
    bodies: {
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, ROLL_RADIUS, 0] }, velocity: { linear: [2, 0, 0] }, sleep: false },
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.5, 0] } },
    },
    outputs,
  });
}
export const rollRatioOutput = (): JsonObject =>
  ({ expr: ROLL_EXPR, reads: { v: { from: 'ball', read: 'velocity' }, w: { from: 'ball', read: 'angular_velocity' } } });

export const HINGE_TARGET = 90;
export const SLIDER_TARGET = 1.5;
export const RIG_JOINTS = { separate: 'spin', articulated: 'link_spin', slider: 'rail' } as const;
export function rigWorld(outputs: JsonObject, extra: JsonObject = {}): JsonObject {
  return world({
    shapes: { ball: ball(0.1) },
    bodies: {
      disc: spinner([0, 0, 0], [1, 1, 1]),
      link: spinner([5, 0, 0], [1, 1, 1]),
      carriage: { kind: 'dynamic', shapes: [{ shape: 'ball' }], pose: { pos: [0, 5, 0] }, mass: 1, sleep: false },
    },
    joints: {
      spin: hinge('disc', [0, 0, 0], velocityMotor(HINGE_TARGET, { max_torque: 100 })),
      link_spin: hinge('link', [5, 0, 0], velocityMotor(HINGE_TARGET, { max_torque: 100 }), { articulated: true }),
      rail: { kind: 'slider', a: 'world', b: 'carriage', frame_a: { anchor: [0, 5, 0], axis: [1, 0, 0] }, frame_b: { anchor: [0, 0, 0], axis: [1, 0, 0] }, motor: velocityMotor(SLIDER_TARGET, { max_force: 100 }) },
    },
    outputs,
    ...extra,
  });
}
export const jointVelocityOutputs = (): JsonObject => Object.fromEntries(
  Object.values(RIG_JOINTS).map((j) => [`${j}_speed`, { from: j, read: 'joint_velocity' }]),
);

export const LEVEL = 45;
export const RAMP_TORQUE = 1;
export const RAMP_CROSSING_S = (LEVEL * Math.PI) / 180 / RAMP_TORQUE;
export function rampWorld(): JsonObject {
  return world({
    shapes: { ball: ball(0.1) },
    bodies: { wheel: spinner([0, 0, 0], [1, 1, 1]) },
    joints: { axle: hinge('wheel', [0, 0, 0], velocityMotor(HINGE_TARGET, { max_torque: RAMP_TORQUE })) },
    outputs: { rate: { from: 'axle', read: 'joint_velocity', crossings: [LEVEL] } },
  });
}

export function otherJointWorld(kind: 'fixed' | 'ball'): JsonObject {
  return world({
    shapes: { ball: ball(0.1) },
    bodies: { bob: { kind: 'dynamic', shapes: [{ shape: 'ball' }], pose: { pos: [0, -1, 0] }, mass: 1, sleep: false } },
    joints: { tie: { kind, a: 'world', b: 'bob', frame_a: { anchor: [0, 0, 0] }, frame_b: { anchor: [0, 1, 0] } } },
    outputs: { tie_speed: { from: 'tie', read: 'joint_velocity' } },
  });
}

export const bakeCall = (w: JsonObject, steps: number, extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world: w, steps, frame_rate: PER_STEP, ...extra });

export function bakedOrWhy(reply: JsonObject | undefined): string | null {
  return reply?.['ok'] === true ? null : `the bake is refused: ${show(reply as JsonValue).slice(0, 700)}`;
}

export function seriesOf(reply: JsonObject, id: string): JsonValue[] | string {
  const why = bakedOrWhy(reply);
  if (why) return why;
  const outputs = reply['outputs'];
  const series = isObject(outputs) && isObject(outputs['series']) ? outputs['series'][id] : undefined;
  return Array.isArray(series) ? series : `the bake holds no outputs.series.${id}: ${show(outputs).slice(0, 400)}`;
}

export function scalarAt(v: JsonValue | undefined): number {
  if (typeof v === 'number') return v;
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'number') return v[0];
  return NaN;
}

export function vec3At(v: JsonValue | undefined): number[] {
  return Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as number[]) : [NaN, NaN, NaN];
}

export const within = (got: number, want: number, relative: number): boolean => Math.abs(got - want) <= Math.abs(want) * relative;

export function settledFailures(reply: JsonObject, output: string, want: number, unit: string, from: number, to: number): string[] {
  const s = seriesOf(reply, output);
  if (typeof s === 'string') return [`${output}: ${s}`];
  const out: string[] = [];
  for (let k = from; k <= to; k++) {
    const x = scalarAt(s[k]);
    if (!within(x, want, 0.01)) { out.push(`${output}: joint_velocity at step ${k} (${fmt(k / RATE, 3)} s) reads ${fmt(x)} ${unit}, not ${want} ${unit} within 1%`); break; }
  }
  return out;
}

export interface Issue { code: string; path: string; raw: JsonObject }
export function checkIssues(reply: JsonObject | undefined): Issue[] | string {
  if (reply?.['ok'] !== true || !Array.isArray(reply['issues'])) return `the check doesn't answer with issues: ${show(reply as JsonValue).slice(0, 500)}`;
  return reply['issues'].filter(isObject).map((i) => ({ code: String(i['code']), path: String(i['path']), raw: i }));
}
