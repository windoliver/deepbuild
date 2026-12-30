import { SETTLED_Y, carWorld, kart, vehicleInputs, type JsonObject } from '../251/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = { 5: '#5979.16bdef29' } as const;
export const PLANT = 'walker-boards-from-afar';

export const FLICKS = 705_600_000;
export const SEED = 5979;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const RUNS = 20;
export const SPAN_S = 240;
export const FULL = 64;

export const CAPSULE_RADIUS = 0.3;
export const CAPSULE_HALF_HEIGHT = 0.6;
export const REACH = 1.5;
export const LEAVE_BELOW = 0.5;
export const WALK_M = 30;
export const WALK_TOLERANCE_M = 0.05;
export const LOOP_M = 400;
export const GOAL_BEYOND_M = 20;

export const WALK_SPEED = 4;
export const LOOK_RATE = 1;
export const STEER_FULL = 30;
export const DRIVE_N = 2000;
export const BRAKE_N = 4000;

export const HERO = 'hero';
export const LINE = 'line';
export const WORLD = 'level';
export const CAR = 'kart';
export const WALKER_BODY = 'walker';
export const PAD = 'pad';
export const POS = `${HERO}.pos`;
export const YAW = `${HERO}.yaw`;
export const WORLD_READS = [`${WORLD}.${WALKER_BODY}.pos`, `${WORLD}.${WALKER_BODY}.seated`, `${WORLD}.${CAR}.pos`, `${WORLD}.${CAR}.yaw`];

export const ACTIONS_AS_WRITTEN = ['throttle', 'leave', 'brake', 'board'] as const;
export const BOARD_INDEX = 0;
export const BRAKE_INDEX = 1;
export const LEAVE_INDEX = 2;
export const THROTTLE_INDEX = 3;

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: {
      throttle: { keys: ['KeyW'], pad: ['r2'], release: true },
      leave: { keys: ['KeyF'], pad: ['east'] },
      brake: { keys: ['KeyS'], pad: ['l2'], release: true },
      board: { keys: ['KeyE'], pad: ['west'] },
    },
    contexts: { play: [...ACTIONS_AS_WRITTEN] },
    sticks: { left: { dead_zone: 0 }, right: { dead_zone: 0 } },
    look: { buttons: ['primary'] },
  },
};

export const R = 20;
export const HALF_STRAIGHT = (LOOP_M - 2 * Math.PI * R) / 4;
export const WIDTH = 8;
const NORTH: [number, number] = [-R, HALF_STRAIGHT];
const SOUTH: [number, number] = [-R, -HALF_STRAIGHT];

export function loopLine(): V3[] {
  const out: V3[] = [];
  for (let z = 0; z < HALF_STRAIGHT; z += 2) out.push([0, 0, z]);
  for (let k = 0; k < 32; k++) { const t = (Math.PI * k) / 32; out.push([NORTH[0] + R * Math.cos(t), 0, NORTH[1] + R * Math.sin(t)]); }
  for (let z = HALF_STRAIGHT; z > -HALF_STRAIGHT; z -= 2) out.push([-2 * R, 0, z]);
  for (let k = 0; k < 32; k++) { const t = Math.PI + (Math.PI * k) / 32; out.push([SOUTH[0] + R * Math.cos(t), 0, SOUTH[1] + R * Math.sin(t)]); }
  for (let z = -HALF_STRAIGHT; z < 0; z += 2) out.push([0, 0, z]);
  return out.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6) as V3);
}

const around = (x: number, z: number, half: number): Box3 => ({ min: [x - half, -1, z - half], max: [x + half, 3, z + half] });
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4'];
export const G1_Z = 40;
export const GATES: Record<string, Box3> = {
  g1: around(0, G1_Z, WIDTH / 2),
  g2: around(NORTH[0], NORTH[1] + R, WIDTH / 2),
  g3: around(-2 * R, 0, WIDTH / 2),
  g4: around(SOUTH[0], SOUTH[1] - R, WIDTH / 2),
};
export const LINE_G1_TO_G4_M = (HALF_STRAIGHT - G1_Z) + Math.PI * R + 2 * HALF_STRAIGHT + (Math.PI * R) / 2;
export const STOP: Box3 = { min: [-WIDTH / 2, -1, -62], max: [WIDTH / 2, 3, -2] };
export const GOAL_CENTRE: [number, number] = [STOP.max[0] + GOAL_BEYOND_M, (STOP.min[2] + STOP.max[2]) / 2];
export const GOAL: Box3 = around(GOAL_CENTRE[0], GOAL_CENTRE[1], 1.5);
export const REGIONS: Record<string, Box3> = { ...GATES, stop: STOP, goal: GOAL };

