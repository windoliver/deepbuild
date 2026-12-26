import { expect } from 'vitest';
import { one, type Planted as PlantedElsewhere } from '../../191/helpers.ts';
import {
  G, arr, box, cross, dot, num, obj, rotate, rowsOf, show, statesOf, turnOf, vec, wheelNamed, world, worldPoint,
  type JsonObject, type Pose, type State, type V3,
} from '../../251/helpers.ts';

export { TIMEOUT, caught, named, none, prebuild, type JsonObject } from '../../191/helpers.ts';
export { G, circleRadius, near, type State } from '../../251/helpers.ts';

export const AC = { 1: '#5986.e78e07f9', 2: '#5986.5f8c2829', 3: '#5986.4aade2a5', 4: '#5986.58c1fb12' } as const;

export type Planted = 'balance_locks_roll' | 'balance_holds_asked_steer' | 'balance_stands_without_stand' | 'balance_holds_pitch';

export const RATE = 120;
export const stepAt = (seconds: number): number => Math.round(seconds * RATE);
export const LAUNCH = stepAt(0.5);
export const START = stepAt(1);

export type WheelName = 'front' | 'rear';
export const MASS = 200;
export const WHEELBASE = 1.4;
export const RADIUS = 0.3;
export const COM_HEIGHT = 0.9;
export const BEHIND_FRONT = 0.7;
export const AHEAD_OF_REAR = WHEELBASE - BEHIND_FRONT;
export const ROLL_INERTIA = 12;
export const LEAN_MAX = 45;
const HZ = 3;
const PITCH_INERTIA = 30;
const YAW_INERTIA = 25;
const CHASSIS_HALF: V3 = [0.1, 0.25, 0.6];
const MOUNT_Y = -CHASSIS_HALF[1];
const SAG = G / (2 * Math.PI * HZ) ** 2;
const REST = COM_HEIGHT + MOUNT_Y - RADIUS + SAG;
const SEAT: V3 = [0, 0, -0.2];
const DEG = 180 / Math.PI;

export interface BikeWorld { inputs?: string[]; stand?: boolean; leftLean?: number; frontBrakesAlone?: boolean }
export function bikeWorld(o: BikeWorld = {}): JsonObject {
  const lean = (o.leftLean ?? 0) / DEG;
  const wheel = { radius: RADIUS, suspension: { rest: REST, travel: 0.2, hz: HZ }, grip: 1 };
  return world({
    contact_materials: { tarmac: { friction: 1, restitution: 0, density: 1000 }, shell: { friction: 0.3, restitution: 0, density: 100 } },
    shapes: { road: box([200, 0.5, 200]), chassis: box(CHASSIS_HALF) },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'road', contact_material: 'tarmac' }], pose: { pos: [0, -0.5, 0] } },
      bike: {
        kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], sleep: false,
        mass: MASS, inertia: [PITCH_INERTIA, YAW_INERTIA, ROLL_INERTIA], anchors: { seat: SEAT },
        pose: { pos: [COM_HEIGHT * Math.sin(lean), COM_HEIGHT * Math.cos(lean), 0], rot: [0, 0, -(o.leftLean ?? 0)] },
        vehicle: {
          wheels: {
            front: { ...wheel, at: [0, MOUNT_Y, BEHIND_FRONT], steers: true },
            rear: { ...wheel, at: [0, MOUNT_Y, -AHEAD_OF_REAR], drives: true, brakes: !o.frontBrakesAlone },
          },
          balance: o.stand === undefined ? {} : { stand: o.stand },
        },
      },
    },
    inputs: Object.fromEntries((o.inputs ?? []).map((kind) => [kind, { kind, targets: ['bike'] }])),
    outputs: {
      lean: { from: 'bike', read: 'lean' },
      front: { from: 'bike#front', read: 'pose' },
      rear: { from: 'bike#rear', read: 'pose' },
    },
  });
}

