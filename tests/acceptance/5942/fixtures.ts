import { FLOAT, writeGlb, type Attribute } from '../1911-redraft-4615/glb.ts';

export const DENSITY = 323.9;
export const RESOLUTION = 1024;
export const PADDING = 4;
export const CRATE_TRIANGLES = 1080;
export const CRATE_SIDES = 6;
export const SEAM_VERTICES = 60;

type V3 = [number, number, number];
export type Uv = [number, number];
export interface Layout { item: string; faces: Uv[][]; charts: { chart: number; faces: number[] }[] }

const ACROSS = 9;
const UP = 10;
const SEAM = 5;
const SIDES: [V3, V3, V3][] = [
  [[0.5, -0.5, 0.5], [0, 0, -1], [0, 1, 0]],
  [[-0.5, -0.5, -0.5], [0, 0, 1], [0, 1, 0]],
  [[-0.5, 0.5, 0.5], [1, 0, 0], [0, 0, -1]],
  [[-0.5, -0.5, -0.5], [1, 0, 0], [0, 0, 1]],
  [[-0.5, -0.5, 0.5], [1, 0, 0], [0, 1, 0]],
  [[0.5, -0.5, -0.5], [-1, 0, 0], [0, 1, 0]],
];
const floats = (type: string, values: number[]): Attribute => ({ type, componentType: FLOAT, values });
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function crateGlb(): Buffer {
  const positions: number[] = [];
  const normals: number[] = [];
  const uv0: number[] = [];
  const indices: number[] = [];
  SIDES.forEach(([o, a, b], side) => {
    const n = cross(a, b);
    for (const [from, to, half] of [[0, SEAM, 0], [SEAM, UP, 1]] as const) {
      const base = positions.length / 3;
      for (let j = from; j <= to; j++) for (let i = 0; i <= ACROSS; i++) {
        positions.push(...[0, 1, 2].map((c) => o[c]! + (a[c]! * i) / ACROSS + (b[c]! * j) / UP));
        normals.push(...n);
        uv0.push((side % 3) / 3 + (i / ACROSS) * 0.3, half * 0.5 + Math.floor(side / 3) * 0.25 + ((j - from) / UP) * 0.2);
      }
      const at = (i: number, j: number): number => base + (j - from) * (ACROSS + 1) + i;
      for (let j = from; j < to; j++) for (let i = 0; i < ACROSS; i++) indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
    }
  });
  const attributes = { POSITION: floats('VEC3', positions), NORMAL: floats('VEC3', normals), TEXCOORD_0: floats('VEC2', uv0) };
  return writeGlb({ meshes: [[{ attributes, indices }]], nodes: [{ name: 'crate', mesh: 0 }], roots: [0] });
}

function plane(item: string, corners: [number, number][], indices: number[]): Buffer {
  const positions = corners.flatMap(([x, y]) => [x, y, 0]);
  const normals = corners.flatMap(() => [0, 0, 1]);
  return writeGlb({ meshes: [[{ attributes: { POSITION: floats('VEC3', positions), NORMAL: floats('VEC3', normals) }, indices }]], nodes: [{ name: item, mesh: 0 }], roots: [0] });
}
const laid = (left: number) => ([x, y]: [number, number]): Uv => [left + DENSITY * x, 2 + DENSITY * y];
const CHARTS = [{ chart: 0, faces: [0, 1] }, { chart: 1, faces: [2, 3] }];

const APART: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [2, 0], [3, 0], [3, 1], [2, 1]];
const APART_FACES = [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]];
export function apartGlb(): Buffer { return plane('apart', APART, APART_FACES.flat()); }
export function apartLayout(): Layout {
  const a = laid(2);
  const b = laid(2 + DENSITY);
  const faces = APART_FACES.map((f, k) => f.map((v) => (k < 2 ? a(APART[v]!) : b([APART[v]![0] - 2, APART[v]![1]]))));
  return { item: 'apart', faces, charts: CHARTS };
}

const MEETING: [number, number][] = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]];
const MEETING_FACES = [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4]];
export function meetingGlb(): Buffer { return plane('meeting', MEETING, MEETING_FACES.flat()); }
export function meetingLayout(): Layout {
  const a = laid(2);
  const b = laid(3);
  const faces = MEETING_FACES.map((f, k) => f.map((v) => (k < 2 ? a : b)(MEETING[v]!)));
  return { item: 'meeting', faces, charts: CHARTS };
}