export const CAR_AT: V3 = [0, SETTLED_Y, 0];
export const WALKER_AT: V3 = [WALK_M, CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS + 0.01, 0];
const ANCHORS: Record<string, V3> = { seat: [0, 0.2, 0], exit_left: [1.6, 0.25, 0], exit_right: [-1.6, 0.25, 0] };
export const PARKED_BOARD_POINTS: Record<string, V3> = Object.fromEntries(
  Object.entries(ANCHORS).map(([name, p]) => [name, [CAR_AT[0] + p[0], CAR_AT[1] + p[1], CAR_AT[2] + p[2]] as V3]),
);

export const NAV_PARAMS: JsonObject = { form: 'grid', capsule: { radius: CAPSULE_RADIUS, height: 2 * (CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS) }, climb: 0.3, slope: 45, cell: 1 };

export function levelWorld(): JsonObject {
  const on = { logic: HERO };
  const car = kart(CAR_AT, { pose: { pos: CAR_AT, rot: [0, 0, 0] }, anchors: ANCHORS as unknown as JsonObject });
  const hero: JsonObject = { kind: 'character', shapes: [{ shape: 'capsule' }], pose: { pos: WALKER_AT }, character: {} };
  return carWorld(car, {
    inputs: {
      ...vehicleInputs({ on }),
      move: { kind: 'move', targets: [WALKER_BODY], on },
      board: { kind: 'board', targets: [WALKER_BODY], on, body: CAR },
      leave: { kind: 'leave', targets: [WALKER_BODY], on },
    },
    outputs: {
      walker_pos: { from: WALKER_BODY, read: 'pos' }, walker_seated: { from: WALKER_BODY, read: 'seated' },
      kart_pos: { from: CAR, read: 'pos' }, kart_yaw: { from: CAR, read: 'yaw' },
    },
  }, {
    shapes: { capsule: { kind: 'capsule', half_height: CAPSULE_HALF_HEIGHT, radius: CAPSULE_RADIUS } },
    bodies: { [WALKER_BODY]: hero },
  });
}

export function curveItem(points: V3[]): JsonObject {
  return { kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } };
}

export const LISTED_ROWS = [0, 1, 2, 3, 4, 5, 6];

export function rideIface(navSha: string): JsonObject {
  return {
    space: {
      units: { pos: POS, yaw: YAW, alive: `${HERO}.alive`, side: `${HERO}.side`, hp: `${HERO}.hp`, self: 0 },
      nav: navSha, regions: REGIONS as unknown as JsonObject, move: 'move', turn: 'turn', rate: LOOK_RATE,
      ride: {
        seated: `${HERO}.seated`, vehicles: [CAR], at: `${HERO}.at`,
        board: 'board', leave: 'leave', throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL,
      },
    },
    actions: {
      board: { control: PAD, action: 'board', args: 'none' },
      brake: { control: PAD, action: 'brake', args: 'none' },
      leave: { control: PAD, action: 'leave', args: 'none' },
      move: { control: PAD, action: 'left', args: 'stick' },
      steer: { control: PAD, action: 'right', args: 'stick' },
      throttle: { control: PAD, action: 'throttle', args: 'none' },
      turn: { control: PAD, action: 'look', args: 'look' },
    },
    legal: { rows: `${HERO}.rows`, count: `${HERO}.count` },
  };
}

export const DRIVE_LEG: JsonObject = { drive: { body: CAR, line: LINE, until: 'stop' } };
export const walkerWithDriveLeg = (): JsonObject => ({ walker: { to: [DRIVE_LEG, 'goal'] } });
export const GOALS: JsonObject[] = [
  { name: 'loop', when: { gates: GATE_NAMES, laps: 1 }, each: true },
  { name: 'goal', when: { region: 'goal' }, each: true },
];
export const STUCK = { measure: POS, by: 1, within: { steps: 600 } };
