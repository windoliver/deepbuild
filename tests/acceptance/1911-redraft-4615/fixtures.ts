import { FLOAT, UNSIGNED_BYTE, UNSIGNED_SHORT, writeGlb, type Attribute, type Node, type Primitive } from './glb.ts';

const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const floats = (type: string, values: number[]): Attribute => ({ type, componentType: FLOAT, values });

function addBox(positions: number[], indices: number[], min: number[], max: number[]): void {
  const base = positions.length / 3;
  for (let i = 0; i < 8; i++) positions.push(i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!);
  for (const [a, b, c, d] of SIDES) indices.push(base + a!, base + b!, base + c!, base + a!, base + c!, base + d!);
}

export function chestGlb(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  addBox(positions, indices, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(positions, indices, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: floats('VEC3', positions) }, indices }]], nodes: [{ name: 'chest', mesh: 0 }], roots: [0] });
}
export const CHEST_FACES = 24;

export const PLANE_SIDES = [1, 2, 4];
export function planesGlb(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  let x = 0;
  for (const s of PLANE_SIDES) {
    const base = positions.length / 3;
    positions.push(x, 0, 0, x + s, 0, 0, x + s, s, 0, x, s, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    x += s + 1;
  }
  return writeGlb({ meshes: [[{ attributes: { POSITION: floats('VEC3', positions) }, indices }]], nodes: [{ name: 'planes', mesh: 0 }], roots: [0] });
}

export const PLACED = ['placed-plain', 'placed-mirrored', 'placed-stretched', 'placed-moved'] as const;
export const PLACED_NODES: Node[] = [
  { name: PLACED[0], mesh: 0 },
  { name: PLACED[1], mesh: 0, translation: [2, 0, 0], scale: [-1, 1, 1] },
  { name: PLACED[2], mesh: 0, translation: [4, 0, 0], scale: [1, 2, 0.5] },
  { name: PLACED[3], mesh: 0, translation: [0, 0, 3] },
];
export function placedBoxGlb(): Buffer {
  const positions: number[] = [];
  const indices: number[] = [];
  addBox(positions, indices, [0, 0, 0], [0.5, 0.5, 0.5]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: floats('VEC3', positions) }, indices }]], nodes: PLACED_NODES, roots: [0, 1, 2, 3] });
}

function carried(count: number, offset: number): Record<string, Attribute> {
  const normal: number[] = [];
  const uv0: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  for (let i = 0; i < count; i++) {
    const k = i + offset;
    const v = [Math.sin(k + 0.3), Math.cos(k * 1.7 + 0.1), 0.2 + 0.05 * k];
    const l = Math.hypot(...v);
    normal.push(...v.map((c) => c / l));
    uv0.push((k * 2111 + 7) % 65536, 65535 - k * 977);
    joints.push(k, k + 1, k + 2, k + 3);
    weights.push(k + 1, 100, 50, 104 - k);
  }
  return {
    NORMAL: floats('VEC3', normal),
    TEXCOORD_0: { type: 'VEC2', componentType: UNSIGNED_SHORT, normalized: true, values: uv0 },
    JOINTS_0: { type: 'VEC4', componentType: UNSIGNED_BYTE, values: joints },
    WEIGHTS_0: { type: 'VEC4', componentType: UNSIGNED_BYTE, normalized: true, values: weights },
  };
}

export interface Degenerate { glb: Buffer; faces: number; zeroArea: number[] }
export function finBoxGlb(): Degenerate {
  const boxPositions: number[] = [];
  const boxIndices: number[] = [];
  addBox(boxPositions, boxIndices, [0, 0, 0], [1, 1, 1]);
  const first = [...boxPositions, 0.5, -0.5, -0.5, 0, 0, -1, 0.5, 0, -1, 1, 0, -1];
  const boxFaces = Array.from({ length: 12 }, (_, f) => boxIndices.slice(f * 3, f * 3 + 3));
  const fin = [0, 1, 8];
  const zeroA = [[2, 2, 5], [9, 10, 11], [3, 7, 7], [11, 9, 10], [6, 6, 6]];
  const order0: (number[] | 'zero')[] = [boxFaces[0]!, 'zero', boxFaces[1]!, boxFaces[2]!, 'zero', boxFaces[3]!, boxFaces[4]!, fin, 'zero', boxFaces[5]!, boxFaces[6]!, boxFaces[7]!, boxFaces[8]!, 'zero', boxFaces[9]!, boxFaces[10]!, boxFaces[11]!, 'zero'];
  const second = [0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2, 0.25, 0, 2, 0.5, 0, 2, 0.75, 0, 2];
  const quad = [[0, 1, 2], [0, 2, 3]];
  const zeroB = [[4, 5, 6], [1, 1, 3], [6, 4, 5], [2, 0, 2], [5, 6, 4]];
  const order1: (number[] | 'zero')[] = ['zero', quad[0]!, 'zero', 'zero', quad[1]!, 'zero', 'zero'];
  const zeroArea: number[] = [];
  let n = 0;
  const lay = (order: (number[] | 'zero')[], zeros: number[][]): number[] => {
    let z = 0;
    return order.flatMap((f) => { if (f === 'zero') { zeroArea.push(n++); return zeros[z++]!; } n++; return f; });
  };
  const prim0: Primitive = { attributes: { POSITION: floats('VEC3', first), ...carried(first.length / 3, 0) }, indices: lay(order0, zeroA) };
  const prim1: Primitive = { attributes: { POSITION: floats('VEC3', second), ...carried(second.length / 3, 40) }, indices: lay(order1, zeroB) };
  return { glb: writeGlb({ meshes: [[prim0, prim1]], nodes: [{ name: 'fin-box', mesh: 0 }], roots: [0] }), faces: n, zeroArea };
}
