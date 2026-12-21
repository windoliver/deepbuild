import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { REPO, TIMEOUT, arr, num, obj, physicsBin, show, type JsonObject, type JsonValue } from '../../191/helpers.ts';
import { G, box, kartOf, rotate, vehiclesOf, world, worldPoint, type Row, type State, type V3, type VehicleState } from '../../251/helpers.ts';

export { TIMEOUT, caught, named, none, prebuild, type JsonObject } from '../../191/helpers.ts';
export { G, circleRadius, rowsOf, worldPoint, type Row, type State, type VehicleState } from '../../251/helpers.ts';

export const AC = { 1: '#5985.ee9c4561', 2: '#5985.7cce00bd', 3: '#5985.eb22aacf', 4: '#5985.10edfc41' } as const;

export type Planted =
  | 'brake_unlimited_by_tyre' | 'tyre_holds_peak_past_it' | 'tyre_grips_at_peak_any_slip'
  | 'handbrake_on_every_braking_wheel' | 'tyre_grip_ignores_ground';

export const RATE = 120;
export const stepAt = (seconds: number): number => Math.round(seconds * RATE);
export const LAUNCH = stepAt(0.5);
export const AT_SPEED = stepAt(1);

export type WheelName = 'fl' | 'fr' | 'rl' | 'rr';
export const WHEELS: WheelName[] = ['fl', 'fr', 'rl', 'rr'];
export const FRONT: WheelName[] = ['fl', 'fr'];
export const REAR: WheelName[] = ['rl', 'rr'];
export const MASS = 1000;
export const WHEELBASE = 2.5;
export const TRACK = 1.6;
export const RADIUS = 0.3;
export const HZ = 2;
export const SAG = G / (2 * Math.PI * HZ) ** 2;
export const COM_HEIGHT = 0.5;
export const REST = COM_HEIGHT - RADIUS + SAG;
export const SLIDE = 0.8;
export const SLIP_ANGLE = 6;
const CHASSIS_HALF: V3 = [0.9, 0.25, 2.0];
const AT: Record<WheelName, number[]> = {
  fl: [TRACK / 2, 0, WHEELBASE / 2],
  fr: [-TRACK / 2, 0, WHEELBASE / 2],
  rl: [TRACK / 2, 0, -WHEELBASE / 2],
  rr: [-TRACK / 2, 0, -WHEELBASE / 2],
};
export const REAR_MIDDLE = [0, 0, -WHEELBASE / 2];

export type Floor = 'road' | 'ice_sheet';
const FLOOR_MATERIAL: Record<Floor, string> = { road: 'tarmac', ice_sheet: 'ice' };
const FLOOR_ROW: Record<Floor, number> = { road: 1, ice_sheet: 0.1 };

function wheel(name: WheelName, extra: JsonObject): JsonObject {
  return {
    at: AT[name], radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: HZ, damping_ratio: 0.3 },
    grip: 1, tyre: { slide: SLIDE }, contact_material: 'tyre', steers: FRONT.includes(name), drives: REAR.includes(name), ...extra,
  };
}

export interface CarWorld { floor?: Floor; inputs: string[]; wheels?: Partial<Record<WheelName, JsonObject>>; outputs?: JsonObject }
export function carWorld(o: CarWorld): JsonObject {
  const floor = o.floor ?? 'road';
  const material = FLOOR_MATERIAL[floor];
  return world({
    contact_materials: {
      tyre: { friction: 0.5, restitution: 0, density: 1000 },
      tarmac: { friction: 0.5, restitution: 0, density: 1000 },
      ice: { friction: 0.05, restitution: 0, density: 1000 },
      shell: { friction: 0.3, restitution: 0, density: 100 },
    },
    contact_pairs: [{ between: ['tyre', material], friction: FLOOR_ROW[floor] }],
    shapes: { [floor]: box([200, 0.5, 200]), chassis: box(CHASSIS_HALF) },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: floor, contact_material: material }], pose: { pos: [0, -0.5, 0] } },
      kart: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: MASS, sleep: false,
        pose: { pos: [0, COM_HEIGHT, 0] },
        vehicle: { wheels: Object.fromEntries(WHEELS.map((n) => [n, wheel(n, o.wheels?.[n] ?? {})])), steer_max: 35 },
      },
    },
    inputs: Object.fromEntries(o.inputs.map((kind) => [kind, { kind, targets: ['kart'] }])),
    ...(o.outputs ? { outputs: o.outputs } : {}),
  });
}

export const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: 'kart', data });
export const launch = (step: number, linear: number[]): JsonObject => entry(step, 'launch', { linear });
export const brake = (step: number, force: number): JsonObject => entry(step, 'brake', { force });
export const handbrake = (step: number, force: number): JsonObject => entry(step, 'handbrake', { force });
export const steer = (step: number, angle: number): JsonObject => entry(step, 'steer', { angle });
export const rollingForward = (speed: number): JsonObject[] => [launch(LAUNCH, [0, 0, speed]), launch(AT_SPEED, [0, 0, speed])];