const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: 'bike', data });
export const launch = (speed: number): JsonObject => entry(LAUNCH, 'launch', { linear: [0, 0, speed] });
export const steer = (step: number, angle: number): JsonObject => entry(step, 'steer', { angle });
export const pokeSeat = (step: number, impulse: V3): JsonObject => entry(step, 'poke', { address: 'bike#seat', impulse });
export const ramp = (kind: 'drive' | 'brake', from: number, perSecond: number, steps: number): JsonObject[] =>
  Array.from({ length: steps }, (_, i) => entry(from + i, kind, { force: (perSecond * i) / RATE }));

export interface Ridden { bike: State[]; lean: number[]; front: Pose[]; rear: Pose[]; reply: JsonObject }
export function ride(w: JsonObject, steps: number, track: JsonObject[], what: string, planted?: Planted): Ridden {
  const call = { call: 'bake', world: w, track, steps, frame_rate: `${RATE}/1`, read: ['bike'] };
  const reply = one(call, { build: 'shipped', ...(planted ? { planted: planted as unknown as PlantedElsewhere } : {}) });
  expect(reply['ok'], `${what} is baked, not refused: ${show(reply)}`).toBe(true);
  const series = obj(obj(reply['outputs'], `${what}: outputs`)['series'], `${what}: outputs.series`);
  const samples = (id: string) => {
    const s = arr(series[id], `${what}: outputs.series.${id}`);
    expect(s.length, `${what}: outputs.series.${id} holds one sample a step`).toBe(steps + 1);
    return s;
  };
  const poses = (id: WheelName): Pose[] => samples(id).map((v, k) => {
    const p = obj(v, `${what}: outputs.series.${id}[${k}]`);
    return { pos: vec(p['pos'], 3, `${id}[${k}].pos`) as V3, rot: vec(p['rot'], 4, `${id}[${k}].rot`) };
  });
  return {
    bike: statesOf(reply, 'bike', steps + 1, what),
    lean: samples('lean').map((v, k) => num(Array.isArray(v) && v.length === 1 ? v[0] : v, `${what}: outputs.series.lean[${k}]`)),
    front: poses('front'), rear: poses('rear'), reply,
  };
}

function rollAboutHeading(s: State): number {
  const heading = rotate(s.rot, [0, 0, 1]);
  const up = rotate(s.rot, [0, 1, 0]);
  const left = cross([0, 1, 0], heading);
  const size = Math.hypot(...left);
  return Math.atan2(dot(up, left) / size, dot(up, cross(heading, left)) / size) * DEG;
}

export function leanReadFailures(r: Ridden): string[] {
  const k = r.bike.findIndex((s, i) => {
    const roll = rollAboutHeading(s);
    return Math.abs(roll) <= LEAN_MAX && Math.abs(roll - r.lean[i]!) > 0.05;
  });
  return k < 0 ? [] : [`bike: its output lean reads ${fmt(r.lean[k]!)}° at step ${k}, where its chassis rolls ${fmt(rollAboutHeading(r.bike[k]!))}° to its left about its heading`];
}

export const frontTurn = (r: Ridden, k: number): number => turnOf(r.front[k]!, r.rear[k]!);
export const rearContact = (r: Ridden, k: number): [number, number] => {
  const p = worldPoint({ pos: r.rear[k]!.pos, rot: r.bike[k]!.rot }, [0, -RADIUS, 0]);
  return [p[0], p[2]];
};
export const centre = (r: Ridden, k: number): [number, number] => [r.bike[k]!.pos[0], r.bike[k]!.pos[2]];

export function liftOf(r: Ridden, wheel: WheelName, after: number, what: string): number | null {
  const row = rowsOf(r.reply, what).find((x) => x.kind === 'contact_end' && x.step > after && wheelNamed(x, 'bike') === wheel);
  return row?.step ?? null;
}

export const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const fmt = (x: number, digits = 4): string => (Number.isFinite(x) ? Number(x.toPrecision(digits)).toString() : String(x));
