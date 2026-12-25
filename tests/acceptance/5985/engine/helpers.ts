import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { G, REPO, TIMEOUT, arr, num, obj, physicsBin, show, type JsonObject, type JsonValue } from '../../191/helpers.ts';
import { rotate } from '../../251/helpers.ts';

export {
  G, REPO, TIMEOUT, arr, caught, fixturesOf, isObject, kitReport, none, num, obj, prebuild, show, str, type JsonObject, type JsonValue,
} from '../../191/helpers.ts';
export { circleRadius, inconclusive, rotate, sceneBake, useTemp, worldPoint } from '../../251/helpers.ts';
export { CONTAINER_TIMEOUT, LINUX_X86, WASM32, matchFailures, onLane, onWasm32, referenceMac, scratch } from '../../2012/helpers.ts';

export const AC = { 5: '#5985.8f6b84e1', 6: '#5985.ecd8b03b', 7: '#5985.782a9e86', 8: '#5985.6ed24aab' } as const;

export type Planted =
  | 'engine_without_inertia' | 'engine_without_redline' | 'open_differential_held_equal'
  | 'checkpoint_drops_spin_rate' | 'checkpoint_drops_engine_speed';

export interface Ran { problem: string; replies: JsonObject[] }

export function run(calls: JsonObject[], planted?: Planted): Ran {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const r = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') return { problem: `${what} didn't finish in time`, replies: [] };
  if (r.error && code !== 'EPIPE') return { problem: `${what} couldn't run: ${r.error.message}`, replies: [] };
  const stdout = r.stdout ?? '';
  if (r.status !== 0) return { problem: `${what} exits ${String(r.status)}, not 0; stdout: ${stdout.slice(0, 600)}; stderr: ${(r.stderr ?? '').slice(-1200)}`, replies: [] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return { problem: `${what} answers ${lines.length} lines to ${calls.length} calls; stdout: ${stdout.slice(0, 600)}`, replies: [] };
  return { problem: '', replies: lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`)) };
}

export function ask(calls: JsonObject[], planted?: Planted): JsonObject[] {
  const r = run(calls, planted);
  expect(r.problem, 'deep-physics answers every call').toBe('');
  return r.replies;
}

export type V3 = [number, number, number];
export const RATE = 120;
export const PER_STEP = '120/1';
export const MASS = 1000;
export const WHEELBASE = 2.5;
export const TRACK = 1.6;
export const RADIUS = 0.3;
export const REST = 0.3;
export const HZ = 2;
export const SAG = G / (2 * Math.PI * HZ) ** 2;
export const COM_HEIGHT = 0.5;
export const HALF: V3 = [0.9, 0.25, 2.0];
export const MOUNT_Y = REST + RADIUS - SAG - COM_HEIGHT;
export const BODY = 'kart';

export type WheelName = 'fl' | 'fr' | 'rl' | 'rr';
export const WHEELS: WheelName[] = ['fl', 'fr', 'rl', 'rr'];
export const AT: Record<WheelName, V3> = {
  fl: [TRACK / 2, MOUNT_Y, WHEELBASE / 2],
  fr: [-TRACK / 2, MOUNT_Y, WHEELBASE / 2],
  rl: [TRACK / 2, MOUNT_Y, -WHEELBASE / 2],
  rr: [-TRACK / 2, MOUNT_Y, -WHEELBASE / 2],
};
export const REAR_MIDDLE: V3 = [0, MOUNT_Y, -WHEELBASE / 2];

export const TORQUE = 100;
export const IDLE = 900;
export const REDLINE = 6000;
export const ENGINE_INERTIA = 0.1;
export const RATIOS = [3, 2];
export const FINAL = 4;
export const TYRE_INERTIA = 1;
export type Differential = 'open' | 'locked';

export function wheel(name: WheelName): JsonObject {
  const front = name.startsWith('f');
  return {
    at: AT[name], radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: HZ, damping_ratio: 0.3 }, grip: 1,
    tyre: { slide: 0.8, inertia: TYRE_INERTIA }, contact_material: 'tyre', ...(front ? { steers: true } : { drives: true, handbrake: true }),
  };
}

export interface Car { pos?: V3; velocity?: V3; engine?: boolean; differential?: Differential }
export function car(o: Car = {}): JsonObject {
  const drivetrain: JsonObject = o.engine === false ? {} : {
    engine: { torque: [[1000, TORQUE], [REDLINE, TORQUE]], redline: REDLINE, inertia: ENGINE_INERTIA },
    gearbox: { ratios: RATIOS, reverse: 3, final: FINAL },
    differential: o.differential ?? 'open',
  };
  return {
    kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], pose: { pos: o.pos ?? [0, COM_HEIGHT, 0] }, mass: MASS, sleep: false,
    ...(o.velocity ? { velocity: { linear: o.velocity } } : {}),
    vehicle: { wheels: Object.fromEntries(WHEELS.map((n) => [n, wheel(n)])), steer_max: 35, ...drivetrain },
  };
}

export const FLOOR_HALF: V3 = [200, 0.5, 200];
export interface WorldOptions { on?: string; floorFriction?: number; engine?: boolean; outputs?: JsonObject }
export function carWorld(body: JsonObject, o: WorldOptions = {}): JsonObject {
  const kinds = o.engine === false ? ['steer', 'brake', 'handbrake'] : ['throttle', 'shift', 'steer', 'brake', 'handbrake'];
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 5985, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 4, contacts: 128, particles: 0 },
    contact_materials: {
      tyre: { friction: 0.9, restitution: 0, density: 1000 },
      floor: { friction: 0.6, restitution: 0, density: 1000 },
      shell: { friction: 0.3, restitution: 0, density: 100 },
    },
    contact_pairs: [{ between: ['tyre', 'floor'], friction: o.floorFriction ?? 1 }],
    shapes: { floor: { kind: 'box', half: FLOOR_HALF }, chassis: { kind: 'box', half: HALF } },
    bodies: { floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'floor' }], pose: { pos: [0, -FLOOR_HALF[1], 0] } }, [BODY]: body },
    inputs: Object.fromEntries(kinds.map((k) => [k, { kind: k, targets: [BODY], ...(o.on ? { on: { logic: o.on } } : {}) }])),
    outputs: o.outputs ?? {},
    checkpoint: { every: 60 },
  };
}

export const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: BODY, data });
export const throttle = (step: number, share: number): JsonObject => entry(step, 'throttle', { share });
export const shift = (step: number, to: number): JsonObject => entry(step, 'shift', { to });
export const steer = (step: number, angle: number): JsonObject => entry(step, 'steer', { angle });
export const brake = (step: number, force: number): JsonObject => entry(step, 'brake', { force });
export const handbrake = (step: number, force: number): JsonObject => entry(step, 'handbrake', { force });

export const bakeCall = (world: JsonObject, track: JsonObject[], steps: number, extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world, track, steps, frame_rate: PER_STEP, read: [BODY], ...extra });

export function refusal(reply: JsonObject | undefined, what: string): string {
  return reply?.['ok'] === true ? '' : `${what} isn't baked: ${show(reply)}`;
}

export interface Pose { pos: V3; rot: number[]; linear: V3 }
export function kartStates(reply: JsonObject, count: number, what: string): Pose[] {
  const list = arr(obj(reply['bodies'], `${what}: bodies`)[BODY], `${what}: bodies.${BODY}`);
  expect(list.length, `${what}: bodies.${BODY} holds ${count} states`).toBe(count);
  return list.map((v, k) => {
    const s = obj(v, `${what}: bodies.${BODY}[${k}]`);
    const three = (x: JsonValue | undefined, f: string): V3 => arr(x, `${what}: ${f}`).map((c, i) => num(c, `${what}: ${f}[${i}]`)) as V3;
    return { pos: three(s['pos'], 'pos'), rot: arr(s['rot'], `${what}: rot`).map((c) => num(c, `${what}: rot`)), linear: three(s['linear'], 'linear') };
  });
}

export function vehicleStates(reply: JsonObject, count: number, what: string): JsonObject[] {
  const list = arr(obj(reply['vehicles'], `${what}: vehicles`)[BODY], `${what}: vehicles.${BODY}`);
  expect(list.length, `${what}: vehicles.${BODY} holds ${count} states`).toBe(count);
  return list.map((v, k) => obj(v, `${what}: vehicles.${BODY}[${k}]`));
}

export function wheelsOf(state: JsonObject, what: string): Record<string, JsonObject> {
  const w = state['wheels'];
  if (Array.isArray(w)) return Object.fromEntries(w.map((x, i) => { const o = obj(x, `${what}: wheels[${i}]`); return [String(o['name']), o]; }));
  return Object.fromEntries(Object.entries(obj(w, `${what}: wheels`)).map(([n, x]) => [n, obj(x, `${what}: wheels.${n}`)]));
}

export function spinRate(state: JsonObject, name: WheelName, what: string): number {
  const w = wheelsOf(state, what)[name];
  expect(w, `${what}: wheel ${name} is in the state`).toBeDefined();
  return (Math.abs(num(w!['spin_rate'], `${what}: wheels.${name}.spin_rate`)) * Math.PI / 180) * RATE;
}

export function series(reply: JsonObject, id: string, count: number, what: string): number[] {
  const s = arr(obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`)[id], `${what}: outputs.series.${id}`);
  expect(s.length, `${what}: outputs.series.${id} holds ${count} samples`).toBe(count);
  return s.map((v, k) => num(Array.isArray(v) && v.length === 1 ? v[0] : v, `${what}: outputs.series.${id}[${k}]`));
}

export const dotProduct = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const forward = (s: Pose): number => dotProduct(s.linear, rotate(s.rot, [0, 0, 1]));
export const toRpm = (radPerSecond: number): number => (radPerSecond * 60) / (2 * Math.PI);
export const near = (x: number, want: number, tol: number): boolean => Math.abs(x - want) <= Math.abs(want) * tol;
export const fmt = (x: number): string => (Number.isFinite(x) ? Number(x.toPrecision(6)).toString() : String(x));

export function stepHashes(reply: JsonObject, count: number, what: string): string[] {
  const h = arr(reply['step_hashes'], `${what}: step_hashes`).map((x) => String(x));
  expect(h.length, `${what}: step_hashes holds ${count} hashes`).toBe(count);
  return h;
}

export const digest = (hashes: readonly string[]): string => createHash('sha256').update(hashes.join('\n')).digest('hex');

export interface Recorded { name: string; world: JsonObject; track: JsonObject[]; steps: number; digest: string; every: number; sampled: string[] }
export const BASE_HASHES = join(dirname(fileURLToPath(import.meta.url)), 'base-hashes.json');
export function recorded(): Recorded[] {
  const file = obj(JSON.parse(readFileSync(BASE_HASHES, 'utf8')) as JsonValue, 'base-hashes.json');
  return arr(file['worlds'], 'base-hashes.json: worlds').map((v, i) => {
    const o = obj(v, `base-hashes.json: worlds[${i}]`);
    return {
      name: String(o['name']), world: obj(o['world'], `worlds[${i}].world`), track: arr(o['track'], `worlds[${i}].track`).map((e) => obj(e, `worlds[${i}].track`)),
      steps: num(o['steps'], `worlds[${i}].steps`), digest: String(o['digest']), every: num(o['every'], `worlds[${i}].every`),
      sampled: arr(o['sampled'], `worlds[${i}].sampled`).map((x) => String(x)),
    };
  });
}

export const LAP_STEPS = 1200;
export const LAP_TRACK: JsonObject[] = [
  shift(0, 1), throttle(0, 0.6),
  steer(240, 12), shift(300, 2),
  steer(420, 0),
  throttle(480, 0), brake(480, 6000),
  brake(570, 0), shift(570, 1), throttle(570, 0.7),
  steer(660, -10),
  throttle(780, 0), handbrake(780, 12000),
  handbrake(840, 0), steer(840, 0), shift(840, 0), throttle(840, 0.3),
  shift(960, 1), throttle(960, 0.8),
  throttle(1080, 0), brake(1080, 20000),
];
export const lapWorld = (): JsonObject => carWorld(car(), { on: 'driver' });

export function scalarDifferences(a: JsonObject, b: JsonObject, prefix: string): string[] {
  const out: string[] = [];
  for (const k of Object.keys(a)) {
    if (k === 'wheels' || k === 'name') continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`${prefix}${k} is ${show(b[k])} after the seek and ${show(a[k])} in the straight run`);
  }
  return out;
}

export function vehicleDifferences(a: JsonObject, b: JsonObject, what: string): string[] {
  const out = scalarDifferences(a, b, '');
  const wa = wheelsOf(a, `${what}, straight`);
  const wb = wheelsOf(b, `${what}, seeked`);
  for (const [n, w] of Object.entries(wa)) {
    const o = wb[n];
    if (!o) out.push(`wheels.${n} is missing after the seek`);
    else out.push(...scalarDifferences(w, o, `wheels.${n}.`));
  }
  return out;
}

export function seekFailures(planted?: Planted): string[] {
  const w = lapWorld();
  const first = run([bakeCall(w, LAP_TRACK, LAP_STEPS, { checkpoints: true })], planted);
  if (first.problem) return [first.problem];
  const straight = first.replies[0]!;
  const refused = refusal(straight, 'the lap');
  if (refused) return [refused];
  const hashes = stepHashes(straight, LAP_STEPS + 1, 'the lap');
  const vehicles = vehicleStates(straight, LAP_STEPS + 1, 'the lap');
  const cps = arr(straight['checkpoints'], 'the lap: checkpoints').map((c, i) => obj(c, `the lap: checkpoints[${i}]`)).filter((c) => num(c['step'], 'a checkpoint\'s step') < LAP_STEPS);
  expect(cps.map((c) => c['step']), 'the lap keeps a checkpoint every 60 steps before step 1,200').toEqual(Array.from({ length: LAP_STEPS / 60 - 1 }, (_, i) => 60 * (i + 1)));
  const seeks = run(cps.map((c) => ({ call: 'restore', world: w, track: LAP_TRACK, checkpoint: c, steps: LAP_STEPS - num(c['step'], 'step'), read: [BODY] })), planted);
  if (seeks.problem) return [seeks.problem];
  const f: string[] = [];
  cps.forEach((c, j) => {
    const from = num(c['step'], 'step');
    const what = `the seek from the checkpoint at step ${from}`;
    const r = seeks.replies[j]!;
    const n = LAP_STEPS - from + 1;
    const refusedSeek = refusal(r, what);
    if (refusedSeek) { f.push(refusedSeek); return; }
    const sought = stepHashes(r, n, what);
    const v = vehicleStates(r, n, what);
    for (let i = 0; i < n; i++) {
      const k = from + i;
      const fields = vehicleDifferences(vehicles[k]!, v[i]!, `${what}: step ${k}`);
      if (sought[i] !== hashes[k] || fields.length) {
        f.push(`${what}: step ${k}: ${fields.length ? `${BODY} ${fields.join('; ')}` : `its step hash ${sought[i]} isn't the straight run's ${hashes[k]}`}`);
        break;
      }
    }
  });
  return f;
}
