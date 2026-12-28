import { expect } from 'vitest';
import type { V3 } from './formula.ts';

const GLTF_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const pad4 = (n: number): number => (n + 3) & ~3;

interface View { bytes: Buffer; target?: number }
interface Accessor { view: number; componentType: number; count: number; type: string; normalized?: boolean; min?: number[]; max?: number[] }

function container(json: Record<string, unknown>, views: View[]): Buffer {
  const offsets: number[] = [];
  let length = 0;
  for (const view of views) { offsets.push(length); length += pad4(view.bytes.length); }
  const bin = Buffer.alloc(length);
  views.forEach((view, i) => view.bytes.copy(bin, offsets[i]!));
  const full = {
    asset: { version: '2.0' }, ...json, buffers: [{ byteLength: length }],
    bufferViews: views.map((view, i) => ({ buffer: 0, byteOffset: offsets[i]!, byteLength: view.bytes.length, ...(view.target ? { target: view.target } : {}) })),
  };
  const text = Buffer.from(JSON.stringify(full), 'utf8');
  const jsonChunk = Buffer.alloc(pad4(text.length), 0x20);
  text.copy(jsonChunk);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(GLTF_MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunkHead = (size: number, kind: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(size, 0); b.writeUInt32LE(kind, 4); return b; };
  return Buffer.concat([head, chunkHead(jsonChunk.length, JSON_CHUNK), jsonChunk, chunkHead(bin.length, BIN_CHUNK), bin]);
}

const f32 = (values: ArrayLike<number>): Buffer => { const a = Float32Array.from(values); return Buffer.from(a.buffer, a.byteOffset, a.byteLength); };
const u32 = (values: ArrayLike<number>): Buffer => { const a = Uint32Array.from(values); return Buffer.from(a.buffer, a.byteOffset, a.byteLength); };
function extent(positions: ArrayLike<number>): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const v = Math.fround(positions[i]!);
    if (v < min[i % 3]!) min[i % 3] = v;
    if (v > max[i % 3]!) max[i % 3] = v;
  }
  return { min, max };
}
const accessors = (list: Accessor[]): Record<string, unknown>[] => list.map((a) => ({
  bufferView: a.view, componentType: a.componentType, count: a.count, type: a.type,
  ...(a.normalized ? { normalized: true } : {}), ...(a.min ? { min: a.min, max: a.max } : {}),
}));

export interface MeshSource { positions: number[]; normals: number[]; uvs: number[]; indices: number[]; color?: [number, number, number]; texturePng?: Buffer }

export function meshGlb(mesh: MeshSource): Buffer {
  const count = mesh.positions.length / 3;
  const views: View[] = [
    { bytes: f32(mesh.positions), target: 34962 }, { bytes: f32(mesh.normals), target: 34962 }, { bytes: f32(mesh.uvs), target: 34962 }, { bytes: u32(mesh.indices), target: 34963 },
  ];
  if (mesh.texturePng) views.push({ bytes: mesh.texturePng });
  const [r, g, b] = mesh.color ?? [0.6, 0.6, 0.6];
  const textured = mesh.texturePng ? { baseColorTexture: { index: 0 } } : {};
  return container({
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: mesh.texturePng ? [1, 1, 1, 1] : [r, g, b, 1], metallicFactor: 0, roughnessFactor: 0.9, ...textured } }],
    ...(mesh.texturePng ? { textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9728, minFilter: 9728 }], images: [{ bufferView: 4, mimeType: 'image/png' }] } : {}),
    accessors: accessors([
      { view: 0, componentType: 5126, count, type: 'VEC3', ...extent(mesh.positions) }, { view: 1, componentType: 5126, count, type: 'VEC3' },
      { view: 2, componentType: 5126, count, type: 'VEC2' }, { view: 3, componentType: 5125, count: mesh.indices.length, type: 'SCALAR' },
    ]),
  }, views);
}

