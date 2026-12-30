import { gridParams } from '../183/level.ts';
import { HALF, SETTLED_Y, box, carWorld, kart, type JsonObject } from '../251/helpers.ts';

export type { JsonObject };
export type V3 = [number, number, number];
export interface Box3 { min: V3; max: V3 }

export const ISSUE = 5979;
export const CRITERION = '#5979.7868cd4c';
export const SEED = 5979;
export const LOGIC_RATE = 60;
export const SPAN_SECONDS = 120;

export const WORLD = 'town';
export const HERO = 'hero';
export const KART = 'kart';
export const RIDER = 'rider';
export const LINE = 'loop';
export const PAD = 'pad';

export const CAPSULE = { radius: 0.3, half_height: 0.6 };
export const BOARD = { seat: 'seat', exits: ['exit_left', 'exit_right'], reach: 1.5, leave_below: 0.5 };
export const OFFSET = 0.01;
export const STAND_Y = CAPSULE.half_height + CAPSULE.radius + OFFSET;
export const EXIT_OUT = 1.5;
export const SNAP = 0.2;
export const EXIT_Y = CAPSULE.half_height + CAPSULE.radius + SNAP / 2 - SETTLED_Y;
export const EXIT_LEFT: V3 = [EXIT_OUT, EXIT_Y, 0];
export const ANCHORS: JsonObject = { seat: [0, 0.5, 0], exit_left: EXIT_LEFT, exit_right: [-EXIT_OUT, EXIT_Y, 0] };

export const WALK_TO_CAR = 30;
export const LOOP_LENGTH = 400;
export const BEND = 25;
export const STRAIGHT = (LOOP_LENGTH - 2 * Math.PI * BEND) / 2;
export const GOAL_BEYOND = 20;
export const STOP_LENGTH = 40;
export const PARKED_Z = STOP_LENGTH + 5;
export const CAR_START: V3 = [0, SETTLED_Y, PARKED_Z];
export const HERO_START: V3 = [EXIT_OUT + WALK_TO_CAR, STAND_Y, PARKED_Z];

export const WALK_SPEED = 4;
export const LOOK_RATE = 1;
export const FULL = 64;
export const STEER_FULL = 30;
export const DRIVE_N = 2000;
export const BRAKE_N = 8000;

export const ACTION_INDEX = { board: 0, brake: 1, leave: 2, throttle: 3 } as const;
export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: {
      board: { keys: ['KeyE'], pad: ['west'] }, leave: { keys: ['KeyQ'], pad: ['north'] },
      throttle: { keys: ['KeyW'], pad: ['r2'], release: true }, brake: { keys: ['KeyS'], pad: ['l2'], release: true },
    },
    contexts: { play: ['board', 'leave', 'throttle', 'brake'] },
    sticks: { left: { dead_zone: 0 }, right: { dead_zone: 0 } },
    look: { buttons: ['primary'] },
  },
};

export const POS = `${RIDER}.pos`;
export const YAW = `${RIDER}.yaw`;
export const SEATED = `${RIDER}.seated`;
export const AT = `${RIDER}.at`;
export const READ = {
  heroPos: `${WORLD}.${HERO}.pos`, heroSeated: `${WORLD}.${HERO}.seated`,
  kartPos: `${WORLD}.${KART}.pos`, kartYaw: `${WORLD}.${KART}.yaw`, kartSpeed: `${WORLD}.${KART}.speed`,
} as const;
export const WORLD_READS = Object.values(READ);
export const LOGIC_OUTPUTS: JsonObject = {
  hero_pos: { from: HERO, read: 'pos' }, hero_seated: { from: HERO, read: 'seated' },
  kart_pos: { from: KART, read: 'pos' }, kart_yaw: { from: KART, read: 'yaw' }, kart_speed: { from: KART, read: 'speed' },
};
export const DRAWN_OUTPUTS: JsonObject = {
  hero_drawn: { from: HERO, read: 'pose', to: 'items/hero_mark/at' },
  kart_drawn: { from: KART, read: 'pose', to: 'items/kart_mark/at' },
};

export function loopLine(): V3[] {
  const out: V3[] = [];
  const arc = (cz: number, from: number): void => {
    for (let k = 0; k < 32; k++) { const t = from + (Math.PI * k) / 32; out.push([-BEND + BEND * Math.cos(t), 0, cz + BEND * Math.sin(t)]); }
  };
  for (let z = 0; z < STRAIGHT; z += 2) out.push([0, 0, z]);
  arc(STRAIGHT, 0);
  for (let z = STRAIGHT; z > 0; z -= 2) out.push([-2 * BEND, 0, z]);
  arc(0, Math.PI);
  return out.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6) as V3);
}
export const curveItem = (points: V3[]): JsonObject => ({ kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } });

