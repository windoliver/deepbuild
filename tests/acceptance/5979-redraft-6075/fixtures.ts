import { HALF, SETTLED_Y, kart, vehicleField, MATERIALS, box, type JsonObject } from '../251/helpers.ts';
import { CAPSULE, standing } from '../182/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const AC = { 5: '#5979.16bdef29' } as const;

export const SEED = 5979;
export const RATE = 60;
export const WORLD_RATE = 120;
export const RUNS = 20;
export const SPAN = 240;
export const FULL = 64;
export const WALK_SPEED = 4;
export const DRIVE_N = 2000;
export const BRAKE_N = 4000;
export const STEER_FULL = 30;

export const REACH = 1.5;
export const LEAVE_BELOW = 0.5;
export const WALK_TO_CAR = 30;
export const LOOP_LENGTH = 400;
export const GOAL_BEYOND_STOP = 20;

export const PLAY = 'play';
export const WORLD = 'city';
export const HERO = 'hero';
export const CAR = 'car';
export const LINE = 'loop';
export const PAD = 'pad';
export const POS = `${PLAY}.pos`;
export const SEATED = `${PLAY}.seated`;
export const AT = `${PLAY}.at`;
export const WORLD_READS = [`${WORLD}.${HERO}.pos`, `${WORLD}.${CAR}.pos`, `${WORLD}.${HERO}.seated`];

export const ACTION_INDEX = { board: 0, brake: 1, leave: 2, throttle: 3 } as const;
export const ROW_NAMES = ['move', 'turn', 'board', 'leave', 'throttle', 'brake', 'steer'];

export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { board: { keys: ['KeyF'], pad: ['north'] }, leave: { keys: ['KeyG'], pad: ['east'] }, throttle: { keys: ['KeyW'], pad: ['r2'], release: true }, brake: { keys: ['KeyS'], pad: ['l2'], release: true } },
    contexts: { play: ['board', 'leave', 'throttle', 'brake'] },
    sticks: { left: { dead_zone: 0 }, right: { dead_zone: 0 } },
    look: { buttons: ['primary'] },
  },
};

export const R = LOOP_LENGTH / (2 * Math.PI);
export const CAR_AT: V3 = [0, SETTLED_Y, 0];
export const CENTRE: [number, number] = [0, R];
export const EXIT_LEFT_LOCAL: V3 = [HALF[0] + 0.7, 0, 0];
export const EXIT_RIGHT_LOCAL: V3 = [-(HALF[0] + 0.7), 0, 0];
export const SEAT_LOCAL: V3 = [0, 0.6, 0];
export const EXIT_LEFT_WORLD: V3 = [0, 0, -EXIT_LEFT_LOCAL[0]];
export const EXIT_RIGHT_WORLD: V3 = [0, 0, -EXIT_RIGHT_LOCAL[0]];
export const HERO_START: V3 =[0, standing(0), EXIT_LEFT_WORLD[2] - WALK_TO_CAR];

const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
export const onLoop = (deg: number): V3 => {
  const t = (deg * Math.PI) / 180;
  return [round6(R * Math.sin(t)), 0, round6(CENTRE[1] - R * Math.cos(t))];
};
export function loopLine(): V3[] {
  const n = Math.round(LOOP_LENGTH / 2);
  return Array.from({ length: n }, (_, k) => onLoop((360 * k) / n));
}

const cube = (c: V3, half: number): Box3 => ({ min: [c[0] - half, -1, c[2] - half], max: [c[0] + half, 3, c[2] + half] });
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4'];
export const GATES: Record<string, Box3> = { g1: cube(onLoop(72), 6), g2: cube(onLoop(144), 6), g3: cube(onLoop(216), 6), g4: cube(onLoop(288), 6) };
export const STOP_DEG = 340;
export const STOP_CENTRE = onLoop(STOP_DEG);
const outward = (p: V3, by: number): V3 => {
  const [dx, dz] = [p[0] - CENTRE[0], p[2] - CENTRE[1]];
  const l = Math.hypot(dx, dz);
  return [round6(p[0] + (by * dx) / l), 0, round6(p[2] + (by * dz) / l)];
};
export const GOAL_CENTRE = outward(STOP_CENTRE, GOAL_BEYOND_STOP);
export const REGIONS: Record<string, Box3> = { ...GATES, stop: cube(STOP_CENTRE, 6), goal: cube(GOAL_CENTRE, 1.5) };

