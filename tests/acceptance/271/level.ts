import { world, type JsonObject } from '../2009/helpers.ts';

export type V3 = [number, number, number];
export interface Solid { half: V3; pos: V3; kind?: 'box' | 'sphere' }
export interface Footprint { x: [number, number]; z: [number, number]; top: number }

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });
export const footprintOf = (s: Solid): Footprint =>
  ({ x: [s.pos[0] - s.half[0], s.pos[0] + s.half[0]], z: [s.pos[2] - s.half[2], s.pos[2] + s.half[2]], top: s.pos[1] + s.half[1] });

export function worldOf(solids: Record<string, Solid>): JsonObject {
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const [id, s] of Object.entries(solids)) {
    shapes[id] = s.kind === 'sphere' ? { kind: 'sphere', radius: s.half[0] } : { kind: 'box', half: [...s.half] };
    bodies[id] = { kind: 'static', shapes: [{ shape: id }], pose: { pos: [...s.pos] } };
  }
  return world({ capacity: { bodies: 64, shapes: 64, joints: 0, contacts: 256, particles: 0 }, shapes, bodies });
}

export const CAPSULE = { radius: 0.38, height: 1.45 };
export const CLIMB = 0.35;
export const CELL = 0.25;
export const JUMP_RISE = 1.25;
export const DROP_FALL = 3.4;
export const WALL_RISE: [number, number] = [1.3, 5.5];
export const WALL_REACH = CAPSULE.radius + 0.5;

export const gridParams = (over: JsonObject = {}): JsonObject =>
  ({ form: 'grid', capsule: { ...CAPSULE }, climb: CLIMB, cell: CELL, ...over });
export const hopLinks = (over: JsonObject = {}): JsonObject => ({ jump: { rise: JUMP_RISE }, drop: { fall: DROP_FALL }, ...over });
export const linkParams = (over: JsonObject = {}): JsonObject => gridParams({ links: hopLinks(over) });

export const BLOCKS: Record<string, Solid> = {
  floor: slab(0, 15, -0.2, 0, 0, 8),
  block_1: slab(2, 4.5, 0, 1.0, 2, 6),
  block_15: slab(6.25, 8.75, 0, 1.5, 2, 6),
  block_4: slab(11, 13.5, 0, 4.0, 2, 6),
};
export const threeBlocks = (): JsonObject => worldOf(BLOCKS);
export const BLOCK_NAMES = { block_1: 'the 1.0 m block', block_15: 'the 1.5 m block', block_4: 'the 4.0 m block' } as const;
export type BlockId = keyof typeof BLOCK_NAMES;
export const ROW = 4.125;
export const ON_FLOOR: V3 = [0.875, 0, ROW];
export const ON_BLOCK_1: V3 = [3.125, 1.0, ROW];
export const ON_BLOCK_15: V3 = [7.625, 1.5, ROW];
export const FOOT_OF_15: V3 = [5.625, 0, ROW];
export const BLOCK_1_EDGE_TOP: V3 = [3.875, 1.0, ROW];
export const BLOCK_1_INNER_TOP: V3 = [3.625, 1.0, ROW];
export const BLOCK_15_EDGE_TOP: V3 = [6.875, 1.5, ROW];

export const LEDGE: Record<string, Solid> = {
  floor: slab(0, 10, -0.2, 0, 0, 8),
  ledge: slab(0, 4, 0, 2, 0, 8),
  slab: slab(4, 6, 1.7, 1.8, 0, 4),
};
export const ledgeLevel = (): JsonObject => worldOf(LEDGE);
export const UNDER_SLAB = { x: [4, 6] as [number, number], z: [0, 4] as [number, number] };
export const OTHER_HALF = { z: [4, 8] as [number, number] };

export const WALLS: Record<string, Solid> = {
  floor: slab(0, 20, -0.2, 0, 0, 8),
  box_3: slab(2, 4.5, 0, 3, 2, 6),
  box_6: slab(8, 10.5, 0, 6, 2, 6),
  box_3_unnamed: slab(14, 16.5, 0, 3, 2, 6),
};
export const WALL_ON = ['box_6', 'box_3'];
export const BOX_3_INDEX = WALL_ON.indexOf('box_3');
export const wallLevel = (): JsonObject => worldOf(WALLS);
export const wallParams = (): JsonObject => linkParams({ wall: { on: [...WALL_ON], rise: [...WALL_RISE] } });
export const FACE_PLUS_X = 0;
export const FACE_PLUS_Y = 2;
export const WALL_START: V3 = [6.625, 0, ROW];
export const WALL_GOAL: V3 = [3.125, 3, ROW];
export const WALL_FOOT: V3 = [5.125, 0, ROW];
export const WALL_TOP: V3 = [3.875, 3, ROW];
export const WALL_FAR: V3 = [6.125, 0, ROW];
export const SPHERE = 'ball';
export const sphereLevel = (): JsonObject => worldOf({ floor: WALLS['floor']!, box_3: WALLS['box_3']!, [SPHERE]: { kind: 'sphere', half: [1, 1, 1], pos: [10, 1, 4] } });
export const sphereParams = (): JsonObject => linkParams({ wall: { on: ['box_3', SPHERE], rise: [...WALL_RISE] } });

export const STEP_LEVEL: Record<string, Solid> = {
  floor: slab(0, 12, -0.2, 0, 0, 12),
  step: slab(6, 12, 0, 0.3, 0, 12),
};
export const stepLevel = (): JsonObject => worldOf(STEP_LEVEL);

export const PIT: Record<string, Solid> = {
  floor_a: slab(0, 6, -0.2, 0, 0, 6),
  pit_bottom: slab(6, 9.5, -4.2, -4, 0, 6),
  floor_b: slab(9.5, 15.5, -0.2, 0, 0, 6),
};
export const pitLevel = (): JsonObject => worldOf(PIT);
export const ARC = { speed: 3, height: 1 };
export const pitParams = (airJumps: number): JsonObject =>
  gridParams({ links: { jump: { rise: JUMP_RISE, arc: { ...ARC, air_jumps: airJumps } }, drop: { fall: DROP_FALL } } });
export const ON_A: V3 = [3.125, 0, 3.125];
export const ON_B: V3 = [12.125, 0, 3.125];
