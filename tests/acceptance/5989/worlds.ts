import type { JsonObject } from '../1834/helpers.ts';
import { CYCLE_S, PATH } from '../526-redraft-ac15/gait.ts';

export type V3 = [number, number, number];

export const G = 9.81;
export const RATE = 120;
export const PER_STEP = '120/1';
export const RAD = Math.PI / 180;
export const AIR_DENSITY = 1.225;

export const WING = 'lifter';
export const BREEZE = 'breeze';
export const CRATE = 'crate';
export const FLOOR = 'floor';
export const CRATE_MASS = 100;
export const WIND_SPEED = 20;

export function world(parts: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 5989, mode: 'dynamic',
    capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    ...parts,
  };
}
const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
const material = (friction: number): JsonObject => ({ m: { friction, restitution: 0, density: 1000 } });
export const chordAt = (deg: number): V3 => [0, Math.sin(deg * RAD), Math.cos(deg * RAD)];
export const wingOn = (bodies: string[], fields: JsonObject): JsonObject => ({ kind: { wing: fields }, applies_to: bodies });
const wind = (): JsonObject => ({
  kind: { wind: { velocity: [0, 0, -WIND_SPEED], coupling: { kind: 'aero_triangles', coefficient: 1 } } }, applies_to: [],
});
export const bake = (w: JsonObject, steps: number, track: JsonObject[], read: string[], extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world: w, track, steps, read, frame_rate: PER_STEP, ...extra });
export const checkCall = (w: JsonObject): JsonObject => ({ call: 'check', world: w });
export const entry = (step: number, kind: string, target: string, data: JsonObject): JsonObject => ({ step, kind, target, data });

export const LIFT_READ = 'wing_lift';
export const DRAG_READ = 'wing_drag';
export const ALPHA_READ = 'wing_alpha';
export const SCALE = 'scale';
export const PULL = 'pull';
export function windTunnel(deg: number, friction: number, withWing = true): JsonObject {
  const wing = wingOn([CRATE], { at: [0, 0, 0], chord: chordAt(deg), area: 2, lift_slope: 5, stall: 15, aspect: 8, air: BREEZE });
  return world({
    contact_materials: material(friction),
    shapes: { [FLOOR]: { kind: 'box', half: [20, 0.5, 20] }, [CRATE]: { kind: 'box', half: [0.5, 0.25, 0.5] } },
    bodies: {
      [FLOOR]: { kind: 'static', shapes: use(FLOOR), pose: { pos: [0, -0.5, 0] } },
      [CRATE]: { kind: 'dynamic', shapes: use(CRATE), pose: { pos: [0, 0.25, 0] }, mass: CRATE_MASS, sleep: false },
    },
    forces: { [BREEZE]: wind(), ...(withWing ? { [WING]: wing } : {}) },
    outputs: {
      [SCALE]: { from: CRATE, read: 'contact_force', with: FLOOR },
      [PULL]: { from: CRATE, read: 'acceleration' },
      ...(withWing ? { [LIFT_READ]: { from: WING, read: 'lift' }, [DRAG_READ]: { from: WING, read: 'drag' }, [ALPHA_READ]: { from: WING, read: 'alpha' } } : {}),
    },
  });
}

export const TAIL = 'tail';
export const ELEVATOR = 'elevator';
export const TAIL_ARM = 4;
export const TAIL_DEFLECT = 10;
export const TAIL_INERTIA = 500;
export function tailWorld(): JsonObject {
  return world({
    contact_materials: material(0.5),
    shapes: { boom: { kind: 'box', half: [0.5, 0.25, TAIL_ARM] } },
    bodies: {
      [CRATE]: {
        kind: 'dynamic', shapes: use('boom'), pose: { pos: [0, 0, 0] }, mass: CRATE_MASS, inertia: [TAIL_INERTIA, TAIL_INERTIA, 20],
        gravity_scale: 0, sleep: false, locks: { linear: [true, true, true], angular: [false, true, true] },
      },
    },
    forces: { [BREEZE]: wind(), [TAIL]: wingOn([CRATE], { at: [0, 0, -TAIL_ARM], area: 1, lift_slope: 5, air: BREEZE, deflect: ELEVATOR }) },
    inputs: { [ELEVATOR]: { kind: 'set', targets: [TAIL], path: 'deflect', value: 0 } },
  });
}
export const TAIL_TRACK: JsonObject[] = [entry(0, 'set', TAIL, { value: TAIL_DEFLECT })];

