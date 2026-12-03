export type Vec = number[];
export interface Item { id: string; matrix: number[] }
export interface Mesh {
  positions: Vec[];
  normals?: Vec[];
  uv0?: Vec[];
  joints?: Vec[];
  weights?: Vec[];
  faces: number[][];
  materials?: number[];
  items?: Item[];
}
export interface OutMesh extends Mesh { uv1: Vec[]; source: number[] }

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const placed = (sx: number, sy: number, sz: number, tx: number, ty: number, tz: number): number[] => [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, tx, ty, tz, 1];

const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
function addBox(m: Mesh, min: Vec, max: Vec): void {
  const base = m.positions.length;
  for (let i = 0; i < 8; i++) m.positions.push([i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!]);
  for (const [a, b, c, d] of SIDES) m.faces.push([base + a!, base + b!, base + c!], [base + a!, base + c!, base + d!]);
}

export function chest(): Mesh {
  const m: Mesh = { positions: [], faces: [] };
  addBox(m, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(m, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return m;
}

export const PLANE_SIDES = [1, 2, 4];
export function planes(): Mesh {
  const m: Mesh = { positions: [], faces: [] };
  let x = 0;
  for (const s of PLANE_SIDES) {
    const b = m.positions.length;
    m.positions.push([x, 0, 0], [x + s, 0, 0], [x + s, s, 0], [x, s, 0]);
    m.faces.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
    x += s + 1;
  }
  return m;
}

export const ITEM_IDS = ['copy-a', 'copy-b', 'copy-mirrored', 'copy-stretched'];
export function placedFour(): Mesh {
  const m: Mesh = { positions: [], faces: [] };
  addBox(m, [0, 0, 0], [1, 0.8, 0.6]);
  m.items = [
    { id: ITEM_IDS[0]!, matrix: IDENTITY },
    { id: ITEM_IDS[1]!, matrix: placed(1, 1, 1, 3, 0, 0) },
    { id: ITEM_IDS[2]!, matrix: placed(-1, 1, 1, -2, 0, 0) },
    { id: ITEM_IDS[3]!, matrix: placed(2, 1, 0.5, 0, 3, 0) },
  ];
  return m;
}

export const ZERO_AREA = 10;
export function degenerate(): Mesh {
  const positions: Vec[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) positions.push([i, j, 0]);
  const fin = positions.push([1, 0.5, 1]) - 1;
  const line = positions.length;
  for (let i = 0; i < 6; i++) positions.push([0.5 * i, -1, 0]);
  const g = (i: number, j: number) => j * 3 + i;
  const grid: number[][] = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) grid.push([g(i, j), g(i + 1, j), g(i + 1, j + 1)], [g(i, j), g(i + 1, j + 1), g(i, j + 1)]);
  const zero: number[][] = [
    [line, line + 1, line + 2], [line + 1, line + 2, line + 3], [line + 2, line + 3, line + 4], [line + 3, line + 4, line + 5], [line, line + 2, line + 5],
    [g(0, 0), g(0, 0), g(1, 1)], [g(1, 1), g(2, 2), g(1, 1)], [g(2, 0), g(1, 0), g(1, 0)], [fin, fin, g(1, 0)], [g(0, 0), g(1, 0), g(2, 0)],
  ];
  const faces = [grid[0]!, zero[0]!, grid[1]!, zero[1]!, zero[2]!, grid[2]!, grid[3]!, zero[3]!, [g(1, 0), g(1, 1), fin], zero[4]!, grid[4]!, zero[5]!, grid[5]!, zero[6]!, zero[7]!, grid[6]!, zero[8]!, grid[7]!, zero[9]!];
  const n = positions.length;
  return {
    positions,
    normals: Array.from({ length: n }, (_, i) => [Math.sin(i + 0.1), Math.cos(i + 0.3), 0.1 * i + 1 / 3]),
    uv0: Array.from({ length: n }, (_, i) => [i / 7, 1 / (i + 3)]),
    joints: Array.from({ length: n }, (_, i) => [i % 4, (i + 1) % 5, (i * 7) % 11, 3]),
    weights: Array.from({ length: n }, (_, i) => [0.1 + i / 97, 0.2, 1 / 3, 0.7 - i / 97 - 1 / 3]),
    faces,
  };
}
