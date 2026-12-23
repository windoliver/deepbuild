import { box, dynamic, sphere, world, type JsonObject, type JsonValue } from '../1919/helpers.ts';

export const FLICKS = 705_600_000;
export const G = 9.81;
export const RATE = 120;
const C45 = Math.SQRT1_2;
const RADIUS = 0.1;

export const LAUNCH_SPEED = 'bodies/ball/velocity/linear/0';
export const IDLE_MASS = 'bodies/idle/mass';
export const RAMP_ANGLE = 'bodies/ramp/pose/rot/2';
export const DROP_HEIGHT = 'bodies/ball/pose/pos/1';
export const KNOWN_SPEED = Math.sqrt(10 * G);
export const LAUNCH_SPAN = 4;
export const RAMP_SPAN = 3;
export const RAMP_RATE = 480;
export const FLOOR_BELOW = 1;

const FIRST_LANDING: JsonObject = { list: 'occurrences', filter: { kinds: ['hit'], ids: ['ball', 'floor'] }, nth: 'first' };
export const X_AT_LANDING: JsonObject = { output: { path: 'outputs/ball/0', at: FIRST_LANDING } };
export const LANDING_TIME: JsonObject = { occurrences: { list: 'occurrences', filter: { kinds: ['hit'], ids: ['ball', 'floor'] }, measure: 'first' } };

export interface Target { probe: JsonObject; value: number; tolerance: number; weight?: number }
export interface Param { path: string; min: number; max: number }

export const rangeOf = (xAtLanding: number): number => xAtLanding / C45;
export const rangeTarget = (metres: number): Target => ({ probe: X_AT_LANDING, value: metres * C45, tolerance: 0.01 * C45 });

export function launchWorld(speed: number, idleMass = 2): JsonObject {
  return world({
    step_rate: RATE,
    span: LAUNCH_SPAN * FLICKS,
    seed: 4241,
    gravity: [-G * C45, -G * C45, 0],
    contact_materials: { smooth: { friction: 0, restitution: 0, density: 1000 } },
    shapes: { floor: box([60, 0.1, 60]), ball: sphere(RADIUS) },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'smooth' }], pose: { pos: [-0.1 * C45, -0.1 * C45, 0], rot: [0, 0, -45] } },
      ball: dynamic('ball', 'smooth', [RADIUS * C45, RADIUS * C45, 0], { velocity: { linear: [speed, 0, 0] } }),
      idle: dynamic('ball', 'smooth', [0, 0, 200], { mass: idleMass }),
    },
    outputs: { ball: { from: 'ball', read: 'position' } },
  });
}

export function rampWorld(angle: number, height: number): JsonObject {
  return world({
    step_rate: RAMP_RATE,
    span: RAMP_SPAN * FLICKS,
    seed: 4241,
    contact_materials: { hard: { friction: 0, restitution: 0.5, density: 1000 } },
    shapes: { floor: box([20, 0.1, 20]), ramp: box([0.4, 0.05, 0.5]), ball: sphere(0.05) },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'hard' }], pose: { pos: [0, -FLOOR_BELOW - 0.1, 0] } },
      ramp: { kind: 'static', shapes: [{ shape: 'ramp', contact_material: 'hard' }], pose: { pos: [0, 0, 0], rot: [0, 0, angle] } },
      ball: dynamic('ball', 'hard', [0, height, 0]),
    },
    outputs: { ball: { from: 'ball', read: 'position' } },
  });
}
export interface Op { op: string; path: string; value: number }

function holderOf(document: JsonValue, path: string): [JsonObject, string] {
  const names = path.split('/');
  const last = names.pop()!;
  const holder = names.reduce<JsonValue | undefined>((v, name) => (v as JsonObject | undefined)?.[name], document);
  if (typeof (holder as JsonObject | undefined)?.[last] !== 'number') throw Error(`${path} names no number of the world`);
  return [holder as JsonObject, last];
}
export function numberAt(document: JsonObject, path: string): number {
  const [holder, last] = holderOf(document, path);
  return holder[last] as number;
}
export function patched(document: JsonObject, patch: Op[]): JsonObject {
  const next = structuredClone(document);
  for (const { path, value } of patch) {
    const [holder, last] = holderOf(next, path);
    holder[last] = value;
  }
  return next;
}