export function gridMesh(min: [number, number], max: [number, number], cells: number, height: (x: number, z: number) => number): MeshSource {
  const side = cells + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r < side; r++) {
    for (let c = 0; c < side; c++) {
      const x = min[0] + ((max[0] - min[0]) * c) / cells;
      const z = min[1] + ((max[1] - min[1]) * r) / cells;
      positions.push(x, height(x, z), z);
      normals.push(0, 1, 0);
      uvs.push(c / cells, r / cells);
    }
  }
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const a = r * side + c;
      indices.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  return { positions, normals, uvs, indices };
}
export const quadGlb = (min: [number, number], max: [number, number], y: number, cells = 1): Buffer => meshGlb(gridMesh(min, max, cells, () => y));

export function pointsGlb(rows: number, at: (row: number) => V3, color: (row: number) => [number, number, number], size = 0.05): Buffer {
  const positions = new Float32Array(rows * 3);
  const colors = Buffer.alloc(rows * 4);
  const sizes = new Float32Array(rows).fill(size);
  for (let row = 0; row < rows; row++) {
    positions.set(at(row), row * 3);
    const [r, g, b] = color(row);
    colors[row * 4] = r; colors[row * 4 + 1] = g; colors[row * 4 + 2] = b; colors[row * 4 + 3] = 255;
  }
  return container({
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1, _SIZE: 2 }, mode: 0 }] }],
    accessors: accessors([
      { view: 0, componentType: 5126, count: rows, type: 'VEC3', ...extent(positions) }, { view: 1, componentType: 5121, count: rows, type: 'VEC4', normalized: true },
      { view: 2, componentType: 5126, count: rows, type: 'SCALAR' },
    ]),
  }, [{ bytes: Buffer.from(positions.buffer), target: 34962 }, { bytes: colors, target: 34962 }, { bytes: Buffer.from(sizes.buffer), target: 34962 }]);
}

export interface Payload { mode: number; count: number; positions: Float32Array; colors: Uint8Array | null; hasBaseColorMap: boolean }
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const WIDTH: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export function readPayload(file: Buffer, what: string): Payload {
  expect(file.length >= 20 && file.readUInt32LE(0) === GLTF_MAGIC, `${what} is a .glb`).toBe(true);
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8')) as Record<string, any>;
  const bin = file.subarray(20 + jsonLength + 8);
  const primitive = json['meshes']?.[0]?.primitives?.[0];
  expect(primitive?.attributes?.POSITION, `${what} holds a primitive with POSITION`).toBeTypeOf('number');
  const column = (index: number): { values: number[]; components: number; count: number } => {
    const accessor = json['accessors'][index];
    const view = json['bufferViews'][accessor.bufferView];
    const components = COMPONENTS[accessor.type as string]!;
    const width = WIDTH[accessor.componentType as number]!;
    const stride = view.byteStride ?? components * width;
    const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const values: number[] = new Array(accessor.count * components);
    for (let row = 0; row < accessor.count; row++) {
      for (let c = 0; c < components; c++) {
        const o = start + row * stride + c * width;
        values[row * components + c] = accessor.componentType === 5126 ? bin.readFloatLE(o) : width === 1 ? bin.readUInt8(o) : width === 2 ? bin.readUInt16LE(o) : bin.readUInt32LE(o);
      }
    }
    return { values, components, count: accessor.count };
  };
  const position = column(primitive.attributes.POSITION);
  let colors: Uint8Array | null = null;
  if (typeof primitive.attributes.COLOR_0 === 'number') {
    const accessor = json['accessors'][primitive.attributes.COLOR_0];
    const read = column(primitive.attributes.COLOR_0);
    const scale = accessor.componentType === 5126 ? 255 : accessor.componentType === 5123 ? 255 / 65535 : 1;
    colors = new Uint8Array(read.count * 3);
    for (let row = 0; row < read.count; row++) for (let c = 0; c < 3; c++) colors[row * 3 + c] = Math.round(read.values[row * read.components + c]! * scale);
  }
  const material = json['materials']?.[primitive.material ?? -1];
  return {
    mode: primitive.mode ?? 4, count: position.count, positions: Float32Array.from(position.values), colors,
    hasBaseColorMap: typeof material?.pbrMetallicRoughness?.baseColorTexture?.index === 'number',
  };
}
