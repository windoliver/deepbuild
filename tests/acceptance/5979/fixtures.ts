import { CAPSULE, box, characterWorld, standing, use, type JsonObject, type Vec3 } from '../182/helpers.ts';
import { HALF, MASS, SETTLED_Y, vehicleField } from '../251/helpers.ts';

export type { JsonObject, Vec3 };
export type Quat = [number, number, number, number];
export interface Box3 { min: Vec3; max: Vec3 }

export const AC = {
  1: '#5979.75d0f64c', 2: '#5979.eb97a612', 3: '#5979.af902896', 4: '#5979.e25dbd13', 5: '#5979.16bdef29', 6: '#5979.52e23d9f', 7: '#5979.7868cd4c',
} as const;

export const PLANTS = {
  boardKeepsCapsule: 'board_keeps_capsule',
  leaveTakesFirstExit: 'leave_takes_first_exit',
  seatedAppliesMoves: 'seated_applies_moves',
  checkpointDropsSeated: 'checkpoint_drops_seated',
} as const;
export type Plant = (typeof PLANTS)[keyof typeof PLANTS];
export const DRIVE_PLANTS = { boardsFromAfar: 'walker-boards-from-afar', gateSkipsSeat: 'ride-gate-skips-seat' } as const;

export { HALF, SETTLED_Y };
export const RADIUS = 0.3;
export const HALF_HEIGHT = 0.6;
export const HERO = 'hero';
export const RIDER = 'rider';
export const STRAY = 'stray';
export const CAR = 'car';
export const VAN = 'van';
export const REACH = 1.5;
export const LEAVE_BELOW = 0.5;

export const SEAT: Vec3 = [0.4, 0.5, 0];
export const EXIT_LEFT: Vec3 = [1.5, 0.25, 0];
export const EXIT_RIGHT: Vec3 = [-1.5, 0.25, 0];
export const ANCHORS: JsonObject = { seat: SEAT, exit_left: EXIT_LEFT, exit_right: EXIT_RIGHT };
export const BOARD: JsonObject = { seat: 'seat', exits: ['exit_left', 'exit_right'], reach: REACH, leave_below: LEAVE_BELOW };

export const PARKED: Vec3 = [0, SETTLED_Y, 0];
export const BESIDE_LEFT: Vec3 = [EXIT_LEFT[0] + 1, standing(0), 0];
export const FAR_LEFT: Vec3 = [EXIT_LEFT[0] + 3, standing(0), 0];
export const BESIDE_RIGHT: Vec3 = [EXIT_RIGHT[0] - 1, standing(0), 0];
export const BEHIND_LEFT: Vec3 = [EXIT_LEFT[0], standing(0), -1.2];

export const WALL_HALF: Vec3 = [0.5, 1.25, 0.6];
export const WALL_GAP = 0.2;
export const WALLS: Record<string, Box3> = {
  wall_left: { min: [HALF[0] + WALL_GAP, 0, -WALL_HALF[2]], max: [HALF[0] + WALL_GAP + 2 * WALL_HALF[0], 2 * WALL_HALF[1], WALL_HALF[2]] },
  wall_right: { min: [-(HALF[0] + WALL_GAP + 2 * WALL_HALF[0]), 0, -WALL_HALF[2]], max: [-(HALF[0] + WALL_GAP), 2 * WALL_HALF[1], WALL_HALF[2]] },
};
export const SENSOR_AT: Vec3 = [0, 2, 50];

