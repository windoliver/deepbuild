import { writeGlb } from '../../1984-redraft-a/fixtures.ts';
import type { JsonObject } from './helpers.ts';

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const pad4 = (b: Buffer): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);

export class GlbWriter {
  readonly json: JsonObject;
  private readonly views: JsonObject[] = [];
  private readonly accessors: JsonObject[] = [];
  private readonly parts: Buffer[] = [];
  private at = 0;
  constructor(json: JsonObject) { this.json = { asset: { version: '2.0', generator: 'acceptance 435 import' }, scene: 0, ...json }; }
  view(bytes: Buffer, extra: JsonObject = {}): number {
    const offset = this.at;
    const padded = pad4(bytes);
    this.parts.push(padded);
    this.at += padded.length;
    this.views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...extra });
    return this.views.length - 1;
  }
  accessor(a: JsonObject): number { this.accessors.push(a); return this.accessors.length - 1; }
  floats(values: number[], type: string, extra: JsonObject = {}): number {
    const view = this.view(Buffer.from(new Float32Array(values).buffer));
    return this.accessor({ bufferView: view, componentType: 5126, count: values.length / COMPONENTS[type]!, type, ...extra });
  }
  positions(values: number[]): number {
    const min = [0, 1, 2].map((k) => Math.min(...values.filter((v, i) => i % 3 === k && Number.isFinite(v))));
    const max = [0, 1, 2].map((k) => Math.max(...values.filter((v, i) => i % 3 === k && Number.isFinite(v))));
    return this.floats(values, 'VEC3', { min, max });
  }
  indices(values: number[]): number {
    const view = this.view(Buffer.from(new Uint32Array(values).buffer));
    return this.accessor({ bufferView: view, componentType: 5125, count: values.length, type: 'SCALAR' });
  }
  build(): Buffer {
    const json = { ...this.json, accessors: this.accessors, bufferViews: this.views, buffers: [{ byteLength: this.at }] };
    return writeGlb(json, Buffer.concat(this.parts));
  }
}

const TRIANGLE = [0, 0, 0, 1, 0, 0, 0, 1, 0];
function oneTriangle(w: GlbWriter, material?: number): JsonObject {
  return { attributes: { POSITION: w.positions(TRIANGLE) }, indices: w.indices([0, 1, 2]), ...(material === undefined ? {} : { material }) };
}

export const MADE_UP = 'EXT_made_up_435';
export function madeUpExtensionGlb(required: boolean): Buffer {
  const w = new GlbWriter({
    extensionsUsed: [MADE_UP], ...(required ? { extensionsRequired: [MADE_UP] } : {}),
    scenes: [{ nodes: [0] }], nodes: [{ name: 'crate', mesh: 0 }],
    materials: [{ name: 'painted', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.4, 0.2, 1] }, extensions: { [MADE_UP]: { gloss: 0.5 } } }],
  });
  w.json['meshes'] = [{ name: 'crate', primitives: [oneTriangle(w, 0)] }];
  return w.build();
}

