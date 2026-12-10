import { SETTLED_Y, box, carWorld, kart, vehicleInputs, type JsonObject } from '../251/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = {
  1: '#923.1efcf4c4', 2: '#923.113ec427', 3: '#923.26361e02', 4: '#923.d4911a2b', 5: '#923.613096ea', 6: '#923.7b28dc21',
} as const;

export const SEED = 923;
export const RATE = 60;
export const RUNS = 20;
export const G = 9.81;
export const FULL = 64;
export const STEER_FULL = 30;
export const DRIVE_N = 2000;
export const BRAKE_N = 4000;

export const RACE = 'race';
export const LINE = 'line';
export const WORLD = 'track';
export const BODY = 'kart';
export const PAD = 'pad';
export const POS = `${RACE}.pos`;
export const YAW = `${RACE}.yaw`;
export const SPEED = `${RACE}.speed`;
export const LAP = `${RACE}.lap`;
export const WORLD_READS = [`${WORLD}.${BODY}.pos`, `${WORLD}.${BODY}.yaw`, `${WORLD}.${BODY}.speed`];
export const THROTTLE_INDEX = 0;
export const BRAKE_INDEX = 1;

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { throttle: { keys: ['KeyW'], pad: ['r2'] }, brake: { keys: ['KeyS'], pad: ['l2'] } },
    contexts: { drive: ['throttle', 'brake'] },
    sticks: { left: { dead_zone: 0 } },
  },
};

export const R = 20;
export const STRAIGHT = 50;
export const WIDTH = 8;
export const TOP: [number, number] = [-R, STRAIGHT];
export const BOTTOM: [number, number] = [-R, 0];

export function ovalLine(): V3[] {
  const out: V3[] = [];
  for (let z = 0; z < STRAIGHT; z += 2) out.push([0, 0, z]);
  for (let k = 0; k < 32; k++) { const t = (Math.PI * k) / 32; out.push([TOP[0] + R * Math.cos(t), 0, TOP[1] + R * Math.sin(t)]); }
  for (let z = STRAIGHT; z > 0; z -= 2) out.push([-2 * R, 0, z]);
  for (let k = 0; k < 32; k++) { const t = Math.PI + (Math.PI * k) / 32; out.push([BOTTOM[0] + R * Math.cos(t), 0, BOTTOM[1] + R * Math.sin(t)]); }
  return out.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6) as V3);
}

const across = (x: number, z0: number, z1: number): Box3 => ({ min: [x - WIDTH / 2, -1, z0], max: [x + WIDTH / 2, 3, z1] });
const square = (c: [number, number], t: number): Box3 => {
  const [x, z] = [c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)];
  return { min: [x - WIDTH / 2, -1, z - WIDTH / 2], max: [x + WIDTH / 2, 3, z + WIDTH / 2] };
};
const S1 = 0;
const S2 = -2 * R;
const SHARED: Record<string, Box3> = {
  g1: across(S1, 10, 14), g2: across(S1, 18, 22), g3: across(S1, 38, 42),
  g4: square(TOP, Math.PI / 4), g5: square(TOP, Math.PI / 2), g6: square(TOP, (3 * Math.PI) / 4),
};
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'];
export const OVAL_GATES: Record<string, Box3> = { ...SHARED, g7: square(BOTTOM, (3 * Math.PI) / 2), g8: across(S1, -4, 0) };
export const GAP_GATES: Record<string, Box3> = { ...SHARED, g7: across(S2, 40, 44), g8: across(S2, 13, 37) };
export const GAP = { z0: 13, z1: 37 };

