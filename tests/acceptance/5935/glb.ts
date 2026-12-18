import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

export type Json = { [key: string]: any };
type V3 = [number, number, number];

export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

export function png(size = 4): Buffer {
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const rows: number[] = [];
  for (let y = 0; y < size; y++) {
    rows.push(0);
    for (let x = 0; x < size; x++) rows.push(...((x + y) % 2 ? [200, 40, 30, 255] : [240, 220, 90, 255]));
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
}

const FACES: [V3, V3, V3][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];

const pad4 = (b: Buffer, fill = 0): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const text = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad4(bin);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + data.length, 8);
  const chunk = (type: number, body: Buffer): Buffer[] => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(0x4e4f534a, text), ...chunk(0x004e4942, data)]);
}

export function readGlb(glb: Buffer): { json: Json; bin: Buffer } {
  const length = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Json;
  const at = 20 + length;
  const bin = at + 8 <= glb.length ? glb.subarray(at + 8, at + 8 + glb.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

export type Look = 'textured' | 'plain-material' | 'no-material';

export function cube(look: Look, image: Buffer = png(), quads = 4): Buffer {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const [n, u, v] of FACES) {
    const first = positions.length / 3;
    for (let j = 0; j <= quads; j++) for (let i = 0; i <= quads; i++) {
      const s = i / quads - 0.5;
      const t = j / quads - 0.5;
      positions.push(...[0, 1, 2].map((k) => n[k]! * 0.5 + u[k]! * s + v[k]! * t));
      normals.push(...n);
      uvs.push(i / quads, 1 - j / quads);
    }
    const at = (i: number, j: number) => first + j * (quads + 1) + i;
    for (let j = 0; j < quads; j++) for (let i = 0; i < quads; i++) indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
  const parts: Buffer[] = [];
  const bufferViews: Json[] = [];
  let offset = 0;
  const view = (data: Buffer, target?: number): number => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, ...(target && { target }) });
    const padded = pad4(data);
    parts.push(padded);
    offset += padded.length;
    return bufferViews.length - 1;
  };
  const count = positions.length / 3;
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const accessors = [
    { bufferView: view(Buffer.from(Float32Array.from(positions).buffer), 34962), componentType: 5126, count, type: 'VEC3', min, max },
    { bufferView: view(Buffer.from(Float32Array.from(normals).buffer), 34962), componentType: 5126, count, type: 'VEC3' },
    { bufferView: view(Buffer.from(Float32Array.from(uvs).buffer), 34962), componentType: 5126, count, type: 'VEC2' },
    { bufferView: view(Buffer.from(Uint16Array.from(indices).buffer), 34963), componentType: 5123, count: indices.length, type: 'SCALAR' },
  ];
  const json: Json = {
    asset: { version: '2.0', generator: 'acceptance-5935' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'crate', mesh: 0 }],
    meshes: [{ name: 'crate', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, mode: 4, ...(look !== 'no-material' && { material: 0 }) }] }],
    accessors,
    bufferViews,
    buffers: [],
  };
  if (look === 'textured') {
    json.materials = [{ name: 'crate', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 } }];
    json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    json.images = [{ bufferView: view(image), mimeType: 'image/png' }];
    json.textures = [{ sampler: 0, source: 0 }];
  }
  if (look === 'plain-material') json.materials = [{ name: 'crate', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.5, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } }];
  const bin = Buffer.concat(parts);
  json.buffers.push({ byteLength: bin.length });
  return writeGlb(json, bin);
}

export interface Resolved { mesh: number; primitive: number; material: number | undefined; texture: number | undefined; image: string | undefined }

export function baseColourImages(glb: Buffer): Resolved[] {
  const { json, bin } = readGlb(glb);
  return (json.meshes ?? []).flatMap((m: Json, mesh: number) => (m.primitives ?? []).map((p: Json, primitive: number): Resolved => {
    const material = p.material as number | undefined;
    const texture = material === undefined ? undefined : json.materials?.[material]?.pbrMetallicRoughness?.baseColorTexture?.index as number | undefined;
    const image = texture === undefined ? undefined : json.images?.[json.textures?.[texture]?.source];
    const view = image?.bufferView === undefined ? undefined : json.bufferViews?.[image.bufferView];
    const bytes = view === undefined ? undefined : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    return { mesh, primitive, material, texture, image: bytes && sha256(bytes) };
  }));
}

export function withoutTextures(glb: Buffer): Buffer {
  const { json, bin } = readGlb(glb);
  delete json.textures;
  delete json.images;
  delete json.samplers;
  return writeGlb(json, Buffer.from(bin));
}