export const FLOOR_HALF = 120;
const FLOOR_CENTRE: V3 = [0, -0.5, R];

export function cityWorld(): JsonObject {
  const car = kart(CAR_AT, {
    pose: { pos: CAR_AT, rot: [0, 90, 0] }, sleep: false, vehicle: vehicleField(),
    anchors: { seat: SEAT_LOCAL, exit_left: EXIT_LEFT_LOCAL, exit_right: EXIT_RIGHT_LOCAL },
  });
  const on = { logic: PLAY };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: WORLD_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: SEED, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { ...MATERIALS, m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ground: box([FLOOR_HALF, 0.5, FLOOR_HALF]), chassis: box(HALF), capsule: CAPSULE },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'ground' }], pose: { pos: FLOOR_CENTRE } },
      [CAR]: car,
      [HERO]: { kind: 'character', shapes: [{ shape: 'capsule', contact_material: 'm' }], pose: { pos: HERO_START }, character: { board: { seat: 'seat', exits: ['exit_left', 'exit_right'], reach: REACH, leave_below: LEAVE_BELOW } } },
    },
    inputs: {
      board: { kind: 'board', targets: [HERO], on, body: CAR },
      brake: { kind: 'brake', targets: [CAR], on },
      drive: { kind: 'drive', targets: [CAR], on },
      leave: { kind: 'leave', targets: [HERO], on },
      steer: { kind: 'steer', targets: [CAR], on },
      walk: { kind: 'move', targets: [HERO], on },
    },
    outputs: {
      hero_pos: { from: HERO, read: 'pos' }, car_pos: { from: CAR, read: 'pos' }, hero_seated: { from: HERO, read: 'seated' },
    },
    checkpoint: { every: 60 },
  };
}

export const NAV_PARAMS: JsonObject = { form: 'grid', capsule: { radius: 0.3, height: 1.8 }, climb: 0.35, slope: 45, cell: 1 };
export const NAV_SOLIDS = { floor: { half: [FLOOR_HALF, 0.5, FLOOR_HALF] as V3, pos: FLOOR_CENTRE } };

export function curveItem(points: V3[]): JsonObject {
  return { kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } };
}

export function rideIface(graphSha: string): JsonObject {
  return {
    space: {
      units: { pos: POS, yaw: `${PLAY}.yaw`, alive: `${PLAY}.alive`, side: `${PLAY}.side`, hp: `${PLAY}.hp`, self: 0 },
      nav: graphSha, regions: REGIONS as unknown as JsonObject, move: 'move', turn: 'turn', rate: 1,
      ride: { seated: SEATED, vehicles: [CAR], at: AT, board: 'board', leave: 'leave', throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL },
    },
    actions: {
      move: { control: PAD, action: 'left', args: 'stick' },
      turn: { control: PAD, action: 'look', args: 'look' },
      board: { control: PAD, action: 'board', args: 'none' },
      leave: { control: PAD, action: 'leave', args: 'none' },
      throttle: { control: PAD, action: 'throttle', args: 'none' },
      brake: { control: PAD, action: 'brake', args: 'none' },
      steer: { control: PAD, action: 'right', args: 'stick' },
    },
    legal: { rows: `${PLAY}.rows`, count: `${PLAY}.count` },
  };
}

export const DRIVE_LEG = { drive: { body: CAR, line: LINE, until: 'stop' } };
export const walkerWithDrive = (): JsonObject => ({ walker: { to: [DRIVE_LEG, 'goal'] } });
export const GOAL = 'goal';
export const LOOP_GOAL = 'loop';
export const goals = (): JsonObject[] => [
  { name: LOOP_GOAL, when: { gates: GATE_NAMES, laps: 1 }, each: true },
  { name: GOAL, when: { region: GOAL }, each: true },
];
export const STUCK = { measure: POS, by: 1, within: { steps: 600 } };
