import { DELAY, EVERY_STEP, WINDOW, WORLD, pieceDoc, rulesItem, rulesProgram, type JsonObject, type JsonValue, type NetFields, type Play, type Plays } from '../551/fixtures.ts';

export { DELAY, EVERY_STEP, WINDOW, WORLD, rulesProgram };
export type { JsonObject, JsonValue, Play, Plays };

export const BODIES = 4000;
export const ACTIVE = 200;
export const FIXED = 2000;
export const SLEEPERS = 1800;
export const STRUCK = 30;
export const DRIFTERS = 10;
export const IDLE = SLEEPERS - STRUCK - 2 * DRIFTERS - 1;
export const SPACING = 3;
export const SPIN_DEG_PER_S = 90;
export const PLATE_X = 3.25;
export const PLATE_SPEED = 12;
export const WALL_X = 5;
export const WALL_GAP = 1.05;
export const DRIFT_DAMPING = 2;

const pad = (k: number, n: number): string => String(k).padStart(n, '0');
export const spinnerIds = Array.from({ length: ACTIVE }, (_, k) => `spinner_${pad(k, 3)}`);
export const fixedIds = Array.from({ length: FIXED }, (_, k) => `fixed_${pad(k, 4)}`);
export const idleIds = Array.from({ length: IDLE }, (_, k) => `idle_${pad(k, 4)}`);
export const wallIds = Array.from({ length: STRUCK }, (_, k) => `wall_${pad(k, 2)}`);
export const drifterIds = (player: 1 | 2): string[] => Array.from({ length: DRIFTERS }, (_, k) => `drift_${player}_${k}`);
export const PLATE = 'plate';

const grid = (k: number, columns: number, origin: [number, number, number]): [number, number, number] =>
  [origin[0] + SPACING * (k % columns), origin[1], origin[2] + SPACING * Math.floor(k / columns)];

const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
const still = { linear: [0, 0, 0], angular: [0, 0, 0] };

export function yardWorld(): JsonObject {
  const bodies: Record<string, JsonObject> = {};
  spinnerIds.forEach((id, k) => {
    bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: grid(k, 20, [-30, 0, 40]) }, mass: 1, sleep: false, velocity: { linear: [0, 0, 0], angular: [0, SPIN_DEG_PER_S, 0] } };
  });
  fixedIds.forEach((id, k) => {
    bodies[id] = { kind: 'static', shapes: use('box'), pose: { pos: grid(k, 50, [-75, -40, -60]) } };
  });
  idleIds.forEach((id, k) => {
    bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: grid(k, 50, [-75, 40, -60]) }, mass: 1, velocity: still };
  });
  for (const player of [1, 2] as const) {
    drifterIds(player).forEach((id, k) => {
      bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: [-30 + SPACING * k, 0, player === 1 ? -40 : -50] }, mass: 1, velocity: still, damping: { linear: DRIFT_DAMPING, angular: 0 } };
    });
  }
  wallIds.forEach((id, k) => {
    bodies[id] = { kind: 'dynamic', shapes: use('box'), pose: { pos: [WALL_X, -2 * WALL_GAP + WALL_GAP * Math.floor(k / 6), -2.5 * WALL_GAP + WALL_GAP * (k % 6)] }, mass: 1, velocity: still };
  });
  bodies[PLATE] = { kind: 'dynamic', shapes: use('plate'), pose: { pos: [PLATE_X, 0, 0] }, mass: 10, velocity: still };
  const nudge = (player: 1 | 2): JsonObject => ({
    kind: 'launch', targets: drifterIds(player), on: { control: `paddle${player}`, each: 'entry' }, data: { linear: `vec3(0, paddle${player}, 0)` },
  });
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, 0, 0], seed: 4039, mode: 'dynamic',
    capacity: { bodies: BODIES, shapes: 2, joints: 0, contacts: 1024, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { box: { kind: 'box', half: [0.5, 0.5, 0.5] }, plate: { kind: 'box', half: [0.25, 3, 3.5] } },
    bodies,
    inputs: {
      fire: { kind: 'launch', targets: [PLATE], on: { control: 'serve', each: 'entry' }, from: 'pose', data: { 'from.pos': `vec3(${PLATE_X}, 0, 0)`, linear: `vec3(${PLATE_SPEED} * serve, 0, 0)` } },
      nudge_1: nudge(1),
      nudge_2: nudge(2),
    },
  };
}

const ulid = (k: number): string => `01JB4039${String(k).padStart(18, '0')}`;
export const DOC = { yard: ulid(1) } as const;

export function yardDoc(net: NetFields = {}, id: string = DOC.yard): JsonObject {
  return pieceDoc({ id, logic: [rulesItem(rulesProgram())], net, world: yardWorld(), title: 'A yard of 4,000 bodies' });
}

export const STEADY_FROM = 300;
export const QUIET_STEPS = 600;
export const quiet = (): Plays => ({ '1': [], '2': [] });

export const FIRE = 600;
export const LAUNCHED = FIRE + DELAY;
export const LATE = LAUNCHED + 1;
export const RAN = LATE + 7;
export const STRIKE_STEPS = 700;
export const strike = (): Plays => ({
  '1': [{ step: FIRE, control: 'serve', value: 1 }],
  '2': [{ step: LATE - DELAY, control: 'spin', value: 0.25 }],
});
export const strikeRelay = { seed: 4039, deliver: [{ player: 2, step: LATE, to: 1, at: RAN }] };

export const MATCH_STEPS = 3600;
export const HASH_INTERVAL = 60;
const NUDGES: Record<1 | 2, number[]> = { 1: [4, 0, -3, 6, 0, -6, 2], 2: [-5, 2, 0, 7, -2, 0, 3] };
export function busyMatch(steps = MATCH_STEPS): Plays {
  const out: Plays = { '1': [], '2': [] };
  for (const player of [1, 2] as const) {
    for (let k = 0, g = 20 + 15 * (player - 1); g + DELAY < steps; k++, g += 45) out[String(player)]!.push({ step: g, control: `paddle${player}`, value: NUDGES[player][k % NUDGES[player].length]! });
  }
  out['1']!.push({ step: 900, control: 'serve', value: 1 });
  for (let k = 0, g = 50; g + DELAY < steps; k++, g += 90) out['2']!.push({ step: g, control: 'spin', value: k % 2 === 0 ? 0.25 : -0.25 });
  for (const list of Object.values(out)) list.sort((a, b) => a.step - b.step);
  return out;
}
export const busyRelay = { seed: 4039, back: { up_to: WINDOW } };

export type Planted = 'physics_ring_skips_wake';
export const SKIPS_WAKE: Planted = 'physics_ring_skips_wake';
