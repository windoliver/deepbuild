import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { plain } from '../engine/check/decode.mjs';

const ENGINE = join(import.meta.dirname, '..', 'engine');
const GRID = readFileSync(join(ENGINE, 'fixtures', 'grid.glb'));
const GLTFPACK_POSITION_BITS = 14;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT: Record<number, [number, (b: Buffer, at: number) => number, number]> = {
  5120: [1, (b, at) => b.readInt8(at), 127], 5121: [1, (b, at) => b.readUInt8(at), 255], 5122: [2, (b, at) => b.readInt16LE(at), 32767],
  5123: [2, (b, at) => b.readUInt16LE(at), 65535], 5125: [4, (b, at) => b.readUInt32LE(at), 1], 5126: [4, (b, at) => b.readFloatLE(at), 1],
};

interface Node { mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
interface Gltf {
  scene?: number; scenes: { nodes: number[] }[]; nodes: Node[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  accessors: { bufferView?: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string; min?: number[]; max?: number[] }[];
  bufferViews: { buffer: number; byteOffset?: number; byteStride?: number }[];
}
interface Glb { json: Gltf; bin: Buffer }

function compressed(dir: string, params: Record<string, unknown>): { mesh: Buffer; receipt: { quantization_bits?: { position: number } } } {
  const ran = spawnSync(process.execPath, [join(ENGINE, dir, 'run.mjs')], { input: JSON.stringify({ params, inputs: { mesh: GRID.toString('base64') } }), encoding: 'utf8', maxBuffer: 1 << 26 });
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  expect(answer.refused).toBeUndefined();
  return { mesh: Buffer.from(answer.outputs!.mesh!, 'base64'), receipt: JSON.parse(Buffer.from(answer.outputs!.receipt!, 'base64').toString('utf8')) };
}

function parsed(glb: Buffer): Glb {
  const length = glb.readUInt32LE(12);
  return { json: JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Gltf, bin: glb.subarray(28 + length) };
}

function elements({ json, bin }: Glb, index: number): number[][] {
  const a = json.accessors[index]!;
  expect(a.bufferView, `accessor ${index} reads a buffer view`).toBeDefined();
  const view = json.bufferViews[a.bufferView!]!;
  expect(view.buffer, `accessor ${index} reads the .glb file's binary chunk`).toBe(0);
  const [size, read, max] = COMPONENT[a.componentType]!;
  const width = WIDTH[a.type]!;
  const stride = view.byteStride ?? size * width;
  const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => {
    const x = read(bin, at + i * stride + c * size);
    return a.normalized ? Math.max(x / max, -1) : x;
  }));
}

function local(n: Node): number[] {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = (n.rotation ?? [0, 0, 0, 1]) as [number, number, number, number];
  const [sx, sy, sz] = (n.scale ?? [1, 1, 1]) as [number, number, number];
  const [tx, ty, tz] = (n.translation ?? [0, 0, 0]) as [number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

const times = (a: number[], b: number[]): number[] => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)]! * b[Math.floor(i / 4) * 4 + k]!, 0));
const placedAt = (m: number[], p: number[]): number[] => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);

function worldPositions(glb: Glb): number[][] {
  const out: number[][] = [];
  const visit = (i: number, parent: number[]): void => {
    const node = glb.json.nodes[i]!;
    const matrix = times(parent, local(node));
    if (node.mesh !== undefined) for (const p of glb.json.meshes[node.mesh]!.primitives) out.push(...elements(glb, p.attributes.POSITION!).map((v) => placedAt(matrix, v)));
    for (const child of node.children ?? []) visit(child, matrix);
  };
  for (const root of glb.json.scenes[glb.json.scene ?? 0]!.nodes) visit(root, IDENTITY);
  return out;
}

const triangles = (glb: Glb): number => glb.json.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + elements(glb, p.indices).length / 3, 0);
const farthestFromSource = (positions: number[][], source: number[][]): number => Math.max(...positions.map((p) => Math.min(...source.map((s) => Math.max(...p.map((x, c) => Math.abs(x - s[c]!)))))));

function step(source: Glb, bits: number): number {
  const a = source.json.accessors[source.json.meshes[0]!.primitives[0]!.attributes.POSITION!]!;
  return Math.max(...a.max!.map((x, c) => x - a.min![c]!)) / (2 ** bits - 1);
}

describe('compressed meshes decoded to plain accessors', () => {
  const source = parsed(GRID);

  it('the grid through draco3d then plain keeps its triangle count and every position within one Draco quantization step of its source', async () => {
    const { mesh, receipt } = compressed('draco', { mesh: 'draco', quantize: false });
    const decoded = parsed(await plain(mesh));
    expect(triangles(decoded)).toBe(triangles(source));
    expect(farthestFromSource(worldPositions(decoded), worldPositions(source))).toBeLessThanOrEqual(step(source, receipt.quantization_bits!.position));
  });

  it('the grid through gltfpack with meshopt and quantize then plain places every position, after its node\'s transform, within one quantization step of its source', async () => {
    const { mesh } = compressed('gltfpack', { mesh: 'meshopt', quantize: true });
    const decoded = parsed(await plain(mesh));
    expect(farthestFromSource(worldPositions(decoded), worldPositions(source))).toBeLessThanOrEqual(step(source, GLTFPACK_POSITION_BITS));
  });
});