const wall = (shape: string, pos: V3): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: 'ground' }], pose: { pos } });
const WALL_SHAPES: JsonObject = { wall_x: box([0.5, 1, 80]), wall_z: box([60, 1, 0.5]), infield: box([15, 1, (GAP.z0 - 0) / 2]) };
const WALLS: JsonObject = {
  wall_e: wall('wall_x', [40, 1, 18]), wall_w: wall('wall_x', [-80, 1, 18]), wall_s: wall('wall_z', [-20, 1, -60]), wall_n: wall('wall_z', [-20, 1, 96]),
};
const INFIELD: JsonObject = {
  infield_s: wall('infield', [-20, 1, GAP.z0 / 2]), infield_n: wall('infield', [-20, 1, STRAIGHT - GAP.z0 / 2]),
};
export const WORLD_OUTPUTS: JsonObject = {
  kart_pos: { from: BODY, read: 'pos' }, kart_yaw: { from: BODY, read: 'yaw' }, kart_speed: { from: BODY, read: 'speed' },
};

export interface Start { pos: V3; yaw: number; speed: number }
export const OVAL_START: Start = { pos: [0, 0, -0.1], yaw: 0, speed: 10 };
export const TURNED_START: Start = { pos: [2, 0, 0], yaw: -90, speed: 0 };
export const GAP_START: Start = { pos: [0, 0, 0], yaw: 0, speed: 0 };

export function trackWorld(start: Start, o: { infield?: boolean; bodyKind?: 'vehicle' | 'static' } = {}): JsonObject {
  const pos: V3 = [start.pos[0], SETTLED_Y, start.pos[2]];
  const heading = (start.yaw * Math.PI) / 180;
  const car = kart(pos, { pose: { pos, rot: [0, start.yaw, 0] }, sleep: false, velocity: { linear: [start.speed * Math.sin(heading), 0, start.speed * Math.cos(heading)] } });
  return carWorld(car, { inputs: vehicleInputs({ on: { logic: RACE } }), outputs: WORLD_OUTPUTS }, {
    shapes: WALL_SHAPES,
    bodies: { ...WALLS, ...(o.infield ? INFIELD : {}) },
  });
}

export function curveItem(points: V3[]): JsonObject {
  return { kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } };
}

export function vehicleIface(gates: Record<string, Box3>, o: { body?: string; form?: 'vehicle' | 'space' } = {}): JsonObject {
  return {
    vehicle: {
      units: { pos: POS, yaw: YAW, speed: SPEED, alive: `${RACE}.alive`, self: 0 },
      body: o.body ?? BODY, regions: gates as unknown as JsonObject,
      throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL,
    },
    actions: {
      throttle: { control: PAD, action: 'throttle', args: 'none' },
      brake: { control: PAD, action: 'brake', args: 'none' },
      steer: { control: PAD, action: 'left', args: 'stick' },
    },
    values: { lap: LAP },
    legal: { rows: `${RACE}.rows`, count: `${RACE}.count` },
  };
}

export interface DriverOf { grip_use?: number; wander?: number; look_ahead?: number; line?: string }
export const driver = (o: DriverOf = {}, more: JsonObject = {}): JsonObject => ({ driver: { line: o.line ?? LINE, ...(o.grip_use !== undefined ? { grip_use: o.grip_use } : {}), ...(o.wander !== undefined ? { wander: o.wander } : {}), ...(o.look_ahead !== undefined ? { look_ahead: o.look_ahead } : {}) }, ...more });
export const gateGoal = (name: string, gates: string[], laps: number, more: JsonObject = {}): JsonObject => ({ name, when: { gates, laps }, ...more });
export const STUCK = { measure: POS, by: 1, within: 10 };

export const BANDS = { fast: { grip_use: 0.8, best: [16.5, 20] as [number, number] }, slow: { grip_use: 0.5, best: [20, 25] as [number, number] }, share: [0.8, 1.0] as [number, number] };
export const BEND_CAP = { 0.8: Math.sqrt(0.8 * G * R) + 0.3, 0.5: Math.sqrt(0.5 * G * R) + 0.3 } as const;

export const CUT_POLICY: JsonObject = {
  policy: {
    keys: {
      [PAD]: [
        [0.05, 'throttle'], [2.05, { release: THROTTLE_INDEX }],
        [5.8, { stick: 'left', x: -FULL, y: 0 }], [7.5, { stick: 'left', x: 0, y: 0 }],
        [7.5, 'throttle'], [10, { release: THROTTLE_INDEX }],
      ],
    },
  },
};
