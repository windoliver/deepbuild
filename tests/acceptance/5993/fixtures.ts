import { SETTLED_Y, box, carWorld, kart, rotate, vehicleInputs, wheelOutputs, world, type JsonObject, type V3 } from '../251/helpers.ts';

export const AC = {
  1: 'AC1 #5993.02cafc78',
  2: 'AC2 #5993.b88ec2ef',
  3: 'AC3 #5993.4e97b1d9',
  4: 'AC4 #5993.a94b81ef',
  5: 'AC5 #5993.14fd26a3',
  6: 'AC6 #5993.0ef2ae41',
} as const;

export const PLANTS = {
  dentWorldDown: 'dent_world_down',
  dentUncapped: 'dent_uncapped',
  repairOffTrack: 'repair_off_track',
  latchDisablesJoint: 'latch_disables_joint',
} as const;
export type Plant = (typeof PLANTS)[keyof typeof PLANTS];

export const LAB = 'lab';
export const CAR = 'kart';
export const WALL = 'wall';
export const BONNET = 'bonnet';
export const SHELL = 'shell';
export const HINGE = 'hinge';
export const DOOR = 'door';
export const RATE = 120;
export const SPEED = 10;
export const RULE = { from: 3, per: 0.01, radius: 0.35, cap: 0.12 } as const;

const HEADING_X: V3 = [0, 90, 0];
const START: V3 = [0, SETTLED_Y, 0];

export const COLUMNS = 50;
export const ROWS = 40;
export const SPACING = 0.0175;
const HIT_COLUMN = 24;
const HIT_ROW = 19;
const PANEL_TURN: V3 = [90, 0, 0];
export const vertexAt = (column: number, row: number): number => row * COLUMNS + column;
export const AT_THE_POINT = vertexAt(HIT_COLUMN, HIT_ROW);
export const HALFWAY = [vertexAt(HIT_COLUMN - 10, HIT_ROW), vertexAt(HIT_COLUMN + 10, HIT_ROW)];
export const PAST_THE_RADIUS = [vertexAt(HIT_COLUMN - 21, HIT_ROW), vertexAt(HIT_COLUMN + 21, HIT_ROW)];

export interface Seat { pos: V3 }
const lattice = (vertex: number): V3 => [
  SPACING * ((vertex % COLUMNS) - (COLUMNS - 1) / 2), 0, SPACING * (Math.floor(vertex / COLUMNS) - (ROWS - 1) / 2),
];
export const panelToCar = (v: readonly number[]): V3 => [v[0]!, -v[2]!, v[1]!];
export const carToPanel = (v: readonly number[]): V3 => [v[0]!, v[2]!, -v[1]!];
export const seatedOn = (point: readonly number[]): Seat => {
  const v = panelToCar(lattice(AT_THE_POINT));
  return { pos: [point[0]! - v[0], point[1]! - v[1], point[2]! - v[2]] };
};
export const verticesInCar = (seat: Seat): V3[] => Array.from({ length: COLUMNS * ROWS }, (_, k) => {
  const v = panelToCar(lattice(k));
  return [seat.pos[0] + v[0], seat.pos[1] + v[1], seat.pos[2] + v[2]];
});

export interface CarRun { speed: number; dents: boolean; latched?: boolean }
const input = (kind: string, extra: JsonObject = {}): JsonObject => ({ kind, targets: [CAR], ...extra });
const relaunch = (speed: number): JsonObject => ({ from: { pos: START, rot: HEADING_X }, linear: [speed, 0, 0], angular: [0, 0, 0] });

const LATCHED_AT: V3 = [0, 2, -8];
export const HINGE_TO_CENTRE = 0.5;
const doorBody = (at: V3): JsonObject => ({
  kind: 'dynamic', shapes: [{ shape: 'panel' }], pose: { pos: [at[0] + HINGE_TO_CENTRE, at[1], at[2]] }, mass: 30, sleep: false,
});
const latchedHinge = (at: V3, torque: number): JsonObject => ({
  kind: 'hinge', a: 'world', b: DOOR, frame_a: { anchor: at, axis: [0, 0, 1] }, frame_b: { anchor: [-HINGE_TO_CENTRE, 0, 0], axis: [0, 0, 1] },
  limits: { min: 0, max: 0 }, latch: { torque, opens: { min: -100, max: 0 } },
});
const DOOR_SHAPE = box([HINGE_TO_CENTRE, 0.02, 0.4]);
const hingeOutputs: JsonObject = { load: { from: HINGE, read: 'joint_force' }, angle: { from: HINGE, read: 'joint_coordinate' } };

