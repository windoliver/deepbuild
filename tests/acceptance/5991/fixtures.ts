import type { JsonObject, V3 } from './helpers.ts';
import { scene } from './helpers.ts';

export const ROAD = 'roads';
export const GROUND = 'ground';
export const HALF_ROAD = 3.5;
export const KERB = { height: 0.15, width: 0.3 };
export const PAVEMENT = 2;
export const CORNER = 4;
export const SKIN = 0.05;
export const SIDE_SLOPE = Math.tan((33 * Math.PI) / 180);

export interface Line { curve: string; width?: number; lanes?: number; kind?: 'street' | 'path' }
export const curve = (points: readonly V3[], more: JsonObject = {}): JsonObject => ({ kind: 'curve@1', params: { points: points.map((p) => [...p]), ...more } });
export const road = (lines: readonly Line[], more: JsonObject = {}): JsonObject => ({ kind: 'road@1', params: { lines: lines.map((l) => ({ ...l })), ...more } });
export const plate = (terrain: JsonObject, meets: boolean, at: V3 = [0, 0, 0]): JsonObject =>
  ({ kind: 'plate@1', params: { terrain, ...(meets ? { meets: { roads: [ROAD] } } : {}) }, at: { pos: [...at] } });

export const STRAIGHT = 60;
export const BEND = 40;
export const BANK = 6;
export const GRADE = 0.06;
const TURN = (BEND * Math.PI) / 2;
const LENGTH = 2 * STRAIGHT + TURN;
export const BEND_LINE = 'pass';
export function bendPoint(s: number): V3 {
  const y = -5.5 + GRADE * s;
  if (s <= STRAIGHT) return [-80 + s, y, -20];
  if (s >= STRAIGHT + TURN) return [20, y, 20 + (s - STRAIGHT - TURN)];
  const a = (s - STRAIGHT) / BEND;
  return [-20 + BEND * Math.sin(a), y, 20 - BEND * Math.cos(a)];
}
const evenly = (from: number, to: number, count: number): number[] => Array.from({ length: count }, (_, k) => from + ((to - from) * k) / (count - 1));
const over = (from: number, to: number): string => `smoothstep(${from / LENGTH}, ${to / LENGTH}, u)`;
const bankOver = `${BANK} * ${over(35, 55)} * (1 - ${over(LENGTH - 55, LENGTH - 35)})`;
export const bendItems = (): Record<string, JsonObject> => ({
  [BEND_LINE]: curve([...evenly(0, STRAIGHT, 13), ...evenly(STRAIGHT, STRAIGHT + TURN, 17).slice(1), ...evenly(STRAIGHT + TURN, LENGTH, 13).slice(1)].map(bendPoint), { mode: 'catmull_rom' }),
  [ROAD]: road([{ curve: BEND_LINE, lanes: 2 }], { bank: bankOver }),
});
export const SECTIONS: { u: number; banked: boolean }[] = [
  ...evenly(2, 34, 13).map((s) => ({ u: s / LENGTH, banked: false })),
  ...evenly(STRAIGHT + 3, STRAIGHT + TURN - 3, 25).map((s) => ({ u: s / LENGTH, banked: true })),
  ...evenly(LENGTH - 34, LENGTH - 2, 12).map((s) => ({ u: s / LENGTH, banked: false })),
];

export const HILLS = { size: 1000, spacing: 1, height: '20 * noise(vec2(position.x * 0.02, position.z * 0.02))' };
export const hills = (meets: boolean): JsonObject => scene('The pass over the hills', {
  ...bendItems(), [GROUND]: plate({ height: HILLS.height, size: [HILLS.size, HILLS.size], spacing: HILLS.spacing, tile: 100, lod_levels: 1 }, meets),
});

export const ARM = 40;
const arm = (x: number, z: number): JsonObject => curve([[ARM * x, 0, ARM * z], [(ARM / 2) * x, 0, (ARM / 2) * z], [0, 0, 0]]);
export const fourWay = (more: JsonObject = {}): Record<string, JsonObject> => ({
  east: arm(1, 0), south: arm(0, 1), west: arm(-1, 0), north: arm(0, -1),
  [ROAD]: road([{ curve: 'east' }, { curve: 'south' }, { curve: 'west' }, { curve: 'north' }], more),
});
export const tee = (): Record<string, JsonObject> => ({
  through: curve([[-ARM, 0, 0], [0, 0, 0], [ARM, 0, 0]]), south: arm(0, 1),
  [ROAD]: road([{ curve: 'through' }, { curve: 'south' }]),
});

export const BLOCK = 60;
export interface Street { id: string; from: V3; to: V3 }
export const STREETS: Street[] = [
  ...[0, 1, 2].flatMap((r) => [0, 1].map((c): Street => ({ id: `across_${r}${c}`, from: [c * BLOCK, 0, r * BLOCK], to: [(c + 1) * BLOCK, 0, r * BLOCK] }))),
  ...[0, 1, 2].flatMap((c) => [0, 1].map((r): Street => ({ id: `down_${c}${r}`, from: [c * BLOCK, 0, r * BLOCK], to: [c * BLOCK, 0, (r + 1) * BLOCK] }))),
];
export const CROSSED = ['across_00', 'across_10', 'across_11', 'across_21', 'down_10', 'down_11'];
export const CROSSING_WIDTH = 4;
export const gridItems = (crossings: boolean): Record<string, JsonObject> => ({
  ...Object.fromEntries(STREETS.map((s) => [s.id, curve([s.from, s.to], { mode: 'linear' })])),
  [ROAD]: road(STREETS.map((s) => ({ curve: s.id })), { crossings: crossings ? CROSSED.map((id) => ({ line: STREETS.findIndex((s) => s.id === id), at: 0.5, width: CROSSING_WIDTH })) : [] }),
});

export const UNTAGGED = ['road_c', 'road_g', 'road_j'];
export const TAGGED: Line[] = 'abcdefghijkl'.split('').map((letter, k): Line => {
  const id = `road_${letter}`;
  return { curve: id, kind: k % 4 === 1 ? 'path' : 'street', ...(UNTAGGED.includes(id) ? {} : { width: 5 + (k % 3) }) };
});
export const realRoads = (): JsonObject => scene('Roads from a survey', {
  ...Object.fromEntries(TAGGED.map((l, k) => [l.curve, curve([[0, 0, 30 * k], [50, 0, 30 * k]], { mode: 'linear' })])),
  [ROAD]: road(TAGGED),
}, { depicts: 'real' });

export const LONG = 'trunk_road';
export const SEGMENTS = 12;
export const PLATES = 6;
export const PLATE_SIDE = 4000;
export const LONG_FROM = 20;
export const POINT_STEP = 498;
export const LONG_TO = LONG_FROM + 48 * POINT_STEP;
export const MOVED = 18;
export const plateId = (k: number): string => `land_${k + 1}`;
export const longRoad = (moved: boolean): JsonObject => scene('A long road over six plates', {
  [LONG]: curve(Array.from({ length: 49 }, (_, k): V3 => [LONG_FROM + POINT_STEP * k, 1, 20 * Math.sin(0.7 * k) + (moved && k === MOVED ? 5 : 0)])),
  [ROAD]: road([{ curve: LONG }]),
  ...Object.fromEntries(Array.from({ length: PLATES }, (_, k) => [plateId(k), plate({ height: 0, size: [PLATE_SIDE, PLATE_SIDE], spacing: 16, tile: 400, lod_levels: 1 }, true, [PLATE_SIDE * (k + 0.5), 0, 0])])),
});
