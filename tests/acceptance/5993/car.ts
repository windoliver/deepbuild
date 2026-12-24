import { SHOW_SKY } from '../428/helpers.ts';
import { RADIUS, SETTLED_Y, WHEEL_NAMES, box, carWorld, kart, vehicleInputs, type JsonObject, type V3 } from '../251/helpers.ts';
import { CAR, DOOR, HINGE, WALL, entry, repairAt, sceneOf } from './fixtures.ts';

export const DENTED = ['bonnet', 'nose'];
const NOSE_Z = 1.85;
const FACING_X: V3 = [0, 90, 0];
const PARKED: V3 = [0, SETTLED_Y, 0];
const CHASSIS_HALF: V3 = [0.8, 0.15, NOSE_Z];
const SIDE = 0.86;
const DOOR_FRONT = 0.55;
const DOOR_LENGTH = 1;
const DOOR_STANDS_OUT = 0.03;

type Point = [number, number];
const painted = (color: V3, more: JsonObject = {}): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.4, ...more } });
const slab = (outline: Point[], left: number, right: number, material: string, more: JsonObject = {}, holes?: Point[][]): JsonObject => ({
  kind: 'extrude@1', params: { outline, depth: { from: -left, to: -right }, ...(holes ? { holes } : {}) }, at: { rot: [0, -90, 0] }, material, ...more,
});
const block = (size: V3, pos: V3, material: string, parent: string): JsonObject => ({ kind: 'mark.box@1', parent, params: { size }, at: { pos }, material });

const arch = (centre: number, steps = 14): Point[] => Array.from({ length: steps + 1 }, (_, k) => {
  const a = Math.PI * (1 - k / steps);
  return [centre + 0.37 * Math.cos(a), -0.27 + 0.32 * Math.sin(a)];
});
const flank = (front: number): Point[] => [
  [-1.75, -0.27], ...arch(-1.25), ...(front > 1.7 ? arch(1.25) : []), [front, front > 1.7 ? -0.27 : -0.1], [front, 0.19 + ((NOSE_Z - front) * 0.16) / 1.1],
  [0.75, 0.35], [-1.45, 0.38], [-1.8, 0.33],
];
const DOOR_PANEL: Point[] = [[-0.45, -0.24], [0.55, -0.24], [0.55, 0.34], [0.1, 0.78], [-0.45, 0.78]];
const DOOR_WINDOW: Point[] = [[-0.37, 0.36], [-0.37, 0.71], [0.07, 0.71], [0.43, 0.36]];

const materials: Record<string, JsonObject> = {
  paint: painted([0.62, 0.035, 0.03], { roughness: 0.32 }), glass: painted([0.02, 0.03, 0.045], { roughness: 0.1 }), rubber: painted([0.02, 0.02, 0.02], { roughness: 0.9 }),
  rim: painted([0.6, 0.62, 0.65], { roughness: 0.35, metallic: 0.8 }), trim: painted([0.05, 0.05, 0.055], { roughness: 0.6 }), lamp: painted([0.95, 0.93, 0.85]),
  tail: painted([0.5, 0.01, 0.01]), hollow: painted([0.012, 0.012, 0.014], { roughness: 1 }), asphalt: painted([0.16, 0.16, 0.17], { roughness: 0.95 }),
  concrete: painted([0.55, 0.54, 0.5], { roughness: 0.95 }),
};