export function characterBody(pos: Vec3, board = true): JsonObject {
  return { kind: 'character', shapes: [use('capsule')], pose: { pos }, character: board ? { board: BOARD } : {} };
}
export function carBody(pos: Vec3, o: { anchors?: JsonObject; velocity?: Vec3; sleep?: boolean } = {}): JsonObject {
  return {
    kind: 'vehicle', shapes: [use('chassis')], pose: { pos }, mass: MASS, vehicle: vehicleField(), anchors: o.anchors ?? ANCHORS,
    ...(o.velocity ? { velocity: { linear: o.velocity } } : {}), ...(o.sleep === undefined ? {} : { sleep: o.sleep }),
  };
}
export const centreOf = (b: Box3): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
export const halfOf = (b: Box3): Vec3 => [(b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2];

export function seatInputs(riders: string[], vehicle = CAR, on?: JsonObject): JsonObject {
  const of = (kind: string, targets: string[], more: JsonObject = {}): JsonObject => ({ kind, targets, ...more, ...(on ? { on } : {}) });
  return {
    walk: of('move', riders), hop: of('jump', riders), get_in: of('board', riders), get_out: of('leave', riders),
    drive: of('drive', [vehicle]), steer: of('steer', [vehicle]), brake: of('brake', [vehicle]),
  };
}

export interface LabOf { riders: Record<string, Vec3>; car?: JsonObject; carId?: string; walls?: string[]; sensor?: boolean; checkpointEvery?: number; outputs?: JsonObject }
export function lab(o: LabOf): JsonObject {
  const carId = o.carId ?? CAR;
  const movers: Record<string, JsonObject> = { [carId]: o.car ?? carBody(PARKED, { sleep: false }) };
  for (const [id, at] of Object.entries(o.riders)) movers[id] = characterBody(at);
  const shapes: JsonObject = { capsule: CAPSULE, chassis: box(HALF), ground: box([40, 0.5, 220]), wall: box(WALL_HALF), gate_box: box([4, 2, 0.5]) };
  const statics: Record<string, JsonObject> = { ground: { kind: 'static', shapes: [use('ground')], pose: { pos: [0, -0.5, 160] } } };
  for (const w of o.walls ?? []) statics[w] = { kind: 'static', shapes: [use('wall')], pose: { pos: centreOf(WALLS[w]!) } };
  if (o.sensor) statics['gate'] = { kind: 'static', shapes: [{ ...use('gate_box'), sensor: true }], pose: { pos: SENSOR_AT } };
  return characterWorld({
    statics: {}, movers: { ...statics, ...movers }, shapes, inputs: seatInputs(Object.keys(o.riders), carId),
    capacity: { bodies: 32, shapes: 32, joints: 0, contacts: 512, particles: 0 },
    ...(o.outputs ? { outputs: o.outputs } : {}),
    ...(o.checkpointEvery ? { extra: { checkpoint: { every: o.checkpointEvery } } } : {}),
  });
}

export const SEED = 5979;
export const RATE = 60;
export const RUNS = 20;
export const PIECE = 'hero';
export const TOWN = 'town';
export const WALKER = 'walker';
export const LOOP = 'loop';
export const PAD = 'pad';
export const FULL = 64;
export const SPEED = 4;
export const STEER_FULL = 30;
export const DRIVE_N = 2000;
export const BRAKE_N = 4000;
export const LOOK_RATE = 1;
export const POS = `${PIECE}.pos`;
export const YAW = `${PIECE}.yaw`;
export const SEATED = `${PIECE}.seated`;
export const AT = `${PIECE}.at`;

export const PAD_INDEX = { board: 0, leave: 1, throttle: 2, brake: 3 } as const;
export const ROW = { move: 0, turn: 1, board: 2, leave: 3, throttle: 4, brake: 5, steer: 6 } as const;
export const CONTROLS: JsonObject = {
  [PAD]: {
    kind: 'actions', class: 'document', label: 'Pad', role: 'application',
    actions: { board: { keys: ['KeyF'], pad: ['north'] }, leave: { keys: ['KeyG'], pad: ['east'] }, throttle: { keys: ['KeyW'], pad: ['r2'] }, brake: { keys: ['KeyS'], pad: ['l2'] } },
    contexts: { play: ['board', 'leave', 'throttle', 'brake'] },
    sticks: { left: { dead_zone: 0 } },
    look: { buttons: ['primary'] },
  },
};

export const BEND = 25;
export const STRAIGHT = (400 - 2 * Math.PI * BEND) / 2;
export const TOP: [number, number] = [-BEND, STRAIGHT];
export const BOTTOM: [number, number] = [-BEND, 0];
export const PARK: Vec3 = [0, 0, 20];
export const START: Vec3 = [30, 0, 20];
export const START_YAW = -90;

export function loopLine(): Vec3[] {
  const out: Vec3[] = [];
  for (let z = 0; z < STRAIGHT; z += 2) out.push([0, 0, z]);
  for (let k = 0; k < 32; k++) { const t = (Math.PI * k) / 32; out.push([TOP[0] + BEND * Math.cos(t), 0, TOP[1] + BEND * Math.sin(t)]); }
  for (let z = STRAIGHT; z > 0; z -= 2) out.push([-2 * BEND, 0, z]);
  for (let k = 0; k < 32; k++) { const t = Math.PI + (Math.PI * k) / 32; out.push([BOTTOM[0] + BEND * Math.cos(t), 0, BOTTOM[1] + BEND * Math.sin(t)]); }
  return out.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6) as Vec3);
}

const square = (x: number, z: number, half = 4): Box3 => ({ min: [x - half, -1, z - half], max: [x + half, 3, z + half] });
export const GATE_NAMES = ['g1', 'g2', 'g3', 'g4'];
export const REGIONS: Record<string, Box3> = {
  g1: { min: [-4, -1, 50], max: [4, 3, 54] },
  g2: square(TOP[0], TOP[1] + BEND),
  g3: { min: [-2 * BEND - 4, -1, STRAIGHT / 2 - 2], max: [-2 * BEND + 4, 3, STRAIGHT / 2 + 2] },
  g4: square(BOTTOM[0], BOTTOM[1] - BEND),
  stop: { min: [-4, -1, 0], max: [4, 3, 12] },
  goal: { min: [18, -1, 4], max: [22, 3, 8] },
};
export const NAV_PARAMS: JsonObject = {
  form: 'grid', capsule: { radius: RADIUS, height: 2 * (HALF_HEIGHT + RADIUS) }, climb: 0.35, slope: 45, cell: 0.5,
  bounds: { min: [-10, -1, -6], max: [36, 3, 60] },
};

