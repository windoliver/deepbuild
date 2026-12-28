import { packGlb, type Json, type V3 } from '../936-redraft-b/gltf.ts';

export type Triangle = [V3, V3, V3];
export interface Part { name: string; at: V3; triangles: Triangle[]; material: number }

export const ASSET = 'hatchback';
export const HEIGHT = 1.375;
export const RADIUS = 0.34375;
const HALF_WIDTH = 0.09375;
const CLEARANCE = 0.25;
export const HUBS: Record<string, V3> = {
  wheel_fl: [0.75, RADIUS, 1.25],
  wheel_fr: [-0.75, RADIUS, 1.25],
  wheel_rl: [0.75, RADIUS, -1.25],
  wheel_rr: [-0.75, RADIUS, -1.25],
};
export const WHEELS = Object.keys(HUBS);
export const FIRST_WHEEL = 'wheel_fl';
export const OFF_CENTRE_WHEEL = 'wheel_rr';
export const PIVOT_OFFSET = 0.03;
export const DOOR_DROP = 0.01;
export const ROOF_DIP = 0.0625;
export const DOOR = { flank: 0.625, face: 0.65625, y: [0.375, 0.75], z: [-0.5, 0.5] } as const;
export const RECIPE = { class: 'vehicle', wheels: WHEELS.length, prompt: 'a small two-door hatchback', height: HEIGHT, budget: 'vehicle', asymmetric: ['exhaust'] };

const MATERIALS: [string, number[], number][] = [
  ['paint', [0.55, 0.08, 0.07, 1], 0.35],
  ['tyre', [0.05, 0.05, 0.05, 1], 0.9],
  ['window', [0.1, 0.14, 0.17, 1], 0.1],
  ['lamp', [0.95, 0.93, 0.85, 1], 0.2],
  ['steel', [0.5, 0.5, 0.52, 1], 0.4],
];
const [PAINT, TYRE, WINDOW, LAMP, STEEL] = [0, 1, 2, 3, 4];

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normal = ([a, b, c]: Triangle): V3 => cross(minus(b, a), minus(c, a));
const f32 = (p: V3): V3 => [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];
const reversed = ([a, b, c]: Triangle): Triangle => [a, c, b];
const mirrored = (triangles: Triangle[]): Triangle[] => triangles.map((t) => reversed(t.map(([x, y, z]) => [-x, y, z]) as Triangle));
const moved = (triangles: Triangle[], by: V3): Triangle[] => triangles.map((t) => t.map((p) => [p[0] + by[0], p[1] + by[1], p[2] + by[2]]) as Triangle);

type Cell = (row: number, column: number) => boolean;
function grid(rows: number, columns: number, at: (row: number, column: number) => V3, open: Cell = () => false): Triangle[] {
  const out: Triangle[] = [];
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < columns; j += 1) {
    if (open(i, j)) continue;
    const [a, b, c, d] = [f32(at(i, j)), f32(at(i, j + 1)), f32(at(i + 1, j + 1)), f32(at(i + 1, j))];
    out.push([a, b, c], [a, c, d]);
  }
  return out.filter((t) => Math.hypot(...normal(t)) > 0);
}
function panel(outward: V3, ...from: Parameters<typeof grid>): Triangle[] {
  const flat = grid(...from);
  return dot(normal(flat[0]!), outward) > 0 ? flat : flat.map(reversed);
}

const CELL = 1 / 8;
const LEVELS = [CLEARANCE, 0.375, 0.5, 0.625, 0.75];
const DECK = 0.875;
const along = (j: number): number => j * CELL - 2;
const deckAt = (z: number): number => DECK - Math.max(0, Math.abs(z) - 1) * CELL;

export interface BodyShape { doorDrop?: number; roofDip?: number }

