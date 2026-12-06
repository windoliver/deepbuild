import { world, type JsonObject } from '../2009/helpers.ts';

export type V3 = [number, number, number];
export interface Solid { half: V3; pos: V3; rot?: V3 }

const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid =>
  ({ half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

export const RAMP = {
  ramp_30: { angle: 30, length: 2, x: 5.2, z: 1.2 },
  ramp_50: { angle: 50, length: 1.4, x: 7.0, z: 1.2 },
} as const;
const THICK = 0.05;
function ramp(r: { angle: number; length: number; x: number; z: number }): Solid {
  const t = (r.angle * Math.PI) / 180;
  return { half: [r.length / 2, THICK, 0.6], pos: [r.x, (r.length / 2) * Math.sin(t), r.z], rot: [0, 0, r.angle] };
}
export function rampTop(name: keyof typeof RAMP, x: number): number {
  const r = RAMP[name];
  const t = (r.angle * Math.PI) / 180;
  return (r.length / 2) * Math.sin(t) + Math.tan(t) * (x - r.x) + THICK / Math.cos(t);
}

export const FLOOR = 'floor';
export const SOLIDS: Record<string, Solid> = {
  floor: slab(0, 12, -0.2, 0, 0, 12),
  wall_west: slab(4, 4.2, 0, 2, 0, 9),
  wall_east_north: slab(8, 8.2, 0, 2, 0, 9.5),
  wall_east_south: slab(8, 8.2, 0, 2, 11, 12),
  gap_west: slab(4.2, 5.8, 0, 2, 5, 5.2),
  gap_east: slab(6.3, 8, 0, 2, 5, 5.2),
  stair_low: slab(2.6, 3.2, 0, 0.3, 4, 8),
  stair_mid: slab(2.0, 2.6, 0, 0.6, 4, 8),
  platform: slab(0, 2.0, 0, 0.9, 4, 8),
  ledge: slab(6.6, 7.8, 0, 0.4, 6.0, 7.6),
  ramp_30: ramp(RAMP.ramp_30),
  ramp_50: ramp(RAMP.ramp_50),
  table: slab(4.6, 6.2, 1.2, 1.4, 2.2, 3.0),
};
export const SPLIT_FLOOR: Record<string, Solid> = {
  floor_a: slab(0, 6, -0.2, 0, 0, 6),
  floor_b: slab(6, 12, -0.2, 0, 0, 6),
  floor_c: slab(0, 6, -0.2, 0, 6, 12),
  floor_d: slab(6, 12, -0.2, 0, 6, 12),
};
export const PLUG = { plug: slab(8, 8.2, 0, 2, 9.5, 11) };
export const GATE = { x: [8.0, 8.2] as [number, number], z: [9.5, 11] as [number, number] };
export const GAP = { x: [5.8, 6.3] as [number, number], z: [5.0, 5.2] as [number, number], walls: ['gap_west', 'gap_east'] };
export const CRATE = 'crate';
export const CRATE_AT: V3 = [2.05, 0.25, 10.05];

export const CAPSULE = { radius: 0.3, height: 1.8 };
export const CLIMB = 0.35;
export const SLOPE = 45;
export const CELL = 0.1;
export const gridParams = (over: JsonObject = {}): JsonObject =>
  ({ form: 'grid', capsule: { ...CAPSULE }, climb: CLIMB, slope: SLOPE, cell: CELL, ...over });

export const START: V3 = [1.05, 0, 1.05];
export const GOALS: { name: string; at: V3 }[] = [
  { name: 'the first goal, in the middle room', at: [5.05, 0, 7.05] },
  { name: 'the second goal, on the stair\'s platform', at: [1.05, 0.9, 6.05] },
  { name: 'the third goal, in the east room behind the gate', at: [10.05, 0, 2.05] },
];
export const THIRD = GOALS[2]!.at;
export const ACROSS_GAP = { south: [6.05, 0, 6.55] as V3, north: [6.05, 0, 3.85] as V3 };
export const OFF_GRAPH: V3 = [4.1, 0, 5.05];

export interface LevelOptions { solids?: Record<string, Solid>; order?: 'authored' | 'reverse'; crate?: V3; extra?: JsonObject }
export function level(o: LevelOptions = {}): JsonObject {
  const solids = o.solids ?? SOLIDS;
  const ids = o.order === 'reverse' ? Object.keys(solids).sort().reverse() : Object.keys(solids);
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const id of ids) {
    const s = solids[id]!;
    shapes[id] = { kind: 'box', half: [...s.half] };
    bodies[id] = { kind: 'static', shapes: [{ shape: id }], pose: s.rot ? { pos: [...s.pos], rot: [...s.rot] } : { pos: [...s.pos] } };
  }
  shapes[CRATE] = { kind: 'box', half: [0.25, 0.25, 0.25] };
  bodies[CRATE] = { kind: 'dynamic', mass: 20, shapes: [{ shape: CRATE }], pose: { pos: [...(o.crate ?? CRATE_AT)] } };
  return world({ capacity: { bodies: 64, shapes: 64, joints: 0, contacts: 256, particles: 0 }, shapes, bodies, ...(o.extra ?? {}) });
}
export const walled = (): JsonObject => level({ solids: { ...SOLIDS, ...PLUG } });
export const movedWall = (): JsonObject => level({ solids: { ...SOLIDS, wall_west: { ...SOLIDS['wall_west']!, pos: [4.1, 1, 4.0] } } });
export const splitFloor = (): JsonObject => {
  const { floor: _floor, ...rest } = SOLIDS;
  return level({ solids: { ...SPLIT_FLOOR, ...rest } });
};

export function withWalker(w: JsonObject, step: number): JsonObject {
  const shapes = { ...(w['shapes'] as JsonObject), walker_capsule: { kind: 'capsule', half_height: 0.6, radius: 0.25 } };
  const bodies = {
    ...(w['bodies'] as JsonObject),
    walker: { kind: 'character', shapes: [{ shape: 'walker_capsule' }], pose: { pos: [1.05, 0.86, 1.05] }, character: { slope_limit: 45, step: { height: step }, offset: 0.01 } },
  };
  return { ...w, shapes, bodies };
}

export interface Pillars { solids: Record<string, Solid>; count: number }
export function pillars(): Pillars {
  const solids: Record<string, Solid> = { floor: slab(0, 50, -0.2, 0, 0, 50) };
  for (let i = 0; i < 1999; i++) {
    const col = i % 45;
    const row = Math.floor(i / 45);
    const x = 0.8 + col * 1.1;
    const z = 0.8 + row * 1.1;
    const top = i % 3 === 0 ? 0.2 : 2;
    solids[`p${String(i).padStart(4, '0')}`] = slab(x - 0.1, x + 0.1, 0, top, z - 0.1, z + 0.1);
  }
  return { solids, count: Object.keys(solids).length };
}
export function bigLevel(): JsonObject {
  const { solids } = pillars();
  const shapes: JsonObject = {};
  const bodies: JsonObject = {};
  for (const [id, s] of Object.entries(solids)) {
    shapes[id] = { kind: 'box', half: [...s.half] };
    bodies[id] = { kind: 'static', shapes: [{ shape: id }], pose: { pos: [...s.pos] } };
  }
  return world({ capacity: { bodies: 4096, shapes: 4096, joints: 0, contacts: 4096, particles: 0 }, shapes, bodies });
}

export const FACES = {
  height: '0.5 * max(0, position.x - 2) + max(0, -position.z - 2)',
  bump: ' + 0.25 * max(0, 1 - abs(position.x + 5) - abs(position.z - 5))',
  size: [16, 16] as [number, number],
};
export const plate = (height: string, size: [number, number]): JsonObject =>
  ({ kind: 'plate@1', params: { terrain: { height, size: [...size], spacing: 1, tile: Math.max(...size), lod_levels: 1 } } });
export const facesPlate = (bumped = false): JsonObject => plate(`${FACES.height}${bumped ? FACES.bump : ''}`, FACES.size);
export const facesParams = (): JsonObject => ({ form: 'grid', capsule: { radius: 0.3, height: 1.8 }, climb: 0.6, slope: 35, cell: 1 });
export const facesHeight = (x: number, z: number): number => 0.5 * Math.max(0, x - 2) + Math.max(0, -z - 2);

const TAN40 = Math.tan((40 * Math.PI) / 180);
const TAN20 = Math.tan((20 * Math.PI) / 180);
export const LAND = {
  ridgeX: 30, ridgeTop: 8, passZ: 40, passHalf: 6, passTop: 3, lakeR: 20, lakeDepth: 3,
  height: [
    '-3 * max(0, 1 - (position.x * position.x + position.z * position.z) / 400)',
    `max(0, 8 - ${TAN40.toFixed(7)} * abs(position.x - 30)) * (1 - max(0, sign(6 - abs(position.z - 40))))`,
    `max(0, 3 - ${TAN20.toFixed(7)} * abs(position.x - 30)) * max(0, sign(6 - abs(position.z - 40)))`,
  ].join(' + '),
};
export function landHeight(x: number, z: number): number {
  const lake = -3 * Math.max(0, 1 - (x * x + z * z) / 400);
  const inPass = Math.abs(z - 40) < 6 ? 1 : 0;
  return lake + Math.max(0, 8 - TAN40 * Math.abs(x - 30)) * (1 - inPass) + Math.max(0, 3 - TAN20 * Math.abs(x - 30)) * inPass;
}
export const landPlate = (): JsonObject => plate(LAND.height, [128, 128]);
export const CLASSES = [
  { name: 'land', slope: 27, climb: 0.6, depth: [-100, 0.5], slope_cost: 1 },
  { name: 'all_terrain', slope: 54, climb: 1.0, depth: [-100, 0.5], slope_cost: 1 },
  { name: 'hover', slope: 27, climb: 0.6, depth: [-100, 100], slope_cost: 1 },
  { name: 'ship', slope: 27, climb: 0.6, depth: [2, 100], slope_cost: 1 },
] as const;
export type ClassName = (typeof CLASSES)[number]['name'];
export const classParams = (): JsonObject =>
  ({ form: 'grid', capsule: { radius: 0.5, height: 2 }, climb: 1.0, slope: 54, cell: 1, water: { level: 0 }, classes: CLASSES.map((c) => ({ ...c, depth: [...c.depth] })) });
export const onLand = (x: number, z: number): V3 => [x, landHeight(x, z), z];
export const WEST = onLand(-49.5, 0.5);
export const EAST = onLand(49.5, 0.5);
export const LAKE_CENTRE = onLand(0.5, 0.5);
export const SHIP = { from: onLand(-4.5, 0.5), to: onLand(4.5, 0.5) };
export const SHORES = { west: onLand(-25.5, 0.5), east: onLand(25.5, 0.5) };