function carItems(start: V3, facing: V3): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = {
    body: { kind: 'group', at: { pos: start, rot: facing } },
    bonnet: { kind: 'plate@1', parent: 'body', params: { grid: [84, 56], size: [2 * SIDE, 1.112] }, at: { pos: [0, 0.281, 1.3], rot: [8.28, 0, 0] }, material: 'paint' },
    nose: { kind: 'plate@1', parent: 'body', params: { grid: [84, 21], size: [2 * SIDE, 0.42] }, at: { pos: [0, -0.01, NOSE_Z], rot: [90, 0, 0] }, material: 'paint' },
    left_flank: slab(flank(NOSE_Z - 0.005), SIDE, 0.45, 'paint', { parent: 'body' }),
    right_flank: slab(flank(NOSE_Z - 0.005), -0.45, -SIDE, 'paint', { parent: 'body' }),
    middle: slab(flank(1.6), 0.45, -0.45, 'paint', { parent: 'body' }),
    cabin: slab([[-1.5, 0.36], [0.74, 0.34], [0.2, 0.83], [-1.15, 0.83]], 0.8, -0.8, 'glass', { parent: 'body' }),
    roof: slab([[-1.2, 0.82], [0.24, 0.82], [0.18, 0.88], [-1.12, 0.88]], 0.83, -0.83, 'paint', { parent: 'body' }),
    front_bumper: block([1.74, 0.08, 0.3], [0, -0.26, 1.72], 'trim', 'body'),
    rear_bumper: block([1.74, 0.16, 0.12], [0, -0.17, -1.8], 'trim', 'body'),
  };
  for (const [side, x] of [['left', 1], ['right', -1]] as const) {
    items[`${side}_lamp`] = block([0.3, 0.13, 0.03], [x * 0.66, 0.07, NOSE_Z + 0.005], 'lamp', 'body');
    items[`${side}_tail`] = block([0.24, 0.12, 0.04], [x * 0.7, 0.2, -1.79], 'tail', 'body');
    items[`${side}_front_pillar`] = slab([[0.66, 0.34], [0.78, 0.34], [0.24, 0.84], [0.12, 0.84]], x > 0 ? 0.83 : -0.76, x > 0 ? 0.76 : -0.83, 'paint', { parent: 'body' });
    items[`${side}_middle_pillar`] = block([0.05, 0.5, 0.09], [x * 0.805, 0.59, -0.49], 'paint', 'body');
    items[`${side}_rear_pillar`] = slab([[-1.55, 0.36], [-1.2, 0.36], [-0.95, 0.84], [-1.2, 0.84]], x > 0 ? 0.83 : -0.76, x > 0 ? 0.76 : -0.83, 'paint', { parent: 'body' });
  }
  for (const n of WHEEL_NAMES) {
    items[`hub_${n}`] = { kind: 'group' };
    items[`tyre_${n}`] = { kind: 'mark.cylinder@1', parent: `hub_${n}`, params: { size: [2 * RADIUS, 0.24, 2 * RADIUS] }, at: { rot: [0, 0, 90] }, material: 'rubber' };
    items[`rim_${n}`] = { kind: 'mark.cylinder@1', parent: `hub_${n}`, params: { size: [0.38, 0.25, 0.38] }, at: { rot: [0, 0, 90] }, material: 'rim' };
  }
  return items;
}
const carOutputs: JsonObject = {
  body: { from: CAR, read: 'pose', to: 'items/body/at' },
  ...Object.fromEntries(WHEEL_NAMES.map((n) => [`hub_${n}`, { from: `${CAR}#${n}`, read: 'pose', to: `items/hub_${n}/at` }])),
};
const stage = (position: V3, target: V3, fov: number, sun: V3): Record<string, JsonObject> => ({
  cam: { kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 200 } },
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 0.97, 0.92], shadow: true }, at: { rot: sun } },
  ...materials,
  road: { kind: 'mark.box@1', params: { size: [60, 0.02, 60] }, at: { pos: [0, -0.01, 0] }, material: 'asphalt' },
});

