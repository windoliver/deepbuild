import { packGlb, type Json, type V3 } from '../936-redraft-b/gltf.ts';

export interface Shape { positions: V3[]; faces: V3[] }

export const PANEL_CELLS = 40;
export const PANEL_SIDE = 1.9;
export const TUBE = { sides: 12, rings: 12, radius: 0.01, bend: 0.4 } as const;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

function gridFaces(rows: number, columns: number, at: (row: number, column: number) => number): V3[] {
  const faces: V3[] = [];
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < columns; j += 1) {
    const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
    faces.push([a, b, c], [a, c, d]);
  }
  return faces;
}

export function panel(degrees: number): Shape {
  const [c, s] = [Math.cos(radians(degrees)), Math.sin(radians(degrees))];
  const positions: V3[] = [];
  for (let i = 0; i <= PANEL_CELLS; i += 1) for (let j = 0; j <= PANEL_CELLS; j += 1) {
    const [x, y] = [(j / PANEL_CELLS - 0.5) * PANEL_SIDE, (i / PANEL_CELLS - 0.5) * PANEL_SIDE];
    positions.push([x * c - y * s, x * s + y * c, 0]);
  }
  return { positions, faces: gridFaces(PANEL_CELLS, PANEL_CELLS, (i, j) => i * (PANEL_CELLS + 1) + j) };
}

export function bentTube(): Shape {
  const { sides, rings, radius, bend } = TUBE;
  const positions: V3[] = [];
  for (let i = 0; i <= rings; i += 1) for (let k = 0; k < sides; k += 1) {
    const [along, round] = [(Math.PI * i) / rings, (2 * Math.PI * k) / sides];
    const out = bend + radius * Math.cos(round);
    positions.push([out * Math.cos(along), out * Math.sin(along), radius * Math.sin(round)]);
  }
  return { positions, faces: gridFaces(rings, sides, (i, k) => i * sides + (k % sides)) };
}

export function glbOf({ positions, faces }: Shape, name: string): Buffer {
  const points = Float32Array.from(positions.flat());
  const order = Uint32Array.from(faces.flat());
  const bin = Buffer.concat([Buffer.from(points.buffer), Buffer.from(order.buffer)]);
  const range = (of: (...n: number[]) => number): number[] => [0, 1, 2].map((k) => points.filter((_, i) => i % 3 === k).reduce((a, b) => of(a, b)));
  const json: Json = {
    asset: { version: '2.0', generator: 'acceptance-6273' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: points.byteLength, target: 34962 }, { buffer: 0, byteOffset: points.byteLength, byteLength: order.byteLength, target: 34963 }],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: positions.length, min: range(Math.min), max: range(Math.max) },
      { bufferView: 1, componentType: 5125, type: 'SCALAR', count: order.length },
    ],
  };
  return packGlb(json, bin);
}