export const CRAFT = 'craft';
export const RUNWAY = 'runway';
export const CRAFT_MASS = 600;
export const CRAFT_AREA = 12;
export const CRAFT_ANGLE = 6;
export const DRIVE = 1200;
export const TAKEOFF_STEPS = 3000;
export const CHECKPOINT_EVERY = 300;
export const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const;
export type Wheel = (typeof WHEELS)[number];
export const WHEEL_RADIUS = 0.2;
export const WHEEL_REST = 0.15;
export const WHEEL_HZ = 3;
export const CRAFT_HALF: V3 = [0.9, 0.1, 3.75];
export const RUNWAY_START = -950;
export const MOUNT: Record<Wheel, V3> = { fl: [0.8, 0, 3.5], fr: [-0.8, 0, 3.5], rl: [0.8, 0, -3.5], rr: [-0.8, 0, -3.5] };
export function takeoffWorld(withWing = true, outputs: JsonObject = {}): JsonObject {
  const wheel = (w: Wheel): JsonObject => ({
    at: MOUNT[w], radius: WHEEL_RADIUS, suspension: { rest: WHEEL_REST, travel: 0.1, hz: WHEEL_HZ, damping_ratio: 0.3 },
    steers: w.startsWith('f'), drives: w.startsWith('r'),
  });
  const sag = G / (2 * Math.PI * WHEEL_HZ) ** 2;
  return world({
    contact_materials: material(0.8),
    shapes: { [RUNWAY]: { kind: 'box', half: [20, 0.5, 1000] }, hull: { kind: 'box', half: CRAFT_HALF } },
    bodies: {
      [RUNWAY]: { kind: 'static', shapes: use(RUNWAY), pose: { pos: [0, -0.5, 0] } },
      [CRAFT]: {
        kind: 'vehicle', shapes: use('hull'), mass: CRAFT_MASS, sleep: false, pose: { pos: [0, WHEEL_REST + WHEEL_RADIUS - sag, RUNWAY_START] },
        vehicle: { wheels: Object.fromEntries(WHEELS.map((w) => [w, wheel(w)])) },
      },
    },
    ...(withWing ? { forces: { [WING]: wingOn([CRAFT], { at: [0, 0, 0], chord: chordAt(CRAFT_ANGLE), area: CRAFT_AREA }) } } : {}),
    inputs: { drive: { kind: 'drive', targets: [CRAFT] } },
    outputs,
    checkpoint: { every: CHECKPOINT_EVERY },
  });
}
export const TAKEOFF_TRACK: JsonObject[] = [entry(0, 'drive', CRAFT, { force: DRIVE })];

