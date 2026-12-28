import { DELAY, EVERY_STEP, WINDOW, WORLD, rulesProgram, type JsonObject, type Planted, type Plays } from '../4039/fixtures.ts';
import { pieceDoc, rulesItem, type NetFields } from '../551/fixtures.ts';

export { EVERY_STEP, WINDOW, WORLD };
export type { Planted };

const BODIES = 4000;
export const AWAKE = 200;
const RESTING = 3800;
export const STRUCK = 30;
const SPINNERS = AWAKE - 1;
const IDLE = RESTING - STRUCK;
const REST_COLUMNS = 65;
const REST_PITCH = 2;
const STACK_WIDE = 15;
const SPACING = 3;
const SPIN_DEG_PER_S = 90;
const HOVER_Y = 5;
const PLATE_X = 3.25;
const PLATE_Y = 1.05;
const PLATE_SPEED = 12;
const STACK_X = 5;

const pad = (k: number, n: number): string => String(k).padStart(n, '0');
const spinnerIds = Array.from({ length: SPINNERS }, (_, k) => `spinner_${pad(k, 3)}`);
const PLATE = 'plate';
export const awakeIds = [...spinnerIds, PLATE];
export const idleIds = Array.from({ length: IDLE }, (_, k) => `rest_${pad(k, 4)}`);
export const stackIds = Array.from({ length: STRUCK }, (_, k) => `stack_${pad(k, 2)}`);

const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
const still = { linear: [0, 0, 0], angular: [0, 0, 0] };

function floorWorld(): JsonObject {
  const bodies: Record<string, JsonObject> = {};
  bodies['floor'] = { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } };
  spinnerIds.forEach((id, k) => {
    bodies[id] = {
      kind: 'dynamic', shapes: use('box'), pose: { pos: [-30 + SPACING * (k % 20), HOVER_Y, 60 + SPACING * Math.floor(k / 20)] }, mass: 1, gravity_scale: 0, sleep: false,
      velocity: { linear: [0, 0, 0], angular: [0, SPIN_DEG_PER_S, 0] },
    };
  });
  idleIds.forEach((id, k) => {
    const x = -170 + REST_PITCH * (k % REST_COLUMNS);
    const z = -57 + REST_PITCH * Math.floor(k / REST_COLUMNS);
    bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: [x, 0.5, z] }, mass: 1, velocity: still };
  });
  stackIds.forEach((id, k) => {
    bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: [STACK_X, 0.5 + Math.floor(k / STACK_WIDE), -7 + (k % STACK_WIDE)] }, mass: 1, velocity: still };
  });
  bodies[PLATE] = { kind: 'dynamic', shapes: use('plate'), pose: { pos: [PLATE_X, PLATE_Y, 0] }, mass: 10, gravity_scale: 0, sleep: false, velocity: still };
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 5184, mode: 'dynamic',
    capacity: { bodies: BODIES + 1, shapes: 3, joints: 0, contacts: 16384, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [200, 0.5, 200] }, box: { kind: 'box', half: [0.5, 0.5, 0.5] }, plate: { kind: 'box', half: [0.25, 1, 8] } },
    bodies,
    inputs: {
      fire: { kind: 'launch', targets: [PLATE], on: { control: 'serve', each: 'entry' }, from: 'pose', data: { 'from.pos': `vec3(${PLATE_X}, ${PLATE_Y}, 0)`, linear: `vec3(${PLATE_SPEED} * serve, 0, 0)` } },
    },
  };
}

const ulid = (k: number): string => `01JB5184${String(k).padStart(18, '0')}`;
const DOC = { floor: ulid(1) } as const;

export function floorDoc(net: NetFields = {}, id: string = DOC.floor): JsonObject {
  return pieceDoc({ id, logic: [rulesItem(rulesProgram())], net, world: floorWorld(), title: 'A floor of 4,000 bodies at rest' });
}

export const STEADY_FROM = 300;
export const QUIET_STEPS = 600;
export const quiet = (): Plays => ({ '1': [], '2': [] });

const FIRE = 400;
const LAUNCHED = FIRE + DELAY;
export const LATE = LAUNCHED + 1;
export const RAN = LATE + 7;
export const STRIKE_STEPS = 500;
export const strike = (): Plays => ({
  '1': [{ step: FIRE, control: 'serve', value: 1 }],
  '2': [{ step: LATE - DELAY, control: 'spin', value: 0.25 }],
});
export const strikeRelay = { seed: 5184, deliver: [{ player: 2, step: LATE, to: 1, at: RAN }] };

export const SKIPS_ISLAND_EDGES = 'physics_ring_skips_woken_island_edges' as const;
