import { FLOAT, writeGlb, type Attribute } from './glb.ts';

export interface MeshSpec { positions: number[][]; normals?: number[][]; uv0?: number[][]; uv1?: number[][]; faces: number[][] }
export interface Pin { vertex: number; uv: [number, number] }

const floats = (type: string, rows: number[][]): Attribute => ({ type, componentType: FLOAT, values: rows.flat() });
export function glbOf(m: MeshSpec, name = 'mesh'): Buffer {
  const attributes: Record<string, Attribute> = { POSITION: floats('VEC3', m.positions) };
  if (m.normals) attributes.NORMAL = floats('VEC3', m.normals);
  if (m.uv0) attributes.TEXCOORD_0 = floats('VEC2', m.uv0);
  if (m.uv1) attributes.TEXCOORD_1 = floats('VEC2', m.uv1);
  return writeGlb({ meshes: [[{ attributes, indices: m.faces.flat() }]], nodes: [{ name, mesh: 0 }], roots: [0] });
}

export const PLATE = { columns: 8, rows: 4, width: 2, height: 1 } as const;
export const plateVertex = (i: number, j: number): number => j * (PLATE.columns + 1) + i;
export function plate(): MeshSpec {
  const positions: number[][] = [];
  for (let j = 0; j <= PLATE.rows; j++) for (let i = 0; i <= PLATE.columns; i++) positions.push([(i * PLATE.width) / PLATE.columns, (j * PLATE.height) / PLATE.rows, 0]);
  const faces: number[][] = [];
  for (let j = 0; j < PLATE.rows; j++) for (let i = 0; i < PLATE.columns; i++) {
    const [a, b, c, d] = [plateVertex(i, j), plateVertex(i + 1, j), plateVertex(i + 1, j + 1), plateVertex(i, j + 1)];
    faces.push([a, b, c], [a, c, d]);
  }
  return { positions, normals: positions.map(() => [0, 0, 1]), faces };
}
export const PLATE_PINS: Pin[] = [
  { vertex: plateVertex(0, 0), uv: [0.1, 0.1] },
  { vertex: plateVertex(PLATE.columns, 0), uv: [0.9, 0.1] },
  { vertex: plateVertex(PLATE.columns, PLATE.rows), uv: [0.9, 0.5] },
  { vertex: plateVertex(0, PLATE.rows), uv: [0.1, 0.5] },
];
export const PLATE_DENSITY_UV_PER_M = 0.8 / PLATE.width;

export interface Quad { x: number; side: number; uv1: [number, number] }
export function quads(list: Quad[]): MeshSpec {
  const m: MeshSpec = { positions: [], normals: [], uv1: [], faces: [] };
  for (const q of list) {
    const base = m.positions.length;
    const s = q.uv1[1] - q.uv1[0];
    const corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const [a, b] of corners) {
      m.positions.push([q.x + a * q.side, b * q.side, 0]);
      m.normals!.push([0, 0, 1]);
      m.uv1!.push([q.uv1[0] + a * s, q.uv1[0] + b * s]);
    }
    m.faces.push([base, base + 1, base + 2], [base, base + 2, base + 3]);
  }
  return m;
}
export const LOCKED = { face: 2, faces: [2, 3], lo: 0.1, hi: 0.3 } as const;
export function lockedAmongThree(): MeshSpec {
  return quads([
    { x: 0, side: 0.2, uv1: [0.15, 0.35] },
    { x: 0.5, side: 0.2, uv1: [LOCKED.lo, LOCKED.hi] },
    { x: 1, side: 0.2, uv1: [0.2, 0.4] },
    { x: 1.5, side: 0.2, uv1: [0.1, 0.3] },
  ]);
}
export const LOCKED_DENSITY = 1024;
export const OVERLAPPING = { lock: [1, 0, 3], named: [1, 3] } as const;
export function overlappingPair(): MeshSpec {
  return quads([{ x: 0, side: 0.2, uv1: [0.1, 0.3] }, { x: 0.5, side: 0.2, uv1: [0.2, 0.4] }]);
}