export function townWorld(o: { vehicle?: string; anchors?: JsonObject; on?: boolean } = {}): JsonObject {
  const vehicle = o.vehicle ?? CAR;
  const on = o.on === false ? undefined : { logic: PIECE };
  const inputs = seatInputs([WALKER], vehicle, on);
  inputs['get_in'] = { ...(inputs['get_in'] as JsonObject), body: vehicle };
  delete inputs['hop'];
  return characterWorld({
    statics: {},
    movers: {
      ground: { kind: 'static', shapes: [use('ground')], pose: { pos: [-15, -0.5, 60] } },
      [vehicle]: carBody([PARK[0], SETTLED_Y, PARK[2]], { anchors: o.anchors ?? ANCHORS, sleep: false }),
      [WALKER]: characterBody([START[0], standing(0), START[2]]),
    },
    shapes: { capsule: CAPSULE, chassis: box(HALF), ground: box([60, 0.5, 110]) },
    inputs,
    outputs: {
      walker_pos: { from: WALKER, read: 'pos' }, walker_seated: { from: WALKER, read: 'seated' },
      car_pos: { from: vehicle, read: 'pos' }, car_yaw: { from: vehicle, read: 'yaw' }, car_speed: { from: vehicle, read: 'speed' },
    },
    capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 512, particles: 0 },
  });
}
export const townReads = (vehicle = CAR): string[] => [
  `${TOWN}.${WALKER}.pos`, `${TOWN}.${WALKER}.seated`, `${TOWN}.${vehicle}.pos`, `${TOWN}.${vehicle}.yaw`, `${TOWN}.${vehicle}.speed`,
];
export const FIRES = ['brake', 'drive', 'get_in', 'get_out', 'steer', 'walk'];
export const FIRE_FIELDS: Record<string, string[]> = {
  brake: ['force'], drive: ['force'], get_in: [], get_out: [], steer: ['angle'], walk: ['velocity.0', 'velocity.1', 'velocity.2'],
};

export interface IfaceOf { graphSha: string; vehicle?: string; beside?: boolean }
export function rideIface(o: IfaceOf): JsonObject {
  const vehicle = o.vehicle ?? CAR;
  return {
    space: {
      units: { pos: POS, yaw: YAW, alive: `${PIECE}.alive`, side: `${PIECE}.side`, hp: `${PIECE}.hp`, self: 0 },
      nav: o.graphSha, regions: REGIONS as unknown as JsonObject, move: 'move', turn: 'turn', rate: LOOK_RATE,
      ride: { seated: SEATED, vehicles: [vehicle], at: AT, board: 'board', leave: 'leave', throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL },
    },
    ...(o.beside ? {
      vehicle: {
        units: { pos: AT, yaw: YAW, speed: `${PIECE}.speed`, alive: `${PIECE}.alive`, self: 0 }, body: vehicle, regions: REGIONS as unknown as JsonObject,
        throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL,
      },
    } : {}),
    actions: {
      move: { control: PAD, action: 'left', args: 'stick' },
      turn: { control: PAD, action: 'look', args: 'look' },
      board: { control: PAD, action: 'board', args: 'none' },
      leave: { control: PAD, action: 'leave', args: 'none' },
      throttle: { control: PAD, action: 'throttle', args: 'none' },
      brake: { control: PAD, action: 'brake', args: 'none' },
      steer: { control: PAD, action: 'left', args: 'stick' },
    },
    values: { seated: { name: SEATED, range: [0, 16] } },
    legal: { rows: `${PIECE}.rows`, count: `${PIECE}.count` },
  };
}

export const driveLeg = (body = CAR): JsonObject => ({ drive: { body, line: LOOP, until: 'stop' } });
export const walkerBot = (body = CAR): JsonObject => ({ walker: { to: [driveLeg(body), 'goal'] } });
export const GOALS: JsonObject[] = [
  { name: 'loop', when: { gates: GATE_NAMES, laps: 1 }, each: true },
  { name: 'goal', when: { region: 'goal' }, each: true },
];
export const STUCK = { measure: POS, by: 1, within: { steps: 600 } };
export const SPAN = 90;

export function curveItem(points: Vec3[]): JsonObject {
  return { kind: 'curve@1', params: { points, ids: points.map((_, k) => k), closed: true } };
}