const GATE_HALF = 5;
const around = (x: number, z: number, half: number): Box3 => ({ min: [x - half, -1, z - half], max: [x + half, 3, z + half] });
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4'];
export const STOP: Box3 = { min: [-GATE_HALF, -1, 0], max: [GATE_HALF, 3, STOP_LENGTH] };
const GOAL_HALF = 1;
export const GOAL: Box3 = around(STOP.max[0] + GOAL_BEYOND + GOAL_HALF, STOP_LENGTH / 2, GOAL_HALF);
export const REGIONS: Record<string, Box3> = {
  g1: around(0, STRAIGHT / 2, GATE_HALF), g2: around(-BEND, STRAIGHT + BEND, GATE_HALF),
  g3: around(-2 * BEND, STRAIGHT / 2, GATE_HALF), g4: around(-BEND, -BEND, GATE_HALF),
  stop: STOP, goal: GOAL,
};

export const GROUND_HALF: V3 = [120, 0.5, 150];
export const GROUND_AT: V3 = [-BEND, -0.5, STRAIGHT / 2];
const onLogic = (kind: string, target: string, more: JsonObject = {}): JsonObject => ({ kind, targets: [target], on: { logic: RIDER }, ...more });
export const INPUTS: JsonObject = {
  move: onLogic('move', HERO), board: onLogic('board', HERO, { body: KART }), leave: onLogic('leave', HERO),
  drive: onLogic('drive', KART), steer: onLogic('steer', KART), brake: onLogic('brake', KART),
};
export const FIRES: JsonObject = { [WORLD]: ['board', 'brake', 'drive', 'leave', 'move', 'steer'] };
export const FIRES_EXPANDED: JsonObject = { [WORLD]: { board: [], brake: ['force'], drive: ['force'], leave: [], move: ['velocity.0', 'velocity.1', 'velocity.2'], steer: ['angle'] } };

export function townWorld(outputs: JsonObject): JsonObject {
  return carWorld(kart(CAR_START, { anchors: ANCHORS }), { inputs: INPUTS, outputs }, {
    shapes: { ground: box(GROUND_HALF), person: { kind: 'capsule', ...CAPSULE } },
    bodies: {
      ground: { kind: 'static', shapes: [{ shape: 'ground', contact_material: 'ground' }], pose: { pos: GROUND_AT } },
      [HERO]: { kind: 'character', shapes: [{ shape: 'person', contact_material: 'shell' }], pose: { pos: HERO_START }, character: { board: BOARD } },
    },
  });
}
export const NAV_PARAMS = (): JsonObject => gridParams({ capsule: { radius: CAPSULE.radius, height: 2 * (CAPSULE.half_height + CAPSULE.radius) }, cell: 1 });

export const ACTIONS: JsonObject = {
  move: { control: PAD, action: 'left', args: 'stick' },
  turn: { control: PAD, action: 'look', args: 'look' },
  board: { control: PAD, action: 'board', args: 'none' },
  leave: { control: PAD, action: 'leave', args: 'none' },
  throttle: { control: PAD, action: 'throttle', args: 'none' },
  brake: { control: PAD, action: 'brake', args: 'none' },
  steer: { control: PAD, action: 'right', args: 'stick' },
};
export const ACTION_ROWS = Object.keys(ACTIONS).length;
export function rideIface(nav: string): JsonObject {
  return {
    space: {
      units: { pos: POS, yaw: YAW, alive: `${RIDER}.alive`, side: `${RIDER}.side`, hp: `${RIDER}.hp`, self: 0 },
      nav, regions: REGIONS as unknown as JsonObject, move: 'move', turn: 'turn', rate: LOOK_RATE,
      ride: { seated: SEATED, vehicles: [KART], at: AT, board: 'board', leave: 'leave', throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL },
    },
    actions: ACTIONS,
    legal: { rows: `${RIDER}.rows`, count: `${RIDER}.count` },
  };
}
export const WALKER: JsonObject = { walker: { to: [{ drive: { body: KART, line: LINE, until: 'stop' } }, 'goal'] } };
export const GOALS: JsonObject[] = [{ name: 'lap', when: { gates: GATE_NAMES, laps: 1 } }, { name: 'goal', when: { region: 'goal' } }];
export const STUCK = { measure: POS, by: 1, within: 10 };

export const CAR_SIZE: V3 = [2 * HALF[0], 2 * HALF[1], 2 * HALF[2]];
