import { crc32, deflateSync, inflateSync } from 'node:zlib';
import type { Line } from './helpers.ts';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

const padded = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);

export function glbOf(json: Line, bin: Buffer): Buffer {
  const text = padded(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const body = padded(bin, 0);
  const chunk = (type: number, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  const parts = [chunk(JSON_CHUNK, text), ...(body.length ? [chunk(BIN_CHUNK, body)] : [])];
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + parts.reduce((n, p) => n + p.length, 0), 8);
  return Buffer.concat([header, ...parts]);
}

export function readGlb(glb: Buffer): { json: Line; bin: Buffer } {
  const length = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Line;
  const at = 20 + length;
  const bin = at + 8 <= glb.length && glb.readUInt32LE(at + 4) === BIN_CHUNK ? glb.subarray(at + 8, at + 8 + glb.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

export function uvSphere(segments = 24, rings = 12): Buffer {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= segments; j++) {
    const theta = (i / rings) * Math.PI;
    const phi = (j / segments) * 2 * Math.PI;
    positions.push(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    uvs.push(j / segments, i / rings);
  }
  const indices: number[] = [];
  for (let i = 0; i < rings; i++) for (let j = 0; j < segments; j++) {
    const a = i * (segments + 1) + j;
    const b = a + segments + 1;
    if (i !== 0) indices.push(a, a + 1, b);
    if (i !== rings - 1) indices.push(a + 1, b + 1, b);
  }
  const p = Buffer.from(new Float32Array(positions).buffer);
  const n = Buffer.from(new Float32Array(positions).buffer);
  const t = Buffer.from(new Float32Array(uvs).buffer);
  const x = Buffer.from(new Uint16Array(indices).buffer);
  const bin = Buffer.concat([p, n, t, padded(x, 0)]);
  const count = positions.length / 3;
  const f = Float32Array.from(positions);
  const axis = (k: number) => [...f].filter((_, i) => i % 3 === k);
  return glbOf({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'sphere' }],
    meshes: [{ name: 'sphere', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: p.length, target: 34962 },
      { buffer: 0, byteOffset: p.length, byteLength: n.length, target: 34962 },
      { buffer: 0, byteOffset: p.length + n.length, byteLength: t.length, target: 34962 },
      { buffer: 0, byteOffset: p.length + n.length + t.length, byteLength: x.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [0, 1, 2].map((k) => Math.min(...axis(k))), max: [0, 1, 2].map((k) => Math.max(...axis(k))) },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  }, bin);
}

export function solidPng(size: number, rgb: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])));
    return Buffer.concat([head, Buffer.from(type, 'latin1'), data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function firstPixelOf(png: Buffer): number[] {
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  if (raw[0] !== 0) throw Error(`the map's first row uses PNG filter ${raw[0]}, and this reader reads only filter 0`);
  return [raw[1]!, raw[2]!, raw[3]!];
}

export function baseColorPngOf(glb: Buffer): Buffer {
  const { json, bin } = readGlb(glb);
  const material = json.materials?.[json.meshes?.[0]?.primitives?.[0]?.material];
  const texture = json.textures?.[material?.pbrMetallicRoughness?.baseColorTexture?.index];
  const view = json.bufferViews?.[json.images?.[texture?.source]?.bufferView];
  if (!view) throw Error(`the .glb's first primitive has no base color map in its buffer: ${JSON.stringify(json).slice(0, 800)}`);
  return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}

export const srgbToLinear = (code: number): number => { const c = code / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