export const HOVERER = 'hoverer';
export const CLIMBER = 'climber';
export const FALLER = 'faller';
export const WALKER = 'walker';
export const FLYER = 'flyer';
export const CLIFF = 'cliff';
export const PILL_RADIUS = 0.3;
export const CLIFF_FACE = 12;
export const CLIFF_BACK = 12.5;
export const ALOFT = 3;
export const STANDING = 0.91;
export const CLIMB_FROM = 60;
export const FLIGHT_STEPS = 600;
export const FLY_SPEED = 10;
const pill: JsonObject = { kind: 'capsule', radius: PILL_RADIUS, half_height: 0.6 };
const person = (pos: V3, flies: boolean, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'character', shapes: use('pill'), pose: { pos }, ...(flies ? { character: { fly: { lift_max: 20 } } } : {}), ...extra });
export const grounded = (id: string): string => `${id}_grounded`;
export function skyWorld(flies = true): JsonObject {
  const aloft: JsonObject = flies ? {} : { gravity_scale: 0 };
  return world({
    contact_materials: material(0.5),
    shapes: { [FLOOR]: { kind: 'box', half: [60, 0.5, 60] }, [CLIFF]: { kind: 'box', half: [3, 5, (CLIFF_BACK - CLIFF_FACE) / 2] }, pill },
    bodies: {
      [FLOOR]: { kind: 'static', shapes: use(FLOOR), pose: { pos: [0, -0.5, 0] } },
      wall: { kind: 'static', shapes: use(CLIFF), pose: { pos: [40, 5, (CLIFF_FACE + CLIFF_BACK) / 2] } },
      [HOVERER]: person([0, ALOFT, 0], flies, aloft),
      [CLIMBER]: person([10, STANDING, 0], flies),
      [WALKER]: person([20, ALOFT, 0], false),
      [FALLER]: person([30, ALOFT, 0], flies),
      [FLYER]: person([40, ALOFT, 0], flies, aloft),
    },
    inputs: { go: { kind: 'move', targets: [FLYER] }, ...(flies ? { rise: { kind: 'lift', targets: [HOVERER, CLIMBER, FALLER, FLYER] } } : {}) },
    outputs: Object.fromEntries([CLIMBER, WALKER, FALLER].map((id) => [grounded(id), { from: id, read: 'grounded' }])),
  });
}
const lift = (step: number, target: string, accel: number): JsonObject => entry(step, 'lift', target, { accel });
export const GO: JsonObject = entry(0, 'move', FLYER, { velocity: [0, 0, FLY_SPEED] });
export const SKY_TRACK: JsonObject[] = [
  lift(0, HOVERER, 9.81), lift(CLIMB_FROM, CLIMBER, 14.715), lift(0, FALLER, 0), lift(0, FLYER, 9.81), GO,
];

export const SLAB = 'slab';
export const CART = 'cart';
export const OTHER = 'other';
export const DISC = 'disc';
export function benchWorld(o: { forces?: JsonObject; inputs?: JsonObject; flies?: boolean }): JsonObject {
  return world({
    contact_materials: material(0.5),
    shapes: { ball: { kind: 'sphere', radius: 0.25 }, slab: { kind: 'box', half: [1, 0.1, 1] }, pill },
    bodies: {
      [CRATE]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [0, 2, 0] }, mass: 1 },
      [OTHER]: { kind: 'dynamic', shapes: use('ball'), pose: { pos: [0, 2, 5] }, mass: 1 },
      [SLAB]: { kind: 'static', shapes: use('slab'), pose: { pos: [0, -1, 0] } },
      [CART]: { kind: 'kinematic', shapes: use('slab'), pose: { pos: [5, 0, 0] } },
      [WALKER]: person([-5, 1.5, 0], o.flies === true),
    },
    ...(o.forces ? { forces: o.forces } : {}), ...(o.inputs ? { inputs: o.inputs } : {}),
  });
}
export function flatWorld(withWing: boolean): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 2, step_rate: RATE, substeps: 4, seed: 5989, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 16, particles: 0 },
    backend: { name: 'rapier2d', version: '=0.36.1' },
    contact_materials: material(0.5),
    shapes: { disc: { kind: 'circle', radius: 0.25 } },
    bodies: { [DISC]: { kind: 'dynamic', shapes: use('disc'), pose: { pos: [0, 2] } } },
    ...(withWing ? { forces: { [WING]: wingOn([DISC], { at: [0, 0], area: 1 }) } } : {}),
  };
}