export const DOOR_HINGE_AT: V3 = [0, 2, 0];
export const latchWorld = (torque: number): JsonObject => world({
  seed: 5993,
  shapes: { panel: DOOR_SHAPE },
  bodies: { [DOOR]: doorBody(DOOR_HINGE_AT) },
  joints: { [HINGE]: latchedHinge(DOOR_HINGE_AT, torque) },
  outputs: hingeOutputs,
  checkpoint: { every: 60 },
});

const DROPPED_FROM = 5;
export function crashWorld(o: CarRun): JsonObject {
  const wall: JsonObject = { kind: 'static', shapes: [{ shape: 'wall', contact_material: 'ground' }], pose: { pos: [4, 2, 0] } };
  const ball: JsonObject = {
    kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'ground' }], mass: 10, sleep: false,
    pose: { pos: [LATCHED_AT[0] + 0.9, LATCHED_AT[1] + DROPPED_FROM, LATCHED_AT[2]] },
  };
  return carWorld(
    kart(START, { pose: { pos: START, rot: HEADING_X }, velocity: { linear: [o.speed, 0, 0] }, sleep: false, ...(o.dents ? { dents: { items: [BONNET] } } : {}) }),
    {
      seed: 5993,
      inputs: { ...vehicleInputs(), again: input('launch'), ...(o.dents ? { mend: input('repair') } : {}) },
      outputs: {
        ...wheelOutputs(true), shell: { from: CAR, read: 'pose', to: `items/${SHELL}/at` }, mass: { from: CAR, read: 'mass' },
        ...(o.dents ? { dent: { from: `${CAR}#${BONNET}`, read: 'dent' } } : {}),
        ...(o.latched ? hingeOutputs : {}),
      },
      ...(o.latched ? { joints: { [HINGE]: latchedHinge(LATCHED_AT, 190) } } : {}),
    },
    {
      shapes: { wall: box([0.5, 2, 5]), ...(o.latched ? { panel: DOOR_SHAPE, ball: { kind: 'sphere', radius: 0.1 } } : {}) },
      bodies: { [WALL]: wall, ...(o.latched ? { [DOOR]: doorBody(LATCHED_AT), ball } : {}) },
    },
  );
}

const named = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }]));
export interface SceneOf { title: string; span: string; world: JsonObject; items: Record<string, JsonObject>; extra?: JsonObject }
export const sceneOf = (s: SceneOf): JsonObject => ({
  format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #5993 acceptance fixture.`, size: [640, 360], camera: 'cam',
  transport: { span: s.span, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } },
  worlds: { [LAB]: s.world }, items: named(s.items), ...s.extra,
});
export const crashItems = (seat: Seat): Record<string, JsonObject> => ({
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [6, 3, -6], target: [1, 0.6, 0], fov: 45, near: 0.1, far: 200 } },
  [SHELL]: { kind: 'mark.box@1', params: { size: [1.6, 0.3, 2.6] }, at: { pos: START, rot: HEADING_X } },
  [BONNET]: {
    kind: 'plate@1', parent: SHELL, params: { grid: [COLUMNS - 1, ROWS - 1], size: [SPACING * (COLUMNS - 1), SPACING * (ROWS - 1)] },
    at: { pos: seat.pos, rot: PANEL_TURN },
  },
});
export const crashScene = (o: CarRun & { seat: Seat }): JsonObject =>
  sceneOf({ title: 'A car that hits a wall', span: '10s', world: crashWorld(o), items: crashItems(o.seat) });

export const entry = (step: number, kind: string, data?: JsonObject): JsonObject => ({ step, kind, target: CAR, ...(data ? { data } : {}) });
export const relaunchAt = (step: number): JsonObject => entry(step, 'launch', relaunch(SPEED));
export const repairAt = (step: number): JsonObject => entry(step, 'repair');
export const RELAUNCH = relaunch(SPEED);

export const inCar = (pose: { pos: readonly number[]; rot: readonly number[] }, world: readonly number[]): V3 =>
  rotate([-pose.rot[0]!, -pose.rot[1]!, -pose.rot[2]!, pose.rot[3]!], world);