export const TREES = 1000;
export const MOVED_ROW = 7;
export const NODE_SCALE = 2;
export interface Row { t: number[]; r: number[]; s: number[] }
const f32 = (v: number[]): number[] => Array.from(new Float32Array(v));
export function treeRows(): Row[] {
  return Array.from({ length: TREES }, (_, k) => {
    if (k === MOVED_ROW) return { t: [3, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1] };
    const angle = ((k * 37) % 360) * (Math.PI / 180);
    const scale = 0.8 + (k % 5) * 0.1;
    return { t: f32([(k % 40) * 2 - 40, 0, Math.floor(k / 40) * 2 + 4]), r: f32([0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]), s: f32([scale, scale, scale]) };
  });
}
function box(min: number[], max: number[]): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  for (let i = 0; i < 8; i++) positions.push(i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!);
  const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return { positions, indices: faces.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]) };
}
export function forestGlb(): Buffer {
  const rows = treeRows();
  const w = new GlbWriter({
    extensionsUsed: ['EXT_mesh_gpu_instancing'],
    scenes: [{ nodes: [0] }],
    materials: [{ name: 'bark', pbrMetallicRoughness: { baseColorFactor: [0.35, 0.22, 0.1, 1] } }, { name: 'leaves', pbrMetallicRoughness: { baseColorFactor: [0.1, 0.5, 0.15, 1] } }],
  });
  const trunk = box([-0.1, 0, -0.1], [0.1, 1, 0.1]);
  const crown = box([-0.5, 1, -0.5], [0.5, 2.2, 0.5]);
  w.json['meshes'] = [{
    name: 'tree', primitives: [
      { attributes: { POSITION: w.positions(trunk.positions) }, indices: w.indices(trunk.indices), material: 0 },
      { attributes: { POSITION: w.positions(crown.positions) }, indices: w.indices(crown.indices), material: 1 },
    ],
  }];
  const translation = w.floats(rows.flatMap((r) => r.t), 'VEC3');
  const rotation = w.floats(rows.flatMap((r) => r.r), 'VEC4');
  const scale = w.floats(rows.flatMap((r) => r.s), 'VEC3');
  w.json['nodes'] = [{ name: 'grove', mesh: 0, scale: [NODE_SCALE, NODE_SCALE, NODE_SCALE], extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: translation, ROTATION: rotation, SCALE: scale } } } }];
  return w.build();
}

export const POINTERS = {
  baseColor: '/materials/0/pbrMetallicRoughness/baseColorFactor',
  emissiveStrength: '/materials/0/extensions/KHR_materials_emissive_strength/emissiveStrength',
  translation: '/nodes/1/translation',
  weights: '/nodes/1/weights',
  light: '/extensions/KHR_lights_punctual/lights/0/intensity',
  yfov: '/cameras/0/perspective/yfov',
} as const;
export const CLIP = 'pulse';
export function pointerClipGlb(): Buffer {
  const w = new GlbWriter({
    extensionsUsed: ['KHR_animation_pointer', 'KHR_materials_emissive_strength', 'KHR_lights_punctual'],
    extensions: { KHR_lights_punctual: { lights: [{ name: 'lamp', type: 'point', intensity: 10, color: [1, 1, 1] }] } },
    scenes: [{ nodes: [0] }],
    cameras: [{ name: 'eye', type: 'perspective', perspective: { yfov: 0.8, znear: 0.1, zfar: 100, aspectRatio: 1.5 } }],
    materials: [{ name: 'glow', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1] }, emissiveFactor: [1, 0.5, 0.2], extensions: { KHR_materials_emissive_strength: { emissiveStrength: 2 } } }],
  });
  const position = w.positions(TRIANGLE);
  const morph = w.positions([0, 0, 0.5, 0, 0, 0.5, 0, 0, 0.5]);
  w.json['meshes'] = [{ name: 'leaf', weights: [0], primitives: [{ attributes: { POSITION: position }, indices: w.indices([0, 1, 2]), material: 0, targets: [{ POSITION: morph }] }] }];
  w.json['nodes'] = [
    { name: 'stand', children: [1, 2, 3] },
    { name: 'leaf', mesh: 0, translation: [0, 0, 0] },
    { name: 'lamp', translation: [0, 3, 0], extensions: { KHR_lights_punctual: { light: 0 } } },
    { name: 'eye', translation: [0, 1, 5], camera: 0 },
  ];
  const input = w.floats([0, 1], 'SCALAR', { min: [0], max: [1] });
  const outputs: [string, number[], string][] = [
    [POINTERS.baseColor, [0.8, 0.8, 0.8, 1, 1, 0.2, 0.2, 1], 'VEC4'],
    [POINTERS.emissiveStrength, [2, 6], 'SCALAR'],
    [POINTERS.translation, [0, 0, 0, 0, 1, 0], 'VEC3'],
    [POINTERS.weights, [0, 1], 'SCALAR'],
    [POINTERS.light, [10, 40], 'SCALAR'],
    [POINTERS.yfov, [0.8, 0.5], 'SCALAR'],
  ];
  const samplers = outputs.map(([, values, type]) => ({ input, output: w.floats(values, type), interpolation: 'LINEAR' }));
  const channels = outputs.map(([pointer], sampler) => ({ sampler, target: { path: 'pointer', extensions: { KHR_animation_pointer: { pointer } } } }));
  w.json['animations'] = [{ name: CLIP, samplers, channels }];
  return w.build();
}