export const GLIDER = 'glider';
export const PILOT = 'pilot';
export const SKY = 'sky';
export const ROLL_AT = 90;
export const LEVEL_AT = 120;
export const AILERON = 5;
export const TRIM = -2;
export const GLIDER_THRUST = 240;
export const TURN_SECONDS = 9;
const glideInputs = { push: { kind: 'thrust', targets: [GLIDER] }, left_aileron: { kind: 'set', targets: ['left'], path: 'deflect', value: 0 }, right_aileron: { kind: 'set', targets: ['right'], path: 'deflect', value: 0 }, trim: { kind: 'set', targets: [TAIL], path: 'deflect', value: 0 } };
export const GLIDER_FIRES = Object.keys(glideInputs);
export function gliderWorld(byLogic: boolean, outputs: JsonObject = {}): JsonObject {
  const dihedral = 4 * RAD;
  const half = (side: 1 | -1, input: string): JsonObject =>
    wingOn([GLIDER], { at: [2.2 * side, 0, 0.25], span: [Math.cos(dihedral), side * Math.sin(dihedral), 0], chord: chordAt(3), area: 6, aspect: 8, deflect: input });
  return world({
    contact_materials: material(0.5),
    shapes: { hull: { kind: 'box', half: [0.4, 0.4, 3] } },
    bodies: { [GLIDER]: { kind: 'dynamic', shapes: use('hull'), pose: { pos: [0, 12, 0] }, mass: 150, inertia: [150, 330, 200], velocity: { linear: [0, 0, 20] }, sleep: false } },
    forces: {
      left: half(1, 'left_aileron'), right: half(-1, 'right_aileron'),
      [TAIL]: wingOn([GLIDER], { at: [0, 0, -4], area: 2, deflect: 'trim' }),
      fin: wingOn([GLIDER], { at: [0, 0.5, -4], span: [0, 1, 0], area: 1.5 }),
    },
    inputs: Object.fromEntries(Object.entries(glideInputs).map(([id, i]) => [id, { ...i, ...(byLogic ? { on: { logic: PILOT } } : {}) }])),
    outputs,
  });
}

export const VISITOR = 'visitor';
export const VISIT_SECONDS = 10;
export const VISIT_X = 0.95;
export const WALK_PACE = PATH.stride / CYCLE_S;
export const WALK_IN = { stops: 120, stood: 150 };
export const WALK_OFF = { starts: 1092, strides: 1128 };
export function visitWorld(outputs: JsonObject = {}): JsonObject {
  return world({
    contact_materials: material(0.5),
    shapes: { [FLOOR]: { kind: 'box', half: [30, 0.5, 30] }, [CLIFF]: { kind: 'box', half: [0.25, 3, 8] }, pill },
    bodies: {
      [FLOOR]: { kind: 'static', shapes: use(FLOOR), pose: { pos: [0, -0.5, 0] } },
      wall: { kind: 'static', shapes: use(CLIFF), pose: { pos: [2.25, 3, 6] } },
      [VISITOR]: person([VISIT_X, STANDING, -0.95], true),
    },
    inputs: { go: { kind: 'move', targets: [VISITOR] }, rise: { kind: 'lift', targets: [VISITOR] } },
    outputs,
  });
}
const ahead = (step: number, speed: number): JsonObject => entry(step, 'move', VISITOR, { velocity: [0, 0, speed] });
const EASE = 6;
const eased = (from: number, to: number, before: number, after: number): JsonObject[] => {
  const count = (to - from) / EASE;
  return Array.from({ length: count }, (_, i) => ahead(from + EASE * i, before + ((after - before) * (i + 1)) / count));
};
export const VISIT_TRACK: JsonObject[] = [
  ahead(0, WALK_PACE), ...eased(WALK_IN.stops, WALK_IN.stood, WALK_PACE, 0),
  lift(168, VISITOR, 5), lift(192, VISITOR, 12.81), lift(264, VISITOR, 9.81), lift(318, VISITOR, 6.81), lift(390, VISITOR, 9.81),
  ...eased(504, 564, 0, 3), ...eased(768, 828, 3, 0),
  lift(798, VISITOR, 6.81), lift(846, VISITOR, 9.81), lift(980, VISITOR, 12.81), lift(1010, VISITOR, 9.81), lift(1050, VISITOR, 4), lift(1062, VISITOR, 0),
  ...eased(WALK_OFF.starts, WALK_OFF.strides, 0, WALK_PACE),
].sort((a, b) => Number(a['step']) - Number(b['step']));