export const MIRRORED = { first: [0, 1], second: [2, 3], shared: [1, 4] } as const;
export function mirroredQuads(): MeshSpec {
  const positions = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]];
  return {
    positions,
    normals: positions.map(() => [0, 0, 1]),
    uv0: positions.map(([x, y]) => (x! <= 1 ? [x!, y!] : [2 - x!, y!])),
    faces: [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4]],
  };
}

export const LATHE = { segments: 32, radius: 0.5, height: 1 } as const;
export function lathe(): MeshSpec {
  const m: MeshSpec = { positions: [], normals: [], uv0: [], faces: [] };
  const at = (i: number, j: number) => i * 2 + j;
  for (let i = 0; i <= LATHE.segments; i++) {
    const theta = (2 * Math.PI * i) / LATHE.segments;
    for (let j = 0; j <= 1; j++) {
      m.positions.push([LATHE.radius * Math.sin(theta), j * LATHE.height, LATHE.radius * Math.cos(theta)]);
      m.normals!.push([Math.sin(theta), 0, Math.cos(theta)]);
      m.uv0!.push([i / LATHE.segments, j]);
    }
  }
  for (let i = 0; i < LATHE.segments; i++) m.faces.push([at(i, 0), at(i + 1, 0), at(i + 1, 1)], [at(i, 0), at(i + 1, 1), at(i, 1)]);
  return m;
}

export const GRID = 10;
export const MOVED: [number, number][] = [[2, 2], [7, 3], [5, 6]];
export const NO_UV_AREA = MOVED.map(([i, j]) => 2 * (j * GRID + i)).sort((a, b) => a - b);
export function twoHundred(): MeshSpec {
  const at = (i: number, j: number) => j * (GRID + 1) + i;
  const height = (x: number, y: number) => 0.2 * Math.sin(2.1 * x + 0.3) * Math.cos(1.7 * y);
  const m: MeshSpec = { positions: [], normals: [], uv0: [], faces: [] };
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    const [x, y] = [i / GRID, j / GRID];
    const dx = 0.2 * 2.1 * Math.cos(2.1 * x + 0.3) * Math.cos(1.7 * y);
    const dy = -0.2 * 1.7 * Math.sin(2.1 * x + 0.3) * Math.sin(1.7 * y);
    const l = Math.hypot(dx, dy, 1);
    m.positions.push([x, y, height(x, y)]);
    m.normals!.push([-dx / l, -dy / l, 1 / l]);
    m.uv0!.push([i / 16, j / 16]);
  }
  for (const [i, j] of MOVED) m.uv0![at(i + 1, j)] = [(2 * i + 1) / 32, (2 * j + 1) / 32];
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) m.faces.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  return m;
}
export function reversedAndTurned(m: MeshSpec): MeshSpec {
  return { ...m, faces: [...m.faces].reverse().map(([a, b, c]) => [b!, c!, a!]) };
}
export const turnedFrom = (faces: number, face: number, corner: number): { face: number; corner: number } => ({ face: faces - 1 - face, corner: (corner + 1) % 3 });

const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const CUTS = 9;
function addBox(positions: number[], indices: number[], min: number[], max: number[]): void {
  const at = new Map<string, number>();
  const vertex = (p: number[]): number => {
    const key = p.map((c) => c.toFixed(6)).join(',');
    let i = at.get(key);
    if (i === undefined) { i = positions.length / 3; positions.push(...p); at.set(key, i); }
    return i;
  };
  const corner = (i: number) => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  for (const [a, b, , d] of SIDES) {
    const [pa, pb, pd] = [corner(a!), corner(b!), corner(d!)];
    const grid = (s: number, t: number) => vertex([0, 1, 2].map((k) => pa[k]! + (s / CUTS) * (pb[k]! - pa[k]!) + (t / CUTS) * (pd[k]! - pa[k]!)));
    for (let j = 0; j < CUTS; j++) for (let i = 0; i < CUTS; i++) {
      const [p00, p10, p11, p01] = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)];
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
}
export function chestGlb(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  addBox(positions, indices, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(positions, indices, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: { type: 'VEC3', componentType: FLOAT, values: positions } }, indices }]], nodes: [{ name: 'chest', mesh: 0 }], roots: [0] });
}
export const CHEST_TRIANGLES = 2 * 6 * CUTS * CUTS * 2;