export const TURN_MATRIX = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 2, 3, 1];
export function matrixTurnGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }] });
  w.json['meshes'] = [{ name: 'arm', primitives: [oneTriangle(w)] }];
  w.json['nodes'] = [{ name: 'turn', matrix: TURN_MATRIX, children: [1] }, { name: 'arm', translation: [1, 0, 0], mesh: 0 }];
  return w.build();
}

export function indexAtCountGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'shard', mesh: 0 }] });
  w.json['meshes'] = [{ name: 'shard', primitives: [{ attributes: { POSITION: w.positions(TRIANGLE) }, indices: w.indices([0, 1, 3]) }] }];
  return w.build();
}
export function accessorPastViewGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'shard', mesh: 0 }] });
  const view = w.view(Buffer.from(new Float32Array(TRIANGLE).buffer));
  const position = w.accessor({ bufferView: view, componentType: 5126, count: 6, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] });
  w.view(Buffer.alloc(64));
  w.json['meshes'] = [{ name: 'shard', primitives: [{ attributes: { POSITION: position } }] }];
  return w.build();
}
export function nanPositionGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], nodes: [{ name: 'shard', mesh: 0 }] });
  w.json['meshes'] = [{ name: 'shard', primitives: [{ attributes: { POSITION: w.positions([0, 0, 0, NaN, 0, 0, 0, 1, 0]) }, indices: w.indices([0, 1, 2]) }] }];
  return w.build();
}

export function doorsGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }] });
  w.json['meshes'] = [{ name: 'panel', primitives: [oneTriangle(w)] }];
  w.json['nodes'] = [
    { name: 'gate', children: [1, 2, 3] },
    { name: 'door', mesh: 0, translation: [-1, 0, 0] },
    { name: 'door', mesh: 0, translation: [1, 0, 0] },
    { mesh: 0, translation: [0, 2, 0] },
  ];
  return w.build();
}
export const DOOR_IDS: Record<number, string> = { 0: 'gate', 1: 'gate/door~0', 2: 'gate/door~1', 3: 'gate/~0' };

export const QUANT_SCALE = 2.5;
export const SHORTS = [32767, 0, 0, 0, 32767, -16384, -32767, -8192, 12345, 100, 200, -32768];
export function quantizedGlb(): Buffer {
  const w = new GlbWriter({ extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scenes: [{ nodes: [0] }] });
  const packed = new Int16Array(16);
  for (let v = 0; v < 4; v++) for (let k = 0; k < 3; k++) packed[v * 4 + k] = SHORTS[v * 3 + k]!;
  const view = w.view(Buffer.from(packed.buffer), { byteStride: 8, target: 34962 });
  const min = [0, 1, 2].map((k) => Math.min(...SHORTS.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...SHORTS.filter((_, i) => i % 3 === k)));
  const position = w.accessor({ bufferView: view, componentType: 5122, normalized: true, count: 4, type: 'VEC3', min, max });
  w.json['meshes'] = [{ name: 'pebble', primitives: [{ attributes: { POSITION: position }, indices: w.indices([0, 1, 2, 0, 2, 3]) }] }];
  w.json['nodes'] = [{ name: 'pebble', mesh: 0, scale: [QUANT_SCALE, QUANT_SCALE, QUANT_SCALE] }];
  return w.build();
}

