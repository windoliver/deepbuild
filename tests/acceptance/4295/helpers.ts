import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, TIMEOUT, arr, mergeBase, mergeBasePhysics, num, obj, physicsBin, show, type JsonObject, type JsonValue, type PhysicsBuild } from '../191/helpers.ts';

export { TIMEOUT, caught, named, none, prebuild, type JsonObject } from '../191/helpers.ts';

export const AC = {
  1: '#4295.26e61919', 2: '#4295.08a7b7a4', 3: '#4295.5f19f599', 4: '#4295.2c83f226', 5: '#4295.1fae2244', 6: '#4295.ae5be9f4', 7: '#4295.230f9f4d',
} as const;

export type Planted = 'motor_cap_held_at_stall' | 'motor_cap_never_past_stall';

export const RATE = 120;
export const STALL = 2;
export const FREE_SPEED = 20;
export const INERTIA = 0.5;
export const LIGHT_INERTIA = 0.001;
export const LOAD = 0.981;
export const BACK_LOAD = 2.5;
export const SPIN = 'spin';
export const TORQUE = 'torque';
export const AXLE = 'axle';
export const MOTOR_READ = 'motor_force';
export const STEP_LINT = 'physics.motor_step';
export const REFUSAL = 'out_of_range';
const DEG = 180 / Math.PI;
const MIB = 1024 * 1024;

export const pairMotor = (extra: JsonObject = {}): JsonObject => ({ mode: 'velocity', target: FREE_SPEED * DEG, stall: STALL, free_speed: FREE_SPEED * DEG, hz: 20, damping_ratio: 1, ...extra });
export const capMotor = (cap: number, extra: JsonObject = {}): JsonObject => ({ mode: 'velocity', target: FREE_SPEED * DEG, max_torque: cap, hz: 20, damping_ratio: 1, ...extra });
const loadMotor = (torque: number): JsonObject => ({ mode: 'velocity', target: -100_000, max_torque: torque, hz: 20, damping_ratio: 1 });
const onAxis = (motor: JsonObject): JsonObject => ({ kind: 'hinge', a: 'world', b: 'flywheel', frame_a: { anchor: [0, 0, 0], axis: [0, 1, 0] }, frame_b: { anchor: [0, 0, 0], axis: [0, 1, 0] }, motor });

export interface Wheel { motor: JsonObject; rate?: number; load?: number; inertia?: number; torque?: boolean }

export function flywheelWorld(o: Wheel): JsonObject {
  const inertia = o.inertia ?? INERTIA;
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: o.rate ?? RATE, substeps: 4, gravity: [0, 0, 0], mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 4, contacts: 16, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { wheel: { kind: 'cylinder', half_height: 0.05, radius: 0.5 } },
    bodies: { flywheel: { kind: 'dynamic', shapes: [{ shape: 'wheel', contact_material: 'm' }], pose: { pos: [0, 0, 0] }, mass: 1, inertia: [inertia, inertia, inertia], sleep: false } },
    joints: { [AXLE]: onAxis(o.motor), ...(o.load ? { load: onAxis(loadMotor(o.load)) } : {}) },
    outputs: { [SPIN]: { from: AXLE, read: 'joint_coordinate' }, ...(o.torque ? { [TORQUE]: { from: AXLE, read: MOTOR_READ } } : {}) },
  };
}

export interface Run { build?: PhysicsBuild; planted?: Planted; bin?: string }