function halfBody({ doorDrop = 0, roofDip = 0 }: BodyShape): Triangle[] {
  const inDoor = (z: number): boolean => Math.abs(z) <= DOOR.z[1];
  const flankY = (row: number, z: number): number => (row === 5 ? deckAt(z) : LEVELS[row]! - (row > 0 && inDoor(z) ? doorDrop : 0));
  const doorZ = (j: number): number => j * CELL + DOOR.z[0];
  const doorX = (k: number): number => (k === 0 ? DOOR.flank : DOOR.face);
  const cabinY = (row: number, j: number): number => DECK + row * CELL - (row === 4 && j % 2 === 1 ? roofDip : 0);
  const cabinX = (y: number): number => 0.5 - (y - DECK) / 8;
  const cabinZ = (row: number, j: number): number => ((j - 7) / 7) * (DECK - row / 16);
  return [
    ...panel([0, -1, 0], 5, 32, (i, j) => [i * CELL, CLEARANCE, along(j)]),
    ...panel([0, 1, 0], 5, 32, (i, j) => [i * CELL, deckAt(along(j)), along(j)], (i, j) => i < 4 && j >= 9 && j < 23),
    ...panel([1, 0, 0], 5, 32, (r, j) => [DOOR.flank, flankY(r, along(j)), along(j)], (r, j) => r > 0 && r < 4 && j >= 12 && j < 20),
    ...panel([1, 0, 0], 3, 8, (r, j) => [DOOR.face, flankY(r + 1, doorZ(j)), doorZ(j)]),
    ...[1, 4].flatMap((r) => panel([0, r - 2, 0], 1, 8, (k, j) => [doorX(k), flankY(r, doorZ(j)), doorZ(j)])),
    ...[-1, 1].flatMap((s) => [
      ...panel([0, 0, s], 4, 5, (r, i) => [i * CELL, LEVELS[r]!, 2 * s]),
      ...panel([0, 0, s], 3, 1, (r, k) => [doorX(k), flankY(r + 1, s / 2), s / 2]),
      ...panel([0, 1, 2 * s], 4, 4, (r, k) => [(k / 4) * cabinX(DECK + r * CELL), DECK + r * CELL, s * (DECK - r / 16)]),
    ]),
    ...panel([1, 0, 0], 4, 14, (r, j) => [cabinX(cabinY(r, j)), cabinY(r, j), cabinZ(r, j)]),
    ...panel([0, 1, 0], 4, 14, (k, j) => [(k / 4) * cabinX(cabinY(4, j)), cabinY(4, j), cabinZ(4, j)]),
  ];
}
export const bodyTriangles = (shape: BodyShape = {}): Triangle[] => [...mirrored(halfBody({ ...shape, doorDrop: 0 })), ...halfBody(shape)];

const RIM: [number, number][] = [[0.0625, 0], [0.0625, 0.09375], [0.078125, 0.21875], [HALF_WIDTH, 0.25], [HALF_WIDTH, 0.3125], [0.078125, 0.3359375], [0.046875, RADIUS]];
const PROFILE: [number, number][] = [...RIM, [0, RADIUS], ...RIM.toReversed().map(([x, r]): [number, number] => [-x, r])];
const SPOKES = 32;
export const wheelTriangles = (): Triangle[] => grid(PROFILE.length - 1, SPOKES, (i, k) => {
  const [x, r] = PROFILE[i]!;
  const turn = (2 * Math.PI * (k % SPOKES)) / SPOKES;
  return [x, r * Math.cos(turn), r * Math.sin(turn)];
}).map(reversed);

const GAP = 1 / 64;
const bulge = (a: number, b: number): number => GAP * (1 + Math.sin(Math.PI * a) * Math.sin(Math.PI * b));
function halfGlass(): Triangle[] {
  const up = (r: number): number => 0.0625 + r * 0.09375;
  return [
    ...panel([1, 0, 0], 4, 10, (r, j) => [0.5 - up(r) / 8 + bulge(r / 4, j / 10), DECK + up(r), ((j - 5) / 5) * 0.8 * (DECK - up(r) / 2)]),
    ...[-1, 1].flatMap((s) => panel([0, 0, s], 4, 4, (r, k) => [(k / 4) * 0.8 * (0.5 - up(r) / 8), DECK + up(r), s * (DECK - up(r) / 2 + bulge(r / 4, 0.5 + k / 8))])),
  ];
}
function lamp(): Triangle[] {
  const [radius, depth, sides] = [0.09375, 0.0625, 16];
  return panel([0, 0, 1], 4, sides, (r, k) => {
    const lean = (r / 4) * (Math.PI / 2);
    const turn = (2 * Math.PI * (k % sides)) / sides;
    return [0.4375 + radius * Math.sin(lean) * Math.cos(turn), 0.5 + radius * Math.sin(lean) * Math.sin(turn), 2 + GAP + depth * Math.cos(lean)];
  });
}
function exhaust(): Triangle[] {
  const [radius, sides] = [0.03125, 16];
  const rings: [number, number][] = [[0, 0], [radius, 0], [radius, 1], [radius, 2], [radius, 3], [radius, 4], [0, 4]];
  return grid(rings.length - 1, sides, (i, k) => {
    const [r, step] = rings[i]!;
    const turn = (2 * Math.PI * (k % sides)) / sides;
    return [0.375 + r * Math.cos(turn), 0.3125 + r * Math.sin(turn), -2.015625 - step * 0.04296875];
  }).map(reversed);
}