export const CRASHED = { before: 30, dented: 540, repaired: 660 } as const;
const WALL_AT = NOSE_Z + 2.5;
const launch = (step: number, speed: number): JsonObject => entry(step, 'launch', { from: { pos: PARKED, rot: FACING_X }, linear: [speed, 0, 0], angular: [0, 0, 0] });
export const crashedTrack = (): JsonObject[] => [launch(60, 10), launch(180, 10), launch(300, 10), launch(420, 0), repairAt(600)];
export function crashedScene(): JsonObject {
  const wall: JsonObject = { kind: 'static', shapes: [{ shape: 'wall', contact_material: 'ground' }], pose: { pos: [WALL_AT + 0.25, 1, 0] } };
  const world = carWorld(
    kart(PARKED, { pose: { pos: PARKED, rot: FACING_X }, sleep: false, dents: { items: DENTED } }),
    { seed: 5993, inputs: { ...vehicleInputs(), again: { kind: 'launch', targets: [CAR] }, mend: { kind: 'repair', targets: [CAR] } }, outputs: carOutputs },
    { shapes: { chassis: box(CHASSIS_HALF), wall: box([0.25, 1, 4]) }, bodies: { [WALL]: wall } },
  );
  return sceneOf({
    title: 'A car after three crashes and a repair', span: '6s', world,
    items: {
      ...stage([4.1, 1.75, 2.9], [0.8, 0.52, 0.12], 48, [-38, 12, 0]), ...carItems(PARKED, FACING_X),
      concrete_wall: { kind: 'mark.box@1', params: { size: [0.5, 2, 8] }, at: { pos: [WALL_AT + 0.25, 1, 0] }, material: 'concrete' },
    },
  });
}

export const HUNG = 600;
const POST: V3 = [-0.62, 0.6, 4.6];
const LEAN = Math.PI / 15;
const HINGE_IN_CAR: V3 = [SIDE + DOOR_STANDS_OUT, 0.05, DOOR_FRONT];
export function hungScene(): JsonObject {
  const post: JsonObject = { kind: 'static', shapes: [{ shape: 'post', contact_material: 'ground' }], pose: { pos: POST } };
  const door: JsonObject = {
    kind: 'dynamic', shapes: [{ shape: 'door', contact_material: 'shell' }], mass: 20, sleep: false,
    pose: { pos: [HINGE_IN_CAR[0], SETTLED_Y + HINGE_IN_CAR[1], HINGE_IN_CAR[2] - DOOR_LENGTH / 2] }, velocity: { linear: [0, 0, 10] },
  };
  const axis: V3 = [Math.sin(LEAN), Math.cos(LEAN), 0];
  const world = carWorld(
    kart(PARKED, { velocity: { linear: [0, 0, 10] }, sleep: false }),
    {
      seed: 5993,
      joints: {
        [HINGE]: {
          kind: 'hinge', a: CAR, b: DOOR, frame_a: { anchor: HINGE_IN_CAR, axis }, frame_b: { anchor: [0, 0, DOOR_LENGTH / 2], axis },
          limits: { min: 0, max: 0 }, latch: { torque: 400, opens: { min: -65, max: 0 } }, collide_connected: false,
        },
      },
      outputs: { ...carOutputs, door: { from: DOOR, read: 'pose', to: 'items/door/at' } },
    },
    { shapes: { chassis: box(CHASSIS_HALF), post: box([0.15, 0.6, 0.15]), door: box([0.025, 0.28, DOOR_LENGTH / 2]) }, bodies: { post, [DOOR]: door } },
  );
  const shifted = (points: Point[]): Point[] => points.map(([z, y]) => [z - DOOR_FRONT + DOOR_LENGTH / 2, y - HINGE_IN_CAR[1]]);
  return sceneOf({
    title: 'A car whose door hangs open after a crash', span: '6s', world,
    items: {
      ...stage([4.6, 2.2, -4.4], [1.45, 0.55, -0.55], 52, [-45, 60, 0]), ...carItems(PARKED, [0, 0, 0]),
      doorway: slab(DOOR_PANEL, SIDE + 0.004, SIDE - 0.05, 'hollow', { parent: 'body' }),
      door: { kind: 'group', at: { pos: [HINGE_IN_CAR[0], SETTLED_Y + HINGE_IN_CAR[1], HINGE_IN_CAR[2] - DOOR_LENGTH / 2] } },
      door_panel: slab(shifted(DOOR_PANEL), 0.025, -0.025, 'paint', { parent: 'door' }, [shifted(DOOR_WINDOW)]),
      door_handle: block([0.03, 0.03, 0.16], [0.035, 0.2, -0.36], 'trim', 'door'),
      concrete_post: { kind: 'mark.box@1', params: { size: [0.3, 1.2, 0.3] }, at: { pos: POST }, material: 'concrete' },
    },
  });
}
