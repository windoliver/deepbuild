import { world, type JsonObject } from '../2009/helpers.ts';
import { CAPSULE, CELL, CLIMB, type V3 } from '../271/level.ts';

export type { V3 };
export type Quat = [number, number, number, number];
type SolidKind = 'box' | 'sphere' | 'capsule' | 'cylinder' | 'mesh';
export interface Solid { kind?: SolidKind; half: V3; pos: V3; rot?: Quat }
interface Box { min: V3; max: V3 }

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

function shapeOf(s: Solid): JsonObject {
  const kind = s.kind ?? 'box';
  if (kind === 'box') return { kind, half: [...s.half] };
  if (kind === 'sphere') return { kind, radius: s.half[0] };
  if (kind === 'mesh') {
    const [x, y, z] = s.half;
    return { kind, vertices: [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [0, y, 0]], triangles: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [0, 2, 1], [0, 3, 2]] };
  }
  return { kind, half_height: s.half[0], radius: s.half[1] };
}

export function worldOf(solids: Record<string, Solid>): JsonObject {
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const [id, s] of Object.entries(solids)) {
    shapes[id] = shapeOf(s);
    bodies[id] = { kind: 'static', shapes: [{ shape: id }], pose: { pos: [...s.pos], ...(s.rot ? { rot: [...s.rot] } : {}) } };
  }
  return world({ capacity: { bodies: 64, shapes: 64, joints: 0, contacts: 256, particles: 0 }, shapes, bodies });
}

export const gridParams = (over: JsonObject = {}): JsonObject => ({ form: 'grid', capsule: { ...CAPSULE }, climb: CLIMB, cell: CELL, ...over });

export const DROP_FALL = 3.4;
export const NEAR_DROP = 1.2;
export const DROP_TAG = 'drop_edge';
export const PIER = { x: [10, 14] as [number, number], z: [4, 24] as [number, number], top: 0 };
export const PIER_LEVEL: Record<string, Solid> = {
  pier: slab(10, 14, -0.5, 0, 4, 24),
  end_south: slab(6, 18, -5, 0, 0, 4),
  end_north: slab(6, 18, -5, 0, 24, 28),
  floor_west: slab(0, 12, -2.2, -2, 4, 24),
  floor_east: slab(12, 24, -5.2, -5, 4, 24),
};
export const pierLevel = (): JsonObject => worldOf(PIER_LEVEL);
export const pierParams = (over: JsonObject = {}): JsonObject =>
  gridParams({ links: { drop: { fall: DROP_FALL } }, tags: { [DROP_TAG]: { near_drop: NEAR_DROP } }, ...over });

export const SPAWN_TAG = 'spawn';
export const SPAWN_BOX: Box = { min: [4, 0, 4], max: [8, 1, 8] };
export const DECK = { x: [6, 12] as [number, number], z: [0, 12] as [number, number], top: 2 };
export const PATCH_LEVEL: Record<string, Solid> = {
  floor: slab(0, 12, -0.2, 0, 0, 12),
  deck: slab(6, 12, 1.8, 2, 0, 12),
};
export const patchLevel = (): JsonObject => worldOf(PATCH_LEVEL);
export const spawnTags = (): JsonObject => ({ [SPAWN_TAG]: { inside: [{ min: [...SPAWN_BOX.min], max: [...SPAWN_BOX.max] }] } });
export const patchParams = (over: JsonObject = {}): JsonObject => gridParams({ tags: spawnTags(), ...over });
export const tooManyTags = (): JsonObject =>
  Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`t${String(i).padStart(2, '0')}`, { near_drop: 1 }]));
export const THIRTY_THIRD = 't32';

export const KINDS_LEVEL: Record<string, Solid> = {
  floor: slab(0, 12, -0.2, 0, 0, 12),
  turned_box: { half: [0.5, 0.75, 1.25], pos: [3, 0.75, 3], rot: [0, 0.6, 0, 0.8] },
  ball: { kind: 'sphere', half: [0.75, 0.75, 0.75], pos: [8.5, 0.75, 3] },
  pill: { kind: 'capsule', half: [0.5, 0.4, 0], pos: [3, 0.9, 9] },
  drum: { kind: 'cylinder', half: [0.6, 0.5, 0], pos: [8.5, 0.6, 9] },
};
export const kindsLevel = (): JsonObject => worldOf(KINDS_LEVEL);
export const MESH_ID = 'rock';
export const meshLevel = (): JsonObject => worldOf({ floor: KINDS_LEVEL['floor']!, [MESH_ID]: { kind: 'mesh', half: [1, 1, 1], pos: [6, 0, 6] } });

export const BOX_LEVEL: Record<string, Solid> = {
  crate_a: slab(4, 5, 0, 1, 6, 7),
  crate_b: slab(8, 9, 0, 1, 6, 7),
  floor: slab(0, 12, -0.2, 0, 0, 12),
};
export const MOVED_BOX = 'crate_a';
export const boxLevel = (): JsonObject => worldOf(BOX_LEVEL);
export const boxMovedLevel = (): JsonObject => {
  const c = BOX_LEVEL[MOVED_BOX]!;
  return worldOf({ ...BOX_LEVEL, [MOVED_BOX]: { ...c, pos: [c.pos[0] + 1, c.pos[1], c.pos[2]] } });
};
export const boxParams = (): JsonObject => gridParams({ shapes: true });
export const BOX_START: V3 = [1.125, 0, 1.125];
export const BOX_GOAL: V3 = [10.875, 0, 10.875];
export const LOGIC_ID = 'level_bot';