export const bakeOf = (w: JsonObject, steps: number, track: JsonObject[]): JsonObject =>
  ({ call: 'bake', world: w, track, steps, frame_rate: `${RATE}/1`, read: ['kart'] });

export interface Ran { problem: string; replies: JsonObject[] }
export function run(calls: JsonObject[], planted?: Planted): Ran {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const r = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') return { problem: `${what} didn't finish in time`, replies: [] };
  if (r.error && code !== 'EPIPE') return { problem: `${what} couldn't run: ${r.error.message}`, replies: [] };
  const stdout = r.stdout ?? '';
  if (r.status !== 0) return { problem: `${what} exits ${String(r.status)}, not 0; stdout: ${stdout.slice(0, 600)}; stderr: ${(r.stderr ?? '').slice(-1200)}`, replies: [] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return { problem: `${what} answers ${lines.length} lines to ${calls.length} calls; stdout: ${stdout.slice(0, 600)}`, replies: [] };
  return { problem: '', replies: lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`)) };
}

export interface Baked { kart: State[]; vehicle: VehicleState[]; reply: JsonObject }
export function bakedRun(w: JsonObject, steps: number, track: JsonObject[], what: string, planted?: Planted): Baked {
  const r = run([bakeOf(w, steps, track)], planted);
  expect(r.problem, `${what}: deep-physics${planted ? ` --planted ${planted}` : ''} runs`).toBe('');
  const reply = r.replies[0]!;
  expect(reply['ok'], `${what} is baked, not refused: ${show(reply)}`).toBe(true);
  return { kart: kartOf(reply, steps + 1, what), vehicle: vehiclesOf(reply, 'kart', steps + 1, what), reply };
}

export function seriesOf(reply: JsonObject, id: string, count: number, what: string): number[] {
  const series = arr(obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`)[id], `${what}: outputs.series.${id}`);
  expect(series.length, `${what}: outputs.series.${id} holds ${count} samples, one a step`).toBe(count);
  return series.map((v, k) => num(Array.isArray(v) && v.length === 1 ? v[0] : v, `${what}: outputs.series.${id}[${k}]`));
}

export const spinRateOf = (v: VehicleState, name: WheelName): number => {
  const w = v.wheels.find((x) => x.name === name);
  expect(w, `the vehicle state holds wheel ${name}`).toBeDefined();
  return w!.spinRate;
};
export const locked = (v: VehicleState, name: WheelName): boolean => Math.abs(spinRateOf(v, name)) < 1e-6;

const flat = (v: readonly number[]): [number, number] => [v[0]!, v[2]!];
export const groundSpeed = (s: State): number => Math.hypot(...flat(s.linear));
export const travelled = (from: State, to: State): number => Math.hypot(to.pos[0] - from.pos[0], to.pos[2] - from.pos[2]);
export function farthest(states: State[], from: number): number {
  let far = 0;
  for (let k = from; k < states.length; k++) far = Math.max(far, travelled(states[from]!, states[k]!));
  return far;
}
export function headingOffVelocity(s: State): number {
  const [hx, hz] = flat(rotate(s.rot, [0, 0, 1]));
  const [vx, vz] = flat(s.linear);
  return Math.abs(Math.atan2(hx * vz - hz * vx, hx * vx + hz * vz)) * (180 / Math.PI);
}
export const pointOnGround = (s: State, local: readonly number[]): [number, number] => flat(worldPoint(s, local));

export function shapeUnder(rows: Row[], w: JsonObject, name: WheelName, by: number): string | null {
  const id = `kart#${name}`;
  const begun = rows.filter((r) => r.kind === 'contact_begin' && r.step <= by && (r.a === id || r.b === id)).at(-1);
  if (!begun) return null;
  const [body, use] = begun.a === id ? [begun.b, begun.bUse] : [begun.a, begun.aUse];
  const bodies = obj(w['bodies'], 'the world: bodies');
  if (body === null || !(body in bodies)) return null;
  const shapes = arr(obj(bodies[body], `the world: bodies.${body}`)['shapes'], `the world: bodies.${body}.shapes`);
  const shape = shapes[use ?? 0];
  return shape === undefined ? null : `${String(obj(shape, `the world: bodies.${body}.shapes[${use ?? 0}]`)['shape'])} (body ${body})`;
}

export const near = (x: number, want: number, tol: number): boolean => Math.abs(x - want) <= Math.abs(want) * tol;
export const fmt = (x: number, digits = 5): string => (Number.isFinite(x) ? Number(x.toPrecision(digits)).toString() : String(x));
