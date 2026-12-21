import { writeGlb } from '../../1990/sequence.ts';
import type { V3 } from './helpers.ts';

export const FRAMES = 120;
export const RATE = 24;
export const COLUMNS = 40;
export const ROWS = 25;
export const VERTICES = COLUMNS * ROWS;
const SPACING = 0.025;
const AMPLITUDE = 0.1;
const PERIOD_FRAMES = 8;

export const SAMPLED_FRAMES = Array.from({ length: 20 }, (_, k) => 6 * k + (k % 2));
export const sampledTimes = (): number[] => SAMPLED_FRAMES.map((f) => f / RATE);

function waveAt(vertex: number, frame: number): V3 {
  const x = (vertex % COLUMNS) * SPACING;
  const z = Math.floor(vertex / COLUMNS) * SPACING;
  const phase = (2 * Math.PI * frame) / PERIOD_FRAMES + 2 * Math.PI * x;
  return [Math.fround(x), Math.fround(1 + AMPLITUDE * Math.sin(phase)), Math.fround(z + 0.02 * Math.cos(phase))];
}

export const clothFrame = (frame: number): V3[] => Array.from({ length: VERTICES }, (_, v) => waveAt(v, frame));

export function clothSourceAt(t: number): V3[] {
  const at = t * RATE;
  const f = Math.min(Math.floor(at + 1e-9), FRAMES - 1);
  const next = Math.min(f + 1, FRAMES - 1);
  const alpha = Math.max(0, at - f);
  const a = clothFrame(f);
  const b = clothFrame(next);
  return a.map((p, i) => [0, 1, 2].map((k) => p[k]! + alpha * (b[i]![k]! - p[k]!)) as V3);
}

export function clothSequenceGlb(): Buffer {
  const chunks: Buffer[] = [];
  const views: { buffer: number; byteOffset: number; byteLength: number; target: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  let offset = 0;
  const view = (bytes: Buffer, target: number): number => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(bytes);
    offset += bytes.length;
    return views.length - 1;
  };
  const indices: number[] = [];
  for (let r = 0; r + 1 < ROWS; r++) for (let c = 0; c + 1 < COLUMNS; c++) {
    const i = r * COLUMNS + c;
    indices.push(i, i + COLUMNS, i + 1, i + 1, i + COLUMNS, i + COLUMNS + 1);
  }
  accessors.push({ bufferView: view(Buffer.from(new Uint32Array(indices).buffer), 34963), componentType: 5125, count: indices.length, type: 'SCALAR' });
  const uv = Array.from({ length: VERTICES }, (_, v) => [(v % COLUMNS) / (COLUMNS - 1), Math.floor(v / COLUMNS) / (ROWS - 1)]).flat();
  accessors.push({ bufferView: view(Buffer.from(new Float32Array(uv).buffer), 34962), componentType: 5126, count: VERTICES, type: 'VEC2' });
  const nodes: Record<string, unknown>[] = [];
  const meshes: Record<string, unknown>[] = [];
  const roots: number[] = [];
  for (let f = 0; f < FRAMES; f++) {
    const points = clothFrame(f);
    const flat = points.flat();
    accessors.push({
      bufferView: view(Buffer.from(new Float32Array(flat).buffer), 34962), componentType: 5126, count: VERTICES, type: 'VEC3',
      min: [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]!))), max: [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!))),
    });
    meshes.push({ name: `cloth_${f}`, primitives: [{ attributes: { POSITION: accessors.length - 1, TEXCOORD_0: 1 }, indices: 0 }] });
    roots.push(nodes.length);
    nodes.push({ name: `frame_${f}`, children: [nodes.length + 1] });
    nodes.push({ name: 'cloth', mesh: f });
  }
  const bin = Buffer.concat(chunks);
  const json = {
    asset: { version: '2.0', generator: 'deepbuild #436 acceptance' },
    extras: { sequence: { frame_rate: RATE, start: 0, frames: FRAMES } },
    scene: 0, scenes: [{ nodes: roots }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  return writeGlb(json, bin);
}