export function physics(calls: JsonObject[], r: Run = {}): JsonObject[] {
  const args = r.planted ? ['--planted', r.planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(r.bin ?? physicsBin(r.build ?? 'shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1000)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export function baked(reply: JsonObject, what: string): JsonObject {
  expect(reply['ok'], `${what} is baked, not refused: ${show(reply)}`).toBe(true);
  return reply;
}

export function seriesOf(reply: JsonObject, id: string, steps: number, what: string): number[] {
  const series = obj(obj(baked(reply, what)['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`);
  const s = arr(series[id], `${what}: outputs.series.${id}`);
  expect(s.length, `${what}: outputs.series.${id} holds one sample before the first step and one after each of ${steps} steps`).toBe(steps + 1);
  return s.map((v, k) => num(Array.isArray(v) && v.length === 1 ? v[0] : v, `${what}: outputs.series.${id}[${k}]`));
}

export const bakeFor = (world: JsonObject, seconds: number, extra: JsonObject = {}): JsonObject => {
  const rate = Number(world['step_rate']);
  return { call: 'bake', world, steps: Math.round(seconds * rate), frame_rate: `${rate}/1`, ...extra };
};

export interface Spin { rate: number; at: (seconds: number) => number }

export function spinOf(reply: JsonObject, world: JsonObject, seconds: number, what: string): Spin {
  const rate = Number(world['step_rate']);
  const q = seriesOf(reply, SPIN, Math.round(seconds * rate), what);
  return {
    rate,
    at: (t: number): number => {
      const k = Math.min(Math.round(t * rate), q.length - 2);
      return ((q[k + 1]! - q[k - 1]!) * rate) / 2 / DEG;
    },
  };
}

export const fmt = (x: number): string => (Number.isFinite(x) ? Number(x.toPrecision(6)).toString() : String(x));
export const within = (x: number, want: number, tol: number): boolean => Math.abs(x - want) <= Math.abs(want) * tol;

export function readingFailures(output: string, what: string, got: number, want: number, tol: number, unit: string): string[] {
  return within(got, want, tol) ? [] : [`${what}: output ${output} reads ${fmt(got)} ${unit}, not ${fmt(want)} ${unit} within ${tol * 100}%`];
}

export const spinUpSeconds = 10;
export const settleSeconds = 30;

export function spinUpFailures(rate: number, r: Run = {}): string[] {
  const world = flywheelWorld({ motor: pairMotor(), rate });
  const reply = physics([bakeFor(world, spinUpSeconds + 0.1)], r)[0]!;
  const s = spinOf(reply, world, spinUpSeconds + 0.1, `the unloaded flywheel at ${rate} Hz`);
  return [
    ...readingFailures(SPIN, `the unloaded flywheel at ${rate} Hz at 5 s`, s.at(5), 12.642, 0.01, 'rad/s'),
    ...readingFailures(SPIN, `the unloaded flywheel at ${rate} Hz at 10 s`, s.at(10), 17.293, 0.01, 'rad/s'),
  ];
}

export function settledFailures(load: number, want: number, rate: number, r: Run = {}): string[] {
  const world = flywheelWorld({ motor: pairMotor(), rate, load });
  const reply = physics([bakeFor(world, settleSeconds + 0.1)], r)[0]!;
  const s = spinOf(reply, world, settleSeconds + 0.1, `the flywheel under ${load} N·m at ${rate} Hz`);
  return readingFailures(SPIN, `the flywheel under ${load} N·m at ${rate} Hz at 30 s`, s.at(settleSeconds), want, 0.01, 'rad/s');
}

export function issuesOf(world: JsonObject, what: string): JsonObject[] {
  const reply = physics([{ call: 'check', world }])[0]!;
  return arr(reply['issues'], `${what}: the check's issues (${show(reply)})`).map((v, i) => obj(v, `${what}: issues[${i}]`));
}

export const hasIssue = (issues: JsonObject[], code: string, path: string): boolean => issues.some((i) => i['code'] === code && i['path'] === path);

const RADIUS = 0.3;
const REST = 0.3;
export const CAR_MASS = 1000;
export const SETTLE = 240;

export function carWorld(slopeDeg = 0): JsonObject {
  const wheel = (x: number, z: number, front: boolean): JsonObject => ({ at: [x, 0, z], radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: 2, damping_ratio: 0.3 }, steers: front, drives: !front });
  const targets = ['car'];
  const rad = (slopeDeg * Math.PI) / 180;
  const up = REST + RADIUS;
  const rot = [-slopeDeg, 0, 0];
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], mode: 'dynamic',
    capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
    contact_materials: { m: { friction: 0.8, restitution: 0, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [50, 0.1, 600] }, chassis: { kind: 'box', half: [0.9, 0.25, 2] } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.1 * Math.cos(rad), 0.1 * Math.sin(rad)], rot } },
      car: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'm' }], mass: CAR_MASS, sleep: false,
        pose: { pos: [0, up * Math.cos(rad), -up * Math.sin(rad)], rot },
        vehicle: { wheels: { fl: wheel(0.8, 1.25, true), fr: wheel(-0.8, 1.25, true), rl: wheel(0.8, -1.25, false), rr: wheel(-0.8, -1.25, false) } },
      },
    },
    inputs: { drive: { kind: 'drive', targets }, brake: { kind: 'brake', targets } },
    outputs: { speed: { from: 'car', read: 'speed' } },
  };
}

export const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: 'car', data });
export const DRIVE_PAIR: JsonObject = { stall: 2000, free_speed: 20 };

export function speedsOf(world: JsonObject, track: JsonObject[], steps: number, what: string): number[] {
  const reply = physics([{ call: 'bake', world, steps, frame_rate: `${RATE}/1`, track }])[0]!;
  return seriesOf(reply, 'speed', steps, what);
}

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export interface Record { problem: string; key: string; digest: string }

export function bakeRecord(bin: string, world: JsonObject, seconds: number): Record {
  const store = mkdtempSync(join(tmpdir(), 'deep-4295-'));
  try {
    const reply = physics([bakeFor(world, seconds, { store })], { bin })[0]!;
    if (reply['ok'] !== true) return { problem: `the bake is refused: ${show(reply)}`, key: '', digest: '' };
    const key = String(reply['key']);
    return { problem: '', key, digest: sha256(readFileSync(join(store, `${key}.json`))) };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

export const physicsRelease = (): string => physicsBin('release');

export function mergeBaseBin(dir: string): { bin: string; error: string; sha: string } {
  const sha = mergeBase();
  const bin = join(dir, 'deep-physics-base');
  return { bin, error: mergeBasePhysics(sha, bin), sha };
}