export interface Twist extends BodyShape { wheelsInBody?: boolean; pivotOffset?: number }
export function carParts({ wheelsInBody = false, pivotOffset = 0, ...shape }: Twist = {}): Part[] {
  const part = (name: string, triangles: Triangle[], material: number, at: V3 = [0, 0, 0]): Part => ({ name, at, triangles, material });
  const wheels = WHEELS.map((name) => {
    const [x, y, z] = HUBS[name]!;
    const off = name === OFF_CENTRE_WHEEL ? pivotOffset : 0;
    return part(name, moved(wheelTriangles(), [0, 0, -off]), TYRE!, [x, y, z + off]);
  });
  const body = [...bodyTriangles(shape), ...(wheelsInBody ? wheels.flatMap((w) => moved(w.triangles, w.at)) : [])];
  return [
    part('body', body, PAINT!),
    ...(wheelsInBody ? [] : wheels),
    part('glass', [...mirrored(halfGlass()), ...halfGlass()], WINDOW!),
    part('light_l', lamp(), LAMP!),
    part('light_r', mirrored(lamp()), LAMP!),
    part('exhaust', exhaust(), STEEL!),
  ];
}

function welded(triangles: Triangle[]): { positions: Float32Array; indices: Uint32Array } {
  const seen = new Map<string, number>();
  const positions: number[] = [];
  const indices = triangles.flat().map((p) => {
    const at = f32(p);
    const key = at.map((v) => v + 0).join();
    if (!seen.has(key)) { seen.set(key, seen.size); positions.push(...at); }
    return seen.get(key)!;
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

export function glbOf(parts: Part[]): Buffer {
  const chunks: Buffer[] = [];
  const bufferViews: Json[] = [];
  const accessors: Json[] = [];
  const add = (data: Float32Array | Uint32Array, target: number, accessor: Json): number => {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: chunks.reduce((n, c) => n + c.length, 0), byteLength: bytes.length, target });
    chunks.push(bytes);
    accessors.push({ bufferView: bufferViews.length - 1, ...accessor });
    return accessors.length - 1;
  };
  const meshes = parts.map(({ name, triangles, material }) => {
    const { positions, indices } = welded(triangles);
    const axis = (k: number): number[] => Array.from(positions).filter((_, i) => i % 3 === k);
    const [min, max] = [Math.min, Math.max].map((of) => [0, 1, 2].map((k) => axis(k).reduce((a, b) => of(a, b))));
    const POSITION = add(positions, 34962, { componentType: 5126, type: 'VEC3', count: positions.length / 3, min, max });
    return { name, primitives: [{ attributes: { POSITION }, indices: add(indices, 34963, { componentType: 5125, type: 'SCALAR', count: indices.length }), material, mode: 4 }] };
  });
  const bin = Buffer.concat(chunks);
  return packGlb({
    asset: { version: '2.0', generator: 'acceptance-1616' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: ASSET, children: parts.map((_, i) => i + 1) }, ...parts.map(({ name, at }, mesh) => ({ name, mesh, translation: at }))],
    meshes,
    materials: MATERIALS.map(([name, baseColorFactor, roughnessFactor]) => ({ name, pbrMetallicRoughness: { baseColorFactor, metallicFactor: 0, roughnessFactor } })),
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors,
  }, bin);
}

export const carGlb = (twist: Twist = {}): Buffer => glbOf(carParts(twist));
export const nodeOf = (name: string): number => 1 + carParts().findIndex((p) => p.name === name);