export interface MeshoptFixture { glb: Buffer; positions: number[]; indices: number[]; step: number }
export async function khrMeshoptGlb(meshopt: { MeshoptEncoder: { ready: Promise<void>; encodeGltfBuffer: (data: Uint8Array, count: number, stride: number, mode: string) => Uint8Array } }): Promise<MeshoptFixture> {
  const { MeshoptEncoder } = meshopt;
  await MeshoptEncoder.ready;
  const columns = 9;
  const rows = 6;
  const positions: number[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) positions.push(1.5 + i * 0.37, -0.6 + 0.21 * Math.sin(i * 0.9) * Math.cos(j * 1.3), -1.1 + j * 0.43);
  const indices: number[] = [];
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < columns; i++) { const a = j * columns + i; indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1); }
  const n = positions.length / 3;
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const step = Math.max(...[0, 1, 2].map((k) => max[k]! - min[k]!)) / 65535;
  const quantized = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) quantized[v * 4 + k] = Math.round((positions[v * 3 + k]! - min[k]!) / step);
  const index32 = new Uint32Array(indices);
  const plain = [Buffer.from(quantized.buffer), Buffer.from(index32.buffer)];
  const packed = [
    Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(quantized.buffer), n, 8, 'ATTRIBUTES')),
    Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index32.buffer), index32.length, 4, 'TRIANGLES')),
  ];
  const parts: Buffer[] = [];
  let at = 0;
  const packedAt = packed.map((b) => { const offset = at; const padded = pad4(b); parts.push(padded); at += padded.length; return offset; });
  const qmin = [0, 1, 2].map((k) => Math.min(...Array.from({ length: n }, (_, v) => quantized[v * 4 + k]!)));
  const qmax = [0, 1, 2].map((k) => Math.max(...Array.from({ length: n }, (_, v) => quantized[v * 4 + k]!)));
  const json = {
    asset: { version: '2.0', generator: 'acceptance 435 import' },
    extensionsUsed: ['KHR_meshopt_compression', 'KHR_mesh_quantization'],
    extensionsRequired: ['KHR_meshopt_compression', 'KHR_mesh_quantization'],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'ridge', mesh: 0, translation: min, scale: [step, step, step] }],
    meshes: [{ name: 'ridge', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5123, count: n, type: 'VEC3', min: qmin, max: qmax },
      { bufferView: 1, componentType: 5125, count: index32.length, type: 'SCALAR' },
    ],
    bufferViews: [0, 1].map((i) => ({
      buffer: 1, byteOffset: i === 0 ? 0 : plain[0]!.length, byteLength: plain[i]!.length, ...(i === 0 ? { byteStride: 8, target: 34962 } : { target: 34963 }),
      extensions: { KHR_meshopt_compression: { buffer: 0, byteOffset: packedAt[i], byteLength: packed[i]!.length, byteStride: i === 0 ? 8 : 4, count: i === 0 ? n : index32.length, mode: i === 0 ? 'ATTRIBUTES' : 'TRIANGLES' } },
    })),
    buffers: [{ byteLength: at }, { byteLength: plain[0]!.length + plain[1]!.length, extensions: { KHR_meshopt_compression: { fallback: true } } }],
  };
  return { glb: writeGlb(json, Buffer.concat(parts)), positions, indices, step };
}

export function bumpGlb(): Buffer {
  const w = new GlbWriter({
    extensionsUsed: ['EXT_materials_bump'], scenes: [{ nodes: [0] }], nodes: [{ name: 'wall', mesh: 0 }],
    materials: [{ name: 'plaster', pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.85, 1] }, extensions: { EXT_materials_bump: { bumpFactor: 0.5 } } }],
  });
  w.json['meshes'] = [{ name: 'wall', primitives: [oneTriangle(w, 0)] }];
  return w.build();
}

export function splatGlb(): Buffer {
  const w = new GlbWriter({ extensionsUsed: ['KHR_gaussian_splatting'], scenes: [{ nodes: [0] }], nodes: [{ name: 'scan', mesh: 0 }] });
  const n = 4;
  const attributes = {
    POSITION: w.positions([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
    COLOR_0: w.floats(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 3 ? 1 : 0.5)), 'VEC4'),
    'KHR_gaussian_splatting:SCALE': w.floats(Array.from({ length: n * 3 }, () => -2), 'VEC3'),
    'KHR_gaussian_splatting:ROTATION': w.floats(Array.from({ length: n }, () => [0, 0, 0, 1]).flat(), 'VEC4'),
    'KHR_gaussian_splatting:OPACITY': w.floats(Array.from({ length: n }, () => 0.9), 'SCALAR'),
  };
  w.json['meshes'] = [{ name: 'scan', primitives: [{ attributes, mode: 0, extensions: { KHR_gaussian_splatting: { kernel: 'ellipse' } } }] }];
  return w.build();
}
