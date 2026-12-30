import type { JsonObject } from './support.ts';

export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = { 1: '#923.1efcf4c4', 3: '#923.26361e02', 4: '#923.d4911a2b', 5: '#923.613096ea' } as const;

export const SEED = 923;
export const RATE = 60;
export const RUNS = 20;
export const SPAN_S = 120;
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
export const LAP = `${RACE}.lap`;
export const WORLD_READS = [`${WORLD}.${BODY}.pos`, `${WORLD}.${BODY}.yaw`, `${WORLD}.${BODY}.speed`];

const PAD_ACTIONS: JsonObject = {
  throttle: { keys: ['KeyW'], pad: ['r2'], release: true },
  brake: { keys: ['KeyS'], pad: ['l2'], release: true },
};
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const ACTION_ORDER = Object.keys(PAD_ACTIONS).sort(byCodePoint);
export const THROTTLE_INDEX = ACTION_ORDER.indexOf('throttle');
export const BRAKE_INDEX = ACTION_ORDER.indexOf('brake');

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: PAD_ACTIONS,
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
const RIGHT = 0;
const LEFT = -2 * R;
const SHARED: Record<string, Box3> = {
  g1: across(RIGHT, 10, 14), g2: across(RIGHT, 18, 22), g3: across(RIGHT, 38, 42),
  g4: square(TOP, Math.PI / 4), g5: square(TOP, Math.PI / 2), g6: square(TOP, (3 * Math.PI) / 4),
};
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'];
export const OVAL_GATES: Record<string, Box3> = { ...SHARED, g7: square(BOTTOM, (3 * Math.PI) / 2), g8: across(RIGHT, -4, 0) };
export const GAP = { z0: 13, z1: 37 };
export const GAP_GATES: Record<string, Box3> = { ...SHARED, g7: across(LEFT, 40, 44), g8: across(LEFT, GAP.z0, GAP.z1) };
export const FINISH = 'g8';

const MASS = 1000;
const WHEELBASE = 2.5;
const AXLE = 1.6;
const RADIUS = 0.3;
const REST = 0.3;
const SPRING_HZ = 2;
const HALF: V3 = [0.8, 0.15, 1.5];
const SETTLED_Y = HALF[1] + REST + RADIUS - G / (2 * Math.PI * SPRING_HZ) ** 2;
const box = (half: V3): JsonObject => ({ kind: 'box', half });
const wheel = (at: V3, front: boolean): JsonObject => ({
  at, radius: RADIUS, grip: 1, suspension: { rest: REST, travel: 0.2, hz: SPRING_HZ, damping_ratio: 0.3 }, ...(front ? { steers: true } : { drives: true }),
});
const WHEELS: JsonObject = {
  fl: wheel([AXLE / 2, -HALF[1], WHEELBASE / 2], true), fr: wheel([-AXLE / 2, -HALF[1], WHEELBASE / 2], true),
  rl: wheel([AXLE / 2, -HALF[1], -WHEELBASE / 2], false), rr: wheel([-AXLE / 2, -HALF[1], -WHEELBASE / 2], false),
};

export interface Start { pos: V3; yaw: number; speed: number }
export const OVAL_START: Start = { pos: [0, 0, -0.1], yaw: 0, speed: 10 };
export const GAP_START: Start = { pos: [0, 0, 0], yaw: 0, speed: 0 };

const wall = (shape: string, pos: V3): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: 'ground' }], pose: { pos } });
const target = (input: string): JsonObject => ({ kind: input, targets: [BODY], on: { logic: RACE } });

export function trackWorld(start: Start, infield: boolean): JsonObject {
  const pos: V3 = [start.pos[0], SETTLED_Y, start.pos[2]];
  const heading = (start.yaw * Math.PI) / 180;
  const kart: JsonObject = {
    kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: MASS,
    vehicle: { wheels: WHEELS, steer_max: 35 },
    pose: { pos, rot: [0, start.yaw, 0] }, sleep: false,
    velocity: { linear: [start.speed * Math.sin(heading), 0, start.speed * Math.cos(heading)] },
  };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -G, 0], seed: 2009, mode: 'dynamic',
    capacity: { bodies: 64, shapes: 64, joints: 64, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 }, shell: { friction: 0.3, restitution: 0, density: 100 } },
    shapes: {
      ground: box([100, 0.5, 100]), chassis: box(HALF),
      wall_x: box([0.5, 1, 80]), wall_z: box([60, 1, 0.5]), infield: box([15, 1, GAP.z0 / 2]),
    },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'ground' }], pose: { pos: [0, -0.5, 0] } },
      [BODY]: kart,
      wall_e: wall('wall_x', [40, 1, 18]), wall_w: wall('wall_x', [-80, 1, 18]), wall_s: wall('wall_z', [-20, 1, -60]), wall_n: wall('wall_z', [-20, 1, 96]),
      ...(infield ? { infield_s: wall('infield', [-20, 1, GAP.z0 / 2]), infield_n: wall('infield', [-20, 1, STRAIGHT - GAP.z0 / 2]) } : {}),
    },
    inputs: { drive: target('drive'), steer: target('steer'), brake: target('brake') },
    outputs: { kart_pos: { from: BODY, read: 'pos' }, kart_yaw: { from: BODY, read: 'yaw' }, kart_speed: { from: BODY, read: 'speed' } },
    checkpoint: { every: 60 },
  };
}

export const curveItem = (points: V3[]): JsonObject => ({ kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } });

export function vehicleIface(gates: Record<string, Box3>): JsonObject {
  return {
    vehicle: {
      units: { pos: POS, yaw: `${RACE}.yaw`, speed: `${RACE}.speed`, alive: `${RACE}.alive`, self: 0 },
      body: BODY, regions: gates as unknown as JsonObject,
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

export const driver = (grip_use: number, wander?: number): JsonObject => ({ driver: { line: LINE, grip_use, ...(wander !== undefined ? { wander } : {}) } });
export const gateGoal = (name: string, laps: number): JsonObject => ({ name, when: { gates: GATE_NAMES, laps } });
export const STUCK = { measure: POS, by: 1, within: 10 };

export const BANDS = { fast: { grip_use: 0.8, best: [16.5, 20] as [number, number] }, slow: { grip_use: 0.5, best: [20, 25] as [number, number] }, share: [0.8, 1.0] as [number, number] };
export const WANDER = 0.5;
export const bendCap = (gripUse: number): number => Math.sqrt(gripUse * G * R) + 0.3;
export const FIRST_BEND_OVER = 15;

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
