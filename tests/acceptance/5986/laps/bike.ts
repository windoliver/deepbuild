export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

export const G = 9.81;
export const STEP_RATE = 120;
export const BIKE = 'kart';
export const FRONT = 'front';
export const REAR = 'rear';
export const BIKE_MASS = 200;
export const BIKE_BASE = 1.4;
export const CENTRE_HEIGHT = 0.9;
export const WHEEL_RADIUS = 0.3;
const SPRING_REST = 0.3;
const SPRING_HZ = 3;
const SAG = G / (2 * Math.PI * SPRING_HZ) ** 2;
const MOUNT_Y = SPRING_REST + WHEEL_RADIUS - SAG - CENTRE_HEIGHT;
export const CHASSIS_HALF: V3 = [0.1, 0.25, 0.5];
const INERTIA: V3 = [24, 20, 12];
export const LEAN_MAX = 45;
export const BALANCE: JsonObject = { speed: 2, stand: true, lean_max: LEAN_MAX };
export const NO_STAND: JsonObject = { ...BALANCE, stand: false };
export const HELD_UPRIGHT: JsonObject = { angular: [true, false, true] };

const wheel = (z: number, does: JsonObject, more: JsonObject = {}): JsonObject => ({
  at: [0, MOUNT_Y, z], radius: WHEEL_RADIUS, suspension: { rest: SPRING_REST, travel: 0.2, hz: SPRING_HZ, damping_ratio: 0.3 }, grip: 1, ...does, ...more,
});

export interface BikeOf { pos?: V3; rot?: V3; speed?: number; balance?: JsonObject; locks?: JsonObject; tyre?: JsonObject; wheels?: JsonObject; front?: JsonObject; rear?: JsonObject }
export function bikeBody(o: BikeOf): JsonObject {
  const tyre: JsonObject = o.tyre ? { tyre: o.tyre } : {};
  return {
    kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], mass: BIKE_MASS, inertia: INERTIA, sleep: false,
    pose: { pos: o.pos ?? [0, CENTRE_HEIGHT, 0], ...(o.rot ? { rot: o.rot } : {}) },
    ...(o.speed ? { velocity: { linear: [0, 0, o.speed] } } : {}),
    ...(o.locks ? { locks: o.locks } : {}),
    vehicle: {
      wheels: {
        [FRONT]: wheel(BIKE_BASE / 2, { steers: true }, { ...tyre, ...o.front }),
        [REAR]: wheel(-BIKE_BASE / 2, { drives: true }, { ...tyre, ...o.rear }),
        ...o.wheels,
      },
      steer_max: 35,
      ...(o.balance ? { balance: o.balance } : {}),
    },
  };
}

export const thirdWheel = (): JsonObject => wheel(0, {});

export function flatWorld(body: JsonObject, more: JsonObject = {}): JsonObject {
  const input = (kind: string): JsonObject => ({ kind, targets: [BIKE] });
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: STEP_RATE, substeps: 4, gravity: [0, -G, 0], seed: 5986, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 }, checkpoint: { every: 60 },
    contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 }, shell: { friction: 0.3, restitution: 0, density: 100 } },
    shapes: { floor: { kind: 'box', half: [200, 0.5, 200] }, chassis: { kind: 'box', half: CHASSIS_HALF } },
    bodies: { floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [0, -0.5, 0] } }, [BIKE]: body },
    inputs: { drive: input('drive'), steer: input('steer'), brake: input('brake') },
    ...more,
  };
}

export const entry = (step: number, kind: string, data: JsonObject): JsonObject => ({ step, kind, target: BIKE, data });

const RIDE: JsonObject[] = [entry(0, 'drive', { force: 400 }), entry(120, 'steer', { angle: 3 }), entry(300, 'steer', { angle: -2 }), entry(420, 'drive', { force: 0 }), entry(420, 'brake', { force: 500 })];
export interface PlainWorld { name: string; world: JsonObject; track: JsonObject[]; steps: number }
export const PLAIN_TWO_WHEELERS: PlainWorld[] = [
  { name: 'two-wheels', world: flatWorld(bikeBody({ speed: 6 })), track: RIDE, steps: 600 },
  { name: 'two-wheels-held-by-locks', world: flatWorld(bikeBody({ speed: 6, locks: HELD_UPRIGHT })), track: RIDE, steps: 600 },
  { name: 'two-wheels-with-tyres', world: flatWorld(bikeBody({ speed: 6, locks: HELD_UPRIGHT, tyre: { slide: 0.8 } })), track: RIDE, steps: 600 },
];
