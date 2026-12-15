import { FLOAT, primitiveTriangles, readGlb, worldTriangles, writeGlb, type Gltf } from './glb.ts';

type V3 = number[];
const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const sub = (a: V3, b: V3): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: V3, b: V3): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const dot = (a: V3, b: V3): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export function boxGlb(name: string, min: V3, max: V3): Buffer {
  const corner = (i: number): V3 => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  const positions = Array.from({ length: 8 }, (_, i) => corner(i)).flat();
  const indices = SIDES.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: { type: 'VEC3', componentType: FLOAT, values: positions } }, indices }]], nodes: [{ name, mesh: 0 }], roots: [0] });
}

export const CUBE_A = { name: 'first', min: [0, 0, 0], max: [1, 1, 1] };
export const CUBE_B = { name: 'second', min: [0.5, 0, 0], max: [1.5, 1, 1] };
export const CUBE_VOLUMES = { union: 1.5, intersect: 0.5, difference: 0.5 } as const;

export const SLAB = { name: 'slab', min: [0, 0, 0], max: [1, 1, 0.1] };
export const HOLES = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y], i) => ({ name: `hole${i + 1}`, min: [x! - 0.1, y! - 0.1, -0.1], max: [x! + 0.1, y! + 0.1, 0.2] }));
export const SLAB_VOLUME = 0.084;
export function slabVolumeOfFloats(): number {
  const f = (v: number) => Math.fround(v);
  const thick = f(SLAB.max[2]!) - f(SLAB.min[2]!);
  const area = (f(SLAB.max[0]!) - f(SLAB.min[0]!)) * (f(SLAB.max[1]!) - f(SLAB.min[1]!));
  return thick * HOLES.reduce((a, h) => a - (f(h.max[0]!) - f(h.min[0]!)) * (f(h.max[1]!) - f(h.min[1]!)), area);
}

export const SLIVER_WIDTH = 0.002;
export interface Chest { bytes: Buffer; triangles: number; sliver: number | null }
export function chestGlb(withSliver: boolean): Chest {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let sliver: number | null = null;
  const cuts = 9;
  const box = (min: V3, max: V3, sliverHere: boolean) => {
    const corner = (i: number): V3 => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
    SIDES.forEach(([a, b, , d], side) => {
      const [pa, pb, pd] = [corner(a!), corner(b!), corner(d!)];
      const n = cross(sub(pb, pa), sub(pd, pa));
      const unit = n.map((c) => c / Math.hypot(...n));
      const base = positions.length / 3;
      const at = (s: number, t: number) => [0, 1, 2].map((k) => pa[k]! + s * (pb[k]! - pa[k]!) + t * (pd[k]! - pa[k]!));
      const vertex = (p: V3) => { positions.push(...p); normals.push(...unit); return positions.length / 3 - 1; };
      for (let t = 0; t <= cuts; t++) for (let s = 0; s <= cuts; s++) vertex(at(s / cuts, t / cuts));
      const grid = (s: number, t: number) => base + t * (cuts + 1) + s;
      for (let j = 0; j < cuts; j++) for (let i = 0; i < cuts; i++) {
        const [p00, p10, p11, p01] = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)];
        if (sliverHere && side === 0 && i === 4 && j === 4) {
          const edge = Math.hypot(...sub(at(0, 1), at(0, 0)));
          const q = vertex(at((i + 0.5) / cuts, j / cuts + SLIVER_WIDTH / edge));
          sliver = indices.length / 3;
          indices.push(p00, p10, q, p10, p11, q, p11, p01, q, p01, p00, q);
        } else indices.push(p00, p10, p11, p00, p11, p01);
      }
    });
  };
  box([0, 0, 0], [1, 0.6, 0.5], withSliver);
  box([-0.05, 0.55, -0.05], [1.05, 0.75, 0.55], false);
  const bytes = writeGlb({ meshes: [[{ attributes: { POSITION: { type: 'VEC3', componentType: FLOAT, values: positions }, NORMAL: { type: 'VEC3', componentType: FLOAT, values: normals } }, indices }]], nodes: [{ name: 'chest', mesh: 0 }], roots: [0] });
  return { bytes, triangles: indices.length / 3, sliver };
}

export function signedVolume(bytes: Buffer): number {
  const { positions, faces } = worldTriangles(readGlb(bytes));
  let six = 0;
  for (const [a, b, c] of faces) six += dot(positions[a!]!, cross(positions[b!]!, positions[c!]!));
  return six / 6;
}

export function edgesNotSharedByTwoFaces(bytes: Buffer): number {
  const { positions, faces } = worldTriangles(readGlb(bytes));
  const key = positions.map((p) => p.join(','));
  const count = new Map<string, number>();
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const [a, b] = [key[f[k]!]!, key[f[(k + 1) % 3]!]!].sort();
    count.set(`${a}|${b}`, (count.get(`${a}|${b}`) ?? 0) + 1);
  }
  return [...count.values()].filter((n) => n !== 2).length;
}

export function zeroAreaFaceIds(bytes: Buffer): string[] {
  const g = readGlb(bytes);
  const found: string[] = [];
  for (const node of onlyNodeMesh(g)) {
    node.forEach((t, prim) => t.faces.forEach((f, k) => {
      const area = cross(sub(t.positions[f[1]!]!, t.positions[f[0]!]!), sub(t.positions[f[2]!]!, t.positions[f[0]!]!));
      if (area.every((c) => c === 0)) found.push(`${prim}:${k}`);
    }));
  }
  return found;
}

function onlyNodeMesh(g: Gltf): ReturnType<typeof primitiveTriangles>[][] {
  const withMesh = (g.json.nodes as { mesh?: number }[]).filter((n) => typeof n.mesh === 'number');
  if (withMesh.length !== 1) throw Error(`the mesh has ${withMesh.length} nodes with a mesh, where this reading takes one`);
  const mesh = withMesh[0]!.mesh!;
  return [(g.json.meshes[mesh].primitives as unknown[]).map((_, prim) => primitiveTriangles(g, mesh, prim))];
}

export function boundaryEdgeIds(bytes: Buffer): string[] {
  const [prims] = onlyNodeMesh(readGlb(bytes));
  const first = new Map<string, string>();
  const order = new Map<string, number>();
  const welded = prims!.map((t, prim) => t.positions.map((p, v) => {
    const key = p.join(',');
    if (!first.has(key)) { first.set(key, `${prim}:${v}`); order.set(key, order.size); }
    return key;
  }));
  const faces = new Map<string, number>();
  prims!.forEach((t, prim) => t.faces.forEach((f) => {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [welded[prim]![f[k]!]!, welded[prim]![f[(k + 1) % 3]!]!];
      if (a === b) continue;
      const [lo, hi] = order.get(a)! < order.get(b)! ? [a, b] : [b, a];
      const id = `${first.get(lo)}/${first.get(hi)}`;
      faces.set(id, (faces.get(id) ?? 0) + 1);
    }
  }));
  return [...faces].filter(([, n]) => n === 1).map(([id]) => id);
}
